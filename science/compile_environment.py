"""Local quantitative references for opt-in characterization of a site."""
import argparse
import json
import math
import statistics
from pathlib import Path

from profiles import ROOT, checked_inputs, publish, require


def lithology(raw):
    require(raw["fields"] == ["sample", "porosityPercent", "dryBulkGcm3", "unconfinedPsi"], "Rock units")
    records = raw["values"]
    require(len(records) == len({r[0] for r in records}) == 16, "Core IDs")
    complete = [r for r in records if r[-1] is not None]
    require(len(complete) == 15, "Missing rock tests")
    _, pores, density, strength = zip(*complete)

    def summary(data, factor):
        return [round(v * factor, 6) for v in (min(data), statistics.median(data), max(data))]

    key = "U12e.04-F"
    record = dict(porosity=summary(pores, .01), dryBulkKgM3=summary(density, 1000),
                  unconfinedMPa=summary(strength, .006894757293168),
                  correlation=[round(statistics.correlation(x, y), 6) for x, y in
                               [(pores, density), (pores, strength), (density, strength)]])
    return {key: record}, {key: dict(complete=len(complete), total=len(records), uncertainty=None)}


def hydraulic(raw):
    require(raw["fields"] == ["class", "n", "residualVol", "saturatedVol", "log10AlphaPerCm",
                             "log10N", "log10KsCmDay"], "Hydraulic units")
    rows, report = {}, {}
    for name, samples, *pairs in raw["values"]:
        require(name not in rows and samples > 0 and all(len(p) == 2 and p[1] >= 0 for p in pairs), "Class")
        residual, saturated, log_alpha, log_n, log_ks = (p[0] for p in pairs)
        alpha, n = 10**log_alpha, 10**log_n
        require(n > 1 and 0 < residual < saturated < 1, "Retention parameters")
        theta = [residual + (saturated-residual)/(1+(h*alpha)**n)**(1-1/n) for h in (15000, 330, 100)]
        rows[name] = dict(water=[residual, saturated], conductivityMDay=round(10**log_ks/100, 7),
                          retention=[round(v, 7) for v in theta])
        report[name] = dict(samples=samples, standardDeviations=dict(zip(raw["fields"][2:], [p[1] for p in pairs])))
    require(set(rows) == {"Sand", "Loam", "Clay"}, "Missing class")
    return rows, report


def climate(raw):
    require(raw["fields"] == ["multiplier", "daylightBaseH", "exponent", "vaporScale",
                             "temperatureExponentPerC", "divisor"], "Hamon units")
    factor, hours, power, vapor, exponent, divisor = raw["values"]
    require(hours == 12 and power == 2, "Hamon day length")
    table = [round(factor*vapor*math.exp(exponent*t)/divisor, 6) for t in range(41)]
    error = max(abs((a+b)/2 - factor*vapor*math.exp(exponent*(i+.5))/divisor)
                for i, (a, b) in enumerate(zip(table, table[1:])))
    return {"Hamon": dict(petMmDay=table)}, {"Hamon": dict(maxMidpointErrorMmDay=round(error, 7),
                                                           coefficientUncertainty=None)}


def compile_environment(dataset, check):
    for build, key in [(lithology, "tuff"), (hydraulic, "rosetta"), (climate, "hamon")]:
        folder = ROOT / "science" / build.__name__
        manifest = json.loads((folder / "sources.json").read_bytes())
        schema = json.loads((folder / "schema.json").read_bytes())
        require(manifest["version"] == schema["version"] == 1 and schema["domain"] == build.__name__, "Domain")
        raw = json.loads(checked_inputs(dataset, manifest["sources"], {key: "US-PD"})[key])
        require(raw["url"] == manifest["sources"][key]["url"] and raw["license"] == "US-PD", "Source")
        rows, provenance = build(raw)
        publish(folder, schema, rows, provenance, check)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dataset", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    compile_environment(args.dataset, args.check)
