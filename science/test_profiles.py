"""Offline negative tests with synthetic numbers only, no dataset or network."""
import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from compile_oaks import FOLDER, fit, one
from profiles import checked_inputs, validate


class ProfilesTest(unittest.TestCase):
    def test_provenance_boundary(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source = dict(license="CC0-1.0", citation="fixture", population="synthetic",
                          path="fixture", evidence="https://example.org/", sha256=hashlib.sha256(b"1").hexdigest())
            licenses = {"fixture": "CC0-1.0"}
            data = root / "fixture"
            data.write_bytes(b"1")
            self.assertEqual(checked_inputs(root, {"fixture": source}, licenses)["fixture"], b"1")
            for change in (dict(license="CC-BY-SA-4.0"), dict(population=""), dict(path="../other")):
                with self.assertRaises(ValueError):
                    checked_inputs(root, {"fixture": source | change}, licenses)
            data.write_bytes(b"2")
            with self.assertRaisesRegex(ValueError, "Hash mismatch"):
                checked_inputs(root, {"fixture": source}, licenses)

    def test_descriptive_fit_and_join_rejections(self):
        group = [(i/100, 2*i + i%3, i/3 + i%5, 1, i) for i in range(1, 41)]
        a, report = fit(group, 30)
        self.assertEqual(report["completeTrees"], 40)
        self.assertEqual(a["diameterM"][2], .205)
        self.assertTrue(a["residual"][0] > 0 and a["residual"][2] > 0)
        for bad in (group[:29], group+[group[0]]):
            with self.assertRaises(ValueError):
                fit(bad, 30)
        for rows in ([], [{"id": "a"}, {"id": "a"}], [{"id": "A"}]):
            with self.assertRaises(ValueError):
                one(rows, id="a")

    def test_invalid_units_ranges_and_missing_values(self):
        schema = json.loads((FOLDER / "schema.json").read_bytes())
        row = {key: lo if n == 1 else [lo]*(n-1)+[hi]
               for key, (_, _, n, lo, hi) in schema["fields"].items()}
        validate(row, schema)
        for change in (dict(logFit=[0]*3), dict(greenMoeMPa=9.3), dict(basicKgM3=None),
                       dict(rainMm=[200, 50]), dict(soil=[1, True, 0]), dict(coldC=float('nan'))):
            with self.assertRaises(ValueError):
                validate(row | change, schema)


if __name__ == "__main__":
    unittest.main()
