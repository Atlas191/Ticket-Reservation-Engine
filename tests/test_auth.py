from tests.conftest import client,db,make_user,auth

def test_register_works(client):
  r = client.post("/auth/register", json={"email": "new@test.com", "password": "password123"})
  assert r.status_code == 201, r.json()
  assert r.json()["email"] == "new@test.com"

def test_wrong_password_gives_401(client, db):
    make_user(db, "u@test.com")   # password is "password123"
    r = client.post("/auth/login", data={"username": "u@test.com", "password": "wrongpass"})
    assert r.status_code == 401, r.json()


def test_normal_user_gets_403_on_admin_route(client, db):
    user = make_user(db, "u@test.com")
    r = client.get("/admin-only", headers=auth(user))
    assert r.status_code == 403, r.json()

def test_no_token(client,db):
   r = client.get("/me")
   assert r.status_code == 401, r.json()

def test_duplicate_email(client,db):
   make_user(db, "u@test.com")
   r = client.post("/auth/register" ,json={"email" : "u@test.com" ,"password": "wrongpass" })
   assert r.status_code == 409, r.json()

   