"""Negative tests against a local release, entirely in memory."""
from pathlib import Path
import sys
import unittest
from compile import read_snapshot, validate, verify_files


class SnapshotTests(unittest.TestCase):
    def test_rehashed_manifest(self):
        with self.assertRaisesRegex(ValueError, "manifest SHA-256"):
            verify_files(set(), lambda name: b"0"*64 + b"  dataset.json")

    def test_reject_incompatible_data_even_after_checksum_stage(self):
        ds = data["dataset"]
        row = ds["observations"][0]
        source = next(s for s in data["sources"] if s["source_id"] == "opensim_arm26")
        for target, key, value in [
            (ds, "schema_version", "0.3"),
            (source, "license", "unverified"),
            (row, "coordinate_frame", None),
            (row, "unit", "pixels"),
            (row, "observation_id", ds["observations"][1]["observation_id"]),
            (row, "source_key", "missing"),
        ]:
            with self.subTest(key=key):
                original = target[key]
                try:
                    target[key] = value
                    with self.assertRaises((ValueError, KeyError)):
                        validate(data)
                finally:
                    target[key] = original
        validate(data)


if __name__ == "__main__":
    data = read_snapshot(Path(sys.argv.pop()))
    unittest.main()
