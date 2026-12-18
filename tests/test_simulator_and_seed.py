from sqlalchemy import func, select, text

from app.core.config import settings
from app.models.tables import Booking, Event, Seat, User, WebhookEvent
from scripts.seed import seed
from tests.conftest import auth, make_user


def hold_seat(client, event, user, seat_ids):
  return client.post(
    f"/events/{event.id}/holds",
    json={"seat_ids": seat_ids},
    headers=auth(user),
  )


def test_simulator_disabled_by_default_returns_404(client, db, event, monkeypatch):
  monkeypatch.setattr(settings, "enable_payment_simulator", False)
  user = make_user(db, "a@test.com")
  booking_id = hold_seat(client, event, user, [1]).json()["id"]

  # Authenticated request gets 404 when disabled
  r = client.post(f"/bookings/{booking_id}/simulate-payment", headers=auth(user))
  assert r.status_code == 404

  # Unauthenticated request also gets 404 when disabled
  r_unauth = client.post(f"/bookings/{booking_id}/simulate-payment")
  assert r_unauth.status_code == 404


def test_simulator_requires_auth_when_enabled(client, db, event, monkeypatch):
  monkeypatch.setattr(settings, "enable_payment_simulator", True)
  user = make_user(db, "a@test.com")
  booking_id = hold_seat(client, event, user, [1]).json()["id"]

  r = client.post(f"/bookings/{booking_id}/simulate-payment")
  assert r.status_code == 401


def test_simulator_confirms_own_held_booking_and_marks_seats_booked(client, db, event, monkeypatch):
  monkeypatch.setattr(settings, "enable_payment_simulator", True)
  user = make_user(db, "a@test.com")
  booking_id = hold_seat(client, event, user, [1, 2]).json()["id"]
  pay_res = client.post(f"/bookings/{booking_id}/pay", headers=auth(user))
  assert pay_res.status_code == 200
  payment_ref = pay_res.json()["payment_ref"]

  r = client.post(f"/bookings/{booking_id}/simulate-payment", headers=auth(user))
  assert r.status_code == 200, r.json()
  assert r.json() == {"status": "CONFIRMED"}

  booking = db.get(Booking, booking_id)
  assert booking.status == "CONFIRMED"
  assert booking.payment_ref == payment_ref
  assert db.scalar(select(Seat.status).where(Seat.id == 1)) == "BOOKED"
  assert db.scalar(select(Seat.status).where(Seat.id == 2)) == "BOOKED"
  assert db.scalar(select(func.count()).select_from(WebhookEvent)) == 1


def test_simulator_works_even_if_pay_not_called_first(client, db, event, monkeypatch):
  monkeypatch.setattr(settings, "enable_payment_simulator", True)
  user = make_user(db, "a@test.com")
  booking_id = hold_seat(client, event, user, [1]).json()["id"]

  r = client.post(f"/bookings/{booking_id}/simulate-payment", headers=auth(user))
  assert r.status_code == 200, r.json()
  assert r.json() == {"status": "CONFIRMED"}
  assert db.get(Booking, booking_id).payment_ref.startswith("pay_")


def test_simulator_rejects_other_users_booking_with_404(client, db, event, monkeypatch):
  monkeypatch.setattr(settings, "enable_payment_simulator", True)
  owner = make_user(db, "owner@test.com")
  other = make_user(db, "other@test.com")
  booking_id = hold_seat(client, event, owner, [1]).json()["id"]

  r = client.post(f"/bookings/{booking_id}/simulate-payment", headers=auth(other))
  assert r.status_code == 404
  assert db.get(Booking, booking_id).status == "HELD"
  assert db.scalar(select(Seat.status).where(Seat.id == 1)) == "HELD"


def test_simulator_rejects_non_held_booking_with_409(client, db, event, monkeypatch):
  monkeypatch.setattr(settings, "enable_payment_simulator", True)
  user = make_user(db, "a@test.com")
  booking_id = hold_seat(client, event, user, [1]).json()["id"]
  assert client.delete(f"/bookings/{booking_id}", headers=auth(user)).status_code == 200

  r = client.post(f"/bookings/{booking_id}/simulate-payment", headers=auth(user))
  assert r.status_code == 409


def test_simulator_handles_late_payment_via_webhook_service(client, db, event, monkeypatch):
  monkeypatch.setattr(settings, "enable_payment_simulator", True)
  user = make_user(db, "a@test.com")
  booking_id = hold_seat(client, event, user, [1]).json()["id"]
  assert client.post(f"/bookings/{booking_id}/pay", headers=auth(user)).status_code == 200

  db.execute(
    text("UPDATE bookings SET expires_at = now() - interval '1 minute' WHERE id = :id"),
    {"id": booking_id},
  )
  db.execute(
    text("UPDATE seats SET hold_expires_at = now() - interval '1 minute' WHERE booking_id = :id"),
    {"id": booking_id},
  )
  db.commit()

  r = client.post(f"/bookings/{booking_id}/simulate-payment", headers=auth(user))
  assert r.status_code == 200, r.json()
  assert r.json() == {"status": "REFUND_REQUIRED"}
  assert db.get(Booking, booking_id).status == "REFUND_REQUIRED"
  assert db.scalar(select(Seat.status).where(Seat.id == 1)) == "AVAILABLE"


def test_seed_is_idempotent_and_creates_demo_data(db):
  seed(db)
  events_first = db.scalar(select(func.count()).select_from(Event))
  users_first = db.scalar(select(func.count()).select_from(User))
  booked_first = db.scalar(select(func.count()).select_from(Seat).where(Seat.status == "BOOKED"))
  bookings_first = db.scalar(select(func.count()).select_from(Booking).where(Booking.status == "CONFIRMED"))

  assert events_first == 4
  assert users_first == 2
  assert booked_first > 0
  assert bookings_first > 0
  assert db.scalar(select(User.role).where(User.email == "admin@example.com")) == "admin"
  assert db.scalar(select(User.role).where(User.email == "demo@example.com")) == "user"

  # Running a second time must not duplicate anything or raise
  seed(db)
  assert db.scalar(select(func.count()).select_from(Event)) == events_first
  assert db.scalar(select(func.count()).select_from(User)) == users_first
  assert db.scalar(select(func.count()).select_from(Seat).where(Seat.status == "BOOKED")) == booked_first
  assert db.scalar(select(func.count()).select_from(Booking).where(Booking.status == "CONFIRMED")) == bookings_first
