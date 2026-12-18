import React from "react";
import { SBS_TYPES } from "../utils/mutationParser";

const COLORS = ["#56b4e9", "#b79bf7", "#2dd4bf", "#fbbf24", "#fb7185", "#93c5fd"];

export function SummaryCards({ data }) {
  const items = [
    ["Mutation records", data?.total, "Readable input rows"],
    ["Single-base substitutions", data?.snv, "Simple A/C/G/T changes"],
    ["Distinct genes", data?.genes, "When annotated in MAF"],
    ["Allele fraction available", data?.withVaf, "Records with measured values"],
  ];
  return <div className="metric-grid">{items.map(([name, value, description]) =>
    <article className="panel metric" key={name}>
      <span>{name}</span><strong>{value == null ? "—" : value.toLocaleString()}</strong><p>{description}</p>
    </article>)}</div>;
}

export function SignaturePanel({ data, compact = false }) {
  const max = Math.max(1, ...SBS_TYPES.map((type) => data?.counts[type] || 0));
  return <section className="panel">
    <div className="panel-heading"><div><h2>Mutation spectrum</h2><p>Six single-base substitution classes from the input</p></div><span className="tag">SBS6</span></div>
    {!data ? <div className="empty-state"><strong>Awaiting genomic data</strong><p>Upload a file to view the substitution distribution.</p></div> :
      <div className="spectrum">{SBS_TYPES.map((type, i) => <div className="spectrum-row" key={type}>
        <span>{type}</span><div className="spectrum-track"><div style={{width: (data.counts[type] / max * 100) + "%", background: COLORS[i]}} /></div><strong>{data.counts[type]}</strong>
      </div>)}</div>}
    <p className="help-line">{data ? `${data.snv} single-base records • ${data.total - data.snv} other records.` : "SBS6 counts are not mutational signature assignments."} Full SBS96 and indel signature fitting require a reference genome and backend.</p>
    {!compact && <div className="pending-panel"><strong>SBS96 &amp; indel signature recovery</strong><p>Awaiting signature fitting, COSMIC reference matching and appropriate validation.</p><span className="status pending">Not calculated</span></div>}
  </section>;
}

export function Pipeline({ data, busy }) {
  return <section className="panel">
    <div className="panel-heading"><div><h2>Analysis pipeline</h2><p>Track the status of research modules</p></div></div>
    {[
      ["File inspection", busy ? "Checking" : data ? "Complete" : "Waiting"],
      ["Signature recovery", "Backend pending"],
      ["Pathway network", "Backend pending"],
      ["Clonal reconstruction", "Backend pending"],
      ["Resistance forecast", "Backend pending"],
      ["Evidence verification", "Backend pending"]
    ].map(([title, status], i) => <div className="pipeline-row" key={title}>
      <span className={"step " + (i === 0 && data ? "complete" : "")}>{i + 1}</span>
      <strong>{title}</strong><span className={"pipeline-status " + (status === "Complete" ? "green" : "")}>{status}</span>
    </div>)}
    <p className="help-line">Scientific predictions will appear after backend integration.</p>
  </section>;
}

export function EvolutionPanel({ data }) {
  return <div className="content-grid">
    <section className="panel">
      <div className="panel-heading">
        <div><h2>Clonal evolution tree</h2><p>Reconstruct clonal populations and their ancestry.</p></div>
        <span className="status pending">Backend pending</span>
      </div>
      <div className="empty-state">
        <strong>{data ? "Clonal reconstruction not available" : "Awaiting genomic data"}</strong>
        <p>{data ? "The tree will appear when the clonal inference backend returns a result." : "Upload and inspect a MAF or VCF file on the Overview page."}</p>
      </div>
      <div className="pending-panel"><strong>Required inputs</strong><p>Tumor purity, copy-number information, sequencing coverage and a validated clonal inference model.</p></div>
    </section>
    <section className="panel">
      <h2>Clonal data readiness</h2><p className="muted mt-2">Allele fractions from the uploaded file.</p>
      <div className="split-stat"><span>Records with allele fraction</span><strong>{data?.withVaf ?? "—"}</strong></div>
      <div className="split-stat"><span>Allele fraction below 10%</span><strong>{data?.lowVaf ?? "—"}</strong></div>
      <p className="help-line">Low allele fraction alone cannot establish clonal ancestry or drug resistance.</p>
    </section>
  </div>;
}

