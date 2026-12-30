import io
from zipfile import ZipFile

import pytest
from conftest import ask, client, meta, publish, upload
from fastapi import HTTPException

from app.db import Database
from app.parsing import checked_url, extract_article, parse_pages, split


def docx(text):
    b = io.BytesIO()
    with ZipFile(b, "w") as z:
        z.writestr(
            "word/document.xml",
            f'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>{text}</w:t></w:r></w:p></w:body></w:document>'.encode(),
        )
    return b.getvalue()


def pdf():
    # Minimal original two-page PDF built with pypdf, with searchable text.
    from pypdf import PdfWriter
    from pypdf.generic import DecodedStreamObject
    from pypdf.generic import DictionaryObject as D
    from pypdf.generic import NameObject as N

    w = PdfWriter()
    font = w._add_object(
        D({N("/Type"): N("/Font"), N("/Subtype"): N("/Type1"), N("/BaseFont"): N("/Helvetica")})
    )
    for text in ("Campus policy", "Graduation requires a report"):
        p = w.add_blank_page(595, 842)
        p[N("/Resources")] = D({N("/Font"): D({N("/F"): font})})
        stream = DecodedStreamObject()
        stream.set_data(f"BT /F 16 Tf 20 700 Td ({text}) Tj ET".encode())
        p[N("/Contents")] = w._add_object(stream)
    b = io.BytesIO()
    w.write(b)
    return b.getvalue()


@pytest.mark.parametrize(
    ("name", "data", "exact"),
    [
        ("rule.docx", docx("实验报告采用双面打印。"), "双面打印"),
        ("demo.md", "## 标题\n每周五开放领用".encode(), "开放领用"),
        ("doc.txt", "运动器材每人限领两件。".encode("gb18030"), "运动器材"),
        ("test.pdf", pdf(), "Graduation"),
    ],
)
def test_formats(boss, name, data, exact):
    r = upload(boss, name, data)
    assert r.status_code == 200, r.text
    d = boss.get("/api/documents/" + str(r.json()["id"])).json()
    assert exact in d["version"]["content"]
    if name.endswith("pdf"):
        assert d["chunks"][1]["page"] == 2
        assert boss.get(f"/api/documents/{r.json()['id']}/pdf/1").content == data


@pytest.mark.parametrize(
    ("name", "data", "code"),
    [
        ("a.exe", b"invalid", 415),
        ("a.txt", b" ", 422),
        ("b.pdf", b"broken", 422),
        ("c.docx", b"bad", 422),
        ("d.txt", b"a" * 240001, 413),
        ("e.txt", b"x" * 10590000, 413),
    ],
)
def test_invalid_import(boss, name, data, code):
    assert upload(boss, name, data).status_code == code
    assert len(boss.get("/api/library").json()["documents"]) == 16


def test_pdf_scope(boss, app):
    did = upload(boss, "a.pdf", pdf(), scope="admin").json()["id"]
    u = client(app)
    u.post("/api/guest")
    assert u.get(f"/api/documents/{did}/pdf/1").status_code == 404


def test_article_clean():
    page = "<title>政策标题</title><nav>other</nav><article><p>学生可在<em>三天内</em>申请隐私保护。</p><script>hidden()</script><p>测试网页第二段，请携带学生证或有效证件到图书馆前台办理相关手续。</p></article>"
    actual = extract_article(('<meta charset="utf-8">' + page).encode())
    assert (
        "三天内" in actual["text"] and "other" not in actual["text"] and "hidden" not in actual["text"]
    )
    with pytest.raises(HTTPException):
        extract_article(b"<title>x</title><p>nothing</p>")


@pytest.mark.parametrize(
    "url",
    [
        "http://www.uwh.edu.cn/item",
        "https://sample.example.edu/",
        "https://www.uwh.edu.cn:8888/file",
        "file:///data/example",
        "https://localhost/test",
    ],
)
def test_allowlist(url):
    with pytest.raises(HTTPException):
        checked_url(url, ("www.uwh.edu.cn",))


