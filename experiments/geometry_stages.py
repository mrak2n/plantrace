"""Compare intermediate masks on dev. Run in an isolated CLI process only."""
import json
from unittest.mock import patch

import numpy as np

from baseline import CASES, score
from benchmark import polygon
from evals import checked_image
from plantrace import engine, geometry


def metrics(area, reference):
    """Area errors relative to the target at the same working resolution."""
    total = int(reference.sum())
    if not total:
        raise ValueError("Empty reference")
    return {
        "iou": round(geometry.iou(area, reference), 5),
        "missed": round(int((reference & ~area).sum()) / total, 5),
        "excess": round(int((area & ~reference).sum()) / total, 5),
    }


def inspect(item):
    if item["split"] != "dev":
        raise ValueError("Only development data permitted")
    raw = checked_image(CASES, item)
    candidates = []
    original_join = geometry.join_rooms
    original_trace = engine.trace

    def capture_join(rooms, labels, ids, gap):
        result = original_join(rooms, labels, ids, gap)
        candidates.append((rooms, result[0], gap))
        return result

    selected = []

    def capture_trace(image, beta):
        result = original_trace(image, beta)
        selected.append(result[2])
        return result

    # Inspect the exact objects chosen by trace, including any recovery.
    # No threshold changes and no reference data in inference.
    with patch.object(geometry, "join_rooms", capture_join), patch.object(engine, "trace", capture_trace):
        report, files = engine.analyze(raw)
    final = score(item, report, files)
    row = dict(id=item["id"], status=report["status"], iou=final.get("iou"),
               closure_px=report["closure_px"], recovered=report["recovered"])
    if not item["boundary"] or not report["contour"]:
        return row
    area = selected[0]
    before, after, gap = next(c for c in candidates if c[1] is area)
    size = area.shape[::-1]
    points = np.array(item["boundary"]) * np.divide(size, item["size"])
    reference = polygon(size, points)
    row.update(before=metrics(before, reference), after=metrics(after, reference), gap=gap)
    return row


def main():
    items = [r for r in json.loads(CASES.read_text()) if r["split"] == "dev"]
    if not items:
        raise ValueError("No development inputs")
    print(json.dumps([inspect(item) for item in items], indent=2))


if __name__ == "__main__":
    main()
