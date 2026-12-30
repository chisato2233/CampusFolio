import pytest
from conftest import account, ask


def test_builtin_cases(boss):
    cases = boss.get("/api/admin/cases").json()
    assert len(cases) == 20
    assert [r["question"] for r in cases if not r["hit"]] == []


@pytest.mark.parametrize(
    ("first", "second", "needle"),
    [
        ("图书馆可以借几本书？", "那可以续借多久？", "30 天"),
        ("国家奖学金多少钱？", "大一可以申请吗？", "大一"),
        ("学生晚间签到时间", "那在哪里签到？", "所在地"),
        ("毕业设计正文多少字？", "摘要呢？", "300"),
        ("校内一等奖学金金额", "那二等奖呢？", "1200"),
        ("宿舍能用电饭煲吗？", "图书馆可以借多少本？", "20 册"),
    ],
)
def test_followup(c, first, second, needle):
    c.post("/api/guest")
    first_ask = ask(c, first)
    assert first_ask[-1]["mode"] == "extract"
    last = ask(c, second, first_ask[-1]["chat_id"])
    assert last[0]["refs"] and needle in last[0]["refs"][0]["text"], last


@pytest.mark.parametrize(
    "q",
    [
        "我的奖学金发到哪个银行卡？",
        "奖学金什么时候到账",
        "图书馆的门禁怎么预约",
        "毕业论文查重率要低于多少",
        "毕业要求的学分是多少",
    ],
)
def test_missing_field(c, q):
    c.post("/api/guest")
    r = ask(c, q)
    assert not r[0]["refs"] and r[-1]["mode"] == "refused"


def test_feedback_stats_and_review(boss):
    r = ask(boss, "校内一等奖学金多少元")[-1]
    tid = r["id"]
    assert (
        boss.put(f"/api/turns/{tid}/vote", json={"vote": -1, "comment": "建议补充"}).status_code == 200
    )
    ask(boss, "学校停车场免费吗")
    assert len(boss.get("/api/admin/reviews?kind=open").json()) == 2
    assert boss.put(f"/api/admin/reviews/{tid}", json={"note": "已复核"}).status_code == 200
    assert len(boss.get("/api/admin/reviews?kind=open").json()) == 1
    s = boss.get("/api/admin/stats").json()
    assert s["total"] == 2 and s["bad"] == 1 and s["refused"] == 1
    assert boss.put(f"/api/turns/{tid}/vote", json={"vote": 1}).status_code == 200
    assert boss.get("/api/admin/stats").json()["good"] == 1


def test_create_evaluate_remove(boss):
    p = "/api/admin/cases"
    row = dict(question="毕业设计字数", expected=1, needle="12000")
    assert boss.post(p, json=row).status_code == 200
    assert boss.post(p, json=row).status_code == 409
    test = boss.get(p).json()[0]
    assert test["hit"]
    assert boss.delete(p + "/" + str(test["id"])).status_code == 200
    assert len(boss.get(p).json()) == 20


def test_history_persistence(c, app):
    account(c)
    r = ask(c, "什么时候晚间签到")[-1]
    path = f"/api/chats/{r['chat_id']}"
    assert c.patch(path, json={"title": "自定义标题"}).status_code == 200
    c.post("/api/logout")
    account(c, "login")
    assert c.get("/api/chats").json()[0]["title"] == "自定义标题"
    assert len(c.get(path).json()) == 1
    assert c.delete(path).status_code == 200
    assert c.get(path).status_code == 404


def test_live_app_schema_and_static(c):
    assert c.get("/api/health").json()["status"] == "ok"
    assert "/api/ask" in c.get("/openapi.json").json()["paths"]
    if c.app.state.config.ui.is_dir():
        r = c.get("/")
        assert r.status_code == 200 and "章阅" in r.text
