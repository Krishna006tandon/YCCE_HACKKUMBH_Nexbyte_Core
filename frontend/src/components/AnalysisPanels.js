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
  const moduleStatus=(name)=>mlBusy?"Running":mlResult?.result?.[name]?.status|| (mlError?"Error":"Awaiting run");
  const stages = [
    ["Input inspection", busy ? "Inspecting" : data ? "Available" : "Awaiting file"],
    ["SBS96 / COSMIC fit", moduleStatus("signatures")],
    ["Reactome mapping", moduleStatus("pathways")],
    ["Candidate clone clusters", moduleStatus("clones")],
    ["User-defined scenario", moduleStatus("forecast")],
    ["Exact CIViC evidence", moduleStatus("evidence")],
  ];

  const note = mlError
    ? `Local engine error: ${mlError}`
    : mlBusy
    ? "Running local research analysis; uploads are sent only to the loopback API."
    : mlResult
    ? `Engine response ${mlResult.status} · ${mlResult.result.inspection.variantCount} variants · SHA-256 verified for this file and sample.`
    : data
    ? "Local inspection is available. Run the research engine for computed, partial, or unavailable module results."
    : "Choose a .maf or .vcf file. PDF and remote analysis are disabled.";

  return <section className="panel pipeline" aria-busy={busy||mlBusy}><PanelTitle title="Analysis workflow" sub="Live status from genomic input to local research modules."/>
    <div className="workflow-list">{stages.map(([name,status],i)=>{
      const isDone = status === "computed" || status === "Available";
      const cls = isDone ? "good" : status === "Running" || status === "Inspecting" || status === "partial" ? "attention" : status === "Error" ? "error" : status === "unavailable" ? "unavailable" : i === 0 ? "attention" : "";
      return <div className={"workflow-row "+(i===0?"first":"")} key={name}>
        <span className={"workflow-node "+(isDone?"done":"")}>{isDone?"✓":String(i+1).padStart(2,"0")}</span>
        <strong>{name}</strong>
        <span className={"stage-status "+cls}>{status}</span>
      </div>;
    })}</div>
    <div className="workflow-note" role={mlError?"alert":"status"} aria-live={mlError?"assertive":"polite"}><span className="status-dot"/> {note}</div>
  </section>;
}

