"""Experimental, local Trace + CubiCasa. Only loaded when a checkpoint is configured."""

import numpy as np
import torch

from experiments.wall_graph import assemble, solid_segments

from . import cubi
from .geometry import morph

VERSION = "trace-2.1-cubi-v1"


def fuse(wall, ink):
    # Only add Trace strokes close to a predicted wall.
    return wall | (ink & morph(wall, 3, True))


def peaks(pred, scale):
    maps = pred[:13]
    pooled = torch.nn.functional.max_pool2d(maps[None], 11, 1, 5)[0]
    scores = [
        (float(maps[k, y, x]), k, y, x)
        for k, y, x in ((maps == pooled) & (maps >= 0.4)).nonzero().tolist()
    ]
    points = []
    for score, k, y, x in sorted(scores, reverse=True):
        if any((x - p["u"]) ** 2 + (y - p["v"]) ** 2 <= 36 for p in points):
            continue
        sx, sy = (np.array([x, y]) + 0.5) * scale - 0.5
        points.append(
            dict(
                x=round(float(sx), 1),
                y=round(float(sy), 1),
                u=x,
                v=y,
                channel=k,
                type="ILTX"[k // 4],
                score=round(score, 4),
            )
        )
    return points


# 0 north, 1 east, 2 south, 3 west. Channel index is zero-based.
PORTS = [
    (2,),
    (3,),
    (0,),
    (1,),
    (0, 3),
    (0, 1),
    (1, 2),
    (2, 3),
    (1, 2, 3),
    (0, 2, 3),
    (0, 1, 3),
    (0, 1, 2),
    (0, 1, 2, 3),
]


def links(points, wall, ink):
    result = []
    h, w = wall.shape
    for i, a in enumerate(points):
        for j, b in enumerate(points[:i]):
            start = np.array([a["u"], a["v"]])
            end = np.array([b["u"], b["v"]])
            dx, dy = end - start
            n = int(max(abs(dx), abs(dy)))
            if n <= 16 or min(abs(dx), abs(dy)) > max(3, 0.05 * n):
                continue
            vertical = abs(dy) > abs(dx)
            d = (2 if dy > 0 else 0) if vertical else (1 if dx > 0 else 3)
            if d not in PORTS[a["channel"]] or (d + 2) % 4 not in PORTS[b["channel"]]:
                continue
            xy = np.linspace(start, end, n + 1)[8:-8]
            normal = np.array([-dy, dx]) / np.hypot(dx, dy)
            across = xy[:, None, :] + np.arange(-5, 6)[None, :, None] * normal
            x, y = np.rint(across).astype(int).transpose(2, 0, 1)
            if x.min() < 0 or x.max() >= w or y.min() < 0 or y.max() >= h:
                continue
            signal = ink[y, x]
            left = signal[:, :5].any(1)
            right = signal[:, 6:].any(1)
            result.append(
                dict(
                    nodes=[i, j],
                    samples=len(xy),
                    center_wall=int(wall[y[:, 5], x[:, 5]].sum()),
                    both_sides_ink=int((left & right).sum()),
                )
            )
    return result


def draft(out, ink, size):
    wall = out[21:33].argmax(0).numpy() == 2
    points = peaks(out, np.divide(size, ink.shape[::-1]))[:128]
    graph = assemble(points, links(points, wall, ink), out[33:].argmax(0).numpy())
    segments = list(solid_segments(graph))
    return wall, segments


class Predictor:
    version = VERSION

    def __init__(self, path):
        torch.set_num_threads(4)
        state, self.meta = cubi.load(path)
        # Reuse the CPU convolution layout across all four rotations and requests.
        self.state = {
            k: v.contiguous(memory_format=torch.channels_last) if v.ndim == 4 else v
            for k, v in state.items()
        }

    def __call__(self, image, ink, size):
        _, out = cubi.predict(image, self.state)
        return draft(out, ink, size)
