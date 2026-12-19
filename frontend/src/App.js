import React, { useEffect, useState } from "react";
import FileUploader from "./components/FileUploader";
import MutationTable from "./components/MutationTable";
import PdfReportPanel from "./components/PdfReportPanel";
import ClonalPlots from "./components/ClonalPlots";
import CosmicSimilarityPanel from "./components/CosmicSimilarityPanel";
import { LiveBenchmarkPanel, LiveTherapySimulatorPanel, LiveEvidencePanel, LiveHistoryPanel, LiveManualDrugPanel } from "./components/RubricPanels";
import PathwayNetworkGraph from "./components/PathwayNetworkGraph";
import { analyzeUploadedFile } from "./api";
import { SummaryCards, Pipeline, SignaturePanel, ChromosomePanel, VariantClassPanel, AllelePanel, ReadinessPanel, PathwayPanel, EvolutionPanel, SimulatorPanel, BenchmarkPanel, EvidencePanel } from "./components/AnalysisPanels";
import { MAX_FILE_SIZE, fileFormat, parseMutationText, fingerprint, exportInspection } from "./utils/mutationParser";
import { exportReportPdf } from "./utils/exportReport";

const groups = [
  { label: "DATA WORKSPACE", items: [["overview", "▦", "Overview"], ["readiness", "✓", "Data readiness"], ["variants", "≡", "Variant explorer"]] },
  { label: "RESEARCH MODULES", items: [["signatures", "▥", "Mutational signatures"], ["pathways", "◇", "Pathway analysis"], ["evolution", "Y", "Clonal evolution"], ["simulator", "↑", "Resistance forecast"], ["benchmark", "⇄", "Model benchmark"], ["evidence", "▤", "Evidence library"], ["history", "◷", "Run history"]] }
];
const descriptions = {
  overview: "Inspect genomic alterations and prepare the input for downstream cancer research.",
  readiness: "Understand the completeness and provenance of the submitted data.",
  variants: "Filter, sort and review individual records in the input preview.",
  signatures: "Examine substitution spectra and prepare for mutational signature fitting.",
  pathways: "Review annotated genes and prepare for biological network analysis.",
  evolution: "Review allele fractions and prepare for clonal inference.",
  simulator: "Explore the status of treatment resistance modeling.",
  benchmark: "Track the live comparison against baseline models and multi-drug metrics.",
  evidence: "Access reference resources for evidence-grounded analysis.",
  history: "Review past .vcf, .maf, and .pdf analysis runs stored in MongoDB."
};

