from tests.conftest import auth,make_user
from app.models.tables import Seat
from sqlalchemy import select

def test_second_user_gets_409(client,event,db):
  a = make_user(db, "a@test.com")
  b = make_user(db, "b@test.com")
  r1 = client.post(f"/events/{event.id}/holds", json={"seat_ids": [1]}, headers=auth(a))
  r2 = client.post(f"/events/{event.id}/holds", json={"seat_ids": [1]}, headers=auth(b))
  assert r1.status_code == 201, r1.json()
  assert r2.status_code == 409

def test_hold_is_all_or_nothing(client, event, db):
  a = make_user(db, "a@test.com")
  b = make_user(db, "b@test.com")

  # A takes seat 1
  r1 = client.post(f"/events/{event.id}/holds", json={"seat_ids": [1]}, headers=auth(a))
  assert r1.status_code == 201

  # B asks for seat 1 (taken) and seat 2 (free)
  r2 = client.post(f"/events/{event.id}/holds", json={"seat_ids": [1, 2]}, headers=auth(b))
  assert r2.status_code == 409

  # seat 2 must NOT have been held by the failed request
  status = db.scalar(select(Seat.status).where(Seat.id == 2))
  assert status == "AVAILABLE"


def test_cannot_hold_more_than_six_seats(client, event, db):
  user = make_user(db, "u@test.com")
  r = client.post(
    f"/events/{event.id}/holds",
    json={"seat_ids": [1, 2, 3, 4, 5, 6, 7]},
    headers=auth(user),
  )
  assert r.status_code == 422

def test_hold_rate_limit_gives_429(client, event, db):
  user = make_user(db, "u@test.com")
  codes = [
      client.post(f"/events/{event.id}/holds", json={"seat_ids": [1]}, headers=auth(user)).status_code
      for _ in range(11)
  ]
  assert codes[0] == 201
  assert 429 not in codes[:10]
  assert codes[10] == 429