export function SignaturePanel({data,signature,compact=false}) {
  const max=Math.max(1,...SBS_TYPES.map(t=>data?.counts[t]||0));
  const max96=Math.max(1,...(signature?.sbs96||[]).map(row=>row.count));
  return <section className="panel"><PanelTitle title="Substitution spectrum" sub="Six pyrimidine-normalized single-base classes" tag="SBS6"/>
    {data?<div className="spectrum">{SBS_TYPES.map((type,i)=><div className="spectrum-row" key={type}><span className="mono">{type}</span><div className="bar-track"><div style={{width:(data.counts[type]/max*100)+"%",background:sbsColors[i]}}/></div><strong>{formatCount(data.counts[type])}</strong></div>)}</div>:<Empty symbol="▥">Counts are calculated after file inspection.</Empty>}
    <p className="fine-print">Descriptive SBS6 counts, not COSMIC signature weights. SBS96 requires reference sequence context.</p>
    {signature&&<div className="research-result">
      <div className="result-status"><strong>SBS96 refitting</strong><span className={"status-pill "+signature.status}>{signature.status}</span></div>
      {signature.method&&<p className="fine-print">{signature.method} · {signature.sourceVersion}</p>}
      {signature.sbs96?.length>0&&<><h3>Observed SBS96 channel counts</h3><div className="sbs96-grid">{signature.sbs96.map(row=><div key={row.channel} title={`${row.channel}: ${row.count}`}><span>{row.channel}</span><i style={{height:`${Math.max(2,100*row.count/max96)}%`}}/><strong>{row.count}</strong></div>)}</div></>}
      {signature.weights?.length>0&&<><h3>Fitted COSMIC weights</h3><div className="weight-list">{[...signature.weights].sort((a,b)=>b.fraction-a.fraction).map(row=><div key={row.signature}><span>{row.signature}</span><div className="bar-track"><div style={{width:`${100*row.fraction}%`}}/></div><strong>{(100*row.fraction).toFixed(1)}%</strong></div>)}</div></>}
      <p className="fine-print">Reconstruction cosine: {signature.reconstructionCosine==null?"unavailable":Number(signature.reconstructionCosine).toFixed(4)}. This measures spectrum reconstruction, not known-weight recovery.</p>
      {[...(signature.limitations||[]),...(signature.indels?.limitations||[])].map((item,index)=><p className="limitation" key={index}>{item}</p>)}
    </div>}
    {!signature&&!compact&&<div className="pending-panel"><strong>No engine result</strong><p>Inspect a file and run the local engine. A missing compatible reference remains explicitly unavailable.</p></div>}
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

function safeExternalUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function PathwayGraph({result}) {
  const pathways=(result?.items||[]).slice(0,8);
  const pathwayIds=new Set(pathways.map(item=>item.id));
  const edges=(result?.edges||[]).filter(edge=>pathwayIds.has(edge.target));
  const geneDegrees=new Map();
  edges.forEach(edge=>geneDegrees.set(edge.source,(geneDegrees.get(edge.source)||0)+1));
  const genes=[...geneDegrees.entries()]
    .sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))
    .slice(0,12)
    .map(([gene])=>gene);
  const geneIds=new Set(genes);
  const visibleEdges=edges.filter(edge=>geneIds.has(edge.source));
  if(!pathways.length||!genes.length) {
    return <Empty title="Reactome graph unavailable">No API-returned gene-to-pathway edges are available for this result.</Empty>;
  }
  const width=920;
  const height=Math.max(310,Math.max(genes.length,pathways.length)*42+70);
  const rowY=(index,count)=>42+index*(height-84)/Math.max(1,count-1);
  const geneY=new Map(genes.map((gene,index)=>[gene,rowY(index,genes.length)]));
  const pathwayY=new Map(pathways.map((item,index)=>[item.id,rowY(index,pathways.length)]));
  const directGenes=new Set(pathways.flatMap(item=>item.directGenes||[]));

  return <div className="pathway-graph-wrap">
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Reactome gene-to-pathway membership graph">
      <title>API-returned Reactome gene-pathway membership graph</title>
      <text x="36" y="24" className="graph-column-label">INPUT GENES</text>
      <text x="640" y="24" className="graph-column-label">RANKED REACTOME PATHWAYS</text>
      {visibleEdges.map((edge,index)=>{
        const weight=Number(edge.weight);
        const strokeWidth=Number.isFinite(weight)?Math.max(1,Math.min(4,1+weight*12)):1;
        return <line key={`${edge.source}-${edge.target}-${index}`} x1="210" y1={geneY.get(edge.source)} x2="620" y2={pathwayY.get(edge.target)} stroke="#83aaa7" strokeWidth={strokeWidth} opacity="0.55"><title>{edge.source} → {edge.target} · normalized membership weight {Number.isFinite(weight)?weight.toFixed(4):"unavailable"}</title></line>;
      })}
      {genes.map(gene=><g key={gene}>
        <circle className={directGenes.has(gene)?"graph-gene direct":"graph-gene propagated"} cx="205" cy={geneY.get(gene)} r="5"/>
        <text x="188" y={geneY.get(gene)+4} textAnchor="end" className="graph-gene-label">{gene}</text>
      </g>)}
      {pathways.map(item=>{
        const y=pathwayY.get(item.id);
        const score=Number(item.score);
        return <g key={item.id}>
          <rect x="620" y={y-15} width="12" height="30" rx="4" className="graph-pathway-node"/>
          <text x="646" y={y+4} className="graph-pathway-label">{item.name.length>42?`${item.name.slice(0,39)}…`:item.name}</text>
          <text x="890" y={y+4} textAnchor="end" className="graph-score">{Number.isFinite(score)?score.toFixed(3):"—"}</text>
          <title>{item.name} · normalized score {Number.isFinite(score)?score.toFixed(4):"unavailable"}</title>
        </g>;
      })}
    </svg>
    <div className="graph-legend"><span><i className="legend-gene direct"/>Direct input gene</span><span><i className="legend-gene propagated"/>Propagated membership gene</span><span><i className="legend-edge"/>Reactome membership edge</span></div>
    <p className="fine-print">Graph shows up to 12 genes and the first 8 ranked pathways from this engine response. Edges encode Reactome membership, not protein interaction or causality.</p>
  </div>;
}

