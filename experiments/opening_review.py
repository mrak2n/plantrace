"""Inspect pre-existing horizontal gap hypotheses. No graph or label mutations."""
from itertools import groupby

import numpy as np


def _peaks(channel, start, end, radius, floor):
    """Find local maxima near the axis, then suppress repeated responses."""
    y, x = np.nonzero(channel >= floor)
    t = (x - start[0]) / (end[0] - start[0])
    near = ((t >= 0) & (t <= 1)
            & (abs(y - (start[1] + (end[1] - start[1]) * t)) <= radius))
    peaks = []
    for i in np.argsort(-channel[y, x], kind="stable"):
        if not near[i]:
            continue
        u, v = int(x[i]), int(y[i])
        area = channel[max(0, v-radius):v+radius+1, max(0, u-radius):u+radius+1]
        if channel[v, u] < area.max() or any(abs(u-p["u"]) <= radius for p in peaks):
            continue
        peaks.append(dict(u=u, v=v, score=float(channel[v, u])))
    return peaks


def _trace(ink, left, right):
    # Measure ink across each jamb and the midpoint. Thick walls and symbols
    # may produce the same value. Return observations only, never a verdict.
    heights = []
    for t in (0, .5, 1):
        x, y = np.rint(left + t * (right - left)).astype(int)
        patch = ink[max(0, y-16):y+17, max(0, x-4):x+5]
        longest = max((sum(1 for _ in run) for col in patch.T
                       for value, run in groupby(col) if value), default=0)
        heights.append(longest)
    return heights


def review(graph, heatmaps, ink, *, floor=.25, threshold=.4, radius=5):
    """Associate runs with adjacent left/right peaks on the same edge.

    Heatmaps are in working pixels, ink in source pixels. A second, lower
    threshold exposes weak evidence for manual review, not auto-confirmation.
    """
    w, h = graph["work"]
    if heatmaps.shape != (4, h, w) or ink.shape != tuple(graph["size"][::-1]):
        raise ValueError("Inconsistent grids")
    scale = np.divide(graph["size"], [w, h])
    findings, other = [], []
    for edge in graph["edges"]:
        gaps = [r for r in edge["intervals"] if r["kind"] != "wall"]
        if not gaps:
            continue
        nodes = edge["nodes"]
        p, q = [graph["points"][i] for i in nodes]
        a, b = (np.array([pt["u"], pt["v"]]) for pt in (p, q))
        if abs(a[0]-b[0]) <= abs(a[1]-b[1]):
            other.append(dict(nodes=nodes, reason="vertical", runs=gaps))
            continue
        start, end = sorted((a, b), key=lambda z: z[0])
        marks = [(peak["u"], side, peak) for side in (0, 1)
                 for peak in _peaks(heatmaps[side], start, end, radius, floor)]
        marks.sort(key=lambda item: (item[0], item[1]))
        candidates = []
        for (u, side, left), (v, nxt, right) in zip(marks, marks[1:]):
            if side != 0 or nxt != 1 or u >= v:
                continue
            pair = []
            for peak in (left, right):
                xy = (np.array([peak["u"], peak["v"]]) + .5) * scale - .5
                pair.append(dict(peak, xy=xy.round(2).tolist()))
            candidates.append(dict(ends=pair, runs=[]))
        for gap in gaps:
            endpoints = sorted([a + gap[k]*(b-a) for k in ("t0", "t1")], key=lambda z: z[0])
            run = dict(gap, xy=(((np.array(endpoints)+.5)*scale)-.5).round(2).tolist())
            matches = [pair for pair in candidates
                       if min(endpoints[1][0], pair["ends"][1]["u"])
                       > max(endpoints[0][0], pair["ends"][0]["u"])]
            if len(matches) == 1:
                matches[0]["runs"].append(run)
            else:
                other.append(dict(nodes=nodes, reason="unpaired" if not matches else "ambiguous",
                                  runs=[run]))
        for pair in candidates:
            if not pair["runs"]:
                continue
            left, right = [np.array(e["xy"]) for e in pair["ends"]]
            findings.append(dict(pair, nodes=nodes,
                                 strong=all(e["score"] >= threshold for e in pair["ends"]),
                                 trace_vertical_px=_trace(ink, left, right)))
    return dict(groups=findings, unresolved=other, threshold=threshold, floor=floor, radius=radius)
