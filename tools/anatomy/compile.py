"""Compile the authenticated v0.2 snapshot. Python 3.10+, standard library only."""
import argparse
import collections
import hashlib
import json
import math
from pathlib import Path
import re
import time
import zipfile

ROOT = Path(__file__).resolve().parents[2]
ARCHIVE = "41840d74061f740708a318398c33eefde4fe75ed30695042d698cf2eef94390a"
MANIFEST = "6a7b0342f6ed9d1dfa29dc75e5a8d85b1aaaa780cfff35fb73ca147e822e824c"
PROFILE = "engine/src/shoulder-v1.json"
EVIDENCE = "docs/anatomy/evidence.json"
REPORT = "docs/anatomy/manifest.json"
FRAME = "PEL_ASIS_PSIS_Suprasternale_right_up_anterior"
ARMY = "USARMY_ANSURII_2012"
LANDMARKS = "RUESCAS2025_LANDMARKS"
SETH = "seth2019-table1"
# Exact labels for the reviewed source keys in the signed-off snapshot.
# Everything else is metadata only, including CC BY without a version.
RELEASE = {
    ARMY: "US government dataset; unlimited public release (distribution unlimited)",
    LANDMARKS: "CC BY 4.0",
    SETH: "CC BY 4.0",
    "BERTSATOS2025_CSG": "CC BY 4.0",
    "KUDZIA_2022_BSP": "CC BY 4.0",
    "opensim_arm26": "CC-BY-3.0",
    "opensim-arm26": "CC BY 3.0",
    "CHARLES2019_DTI": "CC-BY-4.0",
    "palmieri2023_cervical_ROM": "CC-BY-4.0",
}
UNITS = set("1 mm² mm⁴ mm m cm deg rad kg*m^2 cm2 N g count um s kg percent bool "
            "optimal_fiber_lengths/s cm^2 cm^3 mm^2 %BW rad/s optimal_fiber_length/s "
            "rad,m kg/m^2 degree deg/s kg/m3 m/s".split())


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def encode(data, pretty=False):
    return (json.dumps(data, ensure_ascii=False, allow_nan=False, sort_keys=True,
                       indent=2 if pretty else None, separators=None if pretty else (",", ":")) + "\n").encode()


def read_snapshot(path):
    # No extraction, glob outside the root, remote URL or trust in a rehashed manifest.
    if path.is_dir():
        base = path.resolve()
        names = {p.relative_to(base).as_posix() for p in base.rglob("*") if p.is_file()}

        def read(name):
            p = (base / name).resolve()
            require(p.is_relative_to(base), "outside dataset")
            return p.read_bytes()

        return verify_files(names, read)
    with path.open("rb") as stream:
        sha = hashlib.sha256()
        for block in iter(lambda: stream.read(1 << 20), b""):
            sha.update(block)
        require(sha.hexdigest() == ARCHIVE, "v0.2 ZIP SHA-256")
        with zipfile.ZipFile(stream) as archive:
            names = archive.namelist()
            require(len(names) == len(set(names)), "duplicate entry")
            return verify_files(set(names), archive.read)


def verify_files(names, read):
    manifest = read("manifest.sha256")
    require(digest(manifest) == MANIFEST, "v0.2 manifest SHA-256")
    expected = dict(line.split("  ", 1)[::-1] for line in manifest.decode().splitlines())
    require(names == set(expected) | {"manifest.sha256"}, "unexpected or missing files")
    data = {}
    for name, sha in expected.items():
        raw = read(name)
        require(digest(raw) == sha, "checksum " + name)
        if name.endswith(".json"):
            data[name[:-5]] = json.loads(raw)
    return data


def validate(data):
    ds, coverage, inventory = (data[k] for k in ("dataset", "coverage", "bone_inventory"))
    rows = ds["observations"]
    require(ds["schema_version"] == coverage["version"] == "0.2", "schema")
    require(ds["sources"] == data["sources"], "source index")
    sources = {s["source_key"]: s for s in ds["sources"]}
    require(len(sources) == coverage["sources"] == len(ds["sources"]) == 25 and
            len({s["source_url"] for s in sources.values()}) == coverage["distinct_source_urls"] == 23,
            "source count")
    require({s["source_id"]: s["license"] for s in sources.values()
             if s["source_id"] in RELEASE} == RELEASE, "source license")
    require(len({b["bone_id"] for b in inventory["bones"]}) == len(inventory["bones"]) == 206, "nominal bones")
    require(len(rows) == coverage["observations"] == 22671 and
            collections.Counter(r["origin_front"] for r in rows) == coverage["by_front"], "coverage")
    ids = set()
    for row in rows:
        oid, key = row["observation_id"], row["source_key"]
        require(re.fullmatch("obs_[0-9a-f]{24}", oid) and oid not in ids, "observation id")
        ids.add(oid)
        require(all(row[k] == sources[key][k] for k in ("source_url", "source_id", "license")), oid)
        for k in ("structure", "profile"):
            require(row[k+"_id"] and row[k+"_key"] == key+":"+row[k+"_id"], oid)
        require(row["unit"] in UNITS and row["unit_si"] in
                (None, "m", "m²", "m⁴", "rad", "kg", "N", "kg·m²"), "unit " + oid)
        if row["quantity"].endswith("_xyz"):
            require(row["coordinate_frame"] and len(row["value"]) == 3, "frame " + oid)
        require(row["kind"] and row["quantity"] and row["stat_type"] and row["value"] is not None, oid)
    for kind, count in (("structure", "structure_keys_source_specific"), ("profile", "profiles_source_specific")):
        require(len({r[kind+"_key"] for r in rows}) == coverage[count], count)
    paths = data["frentes/musculos-inferiores/muscle_paths"]
    require(len(paths) == 86 and all(p["frame"] for path in paths for p in path["points"]), "paths")
    require(len(data["frentes/ossos/covariances_ruescas"]) == 53 and
            len(data["frentes/ossos/correlations_bertsatos"]) == 1088, "structural evidence")
    return rows


