"""Human review, retrieval regression and scoped dashboard."""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from .auth import admin, instance
from .config import PROMPT_VERSION
from .db import audit, many, now, one
from .library import catalog

router = APIRouter(prefix="/api/admin")


@router.get("/stats")
def stats(request: Request, user=Depends(admin)):
    state = instance(request)
    with state.db.transaction() as db:
        totals = one(
            db,
            """SELECT count(*) total,round(avg(elapsed),1) ms,round(avg(search_ms),2) search_ms,
          count(*) FILTER(WHERE vote=1) good,count(*) FILTER(WHERE vote=-1) bad,
          count(*) FILTER(WHERE mode='refused') refused,count(*) FILTER(WHERE mode='deepseek') ai,
          count(*) FILTER(WHERE mode='fallback') fallback FROM turns""",
        )
        docs = catalog(db, user)
        return dict(
            totals,
            prompt=PROMPT_VERSION,
            documents=len(docs),
            blocks=sum(d["blocks"] for d in docs),
            people=one(db, "SELECT count(*) n FROM users WHERE role!='guest'")["n"],
            hot=many(
                db,
                "SELECT question, count(*) n FROM turns GROUP BY question ORDER BY n DESC,MAX(id) DESC LIMIT 6",
            ),
            days=many(
                db,
                """SELECT date(created,'unixepoch','+8 hours') day,count(*) n FROM turns
               WHERE created>=? GROUP BY day ORDER BY day""",
                (now() - 7 * 86400,),
            ),
            events=many(db, "SELECT * FROM audits ORDER BY id DESC LIMIT 80"),
        )


@router.get("/reviews")
def reviews(
    request: Request, kind: Literal["all", "refused", "bad", "open"] = "all", user=Depends(admin)
):
    where = {
        "all": "1",
        "refused": "mode='refused'",
        "bad": "vote=-1",
        "open": "(vote=-1 OR mode='refused') AND review=''",
    }[kind]
    with instance(request).db.transaction() as db:
        return many(
            db,
            f"""SELECT id,question,mode,vote,comment,answer,review,created,elapsed
                  FROM turns WHERE {where} ORDER BY id DESC LIMIT 150""",
        )


class Note(BaseModel):
    note: str = Field(max_length=200)


@router.put("/reviews/{tid}")
def review(tid: int, data: Note, request: Request, user=Depends(admin)):
    with instance(request).db.transaction(True) as db:
        if not db.execute("UPDATE turns SET review=? WHERE id=?", (data.note.strip(), tid)).rowcount:
            raise HTTPException(404, "记录已删除")
        audit(db, user, "标注问答", tid)
        return {"ok": True}


class Case(BaseModel):
    question: str = Field(min_length=2, max_length=400)
    expected: int | None = None
    needle: str = Field(default="", max_length=80)


@router.post("/cases")
def create_case(data: Case, request: Request, user=Depends(admin)):
    with instance(request).db.transaction(True) as db:
        if data.expected is not None and not one(
            db, "SELECT 1 FROM documents WHERE id=?", (data.expected,)
        ):
            raise HTTPException(422, "目标资料不存在")
        q = data.question.strip()
        if len(q) < 2:
            raise HTTPException(422, "请输入有效问题")
        if one(db, "SELECT 1 FROM cases WHERE question=?", (q,)):
            raise HTTPException(409, "相同样例已存在")
        db.execute(
            "INSERT INTO cases(question,expected,rejection,needle,created) VALUES(?,?,?,?,?)",
            (q, data.expected, int(data.expected is None), data.needle.strip(), now()),
        )
        audit(db, user, "新增评测样例")
        return {"ok": True}


@router.delete("/cases/{case_id}")
def delete_case(case_id: int, request: Request, user=Depends(admin)):
    with instance(request).db.transaction(True) as db:
        db.execute("DELETE FROM cases WHERE id=?", (case_id,))
        audit(db, user, "删除评测样例", case_id)
        return {"ok": True}


@router.get("/cases")
def cases(request: Request, user=Depends(admin)):
    state = instance(request)
    with state.db.transaction() as db:
        idx = state.cache.get(db, user)
        rows = many(
            db,
            "SELECT c.*,d.title FROM cases c LEFT JOIN documents d ON c.expected=d.id ORDER BY c.id DESC",
        )
    for case in rows:
        r = idx.search(case["question"], limit=3)
        rank = (
            next(
                (
                    i
                    for i, ref in enumerate(r.refs, 1)
                    if ref["doc_id"] == case["expected"] and case["needle"] in ref["text"]
                ),
                0,
            )
            if r.accepted
            else 0
        )
        case.update(
            rank=rank,
            hit=not r.accepted if case["rejection"] else bool(rank),
            actual=r.refs[0]["title"] if r.accepted else "拒答",
            evidence=r.refs[0]["text"] if r.accepted else r.reason,
        )
    return rows
