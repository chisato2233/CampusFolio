"""Short SQLite transactions. No network requests are made inside write transactions."""

import json
import sqlite3
import time
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path

from .config import ASSETS


def now():
    return int(time.time())


def today():
    return datetime.now(timezone(timedelta(hours=8))).date().isoformat()


def audit(db, user, action, target=""):
    db.execute(
        "INSERT INTO audits(actor,action,target,created) VALUES(?,?,?,?)",
        (user["username"] if user else "system", action, str(target)[:180], now()),
    )


def changed(db):
    db.execute("UPDATE meta SET rev=rev+1 WHERE id=1")


def many(db, sql, args=()):
    return [dict(r) for r in db.execute(sql, args)]


def one(db, sql, args=()):
    r = db.execute(sql, args).fetchone()
    return dict(r) if r is not None else None


class Database:
    def __init__(self, path: Path):
        self.path = path

    @contextmanager
    def transaction(self, write=False):
        db = sqlite3.connect(str(self.path), timeout=8, isolation_level=None)
        db.row_factory = sqlite3.Row
        try:
            db.execute("PRAGMA foreign_keys=ON")
            db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            yield db
            db.commit()
        except BaseException:
            db.rollback()
            raise
        finally:
            db.close()

    def init(self, seed=True):
        from .features import provision
        from .library import add_version
        from .parsing import parse_text

        self.path.parent.mkdir(parents=True, exist_ok=True)
        db = sqlite3.connect(self.path)
        try:
            db.executescript((ASSETS / "app" / "schema.sql").read_text(encoding="utf8"))
        finally:
            db.close()
        with self.transaction(True) as db:
            if db.execute("SELECT rev FROM meta").fetchone()[0] != 0:
                provision(db)
                return
            for cat in ["学业与毕业", "奖助与评优", "校园生活", "权益与纪律", "其他"]:
                db.execute("INSERT OR IGNORE INTO categories(name) VALUES(?)", (cat,))
            if seed:
                seeds = json.loads((ASSETS / "app" / "samples.json").read_text("utf8"))
                docs = {}
                for item in seeds:
                    cat = one(db, "SELECT id FROM categories WHERE name=?", (item["category"],))["id"]
                    doc = db.execute(
                        """INSERT INTO documents(category_id,title,scope,current_version,updated,sample_key)
                        VALUES(?,?,'public',1,?,?)""",
                        (cat, item["title"], now(), item["key"]),
                    ).lastrowid
                    docs[item["key"]] = doc
                    add_version(
                        db,
                        doc,
                        1,
                        item["date"] + " 要点",
                        item["url"],
                        parse_text("\n".join(item["paragraphs"]), "要点整理"),
                    )
                for q, key, needle in json.loads((ASSETS / "app" / "examples.json").read_text("utf8")):
                    db.execute(
                        "INSERT INTO cases(question,expected,rejection,needle,created) VALUES(?,?,?,?,?)",
                        (q, docs[key] if key else None, int(not key), needle, now()),
                    )
                audit(db, None, "安装示例资料", len(seeds))
            changed(db)
