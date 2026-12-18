from fastapi import HTTPException,status
from sqlalchemy.orm import Session
from sqlalchemy import select
from app.models.tables import Seat,Booking,Event
from app.schemas.data_models import WebHookIn
from app.services.payment_services import process_payment_webhook
from datetime import datetime,timezone,timedelta
from app.core.config import settings
import uuid
# UUID (Universally Unique Identifier)


def hold_seats(event_id : int, seat_ids : list[int], user_id : int, db : Session) -> Booking:
  ids = sorted(set(seat_ids))
  event = db.get(Event,event_id)

  if event is None:
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,detail='There is no such event')

  stmt = (select(Seat).where(Seat.id.in_(ids),Seat.event_id == event_id)
        .order_by(Seat.id).with_for_update())
  
  seats = db.scalars(stmt).all()

  if(len(seats) != len(ids)):
    db.rollback()
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Seats not Availabe in the event')

  now = datetime.now(timezone.utc)
  for seat in seats:
    holdable = seat.status == "AVAILABLE" or (seat.status == 'HELD' and seat.hold_expires_at < now)
    if not holdable:
      db.rollback()
      raise HTTPException(status_code=status.HTTP_409_CONFLICT,detail= 'Seat not Available')
    

  expire_at_time = now + timedelta(minutes=settings.hold_minutes)

  total =0
  for seat in seats:
    total += seat.price

  new_booking = Booking(user_id = user_id, event_id = event_id,total_amount = total,status = 'HELD',expires_at = expire_at_time)

  db.add(new_booking)
  db.flush()

  for seat in seats:
    seat.status = "HELD"
    seat.booking_id = new_booking.id
    seat.hold_expires_at = expire_at_time

  db.commit()
  db.refresh(new_booking)
  return new_booking


def cancel_booking(booking_id : int, user_id : int , db : Session) ->Booking:
  stmt= (select(Booking).where(Booking.id == booking_id).with_for_update())

  booking = db.scalar(stmt)
  if booking is None or booking.user_id != user_id:
    db.rollback()
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,detail='Invalid booking id .....')

  if booking.status != 'HELD':
    db.rollback()
    raise HTTPException(status_code=status.HTTP_409_CONFLICT,detail='This seat is not held...')

  stmt2 = (select(Seat).where(Seat.booking_id == booking_id).order_by(Seat.id).with_for_update())

  seats = db.scalars(stmt2).all()

  for seat in seats:
    seat.booking_id =None
    seat.status = "AVAILABLE"
    seat.hold_expires_at = None

  booking.status = "CANCELLED"
  db.commit()
  db.refresh(booking)
  return booking


def start_payment(booking_id : int , user_id : int, db : Session) -> Booking:
  booking = db.scalar(select(Booking).where(Booking.id == booking_id).with_for_update())
  if booking is None or booking.user_id != user_id:
    db.rollback()
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND , detail= 'There is no such booking, check id or user_id')

  if booking.status != "HELD":
    db.rollback()
    raise HTTPException(status_code=status.HTTP_409_CONFLICT , detail= 'Invalid booking')

  now = datetime.now(timezone.utc)
  if booking.expires_at < now:
    db.rollback()
    raise HTTPException(status_code=status.HTTP_409_CONFLICT , detail= 'Booking has expired')

  if booking.payment_ref is None:
    booking.payment_ref = "pay_" + uuid.uuid4().hex
    #(calling pay twice returns the same ref)
  
  db.commit()
  db.refresh(booking)
  return booking


def list_my_bookings(user_id : int, db : Session) -> list[Booking]:
  stmt = (select(Booking).where(Booking.user_id == user_id).order_by(Booking.created_at.desc()).limit(50))
  return db.scalars(stmt).all()


def simulate_booking_payment(booking_id: int, user_id: int, db: Session) -> dict:
  booking = db.scalar(select(Booking).where(Booking.id == booking_id).with_for_update())
  if booking is None or booking.user_id != user_id:
    db.rollback()
    raise HTTPException(
      status_code=status.HTTP_404_NOT_FOUND,
      detail="There is no such booking, check id or user_id",
    )

  if booking.status != "HELD":
    db.rollback()
    raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Invalid booking")

  if booking.payment_ref is None:
    booking.payment_ref = "pay_" + uuid.uuid4().hex
    db.flush()

  return process_payment_webhook(
    WebHookIn(
      provider_event_id="sim_" + uuid.uuid4().hex,
      payment_ref=booking.payment_ref,
      status="succeeded",
    ),
    db,
  )

