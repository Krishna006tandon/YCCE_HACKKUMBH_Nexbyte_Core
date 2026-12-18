"""Exploratory, patient-grouped benchmark using public cBioPortal records."""

from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import json
import math
import os
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

import numpy as np
from scipy.optimize import minimize
from scipy.special import expit
from scipy.stats import rankdata

from engine.pathways import analyze as analyze_pathways
from engine.signatures import (
    REFERENCE_FILENAME,
    SOURCE_VERSION as SIGNATURE_SOURCE_VERSION,
    _load_reference,
    fit_counts,
)


STUDY_ID = "brca_tcga_pan_can_atlas_2018"
MUTATION_PROFILE_ID = f"{STUDY_ID}_mutations"
API_BASE = "https://www.cbioportal.org/api"
STUDY_URL = f"{API_BASE}/studies/{STUDY_ID}"
MUTATION_PROFILE_URL = f"{API_BASE}/molecular-profiles/{MUTATION_PROFILE_ID}/mutations/fetch"
SAMPLE_ATTRIBUTE = "CANCER_TYPE_DETAILED"
PATIENT_ATTRIBUTES = ("ICD_O_3_HISTOLOGY", "SUBTYPE")
CANONICAL_GENES = ("TP53", "KRAS", "NRAS", "BRAF", "PIK3CA", "EGFR", "PTEN", "APC", "ERBB2", "MYC")
SIGNATURE_PENALTY = 4.0
MAX_SIGNATURES = 10
SPLIT_SEED = 20261219
SPLIT_PROPORTIONS = (0.60, 0.20, 0.20)
C_GRID = (0.01, 0.1, 1.0, 10.0, 100.0)
GET_PAGE_SIZE = 500
CLINICAL_PAGE_SIZE = 100
MUTATION_PAGE_SIZE = 5000
MAX_API_PAGES = 100
MAX_MUTATION_ROWS = 1_000_000
USER_AGENT = "MED03-local-evaluation/1.0"
GENE_INFO_FILENAME = "Homo_sapiens_gene_info_taxid9606.tsv"
_EXPECTED_HG19_CHROM_LENGTHS = {
    "chr1": 249_250_621,
    "chr2": 243_199_373,
    "chrX": 155_270_560,
}


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def _sha256_ids(values: list[str] | tuple[str, ...] | set[str]) -> str:
    return hashlib.sha256("\n".join(sorted(values)).encode("utf-8")).hexdigest()


def _within_repository(path: Path) -> bool:
    repository = Path(__file__).resolve().parents[1]
    try:
        path.resolve().relative_to(repository)
        return True
    except ValueError:
        return False


def _load_matrix(path: Path) -> tuple[list[str], list[str], np.ndarray]:
    with path.open("r", encoding="utf-8-sig", newline="") as matrix_file:
        rows = list(csv.reader(matrix_file))
    if len(rows) != 97 or len(rows[0]) < 2:
        raise ValueError("Stored SBS96 matrix must contain one header and exactly 96 channels")
    header = rows[0]
    sample_ids = header[1:]
    channels = [row[0].strip() for row in rows[1:]]
    if len(sample_ids) != len(set(sample_ids)) or any(not item for item in sample_ids):
        raise ValueError("Stored SBS96 matrix contains missing or duplicate sample IDs")
    if len(channels) != len(set(channels)) or any(not item for item in channels):
        raise ValueError("Stored SBS96 matrix contains missing or duplicate channel labels")
    if any(len(row) != len(header) for row in rows[1:]):
        raise ValueError("Stored SBS96 matrix is not rectangular")
    try:
        matrix = np.asarray([[float(value) for value in row[1:]] for row in rows[1:]], dtype=float)
    except ValueError as error:
        raise ValueError("Stored SBS96 matrix contains a non-numeric value") from error
    if matrix.shape != (96, len(sample_ids)) or not np.isfinite(matrix).all() or (matrix < 0).any():
        raise ValueError("Stored SBS96 matrix has invalid dimensions or counts")
    if not np.equal(matrix, np.floor(matrix)).all():
        raise ValueError("Stored SBS96 matrix contains non-integer values; raw-count interpretation is invalid")
    return sample_ids, channels, matrix


def _api_json(url: str, body: dict[str, Any] | None = None) -> Any:
    headers = {"Accept": "application/json", "User-Agent": USER_AGENT}
    encoded = None
    if body is not None:
        encoded = json.dumps(body, separators=(",", ":")).encode("utf-8")
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=encoded, headers=headers, method="POST" if body is not None else "GET")
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            if response.status != 200:
                raise RuntimeError(f"cBioPortal returned HTTP {response.status}")
            content_type = response.headers.get("Content-Type", "")
            if "json" not in content_type.lower():
                raise RuntimeError(f"cBioPortal returned non-JSON content type: {content_type}")
            return json.load(response)
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
        raise RuntimeError(f"cBioPortal request failed for {urllib.parse.urlsplit(url).path}: {error}") from error


