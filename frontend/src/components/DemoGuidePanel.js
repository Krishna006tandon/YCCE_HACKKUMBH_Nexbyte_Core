import React from "react";

const ROOT = process.env.REACT_APP_DEMO_INPUT_DIR || "M08_Exome_Demo";

function Fixture({ number, title, files, settings, note, action, onNavigate }) {
  return (
    <article className="demo-card">
      <div className="demo-card-heading"><span>{number}</span><h3>{title}</h3></div>
      <div className="demo-files">
        {files.map((file) => <code key={file}>{ROOT}\\{file}</code>)}
      </div>
      <dl className="demo-settings">
        {settings.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <p className="fine-print">{note}</p>
      {action && <button type="button" className="btn secondary" onClick={() => onNavigate(action)}>Open {action === "simulator" ? "Scenario" : action === "signatures" ? "Signatures" : "Input"} workflow</button>}
    </article>
  );
}

export default function DemoGuidePanel({ onNavigate }) {
  return (
    <div className="module-stack demo-guide">
      <section className="panel demo-intro">
        <span className="section-kicker">M08 · SYNTHETIC RESEARCH DEMO</span>
        <h2>Live demonstration guide</h2>
        <p>Choose the local files from {ROOT}. The engine reads the uploaded bytes and computes each module.</p>
        <div className="demo-caveat">The loci come from documented whole-exome records with matching hg19 sequence. The composite sample, read counts, purity, copy number and growth factors are simulated. This SNP-only file has no ID83 events.</div>
      </section>
      <div className="demo-grid">
        <Fixture number="01" title="Analyze the exome composite" files={["M08_synthetic_exome.maf", "M08_simulated_copy_number.tsv"]} settings={[
          ["Sample", "SIM_EXOME_M08"], ["Genome build", "GRCh37 / hg19"], ["Territory", "Exome"],
          ["Purity", "0.80"], ["Disease context", "Leave blank"],
        ]} note="Attach the TSV under optional settings. Run analysis and inspect signatures, pathways and candidate CCF clusters." action="input" onNavigate={onNavigate}/>
        <Fixture number="02" title="Run hypothetical growth" files={[]} settings={[
          ["clone-1", "1.00"], ["clone-2", "0.90"], ["clone-3", "1.40"],
        ]} note="Enter the factors after analysis. The six timepoints show normalized hypothetical shares. No clinical progression or treatment response is inferred." action="simulator" onNavigate={onNavigate}/>
      </div>
    </div>
  );
}
