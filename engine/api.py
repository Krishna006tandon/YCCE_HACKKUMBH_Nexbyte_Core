"""Loopback-only FastAPI interface for local research analysis."""

from __future__ import annotations

import hashlib
import importlib
import json
import math
import os
import time
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from engine.indels import is_candidate
from engine.ingest import MAX_INPUT_BYTES, InputValidationError, parse_input
from engine.pathways import GENE_INFO_FILENAME, REACTOME_FILENAME, analyze as analyze_pathways
from engine.signatures import REFERENCE_FILENAME, analyze as analyze_signatures


_DATA_DIR = Path(os.environ.get("MED03_DATA_DIR", ".")).expanduser()

app = FastAPI(title="ClonalForecaster MED-03 Research API", docs_url=None, redoc_url=None)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


@app.middleware("http")
async def no_store_responses(request: Request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["Pragma"] = "no-cache"
    return response


def _unavailable_module(name: str, limitation: str) -> dict[str, Any]:
    if name == "clones":
        return {
            "status": "unavailable",
            "method": None,
            "limitations": [limitation],
            "nodes": [],
            "variantAssignments": [],
        }
    if name == "forecast":
        return {
            "status": "unavailable",
            "method": None,
            "limitations": [limitation],
            "assumptions": [],
            "scenarios": [],
        }
    return {
        "status": "unavailable",
        "sourceVersion": None,
        "limitations": [limitation],
        "items": [],
    }


def _optional_module(name: str):
    module_name = f"engine.{name}"
    try:
        return importlib.import_module(module_name)
    except ModuleNotFoundError as error:
        if error.name == module_name:
            return None
        raise


def analyze_bytes(
    raw_bytes: bytes,
    filename: str,
    sample_id: str,
    genome_build: str | None = None,
    purity: float | None = None,
    territory: str | None = None,
    data_dir: Path | None = None,
    run_id: str = "local-analysis",
    copy_number_bytes: bytes | None = None,
    copy_number_filename: str | None = None,
    disease_context: str | None = None,
    selection_factors: dict[str, float] | None = None,
) -> dict[str, Any]:
    """Run each available local analysis module independently on original bytes."""
    if not sample_id.strip():
        raise InputValidationError("sampleId must be non-empty")
    if purity is not None and (not math.isfinite(purity) or not 0 < purity <= 1):
        raise InputValidationError("purity must be in (0, 1]")
    if territory not in {None, "exome", "genome"}:
        raise InputValidationError("territory must be exome or genome")
    started = time.perf_counter()
    resolved_data_dir = data_dir or _DATA_DIR
    parsed = parse_input(raw_bytes, filename, sample_id, genome_build, data_dir=resolved_data_dir)
    input_hash = hashlib.sha256(raw_bytes).hexdigest()
    config = {
        "genomeBuild": parsed["genomeBuild"],
        "territory": territory,
        "dataDir": str(resolved_data_dir.resolve()),
        "purity": purity,
        "diseaseContext": disease_context,
        "selectionFactors": selection_factors or {},
    }
    variants = parsed["variants"]
    clones_module = _optional_module("clones")
    if copy_number_bytes is not None:
        if clones_module is None:
            raise InputValidationError("Copy-number annotation is unavailable without the clone module")
        if not copy_number_filename:
            raise InputValidationError("Copy-number sidecar filename is required")
        config["copyNumberByVariant"] = clones_module.parse_copy_number_file(
            copy_number_bytes, copy_number_filename, parsed["sampleId"]
        )
    signatures = analyze_signatures(variants, config)
    if parsed["qc"]["annotationOnly"] and signatures["status"] != "unavailable":
        signatures["status"] = "partial"
        signatures["limitations"].append(
            f'{parsed["qc"]["annotationOnly"]} annotated contexts lack local reference verification'
        )
    pathways = analyze_pathways(variants, config)

    if clones_module is None:
        clones = _unavailable_module("clones", "Clone analysis module is not installed")
    else:
        clones = clones_module.analyze(variants, config)

    evidence_module = _optional_module("evidence")
    if evidence_module is None:
        evidence = _unavailable_module("evidence", "CIViC evidence module is not installed")
    else:
        evidence = evidence_module.analyze(variants, clones, config)

    forecast_module = _optional_module("forecast")
    if forecast_module is None:
        forecast = _unavailable_module("forecast", "Scenario module is not installed")
    else:
        forecast = forecast_module.analyze(clones, evidence, config)

    modules = {
        "signatures": signatures,
        "pathways": pathways,
        "clones": clones,
        "evidence": evidence,
        "forecast": forecast,
    }
    statuses = tuple(module["status"] for module in modules.values())
    status = "success" if all(module_status == "computed" for module_status in statuses) else "partial"
    limitations = [
        f"{module_name}: {limitation}"
        for module_name, module in modules.items()
        for limitation in module.get("limitations", [])
    ]
    snv_count = sum(
        isinstance(variant.get("ref"), str)
        and isinstance(variant.get("alt"), str)
        and variant["ref"] in {"A", "C", "G", "T"} and variant["alt"] in {"A", "C", "G", "T"}
        for variant in variants
    )
    indel_count = sum(is_candidate(v) for v in variants)
    return {
        "schemaVersion": "1.0",
        "runId": run_id,
        "sampleId": parsed["sampleId"],
        "inputSha256": input_hash,
        "status": status,
        "elapsedMs": int((time.perf_counter() - started) * 1000),
        "limitations": limitations,
        "result": {
            "inspection": {
                "format": parsed["qc"]["format"],
                "variantCount": len(variants),
                "sbsCount": snv_count,
                "indelCount": indel_count,
                "warnings": parsed["qc"]["warnings"],
            },
            "signatures": signatures,
            "pathways": pathways,
            "clones": clones,
            "forecast": forecast,
            "evidence": evidence,
        },
    }


def _error_response(status_code: int, message: str, run_id: str | None = None) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={
            "schemaVersion": "1.0",
            "runId": run_id,
            "status": "error",
            "error": message,
            "result": None,
        },
        headers={"Cache-Control": "no-store", "Pragma": "no-cache"},
    )