def _read_cache(path: Path) -> list[dict[str, Any]]:
    try:
        with gzip.open(path, "rt", encoding="utf-8") as cached:
            value = json.load(cached)
    except (OSError, json.JSONDecodeError) as error:
        raise RuntimeError(f"Local API cache is invalid: {path.name}") from error
    if not isinstance(value, list) or not all(isinstance(row, dict) for row in value):
        raise RuntimeError(f"Local API cache has an unexpected shape: {path.name}")
    return value


def _write_cache(path: Path, rows: list[dict[str, Any]]) -> None:
    temporary = path.with_name(path.name + ".tmp")
    with gzip.open(temporary, "wt", encoding="utf-8", newline="") as output:
        json.dump(rows, output, separators=(",", ":"), allow_nan=False)
    temporary.replace(path)


def _cached_pages(
    cache_dir: Path,
    name: str,
    page_size: int,
    url_for_page: Callable[[int], str],
    body: dict[str, Any] | None = None,
) -> tuple[list[dict[str, Any]], int]:
    cache_path = cache_dir / f"{name}.json.gz"
    metadata_path = cache_dir / f"{name}.meta.json"
    if cache_path.exists() or metadata_path.exists():
        if not cache_path.is_file() or not metadata_path.is_file():
            raise RuntimeError(f"Incomplete local cache for {name}; use a fresh cache directory")
        metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
        rows = _read_cache(cache_path)
        if metadata.get("rowCount") != len(rows):
            raise RuntimeError(f"Local cache row count does not match metadata for {name}")
        return rows, int(metadata["pages"])

    collected: list[dict[str, Any]] = []
    pages = 0
    while pages < MAX_API_PAGES:
        batch = _api_json(url_for_page(pages), body)
        if not isinstance(batch, list) or not all(isinstance(row, dict) for row in batch):
            raise RuntimeError(f"Unexpected cBioPortal page shape for {name}")
        collected.extend(batch)
        pages += 1
        if len(collected) > MAX_MUTATION_ROWS:
            raise RuntimeError(f"cBioPortal result exceeded the bounded row limit for {name}")
        if len(batch) < page_size:
            break
    else:
        raise RuntimeError(f"cBioPortal pagination exceeded {MAX_API_PAGES} pages for {name}")

    cache_dir.mkdir(parents=True, exist_ok=True)
    _write_cache(cache_path, collected)
    metadata_path.write_text(
        json.dumps(
            {
                "dataset": name,
                "studyId": STUDY_ID,
                "pageSize": page_size,
                "pages": pages,
                "rowCount": len(collected),
                "acquiredAt": datetime.now(timezone.utc).isoformat(),
                "endpoint": urllib.parse.urlsplit(url_for_page(0)).path,
                "filterSha256": _sha256_ids(body.get("sampleIds", body.get("ids", []))) if body else None,
            },
            indent=2,
            allow_nan=False,
        )
        + "\n",
        encoding="utf-8",
    )
    return collected, pages


def _fetch_study_data(
    cache_dir: Path,
    sample_ids: list[str],
    patient_ids: list[str],
) -> tuple[dict[str, list[dict[str, Any]]], dict[str, int]]:
    sample_hash = _sha256_ids(sample_ids)
    cache_dir = cache_dir / f"{STUDY_ID}-{sample_hash[:16]}"
    cache_dir.mkdir(parents=True, exist_ok=True)
    data: dict[str, list[dict[str, Any]]] = {}
    page_counts: dict[str, int] = {}

    data["studySamples"], page_counts["studySamples"] = _cached_pages(
        cache_dir,
        "study-samples",
        GET_PAGE_SIZE,
        lambda page: f"{STUDY_URL}/samples?pageSize={GET_PAGE_SIZE}&pageNumber={page}",
    )
    for kind, attrs, ids in (
        ("sampleClinical", [SAMPLE_ATTRIBUTE], sample_ids),
        ("patientClinical", list(PATIENT_ATTRIBUTES), patient_ids),
    ):
        base_url = (
            f"{STUDY_URL}/clinical-data/fetch?"
            f"clinicalDataType={'SAMPLE' if kind == 'sampleClinical' else 'PATIENT'}"
        )
        body = {"attributeIds": attrs, "ids": ids}
        data[kind], page_counts[kind] = _cached_pages(
            cache_dir,
            kind,
            CLINICAL_PAGE_SIZE,
            lambda page, base=base_url: f"{base}&pageSize={CLINICAL_PAGE_SIZE}&pageNumber={page}",
            body,
        )

    mutation_body = {"sampleIds": sample_ids}
    data["mutations"], page_counts["mutations"] = _cached_pages(
        cache_dir,
        "mutations",
        MUTATION_PAGE_SIZE,
        lambda page: (
            f"{MUTATION_PROFILE_URL}?pageSize={MUTATION_PAGE_SIZE}&pageNumber={page}"
        ),
        mutation_body,
    )
    return data, page_counts


