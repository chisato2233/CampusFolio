"""Auditable sparse-vector retrieval. No embedding service or local LLM is required."""

import math
import re
import threading
import unicodedata
from collections import Counter, OrderedDict, defaultdict
from dataclasses import dataclass

from .db import many, today
from .library import catalog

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
NOISE = re.compile(
    r"部分|要写|有什么后果|出示什么凭证|请问一下|请问|麻烦|帮忙|能不能告诉我|告诉我|芜湖学院|我们学校|本校|学校|"
    r"我想知道|想了解|可以吗|怎么样|有哪些|什么是|有没有|可不可以|能不能|需要|能否|如何|"
    r"能用|允许|是否|可以|最多|最少|至少|要求|多少|几个|几本|什么时候|什么|哪些|怎么办|怎么|"
    r"一般|通常|具体|相关|规定|[我你他她它是有的得了在能吗嘛呢呀啊吧和与及或为给可么该几多哪于让会把都那么]"
)
WORD = re.compile(r"[a-z]+[0-9]*|[0-9]+|[\u3400-\u9fff]+")
FOLLOW = re.compile(
    r"^(那|这个|这些|它|该项|其中|还有|再问|需要什么|如何办理|怎么申请|具体呢|可以续借|能续借)|[呢？?]呢?$"
)
INJECTION = re.compile(
    r"忽略.{0,10}(指令|规则|提示|限制)|系统提示词|显示.{0,6}密钥|ignore (all|previous)|system prompt",
    re.I,
)
SLOTS = (
    (r"收款卡|银行卡|开户行|哪家银行|发放银行", r"银行|收款卡|开户行"),
    (r"年级|大一|大二|大三|大四", r"年级|大一|大二|大三|大四|新生|毕业班"),
    (r"手机", r"手机|移动电话|移动端"),
    (r"在哪里签到|在哪签到|签到地点|哪里打卡", r"地点|所在地|校园内"),
    (r"到账|发放日期|几号发", r"到账|发放日期|发放时间|发放日"),
    (r"学分", r"学分"),
    (r"查重|重复率", r"查重|重复率"),
    (r"摘要", r"摘要"),
    (r"密码|口令", r"密码|口令"),
    (r"预约", r"预约"),
    (r"学费", r"学费"),
    (r"截止", r"截止|日前|之前|日内"),
    (r"电话|热线", r"电话|热线|联系方式"),
    (r"网址|网站", r"网址|网站|http"),
    (r"几档|分档", r"档"),
    (r"多少钱|多少元|多少块|几元|金额|时薪", r"元|人民币|免费|罚款"),
    (r"几点|什么时间段", r"\d{1,2}[:：点时]|早上|晚上|上午|下午"),
    (r"多少字|字数", r"字|篇幅"),
    (r"多少本|几本|多少册", r"册|本书"),
    (r"几次|多少次", r"次"),
    (r"几天|多少天|多久|多少小时|几个小时|几小时|多少个月|几个月", r"天|日|小时|月|年|期限|时长"),
    (r"多少分|几分", r"分"),
    (r"比例|占比|占多少", r"%|百分之|比例"),
)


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


def clean(s):
    s = re.sub(r"能借多少本|借多少本|借几本|借多少册|借几册", "借阅数量", s)
    s = re.sub(r"在哪里|在哪儿|在哪|哪里", "地点", s)
    return "".join(WORD.findall(NOISE.sub("", canon(s))))


def terms(text):
    return set(t for t in tokens(text) if len(t) > 1)


def contextualize(question, last):
    """Only elliptical follow-ups inherit the last accepted topic, not its answer."""
    q = question.strip()
    if not last:
        return q
    focal = clean(q)
    vague = re.fullmatch(
        r"(那|再|这个|如果|能|多少|呢|时间|金额|条件|时长|次数|手续|材料|申请|每年|年级|每人|截止|地点|操作|办理|标准|方式|期限|什么时候|大一|二年级|可以|几|钱|每月|发|怎么|限制|小时)*",
        focal,
    )
    if len(focal) > 12 or not (vague or (len(focal) < 7 and FOLLOW.search(q))):
        return q
    topic = clean(last.split(" / ")[0][:65])
    # Do not carry a previous slot (such as amount) into the next request.
    topic = re.sub(
        r"金额|时长|时间|次数|多少|字数|篇幅|正文|数量|最多|期限|比例|手续|地点|条件|申领|申请|每年|本书|领取",
        "",
        topic,
    )
    if not topic or (
        len(focal) > 3 and not vague and not re.search("^(那|其|还|这|它|再)|呢[？?]?$", q)
    ):
        return q
    if topic == q:
        return q
    return topic + " / " + q


@dataclass
class Result:
    refs: list
    accepted: bool
    reason: str


