import React, { useEffect, useState } from "react";
import FileUploader from "./components/FileUploader";
import MutationTable from "./components/MutationTable";
import {
  SummaryCards, SignaturePanel, Pipeline, EvolutionPanel, SimulatorPanel,
  BenchmarkPanel, EvidencePanel, PathwayPanel
} from "./components/AnalysisPanels";
import { MAX_FILE_SIZE, fileFormat, parseMutationText } from "./utils/mutationParser";

const navigation = [
  ["overview", "Overview"], ["signatures", "Mutational signatures"],
  ["pathways", "Pathway analysis"], ["evolution", "Clonal evolution"],
  ["simulator", "Therapy simulator"], ["benchmark", "Model benchmark"],
  ["evidence", "Evidence"]
];

function App() {
  const [active, setActive] = useState("overview");
  const [file, setFile] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { window.scrollTo(0, 0); }, [active]);

  function clearFile() {
    setFile(null); setData(null); setError("");
  }

  function pickFile(selected) {
    if (!selected || busy) return;
    clearFile();
    if (!["maf", "vcf"].includes(fileFormat(selected.name))) return setError("Only .maf and .vcf files are supported.");
    if (!selected.size) return setError("This file is empty.");
    if (selected.size > MAX_FILE_SIZE) return setError("The local preview supports files up to 25 MB. Larger files will require backend processing.");
    setFile(selected);
  }

  async function analyzeFile() {
    if (!file || busy) return;
    setBusy(true); setError(""); setData(null);
    try {
      const result = parseMutationText(await file.text(), fileFormat(file.name));
      setData(result);
    } catch (err) {
      setError(err.message || "Unable to inspect the file.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-group">
          <div className="brand-mark" aria-hidden="true">C<span>+</span></div>
          <div><h1>ClonalForecaster</h1><p>MED-03 · Oncology research workbench</p></div>
        </div>
        <div className="header-right">
          <span className="header-status"><i/> Local workspace</span>
          <span className="team-name">Team Nexbyte</span>
        </div>
      </header>
      <div className="app-layout">
        <aside className="sidebar">
          <div className="sidebar-label">WORKSPACE</div>
          <nav aria-label="Analysis navigation">
            {navigation.map(([id,label]) => (
              <button type="button" key={id} className={"nav-item " + (active === id ? "active" : "")}
                aria-current={active === id ? "page" : undefined} onClick={() => setActive(id)}>
                <span className="nav-marker"/>{label}
              </button>
            ))}
          </nav>
          <div className="sidebar-bottom"><strong>Research prototype</strong><p>Genomic data inspection and downstream analysis.</p></div>
        </aside>
        <main className="workspace">
          <div className="workspace-heading">
            <div><div className="breadcrumb">Research workspace / {navigation.find(([id]) => id === active)[1]}</div>
              <h2>{active === "overview" ? "Cancer genomics overview" : navigation.find(([id]) => id === active)[1]}</h2>
              <p>{active === "overview" ? "Inspect somatic mutation files and prepare for downstream cancer analysis." : "Explore the selected research module."}</p>
            </div>
            <div className={"dataset-label " + (data ? "ready" : "")}><i/>{data ? "File inspected" : file ? "File selected" : "No dataset loaded"}</div>
          </div>

          {active === "overview" && <>
            <div className="upload-grid">
              <FileUploader file={file} busy={busy} error={error} data={data} onPick={pickFile} onClear={clearFile} onAnalyze={analyzeFile}/>
              <Pipeline data={data} busy={busy}/>
            </div>
            {data?.skipped > 0 && <div className="warning-message" role="status">{data.skipped.toLocaleString()} malformed records were skipped. Review the original file before downstream analysis.</div>}
            <SummaryCards data={data}/>
            <div className="content-grid">
              <SignaturePanel data={data} compact/>
              <section className="panel">
                <div className="panel-heading"><div><h2>Input summary</h2><p>Basic file inspection, not clinical analysis</p></div><span className="tag">{data?.format.toUpperCase() ?? "Input"}</span></div>
                <div className="split-stat"><span>Chromosomes represented</span><strong>{data?.chromosomes ?? "—"}</strong></div>
                <div className="split-stat"><span>Readable records</span><strong>{data?.total ?? "—"}</strong></div>
                <div className="split-stat"><span>{data?.format === "vcf" ? "First sample" : "File type"}</span><strong>{data ? data.sample || data.format.toUpperCase() : "—"}</strong></div>
                <div className="split-stat"><span>Records skipped</span><strong>{data?.skipped ?? "—"}</strong></div>
                <button type="button" className="btn btn-secondary mt-4" onClick={() => setActive("evolution")}>Explore evolution module →</button>
              </section>
            </div>
            <MutationTable key={(file?.name || "empty") + String(data?.total ?? 0)} data={data}/>
          </>}
          {active === "signatures" && <SignaturePanel data={data}/>}
          {active === "pathways" && <PathwayPanel data={data}/>}
          {active === "evolution" && <EvolutionPanel data={data}/>}
          {active === "simulator" && <SimulatorPanel/>}
          {active === "benchmark" && <BenchmarkPanel/>}
          {active === "evidence" && <EvidencePanel/>}

          <footer className="research-footer"><strong>For research and education only.</strong> This prototype is not a diagnostic or treatment decision system.</footer>
        </main>
      </div>
    </div>
  );
}

export default App;