@app.exception_handler(RequestValidationError)
async def request_validation_error_handler(request: Request, error: RequestValidationError):
    del request
    return _error_response(400, "Invalid or missing request fields")


@app.post("/api/analyze")
async def analyze_endpoint(
    file: UploadFile = File(...),
    run_id: str = Form(..., alias="runId"),
    sample_id: str = Form(..., alias="sampleId"),
    genome_build: str | None = Form(None, alias="genomeBuild"),
    purity: float | None = Form(None, gt=0.0, le=1.0),
    territory: str | None = Form(None),
    copy_number_file: UploadFile | None = File(None, alias="copyNumberFile"),
    disease_context: str | None = Form(None, alias="diseaseContext"),
    selection_factors: str = Form("{}", alias="selectionFactors"),
):
    if not run_id.strip() or not sample_id.strip():
        return _error_response(400, "runId and sampleId must be non-empty", run_id or None)
    filename = file.filename or ""
    if Path(filename).suffix.lower() not in {".maf", ".vcf"}:
        return _error_response(415, "Only .maf and .vcf files are supported", run_id)
    raw_bytes = await file.read(MAX_INPUT_BYTES + 1)
    if len(raw_bytes) > MAX_INPUT_BYTES:
        return _error_response(413, "Input exceeds the 25 MiB limit", run_id)
    copy_number_bytes = None
    copy_number_filename = None
    if copy_number_file is not None:
        copy_number_filename = copy_number_file.filename or ""
        copy_number_bytes = await copy_number_file.read(MAX_INPUT_BYTES + 1)
        if len(copy_number_bytes) > MAX_INPUT_BYTES:
            return _error_response(413, "Copy-number sidecar exceeds the 25 MiB limit", run_id)
    try:
        decoded_factors = json.loads(selection_factors)
    except json.JSONDecodeError:
        return _error_response(400, "selectionFactors must be a JSON object", run_id)
    if not isinstance(decoded_factors, dict) or any(
        not isinstance(key, str)
        or not isinstance(value, (int, float))
        or isinstance(value, bool)
        or not math.isfinite(value)
        for key, value in decoded_factors.items()
    ):
        return _error_response(400, "selectionFactors must map clone IDs to finite numbers", run_id)
    if disease_context is not None and len(disease_context) > 200:
        return _error_response(400, "diseaseContext must be at most 200 characters", run_id)
    try:
        response = analyze_bytes(
            raw_bytes,
            filename,
            sample_id.strip(),
            genome_build,
            purity,
            territory,
            copy_number_bytes=copy_number_bytes,
            copy_number_filename=copy_number_filename,
            disease_context=disease_context.strip() if disease_context else None,
            selection_factors=decoded_factors,
        )
    except InputValidationError as error:
        return _error_response(400, str(error), run_id)
    response["runId"] = run_id
    return response


