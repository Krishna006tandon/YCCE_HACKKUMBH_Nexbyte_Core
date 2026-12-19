import React from "react";
import IndelResult from "./IndelResult";

const MODULES = [
  ["signatures", "Mutational signatures"],
  ["pathways", "Reactome pathways"],
  ["clones", "Candidate clones"],
  ["forecast", "Scenario"],
  ["evidence", "CIViC evidence"],
];

export function buildEngineReport(response) {
  if (!response || !response.result || typeof response.result !== "object") return null;
  return {
    schemaVersion: response.schemaVersion,
    runId: response.runId,
    sampleId: response.sampleId,
    inputSha256: response.inputSha256,
    status: response.status,
    elapsedMs: response.elapsedMs,
    limitations: response.limitations,
    result: response.result,
  };
}

function flatten(value, path, rows) {
  if (Array.isArray(value)) {
    if (!value.length) rows.push([path, "[]"]);
    value.forEach((item, index) => flatten(item, `${path}[${index}]`, rows));
    return;
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value);
    if (!entries.length) rows.push([path, "{}"]);
    entries.forEach(([key, item]) => flatten(item, path ? `${path}.${key}` : key, rows));
    return;
  }
  rows.push([path, value == null ? "" : String(value)]);
}

function csvCell(value) {
  const text = String(value == null ? "" : value);
  const protectedText = /^[\t\r\n ]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${protectedText.replace(/"/g, '""')}"`;
}

export function engineReportCsv(report) {
  const rows = [];
  flatten(report, "response", rows);
  return [["path", "value"], ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

// Adapt the filename convention from the main-branch report exporter to run IDs.
export function reportFilename(report, extension) {
  const run = String(report.runId || "local").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
  return `clonalforecaster-${run}.${extension}`;
}

function download(content, name, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function secureEvidenceUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function Status({ value }) {
  const status = value || "unavailable";
  return <span className={`status-pill ${status}`}>{status}</span>;
}

function ModuleReport({ name, module }) {
  const status = module?.status || "unavailable";
  const weights = [...(module?.weights || [])]
    .filter((item) => Number.isFinite(item.fraction))
    .sort((a, b) => b.fraction - a.fraction)
    .slice(0, 5);
  const items = (module?.items || []).slice(0, 5);
  const nodes = (module?.nodes || []).slice(0, 8);
  const scenarios = module?.scenarios || [];

  return (
    <section className="report-module">
      <div className="report-module-heading">
        <h3>{name}</h3>
        <Status value={status}/>
      </div>
      {(module?.method || module?.sourceVersion) && (
        <p className="report-provenance">
          {[module.method, module.sourceVersion].filter(Boolean).join(" · ")}
        </p>
      )}
      {name === "Mutational signatures" && (
        <>
          <IndelResult result={module.indels}/>
          <p>SBS96 reconstruction cosine: {module.reconstructionCosine == null ? "unavailable" : Number(module.reconstructionCosine).toFixed(4)}</p>
          {weights.length > 0 && <ul>{weights.map((item) => <li key={item.signature}>{item.signature}: {(100 * item.fraction).toFixed(2)}%</li>)}</ul>}
        </>
      )}
      {name === "Reactome pathways" && items.length > 0 && (
        <ul>{items.map((item) => <li key={item.id}>{item.name} · score {Number(item.score).toFixed(3)} · {item.directGenes.join(", ")}</li>)}</ul>
      )}
      {name === "Candidate clones" && nodes.length > 0 && (
        <ul>{nodes.map((node) => <li key={node.id}>{node.label || node.id}: {node.prevalence == null ? "unavailable" : `${(100 * node.prevalence).toFixed(1)}% ${node.prevalenceType}`} · {node.variantCount} variants</li>)}</ul>
      )}
      {name === "Scenario" && scenarios.map((scenario) => (
        <div key={scenario.name}>
          <strong>{scenario.name}</strong>
          <p>{scenario.timepoints.length} modeled steps · {scenario.units || "units not stated"}</p>
          <ul>{(scenario.assumptions || []).map((assumption, index) => <li key={index}>{assumption}</li>)}</ul>
        </div>
      ))}
      {name === "CIViC evidence" && items.length > 0 && (
        <ul>{items.map((item) => {
          const href = secureEvidenceUrl(item.url);
          return <li key={`${item.id}-${item.variant}`}>{item.gene} {item.variant} · {item.disease} · {item.sourceVersion || module.sourceVersion || "source version not stated"}{href && <> · <a href={href} target="_blank" rel="noreferrer">Evidence record</a></>}</li>;
        })}</ul>
      )}
      {(module?.limitations || []).map((limitation, index) => <p className="limitation" key={index}>{limitation}</p>)}
      {status === "unavailable" && !module?.limitations?.length && <p className="fine-print">No module result or limitation was returned.</p>}
    </section>
  );
}

export default function ResearchReport({ response }) {
  const report = buildEngineReport(response);
  if (!report) {
    return <section className="panel report-empty">
      <div className="empty large">
        <strong>No engine response to report</strong>
        <p>Run a local analysis first. Exports remain disabled until a response matches the selected run, sample, and input hash.</p>
      </div>
    </section>;
  }

  return (
    <div className="report-view">
      <div className="report-toolbar no-print">
        <div><strong>Research report</strong><span>Generated from the current local engine response only.</span></div>
        <div className="report-actions">
          <button type="button" className="btn secondary" onClick={() => download(JSON.stringify(report, null, 2) + "\n", reportFilename(report, "json"), "application/json")}>Export JSON</button>
          <button type="button" className="btn secondary" onClick={() => download(engineReportCsv(report), reportFilename(report, "csv"), "text/csv;charset=utf-8")}>Export CSV</button>
          <button type="button" className="btn primary" onClick={() => window.print()}>Print / Save PDF</button>
        </div>
      </div>
      <section className="report-cover">
        <div>
          <span className="section-kicker">CLONALFORECASTER · MED-03</span>
          <h2>Local analysis report</h2>
          <p>Research output, not a diagnosis, treatment recommendation, or clinical prediction.</p>
        </div>
        <Status value={report.status}/>
      </section>
      <section className="report-facts" aria-label="Run provenance">
        <div><span>Sample ID</span><strong>{report.sampleId}</strong></div>
        <div><span>Run ID</span><code>{report.runId}</code></div>
        <div className="report-hash"><span>Input SHA-256</span><code>{report.inputSha256}</code></div>
        <div><span>Engine time</span><strong>{report.elapsedMs} ms</strong></div>
      </section>
      <section className="report-section">
        <div className="report-section-title"><div><span className="section-kicker">MEASURED OUTPUTS</span><h2>Module results and provenance</h2></div><span className="report-schema">Schema {report.schemaVersion}</span></div>
        <div className="report-module-grid">
          {MODULES.map(([key, title]) => <ModuleReport key={key} name={title} module={report.result[key]}/>)}
        </div>
      </section>
      <section className="report-section">
        <div className="report-section-title"><div><span className="section-kicker">LIMITATIONS</span><h2>Interpret with care</h2></div></div>
        {report.limitations?.length
          ? <ul className="report-limitations">{report.limitations.map((item, index) => <li key={index}>{item}</li>)}</ul>
          : <p className="fine-print">No top-level limitations were returned; review each module's status and limitations above.</p>}
        <p className="report-disclaimer">Research use only. Missing or unavailable evidence is not evidence of absence. Candidate ancestry and simulated relative fractions are not observed clinical outcomes.</p>
      </section>
    </div>
  );
}
