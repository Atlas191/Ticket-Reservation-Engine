from sqlalchemy import select, text
from app.models.tables import Seat
from tests.conftest import auth, make_user


def hold(client, event, user, seat_ids):
  return client.post(f"/events/{event.id}/holds", json={"seat_ids": seat_ids}, headers=auth(user))


def seat_status(db, seat_id):
  return db.scalar(select(Seat.status).where(Seat.id == seat_id))


def test_expired_hold_can_be_taken(client, db, event):
  a = make_user(db, "a@test.com")
  b = make_user(db, "b@test.com")
  assert hold(client, event, a, [1]).status_code == 201

  # fake the clock: push the hold's deadline into the past
  db.execute(text("UPDATE seats SET hold_expires_at = now() - interval '1 minute' WHERE id = 1"))
  db.commit()

  assert hold(client, event, b, [1]).status_code == 201


def test_cancel_free_seat(client, db, event):
  a = make_user(db, "a@test.com")
  b = make_user(db, "b@test.com")
  booking_id = hold(client, event, a, [1]).json()["id"]

  r = client.delete(f"/bookings/{booking_id}", headers=auth(a))
  assert r.status_code == 200, r.json()
  assert r.json()["status"] == "CANCELLED"
  assert seat_status(db, 1) == "AVAILABLE"
  assert hold(client, event, b, [1]).status_code == 201


def test_cannot_cancel_other_users_booking(client, db, event):
  a = make_user(db, "a@test.com")
  b = make_user(db, "b@test.com")
  booking_id = hold(client, event, a, [1]).json()["id"]

  r = client.delete(f"/bookings/{booking_id}", headers=auth(b))
  assert r.status_code == 404
  assert seat_status(db, 1) == "HELD"