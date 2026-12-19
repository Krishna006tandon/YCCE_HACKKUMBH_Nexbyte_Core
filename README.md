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

## One startup workflow (Windows PowerShell)

Keep all reference datasets outside the repository. Set `MED03_DATA_DIR` to the folder containing the locally acquired assets (see [DATA_MANIFEST.json](./DATA_MANIFEST.json)).

### One-time setup

From the repository root:

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r engine\requirements.txt
Set-Location frontend
npm ci
```

### Run the application

Open two PowerShell terminals at the repository root.

**Terminal 1 — local analysis API**

```powershell
$env:MED03_DATA_DIR = 'C:\path\to\med03-data'
.\.venv\Scripts\python.exe -m engine.api
```

The API binds to `127.0.0.1:8000`.

**Terminal 2 — React application**

```powershell
Set-Location frontend
npm start
```

Open `http://localhost:3000`. If the engine is unavailable, local inspection remains usable and analysis errors are shown; no fallback or precomputed result is substituted.

### M05R redesigned preview on port 3001

The redesign is a separate React development server and does not replace the verified port-3000 dashboard. Keep the loopback API running on `127.0.0.1:8000`, then start the preview from a second PowerShell terminal at the repository root:

```powershell
Set-Location frontend
$env:HOST = '127.0.0.1'
$env:PORT = '3001'
$env:REACT_APP_DEMO_INPUT_DIR = 'C:\path\to\M06_Stage_Demo_Inputs_20261219'
npm start
```

Open `http://localhost:3001`. Set `REACT_APP_DEMO_INPUT_DIR` to the local fixture directory before startup so the in-app **Demo guide** displays the full paths; if unset, it displays the fixture folder name. The development-only proxy in `frontend/src/setupProxy.js` forwards `/api` and `/health` to the local engine; it does not persist or upload files to a remote service. The guide lists verified M06 fixtures and settings, not precomputed results. The **Report** view exports only the current matched engine response, its source versions, evidence links, and returned limitations; print-to-PDF uses the rendered React report.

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

## Current evaluation and limitations

The [Model evaluation](./EVAL_REPORT.md) panel separates the held-out synthetic signature-recovery benchmark from M03's exploratory TCGA BRCA histology feature-table AUROCs. The exploratory combined features did not improve over the baseline (delta −0.09625); matrix build/territory provenance and endpoint approval remain unresolved, so these results are not a validated predictive-lift gate or clinical claim. Exact measurements and commands are in [EVAL_REPORT.md](./EVAL_REPORT.md). COSMIC, Reactome, NCBI, CIViC, and hg19 reference checksums and limitations are recorded in [DATA_MANIFEST.json](./DATA_MANIFEST.json); keep raw source files local and review their licenses before redistribution.

The generated visual direction and its application-specific overrides are documented in [design-system/clonalforecaster-med-03/MASTER.md](./design-system/clonalforecaster-med-03/MASTER.md) and [design-system/clonalforecaster-med-03/pages/dashboard.md](./design-system/clonalforecaster-med-03/pages/dashboard.md).

**Research use only. Not intended for diagnosis, treatment selection, or clinical decision-making.**
