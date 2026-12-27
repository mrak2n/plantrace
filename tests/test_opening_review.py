import unittest

import numpy as np

from experiments.opening_review import review


class OpeningReviewTest(unittest.TestCase):
    def setUp(self):
        points = [dict(u=5, v=20), dict(u=65, v=20)]
        intervals = [dict(kind="door", t0=.22, t1=.25, samples=2),
                     dict(kind="door", t0=.50, t1=.70, samples=12)]
        self.graph = dict(points=points, work=[70, 40], size=[140, 80],
                          edges=[dict(nodes=[0, 1], intervals=intervals)])
        self.maps = np.zeros((4, 40, 70))
        self.maps[0, 20, 15] = .7
        self.maps[1, 21, 50] = .6
        self.ink = np.zeros((80, 140), dtype=bool)

    def test_two_fragments_one_pair(self):
        groups = review(self.graph, self.maps, self.ink)["groups"]
        self.assertEqual(len(groups), 1)
        self.assertEqual(len(groups[0]["runs"]), 2)
        self.assertEqual(groups[0]["ends"][0]["xy"], [30.5, 40.5])
        self.assertTrue(groups[0]["strong"])

    def test_weak_peak_and_reversed_edge(self):
        self.maps[0, 20, 15] = .31
        self.graph["edges"][0]["nodes"].reverse()
        for r in self.graph["edges"][0]["intervals"]:
            r["t0"], r["t1"] = 1 - r["t1"], 1 - r["t0"]
        result = review(self.graph, self.maps, self.ink)
        self.assertFalse(result["groups"][0]["strong"])
        self.assertEqual(len(result["groups"][0]["runs"]), 2)

    def test_missing_or_distant_peak_keeps_unresolved(self):
        self.maps[1, 21, 50] = 0
        self.maps[1, 28, 50] = .9
        result = review(self.graph, self.maps, self.ink)
        self.assertFalse(result["groups"])
        self.assertEqual(len(result["unresolved"]), 2)

    def test_two_distinct_pairs(self):
        self.maps[1, 20, 23] = .59
        self.maps[0, 20, 30] = .6
        result = review(self.graph, self.maps, self.ink)
        self.assertEqual([len(g["runs"]) for g in result["groups"]], [1, 1])

    def test_vertical_explicitly_out_of_scope(self):
        self.graph["points"][1] = dict(u=5, v=38)
        result = review(self.graph, self.maps, self.ink)
        self.assertEqual(result["unresolved"][0]["reason"], "vertical")
