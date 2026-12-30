"""Exercise both sides of claim checks with invented rules, without network calls."""

import json

import httpx
import pytest
from conftest import ask, publish

from app.qualifiers import check_references
from app.retrieval import Index
from benchmark.recheck import measure, summary


def ref(text, title="服务办事指南"):
    return {"doc_id": 1, "title": title, "text": text, "seq": 1}


@pytest.mark.parametrize(
    ("question", "irrelevant", "supported"),
    [
        ("毕业典礼具体日期是哪天", "毕业证书申领日期为三月。", "毕业仪式于6月12日举行。"),
        ("实训中心在几楼", "实训中心位于一号楼。", "中心在行政楼五层。"),
        ("登记定位半径是多少米", "登记时间为10点。", "登记范围半径为250米。"),
        ("校园通行证丢失如何补办", "通行证用于入校。", "通行证遗失后请到管理处补领。"),
        ("春季奖项的评选月份是几月", "春季奖项共设三档。", "本奖项每年3月评选。"),
        ("展厅每周几开放", "展厅开放时间以现场为准。", "每星期三开放。"),
    ],
)
def test_qualify_evidence(question, irrelevant, supported):
    bad = ref(irrelevant)
    good = ref(supported)
    screened, reason = check_references(question, [bad, good])
    assert not screened and reason
    assert check_references(question, [good, bad]) == ([good], "")


def test_body_required_for_measurement_not_title():
    data = ref("活动需凭证入场。", "展厅活动位于三楼")
    assert not check_references("展厅活动在几楼", [data])[0]
    assert check_references("展厅活动的入场条件是什么", [data]) == ([data], "")
    assert check_references("展厅在几楼", []) == ([], "")


def test_study_control_and_application_default():
    index = Index([ref("申请毕业证书的具体日期为6月15日，毕业审核通过后领取。", "毕业证书办理办法")])
    q = "毕业典礼的具体日期是哪天"
    baseline = index.search(q, "hybrid")
    current = index.search(q)
    assert baseline.accepted and not current.accepted and current.missing_detail
    assert baseline.refs == current.refs


def test_unsupported_request_stays_local_and_history_has_no_evidence(boss, app):
    calls = []

    def handler(req):
        calls.append(req)
        return httpx.Response(500)

    app.state.key = "testing-only"
    app.state.transport = httpx.MockTransport(handler)
    publish(boss, "星舟服务中心负责办理手续。星舟服务中心接待学生来访。", title="星舟服务中心办事须知")
    events = ask(boss, "星舟服务中心在几楼", ai=True)
    assert events[0]["refs"] == [] and events[-1]["mode"] == "refused"
    assert "楼层" in events[1]["text"] and calls == []
    history = boss.get(f"/api/chats/{events[-1]['chat_id']}").json()
    assert history[0]["mode"] == "refused" and "负责办理手续" not in json.dumps(
        history, ensure_ascii=False
    )


def test_protocol_measures_without_exporting_passages():
    q = "星舟服务中心在几楼"
    idx = Index([ref("星舟服务中心位于教学楼三层，服务时间以公告为准。")])
    row = measure(idx, {"service": 1}, {"query": q, "key": "service", "needle": "三层"})
    assert row["shown_rank"] == row["rank"] == 1
    assert "服务时间以公告为准" not in json.dumps(row, ensure_ascii=False)
    assert summary([row], "checked")["served3"] == 1
    with pytest.raises(ValueError, match="annotation"):
        measure(idx, {"service": 1}, {"query": q, "key": "service", "needle": "五层"})
