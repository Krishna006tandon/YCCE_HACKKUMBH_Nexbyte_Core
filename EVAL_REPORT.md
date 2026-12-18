# EVAL_REPORT.md — MED-03 | Team Nexbyte Core
**DRAFT — not ready for submission.** Update from fresh reproducible run; no unverified performance claim.

**Repo:** https://github.com/Krishna006tandon/YCCE_HACKKUMBH_Nexbyte_Core
**Members:** TBD · **Evaluated revision / freeze tag:** TBD · **App/CLI:** TBD (document verified command).

## Dataset & split
Reference release, build, territory, file sizes and checksums: TBD. Sample/group split IDs (local), counts, label definition, seed(s), leakage check: TBD. Judge files are excluded from all training/tuning. Private validation archive is historical evidence only.

| Mandatory metric | Our result | Baseline/target | Delta | Gate |
|---|---:|---:|---:|---|
| Fresh synthetic VCF true weight cosine | Not run | >=0.90 | — | Unverified |
| Held-out cohort AUROC/C-index | Not run | Top-10 canonical gene baseline TBD | — | Unverified |
| Live unseen MAF and branch recovery | Not run | Fresh runtime inference | — | Unverified |
| Exact evidence and pathway | Not run | Zero unsupported drug claims | — | Unverified |

Historical audit: recomputed saved synthetic 80-sample truth/activity cosine mean 0.9315685469, median 0.9983794599, min 0.1285166002, 71/80 >=0.90. No fresh VCF run or judge benchmark pass inferred.

## Ablation, failure analysis
Signature-only, network-only and combined heldout metrics TBD. Limitations: missing reference/build/context, low mutation counts, unknown copy number/purity, single bulk sample phylogeny ambiguity, unmatched clinical evidence. Record actual errors and test outcomes.

## Hardware and reproducibility
Hardware/Python/dependency versions/peak memory/cold start/per-input timing: TBD. Give exact validated install, run, eval command, model and data provenance. No code edits after freeze; record resolved freeze SHA using organiser-approved convention.
