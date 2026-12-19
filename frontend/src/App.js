import React, { useEffect, useRef, useState } from "react";
import FileUploader from "./components/FileUploader";
import MutationTable from "./components/MutationTable";
import ClonalPlots from "./components/ClonalPlots";
import { analyzeUploadedFile, getEngineHealth } from "./api";
import {
  SummaryCards, Pipeline, SignaturePanel, VariantClassPanel, ReadinessPanel,
  PathwayPanel, EvolutionPanel, SimulatorPanel, EvidencePanel,
} from "./components/AnalysisPanels";
import BenchmarkPanel from "./components/Evaluation";
import ResearchReport from "./components/ResearchReport";
import DemoGuidePanel from "./components/DemoGuidePanel";
import {
  MAX_FILE_SIZE, fileFormat, parseMutationText, fingerprint, exportInspection,
} from "./utils/mutationParser";

const workflow = [
  ["overview", "Overview"],
  ["input", "Input"],
  ["signatures", "Signatures"],
  ["pathways", "Pathways"],
  ["clones", "Clones"],
  ["simulator", "Scenario"],
  ["evidence", "Evidence"],
  ["benchmark", "Evaluation"],
  ["report", "Report"],
  ["demo", "Demo guide"],
];

const descriptions = {
  overview: "A run-centered view of measured findings from the local research engine.",
  input: "Inspect one MAF or VCF locally, confirm metadata, and run supported modules.",
  signatures: "Review SBS96 and ID83 counts, fitted weights and reference limitations.",
  pathways: "Explore API-returned Reactome gene-pathway membership and provenance.",
  clones: "Review VAF/CCF clusters, uncertainty, and candidate ancestry hypotheses.",
  simulator: "Run normalized relative-selection scenarios with explicit user assumptions.",
  evidence: "Review exact CIViC matches, or abstain when context does not match.",
  benchmark: "Review same-study histology discrimination and independent synthetic recovery.",
  report: "Export a printable report, JSON, or CSV from the current engine response.",
  demo: "Run the M08 exome composite through the local engine.",
  readiness: "Review input completeness, provenance, and additional data requirements.",
  variants: "Filter, sort, and review locally inspected mutation records.",
};

function moduleHeadline(module, name) {
  if (!module) return "Awaiting a local analysis";
  if (name === "signatures" && module.weights?.length) {
    const top = [...module.weights].sort((a, b) => b.fraction - a.fraction)[0];
    return `${top.signature} · ${(100 * top.fraction).toFixed(1)}% fitted weight`;
  }
  if (name === "pathways" && module.items?.length) {
    const item = module.items[0];
    return `${item.name} · score ${Number(item.score).toFixed(3)}`;
  }
  if (name === "clones" && module.nodes?.length) return `${module.nodes.length} candidate cluster${module.nodes.length === 1 ? "" : "s"}`;
  if (name === "forecast" && module.scenarios?.length) return `${module.scenarios.length} user-defined scenario${module.scenarios.length === 1 ? "" : "s"}`;
  if (name === "evidence" && module.items?.length) return `${module.items.length} exact evidence record${module.items.length === 1 ? "" : "s"}`;
  return module.status || "unavailable";
}

function ModuleHighlights({ response, onNavigate }) {
  const result = response?.result;
  const items = [
    ["signatures", "signatures", "Signature fit"],
    ["pathways", "pathways", "Reactome"],
    ["clones", "clones", "Clone inference"],
    ["simulator", "forecast", "Scenario"],
    ["evidence", "evidence", "CIViC evidence"],
  ];
  return <section className="module-highlights" aria-label="Analysis module summary">
    {items.map(([route, key, title]) => {
      const module = result?.[key];
      return <button type="button" className="highlight-card" key={key} onClick={() => onNavigate(route)}>
        <span className="highlight-title">{title}</span>
        <strong>{moduleHeadline(module, key)}</strong>
        <span className={`status-pill ${module?.status || "unavailable"}`}>{module?.status || "awaiting run"}</span>
      </button>;
    })}
  </section>;
}

function RunProvenance({ data, response, hash, health }) {
  const inspection = response?.result?.inspection;
  return <section className="run-provenance" aria-label="Current run provenance">
    <div className="run-status-block">
      <span className="section-kicker">CURRENT ANALYSIS</span>
      <strong className={`run-status ${response?.status || (data ? "inspected" : "empty")}`}>{response?.status || (data ? "Input inspected" : "No active run")}</strong>
      <span>{inspection ? `${inspection.variantCount.toLocaleString()} variants · ${response.elapsedMs} ms` : data ? `${data.total.toLocaleString()} locally inspected records` : "Choose a local MAF or VCF to begin."}</span>
    </div>
    <div className="run-facts">
      <div><span>Sample</span><code>{response?.sampleId || data?.sample || "Not selected"}</code></div>
      <div><span>Input SHA-256</span><code>{response?.inputSha256 || hash || "Available after inspection"}</code></div>
      <div><span>Local engine</span><strong className={health?.status === "ready" ? "engine-ready" : "engine-offline"}>{health?.status || "checking"}</strong></div>
    </div>
  </section>;
}

