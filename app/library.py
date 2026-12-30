"""Revisioned library. A document points to one immutable version at a time."""

import re
from datetime import date
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field

from .db import audit, changed, many, now, one, today
from .features import persist
from .parsing import Parsed, checked_url


class Meta(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    title: str = Field(min_length=2, max_length=100)
    category_id: int
    scope: Literal["public", "member", "department", "admin"] = "public"
    department: str = Field(default="", max_length=60)
    starts: str = ""
    ends: str = ""
    active: bool = True
    expected_version: int | None = None

    def validate_fields(self, db):
        if not one(db, "SELECT 1 FROM categories WHERE id=?", (self.category_id,)):
            raise HTTPException(422, "请选择现有分类")
        if self.scope == "department" and not self.department:
            raise HTTPException(422, "请填写指定部门")
        try:
            for v in (self.starts, self.ends):
                if v and (
                    not re.fullmatch(r"\d{4}-\d{2}-\d{2}", v) or date.fromisoformat(v).isoformat() != v
                ):
                    raise ValueError
        except ValueError as e:
            raise HTTPException(422, "日期格式应为 YYYY-MM-DD") from e
        if self.ends and self.starts > self.ends:
            raise HTTPException(422, "截止日期不能早于生效日期")


class Publication(Meta):
    label: str = Field(min_length=1, max_length=50)
    source: str = Field(default="", max_length=800)


class TextPublication(Publication):
    text: str = Field(min_length=6, max_length=240000)


DOCS = """SELECT d.*,v.id version_id,v.label,v.source,v.kind,c.name category,
         (SELECT count(*) FROM chunks b WHERE b.version_id=v.id) blocks
         FROM documents d JOIN categories c ON c.id=d.category_id
         JOIN versions v ON d.id=v.doc_id AND v.version=d.current_version """


def effective(doc):
    day = today()
    return bool(doc["active"] and doc["starts"] <= day and (not doc["ends"] or doc["ends"] >= day))


def allowed(doc, user):
    return effective(doc) and (
        doc["scope"] == "public"
        or user["role"] == "admin"
        or (
            user["role"] == "student"
            and (
                doc["scope"] == "member"
                or (
                    doc["scope"] == "department"
                    and doc["department"]
                    and doc["department"] == user["department"]
                )
            )
        )
    )


def catalog(db, user, manage=False):
    docs = many(db, DOCS + " ORDER BY d.updated DESC,d.id ASC")
    return [
        dict(d, effective=effective(d))
        for d in docs
        if allowed(d, user) or (manage and user["role"] == "admin")
    ]


def require_doc(db, did, user, manage=False):
    doc = one(db, DOCS + " WHERE d.id=?", (did,))
    if not doc or not (allowed(doc, user) or (manage and user["role"] == "admin")):
        raise HTTPException(404, "文档不可用或无权访问")
    return doc


def read_doc(db, did, user, version=None):
    admin = user["role"] == "admin"
    doc = require_doc(db, did, user, admin)
    if not admin and version is not None and version != doc["current_version"]:
        raise HTTPException(404, "引用版本已更新")
    v = one(
        db,
        "SELECT id,version,label,kind,source,content,created FROM versions WHERE doc_id=? AND version=?",
        (did, version or doc["current_version"]),
    )
    if not v:
        raise HTTPException(404, "找不到该版本")
    history = (
        many(
            db,
            "SELECT version,label,kind,created FROM versions WHERE doc_id=? ORDER BY version DESC",
            (did,),
        )
        if admin
        else []
    )
    return {
        "document": doc,
        "version": v,
        "history": history,
        "chunks": many(
            db, "SELECT seq,page,text FROM chunks WHERE version_id=? ORDER BY seq", (v["id"],)
        ),
    }


def add_version(db, did, version, label, source, parsed: Parsed):
    vid = db.execute(
        """INSERT INTO versions(doc_id,version,label,source,kind,content,pdf,created)
        VALUES(?,?,?,?,?,?,?,?)""",
        (did, version, label, source, parsed.kind, parsed.content, parsed.pdf, now()),
    ).lastrowid
    db.executemany(
        "INSERT INTO chunks(version_id,seq,page,text) VALUES (?,?,?,?)",
        [(vid, i, p, b) for i, (p, b) in enumerate(parsed.blocks, 1)],
    )

    title = db.execute("SELECT title FROM documents WHERE id=?", (did,)).fetchone()[0]
    persist(db, vid, title)


def check_revision(doc, expected):
    if doc["current_version"] != expected:
        raise HTTPException(409, "页面已过期，请重新打开最新版本")


def publish(db, user, m: Meta, parsed: Parsed | None, did=None):
    m.validate_fields(db)
    if parsed and m.source:
        checked_url(m.source)
    if did is not None:
        old = require_doc(db, did, user, True)
        check_revision(old, m.expected_version)
        version = old["current_version"] + int(parsed is not None)
    else:
        if not parsed:
            raise HTTPException(422, "需要文档内容")
        version = 1
    values = (
        m.title,
        m.category_id,
        m.scope,
        m.department if m.scope == "department" else "",
        m.starts,
        m.ends,
        int(m.active),
        version,
        now(),
    )
    if did is None:
        did = db.execute(
            """INSERT INTO documents(title,category_id,scope,department,starts,ends,active,current_version,updated)
            VALUES(?,?,?,?,?,?,?,?,?)""",
            values,
        ).lastrowid
        action = "新增资料"
    else:
        db.execute(
            """UPDATE documents SET title=?,category_id=?,scope=?,department=?,starts=?,ends=?,
            active=?,current_version=?,updated=? WHERE id=?""",
            (*values, did),
        )
        action = "发布新版本" if parsed else "修改资料设置"
    if parsed:
        add_version(db, did, version, m.label, m.source, parsed)
    elif old["title"] != m.title:
        persist(db, old["version_id"], m.title)
    audit(db, user, action, f"#{did} {m.title} V{version}")
    changed(db)
    return require_doc(db, did, user, True)


def restore(db, user, did, version, expected):
    doc = require_doc(db, did, user, True)
    check_revision(doc, expected)
    v = one(db, "SELECT * FROM versions WHERE doc_id=? AND version=?", (did, version))
    if not v or version >= expected:
        raise HTTPException(422, "请选择历史版本")
    blocks = [
        tuple(row)
        for row in db.execute(
            "SELECT page,text FROM chunks WHERE version_id=? ORDER BY seq", (v["id"],)
        )
    ]
    p = Parsed(v["kind"], v["content"], blocks, v["pdf"])
    m = Publication(
        **{k: doc[k] for k in Meta.model_fields if k != "expected_version"},
        label=f"恢复自 V{version}",
        source=v["source"],
        expected_version=expected,
    )
    return publish(db, user, m, p, did)
