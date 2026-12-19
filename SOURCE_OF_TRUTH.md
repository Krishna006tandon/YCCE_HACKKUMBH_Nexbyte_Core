# ClonalForecaster · MED-03 — recovery source of truth

**M09 release.** Use [SUBMISSION.md](SUBMISSION.md) for the integrated release, [README.md](README.md) for startup and [EVAL_REPORT.md](EVAL_REPORT.md) for measured scope. M07 and M08 are integrated with the tested UI. Older milestones below describe their own checkpoints.
Team Nexbyte Core | 19 December 2026 IST | Recovery v1
Owner: Aryan (integration and submission). ChatGPT: engineering mentor. Copilot A/B: implementation. Codex: final hardening.
This document and CONTRACT.md govern the recovery branch. The local historical docs and SoloKit are reference material, not parallel active plans. Official handbook pp. 3–6, 14–16, 44 has precedence.

## 1. Goal, scope and hard gates
Build an offline-capable research decision board accepting unseen somatic MAF/VCF, showing SBS96 + supported indel signature fit, network-aggregated pathway disruption, inferred clone structure, assumption-labeled resistance scenarios, and evidence linked to exact source records. No treatment recommendations or patient diagnosis. No PDF upload, cloud DB, chatbot, new UI framework, or generic drug rankings in the scoring path.
- 30 points: true-weight cosine >=0.90 on synthetic mixed-signature VCF and positive held-out AUROC/C-index lift over fixed 10-gene baseline.
- 25: trunk/branch reconstruction from actual VAF/copy number and resistance simulation.
- 20: verifiable claim-to-CIViC/COSMIC/Reactome evidence; no unsupported drug claim.
- 15: reproducible ingestion and validation scripts; 10: interactive tree/fishplot and oncology UX.
Mandatory public source, runnable app, one-page root EVAL_REPORT.md, tagged frozen revision. No blind input leakage, sample lookups or canned stage outputs. Do not claim pass from saved scores. Confirm deadline with mentor: handbook 09:00, historical team tentative 08:30; target 08:00 IST if feasible. No changes after judged freeze.

## M08 demo and supported indels

[Demo settings and integration](eval/M08.md) apply to the science-complete branch. The M07 metrics and limitations below remain unchanged. M08 adds an optional pinned ID83 matrix and verified hg19 classifier for supported simple GRCh37 events. Earlier ID83 unavailability statements describe earlier revisions. The 600-SNP synthetic exome composite contains no indels and correctly yields unavailable ID83. Its reads, copy numbers and growth assumptions are simulated. No new clinical or independent cohort validation is claimed.

GET `/api/evaluation` exposes only the reviewed M07 aggregates. The CLI and in-process multipart scenario returned identical result modules on the M08 demo. Dashboard presentation is owned separately. No server or frontend changes were required to verify the API.

## M07 scientific handoff · 19 December 2026

This science sprint covers the evaluation work formerly listed as M08. The M07 evidence/dashboard register entry retains its historical numbering. [Evaluation report](EVAL_REPORT.md), [replay and integration](eval/M07.md) and [sanitized aggregates](eval/aggregates/) supersede the audit snapshot for current scientific results. Evaluated code `8ffb22a`, comparison locked at `aece0e1`. Aryan owns integration and freeze.

- The public BRCA mutation profile declares hg19 whole-exome sequencing. M07 rebuilt 69,214 SBS calls across the original and additional caches from actual alleles and matching hg19 flanks. The undocumented stored matrix remains excluded. Cache content hashes, acquisition details and profile metadata are in DATA_MANIFEST.json.
- The patient-disjoint additional set (538 ductal, 108 lobular) gave 0.68911 AUROC for ten genes, 0.56371 signatures, 0.79759 Reactome and 0.79340 combined (+0.10430). Reactome alone was strongest. The original 50 remain exploratory, with rebuilt combined AUROC 0.78000 versus 0.75625. The earlier signature-plus-pathway matrix result of 0.66000 remains historical. No external validation or organizer approval of endpoint, comparator or aggregation rule is established.
- Original synthetic replay mean 0.99028 (23/24 ≥0.90). Independent indexed stress test 0.92905 (54/72), separate unseen-component challenge 0.96553 (34/36). Only 3/18 stress mixtures at 50 events reached 0.90. No patient-level weight truth.
- Use MED03_HG19_2BIT for the local hg19.2bit path alongside MED03_DATA_DIR. GRCh37/exome MAF and VCF without annotations recovered 600/600 contexts each in process. Missing contexts return unavailable. Sparse and annotation-only API fits are partial. No M06 server or frontend changes. Dashboard metrics remain historical until coordinated separately.

