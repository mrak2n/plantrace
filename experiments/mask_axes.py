"""Supplement a sparse junction graph with straight bands from a wall mask."""
import numpy as np

from plantrace.geometry import regions

from .opening_review import review
from .wall_graph import _intervals
from .wall_solids import build


def _span(a):
    x = np.arange(a.shape[1])[None, :]
    left = np.maximum.accumulate(np.where(a, -1, x), axis=1)
    right = np.minimum.accumulate(np.where(a, a.shape[1], x)[:, ::-1], axis=1)[:, ::-1]
    return np.where(a, right-left-1, 0)


def _runs(values):
    return np.flatnonzero(np.diff(np.r_[False, values, False])).reshape(-1, 2)


def _proposals(mask, primary):
    """Fit lines to centres of elongated components. Subtract the original axes."""
    horizontal = _span(mask)
    vertical = _span(mask.T).T
    min_length = max(18, round(max(mask.shape)*.035))
    for dim, candidates in enumerate((horizontal > 2*vertical, vertical > 2*horizontal)):
        _, labels = regions(~np.pad(candidates, 1))
        labels = labels[1:-1, 1:-1]
        for label, count in enumerate(np.bincount(labels.ravel())):
            if not label or count < min_length*2:
                continue
            y, x = np.where(labels == label)
            u, v = (x, y) if dim == 0 else (y, x)
            grid, idx, widths = np.unique(u, return_inverse=True, return_counts=True)
            width = float(np.median(widths))
            if width < 3 or len(grid) < max(min_length, 2.5*width):
                continue
            centres = np.bincount(idx, weights=v)/widths
            stable = abs(widths-width) <= max(2, .35*width)
            if stable.mean() < .55:
                continue
            k, b = np.polyfit(grid[stable], centres[stable], 1)
            if abs(k) > .12:
                continue
            line = np.column_stack((grid, k*grid+b))
            if dim == 1:
                line = line[:, ::-1]
            keep = np.ones(len(grid), bool)
            blocked = []
            for w in primary["walls"]:
                p, q = np.array(w["axis"])
                if abs(q[dim]-p[dim]) <= abs(q[1-dim]-p[1-dim]):
                    continue
                t = (grid-p[dim])/(q[dim]-p[dim])
                dist = abs(line[:, 1-dim]-(p[1-dim]+t*(q[1-dim]-p[1-dim])))
                if dist.min() <= max(3, .65*(width+w["width"])):
                    blocked.append(sorted((p[dim], q[dim])))
                keep &= ~((t >= 0) & (t <= 1) & (dist <= max(3, .65*(width+w["width"]))))
            for begin, stop in _runs(keep):
                if stop-begin < max(min_length, 2.5*width):
                    continue
                axis = line[[begin, stop-1]].copy()
                # Follow the wall only within one width of either tip. A trimmed
                # tip must not grow back over the neighbouring primary edge.
                for end, sign, extend in [(0, -1, begin == 0), (1, 1, stop == len(grid))]:
                    if not extend:
                        continue
                    step = sign*np.array([1., k] if dim == 0 else [k, 1.])
                    for _ in range(round(width)):
                        px, py = np.rint(axis[end]+step).astype(int)
                        if any(lo <= (px,py)[dim] <= hi for lo,hi in blocked):
                            break
                        if not (0 <= px < mask.shape[1] and 0 <= py < mask.shape[0]
                                and mask[py, px]):
                            break
                        axis[end] += step
                yield axis


def supplement(primary, mask, gray, heatmaps, icons, ink):
    h, w = icons.shape
    scale = np.divide(primary["size"], [w, h])
    graph = dict(points=[], edges=[], size=primary["size"], work=[w,h])
    points = graph["points"]
    for axis in _proposals(mask, primary):
        uv = np.rint((axis+.5)/scale-.5).astype(int)
        idx = len(points)
        for (x,y), (u,v) in zip(axis, uv):
            points.append(dict(x=float(x), y=float(y), u=int(u), v=int(v)))
        graph["edges"].append(dict(nodes=[idx,idx+1], intervals=_intervals(*uv, icons)))
    evidence = review(graph, heatmaps, ink)
    result = build(graph, evidence, gray, mask)
    for i, wall in enumerate(result["walls"]):
        wall["origin"] = "mask_band"
        wall["id"] = f"M{i+1}"
    return result
