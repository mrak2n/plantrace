"""Recheck the hybrid pipeline on the fixed dev set locally or on loopback."""

import argparse
import json
import urllib.request
from pathlib import Path

from baseline import score, summarize
from evals import checked_image


def check(args):
    if args.weights:
        from plantrace import engine, hybrid

        model = hybrid.Predictor(args.weights)
        if args.candidate:
            from annotation.store import ROOT, Store
            from experiments.tune_openings import approved, load_candidate

            store = Store(ROOT.parent.parent / "dataset", ROOT.parent / "private/review")
            model.state = load_candidate(args.candidate, model.state, model.meta, approved(store.rows()))
    rows = []
    for item in json.loads(args.cases.read_text()):
        if item["split"] != "dev":
            continue
        raw = checked_image(args.cases, item)
        if args.weights:
            report, files = engine.analyze(raw, predictor=model)
        else:
            req = urllib.request.Request(
                "http://127.0.0.1:8878/v1/plans", raw, {"Content-Type": "image/webp"}
            )
            with urllib.request.urlopen(req, timeout=60) as response:
                data = json.load(response)
            report, files = data["report"], data["files"]
        row = score(item, report, files)
        row.update(source=report["contour_source"], lines=len(report["draft_walls"]))
        if item["expected"] == "retake":
            assert row["passed"] and not row["lines"]
        assert report["model"] == "trace-2.1-cubi-v1"
        print(
            row["id"], row["source"], row["lines"], row.get("iou"), report["elapsed_ms"], flush=True
        )
        rows.append(row)
    assert len(rows) == 11
    result = dict(summary=summarize(rows), rows=rows)
    if args.candidate:
        import hashlib

        result["candidate_sha256"] = hashlib.sha256(args.candidate.read_bytes()).hexdigest()
    print(result["summary"])
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("cases", type=Path)
    parser.add_argument("output", type=Path)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--weights", type=Path)
    mode.add_argument("--docker", action="store_true")
    parser.add_argument("--candidate", type=Path)
    args = parser.parse_args()
    if args.candidate and not args.weights:
        parser.error("--candidate requires offline --weights")
    if args.output.exists():
        parser.error("Choose a new report path")
    check(args)