## 2. Historical audit snapshot
Remote main 15d122a91525fc6ca2e6885a92a6a044bc9d8032, feat/model-verification 7b50cbc09fde7dc63d0c7b0d9bc4562f1fbc1c9c (1 unique additive verification commit, 8 commits behind main). Repo API says push=true, branch creation returned 403; no remote mutation occurred.
Remote python-service_backend/main.py uses exact_sample_match or SBS6 live cosine, fixed clone roles/trajectory values, imputed VAF when absent, filename-derived tissue, and model-specific resistance. Not an acceptable stage solver. Remote pathway panel is pending. Stored cisplatin RF R2 0.197, Spearman 0.365; neither establishes mandatory lift. Model bundle provenance/training scripts and baseline absent; do not deserialize untrusted pickle or invoke legacy service.
Remote tree tracks backend/.env. Owner must rotate/revoke potentially exposed credentials, review access and coordinate historical remediation. Remove tracked environment file in recovery branch; never read, share, or log values. Do not rewrite main history.
Local project ZIP includes safer Express validation + extensive docs; separate frontend ZIP includes mutation parser, request manager, tests and EvolutionWorkspace (inspection/import, not validated prediction). Prior 45-test/build claims are historical; rerun on actual branch. Use local frontend sources as preferred starting UI, selectively reconcile, never copy node_modules or build outputs.
Model1 validation archive: observed reference COSMIC v3.4 GRCh37 exome (96x86), 1,009 samples, 113,595 valid SNPs, cohort reconstruction mean 0.847135, synthetic weight verification recomputed from stored fractions/activities mean 0.9315685469, median 0.9983794599, min 0.1285166002, 71/80 >=0.90. These are saved-table checks, NOT fresh VCF recovery. README's higher per-burden cosine values refer to reconstruction, not necessarily correct weights. Original MAF and reference matrices not included; fixture VCF/MAF and tiny synthetic FASTA are in private archive.
The exploratory TCGA BRCA feature-table run exactly joined 275/275 matrix sample IDs to cBioPortal and yielded 250 concordant ductal/lobular labels (199/51). The matrix build, territory and generation remain undocumented; its column totals match public GRCh37 SNP rows for 0/275 samples. On one patient-disjoint held-out split, AUROC was 0.75625 for the fixed 10-gene baseline and 0.66000 for signatures plus Reactome (delta -0.09625); signature-only and pathway-only AUROCs were 0.64750 and 0.54750. This is exploratory only, does not pass the lift gate, and the endpoint is not organizer-approved.
UCSC hg19 2bit is now available locally and verified: 841718057 bytes, SHA-256 `28d6940801379bf32420e38eb511a3040563df8111fcf256f0f2bcdae2e04a56`. For cBioPortal mutation rows, 27003 REF alleles matched, 1804 were not checkable and excluded from gene-derived features, 0 mismatches were observed, and 2 non-GRCh37 rows were excluded. No overall mandatory evaluation gate is claimed as passed.

