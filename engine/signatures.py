"""COSMIC SBS96 extraction and non-negative signature refitting."""

from __future__ import annotations

import csv
import os
from pathlib import Path
from typing import Any

import numpy as np
from scipy.optimize import nnls


REFERENCE_FILENAME = "COSMIC_v3.4_SBS_GRCh37_exome.txt"
SOURCE_VERSION = "COSMIC v3.4; SigProfilerAssignment v1.1.5; GRCh37 exome"
_COMPLEMENT = str.maketrans("ACGT", "TGCA")


class SignatureReferenceError(ValueError):
    """Raised when a local signature matrix is incomplete or invalid."""


def _channel_for_variant(variant: dict[str, Any]) -> str | None:
    context = variant.get("context")
    ref = variant.get("ref")
    alt = variant.get("alt")
    if not isinstance(context, str) or not isinstance(ref, str) or not isinstance(alt, str):
        return None
    context = context.upper()
    ref = ref.upper()
    alt = alt.upper()
    if len(context) != 3 or len(ref) != 1 or len(alt) != 1 or ref == alt:
        return None
    if any(base not in "ACGT" for base in context) or context[1] != ref:
        return None
    if ref in {"A", "G"}:
        context = context.translate(_COMPLEMENT)[::-1]
        ref = ref.translate(_COMPLEMENT)
        alt = alt.translate(_COMPLEMENT)
    if ref not in {"C", "T"} or alt not in "ACGT":
        return None
    return f"{context[0]}[{ref}>{alt}]{context[2]}"


def _load_reference(data_dir: Path) -> tuple[list[str], list[str], np.ndarray]:
    path = data_dir / REFERENCE_FILENAME
    if not path.is_file():
        raise SignatureReferenceError(f"Local signature reference is missing: {path.name}")
    with path.open("r", encoding="utf-8-sig", newline="") as reference_file:
        rows = list(csv.reader(reference_file, delimiter="\t"))
    if not rows or len(rows[0]) < 2:
        raise SignatureReferenceError("Signature reference header is malformed")
    header = rows[0]
    contexts: list[str] = []
    values: list[list[float]] = []
    for row_number, row in enumerate(rows[1:], start=2):
        if len(row) != len(header):
            raise SignatureReferenceError(f"Signature reference row {row_number} has the wrong number of columns")
        context = row[0].strip()
        if context in contexts:
            raise SignatureReferenceError(f"Duplicate SBS channel in reference: {context}")
        try:
            values.append([float(value) for value in row[1:]])
        except ValueError:
            raise SignatureReferenceError(f"Non-numeric signature value on row {row_number}") from None
        contexts.append(context)
    matrix = np.asarray(values, dtype=float)
    if len(contexts) != 96 or matrix.shape != (96, len(header) - 1):
        raise SignatureReferenceError("Expected 96 SBS channels and a rectangular signature matrix")
    if any("[" not in channel or "]" not in channel for channel in contexts):
        raise SignatureReferenceError("Signature reference contains invalid SBS channel labels")
    if not np.isfinite(matrix).all() or (matrix < 0).any():
        raise SignatureReferenceError("Signature reference contains non-finite or negative values")
    totals = matrix.sum(axis=0)
    if not np.allclose(totals, 1.0, rtol=0.0, atol=1e-3):
        raise SignatureReferenceError("Signature reference columns are not normalized to one")
    return contexts, header[1:], matrix


def _fit_subset(
    matrix: np.ndarray,
    counts: np.ndarray,
    selected: list[int],
) -> tuple[np.ndarray, np.ndarray, float]:
    activities, _ = nnls(matrix[:, selected], counts, maxiter=max(1000, 3 * len(selected)))
    reconstructed = matrix[:, selected] @ activities
    residual_sum_squares = float(np.square(counts - reconstructed).sum())
    return activities, reconstructed, residual_sum_squares


