# ClonalForecaster MED-03

An offline-capable **research** application for inspecting somatic MAF/VCF files and running locally available signature, pathway, clone, scenario, and evidence modules. This is not a diagnostic tool or treatment recommender.

## What works

- Browser-local file inspection, explicit MAF/VCF sample selection, record preview, and original-file SHA-256 verification.
- Loopback-only FastAPI analysis using the exact uploaded bytes. The browser checks that the response run ID, selected sample, and file fingerprint match before rendering.
- COSMIC v3.4 GRCh37 exome SBS96 non-negative refitting and Reactome gene-pathway membership propagation when compatible local references are installed.
- Deterministic VAF-proxy clone clustering with Wilson read-count intervals. CCF is calculated only when tumor purity and an exact variant-level total-copy-number/multiplicity sidecar are supplied.
- A candidate tree hypothesis and normalized scenario only after the user enters clone-specific relative-selection factors.
- Exact CIViC evidence records only for accepted, unflagged, single-variant profiles with an exact gene/protein-change and disease-label match. Missing or unmatched context remains unknown.
- CLI and API return module-level `computed`, `partial`, or `unavailable` statuses with provenance and limitations.

No PDF analysis, remote service, database, network call during analysis, static patient result, or unverified drug ranking is used. A single bulk sample cannot establish clone ancestry or resistance.

## M09 production startup on Windows

Use a clean checkout of `recovery/submission` with Python 3.11 and Node.js (tested with 24.11.0). Prepare dependencies and the dashboard once from the repository root. Installation can require internet access. Keep all reference assets outside Git and check [the manifest](DATA_MANIFEST.json) and [M08 instructions](eval/M08.md) before use.

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r engine\requirements.txt -r eval\requirements.txt pytest
npm.cmd --prefix frontend ci --no-audit --no-fund
$env:GENERATE_SOURCEMAP='false'
npm.cmd --prefix frontend run build
```

Start the offline application with the following stage paths, adjusting them on other machines. The launcher serves the production frontend and API together at [127.0.0.1:8002](http://127.0.0.1:8002/). It uses `frontend/build` unless `MED03_BUILD_DIR` points to a separate production build.

```powershell
$env:MED03_DATA_DIR="$HOME\Desktop\med03-data"
$env:MED03_HG19_2BIT='D:\med03-data\reference\hg19.2bit'
$env:MED03_ID83_FILE='D:\med03-data\M08_ID83_audit\COSMIC_v3.4_ID_GRCh37.txt'
.\.venv\Scripts\python.exe -m engine.release
```

Follow [the submission walkthrough](SUBMISSION.md) for the M08 exome demo and regression commands. The dashboard reads pinned aggregates from `GET /api/evaluation`. It shows ID83 counts and fits separately from SBS96, with unavailable or partial states when context, reference data or event counts are insufficient. Report exports use the matched analysis response.

### CLI

```powershell
$env:MED03_DATA_DIR = 'C:\path\to\med03-data'
.\.venv\Scripts\python.exe -m engine.cli analyze --input C:\data\sample.maf --sample SAMPLE_ID --build GRCh37 --territory exome
```

Optional inputs:

- `--copy-number C:\data\variant-copy-number.tsv` accepts a tab-separated **variant-level** table with columns `Tumor_Sample_Barcode`, `Chromosome`, `Start_Position`, `Reference_Allele`, `Tumor_Seq_Allele2`, `Total_Copy_Number`, and `Variant_Multiplicity`. Segment files and inferred multiplicity are not accepted.
- `--purity 0.65` supplies a declared purity in `(0, 1]`.
- `--disease "Breast Cancer"` supplies the exact CIViC disease label; it does not select or rank a therapy.
- Repeat `--selection-factor clone-2=1.5` to provide explicit hypothetical relative-selection factors. Unspecified clones use 1.0.

The browser exposes the same settings. The upload is sent only to the loopback API when the user runs analysis; no raw input is saved by the server.

## Evaluation and limitations

On 646 additional patients from the same study, combined AUROC was 0.79340 versus 0.68911 for ten genes. Reactome alone reached 0.79759. The earlier exploratory comparison lost 0.09625 AUROC. See [all results](EVAL_REPORT.md), [M07 methods](eval/M07.md) and [M08 classification checks](eval/M08.md). Synthetic mixture recovery and scenario projections provide no evidence of clinical effectiveness. Review source licenses before redistribution.

The generated visual direction and its application-specific overrides are documented in [design-system/clonalforecaster-med-03/MASTER.md](./design-system/clonalforecaster-med-03/MASTER.md) and [design-system/clonalforecaster-med-03/pages/dashboard.md](./design-system/clonalforecaster-med-03/pages/dashboard.md).

**Research use only. Not intended for diagnosis, treatment selection, or clinical decision-making.**
