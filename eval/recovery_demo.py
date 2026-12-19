"""Build a local synthetic composite from pinned M07 training records only."""
import argparse
from collections import Counter
import csv
import hashlib
import io
import json
from pathlib import Path
import random

from engine.clones import COPY_NUMBER_SCHEMA
from engine.ingest import Hg19, InputValidationError
from eval import recovery_cohort as c
from eval.recovery_records import ROOT, load_sources

SAMPLE = "SIM_EXOME_M08"
SEED = 8032026
PURITY = 0.8
MAF = "M08_synthetic_exome.maf"
CN = "M08_simulated_copy_number.tsv"
HEADER = ("Hugo_Symbol Entrez_Gene_Id NCBI_Build Chromosome Start_Position End_Position Strand "
          "Variant_Classification Variant_Type Reference_Allele Tumor_Seq_Allele1 Tumor_Seq_Allele2 "
          "Tumor_Sample_Barcode HGVSp_Short CONTEXT t_ref_count t_alt_count t_depth Simulation").split()


def candidates(rows, training, symbols, reference):
    """Carry source alleles and annotations together. Never copy a source barcode or depth to output."""
    for row in rows:
        if row["sampleId"] not in training or row["ncbiBuild"] != "GRCh37" or row["variantType"] != "SNP":
            continue
        chrom, pos = str(row["chr"]), row["startPosition"]
        ref, alt = row["referenceAllele"], row["variantAllele"]
        gene = c._mutation_gene_symbol(row, symbols)
        if (chrom not in {str(i) for i in range(1, 23)} or not gene or row["endPosition"] != pos
                or ref not in set("ACGT") or alt not in set("ACGT") or ref == alt
                or not row.get("mutationType") or row.get("proteinChange") in (None, "", ".", "-")):
            continue
        try:
            context = reference.sequence(chrom, pos - 5, pos + 5)
        except InputValidationError:
            continue
        if len(context) != 11 or context[5] != ref or not set(context) <= set("ACGT"):
            continue
        yield (row["sampleId"], chrom, pos, ref, alt, gene, row["entrezGeneId"],
               row["mutationType"], row["proteinChange"], context)


def simulate(chrom, ccf):
    # Deliberately exact counts. Copy gains are simulated by chromosome, not inferred from records.
    cn = 3 if chrom in {"3", "8", "12", "17"} else 2
    depth = 700
    alt = round(depth * PURITY * ccf / (PURITY * cn + 2 * (1 - PURITY)))
    return cn, depth - alt, alt


def render(records, seed=SEED):
    ordered = sorted(records)
    rng = random.Random(seed)
    rng.shuffle(ordered)
    donors, positions, selected = Counter(), set(), []
    for record in ordered:
        donor, chrom, pos = record[:3]
        if donors[donor] >= 6 or (chrom, pos) in positions:
            continue
        donors[donor] += 1
        positions.add((chrom, pos))
        selected.append(record)
        if len(selected) == 600:
            break
    if len(selected) != 600:
        raise ValueError("Insufficient verified distinct training loci")
    rng.shuffle(selected)
    maf, sidecar = io.StringIO(), io.StringIO()
    a, b = [csv.writer(stream, delimiter="\t", lineterminator="\n") for stream in (maf, sidecar)]
    a.writerow(HEADER)
    b.writerow(COPY_NUMBER_SCHEMA.split(",") + ["Simulation"])
    for index, (_, chrom, pos, ref, alt, gene, entrez, kind, protein, ctx) in enumerate(selected):
        ccf = (0.95, 0.95, 0.95, 0.50, 0.50, 0.15)[index % 6]
        cn, nref, nalt = simulate(chrom, ccf)
        a.writerow([gene, entrez, "GRCh37", chrom, pos, pos, "+", kind, "SNP", ref, ref, alt,
                    SAMPLE, protein, ctx, nref, nalt, nref + nalt, "SYNTHETIC_COMPOSITE_SIMULATED_COUNTS"])
        b.writerow([SAMPLE, chrom, pos, ref, alt, cn, 1, "SIMULATED_CN_AND_MULTIPLICITY"])
    return maf.getvalue().encode(), sidecar.getvalue().encode(), len(donors)


def build(data, original, additional, genome, out):
    if c._within_repository(out) or any((p / ".git").exists() for p in [out.resolve(), *out.resolve().parents]):
        raise ValueError("Keep demo files outside Git")
    old, _ = load_sources(original, additional, data)
    split = c._stratified_group_split(sorted(old["labels"]), old["patients"], old["labels"], c.SPLIT_SEED)
    training = set(split["train"])
    proof = json.loads((ROOT / "eval/aggregates/lift.json").read_text())["split"]["train"]
    if c._sha256_ids({old["patients"][s] for s in training}) != proof["patientSetSha256"]:
        raise ValueError("Training patient set changed")
    reference = Hg19(genome)
    try:
        records = candidates(old["mutations"], training, c._load_gene_symbol_map(data), reference)
        maf, sidecar, donors = render(records)
    finally:
        reference.close()
    manifest = dict(sample=SAMPLE, seed=SEED, build="GRCh37", territory="exome", profile=c.MUTATION_PROFILE_ID,
                    trainingContributors=donors, loci=600, maxPerContributor=6, purity=PURITY,
                    simulated="Composite sample, counts, VAF, CN, multiplicity, CCF groups and growth assumptions",
                    source="Public exome SNP annotations, NCBI symbols and verified hg19 contexts. No patient inference.",
                    sha256={MAF: hashlib.sha256(maf).hexdigest(), CN: hashlib.sha256(sidecar).hexdigest()})
    files = {MAF: maf, CN: sidecar, "provenance.json": (json.dumps(manifest, indent=2) + "\n").encode()}
    out.mkdir(parents=True, exist_ok=True)
    for name, content in files.items():
        path = out / name
        if path.exists() and path.read_bytes() != content:
            raise FileExistsError(f"Choose a fresh directory to avoid overwriting {name}")
    for name, content in files.items():
        if not (out / name).exists():
            (out / name).write_bytes(content)
    return manifest


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for flag in ("data-dir", "original", "additional", "genome", "out"):
        parser.add_argument("--" + flag, type=Path, required=True)
    args = parser.parse_args()
    print(json.dumps(build(args.data_dir, args.original, args.additional, args.genome, args.out), indent=2))
