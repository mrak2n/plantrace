import unittest
from unittest.mock import Mock

import numpy as np
from PIL import Image, ImageDraw

from annotation.store import geometry
from plantrace.engine import analyze, encode


class HybridTests(unittest.TestCase):
    def test_retake_bypasses_network(self):
        stub = Mock(version="test")
        report, files = analyze(encode(Image.new("RGB", (352, 352), "white")), predictor=stub)
        self.assertEqual(report["status"], "retake")
        self.assertNotIn("plan.svg", files)
        self.assertFalse(report["draft_walls"])
        stub.assert_not_called()

    def test_invalid_candidate_preserves_trace(self):
        image = Image.new("RGB", (640, 640), "white")
        draw = ImageDraw.Draw(image)
        draw.rectangle((50, 50, 590, 590), outline="black", width=4)
        draw.line((320, 50, 320, 590), fill="black", width=4)
        stub = Mock(version="test", return_value=(np.zeros((768, 768), bool), [[[0, 0], [1, 1]]]))
        base, _ = analyze(encode(image))
        report, _ = analyze(encode(image), predictor=stub)
        self.assertTrue(report["fallback"])
        self.assertEqual(report["contour"], base["contour"])
        self.assertEqual(report["draft_walls"], [])

    def test_probes(self):
        row = dict(
            size=[64, 64],
            split="train",
            boundary=[],
            walls=[],
            negative=[],
            expected="review",
            unknown=[[10, 10, 20, 20]],
            probes=[["door", 9, 9]],
        )
        geometry(row, False)
        for override in [
            dict(split="dev"),
            dict(probes=[["bad", 1, 2]]),
            dict(probes=[["window", 10, 10]]),
            dict(probes=[["solid", 65, 2]]),
            dict(probes=[["solid", 1, 2], ["door", 1, 2]]),
        ]:
            with self.assertRaises(ValueError):
                geometry(row | override, False)
