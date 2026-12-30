import difflib
import sqlite3

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile
from pydantic import BaseModel, Field, ValidationError

from .auth import admin, current, instance
from .db import audit, changed, many, one
from .library import (
    Meta,
    Publication,
    TextPublication,
    catalog,
    check_revision,
    publish,
    read_doc,
    require_doc,
    restore,
)
from .parsing import fetch_article, parse_text, parse_upload

router = APIRouter(prefix="/api")


@router.get("/library")
def library(request: Request, manage: bool = False, user=Depends(current)):
    with instance(request).db.transaction() as db:
        docs = catalog(db, user, manage)
        cats = many(db, "SELECT * FROM categories ORDER BY id")
        if not (manage and user["role"] == "admin"):
            cats = [c for c in cats if any(d["category_id"] == c["id"] for d in docs)]
        return {"documents": docs, "categories": cats}


@router.get("/documents/{did}")
def detail(did: int, request: Request, version: int | None = None, user=Depends(current)):
    with instance(request).db.transaction() as db:
        return read_doc(db, did, user, version)


@router.get("/documents/{did}/pdf/{version}")
def pdf(did: int, version: int, request: Request, user=Depends(current)):
    with instance(request).db.transaction() as db:
        doc = require_doc(db, did, user, user["role"] == "admin")
        if version != doc["current_version"] and user["role"] != "admin":
            raise HTTPException(404, "文档版本已更新")
        v = one(db, "SELECT pdf FROM versions WHERE doc_id=? AND version=?", (did, version))
        if not v or not v["pdf"]:
            raise HTTPException(404, "未保存 PDF")
        return Response(
            v["pdf"],
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'inline; filename="policy-{did}-v{version}.pdf"',
                "Content-Security-Policy": "sandbox; default-src 'none'; frame-ancestors 'self'",
            },
        )


class Name(BaseModel):
    name: str = Field(min_length=1, max_length=32)


@router.post("/admin/categories")
def category(request: Request, data: Name, cid: int | None = None, user=Depends(admin)):
    name = data.name.strip()
    if not name:
        raise HTTPException(422, "请输入分类名称")
    with instance(request).db.transaction(True) as db:
        try:
            if cid is None:
                cid = db.execute("INSERT INTO categories(name) VALUES(?)", (name,)).lastrowid
            elif not db.execute("UPDATE categories SET name=? WHERE id=?", (name, cid)).rowcount:
                raise HTTPException(404, "分类不存在")
        except sqlite3.IntegrityError as err:
            raise HTTPException(409, "同名分类已存在") from err
        audit(db, user, "保存分类", name)
        changed(db)
        return {"id": cid, "name": name}


@router.delete("/admin/categories/{cid}")
def delete_category(cid: int, request: Request, user=Depends(admin)):
    with instance(request).db.transaction(True) as db:
        if one(db, "SELECT 1 FROM documents WHERE category_id=?", (cid,)):
            raise HTTPException(409, "请先移动分类内的资料")
        if not db.execute("DELETE FROM categories WHERE id=?", (cid,)).rowcount:
            raise HTTPException(404, "找不到分类")
        audit(db, user, "删除分类", cid)
        changed(db)
        return {"ok": True}


class URL(BaseModel):
    url: str = Field(max_length=800)


@router.post("/admin/import-url")
def preview_url(data: URL, request: Request, user=Depends(admin)):
    state = instance(request)
    state.rate.check(("web", user["id"]), 15)
    return fetch_article(data.url.strip(), state.config.import_hosts)


@router.post("/admin/upload")
def upload(
    request: Request,
    file: UploadFile = File(),
    metadata: str = Form(),
    did: int | None = None,
    user=Depends(admin),
):
    try:
        m = Publication.model_validate_json(metadata)
    except ValidationError as exc:
        raise HTTPException(422, "请核对文档标题、分类和版本信息") from exc
    p = parse_upload(file)
    with instance(request).db.transaction(True) as db:
        return publish(db, user, m, p, did)


@router.post("/admin/documents")
def save(request: Request, data: TextPublication, did: int | None = None, user=Depends(admin)):
    p = parse_text(data.text, "文本整理" if data.source else "手工录入")
    with instance(request).db.transaction(True) as db:
        return publish(db, user, data, p, did)


@router.patch("/admin/documents/{did}")
def settings(did: int, data: Meta, request: Request, user=Depends(admin)):
    with instance(request).db.transaction(True) as db:
        return publish(db, user, data, None, did)


@router.post("/admin/documents/{did}/restore")
def rollback(did: int, version: int, expected: int, request: Request, user=Depends(admin)):
    with instance(request).db.transaction(True) as db:
        return restore(db, user, did, version, expected)


@router.get("/admin/documents/{did}/diff")
def diff(did: int, version: int, request: Request, user=Depends(admin)):
    with instance(request).db.transaction() as db:
        doc = require_doc(db, did, user, True)
        old = one(db, "SELECT content FROM versions WHERE doc_id=? AND version=?", (did, version))
        if not old:
            raise HTTPException(404, "版本不存在")
        new = one(db, "SELECT content FROM versions WHERE id=?", (doc["version_id"],))
    return {
        "diff": list(
            difflib.unified_diff(
                old["content"].splitlines(),
                new["content"].splitlines(),
                f"V{version}",
                f"V{doc['current_version']}",
                n=1,
                lineterm="",
            )
        )
    }


@router.delete("/admin/documents/{did}")
def remove(did: int, expected: int, request: Request, user=Depends(admin)):
    with instance(request).db.transaction(True) as db:
        doc = require_doc(db, did, user, True)
        check_revision(doc, expected)
        db.execute("DELETE FROM documents WHERE id=?", (did,))
        db.execute(
            """UPDATE turns SET refs='[]',answer='引用资料已被删除。',mode='withdrawn'
            WHERE EXISTS (SELECT 1 FROM json_each(turns.refs) j WHERE json_extract(j.value,'$.doc_id')=?)""",
            (did,),
        )
        audit(db, user, "删除资料与全部版本", did)
        changed(db)
        return {"ok": True}