function App() {
  const [active, setActive] = useState("overview");
  const [file, setFile] = useState(null);
  const [data, setData] = useState(null);
  const [raw, setRaw] = useState("");
  const [hash, setHash] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mlResult, setMlResult] = useState(null);
  const [mlBusy, setMlBusy] = useState(false);
  const [mlError, setMlError] = useState("");
  useEffect(() => { window.scrollTo(0, 0); }, [active]);

  function resetState() { setFile(null); setData(null); setRaw(""); setHash(null); setError(""); setMlResult(null); setMlError(""); }
  function clearFile() {
    resetState();
    window.location.reload();
  }
  function pickFile(selected) {
    if (!selected || busy) return;
    resetState();
    if (!["maf", "vcf"].includes(fileFormat(selected.name))) return setError("Unsupported format. Choose a .maf or .vcf file.");
    if (!selected.size) return setError("The selected file is empty.");
    if (selected.size > MAX_FILE_SIZE) return setError("Maximum local file size is 25 MB.");
    setFile(selected);
  }
  async function analyzeFile() {
    if (!file || busy) return;
    setBusy(true); setError(""); setData(null); setRaw(""); setHash(null);
    try {
      const buffer = await file.arrayBuffer();
      const content = new TextDecoder().decode(buffer);
      const parsed = parseMutationText(content, fileFormat(file.name));
      const digest = await fingerprint(buffer);
      setRaw(content); setHash(digest); setData(parsed);
      setMlBusy(true); setMlError(""); setMlResult(null);
      try {
        const res = await analyzeUploadedFile(file);
        setMlResult(res);
      } catch (mlErr) {
        setMlError(mlErr.response?.data?.details?.detail || mlErr.response?.data?.error || mlErr.message || "Backend ML analysis failed.");
      } finally {
        setMlBusy(false);
      }
    } catch (err) { setError(err.message || "Unable to inspect file."); }
    finally { setBusy(false); }
  }
  function changeSample(sample) {
    if (!raw || !data || busy) return;
    try { setData(parseMutationText(raw, data.format, sample)); setError(""); }
    catch (err) { setError(err.message || "Unable to inspect selected sample."); }
  }
  const current = groups.flatMap(g => g.items).find(r => r[0] === active);
  const fileState = busy ? "Inspecting" : data ? "Input inspected" : file ? "File selected" : "No file loaded";
  const tableKey = (file?.name || "") + "|" + (data?.sample || "") + "|" + (data?.total || 0);

  return <div className="shell">
    <header className="app-header">
      <div className="brand-group"><div className="brand-mark" aria-hidden="true"><span /><span /><span /></div><div><h1>ClonalForecaster</h1><p>MED-03 · Cancer genomics</p></div></div>
      <div className="header-right"><span className="local-label"><i className="status-dot" /> Local workspace</span><span className="header-divider" /><span className="team-name">Team Nexbyte_Core</span></div>
    </header>
    <div className="app-layout">
      <aside className="sidebar">
        {groups.map(group => <div className="nav-group" key={group.label}><div className="nav-label">{group.label}</div><nav aria-label={group.label}>{group.items.map(([id, symbol, title]) => <button type="button" key={id} className={"nav-item " + (active === id ? "active" : "")} aria-current={active === id ? "page" : undefined} onClick={() => setActive(id)}><span className="nav-symbol" aria-hidden="true">{symbol}</span><span>{title}</span>{active === id && <i />}</button>)}</nav></div>)}
        <div className="sidebar-bottom"><span className="status-dot" /><div><strong>Research workspace</strong><p>Genomic input inspection</p></div></div>
      </aside>
      <main className="workspace">
        <div className="page-top"><div className="breadcrumb">Workbench <span>/</span> {current[2]}</div><div className={"dataset-status " + (data ? "ready" : "")}><i />{fileState}</div></div>
        <div className="workspace-heading"><div><h2>{active === "overview" ? "Cancer genomics overview" : current[2]}</h2><p>{descriptions[active]}</p></div><button type="button" className="btn secondary export-btn" disabled={(!data && !mlResult) || busy} onClick={() => (mlResult ? exportReportPdf(mlResult) : exportInspection(data, hash))}><span aria-hidden="true">↓</span> {mlResult ? "Export PDF report" : "Export inspection (.md)"}</button></div>
        {active === "overview" && <>
          {!data && <div className="hero-strip"><div className="hero-line" /><div><strong>Start with mutation calls</strong><span>Use a MAF or VCF. FASTQ, BAM and PDF reports are not accepted.</span></div><div className="hero-format"><span>.maf</span><span>.vcf</span></div></div>}
          {data && <><div className="section-title"><h3>Input overview</h3><button type="button" className="text-button" onClick={() => setActive("readiness")}>Data readiness →</button></div><SummaryCards data={data} /></>}
          <div className="upload-grid"><FileUploader file={file} busy={busy} error={error} data={data} onPick={pickFile} onAnalyze={analyzeFile} onClear={clearFile} onSample={changeSample} /><Pipeline data={data} busy={busy} mlResult={mlResult} mlBusy={mlBusy} mlError={mlError} /></div>
          <PdfReportPanel externalResult={mlResult} externalBusy={mlBusy} externalError={mlError} />
          {data?.skipped > 0 && <div className="warning-message" role="status">{data.skipped.toLocaleString()} unreadable in-scope records skipped. Review input quality before proceeding.</div>}
          {!data && <><div className="section-title"><h3>Input overview</h3><button type="button" className="text-button" onClick={() => setActive("readiness")}>Data readiness →</button></div><SummaryCards data={data} /></>}
          <div className="two-columns"><SignaturePanel data={data} compact /><ChromosomePanel data={data} /></div>
          {data && <><div className="two-columns"><VariantClassPanel data={data} /><AllelePanel data={data} /></div><div className="section-title"><h3>Explore the input</h3><button className="text-button" onClick={() => setActive("variants")}>Open full explorer →</button></div><MutationTable data={data} key={tableKey} /></>}
        </>}
        {active === "readiness" && <ReadinessPanel data={data} hash={hash} />}
        {active === "variants" && <MutationTable data={data} key={tableKey} />}
        {active === "signatures" && <><div className="two-columns"><SignaturePanel data={data} /><VariantClassPanel data={data} /></div><CosmicSimilarityPanel initialSignatures={mlResult?.cosmic_signatures} /></>}
        {active === "pathways" && <><PathwayNetworkGraph matchedGenes={mlResult?.matched_genes || []} /><PathwayPanel data={data} mlResult={mlResult} /><div style={{ marginTop: "1rem" }}><LiveEvidencePanel matchedGenes={mlResult?.matched_genes || []} /></div></>}
        {active === "evolution" && <><EvolutionPanel data={data} clonalEvolution={mlResult?.clonal_evolution} /><section className="panel" style={{ marginTop: "1rem" }}><div className="panel-heading"><div><h2>Clonal Evolution Tree &amp; Fishplot</h2><p>Live phylogeny and clonal prevalence generated from your uploaded file.</p></div></div><ClonalPlots clonalEvolution={mlResult?.clonal_evolution} /></section></>}
        {active === "simulator" && <><LiveTherapySimulatorPanel mlResult={mlResult} /><LiveManualDrugPanel mlResult={mlResult} /></>}
        {active === "benchmark" && <LiveBenchmarkPanel />}
        {active === "evidence" && <LiveEvidencePanel matchedGenes={mlResult?.matched_genes || []} />}
        {active === "history" && <LiveHistoryPanel />}
        <footer className="research-footer"><span>ClonalForecaster · Team Nexbyte_Core</span><span>Research use only · Not for diagnosis or treatment.</span></footer>
      </main>
    </div>
  </div>;
}
export default App;
