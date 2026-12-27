"""Paired dev diagnostics. Never load a holdout image or choose by reference."""

import argparse
import json
import statistics
import time
from pathlib import Path

import numpy as np

from benchmark import polygon
from evals import checked_image
from plantrace import cubi, engine, geometry, hybrid


def metrics(mask, size, ref):
    area, _ = geometry.reconstruct(mask)
    scale = np.divide(size, mask.shape[::-1])
    contour = [(np.array(xy) * scale).round(3).tolist() for xy in geometry.outline(area)]
    return overlap(contour, size, ref)


def overlap(contour, size, ref):
    pred = polygon(size, contour) if contour else np.zeros_like(ref)
    return round(float((pred & ref).sum() / (pred | ref).sum()), 5)


def run(cases, weights):
    items = [r for r in json.loads(cases.read_text()) if r["split"] == "dev"]
    if len(items) != 11 or len({r["id"] for r in items}) != 11:
        raise ValueError("Expected fixed 11 dev")
    model = hybrid.Predictor(weights)
    rows = []
    for item in items:
        raw = checked_image(cases, item)
        src = engine.read_image(raw)
        work = engine.resize(src)
        report, files = engine.analyze(raw)
        row = dict(
            id=item["id"],
            status=report["status"],
            expected=item["expected"],
            trace_ms=report["elapsed_ms"],
        )
        if report["status"] != "retake":
            ink = engine.trace(work, engine.BETA)[0]
            start = time.perf_counter()
            _, out = cubi.predict(work, model.state)
            row["network_ms"] = round((time.perf_counter() - start) * 1000)
            wall, lines = hybrid.draft(out, ink, src.size)
            fused = hybrid.fuse(wall, ink)
            row["segments"] = len(lines)
            if item["boundary"]:
                ref = polygon(src.size, item["boundary"])
                row.update(
                    trace=overlap(report["contour"], src.size, ref),
                    ink=metrics(ink, src.size, ref),
                    cubi=metrics(wall, src.size, ref),
                    fused=metrics(fused, src.size, ref),
                )
        elif item["boundary"] or "plan.svg" in files:
            raise ValueError("Unexpected retake")
        print(row, flush=True)
        rows.append(row)
    summary = {}
    for key in ("trace", "ink", "cubi", "fused"):
        values = [r[key] for r in rows if key in r]
        summary[key] = dict(mean=statistics.mean(values), passed=sum(v >= 0.85 for v in values))
    print(summary)
    return dict(model=model.meta, rows=rows, summary=summary)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for name in ("cases", "weights", "output"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    args.output.write_text(json.dumps(run(args.cases, args.weights), indent=2))
