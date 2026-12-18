# ClonalForecaster · MED-03 — recovery source of truth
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

## 2. Audit snapshot
Remote main 15d122a91525fc6ca2e6885a92a6a044bc9d8032, feat/model-verification 7b50cbc09fde7dc63d0c7b0d9bc4562f1fbc1c9c (1 unique additive verification commit, 8 commits behind main). Repo API says push=true, branch creation returned 403; no remote mutation occurred.
Remote python-service_backend/main.py uses exact_sample_match or SBS6 live cosine, fixed clone roles/trajectory values, imputed VAF when absent, filename-derived tissue, and model-specific resistance. Not an acceptable stage solver. Remote pathway panel is pending. Stored cisplatin RF R2 0.197, Spearman 0.365; neither establishes mandatory lift. Model bundle provenance/training scripts and baseline absent; do not deserialize untrusted pickle or invoke legacy service.
Remote tree tracks backend/.env. Owner must rotate/revoke potentially exposed credentials, review access and coordinate historical remediation. Remove tracked environment file in recovery branch; never read, share, or log values. Do not rewrite main history.
Local project ZIP includes safer Express validation + extensive docs; separate frontend ZIP includes mutation parser, request manager, tests and EvolutionWorkspace (inspection/import, not validated prediction). Prior 45-test/build claims are historical; rerun on actual branch. Use local frontend sources as preferred starting UI, selectively reconcile, never copy node_modules or build outputs.
Model1 validation archive: observed reference COSMIC v3.4 GRCh37 exome (96x86), 1,009 samples, 113,595 valid SNPs, cohort reconstruction mean 0.847135, synthetic weight verification recomputed from stored fractions/activities mean 0.9315685469, median 0.9983794599, min 0.1285166002, 71/80 >=0.90. These are saved-table checks, NOT fresh VCF recovery. README's higher per-burden cosine values refer to reconstruction, not necessarily correct weights. Original MAF and reference matrices not included; fixture VCF/MAF and tiny synthetic FASTA are in private archive.
No mandatory gate has been verified end-to-end on current remote branch.

## 3. Architecture decision
Keep React existing UI and parser. New isolated Python FastAPI research engine, no Mongo/Express runtime dependency; use loopback 127.0.0.1:8000/api/analyze, browser at localhost:3000. Do not import legacy main.py or its models. Preserve existing remote files for history; disable legacy routes/controls in stage path. Fresh original upload -> parse sample-filtered variants -> independent module results -> UI. No main framework migration. Python CLI shares exact engine for reproducibility and offline fallback. Local private reference folder via MED03_DATA_DIR; no network during analysis. Plan is a deadline-driven decision, not a completed implementation.
A owns engine/api.py, engine/ingest.py, engine/signatures.py, engine/pathways.py, engine/cli.py, engine/requirements.txt, eval/recovery_*.py, tests/test_ingest.py, tests/test_signatures.py, tests/test_pathways.py, tests/test_eval.py, DATA_MANIFEST.json. B owns engine/clones.py, engine/forecast.py, engine/evidence.py, tests/test_clones.py, tests/test_evidence.py, frontend/**. A owns top-level API imports, B exports pure functions per CONTRACT. Aryan alone integrates common docs and release. Each agent writes only its own checkout/index. Missing modules return unavailable, never fake data.

## 4. Module register (MVP)
| ID | Deliverable | Owner | State at audit | Completion evidence |
|---|---|---|---|---|
| M00 | safe branch & local recovery | Aryan | blocked until local setup | clean branch, diff, secret ignored/revoked, initial meaningful commit |
| M01 | MAF/VCF parser / sample / context / VAF | A | partial local inspection | forward/reverse context fixture, true genotype and sample isolation |
| M02 | live upload + API response + stale guard | A/B | unverified | original file -> API -> UI; invalid/unavailable/stale cases |
| M03 | SBS96, indel supported where reference available | A | stored weights only | freshly generated synthetic VCF -> weight metrics; ID83 if supported |
| M04 | network & pathway aggregation | A | absent | pinned map/network, input-dependent scored pathways, provenance |
| M05 | candidate clone clusters/tree | B | unsafe remote heuristic | VAF/CCF clustering, uncertainty, ancestry constraints, no fake VAF |
| M06 | bounded scenario and fishplot | B | unsafe remote heuristic | deterministic scenario from observed clone fractions + explicit assumptions |
| M07 | evidence and dashboard | B | partial UI only | exact matched evidence, unknown when no match; no clinical inference |
| M08 | evaluation vs baseline | A | blocked data | matched held-out IDs, shared splits, AUROC lift + ablation, no leakage |
| M09 | offline install/run/QA | Aryan/Codex | unverified | two independent files, offline UI/CLI, time, freeze |
| M10 | pitch + report | Aryan/Codex | draft | one-page EVAL_REPORT and live demo readiness |
Update as actual commits/tests arrive. Do not mark done from code existence.

## 5. Timebox (remaining R hours; 8h planned; rebase relative to confirmed cutoff)
First 15 min: recover repo/credentials; acquire assets in parallel. T+15–105 A ingestion/SBS fit/CLI, B clone/evidence functions and interface scaffold. T+105–195 A synthetic VCF bench + graph/cohort assembly, B deterministic scenario + UI integration. T+195–270 A evaluate held-out baseline/model + ablation; B evidence/plots + verified upload. T+270–300 integrate tested increments, freeze feature scope. Last 180 min Codex: integration 60m, critical scientific/metrics fixes 60m, final run/README/report/pitch/submit 60m (adjust if organiser cutoff earlier). Do not spend time on CSS before the upload path works.
90/10 implementation/testing means small targeted checks as you code, not skipping scientific validation. Judge gates themselves are mandatory implementation deliverables. If metric fails, report failure honestly; never tune on heldout/judge set.

## 6. Data acquisition: do now, not during demo
See DATA_AND_EVAL.md. User supplies original MAF from prior training (including CONTEXT), any linked public clinical sample labels and cohort source, VCF with build, installed reference/FASTA, existing graph/DepMap/GDSC files if any. Pin file names/releases/hash/size; actual availability unknown. Confirm organiser aggregation rule and canonical gene list. Any new asset is local-only until redistribution permission verified.