def attribution(s):
    p, sid = s["provenance"], s["source_id"]
    info = {k: s[k] for k in ("source_key", "source_id", "source_title", "source_url", "license")}
    info["selected"] = sid in RELEASE
    if info["selected"]:
        info["credit"] = (p.get("attribution") or p.get("author") or p.get("authors") or
                          ("US Army, ANSUR II (2012)" if sid == ARMY else s["source_title"]))
        info["terms"] = (p.get("release_memo_url") or p.get("license_url") or
                         "https://creativecommons.org/licenses/by/4.0/")
        if p.get("git_blob_sha1") or p.get("blob"):
            info["blob"] = p.get("git_blob_sha1") or p["blob"]
    return info


def distribution(data, rows, group):
    name = "ANSURII_" + group
    a = data["frentes/antropometria/joint_distributions"][name]["absolute"]
    dims = json.loads(Path(__file__).with_name("profile.schema.json").read_bytes())["properties"]["dimensions"]["const"]
    require(a["source_id"] == ARMY and a["profile_id"] == name and a["distribution"] == "absolute", name)
    ix = [a["columns"].index(k) for k in dims]
    require(all(a["units"][i] == "mm" for i in ix), "anthropometric units")
    quantiles = [r for r in rows if r["source_id"] == ARMY and r["profile_id"] == name and
                 r["quantity"] == "stature" and r["stat_type"] in ("aggregate_p01", "aggregate_p99")]
    require(len(quantiles) == 2 and all(r["unit_si"] == "m" for r in quantiles), name)
    result = {"n": a["n"], "heightP01P99": sorted(round(r["value_si"], 9) for r in quantiles),
              "mean": [round(a["mean"][i]/1000, 9) for i in ix],
              "sd": [round(a["sample_sd"][i]/1000, 9) for i in ix],
              "r": [[a["pearson_correlation"][i][j] for j in ix] for i in ix]}
    for i in ix:
        for j in ix:
            cov = a["pearson_correlation"][i][j]*a["sample_sd"][i]*a["sample_sd"][j]
            require(math.isclose(cov, a["sample_covariance"][i][j], abs_tol=.0001), "covariance")
    return dims, result, [r["observation_id"] for r in quantiles]


def selected(row):
    sid, structure, q, stat = (row[k] for k in ("source_id", "structure_id", "quantity", "stat_type"))
    if sid == LANDMARKS:
        return stat == "mean_xyz" and re.fullmatch("surface_(lt|rt)_(clavicale|acromion|axilla_ant|axilla_post)", structure)
    if sid == "BERTSATOS2025_CSG":
        return structure.startswith(("humerus_", "ulna_")) and q in ("Max Distance", "Area 50%") and stat in ("mean", "sd_sample")
    if sid == "KUDZIA_2022_BSP":
        return row["profile_id"].endswith("_proposed") and structure in ("segment:upper_arm_r", "segment:forearm_r") and stat in ("aggregate_mean", "aggregate_sd")
    if sid == "CHARLES2019_DTI":
        return structure == "muscle:rectus_femoris" and q in ("muscle_volume", "muscle_length")
    if sid == SETH:
        return structure in ("deltoideus_anterior", "deltoideus_middle", "deltoideus_posterior", "pectoralis_major_clavicle")
    if sid == "opensim-arm26":
        return structure in ("biclong", "trilong")
    if sid == "palmieri2023_cervical_ROM":
        return q in ("active_rom_right_rotation", "active_rom_left_rotation")
    return False


def compact(row):
    # Keep even the native units of quantities the archive did not normalize.
    return {k: row[k] for k in ("observation_id", "source_id", "profile_id", "structure_id",
                               "quantity", "stat_type", "coordinate_frame", "n", "unit", "value", "locator")}


