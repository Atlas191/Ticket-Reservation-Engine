from datetime import datetime, timedelta, timezone
from decimal import Decimal
import string

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.tables import Booking, Event, Seat, User


SEED_EVENTS = [
  {
    "name": "Coldplay Live",
    "venue": "DY Patil Stadium, Mumbai",
    "days_ahead": 30,
    "rows": 10,
    "seats_per_row": 10,
    "price": Decimal("500.00"),
    "payment_ref": "seed_confirm_coldplay_1",
    "booked_labels": ["A1", "A2", "A3", "B5", "B6"],
  },
  {
    "name": "Arijit Singh Live in Concert",
    "venue": "Jawaharlal Nehru Stadium, Delhi",
    "days_ahead": 14,
    "rows": 6,
    "seats_per_row": 10,
    "price": Decimal("750.00"),
    "payment_ref": "seed_confirm_arijit_1",
    "booked_labels": ["A4", "A5", "C1", "C2"],
  },
  {
    "name": "Zakir Khan Comedy Special",
    "venue": "NCPA Tata Theatre, Mumbai",
    "days_ahead": 7,
    "rows": 5,
    "seats_per_row": 8,
    "price": Decimal("450.00"),
    "payment_ref": "seed_confirm_zakir_1",
    "booked_labels": ["A1", "A2", "B3"],
  },
  {
    "name": "Sunburn Arena Goa",
    "venue": "Vagator Hilltop, Goa",
    "days_ahead": 21,
    "rows": 8,
    "seats_per_row": 12,
    "price": Decimal("1200.00"),
    "payment_ref": "seed_confirm_sunburn_1",
    "booked_labels": ["B1", "B2", "D4", "D5"],
  },
]


def _get_or_create_user(db: Session, email: str, password: str, role: str) -> tuple[User, bool]:
  existing = db.scalar(select(User).where(User.email == email))
  if existing:
    return existing, False
  user = User(
    email=email,
    password_hash=hash_password(password),
    role=role,
  )
  db.add(user)
  db.flush()
  return user, True


def seed(db: Session | None = None):
  owns_session = db is None
  if owns_session:
    db = SessionLocal()

  try:
    now = datetime.now(timezone.utc)
    admin, admin_created = _get_or_create_user(db, "admin@example.com", "admin12345", "admin")
    demo_user, demo_created = _get_or_create_user(db, "demo@example.com", "demo12345", "user")

    created_events = 0
    created_seats = 0
    created_bookings = 0
    booked_seats_count = 0

    for spec in SEED_EVENTS:
      event = db.scalar(
        select(Event).where(func.lower(Event.name) == spec["name"].lower())
      )
      if event is None:
        event = Event(
          name=spec["name"],
          venue=spec["venue"],
          starts_at=now + timedelta(days=spec["days_ahead"]),
          created_by=admin.id,
        )
        db.add(event)
        db.flush()
        created_events += 1

        seats = [
          Seat(event_id=event.id, label=f"{row}{num}", price=spec["price"])
          for row in string.ascii_uppercase[: spec["rows"]]
          for num in range(1, spec["seats_per_row"] + 1)
        ]
        db.add_all(seats)
        db.flush()
        created_seats += len(seats)

      existing_booking = db.scalar(
        select(Booking).where(Booking.payment_ref == spec["payment_ref"])
      )
      if existing_booking is None and spec["booked_labels"]:
        target_seats = db.scalars(
          select(Seat)
          .where(
            Seat.event_id == event.id,
            Seat.label.in_(spec["booked_labels"]),
            Seat.status == "AVAILABLE",
          )
          .order_by(Seat.id)
        ).all()

        if target_seats:
          total = sum((seat.price for seat in target_seats), Decimal("0.00"))
          booking = Booking(
            user_id=demo_user.id,
            event_id=event.id,
            status="CONFIRMED",
            total_amount=total,
            expires_at=now + timedelta(minutes=10),
            payment_ref=spec["payment_ref"],
          )
          db.add(booking)
          db.flush()
          created_bookings += 1

          for seat in target_seats:
            seat.status = "BOOKED"
            seat.booking_id = booking.id
            seat.hold_expires_at = None
            booked_seats_count += 1

    db.commit()
    if (
      not admin_created
      and not demo_created
      and created_events == 0
      and created_bookings == 0
    ):
      print("Already seeded")
    else:
      print(
        f"Seeded users(+{int(admin_created) + int(demo_created)}), "
        f"events(+{created_events}), seats(+{created_seats}), "
        f"confirmed bookings(+{created_bookings}, {booked_seats_count} booked seats)"
      )
  finally:
    if owns_session:
      db.close()


if __name__ == "__main__":
  seed()