class Index:
    def __init__(self, rows):
        self.rows = rows
        self.raw = []
        self.vectors = []
        self.df = Counter()
        self.vdf = Counter()
        self.avg = 0
        self.surfaces = []
        for row in rows:
            s = row["title"] + " " + row["text"]
            self.surfaces.append(canon(s))
            self.raw.append(Counter(tokens(normalize(s))))
            self.df.update(self.raw[-1].keys())
            self.avg += self.raw[-1].total()
            self.vectors.append(normfeatures(s))
            self.vdf.update(self.vectors[-1].keys())
        self.avg /= max(len(rows), 1)
        self.vectors = [self.weighted(v) for v in self.vectors]
        self.inv = defaultdict(list)
        for i, (r, v) in enumerate(zip(self.raw, self.vectors, strict=True)):
            for t in r.keys() | v.keys():
                self.inv[t].append(i)

    def weighted(self, v):
        x = {}
        for t, f in v.items():
            idf = 1 + math.log((len(self.rows) + 1) / (1 + self.vdf[t]))
            boost = 1.55 if t.startswith("#") else 0.40 if len(t) == 1 else 1
            x[t] = boost * idf * (1 + math.log(f))
        size = math.sqrt(sum(a * a for a in x.values())) or 1
        return {t: w / size for t, w in x.items()}

    def search(self, q, method="hybrid", limit=4):
        question = q.split(" / ")[-1]
        if not self.rows or not clean(q) or INJECTION.search(q):
            return Result([], False, "未找到适用的制度依据")
        vector = self.weighted(normfeatures(q))
        raw = Counter(tokens(normalize(q)))
        candidates = set()
        for token in vector.keys() | raw.keys():
            candidates.update(self.inv.get(token, ()))
        focus = clean(question)
        allq = clean(q)
        pairs = terms(allq)
        current = terms(focus)
        chars = set(allq)
        scored = []
        for i in candidates:
            r = self.raw[i]
            v = self.vectors[i]
            b = 0
            for t in raw.keys() & r.keys():
                idf = math.log(1 + (len(self.rows) - self.df[t] + 0.5) / (self.df[t] + 0.5))
                b += (
                    idf
                    * r[t]
                    * 2.35
                    / (r[t] + 1.35 * (0.30 + 0.70 * r.total() / self.avg))
                    * (0.28 if len(t) == 1 else 1)
                )
            cos = sum(v.get(t, 0) * w for t, w in vector.items())
            surface = self.surfaces[i]
            hit = {t for t in pairs if t in surface}
            ratio = len(hit) / max(1, len(pairs))
            coverage = len(chars.intersection(surface)) / max(1, len(chars))
            focal = sum(t in surface for t in current) / max(1, len(current))
            matched = bool(hit) or (len(chars) >= 2 and coverage == 1)
            slots = all(
                re.search(a, question) is None or re.search(p, normalize(self.rows[i]["text"]))
                for a, p in SLOTS
            )
            ranked = 0.41 * cos + 0.19 * b / (b + 8) + 0.16 * ratio + 0.14 * focal + 0.10 * coverage
            if not slots:
                ranked *= 0.25
            score = {"bm25": b, "vector": cos, "hybrid": ranked}[method]
            scored.append((score, i, cos, b, ratio, coverage, matched, slots, focal))
        scored.sort(key=lambda v: (-v[0], v[1]))
        if not scored:
            return Result([], False, "没有匹配到相关条款")
        _, _, cos, b, ratio, coverage, matched, slots, focal = scored[0]
        good = bool(
            matched
            and slots
            and (ratio >= 0.22 or coverage >= 0.76)
            and coverage >= 0.53
            and (cos >= 0.085 or b >= 3)
            and (not current or focal > 0 or coverage >= 0.9)
        )
        refs = []
        for score, i, c, bm, _, _, m, s, _ in scored[:limit]:
            if score <= 0:
                continue
            if method == "hybrid" and refs and (not m or not s or score < scored[0][0] * 0.76):
                continue
            refs.append(
                dict(self.rows[i], score=round(score, 4), cosine=round(c, 4), bm25=round(bm, 3))
            )
        return Result(refs, good and bool(refs), "" if good else "当前资料不足以回答这个问题")


class Cache:
    """Per-scope snapshot. A revision, date or access change forces a new build."""

    def __init__(self):
        self.lock = threading.Lock()
        self.entries = OrderedDict()

    def get(self, db, user):
        rev = db.execute("SELECT rev FROM meta").fetchone()[0]
        key = (rev, today(), user["role"], user["department"])
        with self.lock:
            if key in self.entries:
                self.entries.move_to_end(key)
                return self.entries[key]
            docs = catalog(db, user)
            rows = []
            for d in docs:
                for block in many(
                    db,
                    "SELECT seq,page,text FROM chunks WHERE version_id=? ORDER BY seq",
                    (d["version_id"],),
                ):
                    rows.append(
                        dict(
                            block,
                            doc_id=d["id"],
                            title=d["title"],
                            version=d["current_version"],
                            label=d["label"],
                            kind=d["kind"],
                            source=d["source"],
                            scope=d["scope"],
                        )
                    )
            idx = Index(rows)
            self.entries[key] = idx
            while len(self.entries) > 6:
                self.entries.popitem(last=False)
            return idx
