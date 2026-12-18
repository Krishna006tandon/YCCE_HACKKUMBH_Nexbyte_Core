import React from "react";
import { SBS_TYPES, AF_BINS, VARIANT_TYPES, formatCount, percent } from "../utils/mutationParser";

const sbsColors = ["#386dd6","#7554bb","#0b8c81","#cb872e","#c75c6e","#6076b8"];
const classColors = ["#0b8c81","#386dd6","#7554bb","#cb872e"];
function Empty({ title="Awaiting genomic input", children, symbol="—" }) {
  return <div className="empty"><span className="empty-icon" aria-hidden="true">{symbol}</span><strong>{title}</strong><p>{children}</p></div>;
}
function PanelTitle({title,sub,tag}) {
  return <div className="panel-heading"><div><h2>{title}</h2>{sub&&<p>{sub}</p>}</div>{tag&&<span className="format-tag">{tag}</span>}</div>;
}
function Stat({label,value,description,tone=""}) {
  return <article className={"panel metric "+tone}><span>{label}</span><strong>{value}</strong><p>{description}</p></article>;
}
export function SummaryCards({data}) {
  return <div className="metric-grid">
    <Stat label="Mutation records" value={formatCount(data?.total)} description="Readable rows in scope" tone="highlight"/>
    <Stat label="Chromosomes / contigs" value={formatCount(data?.chromosomes)} description="Represented in input"/>
    <Stat label="Single-base substitutions" value={formatCount(data?.snv)} description="Biallelic canonical substitutions"/>
    <Stat label="Allele fraction available" value={data?percent(data.withVaf,data.total):"—"} description={data?formatCount(data.withVaf)+" records with AF":"Requires read depth or AF"}/>
  </div>;
}

export function Pipeline({data,busy,mlResult,mlBusy,mlError}) {
  const inputStatus = busy ? "Checking" : data ? "Complete" : "Awaiting file";
  const sigStatus = mlBusy
    ? "Running"
    : mlResult
    ? mlResult.cosmic_signatures
      ? "Complete"
      : "No match"
    : mlError
    ? "Failed"
    : "Pending";
  const pathwayStatus = mlBusy
    ? "Running"
    : mlResult
    ? mlResult.matched_genes?.length > 0
      ? "Complete"
      : "0 matched"
    : mlError
    ? "Failed"
    : "Pending";
  const clonalStatus = mlBusy
    ? "Running"
    : mlResult?.clonal_evolution?.nodes
    ? "Complete"
    : mlError
    ? "Failed"
    : "Pending";
  const resistanceStatus = mlBusy
    ? "Running"
    : mlResult?.cisplatin_prediction
    ? "Complete"
    : mlError
    ? "Failed"
    : "Pending";
  const evidenceStatus = mlBusy
    ? "Running"
    : mlResult
    ? mlResult.dbSaved
      ? "Complete"
      : "Ready"
    : mlError
    ? "Failed"
    : "Pending";

  const stages = [
    ["Input inspection", inputStatus],
    ["Signature fitting", sigStatus],
    ["Pathway mapping", pathwayStatus],
    ["Clonal reconstruction", clonalStatus],
    ["Resistance forecasting", resistanceStatus],
    ["Evidence verification", evidenceStatus],
  ];

  const note = mlError
    ? `ML pipeline error: ${mlError}`
    : mlBusy
    ? "Running live FastAPI models (signatures, clonal tree & drug resistance)…"
    : mlResult
    ? `Pipeline complete · ${mlResult.matched_genes?.length || 0} model genes matched · Cisplatin ${mlResult.cisplatin_prediction?.status || "N/A"}${mlResult.dbSaved ? " · Saved to MongoDB" : ""}.`
    : data
    ? "Input inspection complete. Waiting for ML response."
    : "Start with a .maf, .vcf, or .pdf file to run the live pipeline.";

  return <section className="panel pipeline"><PanelTitle title="Analysis workflow" sub="Live status from genomic input to ML findings."/>
    <div className="workflow-list">{stages.map(([name,status],i)=>{
      const isDone = status === "Complete";
      const cls = isDone ? "good" : status === "Running" || status === "Checking" ? "attention" : status === "Failed" ? "attention" : i === 0 ? "attention" : "";
      return <div className={"workflow-row "+(i===0?"first":"")} key={name}>
        <span className={"workflow-node "+(isDone?"done":"")}>{isDone?"✓":String(i+1).padStart(2,"0")}</span>
        <strong>{name}</strong>
        <span className={"stage-status "+cls}>{status}</span>
      </div>;
    })}</div>
    <div className="workflow-note"><span className="status-dot"/> {note}</div>
  </section>;
}

