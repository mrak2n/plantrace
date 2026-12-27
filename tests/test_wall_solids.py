import unittest

import numpy as np

from experiments.wall_solids import build


def sample(reverse=False):
    gray = np.full((100, 140), 219, dtype=np.uint8)
    gray[[47, 53], :] = 38
    mask = np.zeros_like(gray, dtype=bool)
    mask[46:55, :] = True
    nodes = [1, 0] if reverse else [0, 1]
    graph = dict(size=[140, 100], points=[dict(x=10, y=50), dict(x=130, y=50)],
                 edges=[dict(nodes=nodes)])
    gap = dict(nodes=nodes, strong=True,
               ends=[dict(xy=[40, 49]), dict(xy=[80, 51])],
               runs=[dict(kind="door"), dict(kind="door")])
    return graph, dict(groups=[gap], unresolved=[]), gray, mask


class SolidTest(unittest.TestCase):
    def test_double_response_one_cut(self):
        for reverse in [False, True]:
            wall = build(*sample(reverse))["walls"][0]
            self.assertEqual(wall["width"], 6)
            self.assertEqual(len(wall["gaps"][0]["runs"]), 2)
            self.assertEqual(len(wall["polygons"]), 2)
            for poly in wall["polygons"]:
                x = np.array(poly)[:, 0]
                self.assertTrue(x.max() <= 40 or x.min() >= 80)

    def test_weak_signal_stays_uncut(self):
        args = sample()
        args[1]["groups"][0]["strong"] = False
        wall = build(*args)["walls"][0]
        self.assertEqual(len(wall["polygons"]), 1)
        self.assertFalse(wall["gaps"][0]["cut"])

    def test_no_contrast_uses_mask(self):
        args = sample()
        args[2][:] = 127
        wall = build(*args)["walls"][0]
        self.assertEqual((wall["method"], wall["width"]), ("mask", 9.0))

    def test_missing_support_omits_edge(self):
        args = sample()
        args[3][:] = False
        result = build(*args)
        self.assertEqual(len(result["missing"]), 1)
        self.assertFalse(result["walls"])

    def test_no_cut_when_classes_conflict(self):
        args = sample()
        args[1]["groups"][0]["runs"][0]["kind"] = "window"
        self.assertFalse(build(*args)["walls"][0]["gaps"][0]["cut"])

    def test_corner_and_vertical(self):
        graph, review, gray, mask = sample()
        graph["points"].append(dict(x=10, y=94))
        graph["edges"].append(dict(nodes=[0, 2]))
        mask[50:, 6:15] = True
        gray[50:, [7, 13]] = 38
        result = build(graph, review, gray, mask)
        self.assertEqual(result["walls"][1]["width"], 6)
        self.assertEqual(len(result["joins"]), 1)
        self.assertIn([7, 47], result["joins"][0]["polygon"])

    def test_almost_all_open(self):
        args = sample()
        args[1]["groups"][0]["ends"] = [dict(xy=[11, 50]), dict(xy=[129, 50])]
        self.assertFalse(build(*args)["walls"])
