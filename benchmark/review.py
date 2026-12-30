"""Create a self-contained experiment viewer with no server, model or external assets."""

import argparse
import csv
import json
from pathlib import Path
from urllib.parse import urlsplit

BASE = Path(__file__).resolve().parent
ROOT = BASE.parent
QUESTIONS = {
    "notes": "challenge",
    "articles": "articles",
    "recheck": "recheck",
    "transfer": "transfer",
}


def build(source, template):
    study = json.loads(source.read_text("utf8"))
    labels = {}
    for name, questions in QUESTIONS.items():
        with (BASE / (questions + ".tsv")).open(encoding="utf8") as f:
            rows = list(csv.DictReader(f, delimiter="\t", restval=""))
        group = study["groups"][name]
        for item, case in zip(group["records"], rows, strict=True):
            if (item["query"], item["target"]) != (case["query"], case["key"]):
                raise ValueError(f"Question or its annotation has changed in {name}")
            item["needle"] = case["needle"]
            if item["cutoff"] != (item["baseline"] and item["score"] >= study["cutoff"]):
                raise ValueError("Recorded score does not reproduce the cutoff")
    for path in (ROOT / "app/samples.json", BASE / "transfer_sources.json"):
        for doc in json.loads(path.read_text("utf8")):
            url = urlsplit(doc["url"])
            if url.scheme != "https" or url.netloc != "www.uwh.edu.cn":
                raise ValueError("Source link is outside the public university site")
            labels[doc["key"]] = {"name": doc["title"], "url": doc["url"]}
    study["labels"] = labels
    data = json.dumps(study, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    # The data block is parsed as JSON, never executable source or markup.
    content = template.read_text("utf8")
    if content.count("%%STUDY%%") != 1:
        raise ValueError("Missing data block in HTML template")
    return content.replace("%%STUDY%%", data.replace("<", r"\u003c"))


def run(fresh=False):
    base = Path("results") if fresh else ROOT / "docs/results"
    source = base / "recheck.json"
    if not source.exists():
        raise SystemExit("Run python -m benchmark.recheck first, or omit --fresh")
    dest = Path("results/review.html")
    dest.parent.mkdir(exist_ok=True)
    dest.write_text(build(source, BASE / "review.html.in"), "utf8")
    print("Open", dest)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--fresh", action="store_true", help="use newly measured results/recheck.json")
    run(parser.parse_args().fresh)
