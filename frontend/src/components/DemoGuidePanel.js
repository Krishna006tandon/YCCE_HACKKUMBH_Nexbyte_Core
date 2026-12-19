import React from "react";

const ROOT = process.env.REACT_APP_DEMO_INPUT_DIR || "M06_Stage_Demo_Inputs_20261219";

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
        <span className="section-kicker">VERIFIED M06 LOCAL FIXTURES</span>
        <h2>Live demonstration guide</h2>
        <p>These are generated research fixtures. Re-run each file through the local engine; this guide contains paths and settings, not precomputed results.</p>
        <div className="demo-caveat"><strong>Important:</strong> The composite inputs use mixed-donor public loci with synthetic read counts, purity, and copy number. They contain no patient identifiers or clinical labels. Sequencing territory is unknown, so do not select Exome for these human-coordinate files.</div>
      </section>
      <div className="demo-grid">
        <Fixture number="01" title="Main MAF: Reactome, candidate clones, scenario" files={["05_low_vaf_branch.maf", "05_low_vaf_branch_cn.tsv"]} settings={[
          ["Sample", "DEMO_TUMOR"],
          ["Genome build", "GRCh37 / hg19"],
          ["Sequencing territory", "Not specified"],
          ["Purity", "0.7"],
          ["Disease context", "Blank"],
        ]} note="Upload both files. The clone tree is a hypothesis; signature fitting remains unavailable while territory is unknown." action="input" onNavigate={onNavigate}/>
        <Fixture number="02" title="Explicit hypothetical selection" files={["05_low_vaf_branch.maf", "05_low_vaf_branch_cn.tsv"]} settings={[
          ["Start from", "The completed analysis above"],
          ["Relative selection factor", "clone-2 = 1.5"],
          ["Modeled step", "Move the fishplot slider to step 5"],
        ]} note="Run the scenario explicitly. Fractions are normalized illustrations over arbitrary steps, not observed progression or a clinical prediction." action="simulator" onNavigate={onNavigate}/>
        <Fixture number="03" title="Synthetic signature control" files={["09_synthetic_known_mixture.vcf"]} settings={[
          ["Genome build", "GRCh37"],
          ["Sequencing territory", "Exome"],
          ["Sample column", "None; request ID is local-sample"],
          ["Purity / copy number", "Not required"],
        ]} note="This synthetic non-human SIM-contig control is suitable for demonstrating SBS96 fitting; it is not patient data or cohort evidence." action="signatures" onNavigate={onNavigate}/>
        <Fixture number="04" title="CIViC exact-match and mismatch controls" files={["10_civic_exact_match_control.maf", "10_civic_exact_match_control_cn.tsv"]} settings={[
          ["Sample / build", "CIVIC_SYNTHETIC_CONTROL / GRCh37"],
          ["Purity / territory", "0.7 / Not specified"],
          ["Exact disease label", "Stomach Carcinoma"],
          ["Mismatch control", "Acinic Cell Carcinoma"],
        ]} note="The exact label returns only the matching local CIViC record; changing the disease label demonstrates abstention. This is not evidence about the composite." action="input" onNavigate={onNavigate}/>
        <Fixture number="05" title="Backup VCF input" files={["08_full_workflow.vcf", "08_full_workflow_cn.tsv"]} settings={[
          ["Genome build / territory", "GRCh37 / Not specified"],
          ["Purity", "0.7"],
          ["Sample", "DEMO_TUMOR"],
        ]} note="The VCF preserves the clone-analysis workflow. Signature fitting remains unavailable without territory metadata; pathways remain unavailable without gene annotations." action="input" onNavigate={onNavigate}/>
      </div>
      <p className="fine-print">Fixture directory: <code>{ROOT}</code> · All source references and raw/generated fixtures remain outside the repository.</p>
    </div>
  );
}