def test_parser_limits_and_overlap():
    blocks = list(split("文" * 650))
    assert len(blocks) == 3 and max(map(len, blocks)) <= 280
    assert sum(map(len, blocks)) == 706
    data = parse_pages([(1, "标题\n这里是第一部分的研究正文"), (2, "这里是第二部分的研究正文")], "PDF")
    assert len(data.blocks) == 2 and data.blocks[0][0] == 1 and "第二" not in data.blocks[0][1]


def test_versions_and_withdrawal(boss, app):
    u = client(app)
    u.post("/api/guest")
    d = publish(boss)
    did = d["id"]
    obj = ask(u, "校车乘车凭证是什么")
    assert "学生证" in obj[1]["text"]
    path = "/api/chats/" + str(obj[-1]["chat_id"])
    d2 = publish(
        boss, "校车乘车凭证改为校园卡，不再使用旧凭证。", did, expected_version=1, label="新版"
    )
    assert d2["current_version"] == 2
    assert u.get(path).json()[0]["mode"] == "withdrawn"
    assert u.get(f"/api/documents/{did}?version=1").status_code == 404
    assert "校园卡" in ask(u, "校车乘车凭证是什么")[1]["text"]
    route = f"/api/admin/documents/{did}"
    diff = boss.get(route + "/diff?version=1").json()["diff"]
    assert any(v.startswith("+校车") for v in diff)
    assert boss.post(route + "/restore?version=1&expected=1").status_code == 409
    assert boss.post(route + "/restore?version=1&expected=2").json()["current_version"] == 3
    assert "学生证" in ask(u, "校车乘车凭证是什么")[1]["text"]
    assert boss.delete(route + "?expected=2").status_code == 409
    assert boss.delete(route + "?expected=3").status_code == 200
    assert u.get(f"/api/documents/{did}").status_code == 404
    assert u.get(path).json()[0]["refs"] == []
    assert ask(u, "校车乘车凭证是什么")[-1]["mode"] == "refused"


def test_status_dates_and_scope(boss, app):
    u = client(app)
    u.post("/api/guest")
    did = publish(boss)["id"]
    p = f"/api/admin/documents/{did}"

    def change(**changes):
        data = meta(expected_version=1, **changes)
        data.pop("label")
        return boss.patch(p, json=data)

    assert change(ends="2026-02-30").status_code == 422
    assert change(ends="2026-01-01", starts="2026-05-03").status_code == 422
    assert change(scope="department").status_code == 422
    for kw in [
        dict(active=False),
        dict(ends="2020-01-01"),
        dict(starts="2099-01-01"),
        dict(scope="admin"),
    ]:
        assert not change(**kw).is_error
        assert u.get("/api/documents/" + str(did)).status_code == 404
        assert ask(u, "校车乘车凭证是什么")[-1]["mode"] == "refused"
    assert change().status_code == 200
    assert u.get("/api/documents/" + str(did)).status_code == 200


def test_category_operations(boss):
    p = "/api/admin/categories"
    cid = boss.post(p, json={"name": "自定义分类"}).json()["id"]
    assert boss.post(p, json={"name": "自定义分类"}).status_code == 409
    assert boss.post(p + "?cid=" + str(cid), json={"name": "改名"}).status_code == 200
    assert boss.delete(p + "/1").status_code == 409
    assert boss.delete(p + "/" + str(cid)).status_code == 200


def test_seed_idempotent(boss, app):
    app.state.db.init()
    assert len(boss.get("/api/library").json()["documents"]) == 16


def test_empty_library(tmp_path):
    database = Database(tmp_path / "empty.db")
    database.init(False)
    with database.transaction() as db:
        assert not db.execute("select count(*) from documents").fetchone()[0]


def test_article_transport_initialization_error(boss, monkeypatch):
    def unavailable(*args, **kwargs):
        raise FileNotFoundError("missing TLS bundle")

    monkeypatch.setattr("app.parsing.httpx.stream", unavailable)
    response = boss.post("/api/admin/import-url", json={"url": "https://www.uwh.edu.cn/item"})
    assert response.status_code == 502 and "粘贴正文" in response.text
    assert "missing TLS bundle" not in response.text
