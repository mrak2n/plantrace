import unittest

import numpy as np

from experiments.wall_graph import assemble, solid_segments


def pt(x, y):
    return dict(x=x, y=y, u=x, v=y, score=.7)


def pair(a, b, hits=20):
    return dict(nodes=[a, b], center_wall=hits, samples=20, both_sides_ink=0)


class GraphTest(unittest.TestCase):
    def setUp(self):
        self.icons = np.zeros((100, 100), dtype=np.uint8)

    def test_three_arms_share_one_joint(self):
        pts = [pt(10, 10), pt(11, 35), pt(12, 60), pt(43, 35)]
        links = [pair(0, 2), pair(0, 1), pair(1, 2), pair(1, 3)]
        graph = assemble(pts, links, self.icons)
        self.assertEqual(graph["rejected"], [dict(nodes=[0, 2], reason="split", via=[1])])
        self.assertEqual(len(graph["edges"]), 3)
        self.assertTrue(all(1 in e["nodes"] for e in graph["edges"]))
        self.assertEqual(graph, assemble(pts, links[::-1], self.icons))

    def test_competing_neighbours(self):
        graph = assemble([pt(0, 0), pt(42, 0), pt(37, 1)], [pair(0, 1), pair(2, 0)], self.icons)
        self.assertEqual(graph["unused"], [1])
        self.assertEqual(graph["rejected"][0]["kept"], [0, 2])

    def test_unsupported_or_unconnected_point(self):
        pts = [pt(10, 10), pt(10, 40), pt(10, 70)]
        g = assemble(pts, [pair(0, 2), pair(0, 1, 2)], self.icons)
        self.assertEqual(g["edges"][0]["nodes"], [0, 2])
        self.assertEqual(g["rejected"][0]["reason"], "weak")

    def test_openings_remain_empty_on_reversed_axis(self):
        self.icons[25, 21:26] = 2
        self.icons[25, 40:60] = 1
        g = assemble([pt(75, 25), pt(5, 25)], [pair(0, 1)], self.icons)
        self.assertEqual([s["kind"] for s in g["edges"][0]["intervals"]],
                         ["wall", "window", "wall", "door", "wall"])
        self.assertEqual(list(solid_segments(g)), [
            [[75, 25], [59.5, 25]], [[39.5, 25], [25.5, 25]], [[20.5, 25], [5, 25]]
        ])

    def test_no_wall_in_a_complete_opening(self):
        self.icons[:] = 2
        g = assemble([pt(0, 5), pt(0, 95)], [pair(1, 0)], self.icons)
        self.assertEqual(list(solid_segments(g)), [])

    def test_out_of_bounds(self):
        with self.assertRaises(ValueError):
            assemble([pt(-1, 0), pt(80, 0)], [pair(0, 1)], self.icons)
