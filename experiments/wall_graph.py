"""Assemble an orthogonal draft graph from measured, direction-compatible pairs.

All distances refer to the working raster. No training data or case identifiers.
The caller supplies junctions and pair evidence, using zero-based node indices.
"""
from itertools import groupby
from math import hypot

import numpy as np


def _position(point):
    return np.array([point["u"], point["v"]], dtype=float)


def _direction(a, b):
    dx, dy = b - a
    if abs(dx) > abs(dy):
        return 1 if dx > 0 else 3
    return 2 if dy > 0 else 0


def _intervals(start, end, icons):
    """Keep every window/door response separate from the solid runs.

    Fractional endpoints sit halfway between adjacent raster samples. Short
    responses remain reviewable, even if they are likely noise.
    """
    n = int(max(abs(end - start)))
    x, y = np.rint(np.linspace(start, end, n + 1)).astype(int).T
    if min(x.min(), y.min()) < 0 or x.max() >= icons.shape[1] or y.max() >= icons.shape[0]:
        raise ValueError("Point outside the working raster")
    classes = icons[y, x]
    classes = np.where(np.isin(classes, (1, 2)), classes, 0)
    result = []
    first = 0
    for code, group in groupby(classes):
        count = len(list(group))
        result.append(dict(kind=("wall", "window", "door")[int(code)],
                           t0=max(0., (first - .5) / n),
                           t1=min(1., (first + count - .5) / n), samples=count))
        first += count
    return result


def assemble(points, links, icons):
    """Return a graph, preserving rejected hypotheses for inspection."""
    xy = [_position(p) for p in points]
    pairs = {}
    rejected = []
    for item in links:
        a, b = sorted(item["nodes"])
        if a < 0 or b >= len(points) or a == b or np.array_equal(xy[a], xy[b]):
            raise ValueError("Invalid endpoints")
        if (a, b) in pairs:
            raise ValueError("Repeated input pair")
        if item["samples"] <= 0 or item["center_wall"] * 2 <= item["samples"]:
            rejected.append(dict(nodes=[a, b], reason="weak"))
            continue
        pairs[a, b] = dict(item, nodes=[a, b])

    # Split only when both sub-pairs exist and face along this same axis.
    # An unrelated point close to a line cannot create an unsupported link.
    remaining = []
    for (a, b), item in pairs.items():
        delta = xy[b] - xy[a]
        length = hypot(*delta)
        direction = _direction(xy[a], xy[b])
        via = []
        for c, center in enumerate(xy):
            if tuple(sorted((a, c))) not in pairs or tuple(sorted((c, b))) not in pairs:
                continue
            if _direction(xy[a], center) != direction or _direction(center, xy[b]) != direction:
                continue
            t = float((center - xy[a]) @ delta) / length**2
            if 0 < t < 1 and hypot(*(center - xy[a] - delta * t)) <= max(3., .05 * length):
                via.append((t, c))
        if via:
            rejected.append(dict(nodes=[a, b], reason="split", via=[c for _, c in sorted(via)]))
        else:
            remaining.append((length, -min(points[a]["score"], points[b]["score"]), a, b))

    # Each direction at a node may only be used once. Prefer the nearest
    # compatible neighbour, using peak strength to break a distance tie.
    occupied = {}
    edges = []
    for _, _, a, b in sorted(remaining):
        slots = [(a, _direction(xy[a], xy[b])), (b, _direction(xy[b], xy[a]))]
        conflict = next((occupied[s] for s in slots if s in occupied), None)
        if conflict:
            rejected.append(dict(nodes=[a, b], reason="occupied", kept=conflict))
            continue
        for s in slots:
            occupied[s] = [a, b]
        edges.append(dict(pairs[a, b], intervals=_intervals(xy[a], xy[b], icons)))
    return dict(points=points, edges=edges, rejected=rejected,
                unused=sorted(set(range(len(points))) - {node for node, _ in occupied}))


def solid_segments(graph):
    """Expand only solid intervals in original coordinates for the v1 editor."""
    def position(i):
        p = graph["points"][i]
        return np.array([p["x"], p["y"]], dtype=float)

    for edge in graph["edges"]:
        start, end = map(position, edge["nodes"])
        for run in edge["intervals"]:
            if run["kind"] == "wall":
                yield [np.round(start + (end - start) * run[key], 3).tolist()
                       for key in ("t0", "t1")]