export function SignaturePanel({data,compact=false}) {
  const max=Math.max(1,...SBS_TYPES.map(t=>data?.counts[t]||0));
  return <section className="panel"><PanelTitle title="Substitution spectrum" sub="Six pyrimidine-normalized single-base classes" tag="SBS6"/>
    {data?<div className="spectrum">{SBS_TYPES.map((type,i)=><div className="spectrum-row" key={type}><span className="mono">{type}</span><div className="bar-track"><div style={{width:(data.counts[type]/max*100)+"%",background:sbsColors[i]}}/></div><strong>{formatCount(data.counts[type])}</strong></div>)}</div>:<Empty symbol="▥">Counts are calculated after file inspection.</Empty>}
    <p className="fine-print">Descriptive SBS6 counts, not COSMIC signature weights. SBS96 requires reference sequence context.</p>
    {!compact&&<div className="pending-panel"><strong>Signature fitting</strong><p>SBS96 / indel signature exposures and cosine similarity will appear after the reference matching engine is integrated.</p></div>}
  </section>;
}

export function ChromosomePanel({data,limit=12}) {
  const chr=data?[...data.chromosomeCounts].sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})).slice(0,limit):[];
  const max=Math.max(1,...chr.map(c=>c.count));
  return <section className="panel"><PanelTitle title="Genomic distribution" sub="Mutation records by chromosome or contig" tag={data?data.chromosomes+" represented":"Genome"}/>
    {data?<><div className="chrom-chart" style={{gridTemplateColumns:"repeat("+chr.length+", minmax(0, 1fr))"}}>{chr.map(c=><div key={c.name} title={"Chromosome "+c.name+": "+formatCount(c.count)+" records"} className="chrom-column"><span>{formatCount(c.count)}</span><div className="chrom-bar-space"><div style={{height:(c.count/max*100)+"%"}}/></div><strong>{c.name}</strong></div>)}</div><p className="fine-print">{data.chromosomes>limit?"First "+limit+" contigs in natural order; full distribution in Data readiness.":"Counts are unadjusted for chromosome length or sequencing coverage."}</p></>:<Empty symbol="▥">Chromosome-level distribution will appear here.</Empty>}
  </section>;
}

export function VariantClassPanel({data}) {
  return <section className="panel"><PanelTitle title="Variant composition" sub="Record-level mutation classes"/>
    {data?<><div className="composition-bar" aria-label="Variant class shares">{VARIANT_TYPES.map((t,i)=><div key={t} title={t+": "+data.types[t]} style={{width:(data.types[t]/data.total*100)+"%",background:classColors[i]}}/>)}</div><div className="composition-list">{VARIANT_TYPES.map((t,i)=><div key={t}><span className="color-dot" style={{background:classColors[i]}}/><span>{t}</span><strong>{formatCount(data.types[t])}</strong><small>{percent(data.types[t],data.total)}</small></div>)}</div></>:<Empty>Upload a file to inspect its record classes.</Empty>}
    <p className="fine-print">Multi-allelic and symbolic records are grouped as complex.</p>
  </section>;
}

export function AllelePanel({data}) {
  const max=Math.max(1,...(data?.bins||[]));
  return <section className="panel"><PanelTitle title="Allele fraction distribution" sub={data?.format==="vcf"?"Selected VCF sample; all input rows":"Tumor read fractions where available"} tag={data?formatCount(data.withVaf)+" measured":"AF / VAF"}/>
    {data?.withVaf>0?<><div className="af-chart">{AF_BINS.map((bin,i)=><div key={bin} className="af-column" title={bin+": "+data.bins[i]+" records"}><span>{data.bins[i]}</span><div className="af-bar-space"><div style={{height:(data.bins[i]/max*100)+"%",background:i===0?"#cb872e":"#0b8c81"}}/></div><small>{i*10}</small></div>)}</div><div className="chart-axis-label">Allele fraction (%) · interval start</div><div className="callout"><strong>{formatCount(data.lowVaf)}</strong><span>records below 10% allele fraction</span></div></>:<Empty title={data?"No allele fraction values found":"Awaiting genomic input"} symbol="▥">Read-depth fields or a valid sample AF are required.</Empty>}
    <p className="fine-print">Low allele fraction may arise from multiple factors; it is not proof of a resistant subclone.</p>
  </section>;
}

