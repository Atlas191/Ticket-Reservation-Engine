import argparse
import sys
import time
import uuid
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import httpx

BASE = "http://localhost:8000"


def make_user(i: int, run_id: str) -> str:
  """Register one user, log in, return the token."""
  email = f"loadtest_{run_id}_{i}@example.com"
  password = "loadtest123"
  with httpx.Client(base_url=BASE, timeout=60) as c:
    c.post("/auth/register", json={"email": email, "password": password}).raise_for_status()
    r = c.post("/auth/login", data={"username": email, "password": password})
    r.raise_for_status()
    return r.json()["access_token"]


def seat_map(token: str, event_id: int) -> list[dict]:
  with httpx.Client(base_url=BASE, timeout=30) as c:
    r = c.get(f"/events/{event_id}/seats", headers={"Authorization": f"Bearer {token}"})
    r.raise_for_status()
    return r.json()


def percentile(sorted_values: list[float], p: float) -> float:
    return sorted_values[min(len(sorted_values) - 1, int(len(sorted_values) * p))]


def main():
  parser = argparse.ArgumentParser()
  parser.add_argument("--users", type=int, default=100)
  parser.add_argument("--event-id", type=int, default=1)
  args = parser.parse_args()
  n, event_id = args.users, args.event_id
  run_id = uuid.uuid4().hex[:8]

  print(f"Creating {n} users...")
  with ThreadPoolExecutor(max_workers=20) as pool:
    tokens = list(pool.map(lambda i: make_user(i, run_id), range(n)))

  free = [s for s in seat_map(tokens[0], event_id) if s["status"] == "AVAILABLE"]
  if not free:
      sys.exit("No AVAILABLE seat left. Reseed, or wait for holds to expire.")
  target = free[0]["id"]

  barrier = Barrier(n)   # every thread waits here, then they all fire together

  def fire(token: str):
    with httpx.Client(base_url=BASE, timeout=60) as c:
      barrier.wait()
      start = time.perf_counter()
      r = c.post(
          f"/events/{event_id}/holds",
          json={"seat_ids": [target]},
          headers={"Authorization": f"Bearer {token}"},
      )
      return r.status_code, (time.perf_counter() - start) * 1000

  print(f"{n} users now request seat {target} at the same instant...")
  wall_start = time.perf_counter()
  with ThreadPoolExecutor(max_workers=n) as pool:
      results = list(pool.map(fire, tokens))
  wall = time.perf_counter() - wall_start

  codes = Counter(code for code, _ in results)
  latencies = sorted(ms for _, ms in results)
  after = next(s for s in seat_map(tokens[0], event_id) if s["id"] == target)

  wins = codes[201]
  double_bookings = max(0, wins - 1)
  other = n - wins - codes[409]
  ok = wins == 1 and codes[409] == n - 1 and after["status"] == "HELD"

  print()
  print(f"{n} simultaneous requests for seat {target}")
  print(f"  201 Created : {wins}")
  print(f"  409 Conflict: {codes[409]}")
  print(f"  other       : {other}  {dict((k, v) for k, v in codes.items() if k not in (201, 409))}")
  print(f"Seat {target} status afterwards: {after['status']}")
  print(f"Double bookings: {double_bookings}")
  print(f"Latency ms: p50={percentile(latencies, .50):.0f}  p95={percentile(latencies, .95):.0f}  max={latencies[-1]:.0f}")
  print(f"Wall time: {wall:.2f}s")
  print("RESULT:", "PASS" if ok else "FAIL")
  sys.exit(0 if ok else 1)


if __name__ == "__main__":
  main()