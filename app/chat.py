"""Conversation ownership, answer streaming and feedback."""

import asyncio
import json
from time import perf_counter
from typing import Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from . import generation
from .auth import COOKIE, current, instance, resolve
from .db import many, now, one
from .library import catalog
from .retrieval import contextualize

router = APIRouter(prefix="/api")
REFUSE = "现有资料没有提供足够依据。请补充制度名称或换一种问法，也可以联系相关部门核实。"


def owned(db, chat_id, user):
    chat = one(db, "SELECT * FROM chats WHERE id=? AND user_id=?", (chat_id, user["id"]))
    if not chat:
        raise HTTPException(404, "会话不存在")
    return chat


def permitted(db, user):
    return {(d["id"], d["current_version"], d["scope"]) for d in catalog(db, user)}


def visible(refs, allowed):
    return all((r["doc_id"], r["version"], r["scope"]) in allowed for r in refs)


@router.get("/chats")
def chats(request: Request, user=Depends(current)):
    with instance(request).db.transaction() as db:
        return many(
            db,
            "SELECT id,title,updated FROM chats WHERE user_id=? ORDER BY updated DESC,id DESC LIMIT 200",
            (user["id"],),
        )


@router.get("/chats/{cid}")
def read_chat(cid: int, request: Request, user=Depends(current)):
    with instance(request).db.transaction() as db:
        owned(db, cid, user)
        accessible = permitted(db, user)
        rows = many(
            db,
            """SELECT id,question,answer,mode,refs,elapsed,vote,comment,created FROM turns
                  WHERE chat_id=? ORDER BY id""",
            (cid,),
        )
        for row in rows:
            row["refs"] = json.loads(row["refs"])
            if not visible(row["refs"], accessible):
                row.update(refs=[], answer="引用版本或访问权限已变化，请重新提问。", mode="withdrawn")
        return rows


@router.delete("/chats/{cid}")
def delete_chat(cid: int, request: Request, user=Depends(current)):
    with instance(request).db.transaction(True) as db:
        owned(db, cid, user)
        db.execute("DELETE FROM chats WHERE id=?", (cid,))
        return {"ok": True}


class Title(BaseModel):
    title: str = Field(min_length=1, max_length=52)


@router.patch("/chats/{cid}")
def rename(cid: int, data: Title, request: Request, user=Depends(current)):
    if not data.title.strip():
        raise HTTPException(422, "标题不能为空")
    with instance(request).db.transaction(True) as db:
        owned(db, cid, user)
        db.execute("UPDATE chats SET title=? WHERE id=?", (data.title.strip(), cid))
        return {"ok": True}


class Vote(BaseModel):
    vote: Literal[-1, 0, 1]
    comment: str = Field(default="", max_length=300)


@router.put("/turns/{tid}/vote")
def vote(tid: int, data: Vote, request: Request, user=Depends(current)):
    with instance(request).db.transaction(True) as db:
        row = db.execute(
            """UPDATE turns SET vote=?,comment=? WHERE id=?
            AND chat_id IN (SELECT id FROM chats WHERE user_id=?)""",
            (data.vote, data.comment, tid, user["id"]),
        )
        if not row.rowcount:
            raise HTTPException(404, "回答不存在")
        return {"ok": True}


class Question(BaseModel):
    question: str = Field(min_length=1, max_length=400)
    chat_id: int | None = None
    use_ai: bool = False


def event(kind, **data):
    return json.dumps({"type": kind, **data}, ensure_ascii=False) + "\n"


def evidence_answer(refs):
    return "\n\n".join(f"{r['text']} [{i}]" for i, r in enumerate(refs[:2], 1))


