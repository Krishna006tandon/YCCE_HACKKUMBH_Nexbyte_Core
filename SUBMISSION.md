# ClonalForecaster · MED-03 submission

Use branch `recovery/submission`. Follow [production startup](README.md#m09-production-startup-on-windows) in a clean checkout. The release is local and research-only. Raw data, demo inputs, reference files, build products and private reports stay outside the submitted tree. A checkout alone can display the committed aggregate results. Full analysis requires the local assets in [the manifest](DATA_MANIFEST.json).

## Stage walkthrough

1. Open [the workbench](http://127.0.0.1:8002/). In `D:\med03-data\M08_Exome_Demo`, select `M08_synthetic_exome.maf` and attach `M08_simulated_copy_number.tsv`. Use SIM_EXOME_M08, GRCh37 / hg19, Exome, purity 0.80 and blank disease.
2. Analyze and check the file hash and 600 SNPs. Expect partial SBS96 with cosine 0.98159 at the ten-component cap, 20 computed Reactome pathways and candidate groups of 300, 200 and 100 events at CCF 0.95, 0.50 and 0.15. ID83 is unavailable without indels. Evidence needs disease context. Growth initially has no factors.
3. Enter factors 1.00, 0.90 and 1.40 for clone-1 through clone-3 respectively. Run six steps. Clone 3 moves from 9.4% to 39.3% of normalized scenario shares. Simulated VAF, copy number and selection assumptions cannot establish a patient's clone history or outcome. Overall status remains partial.
4. Open Evaluation. The dashboard fetches [three pinned aggregates](http://127.0.0.1:8002/api/evaluation). The 646-patient same-study comparison gained 0.10430 AUROC. Reactome alone scored higher than combined. The historical exploratory comparison lost 0.09625. See [full metrics and limitations](EVAL_REPORT.md). A 503 indicates missing or invalid aggregate data.

[Rebuild the composite and review ID83 prerequisites](eval/M08.md) using the local M07 caches. The M06 composite has undocumented territory. Do not declare it exome.

## Recheck from the repository root

After the README installation and environment configuration, use these commands in a normal checkout. The HTTP checks require the running release in another terminal.

```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m compileall -q engine eval tests
$env:CI='true'
npm.cmd --prefix frontend test -- --watchAll=false --runInBand
npm.cmd --prefix frontend run build
Invoke-RestMethod http://127.0.0.1:8002/health
(Invoke-RestMethod http://127.0.0.1:8002/api/evaluation).lift.additional.models
```

Application revision `8de70c55e2711e4c11ea6c863f84981660c07acf` passed 64 Python tests plus 7 subtests and 4 frontend tests in a clean archive. The production JS and CSS matched the live build by SHA-256. The browser walkthrough covered the SNP-only demo. Fitted indels have separate engine checks and UI test coverage.

## Integration record

| Checkpoint | Integrated commit |
|---|---|
| M06 recovery/final | `b8d708e577954be53195afce7e7bd8c2bfa4e931` |
| M07 recovery/science-final | `35f695ff3f87341d559ce6eafca5a2de03ed15e3` |
| M08 recovery/science-complete | `de2fc2678f30c3aacac28596ad581520ed326189` |
| Copilot recovery/ui-final | `52ce1b65b604278dbd2bb173b5ddc9ecad99245a` |
| Remote main reviewed through | `a67ea2b26e361bbfa610e35bee1dfe3bc7b88233` |

The UI handoff used the committed branch, independently tested and built before merging. Coordinate later UI work against this integrated revision. The main merge preserves teammate ancestry with the recovery tree as its base and adapts run-specific export naming. PDF ingestion, legacy prediction and therapy routes, fixed drug links and generated builds remain excluded. Future merges must account for those exclusions. No scientific estimator changed during integration.