def _select_and_fit(
    matrix: np.ndarray,
    counts: np.ndarray,
    penalty: float,
    max_signatures: int,
) -> tuple[list[int], np.ndarray, np.ndarray]:
    channels, signature_count = matrix.shape

    def criterion(residual_sum_squares: float, parameter_count: int) -> float:
        mean_square_error = max(residual_sum_squares / channels, np.finfo(float).tiny)
        return channels * np.log(mean_square_error) + penalty * parameter_count * np.log(channels)

    selected: list[int] = []
    current_score = float("inf")
    activities = np.zeros(0, dtype=float)
    reconstructed = np.zeros_like(counts)
    while len(selected) < min(max_signatures, signature_count):
        best_index: int | None = None
        best_score = float("inf")
        best_activities = np.zeros(0, dtype=float)
        best_reconstructed = np.zeros_like(counts)
        for index in range(signature_count):
            if index in selected:
                continue
            proposed = selected + [index]
            proposed_activities, proposed_reconstructed, residual = _fit_subset(matrix, counts, proposed)
            score = criterion(residual, len(proposed))
            if score < best_score:
                best_index = index
                best_score = score
                best_activities = proposed_activities
                best_reconstructed = proposed_reconstructed
        if best_index is None or (selected and best_score >= current_score - 1e-9):
            break
        selected.append(best_index)
        activities = best_activities
        reconstructed = best_reconstructed
        current_score = best_score
    if not selected:
        raise SignatureReferenceError("No signature model could be fitted")
    return selected, activities, reconstructed


def _unavailable(limitations: list[str]) -> dict[str, Any]:
    return {
        "status": "unavailable",
        "method": None,
        "sourceVersion": None,
        "limitations": limitations,
        "sbs96": [],
        "weights": [],
        "reconstructionCosine": None,
        "indels": {
            "status": "unavailable",
            "counts": [],
            "weights": [],
            "limitations": ["ID83 reference and classification are not installed"],
        },
    }


def fit_counts(
    channel_counts: dict[str, int | float],
    config: dict[str, Any],
) -> dict[str, Any]:
    """Refit a labeled SBS96 count vector against the pinned local reference."""
    if config.get("genomeBuild") != "GRCh37":
        return _unavailable(["COSMIC reference is GRCh37; an explicit matching genome build is required"])
    if config.get("territory") != "exome":
        return _unavailable(["COSMIC reference is exome-specific; explicitly select territory='exome'"])

    data_dir = Path(config.get("dataDir") or os.environ.get("MED03_DATA_DIR", ".")).expanduser()
    try:
        channels, signatures, reference = _load_reference(data_dir)
    except SignatureReferenceError as error:
        return _unavailable([str(error)])

    channel_index = {channel: index for index, channel in enumerate(channels)}
    counts = np.zeros(96, dtype=float)
    limitations: list[str] = []
    unknown_channels = 0
    for channel, raw_value in channel_counts.items():
        try:
            value = float(raw_value)
        except (TypeError, ValueError):
            return _unavailable(["SBS96 input counts must be finite and non-negative"])
        if not np.isfinite(value) or value < 0:
            return _unavailable(["SBS96 input counts must be finite and non-negative"])
        if channel not in channel_index:
            unknown_channels += 1
            continue
        counts[channel_index[channel]] += value
    if unknown_channels:
        limitations.append(f"{unknown_channels} input channel labels did not match the pinned SBS96 reference")
    if not counts.any():
        return _unavailable(["No validated SBS96 counts were available for refitting"])

    try:
        penalty = float(config.get("modelSelectionPenalty", 1.0))
        max_signatures = int(config.get("maxSignatures", 10))
    except (TypeError, ValueError):
        return _unavailable(["Model selection configuration is invalid"])
    if not np.isfinite(penalty) or penalty < 0 or max_signatures < 1:
        return _unavailable(["Model selection configuration is invalid"])

    selected, activities, reconstructed = _select_and_fit(reference, counts, penalty, max_signatures)
    activity_total = float(activities.sum())
    if activity_total <= 0 or not np.isfinite(activity_total):
        return _unavailable(["Signature refitting returned no finite non-negative activities"])
    observed_norm = float(np.linalg.norm(counts))
    reconstructed_norm = float(np.linalg.norm(reconstructed))
    cosine = (
        float(np.dot(counts, reconstructed) / (observed_norm * reconstructed_norm))
        if observed_norm > 0 and reconstructed_norm > 0
        else None
    )
    weights = [
        {
            "signature": signatures[index],
            "fraction": float(activity / activity_total),
            "estimatedCount": float(activity),
        }
        for index, activity in zip(selected, activities)
        if activity > 0
    ]
    status = "partial" if limitations else "computed"
    if len(selected) == max_signatures and max_signatures < len(signatures):
        status = "partial"
        limitations.append(
            f"Forward selection reached the configured {max_signatures}-signature cap; additional signatures may be underfit"
        )
    return {
        "status": status,
        "method": "non-negative least squares with forward BIC model selection",
        "sourceVersion": SOURCE_VERSION,
        "limitations": limitations,
        "sbs96": [
            {
                "channel": channel,
                "count": int(counts[index]) if counts[index].is_integer() else float(counts[index]),
            }
            for index, channel in enumerate(channels)
        ],
        "weights": weights,
        "reconstructionCosine": cosine,
        "indels": {
            "status": "unavailable",
            "counts": [],
            "weights": [],
            "limitations": ["No compatible COSMIC ID83 reference and classifier are installed"],
        },
    }


