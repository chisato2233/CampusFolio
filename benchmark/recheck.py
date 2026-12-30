"""Evidence screening study. No paid API requests or raw articles in the output.

Run after benchmark.fulltext. --fetch only requests the four extra public pages.
The "checked" strategy is the application default. "hybrid" is its control.
"""

import argparse
import csv
import json
import tempfile
import time
from pathlib import Path

from app.db import Database, many
from app.parsing import fetch_article, parse_text
from app.retrieval import Cache, Index

from .evaluate import BASE

RESULTS = Path("results")
CUTOFF = 0.30


def read_cases(file):
    with (BASE / (file + ".tsv")).open(encoding="utf8") as f:
        return list(csv.DictReader(f, delimiter="\t", restval=""))


def public_index(items, folder, fetch=False):
    store = RESULTS / folder
    store.mkdir(exist_ok=True, parents=True)
    rows, keys = [], {}
    for doc_id, item in enumerate(items, 1):
        key = item["key"]
        keys[key] = doc_id
        path = store / (key + ".txt")
        if fetch:
            article = fetch_article(item["url"], ("www.uwh.edu.cn",))
            path.write_text(article["text"], encoding="utf8")
            time.sleep(0.6)
        if not path.exists():
            which = "fulltext" if folder == "articles" else "recheck"
            raise SystemExit(f"Missing {path}. Run python -m benchmark.{which} --fetch")
        for i, (_, text) in enumerate(parse_text(path.read_text(encoding="utf8")).blocks, 1):
            rows.append(dict(doc_id=doc_id, title=item["title"], seq=i, text=text))
    return Index(rows), keys


def sample_index():
    with tempfile.TemporaryDirectory() as tmp:
        data = Database(Path(tmp) / "samples.db")
        data.init(True)
        with data.transaction() as db:
            docs = many(db, "SELECT id,sample_key FROM documents")
            return Cache().get(db, {"role": "guest", "department": ""}), {
                r["sample_key"]: r["id"] for r in docs
            }


def rank(refs, target, needle):
    return next(
        (n for n, r in enumerate(refs, 1) if r["doc_id"] == target and needle in r["text"]),
        0,
    )


def measure(index, keys, case):
    q, key, needle = case["query"], case["key"], case["needle"]
    target = keys[key] if key else None
    if target and (
        not needle or not any(r["doc_id"] == target and needle in r["text"] for r in index.rows)
    ):
        raise ValueError(f"Check annotation or site update: {q}")
    before = index.search(q, "hybrid", 3)
    after = index.search(q, limit=3)
    if after.accepted and not before.accepted:
        raise ValueError("Post-filter accepted a previously blocked request")
    score = before.refs[0]["score"] if before.refs else 0.0
    return {
        "query": q,
        "target": key,
        "score": score,
        "rank": rank(before.refs, target, needle),
        "baseline": before.accepted,
        "cutoff": before.accepted and score >= CUTOFF,
        "checked": after.accepted,
        "shown_rank": rank(after.refs, target, needle) if after.accepted else 0,
        "reason": after.reason,
    }


def summary(records, method):
    pos = [r for r in records if r["target"]]
    neg = [r for r in records if not r["target"]]
    hits = [r["shown_rank" if method == "checked" else "rank"] for r in pos if r[method]]
    missed = sum(not r[method] for r in pos)
    wrong = sum(r[method] for r in neg)
    return dict(
        positive=len(pos),
        negative=len(neg),
        served1=hits.count(1),
        served3=sum(bool(x) for x in hits),
        false_reject=missed,
        rejected=len(neg) - wrong,
        false_accept=wrong,
    )


def run(fetch=False):
    items = json.loads(Path("app/samples.json").read_text("utf8"))
    extra = json.loads((BASE / "transfer_sources.json").read_text("utf8"))
    if {r["url"] for r in items} & {r["url"] for r in extra}:
        raise ValueError("Duplicated transfer source")
    web = public_index([r for r in items if r["key"] != "paper"], "articles")
    groups = (
        ("notes", sample_index(), "challenge"),
        ("articles", web, "articles"),
        ("recheck", web, "recheck"),
        ("transfer", public_index(extra, "transfer", fetch), "transfer"),
    )
    seen = {r[0] for r in json.loads(Path("app/examples.json").read_text("utf8"))}
    data = {"cutoff": CUTOFF, "groups": {}}
    for name, (index, keys), file in groups:
        questions = read_cases(file)
        for item in questions:
            if item["query"] in seen:
                raise ValueError("Duplicated question: " + item["query"])
            seen.add(item["query"])
        records = [measure(index, keys, q) for q in questions]
        scores = {method: summary(records, method) for method in ("baseline", "cutoff", "checked")}
        data["groups"][name] = {
            "documents": len(keys),
            "chunks": len(index.rows),
            "summary": scores,
            "records": records,
        }
        print(name, len(index.rows), scores)
    (RESULTS / "recheck.json").write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf8"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--fetch", action="store_true", help="refresh four new public pages")
    run(parser.parse_args().fetch)
