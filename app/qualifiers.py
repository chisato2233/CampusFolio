"""Check the actual subject or attribute of a request after ranking, before disclosure.

These are campus vocabulary and measurement synonyms, never answer values.
Requiring a shared expression is a conservative approximation to semantic
entailment. It can still reject a paraphrase or accept a coincidental mention.
"""

import re
from dataclasses import dataclass

from .features import normalize


@dataclass(frozen=True)
class Requirement:
    name: str
    ask: re.Pattern
    evidence: re.Pattern
    title_ok: bool = False

    def supported(self, ref):
        text = ref["title"] + " " + ref["text"] if self.title_ok else ref["text"]
        return bool(self.evidence.search(normalize(text)))


def subject(words):
    pattern = re.compile(words)
    return Requirement(words.split("|")[0], pattern, pattern, True)


def field(name, ask, evidence):
    return Requirement(name, re.compile(ask), re.compile(evidence))


# Topic mentions may be inherited from the document heading. Keep unrelated
# services separate even if they often appear in the same policy.
SUBJECTS = tuple(
    subject(words)
    for words in (
        "毕业典礼|毕业仪式|授位仪式|学位授予典礼",
        "学位服|学士服|硕士服|博士服",
        "毕业照|合影|合照|集体照",
        "开学典礼|入学仪式",
        "颁奖礼|颁奖仪式|表彰大会",
        "招聘会|双选会",
        "讲座|报告会",
        "运动会|体育节",
        "宽带|宿舍网络|宿舍网|校园网|校园无线网|wi-?fi",
        "套餐|资费",
        "快递|包裹|邮寄|寄送",
        "门禁|门卡|出入卡",
        "校车|通勤车|班车",
        "停车场|停车位|车位",
        "洗衣机|洗衣房",
        "热水器|热水供应|热水服务",
        "遥控器|遥控板",
        "自习室|自修室",
        "还书柜|还书箱|自助还书机|书箱",
        "借书证|读者证",
        "挂失|报失",
        "补办|补领|补发",
        "缴费|交费|付费",
        "退款|退费|退还费用",
        "发票|收据|票据",
        "工资卡|薪资卡",
        "公示期|公示时间|公示期限|公示.{0,4}日",
        "志愿服务|志愿者|义工",
        "海报|宣传画",
        "录音|音频|录制音频",
        "录像|视频|影像",
        "短信|短消息",
    )
)

# A mention in a heading alone cannot supply a measurement or data field.
FIELDS = (
    field(
        "日期",
        r"几号|哪一天|哪天|具体日期|何日",
        r"\d{1,2}\s*[月日号]|\d{4}[-./]\d{1,2}[-./]\d{1,2}|星期|周[一二三四五六日天]|当天|次日|当日|另行通知|日期",
    ),
    field("月份", r"几月(?!个)|哪个月份", r"(?:\d|[一二三四五六七八九十])\s*月|月份|每月|另行通知"),
    field("星期", r"星期几|周几|礼拜几", r"(?:星期|周|礼拜)[一二三四五六日天末]|工作日|每天|每日"),
    field("分钟", r"几分钟|多少分钟", r"分钟|分[钟内]|小时|一刻钟"),
    field(
        "距离",
        r"多少(?:千米|公里|米)|几(?:千米|公里|米)|距离多远|有多远",
        r"\d\s*(?:[千厘毫]?米|公里|[ckm]?m\b)|公里|米以内|米范围|米半径|步行距离",
    ),
    field("半径", r"半径|定位范围|打卡范围", r"半径|定位范围|打卡范围|米[内以]|米范围"),
    field("面积", r"面积|多少平方|几平方", r"面积|平方|平米|公顷|m2\b"),
    field(
        "尺寸",
        r"尺寸|多宽|多高|长宽|多大号",
        r"尺寸|厘米|毫米|长宽|规格|大小|像素|[0-9]\s*(?:cm|mm|米|px)",
    ),
    field("楼层", r"几楼|几层|楼层", r"楼层|首层|底层|顶楼|[零一二三四五六七八九十\d负]\s*[楼层]"),
    field("材质", r"材质|什么材料制|用什么做的", r"材质|制成|材料为|采用.{1,6}材"),
    field("名次", r"排名|名次|排第几", r"排名|名次|排行|排位|排序|位列|前\s*\d"),
    field(
        "姓名", r"姓名|名单有谁|名单上有谁", r"姓名|名册|名单如下|名单见|名单详见|名单附后|名单在附件"
    ),
    field("名单", r"人员名单|获奖名单|入选名单", r"名单|名册"),
    field("下载", r"下载|怎么下载", r"下载|附件|链接|https?://"),
    field("物流单号", r"快递单号|物流单号|运单号|邮寄的单号", r"单号|物流信息|物流编号"),
)
REQUIREMENTS = SUBJECTS + FIELDS


def requirements(question):
    q = normalize(question)
    return tuple(r for r in REQUIREMENTS if r.ask.search(q))


def check_references(question, refs):
    """Keep the first candidate mandatory, then screen secondary references."""
    rules = requirements(question)
    if not rules or not refs:
        return refs, ""
    missing = next((r for r in rules if not r.supported(refs[0])), None)
    if missing is not None:
        return [], f"首位条款未说明与“{missing.name}”相关的内容"
    return [refs[0], *(r for r in refs[1:] if all(field.supported(r) for field in rules))], ""
