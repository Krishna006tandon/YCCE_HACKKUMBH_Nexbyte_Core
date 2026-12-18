# Recovery interface contract v1
Both Copilots must follow this before implementation. All values are JSON finite numbers/strings, no NaN/Infinity; missing data null, module status unavailable, and actionable limitations. APIs bind to loopback. No DB, no outbound HTTP, no logging uploaded content. Not a clinical product.

## API
POST http://127.0.0.1:8000/api/analyze, multipart: file (original .maf/.vcf, <=25 MiB), runId, sampleId (selected, explicit for multiple), optional genomeBuild (GRCh37/GRCh38, confirmed from metadata), optional purity (0,1], optional territory (exome/genome, declared; unknown blocks fit if incompatible), optional copyNumberFile (document schema). CORS exact localhost:3000 and 127.0.0.1:3000. GET /health returns readiness per reference, not clinical success. Use no-store. Reject bad input 400/413/415. Valid file with partial refs missing can return 200 partial with available modules independently. Browser validates runId, sampleId and SHA256 of original bytes before rendering; discard prior responses on selection/replacement. No raw bytes saved by default.
Response contract:
```json
{
  "schemaVersion":"1.0",
  "runId":"random-client-id",
  "sampleId":"selected-sample",
  "inputSha256":"64 lower-case hex",
  "status":"partial",
  "elapsedMs":0,
  "limitations":[],
  "result":{
    "inspection":{"format":"maf","variantCount":0,"sbsCount":0,"indelCount":0,"warnings":[]},
    "signatures":{"status":"unavailable","method":null,"sourceVersion":null,"limitations":[],"sbs96":[],"weights":[],"reconstructionCosine":null,"indels":{"status":"unavailable","counts":[],"weights":[],"limitations":[]}},
    "pathways":{"status":"unavailable","method":null,"sourceVersion":null,"limitations":[],"items":[],"edges":[]},
    "clones":{"status":"unavailable","method":null,"limitations":[],"nodes":[],"variantAssignments":[]},
    "forecast":{"status":"unavailable","method":null,"limitations":[],"assumptions":[],"scenarios":[]},
    "evidence":{"status":"unavailable","sourceVersion":null,"limitations":[],"items":[]}
  }
}
```
Example is a shape only, not a demo result. Module status: computed, partial, unavailable. Top-level status success only when required modules computed with necessary references; partial otherwise; error for invalid file. error field on error responses, result null. Modules report actual source versions and assumptions. Empty results are not evidence of absence if reference unavailable.
- signatures.sbs96[] {channel,count}; weights[] {signature,fraction,estimatedCount}; reconstructionCosine compares observed spectrum to fitted spectrum, NOT true-weight score. Indel counts/weights use official ID channels, not binary insertion/deletion approximation.
- pathways.items[] {id,name,score,directGenes,networkGenes,evidenceUrl}; edges[] {source,target,weight,sourceVersion}. No causal claim from association score.
- clones.nodes[] {id,parentId,label,prevalence,prevalenceType,variantCount,genes,intervalLow,intervalHigh,limitations}; prevalence fraction 0..1 or null; prevalenceType "ccf" or "vaf_proxy"; highest cluster is candidate trunk, graph hypothesis, not identified ancestry. Assignments {variantId,cloneId}. No resistance flag merely from VAF.
- forecast.scenarios[] {name,timepoints:[number],series:[{cloneId,values:[number]}],units:"relative_fraction",assumptions:[string]}; values normalize to 1 across exclusive populations, no zero/negative/NaN, time is arbitrary modeled steps. No treatment recommendation, no patient outcome. Named drugs only if matched exact evidence and parameter provenance, otherwise generic user-defined differential selection.
- evidence.items[] {id,source,sourceVersion,gene,variant,disease,drug,direction,evidenceLevel,description,url,cloneId}; only exact/curated supported matches; mismatch/unknown abstain. Pathway/signature etiology links separate from drug claims.

## Internal function boundaries (all data local)
A implements engine.ingest.parse_input(raw_bytes, filename, sample_id, genome_build=None, optional_copy_number=None) -> dict with sampleId, genomeBuild, variants and QC. Each variant dict: id (stable sample-local locus REF/ALT), chrom, pos (1-based), ref, alt, gene, proteinChange, consequence, context (validated sequence or null), vaf, altCount, depth, totalCopyNumber, multiplicity, filter. Values optional except locus + alleles. No fabricated values; MAF '-' normalized using reference when needed. VCF select tumor sample and allele index, genotype when present, allele-specific AD/AF; INFO AF is not automatically tumor VAF. Multiple records never share sample state. Deduplicate or error transparently. MAF selected sample, exact header names and aliases; context odd length centered on reference (3 or 11 supported); if absent fetch local matching indexed reference. No guessed sequence/build. Validate reference mismatch; count skipped records.
A implements signatures.analyze(variants, config), pathways.analyze(variants, config) -> corresponding module dict. config holds genomeBuild, territory, dataDir, purity.
B implements clones.analyze(variants, config), evidence.analyze(variants, clone_result, config), forecast.analyze(clone_result, evidence_result, config) -> corresponding module dict. Functions callable without server; graceful absence of inputs.
A owns orchestrator and shared CLI: python -m engine.cli analyze --input <file> --sample <sample> --build GRCh37 --out <private-output.json>; benchmark commands in DATA_AND_EVAL.
B owns frontend: local inspection still works offline if engine unavailable. Display result modules with status, provenance, limits. Signature chart and weights separate, pathway score/network, tree + interactive scenario, matching evidence, benchmark table from actual evaluation artifact only. Never show placeholder as computed. Disable PDF and old drug rankings. All patient files kept local.

## Integration checks
- MAF and VCF same synthetic contexts yield same 96 bins; reverse-complement parity; multi sample isolation; malformed fields; unknown build/context.
- API tests valid computed/partial, missing refs, file size, unsupported formats; stale response on file/sample replacement.
- No-VAF -> no fabricated clones; low-VAF cluster not inherently resistant; CCF constraints and scenario normalization.
- No exact evidence -> no named-drug claim. No live network/pickle.
