# MED-03 | Asset readiness

[Runner and integration contract](../../med03/qa/runner.md) ·
[Aggregate evidence](../../eval/saved_weights.json)

## Package boundary

The private Model1_Validation_Package.zip matched the local med03 overlay
for every file after CRLF normalization. It contains scripts, a notebook,
a synthetic fixture, audits, matrices and saved fits. Keep the archive,
extracted data and generated outputs outside public commits. The original
cohort MAF is excluded from the ZIP. Local MAF candidates with CONTEXT
and FILTER exist outside the package. Identity, permission for reuse and
cohort linkage remain unverified. No patient records were run.

## Environment and required assets

All six direct pins in requirements.txt are absent from the audited Python
3.14.4 environment. The package recommends Python 3.12. No transitive lock
or complete offline wheel cache was verified.

```text
SigProfilerAssignment==1.1.5
SigProfilerMatrixGenerator==1.6.0
sigProfilerPlotting==1.6.0
numpy==2.3.5
pandas==2.2.3
scipy==1.17.0
```

Before offline use, provision a compatible environment with dependencies
and verify these package resources against results/input_audit.json.
Neither is included as a standalone ZIP asset.

| Required resource | Recorded SHA-256 |
|---|---|
| SigProfilerAssignment/data/Reference_Signatures/GRCh37/COSMIC_v3.4_SBS_GRCh37_exome.txt (96 × 86) | 519ad17a2cbd7310803c7ac1f00cb36fc7ca7807aeb54dcfc288fae14dbeccca |
| MatrixGenerator GRCh37 exome intervals via get_exome_interval_list (100 bp cushion) | b6bb1fa226b575e16ce86f124f9a99e0e1ce6ee9e58710ad5d712b0f5de3590b |

The optional previous-output comparison needs model1_sbs96_matrix.csv,
model1_cosmic_activities.csv and model1_cosmic_validation_stats.csv,
absent from the ZIP. Real VCF evaluation also needs a matching installed
GRCh37 genome, justified capture regions, a somatic filtering policy and
approved per-sample VCFs. The toy FASTA cannot substitute for GRCh37.

## Input compatibility

The batch reader expects a tab-delimited annotated MAF with these exact fields.

```text
Tumor_Sample_Barcode NCBI_Build Chromosome Start_Position End_Position
Variant_Type Reference_Allele Tumor_Seq_Allele2 CONTEXT FILTER
```

It requires nonmissing barcodes and GRCh37 throughout. For SNPs it checks
chromosomes 1–22/X/Y, equal positive start and end, distinct uppercase
ACGT alleles and an 11-base uppercase ACGT context centered on the reference.
Duplicate calls fail. PASS is used for a sensitivity subset. Other variant
types are excluded from SBS fitting. The fixture MAF lacks CONTEXT and
FILTER, so parser acceptance cannot establish batch compatibility.
A 136,503,542-byte local candidate also exceeds the proposed upload limit.
Keep cohort evaluation separate from single-sample upload.

## Handbook evidence review

Participant handbook pp. 3–6, 14–16 and 44. No gate below is certified.

| Gate | Evidence and remaining work |
|---|---|
| Signature recovery and lift (30) | Saved synthetic SBS96 mixtures use seed 20261218 and the same reference for simulation and fitting. The mean exceeds 0.90, but nine samples miss it. No matched mixed-tumor VCF truth benchmark was found. The fixture records 192 substitutions over 96 channels for format parity only. Indel recovery is unverified. |
| Held-out comparison (part of 30) | No aligned TCGA/DepMap outcome labels, drug-response matrix, split manifest, agreed ten genes or paired predictions found in the package or tracked source. Freeze one endpoint, cohort version, gene list and grouped train/dev/blind IDs. Fit transformations and select models on train/dev only. Compare signature plus pathway model and ten-gene presence on identical blind cases with prespecified AUROC or C-index. Report both and delta. Positive lift remains unknown. |
| Evolution and resistance (25) | No verified linked VAF, copy-number, clone truth or trajectories. Unseen hotspot-poor MAF, hidden repair signal, low-VAF branch and therapy rotations untested. |
| Explainability (20) | No verified local STRING/Reactome graph or versioned CIViC/COSMIC/Reactome claim evidence. Restrict LLM use to grounded board narrative. Withhold unsupported claims. |
| Pipeline (15) and UX (10) | Intake and saved arithmetic checked. Live pathway map, trunk/branch tree, fishplot and board tied to the current input remain unverified. |

Saved validation_summary.json reports mean spectrum reconstruction cosine
0.847135 across 1,009 samples. The package README reports 0.840032 for
785 PASS-only samples. Different denominators prevent a paired interpretation.
Neither number measures known-weight recovery or clinical accuracy.

For freeze, the repository owner still needs the one-page root EVAL_REPORT.md,
versioned dataset sizes, split/leakage checks, seeds, paired scores, ablations,
hardware, memory and cold/per-input timings, one-command live reproduction,
public checkout verification and tagged revision recorded for submission.
Never train or tune on judge inputs. Cache assets before rehearsal and test
a disconnected restart. This audit does not establish stage readiness.