export function PathwayPanel({data,result,compact=false}) {
  const items=result?.items||[];
  const graphSection=<section className="panel"><PanelTitle title="Gene-to-pathway graph" sub="Only gene-pathway edges returned by the local Reactome engine" tag={result?.status||"Awaiting run"}/>
      {!result||result.status==="unavailable"
        ?<Empty title="Pathway result unavailable">{(result?.limitations||["Run the local engine on an input with gene annotations."]).join(" ")}</Empty>
        :<PathwayGraph result={result}/>}
      {(result?.limitations||[]).map((item,index)=><p className="limitation" key={index}>{item}</p>)}
    </section>;
  if(compact) return graphSection;
  return <div className="module-stack">
    {graphSection}
    <div className="two-columns">
      <section className="panel"><PanelTitle title="Annotated input genes" sub="Most frequent gene labels in the selected input"/>
        {data?.topGenes.length?<div className="gene-list">{data.topGenes.map(g=><div key={g.name}><span>{g.name}</span><div className="bar-track"><div style={{width:(100*g.count/data.topGenes[0].count)+"%"}}/></div><strong>{g.count}</strong></div>)}</div>:<Empty title="No annotated genes available">A MAF with gene annotations is needed for this view.</Empty>}
        <p className="fine-print">Frequency is not pathogenicity, gene importance, or pathway enrichment.</p>
      </section>
      <section className="panel"><PanelTitle title="Ranked Reactome membership" sub="Degree-normalized propagation scores"/>
        {items.length?<div className="pathway-list">{items.map(item=>{
          const href=safeExternalUrl(item.evidenceUrl);
          const score=Number(item.score);
          return <article className="pathway-item" key={item.id}>
            <div className="result-status"><strong>{item.name}</strong><span>{Number.isFinite(score)?score.toFixed(3):"—"}</span></div>
            <div className="bar-track"><div style={{width:`${Math.max(0,Math.min(100,100*(Number.isFinite(score)?score:0)))}%`}}/></div>
            <p><strong>Direct input genes:</strong> {(item.directGenes||[]).join(", ")||"None"}</p>
            <p><strong>Propagated membership genes:</strong> {(item.networkGenes||[]).join(", ")||"None"}</p>
            {href&&<a href={href} target="_blank" rel="noreferrer">Reactome source ↗</a>}
          </article>;
        })}</div>:<Empty title="No ranked pathways returned">The engine did not return pathway items for this run.</Empty>}
      </section>
    </div>
  </div>;
}

