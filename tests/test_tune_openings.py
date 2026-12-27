"""Optional local CPU checks. No external model or user labels needed."""
import importlib.util
import unittest
from io import BytesIO


@unittest.skipUnless(importlib.util.find_spec("torch"), "optional torch dependency")
class AdapterTest(unittest.TestCase):
    def test_candidate_is_bound_to_labels_and_frozen_channels(self):
        import torch

        from experiments.tune_openings import load_candidate

        base = {"upsample.weight": torch.zeros(3, 44, 2, 2), "upsample.bias": torch.zeros(44)}
        head = {k: v.clone() for k, v in base.items()}
        head["upsample.weight"][:, 34:36] += 1
        head["upsample.bias"][35] += 1

        def attach(version=1, digest="base"):
            buf = BytesIO()
            torch.save(dict(head=head, base=digest, revisions=[("a", version)]), buf)
            buf.seek(0)
            return load_candidate(buf, base, {"sha256": "base"}, [{"id": "a", "version": 1}])

        self.assertEqual(attach()["upsample.bias"][35], 1)
        self.assertEqual(base["upsample.bias"][35], 0)
        with self.assertRaises(ValueError):
            attach(version=2)
        with self.assertRaises(ValueError):
            attach(digest="wrong")
        head["upsample.weight"][:, 33] += 1
        with self.assertRaises(ValueError):
            attach()
        head["upsample.weight"][:, 33] = 0
        head["upsample.bias"][35] = float("nan")
        with self.assertRaises(ValueError):
            attach()
