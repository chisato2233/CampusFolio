from conftest import account, ask, client, meta, publish


def test_unauthenticated_requests_denied(c):
    for p in ("library", "chats", "admin/stats", "documents/1"):
        assert c.get("/api/" + p).status_code == 401


def test_bootstrap_protected(app, c):
    other = client(app, "192.0.2.6")
    data = dict(username="test", name="demo", password="12345678")
    assert other.post("/api/auth/setup", json=data).status_code == 403
    assert c.post("/api/auth/register", json=data).status_code == 409
    assert c.post("/api/auth/setup", json=data).status_code == 200
    assert c.post("/api/auth/setup", json=data).status_code == 409
    assert c.get("/api/session").json()["user"]["role"] == "admin"


def test_login_rotation_and_password_change(c, app):
    account(c)
    old = c.cookies["folio_session"]
    other = client(app)
    account(other, "login")
    assert c.post("/api/password", json={"old": "wrong", "new": "new-password"}).status_code == 422
    assert (
        c.post("/api/password", json={"old": "pass_for_tests", "new": "new-password"}).status_code
        == 200
    )
    assert c.cookies["folio_session"] != old
    assert other.get("/api/library").status_code == 401
    assert c.post("/api/logout").status_code == 200
    assert c.get("/api/library").status_code == 401
    assert (
        c.post("/api/auth/login", json=dict(username="manager", password="pass_for_tests")).status_code
        == 401
    )
    account(c, "login", pw="new-password")


def test_account_safety(boss):
    self = boss.get("/api/session").json()["user"]
    assert "password" not in self
    assert (
        boss.patch(
            f"/api/admin/users/{self['id']}", json=dict(role="student", enabled=False)
        ).status_code
        == 422
    )
    assert (
        boss.post(
            "/api/auth/register", json=dict(username="MANAGER", name="dup", password="12345678")
        ).status_code
        == 409
    )
    assert (
        boss.post("/api/auth/register", json=dict(username="no", name="no", password="123")).status_code
        == 422
    )


def test_csrf_and_headers(c, app):
    r = c.post("/api/guest", headers={"Origin": "https://other.example"})
    assert r.status_code == 403
    c.headers.pop("X-Campus")
    assert c.post("/api/guest").status_code == 403
    assert c.get("/api/session", headers={"Host": "other.example"}).status_code == 400
    r = c.post("/api/guest", headers={"X-Campus": "1"})
    assert (
        "HttpOnly" in r.headers["set-cookie"] and "samesite=strict" in r.headers["set-cookie"].lower()
    )
    assert r.headers["cache-control"] == "no-store"


def test_student_permissions_and_revocation(boss, app):
    u = client(app)
    user = account(u, "register", "alice")
    assert u.get("/api/admin/users").status_code == 403
    assert (
        u.post("/api/admin/documents", json=dict(meta(), text="一二三四五六七八九十")).status_code
        == 403
    )
    url = "/api/admin/users/" + str(user["id"])
    assert boss.patch(url, json=dict(role="student", enabled=False)).status_code == 200
    assert u.get("/api/library").status_code == 401
    assert (
        u.post("/api/auth/login", json=dict(username="alice", password="pass_for_tests")).status_code
        == 401
    )


def test_guest_expiry_cleanup(c, app):
    uid = c.post("/api/guest").json()["id"]
    ask(c, "宿舍可以用电水壶吗")
    with app.state.db.transaction(True) as db:
        db.execute("UPDATE sessions SET expires=0")
    assert c.get("/api/library").status_code == 401
    assert c.post("/api/guest").json()["id"] != uid
    with app.state.db.transaction() as db:
        assert db.execute("SELECT count(*) FROM turns").fetchone()[0] == 0


def test_department_vs_member(boss, app):
    did = publish(boss, scope="department", department="教务处")["id"]
    member = publish(boss, scope="member")["id"]
    guest = client(app)
    guest.post("/api/guest")
    u = client(app)
    uid = account(u, "register", "learner")["id"]
    assert u.get(f"/api/documents/{member}").status_code == 200
    assert guest.get(f"/api/documents/{member}").status_code == 404
    assert u.get(f"/api/documents/{did}").status_code == 404
    assert did not in [r["id"] for r in u.get("/api/library?manage=true").json()["documents"]]
    assert (
        boss.patch(
            f"/api/admin/users/{uid}", json=dict(role="student", department="教务处", enabled=True)
        ).status_code
        == 200
    )
    account(u, "login", "learner")
    assert u.get(f"/api/documents/{did}").status_code == 200


def test_separate_conversations(boss, app):
    u = client(app)
    account(u, "register", "alice")
    obj = ask(boss, "毕业论文的字数要求")[-1]
    path = "/api/chats/" + str(obj["chat_id"])
    assert u.get(path).status_code == 404
    assert u.patch(path, json=dict(title="冒用")).status_code == 404
    assert u.delete(path).status_code == 404
    assert u.post("/api/ask", json=dict(question="还有呢", chat_id=obj["chat_id"])).status_code == 404
    assert u.put(f"/api/turns/{obj['id']}/vote", json={"vote": 1}).status_code == 404


def test_login_throttle(c):
    for _ in range(15):
        assert (
            c.post("/api/auth/login", json={"username": "none", "password": "12345678"}).status_code
            == 401
        )
    assert (
        c.post("/api/auth/login", json={"username": "none", "password": "12345678"}).status_code == 429
    )
