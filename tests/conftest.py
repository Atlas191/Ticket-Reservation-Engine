import os
from dotenv import dotenv_values
import psycopg

# 1. set the environment FIRST, before anything from `app` is imported
_env = dotenv_values(".env")
os.environ["DATABASE_URL"] = _env["DATABASE_URL"].rsplit("/", 1)[0] + "/ticketdb_test"
os.environ["REDIS_URL"] = _env["REDIS_URL"].rsplit("/", 1)[0] + "/1"



_admin_url = _env["DATABASE_URL"].replace("postgresql+psycopg://", "postgresql://")
with psycopg.connect(_admin_url, autocommit=True) as conn:
  if not conn.execute("SELECT 1 FROM pg_database WHERE datname = 'ticketdb_test'").fetchone():
    conn.execute("CREATE DATABASE ticketdb_test")


# 2. only now import the app
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

import app.models
from main import App as fastapi_app
from app.db.base import Base
from app.db.session import engine, SessionLocal
from app.core.redis_client import redis_client
from app.core.security import hash_password, create_access_token
from app.models.tables import User, Event, Seat

# 3. the safety check goes AFTER engine exists
assert engine.url.database == "ticketdb_test", f"Refusing to run tests on {engine.url.database}"

@pytest.fixture(scope="session", autouse=True)
def create_tables():
  Base.metadata.drop_all(engine) 
  Base.metadata.create_all(engine)
  yield
  Base.metadata.drop_all(engine)

@pytest.fixture(autouse=True)
def clean_db():
  _truncate()
  redis_client.flushdb()
  yield
  _truncate()
  redis_client.flushdb()

@pytest.fixture
def client():
  return  TestClient(fastapi_app)

@pytest.fixture
def db():
  session = SessionLocal()
  yield session
  session.close()

def make_user(db, email, role= "user"):
  user = User(email = email, role = role, password_hash = hash_password("password123"))
  db.add(user)
  db.commit()
  db.refresh(user)
  return user

def _truncate():
  with engine.begin() as conn:
    conn.execute(text(
        "TRUNCATE users, events, seats, bookings, webhook_events RESTART IDENTITY CASCADE"
    ))

def auth(user):
  """Fake login: build a valid token directly."""
  return {"Authorization": f"Bearer {create_access_token(user.id, user.role)}"}

@pytest.fixture
def admin(db):
  return make_user(db, "admin@test.com", "admin")


@pytest.fixture
def event(db, admin):
  e = Event(name = "Test Show",venue="Test Hall",
            starts_at=datetime.now(timezone.utc) + timedelta(days=7),
            created_by=admin.id)

  db.add(e)
  db.flush()
  db.add_all([Seat(event_id=e.id, label=f"A{n}", price=Decimal("100.00")) for n in range(1, 11)])
  db.commit()
  db.refresh(e)
  return e