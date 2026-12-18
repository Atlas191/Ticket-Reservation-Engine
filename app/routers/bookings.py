from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.core.config import settings
from app.db.session import get_db
from app.deps import get_current_user
from app.models.tables import User
from app.schemas.data_models import BookingOut,PayOut
from app.services.booking_services import cancel_booking,start_payment,list_my_bookings,simulate_booking_payment

router = APIRouter(prefix="/bookings",tags=['Bookings'])


def require_payment_simulator():
  if not settings.enable_payment_simulator:
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")


@router.delete("/{booking_id}",response_model=BookingOut)
def cancel(booking_id : int, db : Session = Depends(get_db), user : User = Depends(get_current_user)):
  return cancel_booking(booking_id,user.id,db)


@router.post("/{booking_id}/pay", response_model=PayOut)
def pay(booking_id : int ,db: Session = Depends(get_db), user : User = Depends(get_current_user)):
  booking = start_payment(booking_id,user.id,db)
  return PayOut(booking_id=booking.id, payment_ref=booking.payment_ref)


@router.post("/{booking_id}/simulate-payment", dependencies=[Depends(require_payment_simulator)])
def simulate_payment(booking_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
  return simulate_booking_payment(booking_id, user.id, db)


@router.get("/me", response_model= list[BookingOut])
def my_bookings(db: Session = Depends(get_db), user : User = Depends(get_current_user)):
  return list_my_bookings(user.id, db)