"""Opaque server-side sessions; only administrators can grant a department."""

import re
import secrets
import threading
import time
from collections import deque
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pwdlib import PasswordHash
from pydantic import BaseModel, Field

from .config import SESSION_TTL
from .db import audit, many, now, one

router = APIRouter(prefix="/api")
passwords = PasswordHash.recommended()
COOKIE = "folio_session"
FIELDS = "u.id,u.username,u.name,u.role,u.department,u.enabled,u.created"


class Rate:
    def __init__(self):
        self.lock = threading.Lock()
        self.items = {}

    def check(self, key, n, window=60):
        with self.lock:
            t = time.monotonic()
            if len(self.items) > 4000:
                self.items = {k: v for k, v in self.items.items() if v and t - v[-1] < 300}
            entries = self.items.setdefault(key, deque())
            while entries and t - entries[0] > window:
                entries.popleft()
            if len(entries) >= n:
                raise HTTPException(429, "操作太频繁，请稍后再试")
            entries.append(t)


def instance(request: Request):
    return request.app.state


def local(request):
    return request.client and request.client.host in ("127.0.0.1", "::1")


def resolve(db, token):
    if not token:
        return None
    return one(
        db,
        f"""SELECT {FIELDS} FROM sessions s JOIN users u ON u.id=s.user_id
        WHERE s.token=? AND s.expires>? AND u.enabled=1""",
        (token, now()),
    )


def current(request: Request):
    with instance(request).db.transaction() as db:
        user = resolve(db, request.cookies.get(COOKIE))
    if not user:
        raise HTTPException(401, "请先登录或以访客身份进入")
    return user


def admin(user=Depends(current)):
    if user["role"] != "admin":
        raise HTTPException(403, "需要管理员权限")
    return user


def set_session(db, request, response, uid, guest=False):
    token = secrets.token_urlsafe(36)
    ttl = 3600 * 5 if guest else SESSION_TTL
    db.execute(
        "DELETE FROM sessions WHERE expires<=? OR token=?", (now(), request.cookies.get(COOKIE, ""))
    )
    db.execute(
        "DELETE FROM users WHERE id!=? AND role='guest' AND NOT EXISTS (SELECT 1 FROM sessions WHERE user_id=users.id)",
        (uid,),
    )
    db.execute("INSERT INTO sessions VALUES(?,?,?)", (token, uid, now() + ttl))
    response.set_cookie(
        COOKIE,
        token,
        max_age=ttl,
        httponly=True,
        secure=instance(request).config.secure,
        samesite="strict",
        path="/",
    )
    return resolve(db, token)


class Login(BaseModel):
    username: str = Field(min_length=3, max_length=32, pattern=r"^[a-zA-Z0-9_.-]+$")
    password: str = Field(min_length=8, max_length=128)


class Signup(Login):
    name: str = Field(min_length=1, max_length=24)


class Password(BaseModel):
    old: str = Field(max_length=128)
    new: str = Field(min_length=8, max_length=128)


def setup_needed(db):
    return one(db, "SELECT 1 FROM users WHERE role='admin' LIMIT 1") is None


@router.get("/session")
def get_session(request: Request):
    state = instance(request)
    with state.db.transaction() as db:
        user = resolve(db, request.cookies.get(COOKIE))
        needed = setup_needed(db)
        return {
            "user": user,
            "needs_setup": needed,
            "local": bool(local(request)),
            "ai": bool(state.key),
            "model": state.config.model,
            "import_hosts": state.config.import_hosts if user and user["role"] == "admin" else [],
        }


@router.post("/guest")
def guest(request: Request, response: Response):
    state = instance(request)
    state.rate.check(("guest", request.client.host), 25)
    with state.db.transaction(True) as db:
        old = resolve(db, request.cookies.get(COOKIE))
        if old:
            return old
        uid = db.execute(
            "INSERT INTO users(username,password,name,role,created) VALUES(?,'','访客','guest',?)",
            ("~" + secrets.token_hex(12), now()),
        ).lastrowid
        return set_session(db, request, response, uid, True)


