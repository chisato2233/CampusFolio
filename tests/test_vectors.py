"""Sparse feature persistence, migrations, withdrawal and reader isolation."""

import json

import pytest
from conftest import ask, meta, publish

from app.db import Database
from app.features import FEATURE_REVISION, normfeatures
from app.retrieval import Cache, Index

VISITOR = {"role": "guest", "department": ""}


def vector_rows(db, did):
    return db.execute(
        """SELECT f.revision, f.tf, c.text, d.title, v.version
        FROM chunk_vectors f JOIN chunks c ON c.id=f.chunk_id
        JOIN versions v ON c.version_id=v.id JOIN documents d ON v.doc_id=d.id
        WHERE d.id=? ORDER BY v.version, c.seq""",
        (did,),
    ).fetchall()


def test_published_vectors_and_response_shape(boss, app):
    doc = publish(boss)
    with app.state.db.transaction() as db:
        rows = vector_rows(db, doc["id"])
        assert rows
        for rev, tf, text, title, _ in rows:
            assert rev == FEATURE_REVISION
            assert json.loads(tf) == normfeatures(title + " " + text)
    refs = ask(boss, "校车乘车凭证是什么")[0]["refs"]
    assert refs and all("tf" not in r for r in refs)
    assert "tf" not in boss.get("/api/documents/" + str(doc["id"])).json()["chunks"][0]


def test_title_change_refreshes_features(boss, app):
    did = publish(boss)["id"]
    info = meta(expected_version=1, title="星桥通勤须知")
    info.pop("label")
    assert boss.patch(f"/api/admin/documents/{did}", json=info).status_code == 200
    with app.state.db.transaction() as db:
        ((_, tf, text, title, version),) = vector_rows(db, did)
        assert version == 1 and "星桥" in json.loads(tf)
        assert json.loads(tf) == normfeatures(title + " " + text)


def test_restore_and_delete_cascade(boss, app):
    did = publish(boss)["id"]
    publish(boss, "校车服务改为凭预约码乘车。", did=did, expected_version=1)
    url = f"/api/admin/documents/{did}"
    assert boss.post(url + "/restore?version=1&expected=2").status_code == 200
    with app.state.db.transaction() as db:
        rows = vector_rows(db, did)
        assert [r["version"] for r in rows] == [1, 2, 3]
        assert rows[0]["tf"] == rows[2]["tf"] != rows[1]["tf"]
        total = db.execute("SELECT COUNT(*) FROM chunk_vectors").fetchone()[0]
    assert boss.delete(url + "?expected=3").status_code == 200
    with app.state.db.transaction() as db:
        assert db.execute("SELECT COUNT(*) FROM chunk_vectors").fetchone()[0] == total - 3
        assert not db.execute("PRAGMA foreign_key_check").fetchall()


def test_migrate_db_without_features(tmp_path):
    data = Database(tmp_path / "migrate.sqlite")
    data.init()
    with data.transaction(True) as db:
        n = db.execute("SELECT COUNT(*) FROM chunks").fetchone()[0]
        rev = db.execute("SELECT rev FROM meta").fetchone()[0]
        db.execute("DROP TABLE chunk_vectors")
        db.execute("PRAGMA user_version=1")
    data.init()
    data.init()
    with data.transaction() as db:
        assert db.execute("SELECT COUNT(*) FROM chunk_vectors").fetchone()[0] == n > 0
        assert db.execute("SELECT rev FROM meta").fetchone()[0] == rev
        assert db.execute("PRAGMA user_version").fetchone()[0] == 2
        saved = Cache().get(db, VISITOR)
        assert saved.vectors == Index(saved.rows).vectors


def test_feature_edition_and_atomicity(tmp_path):
    data = Database(tmp_path / "revision.sqlite")
    data.init()
    with data.transaction(True) as db:
        db.execute("UPDATE chunk_vectors SET revision=0,tf='{}'")
    data.init()
    with pytest.raises(ValueError), data.transaction(True) as db:
        db.execute("DELETE FROM chunk_vectors")
        raise ValueError("rolled back")
    with data.transaction() as db:
        assert db.execute("SELECT COUNT(*) FROM chunk_vectors").fetchone()[0] > 0
        assert not db.execute(
            "SELECT 1 FROM chunk_vectors WHERE revision<>? OR tf='{}'", (FEATURE_REVISION,)
        ).fetchone()


def test_hidden_document_cannot_change_public_idf(boss, app):
    cache = Cache()
    with app.state.db.transaction() as db:
        before = cache.get(db, VISITOR)
    publish(boss, "图书馆可借图书及续借的内部记录。", scope="admin")
    with app.state.db.transaction() as db:
        after = cache.get(db, VISITOR)
        admin = cache.get(db, {"role": "admin", "department": ""})
    assert after is not before and len(admin.rows) > len(after.rows)
    assert after.vectors == before.vectors
    assert before.search("可以续借多久") == after.search("可以续借多久")
    assert admin.vectors == Index(admin.rows).vectors
