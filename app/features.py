"""Corpus-independent sparse term vectors, kept with each version in SQLite."""

import json
import re
import unicodedata
from collections import Counter

# Increment this number whenever tokenization or aliases change.
FEATURE_REVISION = 1

# A controlled vocabulary for common campus aliases. No facts or answers here.
ALIASES = (
    ("国家励志奖学金", r"国励志?奖?|励志奖学金|国家励志奖学金|国家励志奖"),
    ("国家奖学金", r"国奖|国家奖学金"),
    ("国家助学金", r"国助|国家助学金"),
    ("奖学金", r"奖学金|奖金额度|校奖"),
    ("毕业论文", r"毕业设计|毕设|毕业论文|毕业生论文"),
    ("综合测评", r"综合素质测评|综测|综合测评"),
    ("第二课堂", r"二课|第二课堂"),
    ("学制", r"学制|读几年|读多少年|学习年限"),
    ("大一", r"大一|一年级"),
    ("二年级", r"大二|二年级"),
    ("宿舍", r"寝室|公寓|宿舍"),
    ("租房", r"租房|外宿|校外住宿|校外住"),
    ("电吹风", r"吹风机|电吹风"),
    ("吸烟", r"吸烟|抽烟|抽支烟"),
    ("晚间签到", r"晚打卡|晚间打卡|晚上打卡|晚上签到|晚签到|晚间签到|打卡|签到"),
    ("图书", r"图书|书籍"),
    ("续借", r"续借|延长借期|延长借阅"),
    ("借阅", r"借阅|外借|借书|借出|借走|借到|借几|借多少|借多久|借多长"),
    ("报刊", r"报刊|报纸|期刊|杂志"),
    ("逾期", r"逾期|过期|超期|还晚"),
    ("勤工助学", r"勤工俭学|勤工助学|校内兼职|勤工岗"),
    ("工资", r"酬金|工资|薪酬|报酬|时薪"),
    ("申诉", r"申诉|提出异议"),
    ("金额", r"金额|额度|多少钱|多少元|几块钱|几元|多少块|奖励标准|资助标准|每人每年|时薪"),
    ("比例", r"百分之|比例|占比|占多少|权重|%"),
    ("时间", r"几点|何时|时间|什么时候|时段|晚上|每晚"),
    ("时长", r"期限|时长|多少天|几天|几个月|多长时间|多久|几小时|多少小时|多少个小时|多长"),
    ("次数", r"几次|多少次|次数"),
    ("数量", r"几本|多少本|几册|多少册|数量|几本书"),
    ("字数", r"几百字|几千字|字数|多少字|几个字|字左右|篇幅|字以上"),
    ("成绩", r"成绩|分数"),
    ("不及格", r"不及格|挂科"),
    ("条件", r"条件|资格|要求|标准"),
    ("手续", r"手续|流程|步骤|方法|怎么办理|怎么操作"),
    ("材料", r"材料|文件清单|证明材料|哪些信息"),
    ("名额", r"名额|几个班|多少个班"),
    ("本科", r"本科|本科生"),
    ("学生", r"同学|学生"),
    ("手机", r"手机|移动电话"),
    ("缺考", r"缺考|不去考试|不参加考试|没去考试"),
    ("入馆", r"进图书馆|进馆|进入图书馆|入馆"),
    ("故障", r"坏了|故障|无法使用"),
    ("装订", r"装订|排在最后|最后放|编排顺序"),
)
# Regex alternation resolves overlapping aliases in declaration order.
MAP = re.compile("|".join(f"(?P<c{i}>{pattern})" for i, (_, pattern) in enumerate(ALIASES)))
WORD = re.compile(r"[a-z]+[0-9]*|[0-9]+|[\u3400-\u9fff]+")


def normalize(text):
    return unicodedata.normalize("NFKC", text).lower()


def canon(text):
    return MAP.sub(lambda m: ALIASES[int(m.lastgroup[1:])][0], normalize(text))


def tokens(text):
    """Chinese uni/bigrams plus Latin words, with no opaque token identifiers."""
    for part in WORD.findall(text):
        if part.isascii():
            yield part
        else:
            yield from part
            for i in range(len(part) - 1):
                yield part[i : i + 2]


def normfeatures(text):
    parts = Counter(tokens(canon(text)))
    for m in MAP.finditer(normalize(text)):
        parts["#" + ALIASES[int(m.lastgroup[1:])][0]] += 1
    return parts


def persist(db, version_id, title):
    """Store counts only. The idf depends on the reader's authorized corpus."""
    rows = db.execute("SELECT id,text FROM chunks WHERE version_id=?", (version_id,))
    db.executemany(
        """INSERT INTO chunk_vectors(chunk_id,revision,tf) VALUES(?,?,?)
        ON CONFLICT(chunk_id) DO UPDATE SET revision=excluded.revision, tf=excluded.tf""",
        (
            (
                cid,
                FEATURE_REVISION,
                json.dumps(normfeatures(title + " " + text), ensure_ascii=False, separators=(",", ":")),
            )
            for cid, text in rows
        ),
    )


def provision(db):
    """Fill a missing or outdated feature edition for current versions only."""
    pending = db.execute(
        """SELECT v.id, d.title FROM documents d JOIN versions v
        ON v.doc_id=d.id AND v.version=d.current_version
        WHERE EXISTS (
            SELECT 1 FROM chunks c LEFT JOIN chunk_vectors f ON f.chunk_id=c.id
            WHERE c.version_id=v.id AND (f.revision IS NULL OR f.revision<>?)
        )""",
        (FEATURE_REVISION,),
    ).fetchall()
    for vid, title in pending:
        persist(db, vid, title)