## 3. Architecture decision
Keep React existing UI and parser. New isolated Python FastAPI research engine, no Mongo/Express runtime dependency; use loopback 127.0.0.1:8000/api/analyze, browser at localhost:3000. Do not import legacy main.py or its models. Preserve existing remote files for history; disable legacy routes/controls in stage path. Fresh original upload -> parse sample-filtered variants -> independent module results -> UI. No main framework migration. Python CLI shares exact engine for reproducibility and offline fallback. Local private reference folder via MED03_DATA_DIR; no network during analysis. Plan is a deadline-driven decision, not a completed implementation.
A owns engine/api.py, engine/ingest.py, engine/signatures.py, engine/pathways.py, engine/cli.py, engine/requirements.txt, eval/recovery_*.py, tests/test_ingest.py, tests/test_signatures.py, tests/test_pathways.py, tests/test_eval.py, DATA_MANIFEST.json. B owns engine/clones.py, engine/forecast.py, engine/evidence.py, tests/test_clones.py, tests/test_evidence.py, frontend/**. A owns top-level API imports, B exports pure functions per CONTRACT. Aryan alone integrates common docs and release. Each agent writes only its own checkout/index. Missing modules return unavailable, never fake data.

## 4. Module register (MVP)
| ID | Deliverable | Owner | State at audit | Completion evidence |
|---|---|---|---|---|
| M00 | safe branch & local recovery | Aryan | recovery/product isolated at the verified recovery baseline; no main changes | product commit and clean staged review recorded at integration |
| M01 | MAF/VCF parser / sample / context / VAF | A | implemented; parser and engine tests pass | selected-sample ingestion, context handling and real read-count/VAF tests |
| M02 | live upload + API response + stale guard | A/B | synthetic MAF browser-to-loopback API path verified; stale-response guard implemented but race not separately exercised | original bytes, run ID, selected sample and SHA-256 checked before rendering |
| M03 | SBS96 and indels | A | verified indexed context and annotation paths, ID83 unavailable | original replay, independent stress test and unseen synthetic components reported separately |
| M04 | network & pathway aggregation | A | Reactome pathway scores computed in browser and CLI smoke inputs; no STRING claim | pinned local Reactome mapping and input-dependent results |
| M05 | candidate clone clusters/tree | B | VAF-proxy clusters shown in browser; sidecar/purity VCF path emits CCF in CLI smoke | uncertainty intervals, explicit ancestry hypothesis, copy-number-adjusted CCF tests |
| M06 | bounded scenario and fishplot | B | user-factor scenario normalized in browser and CLI; interactive fishplot verified | explicit hypothetical factors, normalized relative fractions, arbitrary steps |
| M07 | evidence and dashboard | B | exact CIViC match/abstention tests and synthetic join verified; no patient evidence | exact variant+disease records and research-only presentation |
| M08 | evaluation vs baseline | A | M07 science branch measured positive same-study lift on 646 additional patients | frozen comparison, split hashes, ablations, uncertainty and historical negative result in EVAL_REPORT.md |
| M09 | offline install/run/QA | Aryan/Codex | clean npm install/build and separate browser MAF + CLI VCF smoke paths verified; packaged offline workflow not independently tested | reproducible local startup documented; sample files and outputs kept outside Git |
| M10 | pitch + report | Aryan/Codex | evaluation report updated with measured results and actual smoke checks; freeze not declared | report distinguishes synthetic metrics from unavailable cohort results |
Update as actual commits/tests arrive. Do not mark done from code existence.

## 5. Timebox (remaining R hours; 8h planned; rebase relative to confirmed cutoff)
First 15 min: recover repo/credentials; acquire assets in parallel. T+15–105 A ingestion/SBS fit/CLI, B clone/evidence functions and interface scaffold. T+105–195 A synthetic VCF bench + graph/cohort assembly, B deterministic scenario + UI integration. T+195–270 A evaluate held-out baseline/model + ablation; B evidence/plots + verified upload. T+270–300 integrate tested increments, freeze feature scope. Last 180 min Codex: integration 60m, critical scientific/metrics fixes 60m, final run/README/report/pitch/submit 60m (adjust if organiser cutoff earlier). Do not spend time on CSS before the upload path works.
90/10 implementation/testing means small targeted checks as you code, not skipping scientific validation. Judge gates themselves are mandatory implementation deliverables. If metric fails, report failure honestly; never tune on heldout/judge set.

## 6. Data acquisition: do now, not during demo
See DATA_AND_EVAL.md. Public cBioPortal BRCA mutation/clinical records and the UCSC hg19 2bit reference are acquired locally as detailed in DATA_MANIFEST.json. The original source MAF and provenance for the stored SBS96 matrix remain unavailable; other cohort labels, VCFs, graph/DepMap/GDSC assets remain unverified. Keep all raw assets outside Git and verify redistribution terms before sharing.
