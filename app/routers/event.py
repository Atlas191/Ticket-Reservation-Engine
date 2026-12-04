from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.deps import get_current_user, require_admin
from app.models.tables import User
from app.schemas.data_models import EventCreate, EventOut, EventPage, SeatOut,BookingOut,HoldIn
from app.services.event_services import create_event,list_events,get_seat_map
from app.services.booking_services import hold_seats
from app.core.rate_limit import hold_rate_limit

router = APIRouter(prefix='/events',tags=['events'])

##Used to create an event

@router.post("",response_model=EventOut,status_code=201,description="Admin creates a event")
def create(body: EventCreate, db: Session = Depends(get_db), admin : User = Depends(require_admin)):
  return create_event(body,admin.id,db)

## list all the events using skip and limit (Pagination)

@router.get("",response_model=EventPage)
def list_all(skip: int =Query(0,ge=0),limit : int = Query(1,ge=1,le=100),db: Session = Depends(get_db),user:User = Depends(get_current_user)):
  return list_events(skip, limit, db)

## Used for listing all the seats of a particular event

@router.get("/{event_id}/seats",response_model=list[SeatOut])
def seat_map(event_id : int, db: Session = Depends(get_db), user : User = Depends(get_current_user)):
  return get_seat_map(event_id,db)

## Used to Hold the seats for a specific time (eg :- 10 mins)

@router.post("/{event_id}/holds",response_model=BookingOut,status_code=201,description='Books the Seats for event',dependencies=[Depends(hold_rate_limit)])
def hold(event_id : int, body: HoldIn,db: Session = Depends(get_db),user : User = Depends(get_current_user)):
  return hold_seats(event_id,body.seat_ids,user.id,db)