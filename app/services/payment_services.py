from sqlalchemy.orm  import Session
from sqlalchemy import select
from app.schemas.data_models import WebHookIn
from fastapi import HTTPException,status
from app.models.tables import WebhookEvent,Booking,Seat
from sqlalchemy.exc import IntegrityError
from datetime import datetime,timezone

def process_payment_webhook(data : WebHookIn, db: Session) -> dict:
  try:
    db.add(WebhookEvent(provider_event_id = data.provider_event_id, payload = data.model_dump()))
    db.flush()
  except IntegrityError:
    db.rollback()
    return {"status": "Already Processed"}
  
  # fetch the booking with payment_ref is from table

  booking = db.scalar(select(Booking).where(Booking.payment_ref == data.payment_ref).with_for_update())
  if booking is None:
    db.rollback()
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,detail="booking not found....")

  # provider says the payment did not succeed: record the event, leave the booking alone
  if data.status != "succeeded":
    db.commit()
    return {"status": "ignored"}
  
  now = datetime.now(timezone.utc)

  if booking.status == "CONFIRMED" or booking.status == "REFUND_REQUIRED":
    db.commit()
    return {"status": booking.status}

  if booking.status == "HELD" and booking.expires_at > now:
    seats = db.scalars(select(Seat).where(Seat.booking_id == booking.id).order_by(Seat.id).with_for_update()).all()
    for seat in seats:
      seat.status = "BOOKED"
      seat.hold_expires_at =None

    booking.status = "CONFIRMED"

  else:
    seats = db.scalars(select(Seat).where(Seat.booking_id == booking.id, Seat.status == "HELD").order_by(Seat.id).with_for_update()).all()
    for seat in seats:
      seat.booking_id = None
      seat.hold_expires_at = None
      seat.status = "AVAILABLE"

    booking.status = "REFUND_REQUIRED"

  db.commit()
  return {"status": booking.status}
      