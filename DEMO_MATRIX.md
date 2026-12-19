# M06 Stage Demo Matrix

**M09 release.** Use [the M08 exome composite](SUBMISSION.md) for the primary demo. The M06 fixtures below retain their original territory and limitations.

This sanitized record summarizes the live demo verified on `recovery/final` at baseline `30eb17baf34b8f017970910e0c4514f726ed7ac4`. Generated inputs, raw data, run outputs, and screenshots remain outside Git. Exact local file paths and fixture hashes are in the private local matrix under `MED03_DATA_DIR\M06_Stage_Demo_Inputs_20261219\DEMO_MATRIX.md`.

## Recommended demonstration

1. Upload `05_low_vaf_branch.maf` with `05_low_vaf_branch_cn.tsv`.
2. Select build `GRCh37`, territory `Not specified`, purity `0.7`, and sample `DEMO_TUMOR`; leave disease context blank.
3. Show the computed Reactome results and candidate CCF tree. The 600-variant synthetic composite produced 20 pathway results, a 480-variant candidate trunk (median CCF 97.1%), and a 120-variant candidate branch (median CCF 11.4%).
4. For the scenario view, set the hypothetical relative selection factor for `clone-2` to `1.5`. The normalized relative fraction changes from 10.5% at step 0 to 47.2% at step 5. This is an illustration under user-defined assumptions, not observed progression or a clinical prediction.
5. Demonstrate signature fitting separately with `09_synthetic_known_mixture.vcf`. Its 750 synthetic `SIM`-contig variants were fitted using the `GRCh37`/`Exome` COSMIC reference; reconstruction cosine was 0.972867 and independently measured known-weight cosine was 0.993637. This is a single synthetic development control, not a held-out or patient result.
6. Optionally demonstrate the CIViC exact-match and mismatch controls with `10_civic_exact_match_control.maf`, then the backup `08_full_workflow.vcf` with `08_full_workflow_cn.tsv`.

## Observed module states

| Input | Signature | Reactome | Clone | Other observed behavior |
|---|---|---|---|---|
| `05_low_vaf_branch.maf` + CN TSV | Unavailable | Computed (20 results) | CCF candidate clusters | Overall partial; territory is unknown |
| `09_synthetic_known_mixture.vcf` | Computed | Unavailable | Unavailable | Synthetic SIM contexts; not human-coordinate input |
| CIViC exact-match control | Unavailable | Computed | Partial | Exact match returned an item; mismatched disease abstained |
| `08_full_workflow.vcf` + CN TSV | Unavailable | Unavailable | CCF clusters computed | VCF lacks gene/protein annotations; SBS96 histogram matches the MAF |

The backend health endpoint returned HTTP 200 and reported local references ready. Asset readiness does not imply every module can analyze every input.

## Provenance and limitations

The composite uses reference-checked GRCh37 mutation loci from the public cBioPortal BRCA PanCancer Atlas profile, combined across source records without source sample/patient IDs or clinical labels. Read counts, VAF, purity, copy number, and demo sample labels are synthetic. Sequencing territory is not documented, so the composite must not be labeled exome or whole genome; the installed COSMIC matrix is exome-specific and signature analysis correctly abstains.

Single-sample CCF clusters and candidate ancestry do not prove lineage. Low VAF does not establish resistance. Scenario fractions are hypothetical. Reactome output is gene-pathway membership propagation, not protein interaction, causality, or a clinical claim. The separate signature-control metrics are not a cohort benchmark or clinical performance estimate.

Screenshots are stored with the external demo inputs: dashboard, Reactome, step-5 fishplot, signature control, and CIViC match/mismatch views.