export function SimulatorPanel() {
  return <section className="panel">
    <div className="panel-heading">
      <div><h2>Therapy-rotation simulator</h2><p>View modeled clonal population trends under treatment scenarios.</p></div>
      <span className="status pending">Backend pending</span>
    </div>
    <div className="empty-state">
      <strong>No simulation results available</strong>
      <p>Connect the resistance forecasting engine to enable therapy controls and the population graph.</p>
    </div>
    <div className="metric-grid">
      {["Initial resistant fraction", "Forecast resistant fraction", "Relative tumor population", "Scenario"].map((label) => <article key={label} className="panel metric"><span>{label}</span><strong>—</strong><p>Not calculated</p></article>)}
    </div>
    <p className="help-line">No patient-specific forecasts or treatment recommendations are generated without a validated backend model.</p>
  </section>;
}

export function BenchmarkPanel() {
  return <section className="panel">
    <div className="panel-heading"><div><h2>Baseline comparison</h2><p>Model evaluation framework for the hackathon.</p></div><span className="status pending">Awaiting evaluation</span></div>
    <div className="table-scroll"><table className="mutation-table"><thead><tr><th>Metric</th><th>Top-10 hotspot baseline</th><th>Network model</th></tr></thead><tbody>{["AUROC","C-index (if appropriate)","Signature cosine similarity"].map((v) => <tr key={v}><td>{v}</td><td>Not evaluated</td><td>Not evaluated</td></tr>)}</tbody></table></div>
    <div className="pending-panel"><strong>Signature recovery target: cosine ≥ 0.90</strong><p>Record benchmark scores, test split, methodology and actual results in EVAL_REPORT.md after model evaluation. No validation scores are generated by this frontend.</p></div>
  </section>;
}

export function EvidencePanel() {
  const sources = [
    ["COSMIC Mutational Signatures","Reference mutation signatures","https://cancer.sanger.ac.uk/signatures/"],
    ["CIViC","Curated variant interpretation evidence","https://civicdb.org/"],
    ["Reactome","Biological pathway reference","https://reactome.org/"],
    ["DepMap","Cancer dependency and cell-line research","https://depmap.org/portal/"],
    ["GDSC","Drug sensitivity research data","https://www.cancerrxgene.org/"]
  ];
  return <section className="panel"><div className="panel-heading"><div><h2>Grounded evidence</h2><p>Reference sources for future evidence retrieval.</p></div><span className="status pending">Not verified</span></div>
    {sources.map(([name,description,url]) => <a key={name} className="source-row" href={url} target="_blank" rel="noreferrer"><div><strong>{name}</strong><p>{description}</p></div><span>Visit source ↗</span></a>)}
    <p className="help-line">Resource links are not evidence for a specific uploaded mutation. Variant-level evidence and drug claims must be verified by the backend.</p>
  </section>;
}

export function PathwayPanel({ data }) {
  return <section className="panel"><div className="panel-heading"><div><h2>Biological pathway analysis</h2><p>Map mutated genes to biological processes and interaction networks.</p></div><span className="status pending">Backend pending</span></div>
    <div className="split-stat"><span>Distinct annotated input genes</span><strong>{data?.genes ?? "—"}</strong></div>
    <div className="empty-state"><strong>Pathway scores are not available yet</strong><p>Connect the pathway annotation and network model to generate verified pathway results.</p></div>
  </section>;
}