export function ReadinessPanel({data,hash}) {
  const checks = data?[
    ["Readable rows",data.total,data.total+data.skipped,"Records with required coordinate and allele fields."],
    ["Allele fraction",data.withVaf,data.total,"Read depth or selected sample AF available."],
    ["Gene annotations",data.annotated,data.total,"Hugo_Symbol present in MAF; VCF annotation not parsed."],
    ["Single-base substitutions",data.snv,data.total,"Suitable record classes for six-category spectrum."]
  ]:[];
  return <div className="module-stack">
    <section className="panel"><PanelTitle title="Input quality & completeness" sub="Inspect available fields before downstream modeling" tag={data?"Inspection complete":"Awaiting file"}/>
      {data?<><div className="quality-grid">{checks.map(([name,n,d,desc])=><div className="quality-card" key={name}><div><strong>{name}</strong><span>{percent(n,d)}</span></div><div className="bar-track"><div style={{width:(d?100*n/d:0)+"%"}}/></div><p>{formatCount(n)} / {formatCount(d)} · {desc}</p></div>)}</div><div className="scope-note"><strong>Scope:</strong> {data.scope}. {data.skipped?formatCount(data.skipped)+" malformed or incomplete rows skipped in this scope.":"No unreadable rows detected by basic checks."} {data.outOfScope?formatCount(data.outOfScope)+" rows excluded by sample selection.":""}</div><p className="fine-print">Basic readability is not sequencing QC, somatic validation or proof of clinical suitability.</p></>:<Empty>Inspect a file to check field availability and record completeness.</Empty>}
    </section>
    <div className="two-columns">
      <section className="panel"><PanelTitle title="Input provenance" sub="Reproducible inspection details"/>
        <div className="kv"><span>Format</span><strong>{data?.format.toUpperCase()||"—"}</strong></div><div className="kv"><span>Header columns</span><strong>{formatCount(data?.headerFields)}</strong></div><div className="kv"><span>Sample identifiers</span><strong>{formatCount(data?.samples.length)}</strong></div><div className="kv"><span>Preview limit</span><strong>1,000 records</strong></div>
        <div className="hash-box"><small>SHA-256 file fingerprint</small><code>{hash||"Unavailable until inspection"}</code></div><p className="fine-print">Fingerprint helps reproduce work on the same file. It does not verify biological correctness.</p>
      </section>
      <VariantClassPanel data={data}/>
    </div>
    <section className="panel"><PanelTitle title="Additional data required" sub="Requirements for the scientific analysis modules"/>
      <div className="requirement-grid">{[["Reference genome","SBS96 context and consistent coordinates"],["Tumor purity & copy number","Cancer cell fraction and clonal modeling"],["Relevant longitudinal or multi-region samples","Support for clonal reconstruction and resistance dynamics"],["Drug sensitivity and clinical evidence","Evidence-grounded forecasting and validation"]].map(([t,d])=><div className="requirement" key={t}><strong>{t}</strong><p>{d}</p></div>)}</div>
    </section>
    {data&&<section className="panel"><PanelTitle title="Complete chromosome / contig counts"/><div className="contig-grid">{data.chromosomeCounts.map(c=><div key={c.name}><span>{c.name}</span><strong>{formatCount(c.count)}</strong></div>)}</div></section>}
  </div>;
}

export function PathwayPanel({data, mlResult}) {
  const matched = mlResult?.matched_genes || [];
  return <div className="two-columns">
    <section className="panel"><PanelTitle title="Annotated genes" sub="Most frequent gene labels in the selected input"/>{data?.topGenes.length?<div className="gene-list">{data.topGenes.map(g=><div key={g.name}><span>{g.name}</span><div className="bar-track"><div style={{width:(100*g.count/data.topGenes[0].count)+"%"}}/></div><strong>{g.count}</strong></div>)}</div>:<Empty title="No annotated genes available">A MAF with gene annotations is needed for this view.</Empty>}<p className="fine-print">Frequency is not pathogenicity, gene importance or pathway enrichment.</p></section>
    <section className="panel"><PanelTitle title="Pathway disruption" sub="Live model-feature & Reactome mapping" tag={mlResult?"Live":"Awaiting file"}/>
      {mlResult ? (
        <div style={{ display: "grid", gap: "0.6rem", fontSize: "0.88rem" }}>
          <div className="kv"><span>Matched model genes</span><strong>{matched.length}</strong></div>
          <div className="kv"><span>Matched tissues</span><strong>{mlResult.matched_tissues?.length || 0}</strong></div>
          <div className="kv"><span>Cisplatin status</span><strong>{mlResult.cisplatin_prediction?.status || "—"}</strong></div>
          <div className="pending-panel"><strong>Active genes</strong><p>{matched.length ? matched.join(", ") : "No exact Cisplatin model-feature genes in this file (see Reactome map above & top RF features below)."}</p></div>
        </div>
      ) : (
        <Empty title="Upload a file to analyze pathways">Pathway hits and matched model features appear live after uploading a .maf, .vcf, or .pdf file.</Empty>
      )}
    </section>
  </div>;
}

