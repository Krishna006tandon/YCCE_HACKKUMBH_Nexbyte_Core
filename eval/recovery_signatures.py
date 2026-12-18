"""Synthetic, context-annotated VCF evaluation of the live SBS96 pipeline."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import time
from pathlib import Path
from typing import Any

import numpy as np

from engine.ingest import parse_input
from engine.signatures import REFERENCE_FILENAME, SOURCE_VERSION, _load_reference, analyze


DEV_SEED = 20261219
EVAL_SEED = 20261220
SIGNATURE_GROUPS = (
    ("SBS3", "SBS5"),
    ("SBS6", "SBS1"),
    ("SBS30", "SBS8"),
    ("SBS2", "SBS13"),
    ("SBS15", "SBS26"),
    ("SBS44", "SBS3"),
)
MUTATION_BURDENS = (750, 5000)
PENALTY_CANDIDATES = (0.25, 0.5, 1.0, 2.0, 4.0)
REPLICATES_PER_GROUP_BURDEN = 2


def _vcf_for_spectrum(channels: list[str], counts: np.ndarray) -> bytes:
    lines = [
        "##fileformat=VCFv4.2",
        '##INFO=<ID=CTX,Number=1,Type=String,Description="Explicit synthetic trinucleotide context">',
        "##contig=<ID=SIM>",
        "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO",
    ]
    position = 1
    for channel, count in zip(channels, counts):
        context = channel[0] + channel[2] + channel[6]
        ref, alt = channel[2], channel[4]
        for _ in range(int(count)):
            lines.append(f"SIM\t{position}\t.\t{ref}\t{alt}\t.\tPASS\tCTX={context}")
            position += 1
    return ("\n".join(lines) + "\n").encode("ascii")


def _make_samples(
    seed: int,
    split: str,
    channels: list[str],
    signature_names: list[str],
    matrix: np.ndarray,
) -> list[dict[str, Any]]:
    rng = np.random.default_rng(seed)
    signature_indices = {signature: signature_names.index(signature) for group in SIGNATURE_GROUPS for signature in group}
    samples: list[dict[str, Any]] = []
    for group_index, group in enumerate(SIGNATURE_GROUPS):
        for burden in MUTATION_BURDENS:
            for replicate in range(REPLICATES_PER_GROUP_BURDEN):
                weights = rng.dirichlet(np.full(len(group), 2.0))
                truth = np.zeros(len(signature_names), dtype=float)
                for signature, weight in zip(group, weights):
                    truth[signature_indices[signature]] = weight
                probabilities = matrix[:, [signature_indices[name] for name in group]] @ weights
                probabilities = probabilities / probabilities.sum()
                counts = rng.multinomial(burden, probabilities)
                raw_vcf = _vcf_for_spectrum(channels, counts)
                sample_id = f"{split}-g{group_index + 1}-n{burden}-r{replicate + 1}"
                parsed = parse_input(raw_vcf, f"{sample_id}.vcf", sample_id)
                samples.append(
                    {
                        "sampleId": sample_id,
                        "inputSha256": hashlib.sha256(raw_vcf).hexdigest(),
                        "parsed": parsed,
                        "truth": truth,
                        "observedCount": int(counts.sum()),
                        "split": split,
                    }
                )
    return samples


def _cosine(left: np.ndarray, right: np.ndarray) -> float:
    denominator = float(np.linalg.norm(left) * np.linalg.norm(right))
    return float(np.dot(left, right) / denominator) if denominator else 0.0


def _metric_summary(values: list[float]) -> dict[str, Any]:
    if not values:
        raise ValueError("Cannot summarize an empty evaluation set")
    return {
        "count": len(values),
        "mean": float(np.mean(values)),
        "median": float(np.median(values)),
        "minimum": float(np.min(values)),
        "atLeast090": sum(value >= 0.90 for value in values),
        "percentAtLeast090": float(100 * sum(value >= 0.90 for value in values) / len(values)),
    }


def _evaluate(
    samples: list[dict[str, Any]],
    signature_names: list[str],
    data_dir: Path,
    penalty: float,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    weight_cosines: list[float] = []
    reconstruction_cosines: list[float] = []
    sample_results: list[dict[str, Any]] = []
    fit_status_counts = {"computed": 0, "partial": 0}
    partial_limitations: dict[str, int] = {}
    for sample in samples:
        started = time.perf_counter()
        fit = analyze(
            sample["parsed"]["variants"],
            {
                "genomeBuild": "GRCh37",
                "territory": "exome",
                "dataDir": str(data_dir),
                "modelSelectionPenalty": penalty,
            },
        )
        elapsed_ms = (time.perf_counter() - started) * 1000
        if fit["status"] not in fit_status_counts:
            raise RuntimeError(f"Synthetic sample {sample['sampleId']} fit returned {fit['status']}: {fit['limitations']}")
        fit_status_counts[fit["status"]] += 1
        for limitation in fit["limitations"]:
            partial_limitations[limitation] = partial_limitations.get(limitation, 0) + 1
        predicted = np.zeros(len(signature_names), dtype=float)
        signature_indices = {name: index for index, name in enumerate(signature_names)}
        for weight in fit["weights"]:
            predicted[signature_indices[weight["signature"]]] = weight["fraction"]
        truth_cosine = _cosine(sample["truth"], predicted)
        weight_cosines.append(truth_cosine)
        reconstruction_cosines.append(float(fit["reconstructionCosine"]))
        sample_results.append(
            {
                "sampleId": sample["sampleId"],
                "split": sample["split"],
                "mutationCount": sample["observedCount"],
                "inputSha256": sample["inputSha256"],
                "knownWeightCosine": truth_cosine,
                "reconstructionCosine": float(fit["reconstructionCosine"]),
                "selectedSignatures": [weight["signature"] for weight in fit["weights"]],
                "elapsedMs": elapsed_ms,
                "status": fit["status"],
                "limitations": fit["limitations"],
            }
        )
    return (
        {
            "knownWeightCosine": _metric_summary(weight_cosines),
            "reconstructionCosine": _metric_summary(reconstruction_cosines),
            "fitStatusCounts": fit_status_counts,
            "partialLimitations": partial_limitations,
        },
        sample_results,
    )


def run_evaluation(data_dir: Path) -> dict[str, Any]:
    channels, signature_names, reference = _load_reference(data_dir)
    missing = sorted(
        {signature for group in SIGNATURE_GROUPS for signature in group} - set(signature_names)
    )
    if missing:
        raise ValueError(f"Synthetic benchmark signatures absent from reference: {', '.join(missing)}")
    dev_samples = _make_samples(DEV_SEED, "dev", channels, signature_names, reference)
    eval_samples = _make_samples(EVAL_SEED, "eval", channels, signature_names, reference)
    dev_results: dict[str, Any] = {}
    for penalty in PENALTY_CANDIDATES:
        summary, _ = _evaluate(dev_samples, signature_names, data_dir, penalty)
        key = str(penalty)
        dev_results[key] = summary
    chosen_penalty = max(
        PENALTY_CANDIDATES,
        key=lambda value: (
            dev_results[str(value)]["knownWeightCosine"]["mean"],
            -abs(value - 1.0),
        ),
    )
    eval_summary, eval_sample_results = _evaluate(
        eval_samples, signature_names, data_dir, chosen_penalty
    )
    return {
        "schemaVersion": "1.0",
        "sourceVersion": SOURCE_VERSION,
        "referenceFile": REFERENCE_FILENAME,
        "referenceSha256": hashlib.sha256((data_dir / REFERENCE_FILENAME).read_bytes()).hexdigest(),
        "syntheticBenchmark": {
            "contextSource": "Explicit per-record INFO/CTX annotations sampled from the pinned reference channels",
            "contig": "SIM",
            "coordinates": "Synthetic sequential positions; not human genomic coordinates",
            "devSeed": DEV_SEED,
            "evalSeed": EVAL_SEED,
            "groupCount": len(SIGNATURE_GROUPS),
            "samplesPerSplit": len(dev_samples),
            "mutationBurdenRange": [min(MUTATION_BURDENS), max(MUTATION_BURDENS)],
            "signatureGroups": [list(group) for group in SIGNATURE_GROUPS],
        },
        "modelSelection": {
            "method": "Forward non-negative least squares with BIC-style complexity penalty",
            "devPenaltyCandidates": list(PENALTY_CANDIDATES),
            "selectedPenalty": chosen_penalty,
            "selectionMetric": "Development known-weight cosine mean only",
        },
        "development": dev_results[str(chosen_penalty)],
        "evaluation": eval_summary,
        "evaluationSamples": eval_sample_results,
        "limitations": [
            "Evaluation uses synthetic context-annotated VCFs on a non-human SIM contig.",
            "This benchmark validates file parsing and refitting against known synthetic mixtures, not human-coordinate annotation.",
            "Reconstruction cosine and known-weight cosine are distinct metrics.",
            "Held-out benchmark seed was not used for model selection.",
        ],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=Path(os.environ.get("MED03_DATA_DIR", ".")))
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    result = run_evaluation(args.data_dir)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    print(json.dumps({"out": str(args.out), "development": result["development"], "evaluation": result["evaluation"]}, indent=2))


if __name__ == "__main__":
    main()
