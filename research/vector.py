"""Convert multi-class masks to candidate line segments, without inferring gaps."""

import itertools
from collections import defaultdict

import cv2
import numpy as np
from skimage.morphology import skeletonize


def axes(mask):
    # Find endpoints and branches in an eight-connected skeleton.
    pix = {(int(x), int(y)) for y, x in np.argwhere(skeletonize(mask > 0))}
    edges = defaultdict(set)
    for x, y in pix:
        for i, j in [(0, 1), (1, 0), (1, 1), (1, -1)]:
            p = (x + i, y + j)
            if p not in pix:
                continue
            if i and j and ((x + i, y) in pix or (x, y + j) in pix):
                continue
            edges[(x, y)].add(p)
            edges[p].add((x, y))
    nodes = {p for p, ns in edges.items() if len(ns) != 2}
    for p in sorted(nodes) + sorted(set(edges) - nodes):
        while edges[p]:
            path = [p]
            while True:
                u = path[-1]
                v = min(edges[u])
                edges[u].remove(v)
                edges[v].remove(u)
                path.append(v)
                if v in nodes or v == p:
                    break
            yield path


def segments(mask):
    result = []
    scale = max(mask.shape) / 720
    # Keep curves as polylines. No Manhattan prior or extrapolation over breaks.
    for path in axes(mask):
        if len(path) < max(5, round(10 * scale)):
            continue
        xy = np.array(path, dtype=np.int32)
        kinds = mask[xy[:, 1], xy[:, 0]]
        starts = [0] + (1 + np.flatnonzero(kinds[:-1] != kinds[1:])).tolist()
        for i, j in zip(starts, starts[1:] + [len(path) - 1]):
            if j - i < 3:
                continue
            approx = (
                cv2.approxPolyDP(xy[i : j + 1], 4.5 * scale, False)
                .reshape(-1, 2)
                .tolist()
            )
            for a, b in itertools.pairwise(approx):
                if a != b:
                    result.append(
                        {
                            "kind": ("background", "wall", "door", "window")[kinds[i]],
                            "a": a,
                            "b": b,
                        }
                    )
    return result


def render(segs, shape):
    img = np.zeros(shape, np.uint8)
    for s in segs:
        cv2.line(img, s["a"], s["b"], {"wall": 1, "door": 2, "window": 3}[s["kind"]], 1)
    return img


def smoothed(mask):
    """Diagnostic variant. Only retain pixels already supported by the mask."""
    s = max(mask.shape) / 720
    support = (mask > 0).astype(np.float32)
    coverage = cv2.GaussianBlur(support, (0, 0), 2.3 * s)
    stable = np.where(coverage >= 0.48, mask, 0).astype(np.uint8)
    # Prune side branches shorter than the thickness of the adjacent mass.
    dist = cv2.distanceTransform((stable > 0).astype("uint8"), cv2.DIST_L2, 5)
    skel = skeletonize(stable > 0).astype(np.uint8)
    for _ in range(3):
        degree = cv2.filter2D(skel, -1, np.ones((3, 3), np.uint8)) - skel
        remove = []
        for path in axes(skel):
            x, y = path[0]
            u, v = path[-1]
            r = max(dist[y, x], dist[v, u])
            if len(path) > max(12 * s, 2.4 * r):
                continue
            if degree[y, x] == 1:
                remove.extend(path[:-1])
            elif degree[v, u] == 1:
                remove.extend(path[1:])
        if not remove:
            break
        for x, y in remove:
            skel[y, x] = 0
    return segments(skel * stable)
