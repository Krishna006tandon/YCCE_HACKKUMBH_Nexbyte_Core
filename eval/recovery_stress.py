"""Independent synthetic VCF stress test, using an indexed non-human SIM contig."""
import argparse
import hashlib
import json
import tempfile
from pathlib import Path

import numpy as np

from engine.ingest import parse_input
from engine.signatures import _load_reference, analyze
from eval.recovery_signatures import _cosine, _metric_summary

DEV, FINAL = 7120251, 7120252
GROUPS = (("SBS3", "SBS5"), ("SBS6", "SBS1"), ("SBS15", "SBS26", "SBS44"),
          ("SBS30", "SBS8"), ("SBS2", "SBS13", "SBS1"), ("SBS5", "SBS40a"))
BURDENS = (50, 150, 750, 5000)
CANDIDATES = (("nnls", 4.), ("nnls", 1.), ("em", 0.), ("em", 0.5), ("em", 1.5))


def fixture(channels, counts, directory):
    """Nonoverlapping triplets, alternating strands, no INFO annotation."""
    sequence = []
    lines = ["##fileformat=VCFv4.2", "##contig=<ID=SIM>",
             "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO"]
    complement = str.maketrans("ACGT", "TGCA")
    for key, n in zip(channels, counts):
        for _ in range(int(n)):
            tri, alt = key[0] + key[2] + key[-1], key[4]
            if len(sequence) % 2:
                tri, alt = tri.translate(complement)[::-1], alt.translate(complement)
            lines.append(f"SIM\t{3*len(sequence)+2}\t.\t{tri[1]}\t{alt}\t.\tPASS\t.")
            sequence.append(tri)
    bases = "".join(sequence)
    n = len(bases)
    fasta = f">SIM\n{bases}\n".encode()
    (directory / "GRCh37.fa").write_bytes(fasta)
    (directory / "GRCh37.fa.fai").write_bytes(f"SIM\t{n}\t5\t{n}\t{n+1}\n".encode())
    raw = ("\n".join(lines) + "\n").encode()
    parsed = parse_input(raw, "sim.vcf", "sim", "GRCh37", data_dir=directory)
    return parsed["variants"], hashlib.sha256(raw + fasta).digest()


def score(data, seed, candidates, groups=GROUPS):
    channels, names, matrix = _load_reference(data)
    rng = np.random.default_rng(seed)
    digest = hashlib.sha256()
    results = {key: [] for key in candidates}
    with tempfile.TemporaryDirectory() as temp:
        for group in groups:
            for burden in BURDENS:
                for _ in range(3):
                    truth = np.zeros(len(names))
                    truth[[names.index(k) for k in group]] = rng.dirichlet([2.] * len(group))
                    spectrum = matrix @ truth
                    counts = rng.multinomial(burden, spectrum / spectrum.sum())
                    variants, checksum = fixture(channels, counts, Path(temp))
                    digest.update(checksum)
                    for key in candidates:
                        method, penalty = key
                        fit = analyze(variants, dict(dataDir=data, genomeBuild="GRCh37", territory="exome",
                                                     signatureSolver=method, modelSelectionPenalty=penalty))
                        if not np.array_equal(counts, [r["count"] for r in fit["sbs96"]]):
                            raise ValueError("Failed reference context round-trip")
                        pred = np.zeros_like(truth)
                        for row in fit["weights"]:
                            pred[names.index(row["signature"])] = row["fraction"]
                        results[key].append((burden, "+".join(group), _cosine(pred, truth),
                                             fit["reconstructionCosine"], np.abs(pred-truth).sum()/2))
    return results, digest.hexdigest()


def summarize(rows):
    return dict(weight=_metric_summary([r[2] for r in rows]),
                meanReconstruction=float(np.mean([r[3] for r in rows])),
                meanTotalVariation=float(np.mean([r[4] for r in rows])))


# Additional identity challenge frozen after the first stress test. No retraining.
UNSEEN = (("SBS20", "SBS21"), ("SBS14", "SBS10a", "SBS10b"), ("SBS36", "SBS18"))
UNSEEN_SEED = 7120253


def challenge(data):
    key = ("nnls", 1.)
    values, digest = score(data, UNSEEN_SEED, [key], UNSEEN)
    rows = values[key]
    return dict(syntheticOnly=True, seed=UNSEEN_SEED, solver=key, inputDigest=digest,
                overall=summarize(rows),
                byGroup={g: summarize([r for r in rows if r[1] == g]) for g in sorted({r[1] for r in rows})},
                byBurden={n: summarize([r for r in rows if r[0] == n]) for n in BURDENS})


def run(data, development_only=False):
    dev, digest = score(data, DEV, CANDIDATES)
    selected = max(dev, key=lambda k: summarize(dev[k])["weight"]["mean"])
    out = dict(developmentSeed=DEV, finalSeed=FINAL, developmentDigest=digest,
               development={f"{k[0]}-{k[1]}": summarize(v) for k, v in dev.items()},
               selected=selected, selection="Max development mean weight cosine, first candidate breaks ties")
    if not development_only:
        final, digest = score(data, FINAL, [selected])
        rows = final[selected]
        out.update(finalDigest=digest, syntheticOnly=True, overall=summarize(rows),
                   byBurden={n: summarize([r for r in rows if r[0] == n]) for n in BURDENS},
                   byGroup={g: summarize([r for r in rows if r[1] == g]) for g in sorted({r[1] for r in rows})})
    return out


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--development-only", action="store_true")
    mode.add_argument("--unseen", action="store_true")
    args = parser.parse_args()
    result = challenge(args.data_dir) if args.unseen else run(args.data_dir, args.development_only)
    args.out.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf8")
    print(result.get("selected", result.get("solver")), result.get("overall"))
