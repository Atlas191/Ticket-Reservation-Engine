from tests.conftest import make_user,auth
from datetime import datetime , timezone

def test_admin_creates_event(client,admin):
  # user = make_user(db,email="u@test.com",role='admin')
  now = datetime.now(timezone.utc).isoformat()

  r = client.post("/events",json={"name": "test_1","venue" : "test_pool","starts_at": now, "rows": "3", "seats_per_row": "5", "price": "200"},headers=auth(admin))
  assert r.status_code == 201, r.json()

def test_normal_user_creates_event(client,db):
  user = make_user(db,email="u@test.com")
  now = datetime.now(timezone.utc).isoformat()

  r = client.post("/events",json={"name": "test_1","venue" : "test_pool","starts_at": now, "rows": "3", "seats_per_row": "5", "price": "200"},headers=auth(user))
  assert r.status_code == 403, r.json()

def test_unknown_event(client,db):
  user = make_user(db,email="u@test.com")
  r = client.get("/events/1/seats",headers=auth(user))
  assert r.status_code == 404, r.json()