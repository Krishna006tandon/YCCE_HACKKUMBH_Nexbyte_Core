# ClonalForecaster · MED-03 | Nexbyte Core

**Research only.** On 646 additional TCGA BRCA patients the combined model gained **0.10430 AUROC** over the team’s ten-gene comparator. Reactome alone scored slightly higher. This same-study result does not establish external validity, clinical utility or organizer acceptance of the endpoint and baseline.

## Histology classification

The [cBioPortal mutation profile](https://www.cbioportal.org/api/molecular-profiles/brca_tcga_pan_can_atlas_2018_mutations) specifies whole-exome sequencing and hg19. We used only GRCh37 records with matching UCSC hg19 REF, rebuilding 69,214 SBS calls from local trinucleotides across both caches. The historical matrix supplied no features. Lobular (positive) and ductal labels required agreement between sample histology and patient ICD-O-3 codes 8520/3 and 8500/3.

One sample per patient, seed 20261219. Original train 150 (119 ductal/31 lobular), development 50 (40/10), previously inspected exploratory 50 (40/10). Of 809 other patients, 709 had concordant labels and 646 had usable events (538/108). We reserved all 646 for evaluation and committed the comparison before scoring. No patient overlap. All models used the same patients.

| Features | Selected C | Additional AUROC | Absolute lift | Exploratory AUROC |
|---|---:|---:|---:|---:|
| Ten genes | 0.01 | 0.68911 | 0 | 0.75625 |
| Signature fractions | 100 | 0.56371 | −0.12540 | 0.58000 |
| Log SBS count | 0.01 | 0.56719 | −0.12192 | 0.55875 |
| Reactome | 0.1 | 0.79759 | +0.10848 | 0.76500 |
| Genes + signatures + Reactome | 0.01 | 0.79340 | +0.10430 | 0.78000 |

Combined lift 95% paired stratified bootstrap interval **[+0.05529, +0.15181]** on additional patients, **[−0.16003, +0.21128]** on exploratory patients (2,000 draws, fixed predictions). Training-only pathway ranking, development AUROC selection, then scaling and L2 logistic refit on train + development. Both pathway models selected 40 degree-weighted memberships. Combined selected 0.25× standardized square-root fractions and omitted burden. Selection used only ten development positives. Of 646 additional patients, 568 had fewer than 100 SBS events. Profile filtering, missing events and shared study ascertainment limit interpretation.

**Historical exploratory result retained.** The undocumented matrix matched public SNP totals for 0/275 samples. Earlier AUROCs were 0.75625 genes, 0.64750 signatures, 0.54750 Reactome and 0.66000 signatures + Reactome (−0.09625). That model omitted baseline genes.

## Synthetic VCF recovery

| Known-weight cosine | Mean | Median | Minimum | ≥0.90 | Mean reconstruction |
|---|---:|---:|---:|---:|---:|
| Original annotated replay | 0.99028 | 0.99947 | 0.86600 | 23/24 | 0.99107 |
| Independent indexed stress test | 0.92905 | 0.98550 | 0.34396 | 54/72 | 0.95010 |
| Separate unseen components | 0.96553 | 0.99161 | 0.66023 | 34/36 | 0.98097 |

COSMIC v3.4 GRCh37 exome, 86 components. Development selected forward NNLS penalties 4 for the replay and 1 for stress testing. Only 3/18 stress mixtures with 50 events reached 0.90. These are non-human simulations. These SBS simulations cannot validate ID83, establish universal recovery or guide treatment.

[Reproduction, seeds, hardware and checks](eval/M07.md) · [Aggregate results](eval/aggregates/) · [Manifest](DATA_MANIFEST.json) · Evaluated code `8ffb22ae39419d003c92d370de6494cbf467cc0d`.

## M09 release verification

The production dashboard and local API at application commit `8de70c55e2711e4c11ea6c863f84981660c07acf` reproduced the M07 aggregate display and [M08 demo](SUBMISSION.md). The 600-SNP composite gave SBS96 cosine 0.98159, 20 pathways and three candidate CCF groups. This measures spectrum reconstruction on synthetic input. It does not measure signature weight recovery. The demo contains zero indels, so ID83 was unavailable.

Separately, the [M08 differential check](eval/M08.md) matched upstream classification on 2,554 normalized events across all 83 channels and excluded five complex cases. Equivalent MAF and VCF encodings of 100 verified deletions gave identical counts and fits. This checks implementation agreement only. Accuracy of biological exposures and the 50-event fitting cutoff remain unvalidated.