def analyze(variants: list[dict[str, Any]], config: dict[str, Any]) -> dict[str, Any]:
    """Fit COSMIC v3.4 GRCh37 exome SBS96 signatures to parsed variants."""
    build = config.get("genomeBuild")
    territory = config.get("territory")
    if build != "GRCh37":
        return _unavailable(["COSMIC reference is GRCh37; an explicit matching genome build is required"])
    if territory != "exome":
        return _unavailable(["COSMIC reference is exome-specific; explicitly select territory='exome'"])
    data_dir = Path(config.get("dataDir") or os.environ.get("MED03_DATA_DIR", ".")).expanduser()
    try:
        channels, signatures, reference = _load_reference(data_dir)
    except SignatureReferenceError as error:
        return _unavailable([str(error)])

    channel_index = {channel: index for index, channel in enumerate(channels)}
    counts = np.zeros(96, dtype=float)
    snv_count = 0
    contextual_count = 0
    for variant in variants:
        ref = variant.get("ref")
        alt = variant.get("alt")
        if isinstance(ref, str) and isinstance(alt, str) and len(ref) == len(alt) == 1:
            snv_count += 1
        channel = _channel_for_variant(variant)
        if channel is None or channel not in channel_index:
            continue
        counts[channel_index[channel]] += 1
        contextual_count += 1
    if contextual_count == 0:
        return _unavailable(["No validated SBS96 context is available for this sample"])
    if not counts.any():
        return _unavailable(["No SBS96 mutations were available for refitting"])

    try:
        penalty = float(config.get("modelSelectionPenalty", 1.0))
        max_signatures = int(config.get("maxSignatures", 10))
    except (TypeError, ValueError):
        return _unavailable(["Model selection configuration is invalid"])
    if not np.isfinite(penalty) or penalty < 0 or max_signatures < 1:
        return _unavailable(["Model selection configuration is invalid"])
    selected, activities, reconstructed = _select_and_fit(
        reference, counts, penalty, max_signatures
    )
    activity_total = float(activities.sum())
    if activity_total <= 0 or not np.isfinite(activity_total):
        return _unavailable(["Signature refitting returned no finite non-negative activities"])
    observed_norm = float(np.linalg.norm(counts))
    reconstructed_norm = float(np.linalg.norm(reconstructed))
    cosine = (
        float(np.dot(counts, reconstructed) / (observed_norm * reconstructed_norm))
        if observed_norm > 0 and reconstructed_norm > 0
        else None
    )
    weights = [
        {
            "signature": signatures[index],
            "fraction": float(activity / activity_total),
            "estimatedCount": float(activity),
        }
        for index, activity in zip(selected, activities)
        if activity > 0
    ]
    limitations: list[str] = []
    status = "computed"
    if contextual_count < snv_count:
        status = "partial"
        limitations.append(
            f"SBS96 fit used {contextual_count} of {snv_count} SNVs with validated context"
        )
    max_signatures = int(config.get("maxSignatures", 10))
    if len(selected) == max_signatures and max_signatures < len(signatures):
        status = "partial"
        limitations.append(
            f"Forward selection reached the configured {max_signatures}-signature cap; additional signatures may be underfit"
        )
    return {
        "status": status,
        "method": "non-negative least squares with forward BIC model selection",
        "sourceVersion": SOURCE_VERSION,
        "limitations": limitations,
        "sbs96": [
            {"channel": channel, "count": int(counts[index])}
            for index, channel in enumerate(channels)
        ],
        "weights": weights,
        "reconstructionCosine": cosine,
        "indels": {
            "status": "unavailable",
            "counts": [],
            "weights": [],
            "limitations": ["No compatible COSMIC ID83 reference and classifier are installed"],
        },
    }
