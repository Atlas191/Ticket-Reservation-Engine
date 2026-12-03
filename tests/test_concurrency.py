from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from fastapi.testclient import TestClient
from sqlalchemy import func, select

from main import App as fastapi_app
from app.models.tables import Booking, Seat
from tests.conftest import auth, make_user

N = 50


def test_only_one_user_wins(event, db):
  event_id = event.id
  headers = [auth(make_user(db, f"u{i}@test.com")) for i in range(N)]
  barrier = Barrier(N)   # all threads wait here, then fire together

  def try_hold(h):
    client = TestClient(fastapi_app)   # one client per thread
    barrier.wait()
    r = client.post(f"/events/{event_id}/holds", json={"seat_ids": [1]}, headers=h)
    return r.status_code

  with ThreadPoolExecutor(max_workers=N) as pool:
      codes = list(pool.map(try_hold, headers))

  assert codes.count(201) == 1, codes
  assert codes.count(409) == N - 1, codes

  assert db.scalar(select(Seat.status).where(Seat.id == 1)) == "HELD"
  held = db.scalar(select(func.count()).select_from(Booking).where(Booking.status == "HELD"))
  assert held == 1