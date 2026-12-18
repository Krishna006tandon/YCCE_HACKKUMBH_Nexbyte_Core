# ClonalForecaster | MED-03 verification runner

Base 29a6dac9f15529599bce145e12b56dd380d2ea9e on Windows. Local main and
GitHub main agreed at inspection. Node 24.19.0 and Python 3.14.4.
Run from repository root in PowerShell. Keep the ZIP outside the checkout.

## Reproduce the aggregate

```powershell
$zip = Join-Path $HOME 'Downloads/Model1_Validation_Package.zip'
python -B -m unittest discover -s eval
python eval/saved_weights.py $zip
```

Compare stdout with [the recorded JSON](../../eval/saved_weights.json),
including the SHA-256. Both commands use the standard library. Two tests
passed. A local CLI run took about 206 ms including interpreter startup.
This measures saved-table verification only.

The supplied local overlay adds two cross-checks. These files are untracked
and absent from a clean checkout. The ZIP alone does not supply these wrappers.

```powershell
node --test med03/intake.test.mjs
python med03/verify_weights.py $zip
```

Six intake tests passed (bad header, MAF selection, missing depth, preview
cap, VCF allele depth selection, invalid position). Both weight checkers
agreed on 80 samples and the independent audit found 86 signatures.
Mean cosine 0.931569, median 0.998379, minimum 0.128517.
71 reached 0.90 and nine fell below it. No identifiers are emitted.
The independent calculation aligns both axes by name, normalizes each
nonnegative vector to unit length and takes the dot product. It reads
`results/synthetic_truth_fractions.csv` and `results/benchmark/activities.csv`.
Changing a live upload cannot change these results.

## Fresh input status

Blocked before fitting. Python cannot resolve NumPy, the first external
import in the validation script. See [asset inventory](../../docs/verification/assets.md)
for all pins and references. No archive code was executed.
The supplied batch entry points below are for a reviewed private environment
with an approved input and fresh output directories. They are untested here.

```powershell
python med03/validate_model1.py --maf $approvedAnnotatedMaf --out $newPrivateResults
python med03/test_vcf_maf_fixture.py --out $newPrivateFixture
```

The first writes cohort files and also runs simulation. The second checks
format conversion against a toy genome. Neither exposes a verified upload
service. The notebook is a Colab workflow with an optional VCF step.
At the base revision Express /api/analyze acknowledges a file and returns
metadata. The baseline and simulation routes return null. The browser
parser can inspect files locally. No model cold start was demonstrated.

## Proposed contract for the integration owner

POST /api/analyze as multipart with one complete file, runId and sampleId.
Validate size (25 MiB proposed), extension, header and nonempty content.
Require explicit matching selection for multiple samples. Reject ambiguous
or unknown IDs. Never use a client filesystem path or a preview as input.
VCF selection changes allele depth, and does not alone filter records by
genotype. Define call eligibility before counting. Filter MAF by barcode.

Return runId, resolved sampleId, inputSha256 (full bytes), module,
sourceVersion, elapsedMs, limitations, status and result. Only ok may carry
a freshly computed result. For unavailable or error return null and a
specific reason. Use 400 for invalid selection or missing fields, 413 for
size and 415 for unsupported format. Keep raw content and IDs out of logs.
Clear prior results and trees on file or selection changes. Match the
run, digest and selection before rendering any response or import.

Pending acceptance tests after provisioning

1. Cold start without network, run two distinct approved inputs, compare
   outputs with independent input-derived checks and repeat the first.
2. Switch samples, reverse response order and check for stale trees/results.
3. Omit CONTEXT, remove a required reference and test an empty selection.
   Verify explicit failures without fallback to saved metrics.