def products(data):
    rows = validate(data)
    selected_rows = [r for r in rows if selected(r)]
    evidence = {"aggregate": [], "model": [], "derived": {}, "individualMeasurements": []}
    profile = {"schema": 1, "id": "shoulder-v1", "units": "m", "anthropometry": {},
               "surface": {"frame": FRAME, "lt": {}, "rt": {}}, "fibers": {}}
    for group in ("male", "female"):
        dims, stats, ids = distribution(data, rows, group)
        profile["dimensions"] = dims
        profile["anthropometry"][group] = stats
        evidence["derived"][group] = {"source": ARMY, "profile": "ANSURII_"+group,
            "table": "frentes/antropometria/joint_distributions.json#absolute",
            "heightQuantiles": ids, "dimensions": dims, "transform": "subset; mm / 1000; Pearson unchanged"}
    for r in selected_rows:
        sid = r["source_id"]
        require(sid in RELEASE and RELEASE[sid] == r["license"], "unreviewed license")
        evidence["model" if sid in (SETH, "opensim-arm26") else "aggregate"].append(compact(r))
        if sid == LANDMARKS:
            _, side, mark = r["structure_id"].split("_", 2)
            require(r["coordinate_frame"] == FRAME and r["unit"] == "mm" and r["unit_si"] == "m"
                    and mark not in profile["surface"][side], "landmark")
            profile["surface"][side][mark] = [round(x/1000, 9) for x in r["value"]]
        if sid == SETH and r["quantity"] == "optimal_fiber_length":
            require(r["stat_type"] == "model_config" and r["unit"] == "m" and
                    r["structure_id"] not in profile["fibers"], "fiber")
            profile["fibers"][r["structure_id"]] = r["value"]
    joints = [j for j in data["frentes/juntas/joint_definitions"] if
              j["profile_id"] == "opensim_arm26" and j["name"] in ("r_shoulder", "r_elbow")]
    require(len(joints) == 2, "Arm26")
    for joint in joints:
        require(all(joint[k] in joint["frames"] for k in ("parent_frame", "child_frame")), "joint frame")
        for axis in joint["axes"]:
            # Arm26 serializes non-unit dummy axes for fixed zero rotations.
            fixed = axis["mapping"] == {"type": "Constant", "value": 0.0} and not axis["coordinates"]
            length = math.hypot(*axis["axis"])
            require(axis["output_unit"] in ("rad", "m") and length > 0 and
                    (fixed or abs(length-1) < 1e-6), "axis")
    evidence["modelJoints"] = joints
    evidence["boneCorrelations"] = [v for v in data["frentes/ossos/correlations_bertsatos"]
        if v["source_id"] == "BERTSATOS2025_CSG" and v["structure_id"].startswith(("humerus_", "ulna_"))
        and v["quantity_a"] == "Max Distance" and v["quantity_b"] == "Area 50%"]
    require(len(evidence["boneCorrelations"]) == 4 and len(profile["fibers"]) == 4
            and all(len(profile["surface"][k]) == 4 for k in ("lt", "rt")), "missing evidence")
    files = {PROFILE: encode(profile), EVIDENCE: encode(evidence, True)}
    coverage = data["coverage"]
    files[REPORT] = encode({
        "compiler": 1, "schema": profile["schema"], "dataset": coverage["version"],
        "archiveSha256": ARCHIVE, "manifestSha256": MANIFEST,
        "outputs": {k: {"sha256": digest(v), "bytes": len(v)} for k, v in files.items()},
        "policy": "Regional allowlist v1. No individual pooling, imputation or mesh redistribution. Native evidence subset; runtime SI conversion, rounding and matrix projection.",
        "coverage": {k: coverage[k] for k in ("by_front", "observations", "numeric_observations",
                    "distinct_source_urls", "sources", "profiles_source_specific", "structure_keys_source_specific")},
        "nominalBones": len(data["bone_inventory"]["bones"]),
        "selectedRowsBySource": dict(collections.Counter(r["source_id"] for r in selected_rows)),
        "limitations": ["Military cohorts only", "External landmarks, no internal centers or complete contours",
                        "OpenSim ranges are model settings", "No oral or facial reconstruction",
                        "No cadaveric case as a population prior", "DTI lower limb only, n=10"],
        "sources": [attribution(s) for s in data["sources"]]
    }, True)
    return files


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", required=True, type=Path)
    parser.add_argument("--check", action="store_true", help="regenerate in memory and compare bytes")
    args = parser.parse_args()
    start = time.perf_counter()
    try:
        files = products(read_snapshot(args.dataset))
        for name, content in files.items():
            dest = ROOT / name
            if args.check:
                require(dest.read_bytes() == content, "different bytes: " + name)
            else:
                dest.write_bytes(content)
        print(f"{PROFILE} {len(files[PROFILE])} B sha256={digest(files[PROFILE])} {time.perf_counter()-start:.3f}s")
    except (OSError, KeyError, ValueError, zipfile.BadZipFile) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