@router.post("/auth/{action}")
def authenticate(
    action: Literal["login", "setup", "register"],
    data: Signup | Login,
    request: Request,
    response: Response,
):
    state = instance(request)
    state.rate.check(("auth", request.client.host), 15)
    new = action != "login"
    if new:
        if not isinstance(data, Signup) or not data.name.strip():
            raise HTTPException(422, "请填写显示名称")
        if action == "setup" and not local(request):
            raise HTTPException(403, "请在服务器本机创建首位管理员")
        secret = passwords.hash(data.password)
    else:
        with state.db.transaction() as db:
            existing = one(
                db,
                "SELECT * FROM users WHERE username=? AND enabled=1 AND role!='guest'",
                (data.username,),
            )
        if not existing or not passwords.verify(data.password, existing["password"]):
            raise HTTPException(401, "账号或密码不正确，或账号已停用")
    with state.db.transaction(True) as db:
        if new:
            if (action == "setup") != setup_needed(db):
                raise HTTPException(409, "管理员初始化状态已更改，请刷新")
            if one(db, "SELECT 1 FROM users WHERE username=?", (data.username,)):
                raise HTTPException(409, "该账号已经存在")
            uid = db.execute(
                "INSERT INTO users(username,password,name,role,created) VALUES(?,?,?,?,?)",
                (
                    data.username,
                    secret,
                    data.name.strip(),
                    "admin" if action == "setup" else "student",
                    now(),
                ),
            ).lastrowid
        else:
            if not one(
                db,
                "SELECT id FROM users WHERE id=? AND password=? AND enabled=1",
                (existing["id"], existing["password"]),
            ):
                raise HTTPException(401, "账号状态已变更")
            uid = existing["id"]
        user = set_session(db, request, response, uid)
        audit(db, user, {"setup": "初始化管理员", "login": "登录", "register": "注册"}[action])
        return user


@router.post("/logout")
def logout(request: Request, response: Response):
    with instance(request).db.transaction(True) as db:
        token = request.cookies.get(COOKIE, "")
        user = resolve(db, token)
        db.execute("DELETE FROM sessions WHERE token=?", (token,))
        if user and user["role"] == "guest":
            db.execute("DELETE FROM users WHERE id=?", (user["id"],))
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@router.post("/password")
def change_password(data: Password, request: Request, response: Response, user=Depends(current)):
    if user["role"] == "guest":
        raise HTTPException(403, "游客不能修改密码")
    state = instance(request)
    state.rate.check(("password", user["id"]), 6)
    with state.db.transaction() as db:
        old = one(db, "SELECT password FROM users WHERE id=?", (user["id"],))["password"]
    if not passwords.verify(data.old, old):
        raise HTTPException(422, "原密码不正确")
    new = passwords.hash(data.new)
    with state.db.transaction(True) as db:
        if not db.execute(
            "UPDATE users SET password=? WHERE id=? AND password=?", (new, user["id"], old)
        ).rowcount:
            raise HTTPException(409, "账号有变更，请重新登录")
        db.execute("DELETE FROM sessions WHERE user_id=?", (user["id"],))
        audit(db, user, "修改密码")
        return set_session(db, request, response, user["id"])


class UserChange(BaseModel):
    department: str = Field(default="", max_length=60)
    enabled: bool
    role: Literal["student", "admin"]


@router.get("/admin/users")
def all_users(request: Request, user=Depends(admin)):
    with instance(request).db.transaction() as db:
        return many(db, f"SELECT {FIELDS} FROM users u WHERE role!='guest' ORDER BY id")


@router.patch("/admin/users/{uid}")
def change_user(uid: int, data: UserChange, request: Request, user=Depends(admin)):
    if user["id"] == uid:
        raise HTTPException(422, "不能更改自己的权限")
    with instance(request).db.transaction(True) as db:
        if not db.execute(
            """UPDATE users SET role=?,department=?,enabled=? WHERE id=? AND role!='guest'""",
            (data.role, data.department.strip(), int(data.enabled), uid),
        ).rowcount:
            raise HTTPException(404, "未找到用户")
        db.execute("DELETE FROM sessions WHERE user_id=?", (uid,))
        audit(db, user, "变更用户权限", f"#{uid} {data.role} {'启用' if data.enabled else '停用'}")
    return {"ok": True}


class Key(BaseModel):
    key: str = Field(max_length=240)


@router.put("/admin/key")
def set_key(request: Request, data: Key, user=Depends(admin)):
    if not local(request):
        raise HTTPException(403, "仅可在服务器本机设置")
    key = data.key.strip()
    if key and not re.fullmatch(r"[a-zA-Z0-9._-]{12,240}", key):
        raise HTTPException(422, "请检查 API Key 格式")
    instance(request).key = key
    with instance(request).db.transaction(True) as db:
        audit(db, user, "更新本次运行的模型凭据")
    return {"ai": bool(key)}
