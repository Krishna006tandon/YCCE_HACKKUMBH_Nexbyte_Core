"""Offline cBioPortal record validation and SBS96 reconstruction for M07."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path

from engine.ingest import Hg19, InputValidationError
from engine.signatures import _channel_for_variant
from eval import recovery_cohort as c

ROOT = Path(__file__).resolve().parents[1]
PROFILE_URL = f"{c.API_BASE}/molecular-profiles/{c.MUTATION_PROFILE_ID}"
OLD = c.STUDY_ID + "-bfebbca0fa7d6a5f"
NEW = c.STUDY_ID + "-6b76d24b998589b5"
SOURCES = ("study-samples", "sampleClinical", "patientClinical", "mutations")


def digest(rows):
    # Independent of gzip headers, timestamps and API page order.
    serialized = sorted(json.dumps(r, sort_keys=True, separators=(",", ":")) for r in rows)
    return hashlib.sha256("\n".join(serialized).encode()).hexdigest()


def acquire(old_root, new_root):
    """Explicit one-time public acquisition only. Evaluation never calls this."""
    if any(c._within_repository(p) for p in (old_root, new_root)):
        raise ValueError("Cache directories must be outside the worktree")
    old = old_root / OLD
    samples = c._read_cache(old / "study-samples.json.gz")
    seen = {i["patientId"] for i in c._read_cache(old / "sampleClinical.json.gz")}
    fresh = {s["sampleId"]: s["patientId"] for s in samples if s["patientId"] not in seen}
    new_root.mkdir(parents=True, exist_ok=True)
    profile = c._api_json(PROFILE_URL)
    (new_root / "profile.json").write_text(json.dumps(profile, indent=2) + "\n", encoding="utf8")
    c._fetch_study_data(new_root, sorted(fresh), sorted(set(fresh.values())))


def load_sources(old_root, new_root, data):
    manifest = json.loads((ROOT / "DATA_MANIFEST.json").read_text(encoding="utf8"))
    for src in manifest["sources"]:
        name = src.get("derivedHumanFile", src.get("localFile"))
        if name in (c.GENE_INFO_FILENAME, c.REFERENCE_FILENAME, "NCBI2Reactome_Homo_sapiens_All_Levels.txt"):
            if c._sha256_file(data / name) != src.get("derivedSha256", src.get("sha256")):
                raise ValueError(f"Reference digest mismatch for {name}")
    profile = json.loads((new_root / "profile.json").read_text(encoding="utf8"))
    if (profile["molecularProfileId"] != c.MUTATION_PROFILE_ID or profile["studyId"] != c.STUDY_ID
            or profile["study"]["referenceGenome"] != "hg19" or profile["datatype"] != "MAF"
            or "whole exome sequencing" not in profile["description"].lower()):
        raise ValueError("Unverified study, build or territory")
    if profile["description"] != manifest["m07"]["description"]:
        raise ValueError("Profile metadata changed")
    batches = []
    for key, folder in (("original", old_root / OLD), ("additional", new_root / NEW)):
        batch = {}
        for name in SOURCES:
            rows = c._read_cache(folder / (name + ".json.gz"))
            if digest(rows) != manifest["m07"][key][name]["contentSha256"]:
                raise ValueError(f"Cache differs from pinned snapshot for {key}/{name}")
            batch[name] = rows
        patients = {r["sampleId"]: r["patientId"] for r in batch["study-samples"]}
        if len(patients) != len(set(patients.values())) or len(patients) != len(batch["study-samples"]):
            raise ValueError("Expected one study sample per patient")
        ids = {r["sampleId"] for r in batch["sampleClinical"]}
        if any(r["studyId"] != c.STUDY_ID or patients[r["sampleId"]] != r["patientId"]
               or r["sampleId"] not in ids for r in batch["sampleClinical"] + batch["mutations"]):
            raise ValueError("Inconsistent sample or patient join")
        if any(r["molecularProfileId"] != c.MUTATION_PROFILE_ID for r in batch["mutations"]):
            raise ValueError("Unexpected mutation profile")
        if batches and (patients != batches[0]["patients"] or ids & batches[0]["ids"]
                        or ids | batches[0]["ids"] != set(patients)):
            raise ValueError("Original and additional cohorts must partition the study by patient")
        labels, summary = c._label_samples(sorted(ids), batch["study-samples"], batch["sampleClinical"],
                                           batch["patientClinical"])
        summary["uniquePatients"] = summary.pop("uniquePatientIdsAmongMatrixSamples")
        batches.append(dict(ids=ids, patients=patients, labels=labels, summary=summary,
                            mutations=batch["mutations"]))
    return batches


def rebuild(rows, reference, symbols):
    spectra = defaultdict(Counter)
    genes = defaultdict(set)
    qc = Counter()
    seen = set()
    for row in rows:
        if row["ncbiBuild"] != "GRCh37":
            qc["otherBuild"] += 1
            continue
        sample, chrom, pos = row["sampleId"], str(row["chr"]), row["startPosition"]
        ref, alt = row["referenceAllele"].upper(), row["variantAllele"].upper()
        kind = row["variantType"]
        if not ref or not set(ref) <= set("ACGT"):
            qc["uncheckableRef"] += 1
            continue
        if kind == "SNP" and (len(ref) != 1 or len(alt) != 1 or alt not in "ACGT" or ref == alt
                              or row["endPosition"] != pos):
            qc["invalidSnp"] += 1
            continue
        if kind != "SNP" and (kind not in {"INS", "DEL", "ONP"} or ref == alt
                              or not alt or (alt != "-" and not set(alt) <= set("ACGT"))):
            qc["invalidOther"] += 1
            continue
        try:
            if kind == "SNP":
                context = reference.sequence(chrom, pos - 1, pos + 1)
                actual = context[1]
            else:
                actual = reference.sequence(chrom, pos, pos + len(ref) - 1)
        except InputValidationError:
            qc["unsupportedContigOrSequence"] += 1
            continue
        if actual != ref:
            qc["refMismatch"] += 1
            continue
        key = sample, chrom, pos, ref, alt
        if key in seen:
            qc["duplicate"] += 1
            continue
        seen.add(key)
        if kind == "SNP":
            channel = _channel_for_variant(dict(context=context, ref=ref, alt=alt))
            if not channel:
                raise ValueError("Invalid channel after reference validation")
            spectra[sample][channel] += 1
            qc["validatedSbs"] += 1
        else:
            qc["validatedOther"] += 1
        gene = c._mutation_gene_symbol(row, symbols)
        if gene:
            genes[sample].add(str(row["entrezGeneId"]))
        else:
            qc["unmappedGeneAmongValidated"] += 1
    return spectra, genes, dict(sorted(qc.items()))


def prepare(data, old_root, new_root, genome):
    old, new = load_sources(old_root, new_root, data)
    patients = old["patients"]
    labels = old["labels"] | new["labels"]
    # Split the original labels before filtering so no historical test case can move into training.
    splits = c._stratified_group_split(sorted(old["labels"]), patients, labels, c.SPLIT_SEED)
    splits["exploratory"] = splits.pop("heldout")
    if c._sha256_ids({patients[i] for i in splits["exploratory"]}) != (
            "19753a7fee7a2fe14cbef26de10cdaf53621ce75458d87b5944a97c06bc7b8f4"):
        raise ValueError("Historical holdout changed")
    splits["additional"] = sorted(new["labels"])
    symbols = c._load_gene_symbol_map(data)
    ref = Hg19(genome)
    qc, counts, genes = {}, {}, {}
    try:
        for key, batch in (("original", old), ("additional", new)):
            sbs, mapped, checks = rebuild(batch["mutations"], ref, symbols)
            counts.update(sbs)
            genes.update(mapped)
            qc[key] = dict(studySamples=len(batch["ids"]), mutationRows=len(batch["mutations"]),
                           samplesWithRecords=len({r["sampleId"] for r in batch["mutations"]}),
                           labels=batch["summary"], checks=checks, samplesWithSbs=len(sbs))
    finally:
        ref.close()
    proof = {}
    for key, ids in splits.items():
        eligible = [i for i in ids if counts.get(i) and genes.get(i)]
        splits[key] = eligible
        proof[key] = dict(n=len(eligible), classes=c._class_counts(eligible, labels),
                          noSbs=sum(not counts.get(i) for i in ids),
                          noMappedGenesWithSbs=sum(bool(counts.get(i)) and not genes.get(i) for i in ids),
                          sparseBelow100=sum(sum(counts[i].values()) < 100 for i in eligible),
                          patientSetSha256=c._sha256_ids({patients[i] for i in eligible}))
    if proof["additional"]["patientSetSha256"] != "ee7affe009769d51e0b81d2f39afa99e9f06cb0b5aedf1a50c592ac8224ef9e8":
        raise ValueError("Additional evaluation set changed")
    return splits, labels, counts, genes, symbols, dict(audit=qc, split=proof)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description="Acquire additional public API cache outside Git")
    cli.add_argument("--original", type=Path, required=True)
    cli.add_argument("--additional", type=Path, required=True)
    args = cli.parse_args()
    acquire(args.original, args.additional)
