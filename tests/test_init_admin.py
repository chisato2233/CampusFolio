import json

import pytest

from scripts.init_admin import create_admin
from tests.conftest import client


def test_new_credentials_login_and_idempotency(c, tmp_path):
    path = tmp_path / "private" / "admin.local.json"
    assert create_admin(c, path)
    assert not c.get("/api/session").json()["user"]
    local = json.loads(path.read_text("utf8"))
    assert local["username"] == "admin"
    assert len(local["password"]) >= 20
    assert not create_admin(c, path)
    assert json.loads(path.read_text("utf8")) == local
    assert c.post("/api/auth/login", json=local).json()["role"] == "admin"
    assert c.get("/api/admin/users").status_code == 200


def test_existing_admin_skips_generation(boss, tmp_path):
    path = tmp_path / "private" / "admin.local.json"
    assert not create_admin(boss, path)
    assert not path.exists()
    assert boss.get("/api/session").json()["user"]["username"] == "manager"


def test_existing_file_never_overwritten(c, tmp_path):
    path = tmp_path / "admin.local.json"
    path.write_text("keep", "utf8")
    with pytest.raises(FileExistsError):
        create_admin(c, path)
    assert path.read_text("utf8") == "keep"
    assert c.get("/api/session").json()["needs_setup"]


def test_nonlocal_initialization_writes_nothing(app, tmp_path):
    path = tmp_path / "private" / "admin.local.json"
    with client(app, "192.0.2.10") as remote, pytest.raises(RuntimeError, match="电脑"):
        create_admin(remote, path)
    assert not path.exists()