def _single_attribute_values(
    rows: list[dict[str, Any]],
    identity_field: str,
    attribute_id: str,
) -> dict[str, str | None]:
    values: dict[str, set[str]] = defaultdict(set)
    for row in rows:
        if row.get("clinicalAttributeId") == attribute_id:
            identity = row.get(identity_field)
            value = row.get("value")
            if isinstance(identity, str) and isinstance(value, str) and value.strip():
                values[identity].add(value.strip())
    return {
        identity: next(iter(candidates)) if len(candidates) == 1 else None
        for identity, candidates in values.items()
    }


def _detailed_histology(value: str | None) -> str | None:
    normalized = (value or "").upper()
    has_ductal = "DUCTAL" in normalized
    has_lobular = "LOBULAR" in normalized
    if has_ductal and not has_lobular:
        return "ductal"
    if has_lobular and not has_ductal:
        return "lobular"
    return None


def _icdo_histology(value: str | None) -> str | None:
    return {"8500/3": "ductal", "8520/3": "lobular"}.get((value or "").strip())


def _label_samples(
    sample_ids: list[str],
    samples: list[dict[str, Any]],
    sample_clinical: list[dict[str, Any]],
    patient_clinical: list[dict[str, Any]],
) -> tuple[dict[str, str], dict[str, Any]]:
    sample_by_id = {
        row.get("sampleId"): row
        for row in samples
        if isinstance(row.get("sampleId"), str)
    }
    detailed_values = _single_attribute_values(sample_clinical, "sampleId", SAMPLE_ATTRIBUTE)
    histology_values = _single_attribute_values(patient_clinical, "patientId", "ICD_O_3_HISTOLOGY")
    labels: dict[str, str] = {}
    exclusions: Counter[str] = Counter()
    sample_label_counts: Counter[str] = Counter()
    code_label_counts: Counter[str] = Counter()
    patient_ids: set[str] = set()

    for sample_id in sample_ids:
        sample = sample_by_id.get(sample_id)
        patient_id = sample.get("patientId") if sample else None
        if isinstance(patient_id, str):
            patient_ids.add(patient_id)
        detailed = _detailed_histology(detailed_values.get(sample_id))
        code = _icdo_histology(histology_values.get(patient_id) if patient_id else None)
        sample_label_counts[detailed or "other_or_missing"] += 1
        code_label_counts[code or "other_or_missing"] += 1
        if not sample:
            exclusions["sample_not_in_study"] += 1
        elif detailed is None:
            exclusions["non_target_or_missing_sample_histology"] += 1
        elif code is None:
            exclusions["non_target_or_missing_patient_histology"] += 1
        elif detailed != code:
            exclusions["sample_patient_histology_disagreement"] += 1
        else:
            labels[sample_id] = detailed

    return labels, {
        "sampleClinicalLabelCounts": dict(sorted(sample_label_counts.items())),
        "patientHistologyCodeClassCounts": dict(sorted(code_label_counts.items())),
        "concordantBinaryLabelCounts": dict(sorted(Counter(labels.values()).items())),
        "concordantLabelSamples": len(labels),
        "uniquePatientIdsAmongMatrixSamples": len(patient_ids),
        "exclusions": dict(sorted(exclusions.items())),
    }


def _validate_hg19_2bit(
    path: Path,
    mutations: list[dict[str, Any]],
) -> tuple[dict[int, bool | None], dict[str, Any]]:
    try:
        from twobitreader import TwoBitFile
    except ImportError as error:
        raise RuntimeError(
            "A compatible reader is required for --reference-2bit; install eval/requirements.txt"
        ) from error
    if not path.is_file():
        raise FileNotFoundError(f"Local 2bit reference does not exist: {path}")
    reference = TwoBitFile(str(path))
    lengths = {name: len(reference[name]) for name in _EXPECTED_HG19_CHROM_LENGTHS if name in reference}
    if lengths != _EXPECTED_HG19_CHROM_LENGTHS:
        raise ValueError(f"2bit chromosome lengths do not match hg19: {lengths}")
    contigs = set(reference.keys())
    flags: dict[int, bool | None] = {}
    counts: Counter[str] = Counter()
    for mutation in mutations:
        if mutation.get("ncbiBuild") != "GRCh37":
            flags[id(mutation)] = None
            counts["non_grch37"] += 1
            continue
        chrom = str(mutation.get("chr") or "").strip()
        chrom = chrom if chrom.lower().startswith("chr") else f"chr{chrom}"
        ref = str(mutation.get("referenceAllele") or "").upper()
        try:
            start = int(mutation.get("startPosition"))
        except (TypeError, ValueError):
            start = 0
        if chrom not in contigs or start < 1 or not ref or ref == "-" or any(base not in "ACGTN" for base in ref):
            flags[id(mutation)] = None
            counts["not_checkable"] += 1
            continue
        actual = str(reference[chrom][start - 1 : start - 1 + len(ref)]).upper()
        concordant = actual == ref
        flags[id(mutation)] = concordant
        counts["concordant" if concordant else "mismatch"] += 1
    return flags, {
        "status": "validated",
        "assembly": "UCSC hg19 / GRCh37",
        "sourceUrl": "https://hgdownload.soe.ucsc.edu/goldenPath/hg19/bigZips/latest/hg19.2bit",
        "lastModified": "2020-01-16T00:40:03Z",
        "bytes": path.stat().st_size,
        "sha256": _sha256_file(path),
        "canonicalChromosomeLengths": lengths,
        "recordRefChecks": dict(sorted(counts.items())),
    }


