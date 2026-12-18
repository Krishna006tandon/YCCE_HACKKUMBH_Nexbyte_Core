"""Deterministic, uncertainty-aware clustering of observed variant fractions."""

from __future__ import annotations

import csv
import io
import math
import re
from typing import Any

from engine.ingest import InputValidationError


COPY_NUMBER_SCHEMA = (
    "Tumor_Sample_Barcode,Chromosome,Start_Position,Reference_Allele,"
    "Tumor_Seq_Allele2,Total_Copy_Number,Variant_Multiplicity"
)


class CopyNumberValidationError(InputValidationError):
    """Raised when a variant-level copy-number sidecar is invalid."""


def _chromosome(value: str) -> str:
    chromosome = value.strip()
    return chromosome[3:] if chromosome.lower().startswith("chr") else chromosome


def parse_copy_number_file(
    raw_bytes: bytes,
    filename: str,
    sample_id: str,
) -> dict[tuple[str, int, str, str], tuple[int, int]]:
    """Load exact per-variant total copy number and multiplicity annotations."""
    if not filename.lower().endswith(".tsv"):
        raise CopyNumberValidationError("Copy-number sidecar must be a tab-separated .tsv file")
    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise CopyNumberValidationError("Copy-number sidecar must be UTF-8 TSV") from None
    reader = csv.DictReader(io.StringIO(text), delimiter="\t")
    required = set(COPY_NUMBER_SCHEMA.split(","))
    if reader.fieldnames is None or not required.issubset(reader.fieldnames):
        raise CopyNumberValidationError(
            "Copy-number TSV requires columns: " + COPY_NUMBER_SCHEMA
        )
    annotations: dict[tuple[str, int, str, str], tuple[int, int]] = {}
    for line_number, row in enumerate(reader, start=2):
        if row.get("Tumor_Sample_Barcode", "").strip() != sample_id:
            continue
        try:
            position = int(row["Start_Position"])
            total_copy_number = int(row["Total_Copy_Number"])
            multiplicity = int(row["Variant_Multiplicity"])
        except (TypeError, ValueError):
            raise CopyNumberValidationError(
                f"Invalid integer in copy-number TSV line {line_number}"
            ) from None
        ref = row["Reference_Allele"].strip().upper()
        alt = row["Tumor_Seq_Allele2"].strip().upper()
        chromosome = _chromosome(row["Chromosome"])
        if (
            position < 1
            or total_copy_number < 1
            or multiplicity < 1
            or multiplicity > total_copy_number
            or not chromosome
            or not re.fullmatch(r"[ACGT]+", ref)
            or not re.fullmatch(r"[ACGT]+", alt)
            or ref == alt
        ):
            raise CopyNumberValidationError(
                f"Invalid variant copy-number annotation on line {line_number}"
            )
        key = (chromosome, position, ref, alt)
        value = (total_copy_number, multiplicity)
        if key in annotations:
            raise CopyNumberValidationError(
                f"Duplicate copy-number annotation on line {line_number}"
            )
        annotations[key] = value
    if not annotations:
        raise CopyNumberValidationError(
            f"Copy-number TSV contains no rows for selected sample {sample_id}"
        )
    return annotations


def _wilson_interval(fraction: float, depth: int) -> tuple[float, float]:
    if depth <= 0 or not 0 <= fraction <= 1:
        raise ValueError("Read fraction and depth are outside their valid ranges")
    z = 1.959963984540054
    denominator = 1 + z * z / depth
    center = (fraction + z * z / (2 * depth)) / denominator
    radius = (
        z
        * math.sqrt(fraction * (1 - fraction) / depth + z * z / (4 * depth * depth))
        / denominator
    )
    return max(0.0, center - radius), min(1.0, center + radius)


def _observed_fraction(
    variant: dict[str, Any],
) -> tuple[float, float, float, bool] | None:
    alt_count = variant.get("altCount")
    depth = variant.get("depth")
    value = variant.get("vaf")
    valid_vaf = (
        isinstance(value, (int, float))
        and math.isfinite(value)
        and 0 <= value <= 1
    )
    if isinstance(alt_count, int) and isinstance(depth, int) and depth > 0:
        if 0 <= alt_count <= depth:
            count_fraction = alt_count / depth
            if not valid_vaf or math.isclose(float(value), count_fraction, rel_tol=0.0, abs_tol=0.005):
                low, high = _wilson_interval(count_fraction, depth)
                return count_fraction, low, high, False
            return float(value), float(value), float(value), True
    if valid_vaf:
        return float(value), float(value), float(value), False
    return None


def _cluster_points(points: list[dict[str, Any]]) -> list[list[dict[str, Any]]]:
    ordered = sorted(points, key=lambda point: (point["value"], point["variant"]["id"]))
    clusters: list[list[dict[str, Any]]] = []
    for point in ordered:
        if not clusters or point["low"] > max(member["high"] for member in clusters[-1]):
            clusters.append([point])
        else:
            clusters[-1].append(point)
    return clusters