_AGGREGATES = Path(__file__).resolve().parents[1] / "eval" / "aggregates"
# Only the reviewed M07 files may be served. Windows checkouts can use CRLF.
_AGGREGATE_SHA = {
    "lift": "7ef7a7c78f72131db7f2acee08988cff846dfcbef2218217b174940bcd3e6c4a",
    "stress": "8f7168c2e873bec199c3c10228c5d0fea080295549a8909a3ab1c1610aa72de7",
    "unseen": "ab3c8436d57e026f7b3f70746298c71d544d2bf6170ec688ab70ec8263a82be0",
}


@app.get("/api/evaluation")
def evaluation():
    """Read-only aggregate research benchmarks, independent of uploads and private data."""
    artifacts = {}
    try:
        for name, expected in _AGGREGATE_SHA.items():
            raw = (_AGGREGATES / (name + ".json")).read_bytes().replace(b"\r\n", b"\n")
            if hashlib.sha256(raw).hexdigest() != expected:
                raise ValueError("Unreviewed aggregate")
            artifacts[name] = json.loads(raw)
    except (OSError, ValueError):
        return JSONResponse(status_code=503, content={
            "status": "unavailable",
            "limitations": ["Restore the three reviewed M07 files under eval/aggregates."],
        })
    return {
        "status": "computed",
        "sourceCommit": "35f695ff3f87341d559ce6eafca5a2de03ed15e3",
        "limitations": [
            "Research only. Additional patients are from the same TCGA BRCA study.",
            "The original holdout is exploratory. Endpoint and comparator approval remain unconfirmed.",
            "Stress and unseen results measure synthetic mixtures only.",
        ],
        **artifacts,
    }


@app.get("/health")
async def health():
    data_dir = Path(os.environ.get("MED03_DATA_DIR", ".")).expanduser()
    readiness = {
        "signatureReference": (data_dir / REFERENCE_FILENAME).is_file(),
        "reactomeMapping": (data_dir / REACTOME_FILENAME).is_file(),
        "humanGeneMapping": (data_dir / GENE_INFO_FILENAME).is_file(),
    }
    evidence_module = _optional_module("evidence")
    if evidence_module is not None:
        readiness.update(
            {
                "civicEvidence": (data_dir / evidence_module.EVIDENCE_FILENAME).is_file(),
                "civicVariants": (data_dir / evidence_module.VARIANT_FILENAME).is_file(),
                "civicMolecularProfiles": (data_dir / evidence_module.PROFILE_FILENAME).is_file(),
            }
        )
    return {
        "status": "ready" if all(readiness.values()) else "partial",
        "readiness": readiness,
        "limitations": ["Readiness reports local research references only; it is not clinical success."],
    }


def main() -> None:
    import uvicorn

    uvicorn.run("engine.api:app", host="127.0.0.1", port=8000, reload=False)


if __name__ == "__main__":
    main()
