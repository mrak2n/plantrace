import unittest
import numpy as np
from experiments.geometry_stages import inspect, metrics


class StageMetrics(unittest.TestCase):
    def test_area_errors_have_same_denominator(self):
        target = np.array([[True, True], [False, False]])
        area = np.array([[False, True], [True, False]])
        self.assertEqual(metrics(area, target), dict(iou=.33333, missed=.5, excess=.5))
        with self.assertRaises(ValueError):
            metrics(area, np.zeros_like(area))

    def test_rejects_non_dev_before_reading_files(self):
        for split in ("train", "blind", "reserve"):
            with self.assertRaises(ValueError):
                inspect({"split": split})
