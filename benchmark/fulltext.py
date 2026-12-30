"""Cross-corpus check on official HTML. Explicit --fetch, no uploads or model requests."""

import argparse
import csv
import json
import time
from pathlib import Path

from app.parsing import fetch_article, parse_text
from app.retrieval import Index

from .evaluate import BASE, metrics


def run(fetch):
    data = Path("results/articles")
    data.mkdir(parents=True, exist_ok=True)
    policies = json.loads(Path("app/samples.json").read_text("utf8"))
    rows = []
    keys = {}
    for item in policies:
        key = item["key"]
        if key == "paper":
            continue
        dest = data / (key + ".txt")
        if fetch:
            text = fetch_article(item["url"], ("www.uwh.edu.cn",))["text"]
            dest.write_text(text, encoding="utf8")
            time.sleep(0.6)
        if not dest.exists():
            raise SystemExit("Missing local article. Run python -m benchmark.fulltext --fetch")
        keys[key] = len(keys) + 1
        blocks = parse_text(dest.read_text(encoding="utf8")).blocks
        rows.extend(
            dict(doc_id=keys[key], seq=i, title=item["title"], text=b)
            for i, (_, b) in enumerate(blocks, 1)
        )
    with (BASE / "articles.tsv").open(encoding="utf8") as f:
        qs = list(csv.DictReader(f, delimiter="\t", restval=""))
    for item in qs:
        if item["key"] and not any(
            x["doc_id"] == keys[item["key"]] and item["needle"] in x["text"] for x in rows
        ):
            raise ValueError(f"Source changed, check target: {item['query']}")
    summary = {"documents": len(keys), "blocks": len(rows), "methods": {}}
    details = {}
    idx = Index(rows)
    for m in ["bm25", "vector", "hybrid"]:
        summary["methods"][m], details[m] = metrics(idx, keys, qs, m)
    for name, obj in [("fulltext", summary), ("fulltext_details", details)]:
        Path(f"results/{name}.json").write_text(
            json.dumps(obj, ensure_ascii=False, indent=2), encoding="utf8"
        )
    print(json.dumps(summary, ensure_ascii=False))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--fetch", action="store_true", help="read 15 public university pages, with delays"
    )
    run(parser.parse_args().fetch)