def analyze(variants: list[dict[str, Any]], config: dict[str, Any]) -> dict[str, Any]:
    """Cluster measured VAFs, or CCFs when purity and exact CN are available."""
    limitations = [
        "Single-sample clusters and the candidate tree are hypotheses; bulk VAF/CCF does not identify ancestry.",
        "Low VAF is not evidence of resistance.",
    ]
    purity = config.get("purity")
    copy_number = config.get("copyNumberByVariant", {})
    use_ccf = (
        isinstance(purity, (int, float))
        and math.isfinite(purity)
        and 0 < purity <= 1
        and isinstance(copy_number, dict)
        and bool(copy_number)
    )
    points: list[dict[str, Any]] = []
    skipped_without_measurement = 0
    skipped_without_copy_number = 0
    invalid_ccf = 0
    inconsistent_count_fields = 0
    for variant in variants:
        observed = _observed_fraction(variant)
        if observed is None:
            skipped_without_measurement += 1
            continue
        value, low, high, inconsistent_counts = observed
        inconsistent_count_fields += inconsistent_counts
        prevalence_type = "vaf_proxy"
        if use_ccf:
            key = (
                _chromosome(str(variant.get("chrom", ""))),
                variant.get("pos"),
                str(variant.get("ref", "")).upper(),
                str(variant.get("alt", "")).upper(),
            )
            annotation = copy_number.get(key)
            if annotation is None:
                skipped_without_copy_number += 1
                continue
            total_copy_number, multiplicity = annotation
            factor = (
                float(purity) * total_copy_number + 2 * (1 - float(purity))
            ) / (float(purity) * multiplicity)
            value *= factor
            low *= factor
            high *= factor
            if not math.isfinite(value) or value < 0 or value > 1:
                invalid_ccf += 1
                continue
            low = max(0.0, low)
            high = min(1.0, high)
            prevalence_type = "ccf"
        points.append(
            {
                "variant": variant,
                "value": value,
                "low": low,
                "high": high,
                "prevalenceType": prevalence_type,
            }
        )
    if use_ccf and not points:
        if skipped_without_measurement:
            limitations.append(
                f"{skipped_without_measurement} variants lacked usable read counts or VAF and were excluded."
            )
        if skipped_without_copy_number:
            limitations.append(
                f"{skipped_without_copy_number} measured variants lacked an exact copy-number sidecar match and were excluded from CCF."
            )
        if invalid_ccf:
            limitations.append(
                f"{invalid_ccf} variants had CCF estimates outside [0, 1] and were excluded."
            )
        if inconsistent_count_fields:
            limitations.append(
                f"{inconsistent_count_fields} variants had discordant VAF and read-count fields; no count-based interval was assigned."
            )
        return {
            "status": "unavailable",
            "method": None,
            "limitations": limitations
            + ["No measured variants had valid purity and exact variant-level copy-number annotations."],
            "nodes": [],
            "variantAssignments": [],
        }
    if not use_ccf:
        limitations.append(
            "Prevalence is a raw VAF proxy because purity, total copy number, or variant multiplicity was unavailable."
        )
    if skipped_without_measurement:
        limitations.append(
            f"{skipped_without_measurement} variants lacked usable read counts or VAF and were excluded."
        )
    if skipped_without_copy_number:
        limitations.append(
            f"{skipped_without_copy_number} measured variants lacked an exact copy-number sidecar match and were excluded from CCF."
        )
    if invalid_ccf:
        limitations.append(
            f"{invalid_ccf} variants had CCF estimates outside [0, 1] and were excluded."
        )
    if inconsistent_count_fields:
        limitations.append(
            f"{inconsistent_count_fields} variants had discordant VAF and read-count fields; no count-based interval was assigned."
        )
    if not points:
        return {
            "status": "unavailable",
            "method": None,
            "limitations": limitations + ["No usable measured allele fractions were available."],
            "nodes": [],
            "variantAssignments": [],
        }

    clusters = _cluster_points(points)
    clusters.sort(
        key=lambda cluster: (
            -float(sorted(point["value"] for point in cluster)[len(cluster) // 2]),
            min(point["variant"]["id"] for point in cluster),
        )
    )
    if len(points) < 2:
        limitations.append("Fewer than two measured variants support clustering; a tree is unresolved.")
    if len(clusters) == 1:
        limitations.append("No distinct branch cluster was resolved at the observed read-count uncertainty.")
    nodes: list[dict[str, Any]] = []
    assignments: list[dict[str, str]] = []
    for index, cluster in enumerate(clusters, start=1):
        values = sorted(point["value"] for point in cluster)
        median = values[len(values) // 2]
        low = min(point["low"] for point in cluster)
        high = max(point["high"] for point in cluster)
        clone_id = f"clone-{index}"
        is_trunk = index == 1
        node_limitations = [
            "Candidate trunk/branch labels are based on relative measured fractions, not proven ancestry."
        ]
        if use_ccf:
            node_limitations.append(
                "CCF uses the supplied purity, total copy number, and variant multiplicity; intervals reflect read-count uncertainty only."
            )
        else:
            node_limitations.append("VAF proxy is not cancer-cell prevalence.")
        nodes.append(
            {
                "id": clone_id,
                "parentId": None if is_trunk else "clone-1",
                "label": "Candidate trunk" if is_trunk else f"Candidate branch {index - 1}",
                "prevalence": median,
                "prevalenceType": "ccf" if use_ccf else "vaf_proxy",
                "variantCount": len(cluster),
                "genes": sorted(
                    {
                        str(point["variant"]["gene"])
                        for point in cluster
                        if point["variant"].get("gene")
                    }
                ),
                "intervalLow": low,
                "intervalHigh": high,
                "limitations": node_limitations,
            }
        )
        assignments.extend(
            {"variantId": point["variant"]["id"], "cloneId": clone_id}
            for point in cluster
        )
    return {
        "status": "partial" if limitations else "computed",
        "method": (
            "purity- and variant-copy-number-adjusted CCF clustering with Wilson read-count intervals"
            if use_ccf
            else "deterministic VAF-proxy clustering with Wilson read-count intervals"
        ),
        "limitations": limitations,
        "nodes": nodes,
        "variantAssignments": assignments,
    }