def _load_gene_symbol_map(data_dir: Path) -> dict[str, str]:
    path = data_dir / GENE_INFO_FILENAME
    if not path.is_file():
        raise FileNotFoundError(f"Local NCBI human gene mapping is missing: {path.name}")
    with path.open("r", encoding="utf-8-sig", newline="") as mapping_file:
        rows = csv.reader(mapping_file, delimiter="\t")
        header = next(rows, None)
        if header is None or not {"#tax_id", "GeneID", "Symbol"}.issubset(header):
            raise ValueError(f"NCBI gene mapping header is malformed: {path.name}")
        tax_index = header.index("#tax_id")
        gene_index = header.index("GeneID")
        symbol_index = header.index("Symbol")
        symbols: dict[str, str] = {}
        for line_number, row in enumerate(rows, start=2):
            if len(row) != len(header):
                raise ValueError(f"NCBI gene mapping row {line_number} has the wrong number of columns")
            gene_id = row[gene_index]
            symbol = row[symbol_index].strip()
            if row[tax_index] == "9606" and gene_id.isdigit() and symbol and symbol != "-":
                symbols[gene_id] = symbol.upper()
    if not symbols:
        raise ValueError("NCBI gene mapping contains no human gene symbols")
    return symbols


def _mutation_gene_symbol(mutation: dict[str, Any], symbols: dict[str, str]) -> str | None:
    gene_id = mutation.get("entrezGeneId")
    if isinstance(gene_id, bool):
        return None
    if isinstance(gene_id, int):
        gene_id = str(gene_id)
    if not isinstance(gene_id, str) or not gene_id.strip().isdigit():
        return None
    return symbols.get(gene_id.strip())


def _reference_check_passes(
    mutation: dict[str, Any],
    ref_flags: dict[int, bool | None],
    reference_provided: bool,
) -> bool:
    return not reference_provided or ref_flags.get(id(mutation)) is True


def _sigmoid_auc(labels: np.ndarray, scores: np.ndarray) -> float:
    if len(labels) != len(scores) or set(np.unique(labels)) != {0, 1}:
        raise ValueError("AUROC requires aligned scores and both binary classes")
    ranks = rankdata(scores, method="average")
    positives = int(np.sum(labels == 1))
    negatives = len(labels) - positives
    return float((ranks[labels == 1].sum() - positives * (positives + 1) / 2) / (positives * negatives))


