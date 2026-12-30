import json

import pytest
from starlette.testclient import TestClient

from app.config import Config
from app.main import create_app


@pytest.fixture()
def app(tmp_path):
    return create_app(Config(data=tmp_path, key="", seed=True, hosts=("localhost",), secure=False))


def client(app, host="127.0.0.1"):
    return TestClient(app, base_url="http://localhost", headers={"X-Campus": "1"}, client=(host, 5010))


@pytest.fixture()
def c(app):
    with client(app) as cli:
        yield cli


def account(c, action="setup", name="manager", pw="pass_for_tests"):
    r = c.post("/api/auth/" + action, json=dict(name=name, username=name, password=pw))
    assert r.status_code == 200, r.text
    return r.json()


@pytest.fixture()
def boss(c):
    account(c)
    return c


def meta(**updates):
    return dict(
        dict(
            title="校车服务规则",
            category_id=1,
            scope="public",
            label="2026版",
            active=True,
            department="",
            starts="",
            ends="",
        ),
        **updates,
    )


def publish(c, text="学生校车乘车凭证为学生证。首班校车发车时间为早上 7:45。", did=None, **updates):
    url = "/api/admin/documents" + ("?did=" + str(did) if did else "")
    r = c.post(url, json=dict(meta(**updates), text=text))
    assert r.status_code == 200, r.text
    return r.json()


def upload(c, name, b, **updates):
    return c.post(
        "/api/admin/upload", data={"metadata": json.dumps(meta(**updates))}, files={"file": (name, b)}
    )


def ask(c, q, chat_id=None, ai=False):
    resp = c.post("/api/ask", json={"question": q, "chat_id": chat_id, "use_ai": ai})
    assert resp.status_code == 200, resp.text
    lines = [json.loads(x) for x in resp.text.splitlines()]
    assert lines[-1]["type"] == "done", lines
    return lines