@router.post("/ask")
def ask(data: Question, request: Request, user=Depends(current)):
    state = instance(request)
    start = perf_counter()
    q = data.question.strip()
    if len(q) < 2:
        raise HTTPException(422, "请输入至少两个字符的问题")
    state.rate.check(("ask", user["id"]), 60)
    cid = data.chat_id
    previous = ""
    previous_public = True
    with state.db.transaction() as db:
        if cid is not None:
            owned(db, cid, user)
            last = one(
                db,
                "SELECT context,refs,mode FROM turns WHERE chat_id=? ORDER BY id DESC LIMIT 1",
                (cid,),
            )
            if (
                last
                and last["mode"] not in ("refused", "withdrawn")
                and visible(json.loads(last["refs"]), permitted(db, user))
            ):
                previous = last["context"]
                previous_public = all(r["scope"] == "public" for r in json.loads(last["refs"]))
        context = contextualize(q, previous)
        result = state.cache.get(db, user).search(context)
        refs = result.refs if result.accepted else []
        refusal = REFUSE
        if result.missing_detail:
            refusal = f"现有资料依据不足。{result.reason}。请补充更具体的制度名称，或向主管部门核实。"
        duration = round((perf_counter() - start) * 1000, 3)
    use_ai = (
        data.use_ai
        and (context == q or previous_public)
        and bool(state.key)
        and refs
        and all(r["scope"] == "public" for r in refs)
        and user["role"] != "guest"
    )
    if use_ai:
        state.rate.check(("ai", user["id"]), 12)
        state.rate.check("ai-total", 40)
    key = state.key
    token = request.cookies.get(COOKIE)

    async def generate():
        nonlocal cid, refs
        mode = "refused" if not refs else ("deepseek" if use_ai else "extract")
        yield event("sources", refs=refs, mode=mode)
        answer = ""
        if use_ai:
            try:
                async with asyncio.timeout(50):
                    stream = generation.completion(
                        key, state.config.model, q, context, refs, state.transport
                    )
                    async for line in generation.lines(stream):
                        if line == "NO_EVIDENCE":
                            refs = []
                            answer = ""
                            mode = "refused"
                            break
                        if not generation.validated(line, refs):
                            raise ValueError
                        piece = ("\n\n" if answer else "") + line
                        yield event("delta", text=piece)
                        answer += piece
                    if not answer and mode == "deepseek":
                        raise ValueError
            except (
                httpx.HTTPError,
                ValueError,
                TypeError,
                KeyError,
                IndexError,
                AttributeError,
                OSError,  # includes TimeoutError and unavailable certificate bundles
            ):
                mode = "fallback"
                answer = ""
        if not answer:
            answer = evidence_answer(refs) if refs else refusal
            yield event("replace", text=answer, mode=mode, refs=refs)
        if await request.is_disconnected():
            return
        elapsed = round((perf_counter() - start) * 1000)
        with state.db.transaction(True) as db:
            active = resolve(db, token)
            if not active or active["id"] != user["id"] or not visible(refs, permitted(db, active)):
                yield event("error", message="会话或制度发生变化，请刷新后重试")
                return
            if cid is None:
                cid = db.execute(
                    "INSERT INTO chats(user_id,title,updated) VALUES(?,?,?)",
                    (user["id"], q[:30], now()),
                ).lastrowid
            elif not db.execute(
                "UPDATE chats SET updated=? WHERE id=? AND user_id=?", (now(), cid, user["id"])
            ).rowcount:
                yield event("error", message="原会话已删除")
                return
            tid = db.execute(
                """INSERT INTO turns(chat_id,question,context,answer,mode,refs,elapsed,search_ms,created)
                VALUES(?,?,?,?,?,?,?,?,?)""",
                (
                    cid,
                    q,
                    context,
                    answer,
                    mode,
                    json.dumps(refs, ensure_ascii=False),
                    elapsed,
                    duration,
                    now(),
                ),
            ).lastrowid
        yield event("done", id=tid, chat_id=cid, elapsed=elapsed, mode=mode)

    return StreamingResponse(
        generate(), media_type="application/x-ndjson", headers={"X-Accel-Buffering": "no"}
    )