export function EvolutionPanel({data,result}) {
  return <div className="two-columns"><section className="panel"><PanelTitle title="Candidate clonal clusters" sub="Measured fractions, uncertainty, and explicit ancestry caveats" tag={result?.status||"Awaiting run"}/>
    {!result||result.status==="unavailable"?<Empty title="Clone inference unavailable" symbol="Y">{(result?.limitations||["Read-count or VAF input is required."]).join(" ")}</Empty>:<>
      <div className="clone-list">{result.nodes.map(node=><article className="clone-item" key={node.id}><div className="result-status"><strong>{node.label}</strong><span>{node.prevalenceType==="ccf"?"CCF":"VAF proxy"} · {(100*node.prevalence).toFixed(1)}%</span></div>
        <p>{node.variantCount} variants · genes: {node.genes.join(", ")||"unannotated"} · interval {(100*node.intervalLow).toFixed(1)}–{(100*node.intervalHigh).toFixed(1)}%</p>
        {node.parentId&&<small>Candidate parent: {node.parentId} (hypothesis, not proven ancestry)</small>}
      </article>)}</div>
      {(result.limitations||[]).map((item,index)=><p className="limitation" key={index}>{item}</p>)}
    </>}
  </section><AllelePanel data={data}/></div>;
}
export function SimulatorPanel({clones,forecast,selectionFactors,onFactorChange,onRun,busy}) {
  const nodes=clones?.nodes||[];
  return <section className="panel"><PanelTitle title="Relative-selection scenario" sub="User-defined hypothetical selection factors over arbitrary steps" tag={forecast?.status||"Awaiting assumptions"}/>
    {clones?.status==="unavailable"||!nodes.length?<Empty title="Scenario unavailable" symbol="↑">A measured clone cluster result is required. No drug ranking or outcome is inferred.</Empty>:<>
      <div className="scenario-factors"><p>Enter a relative selection factor per clone. Unspecified clones stay at 1.0; values are not drug effects.</p>
        {nodes.map(node=><label key={node.id}>{node.label} ({node.id})
          <input type="number" min="0.01" max="10" step="0.05" placeholder="1.0 baseline" value={selectionFactors[node.id]??""} onChange={(e)=>onFactorChange(node.id,e.target.value)}/>
        </label>)}
        <button type="button" className="btn primary" disabled={busy||!Object.keys(selectionFactors).length} onClick={onRun}>Run hypothetical scenario</button>
      </div>
      {forecast?.status==="unavailable"?<p className="limitation">{forecast.limitations.join(" ")}</p>:forecast?.scenarios?.map(scenario=><div className="scenario-result" key={scenario.name}>
        <strong>{scenario.name}</strong><span>Simulated · not observed clinical progression · relative fractions</span>
        <div className="scenario-table"><div><strong>Clone</strong>{scenario.timepoints.map(t=><strong key={t}>Step {t}</strong>)}</div>
          {scenario.series.map(row=><div key={row.cloneId}><strong>{row.cloneId}</strong>{row.values.map((value,index)=><span key={index}>{(100*value).toFixed(1)}%</span>)}</div>)}
        </div>
        {scenario.assumptions.map((item,index)=><p className="fine-print" key={index}>{item}</p>)}
      </div>)}
      {(forecast?.limitations||[]).map((item,index)=><p className="limitation" key={index}>{item}</p>)}
    </>}
    <p className="fine-print">Simulations are deterministic illustrations of explicit user assumptions, not clinical predictions or treatment recommendations.</p>
  </section>;
}
export function BenchmarkPanel() {
  return <div className="module-stack">
    <section className="panel">
      <PanelTitle title="Synthetic signature recovery" sub="Held-out synthetic VCF benchmark; not patient or cohort evidence" tag="24 synthetic VCFs"/>
      <div className="metric-grid benchmark-metrics">
        <Stat label="Known-weight cosine · mean" value="0.99028" description="Median 0.99947 · minimum 0.86600"/>
        <Stat label="At least 0.90" value="23 / 24" description="95.83% of held-out synthetic inputs"/>
        <Stat label="Reconstruction cosine · mean" value="0.99107" description="Spectrum reconstruction, not weight recovery"/>
      </div>
      <p className="fine-print">Synthetic mixtures used independent known weights and a separate development split. These software-recovery measurements do not establish clinical or cohort performance.</p>
    </section>
    <section className="panel">
      <PanelTitle title="Exploratory TCGA BRCA feature-table evaluation" sub="Patient-disjoint ductal-versus-lobular histology split; endpoint approval is unconfirmed" tag="Exploratory only"/>
      <div className="table-scroll"><table className="mutation-table">
        <thead><tr><th>Held-out feature set</th><th>AUROC</th><th>Delta vs. baseline</th></tr></thead>
        <tbody>
          <tr><td>Team-defined 10-gene baseline</td><td>0.75625</td><td>0</td></tr>
          <tr><td>COSMIC signature features only</td><td>0.64750</td><td>−0.10875</td></tr>
          <tr><td>Reactome pathway features only</td><td>0.54750</td><td>−0.20875</td></tr>
          <tr><td>Signature + Reactome features</td><td>0.66000</td><td>−0.09625</td></tr>
        </tbody>
      </table></div>
      <div className="quality-grid evaluation-details">
        <div className="quality-card"><strong>Matched labels</strong><p>250 samples · 199 ductal / 51 lobular</p></div>
        <div className="quality-card"><strong>Held-out patients</strong><p>50 samples · 40 ductal / 10 lobular</p></div>
        <div className="quality-card"><strong>Sample ID join</strong><p>275 / 275 matrix columns matched study samples</p></div>
        <div className="quality-card"><strong>Matrix provenance</strong><p>Build and territory unresolved; 0 / 275 per-sample totals matched public GRCh37 SNP rows</p></div>
      </div>
      <p className="limitation"><strong>No positive lift:</strong> combined features were 0.09625 AUROC below the baseline on this exploratory holdout.</p>
      <p className="fine-print">Seed 20261219; patient-disjoint 60/20/20 split (train 150, development 50, held-out 50). Signature penalty and model selection used development data; top-20 Reactome pathways were selected on training data. The baseline uses TP53, KRAS, NRAS, BRAF, PIK3CA, EGFR, PTEN, APC, ERBB2, and MYC. Matrix provenance is unresolved; this is not a validated predictive-lift gate or clinical result.</p>
    </section>
  </div>;
}
export function EvidencePanel({result,diseaseContext}) {
  const sources=[["CIViC","Official nightly clinical evidence summaries","https://civicdb.org/downloads/nightly/"],["COSMIC","Curated reference mutational signatures","https://cancer.sanger.ac.uk/signatures/"],["Reactome","Biological pathway knowledgebase","https://reactome.org/"]];
  return <section className="panel"><PanelTitle title="Evidence library" sub="Reference resources for downstream analysis"/>
    {result&&<div className="research-result"><div className="result-status"><strong>Exact CIViC evidence match</strong><span className={"status-pill "+result.status}>{result.status}</span></div>
      <p className="fine-print">Disease context: {diseaseContext||"not provided"} · {result.sourceVersion||"No local CIViC reference"}</p>
      {result.items?.length?result.items.map(item=>{
        const href=safeExternalUrl(item.url);
        return <article className="evidence-item" key={`${item.id}-${item.variant}`}><div className="result-status"><strong>{item.gene} {item.variant}</strong><span>CIViC {item.id} · Level {item.evidenceLevel||"not stated"}</span></div>
          <p><strong>Disease:</strong> {item.disease} · <strong>Direction:</strong> {item.direction||"not stated"} · <strong>Therapy in record:</strong> {item.drug||"none stated"}</p>
          <p>{item.description}</p>{href&&<a href={href} target="_blank" rel="noreferrer">Open exact evidence record ↗</a>}
        </article>;
      }):<Empty title={result.status==="unavailable"?"Evidence unavailable":"No exact match; evidence unknown"}>{(result.limitations||[]).join(" ")}</Empty>}
      {(result.limitations||[]).map((item,index)=><p className="limitation" key={index}>{item}</p>)}
    </div>}
    <div className="source-grid">{sources.map(([name,desc,url])=><a key={name} href={url} target="_blank" rel="noreferrer" className="source-card"><div><strong>{name}</strong><span aria-hidden="true">↗</span></div><p>{desc}</p><small>Open resource</small></a>)}</div>
    <p className="fine-print">Only exact single-variant profile + disease matches are displayed. No match is unknown evidence, not proof of no evidence. Research use only.</p>
  </section>;
}
