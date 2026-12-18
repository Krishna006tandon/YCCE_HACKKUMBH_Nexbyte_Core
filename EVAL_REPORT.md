# MED-03 evaluation report

**Status: research implementation; not ready to claim a patient/cohort benchmark or clinical performance.**

## Reproducible signature benchmark

- **Evaluated engine revision:** `6b19efb5bec9e46ef303957f1d65bc24277cbe35`
- **Command:** `python -m eval.recovery_signatures --data-dir <MED03_DATA_DIR> --out <private-output.json>`
- **Reference:** COSMIC v3.4 SBS, GRCh37 exome, 96 channels × 86 signatures; SHA-256 `519ad17a2cbd7310803c7ac1f00cb36fc7ca7807aeb54dcfc288fae14dbeccca`.
- **Evaluation scope:** 24 held-out synthetic VCFs on the non-human `SIM` contig. Contexts and spectra are generated from the pinned signature matrix. The evaluation seed is separate from the development seed; the model-selection penalty was selected on development only.
- **Selected penalty:** 4.0; development known-weight cosine mean 0.99898.

| Held-out synthetic metric | Result |
|---|---:|
| Known-weight cosine mean | 0.99028 |
| Known-weight cosine median | 0.99947 |
| Known-weight cosine minimum | 0.86600 |
| Samples ≥ 0.90 known-weight cosine | 23 / 24 (95.83%) |
| Reconstruction cosine mean | 0.99107 |

Known-weight cosine compares fitted mixture fractions with simulation truth. Reconstruction cosine compares observed and reconstructed spectra; the metrics are not interchangeable. This synthetic run does not establish human-coordinate annotation, patient performance, clinical utility, or the organizer's acceptance threshold.

## Application and module validation

- **Application revision exercised:** `882365b5c6421b4e439814fd426ffe8556932874` (`recovery/product`).

Python tests cover MAF/VCF ingestion, SBS96 refitting, Reactome propagation, clone clustering, copy-number-adjusted CCF, user-assumption scenarios, CIViC exact-match/abstention, and API composition: `python -m pytest -q` reports 31 passed, 3 skipped, and 7 passing subtests. `python -m compileall -q engine eval tests` succeeded. A clean `npm ci --no-audit --no-fund` and `npm run build` both succeeded; no frontend test files are currently present.

- **Browser-to-API MAF smoke:** a local synthetic `SMOKE_1` MAF was submitted with GRCh37/exome settings to the loopback API. HTTP 200 returned; the UI accepted matching run ID, selected sample, and 64-character original-file SHA-256. Signature and Reactome modules were computed; clone output was partial and explicitly VAF-proxy; forecast remained unavailable until a user supplied a clone factor.
- **CLI VCF smoke:** a separate synthetic `SMOKE_2` VCF was analyzed with a matching copy-number sidecar, purity 0.7, and explicit `clone-2=1.5` factor. Signatures and Reactome were computed; clone status was partial with two CCF-valued clusters; one normalized relative-selection scenario was returned. It is an isolated synthetic plumbing check, not an independent sample-performance metric.
- **Interactive scenario:** the browser rendered the explicit scenario table and fishplot for the supplied clone factor; relative fractions summed to one at every modeled step. The selector controls the displayed arbitrary step. No clinical prediction is made.

All smoke inputs and generated outputs remained in the local temporary directory, outside Git. Product smoke checks are not part of the synthetic held-out signature metric above.

## Cohort and evidence scope

- **Held-out TCGA BRCA AUROC/C-index and baseline lift:** not evaluated. The cohort archive was not acquired and no matching indexed GRCh37 reference is available; no patient/cohort metric is claimed.
- **CIViC:** official nightly evidence, variant, and molecular-profile TSV summaries are installed locally and checksummed. A synthetic exact `TP53 p.R175H` + `Breast Cancer` join returned CIViC evidence IDs 319 and 389. This tests matching only; it is not patient evidence or a therapy recommendation.
- **Clones:** VAF clusters are proxies with read-count intervals. CCF is emitted only for variants with exact supplied total copy number, multiplicity, and declared tumor purity. Candidate ancestry is not proven.
- **Scenarios:** deterministic normalized relative fractions under explicit user-supplied factors; arbitrary steps, no treatment names or patient outcome prediction.

## Remaining limitations

No indexed genome is installed; MAF/VCF context-dependent fitting requires validated per-record context or a compatible local reference. COSMIC ID83 indel fitting is unavailable. No validated longitudinal cohort, clone truth, response labels, or held-out cohort split is available. Local input data and derived sample-level outputs must remain outside Git.
