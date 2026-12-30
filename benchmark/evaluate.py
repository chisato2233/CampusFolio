"""Run from repository root: python -m benchmark.evaluate. No external API calls."""

import csv
import json
import platform
import statistics
import tempfile
from pathlib import Path
from time import perf_counter_ns

from app.db import Database, many
from app.parsing import split
from app.retrieval import Cache, Index

BASE = Path(__file__).parent


def cases():
    with (BASE / "challenge.tsv").open(encoding="utf8") as f:
        return list(csv.DictReader(f, restval="", delimiter="\t"))


def metrics(idx, keymap, questions, method):
    records = []
    for item in questions:
        q = item["query"]
        res = idx.search(q, method, 3)
        positive = bool(item["key"])
        r = next(
            (
                j
                for j, v in enumerate(res.refs, 1)
                if positive and v["doc_id"] == keymap[item["key"]] and item["needle"] in v["text"]
            ),
            0,
        )
        records.append(
            {
                **item,
                "rank": r,
                "accepted": res.accepted,
                "top": res.refs[0]["text"] if res.refs else "",
                "title": res.refs[0]["title"] if res.refs else "",
            }
        )
    pos = [r for r in records if r["key"]]
    neg = [r for r in records if not r["key"]]
    output = dict(
        n=len(records),
        positive=len(pos),
        negative=len(neg),
        hit1=sum(r["rank"] == 1 for r in pos),
        hit3=sum(bool(r["rank"]) for r in pos),
        mrr3=round(sum(1 / r["rank"] for r in pos if r["rank"]) / len(pos), 4),
        served1=sum(r["rank"] == 1 and r["accepted"] for r in pos),
        served3=sum(bool(r["rank"]) and r["accepted"] for r in pos),
        false_reject=sum(not r["accepted"] for r in pos),
        rejected=sum(not r["accepted"] for r in neg),
    )
    return output, records


def run():
    questions = cases()
    with tempfile.TemporaryDirectory() as tmp:
        data = Database(Path(tmp) / "eval.db")
        data.init(True)
        with data.transaction() as db:
            sample = many(db, "SELECT id,sample_key FROM documents")
            keymap = {d["sample_key"]: d["id"] for d in sample}
            idx = Cache().get(db, {"role": "guest", "department": ""})
            dev = {r["question"] for r in many(db, "SELECT question FROM cases")}
            assert not dev.intersection(r["query"] for r in questions)
            assert len({r["query"] for r in questions}) == len(questions)
            for item in questions:
                if item["key"]:
                    assert any(
                        x["doc_id"] == keymap[item["key"]] and item["needle"] in x["text"]
                        for x in idx.rows
                    ), item
        results = {
            "python": platform.python_version(),
            "documents": len(sample),
            "blocks": len(idx.rows),
            "methods": {},
            "chunks": {},
        }
        details = {}
        for method in ["bm25", "vector", "hybrid"]:
            score, records = metrics(idx, keymap, questions, method)
            results["methods"][method] = score
            details[method] = records
        for size in (100, 200, 300):
            rows = []
            for d in sample:
                src = [r for r in idx.rows if r["doc_id"] == d["id"]]
                flat = "".join(r["text"] for r in src)
                rows.extend(dict(src[0], text=text) for text in split(flat, size))
            score, _ = metrics(Index(rows), keymap, questions, "hybrid")
            results["chunks"][size] = {"blocks": len(rows), **score}
        samples = []
        for _ in range(5):
            for item in questions:
                start = perf_counter_ns()
                idx.search(item["query"])
                samples.append((perf_counter_ns() - start) / 1e6)
        results["timed_strategy"] = "checked"
        results["warm_search_ms"] = {
            "n": len(samples),
            "median": round(statistics.median(samples), 3),
            "p95": round(statistics.quantiles(samples, n=100, method="inclusive")[94], 3),
            "mean": round(statistics.mean(samples), 3),
        }
        out = Path("results")
        out.mkdir(exist_ok=True)
        for name, obj in [("evaluation", results), ("per_query", details)]:
            (out / f"{name}.json").write_text(
                json.dumps(obj, ensure_ascii=False, indent=2), encoding="utf8"
            )
        print(json.dumps(results, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    run()
