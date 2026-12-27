import unittest

import numpy as np
from PIL import Image, ImageDraw

from train import connected_strokes, labelled_pixels


class ConnectedStrokes(unittest.TestCase):
    def test_exact_join_reversed_and_corner(self):
        lines = [[[16, 10], [10, 10]], [[22, 10], [16, 10]], [[16, 10], [16, 14]]]
        self.assertCountEqual(
            connected_strokes(lines),
            [(((10, 10), (22, 10)), 2), (((16, 10), (16, 14)), 1)],
        )

    def test_never_bridge_doors_or_parallel_lines(self):
        lines = [[[4, 4], [4, 12]], [[4, 13], [4, 20]], [[5, 12], [5, 20]]]
        self.assertEqual(len(list(connected_strokes(lines))), 3)

    def test_sampling_matches_a_single_stroke_but_respects_gap(self):
        image = Image.new("L", (768, 100), "white")
        ImageDraw.Draw(image).line((5, 30, 55, 30), fill="black", width=2)

        def sample(segments):
            stats = {}
            row = dict(walls=[[[a, 30], [b, 30]] for a, b in segments], negative=[])
            _, ink = labelled_pixels(image, row, stats=stats)
            return ink, stats["used"]

        whole, _ = sample([(10, 26)])
        joined, used = sample([(10, 18), (18, 26)])
        separate, gap_used = sample([(10, 17), (18, 26)])
        self.assertGreater(len(whole), 0)
        np.testing.assert_array_equal(joined, whole)
        self.assertEqual(used, 2)
        self.assertEqual((len(separate), gap_used), (0, 0))
