import json
from sqlalchemy import select, text
from app.core.security import sign_payload
from app.models.tables import Seat
from tests.conftest import auth, make_user


def send_webhook(client, provider_event_id, payment_ref, status="succeeded", signature=None):
  body = json.dumps({
    "provider_event_id": provider_event_id,
    "payment_ref": payment_ref,
    "status": status,
  }).encode()

  sig = signature if signature is not None else sign_payload(body)

  return client.post(
    "/webhooks/payment",
    content=body,
    headers={"X-Signature": sig, "Content-Type": "application/json"},
  )


def held_and_paid(client, db, event):
  user = make_user(db, "a@test.com")
  r = client.post(f"/events/{event.id}/holds", json={"seat_ids": [1]}, headers=auth(user))
  booking_id = r.json()["id"]
  r = client.post(f"/bookings/{booking_id}/pay", headers=auth(user))
  return booking_id, r.json()["payment_ref"]


def seat_status(db, seat_id):
  return db.scalar(select(Seat.status).where(Seat.id == seat_id))


def test_webhook_confirms_booking(client, db, event):
  booking_id, ref = held_and_paid(client, db, event)
  r = send_webhook(client, "evt_1", ref)
  assert r.status_code == 200, r.json()
  assert r.json()["status"] == "CONFIRMED"
  assert seat_status(db, 1) == "BOOKED"


def test_duplicate_webhook_processed_once(client, db, event):
  booking_id, ref = held_and_paid(client, db, event)
  first = send_webhook(client, "evt_1", ref)
  second = send_webhook(client, "evt_1", ref)
  assert first.json()["status"] == "CONFIRMED"
  assert second.json()["status"] == "Already Processed"
  assert seat_status(db, 1) == "BOOKED"


def test_bad_signature_gives_401(client, db, event):
  booking_id, ref = held_and_paid(client, db, event)
  r = send_webhook(client, "evt_1", ref, signature="abc")
  assert r.status_code == 401
  assert seat_status(db, 1) == "HELD"


def test_failed_payment_is_ignored(client, db, event):
  booking_id, ref = held_and_paid(client, db, event)
  r = send_webhook(client, "evt_1", ref, status="failed")
  assert r.json()["status"] == "ignored"
  assert seat_status(db, 1) == "HELD"


def test_late_payment_needs_refund(client, db, event):
  booking_id, ref = held_and_paid(client, db, event)

  # fake the clock: both deadlines are in the past
  db.execute(text("UPDATE bookings SET expires_at = now() - interval '1 minute' WHERE id = :id"), {"id": booking_id})
  db.execute(text("UPDATE seats SET hold_expires_at = now() - interval '1 minute' WHERE booking_id = :id"), {"id": booking_id})
  db.commit()

  r = send_webhook(client, "evt_1", ref)
  assert r.json()["status"] == "REFUND_REQUIRED"
  assert seat_status(db, 1) == "AVAILABLE"