function Overview({ data, hash, response, busy, mlBusy, mlError, health, onNavigate }) {
  return <>
    <RunProvenance data={data} response={response} hash={hash} health={health}/>
    {mlError && <div className="engine-error" role="alert">Local analysis failed: {mlError}</div>}
    {data
      ? <SummaryCards data={data}/>
      : <section className="welcome-panel">
          <div><span className="section-kicker">LOCAL · RESPONSE-DRIVEN · RESEARCH ONLY</span><h2>Start with a verified genomic input</h2><p>Inspect a MAF or VCF locally, confirm its build and territory, then review only the outputs returned by the local engine.</p></div>
          <button type="button" className="btn primary" onClick={() => onNavigate("input")}>Open input workflow <span aria-hidden="true">→</span></button>
        </section>}
    {data && <ModuleHighlights response={response} onNavigate={onNavigate}/>}
    <div className="overview-feature-grid" aria-busy={busy || mlBusy}>
      <section className="overview-signature"><SignaturePanel data={data} signature={response?.result?.signatures}/></section>
      <section className="overview-pathways"><PathwayPanel data={data} result={response?.result?.pathways} compact/></section>
      <section className="overview-clones">
        <div className="section-title"><div><span className="section-kicker">CLONAL HYPOTHESIS</span><h3>Candidate tree and scenario</h3></div><button type="button" className="text-button" onClick={() => onNavigate("clones")}>Open clone analysis →</button></div>
        <EvolutionPanel data={data} result={response?.result?.clones}/>
        <ClonalPlots clones={response?.result?.clones} forecast={response?.result?.forecast}/>
      </section>
    </div>
    {data && <div className="overview-actions">
      <button type="button" className="btn secondary" onClick={() => onNavigate("readiness")}>Data readiness</button>
      <button type="button" className="btn secondary" onClick={() => onNavigate("variants")}>Variant explorer</button>
      <button type="button" className="btn secondary" onClick={() => onNavigate("report")} disabled={!response}>Open research report</button>
    </div>}
  </>;
}