def _standardize_fit(train: np.ndarray, other: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    means = train.mean(axis=0)
    scales = train.std(axis=0)
    scales[scales < 1e-12] = 1.0
    return (train - means) / scales, (other - means) / scales, np.stack((means, scales))


def _fit_logistic(x: np.ndarray, y: np.ndarray, c_value: float) -> tuple[np.ndarray, float]:
    if x.ndim != 2 or len(x) != len(y) or len(set(y.tolist())) != 2:
        raise ValueError("Training data must contain two classes and aligned feature rows")
    width = x.shape[1]

    def objective(parameters: np.ndarray) -> tuple[float, np.ndarray]:
        weights = parameters[:width]
        intercept = parameters[width]
        scores = x @ weights + intercept
        loss = np.logaddexp(0.0, scores).sum() - np.dot(y, scores)
        loss = loss / len(y) + np.dot(weights, weights) / (2.0 * c_value)
        residual = expit(scores) - y
        gradient = np.concatenate(
            ((x.T @ residual) / len(y) + weights / c_value, [residual.mean()])
        )
        return float(loss), gradient

    result = minimize(
        objective,
        np.zeros(width + 1, dtype=float),
        method="L-BFGS-B",
        jac=True,
        options={"maxiter": 1000, "ftol": 1e-11},
    )
    if not result.success or not np.isfinite(result.fun):
        raise RuntimeError(f"L2 logistic regression failed to converge: {result.message}")
    return result.x[:width], float(result.x[width])


def _predict(x: np.ndarray, weights: np.ndarray, intercept: float) -> np.ndarray:
    return expit(x @ weights + intercept)


def _stratified_group_split(
    sample_ids: list[str],
    patient_ids: dict[str, str],
    labels: dict[str, str],
    seed: int,
) -> dict[str, list[str]]:
    if len({patient_ids[sample_id] for sample_id in sample_ids}) != len(sample_ids):
        raise ValueError("Multiple samples from a patient require grouped split handling")
    rng = np.random.default_rng(seed)
    splits = {"train": [], "development": [], "heldout": []}
    for label in sorted({labels[sample_id] for sample_id in sample_ids}):
        group = np.asarray(sorted(sample_id for sample_id in sample_ids if labels[sample_id] == label), dtype=object)
        rng.shuffle(group)
        n_train = int(math.floor(len(group) * SPLIT_PROPORTIONS[0] + 0.5))
        n_development = int(math.floor(len(group) * SPLIT_PROPORTIONS[1] + 0.5))
        if n_train < 1 or n_development < 1 or len(group) - n_train - n_development < 1:
            raise ValueError(f"Class {label} is too small for the predeclared train/dev/heldout split")
        splits["train"].extend(group[:n_train].tolist())
        splits["development"].extend(group[n_train : n_train + n_development].tolist())
        splits["heldout"].extend(group[n_train + n_development :].tolist())
    return {name: sorted(values) for name, values in splits.items()}


def _class_counts(sample_ids: list[str], labels: dict[str, str]) -> dict[str, int]:
    return dict(sorted(Counter(labels[sample_id] for sample_id in sample_ids).items()))


def _select_pathways(
    train_ids: list[str],
    pathway_scores: dict[str, dict[str, float]],
    limit: int = 20,
) -> list[str]:
    totals: Counter[str] = Counter()
    for sample_id in train_ids:
        totals.update(pathway_scores[sample_id])
    return [
        pathway_id
        for pathway_id, _ in sorted(totals.items(), key=lambda item: (-item[1], item[0]))[:limit]
    ]


def _fit_ablation(
    features: np.ndarray,
    labels: np.ndarray,
    split_indices: dict[str, np.ndarray],
) -> dict[str, Any]:
    train = split_indices["train"]
    development = split_indices["development"]
    heldout = split_indices["heldout"]
    train_scaled, development_scaled, _ = _standardize_fit(features[train], features[development])
    y_train = labels[train]
    y_development = labels[development]
    development_aucs: dict[str, float] = {}
    selected_c: float | None = None
    selected_auc = -1.0
    for candidate in C_GRID:
        weights, intercept = _fit_logistic(train_scaled, y_train, candidate)
        auc = _sigmoid_auc(y_development, _predict(development_scaled, weights, intercept))
        development_aucs[str(candidate)] = auc
        if auc > selected_auc + 1e-12:
            selected_auc = auc
            selected_c = candidate
    assert selected_c is not None

    train_development = np.concatenate((train, development))
    train_dev_scaled, heldout_scaled, _ = _standardize_fit(
        features[train_development], features[heldout]
    )
    weights, intercept = _fit_logistic(train_dev_scaled, labels[train_development], selected_c)
    heldout_auc = _sigmoid_auc(
        labels[heldout], _predict(heldout_scaled, weights, intercept)
    )
    return {
        "featureCount": int(features.shape[1]),
        "selectedC": selected_c,
        "developmentAUROCByC": development_aucs,
        "selectedDevelopmentAUROC": selected_auc,
        "heldoutAUROC": heldout_auc,
    }


def run_evaluation(
    data_dir: Path,
    cache_dir: Path,
    matrix_path: Path,
    reference_2bit: Path | None,
    seed: int = SPLIT_SEED,
) -> dict[str, Any]:
    data_dir = data_dir.expanduser().resolve()
    cache_dir = cache_dir.expanduser().resolve()
    matrix_path = matrix_path.expanduser().resolve()
    if _within_repository(cache_dir):
        raise ValueError("Raw cohort API caches must be outside the repository")
    sample_ids, matrix_channels, matrix = _load_matrix(matrix_path)
    expected_channels, signature_names, _ = _load_reference(data_dir)
    if set(matrix_channels) != set(expected_channels):
        raise ValueError("Stored SBS96 channels do not match the pinned COSMIC reference labels")
    channel_positions = {channel: index for index, channel in enumerate(matrix_channels)}
    aligned_matrix = matrix[[channel_positions[channel] for channel in expected_channels], :]
    matrix_by_sample = {
        sample_id: aligned_matrix[:, index]
        for index, sample_id in enumerate(sample_ids)
    }
    patient_ids = {sample_id: "-".join(sample_id.split("-")[:3]) for sample_id in sample_ids}
    patient_ids_unique = len(set(patient_ids.values())) == len(patient_ids)
    if not patient_ids_unique:
        raise ValueError("Stored matrix contains multiple samples from a patient; a patient-grouped split is required")

    matrix_sha = _sha256_file(matrix_path)
    sample_hash = _sha256_ids(sample_ids)
    data, api_pages = _fetch_study_data(
        cache_dir,
        sample_ids,
        sorted(set(patient_ids.values())),
    )
    all_samples = data["studySamples"]
    study_sample_ids = {
        row["sampleId"]
        for row in all_samples
        if isinstance(row.get("sampleId"), str) and row.get("studyId") == STUDY_ID
    }
    exact_sample_ids = set(sample_ids).intersection(study_sample_ids)
    if exact_sample_ids != set(sample_ids):
        raise ValueError(
            f"Only {len(exact_sample_ids)} of {len(sample_ids)} matrix sample IDs match the public study"
        )
    labels, label_summary = _label_samples(
        sample_ids,
        all_samples,
        data["sampleClinical"],
        data["patientClinical"],
    )
    if not labels or len(set(labels.values())) != 2:
        raise ValueError("Matched study records do not supply both predeclared binary histology classes")

    mutation_rows = data["mutations"]
    if any(
        row.get("studyId") != STUDY_ID or row.get("molecularProfileId") != MUTATION_PROFILE_ID
        for row in mutation_rows
    ):
        raise ValueError("cBioPortal returned mutation records from an unexpected study or molecular profile")
    if any(row.get("sampleId") not in set(sample_ids) for row in mutation_rows):
        raise ValueError("cBioPortal returned mutation records outside the exact matrix sample set")

    api_snp_counts: Counter[str] = Counter()
    build_counts: Counter[str] = Counter()
    variant_type_counts: Counter[str] = Counter()
    for row in mutation_rows:
        build = str(row.get("ncbiBuild") or "MISSING")
        build_counts[build] += 1
        variant_type_counts[str(row.get("variantType") or "MISSING")] += 1
        if build == "GRCh37" and row.get("variantType") == "SNP":
            api_snp_counts[row["sampleId"]] += 1
    matrix_totals = {sample_id: float(values.sum()) for sample_id, values in matrix_by_sample.items()}
    deltas = [matrix_totals[sample_id] - api_snp_counts[sample_id] for sample_id in sample_ids]
    exact_matrix_snp_totals = sum(delta == 0 for delta in deltas)

    reference_summary: dict[str, Any]
    ref_flags: dict[int, bool | None]
    if reference_2bit is not None:
        ref_flags, reference_summary = _validate_hg19_2bit(reference_2bit.expanduser().resolve(), mutation_rows)
        if reference_summary["recordRefChecks"].get("mismatch", 0):
            reference_summary["limitations"] = [
                "Rows with REF mismatches are excluded from mutation-derived features."
            ]
    else:
        ref_flags = {}
        reference_summary = {
            "status": "not_provided",
            "limitations": ["No local 2bit reference was provided; mutation REF concordance was not checked."],
        }

    gene_symbols = _load_gene_symbol_map(data_dir)
    genes_by_sample: dict[str, list[str]] = {sample_id: [] for sample_id in sample_ids}
    retained_mutations_by_sample: Counter[str] = Counter()
    skipped_build = 0
    skipped_ref_mismatch = 0
    skipped_ref_not_checkable = 0
    unmapped_gene_rows = 0
    for row in mutation_rows:
        if row.get("ncbiBuild") != "GRCh37":
            skipped_build += 1
            continue
        if not _reference_check_passes(row, ref_flags, reference_2bit is not None):
            if ref_flags.get(id(row)) is False:
                skipped_ref_mismatch += 1
            else:
                skipped_ref_not_checkable += 1
            continue
        symbol = _mutation_gene_symbol(row, gene_symbols)
        if symbol is None:
            unmapped_gene_rows += 1
            continue
        sample_id = row["sampleId"]
        genes_by_sample[sample_id].append(symbol)
        retained_mutations_by_sample[sample_id] += 1
    if not any(genes_by_sample.values()):
        raise ValueError("No matching GRCh37 gene-level mutation records remain after validation")

    signature_vectors: dict[str, np.ndarray] = {}
    signature_fit_status: Counter[str] = Counter()
    signature_failures = 0
    for sample_id in labels:
        counts = {
            channel: float(matrix_by_sample[sample_id][index])
            for index, channel in enumerate(expected_channels)
        }
        fit = fit_counts(
            counts,
            {
                "genomeBuild": "GRCh37",
                "territory": "exome",
                "dataDir": str(data_dir),
                "modelSelectionPenalty": SIGNATURE_PENALTY,
                "maxSignatures": MAX_SIGNATURES,
            },
        )
        signature_fit_status[fit["status"]] += 1
        if fit["status"] == "unavailable":
            signature_failures += 1
            continue
        vector = np.zeros(len(signature_names), dtype=float)
        signature_index = {name: index for index, name in enumerate(signature_names)}
        for weight in fit["weights"]:
            vector[signature_index[weight["signature"]]] = weight["fraction"]
        signature_vectors[sample_id] = vector

    pathway_scores: dict[str, dict[str, float]] = {}
    pathway_status: Counter[str] = Counter()
    for sample_id in labels:
        variants = [{"gene": symbol} for symbol in genes_by_sample[sample_id]]
        result = analyze_pathways(variants, {"dataDir": str(data_dir)})
        pathway_status[result["status"]] += 1
        if result["status"] in {"computed", "partial"} and result["items"]:
            pathway_scores[sample_id] = {
                str(item["id"]): float(item["score"])
                for item in result["items"]
                if isinstance(item.get("score"), (int, float)) and math.isfinite(float(item["score"]))
            }

    eligible = sorted(set(labels) & set(signature_vectors) & set(pathway_scores))
    if not eligible:
        raise ValueError("No samples have matching labels plus computed signature and Reactome features")
    eligible_labels = {sample_id: labels[sample_id] for sample_id in eligible}
    eligible_patients = {sample_id: patient_ids[sample_id] for sample_id in eligible}
    split = _stratified_group_split(eligible, eligible_patients, eligible_labels, seed)
    selected_pathways = _select_pathways(split["train"], pathway_scores, limit=20)
    if not selected_pathways:
        raise ValueError("No training-set Reactome pathways were available for the predeclared feature selection")
    split_indices = {
        split_name: np.asarray(
            [eligible.index(sample_id) for sample_id in split[sample_name]],
            dtype=int,
        )
        for split_name, sample_name in (
            ("train", "train"),
            ("development", "development"),
            ("heldout", "heldout"),
        )
    }
    y = np.asarray([1 if eligible_labels[sample_id] == "lobular" else 0 for sample_id in eligible], dtype=int)
    baseline = np.asarray(
        [
            [1.0 if gene in set(genes_by_sample[sample_id]) else 0.0 for gene in CANONICAL_GENES]
            for sample_id in eligible
        ],
        dtype=float,
    )
    signature_features = np.asarray([signature_vectors[sample_id] for sample_id in eligible], dtype=float)
    pathway_features = np.asarray(
        [
            [pathway_scores[sample_id].get(pathway_id, 0.0) for pathway_id in selected_pathways]
            for sample_id in eligible
        ],
        dtype=float,
    )

    results = {
        "baselineOnly": _fit_ablation(baseline, y, split_indices),
        "signatureOnly": _fit_ablation(signature_features, y, split_indices),
        "pathwayOnly": _fit_ablation(pathway_features, y, split_indices),
        "combined": _fit_ablation(
            np.concatenate((signature_features, pathway_features), axis=1),
            y,
            split_indices,
        ),
    }
    baseline_auc = results["baselineOnly"]["heldoutAUROC"]
    for result in results.values():
        result["deltaFromBaselineAUROC"] = result["heldoutAUROC"] - baseline_auc

    split_proof = {
        name: {
            "n": len(ids),
            "classCounts": _class_counts(ids, eligible_labels),
            "patientIdSetSha256": _sha256_ids({eligible_patients[sample_id] for sample_id in ids}),
        }
        for name, ids in split.items()
    }
    cache_dir = cache_dir / f"{STUDY_ID}-{sample_hash[:16]}"
    cache_artifacts = []
    for name in ("study-samples", "sampleClinical", "patientClinical", "mutations"):
        cache_path = cache_dir / f"{name}.json.gz"
        cache_artifacts.append(
            {
                "name": name,
                "bytes": cache_path.stat().st_size,
                "sha256": _sha256_file(cache_path),
            }
        )

    return {
        "schemaVersion": "1.0",
        "evaluationKind": "exploratory_feature_table",
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "cohort": {
            "studyId": STUDY_ID,
            "studyName": "Breast Invasive Carcinoma (TCGA, PanCancer Atlas)",
            "molecularProfileId": MUTATION_PROFILE_ID,
            "studyUrl": STUDY_URL,
            "mutationEndpoint": MUTATION_PROFILE_URL,
            "studySampleCount": len(study_sample_ids),
            "matrixSampleCount": len(sample_ids),
            "exactMatrixStudySampleIntersection": len(exact_sample_ids),
            "uniquePatientCount": len(set(patient_ids.values())),
            "mutationRecordCount": len(mutation_rows),
            "mutationBuildCounts": dict(sorted(build_counts.items())),
            "mutationVariantTypeCounts": dict(sorted(variant_type_counts.items())),
            "matrixColumnTotalVsGrch37SnpRows": {
                "exactPerSampleMatches": exact_matrix_snp_totals,
                "samplesCompared": len(sample_ids),
                "medianMatrixMinusSnpCount": float(np.median(deltas)),
                "maximumAbsoluteDifference": float(max(abs(value) for value in deltas)),
                "matrixCellsIntegerPercent": 100.0,
            },
            "matrixProvenance": {
                "status": "unverified",
                "matrixFile": matrix_path.name,
                "matrixBytes": matrix_path.stat().st_size,
                "matrixSha256": matrix_sha,
                "channels": 96,
                "sampleColumns": len(sample_ids),
                "buildAndTerritoryProvenance": None,
                "note": (
                    "All sample IDs match this public study, but source generation/build/territory are undocumented "
                    "and matrix totals do not reproduce the public GRCh37 SNP row counts. Use only as exploratory "
                    "features; do not claim a fresh end-to-end patient signature benchmark."
                ),
            },
            "clinicalLabels": {
                "sampleAttribute": SAMPLE_ATTRIBUTE,
                "patientCrossCheckAttribute": "ICD_O_3_HISTOLOGY",
                "labelDefinition": {
                    "ductal": "sample label contains DUCTAL only and patient ICD-O-3 code is 8500/3",
                    "lobular": "sample label contains LOBULAR only and patient ICD-O-3 code is 8520/3",
                },
                **label_summary,
            },
            "eligibleIntersection": {
                "labeledSamples": len(labels),
                "withSignatureFit": len(signature_vectors),
                "withReactomeFeatures": len(pathway_scores),
                "finalCommonPatients": len(eligible),
                "finalClassCounts": _class_counts(eligible, eligible_labels),
            },
        },
        "featureSpecification": {
            "canonicalGeneBaseline": list(CANONICAL_GENES),
            "baselineEncoding": "binary presence in matching GRCh37 cBioPortal mutation records",
            "geneSymbolMapping": {
                "file": GENE_INFO_FILENAME,
                "bytes": (data_dir / GENE_INFO_FILENAME).stat().st_size,
                "sha256": _sha256_file(data_dir / GENE_INFO_FILENAME),
                "identifier": "cBioPortal Entrez Gene ID mapped to NCBI Gene_info Symbol",
            },
            "signatureFeatures": "fresh non-negative fits of raw 96-channel matrix counts against aligned COSMIC v3.4",
            "signatureSolver": "existing engine.signatures.fit_counts; forward NNLS/BIC penalty 4.0, cap 10 (preselected on synthetic development data)",
            "pathwayFeatures": "existing degree-normalized Reactome gene-pathway propagation; top 20 selected by mean score on training patients only",
            "pathwayFeatureIds": selected_pathways,
            "mutationRowsExcluded": {
                "nonGrch37Build": skipped_build,
                "referenceMismatches": skipped_ref_mismatch,
                "referenceNotCheckable": skipped_ref_not_checkable,
                "unmappedGeneRows": unmapped_gene_rows,
            },
        },
        "split": {
            "seed": seed,
            "method": "patient-level stratified 60/20/20 train/development/heldout; one sample per patient in eligible set",
            "patientOverlap": False,
            "sets": split_proof,
        },
        "modelSelection": {
            "model": "binary L2 logistic regression",
            "preprocessing": "feature means/scales fit on training for C selection, then refit on train+development only",
            "candidates": list(C_GRID),
            "selectionMetric": "development AUROC; ties prefer smaller C",
        },
        "heldoutMetrics": results,
        "signatures": {
            "sourceVersion": SIGNATURE_SOURCE_VERSION,
            "referenceFile": REFERENCE_FILENAME,
            "referenceSha256": _sha256_file(data_dir / REFERENCE_FILENAME),
            "fitPenalty": SIGNATURE_PENALTY,
            "maxSignatures": MAX_SIGNATURES,
            "fitStatusCounts": dict(sorted(signature_fit_status.items())),
            "unavailableFits": signature_failures,
        },
        "reactome": {
            "sourceVersion": "Reactome current; NCBI2Reactome server Last-Modified 2026-12-15",
            "pathwayStatusCounts": dict(sorted(pathway_status.items())),
            "proteinInteractionNetworkUsed": False,
        },
        "referenceValidation": reference_summary,
        "apiPagination": {
            "pageCounts": api_pages,
            "pageSizes": {
                "studySamples": GET_PAGE_SIZE,
                "clinicalData": CLINICAL_PAGE_SIZE,
                "mutations": MUTATION_PAGE_SIZE,
            },
            "cacheArtifacts": cache_artifacts,
        },
        "limitations": [
            "Exploratory feature-table result only: the stored signature matrix has matching cohort sample IDs but unverified generation/build/territory provenance and does not reproduce public mutation-profile SNP totals.",
            "The ductal-versus-lobular endpoint is not confirmed as organizer-approved.",
            "Public cBioPortal mutations represent the study's mutation profile, not a verified reconstruction of the stored SBS96 matrix.",
            "The fixed canonical 10-gene list is the documented team proxy, not an organizer-supplied list.",
            "No clinical prediction, treatment recommendation, or generalizable performance claim is made.",
        ],
    }


def main() -> None:
    repository = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=Path(os.environ.get("MED03_DATA_DIR", ".")))
    parser.add_argument(
        "--matrix",
        type=Path,
        default=repository / "python-service_backend" / "models" / "model1_sbs96_matrix.csv",
    )
    parser.add_argument("--cache-dir", type=Path, required=True, help="Local-only API cache directory outside Git")
    parser.add_argument("--reference-2bit", type=Path, help="Optional verified local UCSC hg19 2bit reference")
    parser.add_argument("--out", type=Path, required=True, help="Sanitized aggregate JSON output outside Git")
    parser.add_argument("--seed", type=int, default=SPLIT_SEED)
    args = parser.parse_args()
    if _within_repository(args.out):
        parser.error("--out must be outside the repository")
    result = run_evaluation(args.data_dir, args.cache_dir, args.matrix, args.reference_2bit, args.seed)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    temporary = args.out.with_name(args.out.name + ".tmp")
    temporary.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    temporary.replace(args.out)
    summary = {
        "out": str(args.out),
        "evaluationKind": result["evaluationKind"],
        "sampleIntersection": result["cohort"]["eligibleIntersection"],
        "heldoutMetrics": {
            name: values["heldoutAUROC"]
            for name, values in result["heldoutMetrics"].items()
        },
        "limitations": result["limitations"],
    }
    print(json.dumps(summary, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
