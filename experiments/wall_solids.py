"""Experimental, source-pixel wall faces. No plan-specific parameters or annotations."""
import numpy as np


def _openings(edge, review, origin, tangent, length):
    gaps = []
    for group in review["groups"]:
        if group["nodes"] != edge["nodes"]:
            continue
        coords = [np.dot(np.asarray(p["xy"]) - origin, tangent) for p in group["ends"]]
        lo, hi = np.clip(sorted(coords), 0, length)
        kinds = {r["kind"] for r in group["runs"]}
        cut = bool(group["strong"] and len(kinds) == 1 and hi > lo)
        gaps.append(dict(start=float(lo), end=float(hi), cut=cut,
                         kind=next(iter(kinds)) if cut else "review",
                         runs=group["runs"], peaks=group["ends"]))
    for other in review["unresolved"]:
        if other["nodes"] == edge["nodes"]:
            for r in other["runs"]:
                gaps.append(dict(start=length*r["t0"], end=length*r["t1"],
                                 kind="review", cut=False, runs=[r], peaks=[]))
    return sorted(gaps, key=lambda g: g["start"])


def _dark_peak(profile, target, tolerance):
    """Subpixel centre of the dark stroke closest to a mask boundary."""
    k = (len(profile) - 1) // 2
    i = np.arange(1, len(profile)-1)
    dark = (profile[i] <= profile[i-1]) & (profile[i] <= profile[i+1])
    dark &= profile[i] < np.median(profile) - 28
    near = i[dark & (np.abs(i-k-target) <= tolerance)]
    if not len(near):
        return None
    idx = near[np.argmin(abs(near-k-target))]
    w = np.maximum(0, np.median(profile) - profile[idx-1:idx+2] - 28)
    return float(idx-k + (w[2]-w[0])/w.sum())


def _estimate(origin, tangent, normal, length, gaps, gray, wall):
    """Find both mask exits, then refine on greyscale outside junctions and openings."""
    height, width = wall.shape
    radius = max(12, int(np.ceil(.06 * max(wall.shape))))
    s = np.arange(1, length)
    s = s[(s >= .08*length) & (s <= .92*length)]
    for g in gaps:
        s = s[(s < g["start"]-2) | (s > g["end"]+2)]
    if not len(s):
        return None
    xy = origin + s[:, None, None]*tangent + np.arange(-radius, radius+1)[None,:,None]*normal
    x, y = np.rint(xy).astype(int).transpose(2, 0, 1)
    valid = (x >= 0) & (x < width) & (y >= 0) & (y < height)
    x, y = np.clip(x, 0, width-1), np.clip(y, 0, height-1)
    inside = wall[y, x] & valid
    left = np.argmax(~inside[:, radius::-1], axis=1)
    right = np.argmax(~inside[:, radius:], axis=1)
    rows = np.arange(len(s))
    good = ((left > 0) & (right > 0) & valid[rows, radius-left]
            & valid[rows, radius+right])
    if not good.any():
        return None
    spans = left + right - 1
    median = float(np.median(spans[good]))
    good &= abs(spans-median) <= max(2, .30*median)
    samples = []
    for i in rows[good]:
        profile = gray[y[i], x[i]].astype(float)
        tolerance = max(2.5, .18*median)
        l = _dark_peak(profile, .5-left[i], tolerance)
        r = _dark_peak(profile, right[i]-.5, tolerance)
        if l is not None and r is not None and l < 0 < r and r-l >= 2:
            samples.append([l, r])
    from_ink = len(samples) >= max(5, .35*good.sum())
    if from_ink:
        offsets = np.median(samples, axis=0)
    else:
        offsets = np.array([.5-np.median(left[good]), np.median(right[good])-.5])
    return dict(width=round(float(offsets[1]-offsets[0]), 2), offsets=offsets.round(3).tolist(),
                method="photo" if from_ink else "mask", mask_width=median,
                probes=len(s), usable=int(good.sum()), pairs=len(samples))


def _poly(a, b, normal, offsets):
    lo, hi = offsets
    return np.round([a+lo*normal, b+lo*normal, b+hi*normal, a+hi*normal], 3).tolist()


def build(graph, review, gray, wall):
    """Return solid polygons, cut candidates and their evidence in source pixels."""
    if gray.shape != wall.shape or tuple(graph["size"][::-1]) != gray.shape:
        raise ValueError("Inconsistent source grids")
    if wall.dtype != np.bool_:
        raise ValueError("Wall mask must be boolean")
    points = np.array([[p["x"], p["y"]] for p in graph["points"]], float)
    result = dict(size=graph["size"], walls=[], missing=[], joins=[])
    incidence = {}
    for edge in graph["edges"]:
        i, j = edge["nodes"]
        origin, end = points[[i, j]]
        length = float(np.linalg.norm(end-origin))
        if length == 0:
            raise ValueError("Empty axis")
        tangent = (end-origin)/length
        normal = np.array([-tangent[1],tangent[0]])
        gaps = _openings(edge, review, origin, tangent, length)
        fit = _estimate(origin, tangent, normal, length, gaps, gray, wall)
        if fit is None:
            result["missing"].append(dict(nodes=[i,j], gaps=gaps))
            continue
        def at(distance):
            return origin+tangent*distance
        offsets = fit["offsets"]
        polygons = []
        cursor = 0.
        for gap in gaps:
            a, b = gap["start"], gap["end"]
            gap["polygon"] = _poly(at(a), at(b), normal, offsets)
            if not gap["cut"]:
                continue
            if a > cursor:
                polygons.append(_poly(at(cursor), at(a), normal, offsets))
            cursor = max(cursor,b)
        if cursor < length:
            polygons.append(_poly(at(cursor), end, normal, offsets))
        for node, sign in ((i,1),(j,-1)):
            if not any(g["cut"] and (g["start"] <= 0 if sign==1 else g["end"] >= length)
                       for g in gaps):
                incidence.setdefault(node, []).append((sign*tangent, normal, offsets))
        result["walls"].append(dict(nodes=[i,j],axis=[origin.tolist(),end.tolist()],
                                    **fit, gaps=gaps, polygons=polygons))

    # Fill just the external quadrant at an L corner. Never extend free ends.
    for node, arms in incidence.items():
        if len(arms) != 2:
            continue
        (t, n, limits), (u, m, bounds) = arms
        if abs(t @ u) > .25:
            continue
        a = limits[0 if n @ u > 0 else 1]
        b = bounds[0 if m @ t > 0 else 1]
        corner = np.linalg.solve(np.stack([n,m]),[a,b])
        poly = points[node]+np.array([[0,0],a*n,corner,b*m])
        result["joins"].append(dict(node=node, polygon=poly.round(3).tolist()))
    return result