export function EvolutionPanel({data, clonalEvolution}) {
  return <div className="two-columns">
    <section className="panel">
      <PanelTitle
        title="Clonal evolution summary"
        sub="Ancestry and inferred trunk / branch populations"
        tag={clonalEvolution ? "Live" : "Awaiting file"}
      />
      {clonalEvolution ? (
        <div style={{ display: "grid", gap: "0.6rem", fontSize: "0.88rem" }}>
          <div className="kv"><span>Total nodes (incl. Normal)</span><strong>{clonalEvolution.nodes?.length || 0}</strong></div>
          <div className="kv"><span>Tree depth</span><strong>{clonalEvolution.max_depth ?? "—"}</strong></div>
          <div className="kv"><span>Inference method</span><strong>{clonalEvolution.method === "vaf_pigeonhole_tree" ? "VAF Pigeonhole Tree" : "Gene-inferred (no VAF column)"}</strong></div>
          <div className="kv"><span>Cisplatin resistance</span><strong>{clonalEvolution.cisplatin_status || "—"}</strong></div>
          <div className="pending-panel"><strong>Live diagram rendered below</strong><p>Phylogeny tree and clinical-stage fishplot are dynamically generated from your uploaded file.</p></div>
        </div>
      ) : (
        <Empty title="Awaiting clonal input" symbol="Y">Upload a .maf, .vcf, or .pdf file on Overview to generate the live clonal evolution tree and fishplot.</Empty>
      )}
    </section>
    <AllelePanel data={data}/>
  </div>;
}
export function SimulatorPanel() {
  return <section className="panel"><PanelTitle title="Treatment resistance forecast" sub="Compare modeled clonal populations over treatment scenarios" tag="Pending"/><Empty title="No forecast results available" symbol="↑">The resistance forecasting model must return a validated scenario before a trajectory is displayed.</Empty><div className="metric-grid">{["Initial resistant fraction","Forecast fraction","Relative cell population","Scenario"].map(x=><Stat key={x} label={x} value="—" description="Not calculated"/>)}</div><p className="fine-print">No therapy recommendations or patient-specific forecasts are produced by local inspection.</p></section>;
}
export function BenchmarkPanel() {
  return <section className="panel"><PanelTitle title="Model comparison" sub="Evaluate the network approach against the hotspot baseline" tag="Awaiting evaluation"/>
    <div className="table-scroll"><table className="mutation-table"><thead><tr><th>Measure</th><th>Top-10 hotspot baseline</th><th>Pathway network model</th></tr></thead><tbody>{["AUROC","C-index (where applicable)","Signature cosine similarity"].map(t=><tr key={t}><td>{t}</td><td>Not evaluated</td><td>Not evaluated</td></tr>)}</tbody></table></div>
    <div className="pending-panel"><strong>Signature recovery target ≥ 0.90 cosine similarity</strong><p>Evaluation methodology, held-out results and actual comparisons will be documented in EVAL_REPORT.md.</p></div>
  </section>;
}
export function EvidencePanel() {
  const sources=[["COSMIC","Curated reference mutational signatures","https://cancer.sanger.ac.uk/signatures/"],["CIViC","Cancer variant interpretation evidence","https://civicdb.org/"],["Reactome","Biological pathway knowledgebase","https://reactome.org/"],["STRING","Protein interaction networks","https://string-db.org/"],["DepMap","Cancer dependency research data","https://depmap.org/portal/"],["GDSC","Drug sensitivity research data","https://www.cancerrxgene.org/"]];
  return <section className="panel"><PanelTitle title="Evidence library" sub="Reference resources for downstream analysis"/>
    <div className="source-grid">{sources.map(([name,desc,url])=><a key={name} href={url} target="_blank" rel="noreferrer" className="source-card"><div><strong>{name}</strong><span aria-hidden="true">↗</span></div><p>{desc}</p><small>Open resource</small></a>)}</div>
    <p className="fine-print">These are reference links, not verified evidence attached to a submitted variant. Variant-level evidence retrieval is pending.</p>
  </section>;
}
