"""Paired ablation. Vary only the interior fill of existing synthetic walls."""

import json
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np
from hourglass import floor
from PIL import Image
from vector import render, segments

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "docs/quality/golden-dataset"


def old(im):
    example = "const t=require('./frontend/core.js');console.log(JSON.stringify(t.extract(require('fs').readFileSync(0),720,500)))"
    r = json.loads(
        subprocess.check_output(["node", "-e", example], cwd=ROOT, input=im.tobytes())
    )
    return render(r["segments"], im.shape), r["status"]


def metrics(mask, case):
    result = {}
    for kind, k in [("wall", 1), ("door", 2), ("window", 3)]:
        d = cv2.distanceTransform(
            (mask != k).astype("uint8"), cv2.DIST_L2, cv2.DIST_MASK_PRECISE
        )
        for seg in case["segments"]:
            if seg["kind"] != kind:
                continue
            a, b = np.array(seg["a"]), np.array(seg["b"])
            n = int(np.ceil(np.linalg.norm(b - a))) + 1
            X, Y = np.rint(np.linspace(a, b, n)).astype(int).T
            hit = float((d[Y, X] <= 5).mean()) >= 0.8
            result[kind] = result.get(kind, 0) + int(hit)
            if a[0] != b[0] and a[1] != b[1]:
                result["diagonal"] = bool(hit)
    if case["id"] == "S02":
        result["shared"] = bool((mask[95:235, 621:640] == 1).sum() >= 70)
    return result


def inputs():
    for line in (DATA / "cases.jsonl").read_text().splitlines()[:2]:
        c = json.loads(line)
        g = np.asarray(Image.open(DATA / c["file"]).convert("L"))
        # Remove pixels inside thick walls. Thin marks and outer silhouette stay.
        center = cv2.erode((g < 50).astype("uint8"), np.ones((7, 7), np.uint8))
        yield c, g, "solid"
        yield c, np.where(center > 0, np.uint8(246), g), "double"


if __name__ == "__main__":
    predict = floor(sys.argv[1])
    for case, im, style in inputs():
        core, status = old(im)
        mask, _ = predict(np.repeat(im[:, :, None], 3, axis=2))
        lines = render(segments(mask), mask.shape)
        print(
            json.dumps(
                {
                    "id": case["id"],
                    "style": style,
                    "core": metrics(core, case),
                    "status": status,
                    "mask": metrics(mask, case),
                    "lines": metrics(lines, case),
                }
            ),
            flush=True,
        )
