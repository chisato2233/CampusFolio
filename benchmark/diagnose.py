"""Compare the same questions under each policy, without exporting source paragraphs."""

import csv
import json
from collections import Counter
from pathlib import Path

METHODS = ("bm25", "vector", "hybrid")


def compare(records):
    question_sets = [[(r["query"], r["key"], r["needle"]) for r in records[m]] for m in METHODS]
    if not question_sets[0] or any(q != question_sets[0] for q in question_sets):
        raise ValueError("The methods must have the same ordered questions and labels")
    if len({q for q, _, _ in question_sets[0]}) != len(question_sets[0]):
        raise ValueError("Duplicate query")
    result = {"gate": {}, "paired_hit1": {}}
    for method in METHODS:
        counts = Counter((bool(r["key"]), bool(r["accepted"])) for r in records[method])
        tp = counts[True, True]
        tn = counts[False, False]
        fp = counts[False, True]
        fn = counts[True, False]
        result["gate"][method] = {
            "tp": tp,
            "tn": tn,
            "fp": fp,
            "fn": fn,
            "precision": round(tp / max(tp + fp, 1), 4),
            "recall": round(tp / max(tp + fn, 1), 4),
            "f1": round(2 * tp / max(2 * tp + fp + fn, 1), 4),
        }
        if method != "hybrid":
            hits = Counter(
                (a["rank"] == 1, b["rank"] == 1)
                for a, b in zip(records[method], records["hybrid"], strict=True)
                if a["key"]
            )
            result["paired_hit1"][method] = {
                "both": hits[True, True],
                "baseline_only": hits[True, False],
                "hybrid_only": hits[False, True],
                "neither": hits[False, False],
            }
    return result


def run(directory=Path("results")):
    scores = {}
    with (directory / "rankings.tsv").open("w", encoding="utf8", newline="") as f:
        out = csv.writer(f, delimiter="\t", lineterminator="\n")
        out.writerow(
            ["source", "query", "target_key"]
            + [f"{method}_{k}" for method in METHODS for k in ("rank", "accepted")]
        )
        for source, name in (("notes", "per_query"), ("articles", "fulltext_details")):
            records = json.loads((directory / f"{name}.json").read_text(encoding="utf8"))
            scores[source] = compare(records)
            for i, ref in enumerate(records["hybrid"]):
                row = [source, ref["query"], ref["key"]]
                for m in METHODS:
                    item = records[m][i]
                    row += [item["rank"], int(item["accepted"])]
                out.writerow(row)
    text = json.dumps(scores, ensure_ascii=False, indent=2)
    (directory / "diagnosis.json").write_text(text + "\n", encoding="utf8")
    print(text)


if __name__ == "__main__":
    run()
