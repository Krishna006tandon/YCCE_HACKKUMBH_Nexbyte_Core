# MED-03 evaluation report

**Status: research implementation. The exploratory cohort does not pass the predictive-lift gate; no clinical or generalizable performance claim is made.**

## Synthetic signature benchmark

- Engine `6b19efb5bec9e46ef303957f1d65bc24277cbe35`; command: `python -m eval.recovery_signatures --data-dir <MED03_DATA_DIR> --out <private-output.json>`.
- COSMIC v3.4 SBS, GRCh37 exome, 96 × 86; SHA-256 `519ad17a2cbd7310803c7ac1f00cb36fc7ca7807aeb54dcfc288fae14dbeccca`. Penalty 4.0 selected on separate development mixtures.
- 24 held-out synthetic VCFs on non-human `SIM`: known-weight cosine mean/median/min `0.99028 / 0.99947 / 0.86600`; `23/24 (95.83%) >=0.90`; reconstruction cosine mean `0.99107`. Known-weight and reconstruction cosine are distinct metrics.

## Exploratory TCGA BRCA feature table

- Evaluator `1f2380c6e8f559137d958fa3dcd103a17408f68d`; command: `python -m eval.recovery_cohort --data-dir <local-reference-dir> --cache-dir <private-cache-dir> --reference-2bit <private-hg19.2bit> --out <private-aggregate.json>`.
- cBioPortal `brca_tcga_pan_can_atlas_2018`: exact matrix-ID intersection `275/275` of 1,084 study samples; 28,809 mutation rows (28,807 GRCh37, 2 GRCh38). Concordant sample/patient histology labels: 250 (199 ductal, 51 lobular).
- UCSC hg19 2bit: 841,718,057 bytes; SHA-256 `28d6940801379bf32420e38eb511a3040563df8111fcf256f0f2bcdae2e04a56`. REF check: 27,003 concordant, 1,804 not checkable and excluded, 0 mismatches; 2 non-GRCh37 excluded.
- The stored matrix is 96 × 275, 58,481 bytes; SHA-256 `e8a0233c8c6d9398808be5cfcdf52c8bb3c67048634699c20d780f92e8e1ec79`. Build/territory/generation are undocumented; its column totals match public GRCh37 SNP rows for `0/275` samples (median delta +14; maximum absolute delta 1,447). Exact sample IDs alone do not establish matrix provenance.
- Patient-disjoint seed `20261219`, 60/20/20: train 150 (119/31), development 50 (40/10), held-out 50 (40/10), ductal/lobular. Ten-gene baseline is team-defined (`TP53, KRAS, NRAS, BRAF, PIK3CA, EGFR, PTEN, APC, ERBB2, MYC`). Fresh COSMIC fits used the preselected development penalty 4.0 (cap 10); top-20 Reactome pathways selected on training only. L2 logistic C selected on development AUROC; final scaling/model fit used train+development.

| Held-out feature set | AUROC | Delta vs. baseline |
|---|---:|---:|
| 10-gene baseline | 0.75625 | 0 |
| Signature only | 0.64750 | -0.10875 |
| Reactome only | 0.54750 | -0.20875 |
| Signature + Reactome | 0.66000 | -0.09625 |

This is exploratory only: endpoint approval is unconfirmed, matrix provenance is unresolved, and combined features show negative lift. Sanitized aggregate: 10,251 bytes, SHA-256 `a08a5ae8241405d22cc9ba1ce66cec25d5e06390ca60a73cce31dd3c047aa8ca`; no sample IDs. Raw API caches and data assets remain outside Git.

## Application checks and limitations

- Integrated baseline `a135420b3c03195445a45ccb661acbf43922c97b`; current `python -m pytest -q`: 43 passed, 7 subtests; `python -m compileall -q engine eval tests` passed. Prior frontend build and browser/API MAF smoke passed at `882365b5c6421b4e439814fd426ffe8556932874`; separate CLI VCF/CCF and normalized-scenario smoke passed.
- CIViC exact-match test used synthetic `TP53 p.R175H`/Breast Cancer and returned IDs 319, 389; not patient evidence. Clone tree remains a hypothesis; CCF needs supplied purity/copy number. Scenarios are user-assumption simulations.
- COSMIC ID83 remains unavailable. No organizer-approved endpoint, matrix provenance, longitudinal cohort, clone truth, or response labels are available. Keep patient-level inputs and outputs outside Git.
