import unittest

import numpy as np

from experiments.mask_axes import supplement


class MaskBandTest(unittest.TestCase):
    def setUp(self):
        self.mask = np.zeros((170, 140), dtype=bool)
        self.mask[30:130, 62:72] = True
        self.primary = dict(size=[140, 170], walls=[])

    def evaluate(self):
        gray = np.full(self.mask.shape, 210, dtype=np.uint8)
        return supplement(self.primary, self.mask, gray, np.zeros((4, 170, 140)),
                          np.zeros_like(gray), np.zeros_like(self.mask))["walls"]

    def test_isolated_band_without_nodes(self):
        walls = self.evaluate()
        self.assertEqual(len(walls), 1)
        self.assertEqual(walls[0]["method"], "mask")
        self.assertEqual(walls[0]["width"], 10)

    def test_existing_edge_includes_its_openings(self):
        self.primary["walls"] = [dict(axis=[[67, 25], [67, 135]], width=10)]
        self.assertFalse(self.evaluate())

    def test_trimmed_extension(self):
        self.primary["walls"] = [dict(axis=[[67, 25], [67, 72]], width=10)]
        walls = self.evaluate()
        self.assertEqual(len(walls), 1)
        self.assertGreater(walls[0]["axis"][0][1], 72)

    def test_ignore_short_and_single_pixel_noise(self):
        self.mask[:] = False
        self.mask[10:20, 45:54] = True
        self.mask[10:110, 102] = True
        self.assertFalse(self.evaluate())
