"""Offline helpers. A profile pack contains only a version, domain and numeric records."""
from hashlib import sha256
from pathlib import Path
import json
import math

ROOT = Path(__file__).resolve().parents[1]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def encode(value, pretty=False):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, allow_nan=False,
                       **({"indent": 2} if pretty else {"separators": (",", ":")})) + "\n").encode()


def checked_inputs(dataset, sources, licenses):
    require(set(sources) == set(licenses), "Unexpected sources")
    result = {}
    for key, src in sources.items():
        require(src["license"] == licenses[key] and src["evidence"].startswith("https://")
                and src["citation"] and src["population"], f"Unreviewed source {key}")
        path = (dataset / src["path"]).resolve()
        require(path.is_relative_to(dataset.resolve()), "Input outside dataset")
        data = path.read_bytes()
        require(sha256(data).hexdigest() == src["sha256"], f"Hash mismatch: {path}")
        result[key] = data
    return result


def validate(row, schema):
    require(row.keys() == schema["fields"].keys(), "Missing or unexpected fields")
    for name, (unit, method, count, lo, hi) in schema["fields"].items():
        values = [row[name]] if count == 1 else row[name]
        require(unit and method and isinstance(values, list) and len(values) == count, name)
        require(all(type(v) in (int, float) and math.isfinite(v) and lo <= v <= hi for v in values), name)
        if name in schema["ordered"]:
            require(sorted(values) == values and values[0] < values[-1], f"Unordered {name}")


def publish(folder, schema, rows, provenance, check):
    for record in rows.values():
        validate(record, schema)
    pack = encode(dict(version=schema["version"], domain=schema["domain"], profiles=rows))
    target = ROOT / "engine" / "src" / (schema["domain"] + "-profiles.json")
    report = encode(dict(version=schema["version"], domain=schema["domain"],
                         sha256=sha256(pack).hexdigest(), bytes=len(pack),
                         sourcesSha256=sha256(encode(json.loads((folder / "sources.json").read_bytes()))).hexdigest(),
                         schemaSha256=sha256(encode(schema)).hexdigest(), records=provenance), True)
    for path, data in [(target, pack), (folder / "manifest.json", report)]:
        if check:
            require(path.read_bytes() == data, f"Stale {path}")
        else:
            path.write_bytes(data)
    print(f"{target.name}: {len(rows)} profiles, {len(pack)} bytes, {sha256(pack).hexdigest()}")
