"""Compile the five exact oak joins from local data. Python 3.10+, standard library."""
import argparse
import csv
import html
import io
import json
import math
import re
import statistics
import zipfile
from pathlib import Path

from profiles import ROOT, checked_inputs, publish, require

FOLDER = ROOT / "science" / "oaks"
LICENSES = {"tallo": "CC-BY-4.0", "plants": "CC0-1.0", "tolerance": "CC0-1.0", "wood": "US-PD"}


def one(rows, **keys):
    matches = [r for r in rows if all(r[k] == v for k, v in keys.items())]
    require(len(matches) == 1, f"Missing or ambiguous match for {keys}")
    return matches[0]


def trees(data, taxa):
    groups = {name: [] for name in taxa}
    with zipfile.ZipFile(io.BytesIO(data)) as archive, archive.open("Tallo.csv") as stream:
        reader = csv.DictReader(io.TextIOWrapper(stream, encoding="latin1"))
        require(reader.fieldnames == ("tree_id division family genus species latitude longitude "
                "stem_diameter_cm height_m crown_radius_m height_outlier crown_radius_outlier reference_id").split(),
                "Tallo fields/units")
        for r in reader:
            if r["species"] not in groups or "Y" in (r["height_outlier"], r["crown_radius_outlier"]):
                continue
            values = [r[k] for k in ("stem_diameter_cm", "height_m", "crown_radius_m")]
            if any(v in ("", "NA") for v in values):
                continue
            d, h, radius = map(float, values)
            require(all(math.isfinite(v) and v > 0 for v in (d, h, radius)), "Invalid measurement")
            require(r["height_outlier"] == r["crown_radius_outlier"] == "N", "Unknown outlier flag")
            groups[r["species"]].append((d / 100, h, radius, r["reference_id"], r["tree_id"]))
    return groups


def fit(group, minimum):
    n = len(group)
    require(n >= minimum and len({r[4] for r in group}) == n, "Insufficient or duplicate trees")
    d, h, r, refs, _ = zip(*group)
    x = list(map(math.log, d))

    def line(values):
        y = list(map(math.log, values))
        slope, intercept = statistics.linear_regression(x, y)
        return [intercept, slope], [yi - intercept - slope * xi for xi, yi in zip(x, y)]

    height, dh = line(h)
    radius, dr = line(r)
    a = statistics.stdev(dh)
    b = statistics.covariance(dh, dr) / a
    c = math.sqrt(statistics.variance(dr) - b*b)
    require(a > 0 and c > 0 and height[1] > 0 and radius[1] > 0, "Invalid joint model")

    def percentiles(data, ranks):
        q = statistics.quantiles(data, n=100, method="inclusive")
        return [round(q[p-1], 7) for p in ranks]

    row = dict(diameterM=percentiles(d, [5, 25, 50, 75, 95]), heightM=[min(h), max(h)],
               radiusM=[min(r), max(r)], aspect=percentiles([2*y/z for y, z in zip(r, h)], [5, 50, 95]),
               logFit=[round(v, 8) for v in height + radius], residual=[round(v, 8) for v in (a, b, c)])
    return row, dict(completeTrees=n, talloReferenceIds=sorted(set(refs)), diameterRangeM=[min(d), max(d)])


def tolerance_rows(data):
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", data.decode(), re.I | re.S):
        cells = [html.unescape(re.sub("<[^>]+>", "", cell)).strip()
                 for cell in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.I | re.S)]
        if len(cells) == 9:
            yield dict(species=cells[0], aggregate=cells[1], scores=cells[-3:])


def compile_oaks(dataset, check):
    manifest = json.loads((FOLDER / "sources.json").read_bytes())
    schema = json.loads((FOLDER / "schema.json").read_bytes())
    require(manifest["version"] == schema["version"] == 1 and schema["domain"] == "oak", "Version")
    data = checked_inputs(dataset, manifest["sources"], LICENSES)
    aliases = manifest["aliases"]
    require(len(aliases) == 5 and all(len(set(col)) == len(aliases) for col in zip(*aliases.values())), "Aliases")
    groups = trees(data["tallo"], aliases)
    plants = list(csv.DictReader(io.StringIO(data["plants"].decode("utf-8-sig"))))
    tolerance = list(tolerance_rows(data["tolerance"]))
    wood = json.loads(data["wood"])
    rows, provenance = {}, {}
    for species, (symbol, botanical, common, timber) in aliases.items():
        row, report = fit(groups[species], schema["minSamples"])
        require(botanical.startswith(species + " "), "Taxonomic mismatch")
        growth = one(plants, scientific_name=botanical, symbol=symbol, common_name=common, rank="Species")
        require("Tree" in growth["growth_habits"].split("; "), "Growth habit")
        scores = one(tolerance, species=species, aggregate="N")["scores"]
        means, errors = [], []
        for value in scores:
            mean, _, error = value.partition("±")
            means.append(float(mean))
            errors.append(float(error) if error else None)
        require(all(se is None or 0 <= se <= 5 for se in errors), "Score SE")
        material = one(wood, common_name=timber, material="wood", moisture_condition="Green",
                       source_id="usda-fpl-190-ch5-5-3a", stat_type="species_estimate_mean")
        require(material["moisture_percent"] is None and material["taxon"] is None, "Revisit FPL aliases")
        row.update(tolerance=means,
                   rainMm=[round(float(growth["Precipitation, " + k])*25.4, 4) for k in ("Minimum", "Maximum")],
                   coldC=round((float(growth["Temperature, Minimum (°F)"])-32)*5/9, 5),
                   pH=[float(growth["pH, " + k]) for k in ("Minimum", "Maximum")],
                   soil=[{"Yes": 1, "No": 0}[growth[f"Adapted to {k} Textured Soils"]]
                         for k in ("Coarse", "Medium", "Fine")],
                   height20M=round(float(growth["Height at 20 Years, Maximum (feet)"])*.3048, 5),
                   matureM=round(float(growth["Height, Mature (feet)"])*.3048, 5),
                   basicKgM3=round(material["specific_gravity"]*1000, 3),
                   greenMoeMPa=material["modulus_of_elasticity_mpa"])
        report.update(toleranceSE=errors, woodLocator=material["locator"], plantsURL=growth["plants_profile"])
        rows[species], provenance[species] = row, report
    publish(FOLDER, schema, rows, provenance, check)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    compile_oaks(args.dataset, args.check)