function App() {
  const [active, setActive] = useState("overview");
  const [file, setFile] = useState(null);
  const [data, setData] = useState(null);
  const [raw, setRaw] = useState("");
  const [hash, setHash] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [response, setResponse] = useState(null);
  const [mlBusy, setMlBusy] = useState(false);
  const [mlError, setMlError] = useState("");
  const [copyNumberFile, setCopyNumberFile] = useState(null);
  const [genomeBuild, setGenomeBuild] = useState("");
  const [territory, setTerritory] = useState("");
  const [purity, setPurity] = useState("");
  const [diseaseContext, setDiseaseContext] = useState("");
  const [selectionFactors, setSelectionFactors] = useState({});
  const [health, setHealth] = useState(null);
  const [healthError, setHealthError] = useState("");
  const requestId = useRef(0);
  const activeRequest = useRef(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [active]);

  useEffect(() => {
    const controller = new AbortController();
    getEngineHealth(controller.signal)
      .then(setHealth)
      .catch((err) => {
        if (err.name !== "AbortError") setHealthError(err.message || "Engine unavailable");
      });
    return () => controller.abort();
  }, []);

  function invalidateRequest() {
    requestId.current += 1;
    if (activeRequest.current) activeRequest.current.abort();
    activeRequest.current = null;
  }

  function clearFile() {
    invalidateRequest();
    setFile(null);
    setCopyNumberFile(null);
    setData(null);
    setRaw("");
    setHash(null);
    setError("");
    setResponse(null);
    setMlError("");
    setSelectionFactors({});
  }

  function pickFile(selected) {
    if (!selected) return;
    clearFile();
    if (!["maf", "vcf"].includes(fileFormat(selected.name))) return setError("Unsupported format. Choose a .maf or .vcf file.");
    if (!selected.size) return setError("The selected file is empty.");
    if (selected.size > MAX_FILE_SIZE) return setError("Maximum local file size is 25 MB.");
    setFile(selected);
  }

  async function analyzeFile(factors = selectionFactors) {
    if (!file || busy) return;
    invalidateRequest();
    const currentRequest = ++requestId.current;
    const controller = new AbortController();
    activeRequest.current = controller;
    setBusy(true);
    setError("");
    setMlError("");
    setResponse(null);
    try {
      const buffer = await file.arrayBuffer();
      const content = new TextDecoder().decode(buffer);
      const format = fileFormat(file.name);
      const selectedSample = data?.sample || null;
      let parsed = parseMutationText(content, format, selectedSample);
      if (format === "maf" && !parsed.sample && parsed.samples.length === 1) {
        parsed = parseMutationText(content, format, parsed.samples[0]);
      }
      const digest = await fingerprint(buffer);
      if (currentRequest !== requestId.current || controller.signal.aborted) return;
      if (!digest) throw new Error("This browser cannot verify the upload SHA-256; local inspection remains available.");
      setRaw(content);
      setHash(digest);
      setData(parsed);
      let sampleId = parsed.sample;
      if (format === "maf" && !sampleId && parsed.samples.length > 1) {
        setError("Select one MAF sample before running the research engine. Local inspection is still available.");
        return;
      }
      if (!sampleId) sampleId = parsed.samples[0] || "local-sample";
      const runId = globalThis.crypto?.randomUUID
        ? globalThis.crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      setMlBusy(true);
      setMlError("");
      setResponse(null);
      const result = await analyzeUploadedFile(file, {
        runId,
        sampleId,
        genomeBuild,
        territory,
        purity,
        diseaseContext,
        selectionFactors: factors,
        copyNumberFile,
        signal: controller.signal,
      });
      if (currentRequest !== requestId.current) return;
      if (result.runId !== runId || result.sampleId !== sampleId || result.inputSha256 !== digest) {
        throw new Error("The engine response did not match this run, sample, and original file fingerprint.");
      }
      setResponse(result);
    } catch (err) {
      if (err.name !== "AbortError" && currentRequest === requestId.current) {
        setMlError(err.response?.data?.error || err.message || "Local research analysis failed.");
      }
    } finally {
      if (currentRequest === requestId.current) {
        setBusy(false);
        setMlBusy(false);
        activeRequest.current = null;
      }
    }
  }

  function changeSample(sample) {
    if (!raw || !data) return;
    invalidateRequest();
    setResponse(null);
    setMlError("");
    setSelectionFactors({});
    try {
      setData(parseMutationText(raw, data.format, sample));
      setError("");
    } catch (err) {
      setError(err.message || "Unable to inspect selected sample.");
    }
  }

  function updateAnalysisSettings(settings) {
    invalidateRequest();
    setResponse(null);
    setMlError("");
    setSelectionFactors({});
    if (Object.prototype.hasOwnProperty.call(settings, "genomeBuild")) setGenomeBuild(settings.genomeBuild);
    if (Object.prototype.hasOwnProperty.call(settings, "territory")) setTerritory(settings.territory);
    if (Object.prototype.hasOwnProperty.call(settings, "purity")) setPurity(settings.purity);
    if (Object.prototype.hasOwnProperty.call(settings, "diseaseContext")) setDiseaseContext(settings.diseaseContext);
    if (Object.prototype.hasOwnProperty.call(settings, "copyNumberFile")) setCopyNumberFile(settings.copyNumberFile);
  }

  function changeSelectionFactor(cloneId, value) {
    setSelectionFactors((current) => {
      const next = { ...current };
      if (value === "") delete next[cloneId];
      else next[cloneId] = Number(value);
      return next;
    });
  }

  const currentLabel = workflow.find(([id]) => id === active)?.[1]
    || (active === "readiness" ? "Data readiness" : "Variant explorer");
  const inputBusy = busy || mlBusy;
  const fileState = inputBusy ? "Analysis running" : response?.status || (data ? "Input inspected" : file ? "File selected" : "No input loaded");
  const tableKey = `${file?.name || ""}|${data?.sample || ""}|${data?.total || 0}`;
  const navigate = (route) => setActive(route);

  return <div className="shell">
    <a className="skip-link" href="#main-content">Skip to analysis</a>
    <header className="app-header">
      <div className="brand-group">
        <div className="brand-mark" aria-hidden="true"><span/><span/><span/></div>
        <div><h1>ClonalForecaster</h1><p>MED-03 <span>/</span> Research workbench</p></div>
      </div>
      <div className="header-right">
        <span className="local-label"><i className={`status-dot ${health?.status === "ready" ? "online" : "offline"}`}/>{health?.status === "ready" ? "Loopback engine ready" : healthError || "Checking local engine"}</span>
        <span className="header-divider"/>
        <span className="research-label">Research use only</span>
      </div>
    </header>
    <nav className="workflow-nav" aria-label="Analysis workflow">
      <div className="workflow-nav-inner">{workflow.map(([id, label], index) =>
        <button type="button" key={id} className={`workflow-nav-item ${active === id ? "active" : ""}`} aria-current={active === id ? "page" : undefined} onClick={() => navigate(id)}>
          <span className="workflow-nav-index">{String(index + 1).padStart(2, "0")}</span>{label}
        </button>)}</div>
    </nav>
    <main className="workspace" id="main-content">
      <div className="page-top">
        <div className="breadcrumb">RESEARCH WORKSPACE <span>/</span> {currentLabel.toUpperCase()}</div>
        <div className={`dataset-status ${response ? response.status : data ? "inspected" : ""}`} role="status" aria-live="polite"><i/>{fileState}</div>
      </div>
      <div className="workspace-heading">
        <div><span className="section-kicker">LOCAL COMPUTATIONAL ONCOLOGY</span><h2>{active === "overview" ? "Analysis overview" : currentLabel}</h2><p>{descriptions[active]}</p></div>
        <div className="heading-actions">
          <button type="button" className="btn secondary" onClick={() => navigate("demo")}>Demo guide</button>
          <button type="button" className="btn primary" onClick={() => navigate("input")}>{data ? "Update analysis" : "Add genomic input"} <span aria-hidden="true">→</span></button>
        </div>
      </div>
      {mlError && active !== "overview" && <div className="engine-error" role="alert">Local analysis failed: {mlError}</div>}

      {active === "overview" && <Overview data={data} hash={hash} response={response} busy={busy} mlBusy={mlBusy} mlError={mlError} health={health} onNavigate={navigate}/>}
      {active === "input" && <>
        {data && <SummaryCards data={data}/>}
        <div className="input-workspace">
          <FileUploader file={file} copyNumberFile={copyNumberFile} busy={inputBusy} error={error} data={data} genomeBuild={genomeBuild} territory={territory} purity={purity} diseaseContext={diseaseContext} onSettingsChange={updateAnalysisSettings} onPick={pickFile} onAnalyze={() => analyzeFile({})} onClear={clearFile} onSample={changeSample}/>
          <Pipeline data={data} busy={busy} mlResult={response} mlBusy={mlBusy} mlError={mlError}/>
        </div>
        {data?.skipped > 0 && <div className="warning-message" role="status">{data.skipped.toLocaleString()} unreadable in-scope records skipped. Review input quality before proceeding.</div>}
        <div className="input-utilities">
          <button type="button" className="btn secondary" onClick={() => navigate("readiness")} disabled={!data}>Data readiness and provenance</button>
          <button type="button" className="btn secondary" onClick={() => navigate("variants")} disabled={!data}>Open variant explorer</button>
          <button type="button" className="btn secondary" disabled={!data || busy} onClick={() => exportInspection(data, hash)}>Export local inspection</button>
        </div>
      </>}
      {active === "signatures" && <div className="two-columns"><SignaturePanel data={data} signature={response?.result?.signatures}/><VariantClassPanel data={data}/></div>}
      {active === "pathways" && <PathwayPanel data={data} result={response?.result?.pathways}/>}
      {active === "clones" && <>
        <EvolutionPanel data={data} result={response?.result?.clones}/>
        <section className="panel"><div className="panel-heading"><div><h2>Candidate clone tree</h2><p>Hypothesis from selected-sample VAF/CCF clusters; ancestry is not established by one bulk sample.</p></div></div><ClonalPlots clones={response?.result?.clones} forecast={response?.result?.forecast}/></section>
      </>}
      {active === "simulator" && <>
        <SimulatorPanel clones={response?.result?.clones} forecast={response?.result?.forecast} selectionFactors={selectionFactors} onFactorChange={changeSelectionFactor} onRun={() => analyzeFile(selectionFactors)} busy={inputBusy}/>
        <section className="panel"><div className="panel-heading"><div><h2>Scenario fishplot</h2><p>Interactive view of the current API-returned hypothetical scenario.</p></div></div><ClonalPlots clones={response?.result?.clones} forecast={response?.result?.forecast}/></section>
      </>}
      {active === "evidence" && <EvidencePanel result={response?.result?.evidence} diseaseContext={diseaseContext}/>}
      {active === "benchmark" && <BenchmarkPanel/>}
      {active === "report" && <ResearchReport response={response}/>}
      {active === "demo" && <DemoGuidePanel onNavigate={navigate}/>}
      {active === "readiness" && <ReadinessPanel data={data} hash={hash}/>}
      {active === "variants" && <MutationTable data={data} key={tableKey}/>}
      <footer className="research-footer"><span>ClonalForecaster · MED-03 research workbench</span><span>Local-only analysis · Not for diagnosis, treatment selection, or clinical decision-making.</span></footer>
    </main>
  </div>;
}

export default App;
