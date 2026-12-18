"""Exact CIViC evidence joins; absent or ambiguous matches remain unknown."""

from __future__ import annotations

import csv
import hashlib
import os
import re
from functools import lru_cache
from pathlib import Path
from typing import Any


EVIDENCE_FILENAME = "nightly-ClinicalEvidenceSummaries.tsv"
VARIANT_FILENAME = "nightly-VariantSummaries.tsv"
PROFILE_FILENAME = "nightly-MolecularProfileSummaries.tsv"
SOURCE_URL = "https://civicdb.org/downloads/nightly/"


def _unavailable(limitation: str) -> dict[str, Any]:
    return {
        "status": "unavailable",
        "sourceVersion": None,
        "limitations": [limitation],
        "items": [],
    }


def _normalize(value: str) -> str:
    return re.sub(r"\s+", " ", value.strip()).casefold()


def _normalize_protein_change(value: str) -> str:
    normalized = re.sub(r"[\s()]", "", value.strip()).casefold()
    return normalized[2:] if normalized.startswith("p.") else normalized


def _read_tsv(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source, delimiter="\t")
        if reader.fieldnames is None:
            raise ValueError(f"{path.name} has no TSV header")
        return list(reader)


@lru_cache(maxsize=4)
def _load_references(
    evidence_path: str,
    variant_path: str,
    profile_path: str,
    signatures: tuple[tuple[str, int, int], ...],
) -> tuple[list[dict[str, str]], dict[str, dict[str, str]], dict[str, set[str]], str]:
    del signatures
    evidence = _read_tsv(Path(evidence_path))
    variants = _read_tsv(Path(variant_path))
    profiles = _read_tsv(Path(profile_path))
    required_evidence = {
        "molecular_profile_id",
        "disease",
        "evidence_status",
        "evidence_id",
    }
    if not evidence or not required_evidence.issubset(evidence[0]):
        raise ValueError("CIViC evidence summary schema is missing required columns")
    if not variants or not {"variant_id", "gene", "variant", "single_variant_molecular_profile_id"}.issubset(variants[0]):
        raise ValueError("CIViC variant summary schema is missing required columns")
    if not profiles or not {"molecular_profile_id", "variant_ids"}.issubset(profiles[0]):
        raise ValueError("CIViC molecular-profile summary schema is missing required columns")

    variant_by_id = {row["variant_id"]: row for row in variants if row.get("variant_id")}
    profile_to_variants = {
        row["molecular_profile_id"]: {
            value.strip() for value in row.get("variant_ids", "").split(",") if value.strip()
        }
        for row in profiles
        if row.get("molecular_profile_id")
    }
    digest = hashlib.sha256()
    for path in (Path(evidence_path), Path(variant_path), Path(profile_path)):
        digest.update(path.read_bytes())
    return evidence, variant_by_id, profile_to_variants, digest.hexdigest()


def _variant_aliases(row: dict[str, str]) -> set[str]:
    values = [row.get("variant", ""), *row.get("variant_aliases", "").split(",")]
    values.extend(row.get("hgvs_descriptions", "").split(","))
    aliases = {
        _normalize_protein_change(value)
        for value in values
        if value.strip()
    }
    aliases.discard("")
    return aliases


def analyze(
    variants: list[dict[str, Any]],
    clone_result: dict[str, Any],
    config: dict[str, Any],
) -> dict[str, Any]:
    """Return exact variant + disease CIViC records, or explicitly abstain."""
    data_dir = Path(
        config.get("dataDir") or os.environ.get("MED03_DATA_DIR", ".")
    ).expanduser()
    paths = [data_dir / name for name in (EVIDENCE_FILENAME, VARIANT_FILENAME, PROFILE_FILENAME)]
    missing = [path.name for path in paths if not path.is_file()]
    if missing:
        return _unavailable("Local CIViC summaries are missing: " + ", ".join(missing))
    disease = config.get("diseaseContext")
    if not isinstance(disease, str) or not disease.strip():
        return _unavailable(
            "Exact disease context is required for evidence matching; no disease or therapy inference was made."
        )
    try:
        signatures = tuple(
            (path.name, path.stat().st_size, path.stat().st_mtime_ns) for path in paths
        )
        evidence_rows, variants_by_id, profiles, digest = _load_references(
            *(str(path.resolve()) for path in paths), signatures
        )
    except (OSError, UnicodeDecodeError, ValueError) as error:
        return _unavailable(f"Local CIViC reference validation failed: {error}")

    assignments = {
        assignment["variantId"]: assignment["cloneId"]
        for assignment in clone_result.get("variantAssignments", [])
    }
    input_variants: dict[str, list[dict[str, Any]]] = {}
    for variant in variants:
        gene = variant.get("gene")
        protein_change = variant.get("proteinChange")
        if isinstance(gene, str) and gene.strip() and isinstance(protein_change, str) and protein_change.strip():
            input_variants.setdefault(gene.strip().casefold(), []).append(variant)

    evidence_by_profile: dict[str, list[dict[str, str]]] = {}
    for row in evidence_rows:
        if row.get("evidence_status", "").casefold() != "accepted":
            continue
        if row.get("is_flagged", "").casefold() == "true":
            continue
        if _normalize(row.get("disease", "")) != _normalize(disease):
            continue
        profile_id = row.get("molecular_profile_id", "")
        if profile_id:
            evidence_by_profile.setdefault(profile_id, []).append(row)

    items: list[dict[str, Any]] = []
    for gene_key, submitted_variants in input_variants.items():
        for civic_variant in variants_by_id.values():
            if _normalize(civic_variant.get("gene", "")) != gene_key:
                continue
            profile_id = civic_variant.get("single_variant_molecular_profile_id", "")
            profile_variants = profiles.get(profile_id, set())
            if len(profile_variants) != 1 or civic_variant.get("variant_id") not in profile_variants:
                continue
            aliases = _variant_aliases(civic_variant)
            for submitted in submitted_variants:
                protein_change = str(submitted["proteinChange"])
                if _normalize_protein_change(protein_change) not in aliases:
                    continue
                for evidence in evidence_by_profile.get(profile_id, []):
                    items.append(
                        {
                            "id": evidence["evidence_id"],
                            "source": "CIViC",
                            "sourceVersion": "nightly summaries SHA-256 " + digest,
                            "gene": str(submitted["gene"]),
                            "variant": protein_change,
                            "disease": disease.strip(),
                            "drug": evidence.get("therapies") or None,
                            "direction": evidence.get("evidence_direction") or None,
                            "evidenceLevel": evidence.get("evidence_level") or None,
                            "description": evidence.get("evidence_statement") or "",
                            "url": evidence.get("evidence_civic_url")
                            or SOURCE_URL,
                            "cloneId": assignments.get(str(submitted.get("id"))),
                        }
                    )

    if not items:
        return {
            "status": "partial",
            "sourceVersion": "CIViC nightly summaries SHA-256 " + digest,
            "limitations": [
                "No exact accepted CIViC variant + disease record matched; evidence remains unknown, not absent."
            ],
            "items": [],
        }
    return {
        "status": "computed",
        "sourceVersion": "CIViC nightly summaries SHA-256 " + digest,
        "limitations": [
            "Only exact accepted single-variant profile and disease matches are shown.",
            "CIViC records are research evidence, not treatment recommendations.",
        ],
        "items": items,
    }
