import React, { useEffect, useState } from "react";
import { getEvaluation } from "../api";

const models = [
  ["genes", "Ten-gene baseline"], ["signatures", "Signature fractions"],
  ["burden", "Log SBS count"], ["reactome", "Reactome"],
  ["combined", "Genes + signatures + Reactome"],
];
const fixed = value => Number.isFinite(value) ? value.toFixed(5) : "Unavailable";
const signed = value => (value > 0 ? "+" : "") + fixed(value);

export function Results({ report }) {
  const { lift, stress, unseen } = report;
  const { additional, exploratory, split } = lift;
  const cohort = split.additional;
  const combined = additional.models.combined;
  return <div className="module-stack">
    <section className="panel">
      <div className="panel-heading"><div><h2>TCGA BRCA · histology classification</h2>
        <p>Additional same-study patients · {cohort.classes.ductal} ductal and {cohort.classes.lobular} lobular</p></div>
        <span className="format-tag">M07 · {cohort.n} patients</span></div>
      <div className="metric-grid benchmark-metrics">
        <article className="panel metric"><span>Baseline AUROC</span><strong>{fixed(additional.models.genes.auroc)}</strong><p>Team-defined ten genes</p></article>
        <article className="panel metric highlight"><span>Combined AUROC</span><strong>{fixed(combined.auroc)}</strong><p>Genes, signatures and pathways</p></article>
        <article className="panel metric"><span>Absolute lift</span><strong>{signed(combined.delta)}</strong><p>95% paired bootstrap interval {additional.pairedStratifiedBootstrap95.map(signed).join(" to ")}</p></article>
        <article className="panel metric"><span>Reactome alone</span><strong>{fixed(additional.models.reactome.auroc)}</strong><p>Pathway membership features</p></article>
      </div>
      <div className="table-scroll"><table className="mutation-table">
        <thead><tr><th>Features</th><th>Additional AUROC</th><th>Absolute lift</th><th>Exploratory AUROC</th><th>Selected C</th></tr></thead>
        <tbody>{models.map(([k, name]) => <tr key={k}><td>{name}</td><td>{fixed(additional.models[k].auroc)}</td>
          <td>{signed(additional.models[k].delta)}</td><td>{fixed(exploratory.models[k].auroc)}</td><td>{lift.selected[k].C}</td></tr>)}</tbody>
      </table></div>
      <p className="fine-print">Patient-disjoint split · {split.train.n} training · {split.development.n} development · {split.exploratory.n} previously inspected exploratory patients. Seed {lift.seed}. Lobular is the positive class.</p>
      <p className="limitation">Reactome alone scored higher than the combined model. {cohort.sparseBelow100} additional patients had fewer than 100 SBS events. The earlier feature-table analysis used a different model and an undocumented matrix. See EVAL_REPORT.md for its negative lift.</p>
    </section>
    <section className="panel"><h2>Synthetic signature recovery</h2>
      <p className="fine-print">Known-weight cosine measures recovery of simulated mixtures. Reconstruction measures agreement with the observed spectrum.</p>
      <div className="table-scroll"><table className="mutation-table">
        <thead><tr><th>Simulation</th><th>Mean</th><th>Median</th><th>Minimum</th><th>≥ 0.90</th><th>Mean reconstruction</th></tr></thead>
        <tbody>{[["Indexed stress test", stress.overall], ["Sparse subset · 50 events", stress.byBurden["50"]], ["Unseen components", unseen.overall]].map(([label, row]) =>
          <tr key={label}><td>{label}</td><td>{fixed(row.weight.mean)}</td><td>{fixed(row.weight.median)}</td><td>{fixed(row.weight.minimum)}</td>
          <td>{row.weight.atLeast090}/{row.weight.count}</td><td>{fixed(row.meanReconstruction)}</td></tr>)}</tbody>
      </table></div>
      {report.limitations.map(item => <p className="limitation" key={item}>{item}</p>)}
      <p className="fine-print">Reviewed aggregate results · {report.sourceCommit.slice(0, 12)} · independent of this upload</p>
    </section>
  </div>;
}

export default function Evaluation() {
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    getEvaluation(controller.signal).then(value => {
      if (!controller.signal.aborted) setReport(value);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Evaluation unavailable. Check the local API and the reviewed M07 aggregate files.");
    });
    return () => controller.abort();
  }, [attempt]);
  if (error) return <section className="panel" role="alert"><p>{error}</p><button className="btn secondary" onClick={() => {setError(""); setAttempt(attempt+1);}}>Retry</button></section>;
  return report ? <Results report={report}/> : <p role="status">Loading reviewed evaluation results…</p>;
}
