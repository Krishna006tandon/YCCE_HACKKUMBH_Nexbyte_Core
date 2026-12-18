# ClonalForecaster

**MED-03 | Team Nexbyte_Core | YCCE Hackkumbh**

Somatic Mutational Signatures, Clonal Evolution and Cancer Resistance Forecaster

## Project overview

ClonalForecaster is a cancer genomics research platform designed to make mutation data easier to inspect, understand and prepare for further analysis.

The project aims to connect genomic alterations with mutational signatures, tumor evolution and potential treatment resistance. The current frontend provides a working mutation-file inspection dashboard. Downstream scientific models are planned for backend integration.

## Current features

- Drag-and-drop upload for uncompressed MAF and VCF files.
- Basic file format and size validation (up to 25 MB).
- Mutation counts, variant classes and chromosome distribution.
- Six-class base substitution spectrum (SBS6).
- Allele fraction distribution and sample selection, where supported by the input.
- Searchable, sortable and filterable preview of the first 1,000 readable mutation records.
- Data completeness checks and SHA-256 file fingerprint when supported by the browser.
- Downloadable input inspection report.
- Responsive clinical dashboard with dedicated research modules.

All inspection results are derived from the uploaded data. No preloaded patient records or simulated clinical predictions are included.

## Supported input formats

| Format | Full form | Purpose |
| --- | --- | --- |
| `.maf` | Mutation Annotation Format | Inspect annotated mutation records and available gene or tumor-sample information. |
| `.vcf` | Variant Call Format | Inspect variant records and available sample-specific allele fractions. |

The frontend accepts mutation-call files, not raw sequencing files or PDF reports. Basic input checks do not replace comprehensive genomic validation.

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React.js (Create React App) |
| Styling | Tailwind CSS and custom CSS |
| File inspection | JavaScript and browser file APIs |
| Backend stack | Express.js and MongoDB (integration planned) |

## Project structure

```text
YCCE_HACKKUMBH_Nexbyte_Core/
├── backend/
└── frontend/
    ├── public/
    │   └── index.html
    ├── src/
    │   ├── components/
    │   │   ├── AnalysisPanels.js
    │   │   ├── FileUploader.js
    │   │   └── MutationTable.js
    │   ├── utils/
    │   │   └── mutationParser.js
    │   ├── App.js
    │   ├── index.css
    │   └── index.js
    ├── package.json
    ├── tailwind.config.js
    └── README.md
```

## Getting started

### Prerequisites

- Node.js and npm
- Git
- A modern web browser

### Run the frontend

From the repository root:

```bash
cd frontend
npm install
npm start
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

If the dependencies are already installed, run only `npm start` from the frontend folder.

### Create a production build

```bash
npm run build
```

## User workflow

1. Upload a supported MAF or VCF file.
2. Inspect the mutation data and select a sample when applicable.
3. Review data readiness, mutation distributions and available gene information.
4. Explore individual records using the variant explorer.
5. Export the input inspection report for further research.

## Development roadmap

| Module | Status |
| --- | --- |
| Mutation file upload and local inspection | Implemented |
| Variant explorer and data readiness | Implemented |
| Mutation distribution and SBS6 visualization | Implemented |
| Full mutational signature fitting | Planned |
| Biological pathway and network analysis | Planned |
| Clonal evolution inference and fishplot | Planned |
| Treatment resistance and therapy rotation modeling | Planned |
| Model benchmarking | Planned |
| Evidence integration with CIViC, COSMIC and Reactome | Planned |

## Data privacy and limitations

The current frontend processes uploaded genomic files locally in the browser. It does not transmit them to a server. Do not commit private genomic data or generated patient-related reports to GitHub.

VCF record counts describe file rows, and allele fractions are sample-specific. MAF records may include multiple samples. These descriptive summaries are not clinical predictions or validated tumor models.

**Research use only. Not intended for diagnosis, treatment selection or clinical decision-making.**

## Contributors

Developed by **Team NEXTBYTE_CORE** for the MED-03 problem statement at YCCE Hackkumbh.
