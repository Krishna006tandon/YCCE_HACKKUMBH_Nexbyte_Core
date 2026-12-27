import React, { useEffect, useState } from "react";
import { getBaselineMetrics, simulateTherapy, getGroundedEvidence, getHistory, predictAllDrugs } from "../api";

export function ValidationMetricsCards({ validation }) {
  const list = validation?.quantile_evaluations || [];
  if (!list.length) return null;

  return (
    <div style={{ marginTop: "1rem" }}>
      <div style={{ fontSize: "0.76rem", color: "#475569", marginBottom: "6px" }}>
        <strong>Model Validation Metrics (Live-computed from held-out test set):</strong>{" "}
        Calculated dynamically from <code>model3_cisplatin_best_predictions.csv</code> (a single unlabeled patient file has no ground-truth IC50).
      </div>
      <div style={{ display: "grid", gap: "1rem", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
      {list.map((q) => {
        const [[tn, fp], [fn, tp]] = q.confusion_matrix || [[0, 0], [0, 0]];
        const pct = (v) => `${(Number(v) * 100).toFixed(2)}%`;
        return (
          <div
            key={q.cohort}
            style={{
              padding: "14px 16px",
              borderRadius: "10px",
              border: "1px solid #cbd5e1",
              background: "#f8fafc",
              color: "#0f172a",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginBottom: "10px" }}>
              <strong style={{ fontSize: "0.94rem" }}>{q.cohort} (n={q.n})</strong>
              <span style={{ fontSize: "0.72rem", fontWeight: 700, padding: "2px 8px", borderRadius: "999px", background: "rgba(11,140,129,0.12)", color: "#0f766e" }}>
                Cutoff: {q.optimal_cutoff}
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: "6px", textAlign: "center", marginBottom: "10px" }}>
              {[
                ["ROC-AUC", q.roc_auc],
                ["Accuracy", q.accuracy],
                ["Precision", q.precision],
                ["Recall", q.recall],
                ["F1-Score", q.f1_score],
              ].map(([lbl, val]) => (
                <div key={lbl} style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "7px", padding: "6px 4px" }}>
                  <div style={{ fontSize: "0.66rem", color: "#64748b", fontWeight: 600 }}>{lbl}</div>
                  <div style={{ fontSize: "0.84rem", fontWeight: 800, color: lbl === "ROC-AUC" || lbl === "F1-Score" ? "#0b8c81" : "#0f172a" }}>
                    {pct(val)}
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px", fontSize: "0.76rem", textAlign: "center" }}>
              <div style={{ background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: "6px", padding: "6px" }}>
                <strong>TN: {tn}</strong> <span style={{ color: "#475569" }}>(True Sensitive)</span>
              </div>
              <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: "6px", padding: "6px" }}>
                <strong>FP: {fp}</strong> <span style={{ color: "#475569" }}>(False Resistant)</span>
              </div>
              <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: "6px", padding: "6px" }}>
                <strong>FN: {fn}</strong> <span style={{ color: "#475569" }}>(Missed Resistant)</span>
              </div>
              <div style={{ background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: "6px", padding: "6px" }}>
                <strong>TP: {tp}</strong> <span style={{ color: "#475569" }}>(True Resistant)</span>
              </div>
            </div>
          </div>
        );
      })}
      </div>
    </div>
  );
}

export function LiveBenchmarkPanel() {
  const [metrics, setMetrics] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    getBaselineMetrics()
      .then((d) => active && setMetrics(d))
      .catch((e) => active && setError(e.response?.data?.error || e.message || "Failed to load metrics"))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  if (loading) return <section className="panel"><p>Loading live model benchmark metrics…</p></section>;
  if (error) return <section className="panel"><div className="error-message">{error}</div></section>;

  const { cosmic_hq90: c, cisplatin_classification: clf, multi_drug: md } = metrics || {};

  return (
    <div style={{ display: "grid", gap: "1rem" }}>
      <div style={{ display: "grid", gap: "1rem", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
        <div className="panel">
          <span style={{ fontSize: "0.78rem", opacity: 0.75 }}>COSMIC HQ90 Mean Cosine Sim</span>
          <div style={{ fontSize: "1.65rem", fontWeight: 800, color: "#0b8c81" }}>{c?.mean_cosine_similarity ?? "—"}</div>
          <p style={{ margin: 0, fontSize: "0.8rem", opacity: 0.8 }}>
            {c ? `${c.samples_ge_90}/${c.total_samples} samples ≥ 0.90 (${c.pass_rate_pct}%)` : "—"}
          </p>
        </div>
        <div className="panel">
          <span style={{ fontSize: "0.78rem", opacity: 0.75 }}>Held-Out AUROC / C-index</span>
          <div style={{ fontSize: "1.65rem", fontWeight: 800, color: "#0284c7" }}>
            {clf ? `${clf.auroc} / ${clf.c_index}` : "—"}
          </div>
          <p style={{ margin: 0, fontSize: "0.8rem", opacity: 0.8 }}>
            {clf ? `Test cohort (n=${clf.n_test_samples}: ${clf.resistant_count} Res, ${clf.sensitive_count} Sens)` : "—"}
          </p>
        </div>
        <div className="panel">
          <span style={{ fontSize: "0.78rem", opacity: 0.75 }}>Multi-Drug Panel Trained</span>
          <div style={{ fontSize: "1.65rem", fontWeight: 800, color: "#7554bb" }}>{md?.total_drugs ?? "—"}</div>
          <p style={{ margin: 0, fontSize: "0.8rem", opacity: 0.8 }}>
            {md ? `Top ρ: ${md.max_spearman_rho} · Mean ρ: ${md.mean_spearman_rho}` : "—"}
          </p>
        </div>
      </div>

      <ValidationMetricsCards validation={clf} />

      {md?.top_drugs?.length > 0 && (
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Top 10 Most Predictable Drugs (of {md.total_drugs})</h2>
              <p>Loaded live from <code>multi_drug_metrics.csv</code>.</p>
            </div>
            <span className="format-tag">GDSC / PHARMACO</span>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.86rem" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid rgba(148,163,184,0.3)", textAlign: "left" }}>
                  <th style={{ padding: "7px" }}>Drug</th>
                  <th style={{ padding: "7px" }}>Samples</th>
                  <th style={{ padding: "7px" }}>R²</th>
                  <th style={{ padding: "7px" }}>Spearman ρ</th>
                  <th style={{ padding: "7px" }}>Threshold ln(IC50)</th>
                </tr>
              </thead>
              <tbody>
                {md.top_drugs.map((d) => (
                  <tr key={d.drug} style={{ borderBottom: "1px solid rgba(148,163,184,0.15)" }}>
                    <td style={{ padding: "7px", fontWeight: 600 }}>{d.drug}</td>
                    <td style={{ padding: "7px" }}>{d.samples}</td>
                    <td style={{ padding: "7px" }}>{d.r2}</td>
                    <td style={{ padding: "7px", fontWeight: 700, color: "#386dd6" }}>{d.spearman_rho}</td>
                    <td style={{ padding: "7px" }}>{d.threshold_ln_ic50}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function SimChart({ continuous, rotation, horizon }) {
  const W = 680;
  const H = 260;
  const padL = 48;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const pw = W - padL - padR;
  const ph = H - padT - padB;
  const x = (d) => padL + (d / Math.max(1, horizon)) * pw;
  const y = (v) => padT + ph - (Math.min(100, Math.max(0, v)) / 100) * ph;
  const poly = (pts, key) => pts.map((p) => `${x(p.day).toFixed(1)},${y(p[key]).toFixed(1)}`).join(" ");

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", background: "#ffffff", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
      {[0, 25, 50, 75, 100].map((v) => (
        <g key={v}>
          <line x1={padL} y1={y(v)} x2={W - padR} y2={y(v)} stroke="#e2e8f0" strokeWidth="1" />
          <text x={padL - 8} y={y(v) + 4} textAnchor="end" fontSize="10" fill="#475569">{v}%</text>
        </g>
      ))}
      <line x1={padL} y1={padT + ph} x2={W - padR} y2={padT + ph} stroke="#94a3b8" strokeWidth="1.2" />
      <line x1={padL} y1={padT} x2={padL} y2={padT + ph} stroke="#94a3b8" strokeWidth="1.2" />

      {/* Continuous Total (dashed red) */}
      <polyline fill="none" stroke="#dc2626" strokeWidth="2.4" strokeDasharray="6 4" points={poly(continuous, "total")} />
      {/* Continuous Resistant (thin light red) */}
      <polyline fill="none" stroke="#f87171" strokeWidth="1.8" points={poly(continuous, "resistant")} />
      {/* Rotation Total (solid teal) */}
      <polyline fill="none" stroke="#0b8c81" strokeWidth="2.6" points={poly(rotation, "total")} />
      {/* Rotation Resistant (solid blue) */}
      <polyline fill="none" stroke="#386dd6" strokeWidth="2" points={poly(rotation, "resistant")} />

      <text x={padL + pw / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="#0f172a" fontWeight="600">
        Simulation Time (Days)
      </text>
      <text transform={`translate(14, ${padT + ph / 2}) rotate(-90)`} textAnchor="middle" fontSize="11" fill="#0f172a" fontWeight="600">
        Tumor Burden (%)
      </text>
    </svg>
  );
}

export function LiveTherapySimulatorPanel({ mlResult = null }) {
  const topSens = mlResult?.multi_drug_summary?.top_sensitive || [];
  const drugAName = topSens[0]?.drug || "Drug A";
  const drugBName = topSens[1]?.drug || "Drug B";
  const vafSum = mlResult?.vaf_summary;
  const totalClones = (vafSum?.trunk_clones_ge_25pct || 0) + (vafSum?.branch_clones_lt_25pct || 0);
  const reportResPct = totalClones > 0
    ? Math.min(40, Math.max(2, Math.round((vafSum.branch_clones_lt_25pct / totalClones) * 100)))
    : null;

  const [rotationDays, setRotationDays] = useState(14);
  const [initResPct, setInitResPct] = useState(reportResPct ?? 12);
  const [killA, setKillA] = useState(0.095);
  const [killB, setKillB] = useState(0.075);
  const [horizon, setHorizon] = useState(120);
  const [sim, setSim] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const runSim = async (overrides = {}) => {
    setBusy(true);
    setError("");
    const rPct = (overrides.initResPct ?? initResPct) / 100;
    try {
      const data = await simulateTherapy({
        initial_sensitive: Number((1 - rPct).toFixed(3)),
        initial_resistant: Number(rPct.toFixed(3)),
        rotation_period_days: overrides.rotationDays ?? rotationDays,
        kill_rate_drug_a: overrides.killA ?? killA,
        kill_rate_drug_b_res: overrides.killB ?? killB,
        horizon_days: overrides.horizon ?? horizon,
      });
      setSim(data);
    } catch (e) {
      setError(e.response?.data?.error || e.message || "Simulation failed");
    } finally {
      setBusy(false);
    }
  };

  const syncKey = `${mlResult?.filename || ""}|${reportResPct ?? ""}|${drugAName}|${drugBName}`;
  useEffect(() => {
    if (reportResPct !== null) {
      setInitResPct(reportResPct);
      runSim({ initResPct: reportResPct });
    } else {
      runSim();
    }
  }, [syncKey]);

  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>Therapy-Rotation ODE Simulator</h2>
          <p>
            Live 2-clone Lotka-Volterra simulation comparing Continuous <strong>{drugAName}</strong> vs Adaptive <strong>{drugAName} / {drugBName}</strong> Rotation
            {reportResPct !== null && <> · Initial resistant share synced from <strong>{mlResult?.filename}</strong> ({reportResPct}%)</>}.
          </p>
        </div>
        <span className="format-tag">LIVE ODE</span>
      </div>

      <div style={{ display: "grid", gap: "0.75rem", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", marginBottom: "1rem" }}>
        <label style={{ fontSize: "0.82rem" }}>
          Rotation period: <strong>{rotationDays} days</strong>
          <input type="range" min="4" max="30" step="2" value={rotationDays} onChange={(e) => setRotationDays(Number(e.target.value))} style={{ width: "100%" }} />
        </label>
        <label style={{ fontSize: "0.82rem" }}>
          Initial resistant clone: <strong>{initResPct}%</strong>
          <input type="range" min="2" max="40" step="1" value={initResPct} onChange={(e) => setInitResPct(Number(e.target.value))} style={{ width: "100%" }} />
        </label>
        <label style={{ fontSize: "0.82rem" }}>
          {drugAName} kill rate: <strong>{killA.toFixed(3)}</strong>
          <input type="range" min="0.04" max="0.16" step="0.005" value={killA} onChange={(e) => setKillA(Number(e.target.value))} style={{ width: "100%" }} />
        </label>
        <label style={{ fontSize: "0.82rem" }}>
          {drugBName} (rot.) kill rate: <strong>{killB.toFixed(3)}</strong>
          <input type="range" min="0.03" max="0.14" step="0.005" value={killB} onChange={(e) => setKillB(Number(e.target.value))} style={{ width: "100%" }} />
        </label>
        <label style={{ fontSize: "0.82rem" }}>
          Horizon: <strong>{horizon} days</strong>
          <input type="range" min="60" max="240" step="20" value={horizon} onChange={(e) => setHorizon(Number(e.target.value))} style={{ width: "100%" }} />
        </label>
      </div>

      <button className="btn primary" type="button" onClick={() => runSim()} disabled={busy} style={{ marginBottom: "1rem" }}>
        {busy ? "Simulating ODE…" : "Run Therapy Simulation"}
      </button>

      {error && <div className="error-message" style={{ marginBottom: "1rem" }}>{error}</div>}

      {sim && (
        <>
          <div style={{ display: "grid", gap: "0.75rem", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", marginBottom: "1rem" }}>
            <div style={{ padding: "0.7rem", borderRadius: "8px", border: "1px solid rgba(11,140,129,0.35)" }}>
              <span style={{ fontSize: "0.75rem", opacity: 0.78 }}>Resistant Clone Suppression</span>
              <div style={{ fontSize: "1.35rem", fontWeight: 800, color: "#0b8c81" }}>
                {sim.summary.resistant_suppression_pct}%
              </div>
            </div>
            <div style={{ padding: "0.7rem", borderRadius: "8px", border: "1px solid rgba(56,109,214,0.35)" }}>
              <span style={{ fontSize: "0.75rem", opacity: 0.78 }}>Total Burden Reduction</span>
              <div style={{ fontSize: "1.35rem", fontWeight: 800, color: "#386dd6" }}>
                {sim.summary.total_burden_reduction_pct}%
              </div>
            </div>
            <div style={{ padding: "0.7rem", borderRadius: "8px", border: "1px solid rgba(220,38,38,0.3)" }}>
              <span style={{ fontSize: "0.75rem", opacity: 0.78 }}>Continuous Final Burden</span>
              <div style={{ fontSize: "1.35rem", fontWeight: 800, color: "#dc2626" }}>
                {sim.summary.continuous_final_total_pct}%
              </div>
            </div>
            <div style={{ padding: "0.7rem", borderRadius: "8px", border: "1px solid rgba(11,140,129,0.35)" }}>
              <span style={{ fontSize: "0.75rem", opacity: 0.78 }}>Rotation Final Burden</span>
              <div style={{ fontSize: "1.35rem", fontWeight: 800, color: "#0b8c81" }}>
                {sim.summary.rotation_final_total_pct}%
              </div>
            </div>
          </div>

          <SimChart continuous={sim.continuous} rotation={sim.rotation} horizon={horizon} />

          <div style={{ display: "flex", flexWrap: "wrap", gap: "1rem", fontSize: "0.8rem", marginTop: "0.6rem" }}>
            <span><strong style={{ color: "#dc2626" }}>---</strong> Continuous Total Burden</span>
            <span><strong style={{ color: "#f87171" }}>—</strong> Continuous Resistant Clone</span>
            <span><strong style={{ color: "#0b8c81" }}>—</strong> Rotation Total Burden</span>
            <span><strong style={{ color: "#386dd6" }}>—</strong> Rotation Resistant Clone</span>
          </div>
        </>
      )}
    </section>
  );
}

export function LiveEvidencePanel({ matchedGenes = [] }) {
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const genesKey = matchedGenes.join(",");
  useEffect(() => {
    let active = true;
    setLoading(true);
    getGroundedEvidence(matchedGenes)
      .then((d) => active && setPayload(d))
      .catch((e) => active && setError(e.response?.data?.error || e.message || "Failed to load evidence"))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [genesKey]);

  if (loading) return <section className="panel"><p>Loading grounded CIVIC / COSMIC / Reactome evidence…</p></section>;
  if (error) return <section className="panel"><div className="error-message">{error}</div></section>;

  const records = payload?.evidence || [];
  const features = payload?.top_model_features || [];
  const maxImp = Math.max(0.001, ...features.map((f) => f.importance));

  return (
    <div style={{ display: "grid", gap: "1rem" }}>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Grounded Evidence Library (Zero Hallucinations)</h2>
            <p>
              Verified reference citations strictly from <strong>CIVIC</strong>, <strong>COSMIC</strong>, and <strong>Reactome</strong>.
              {matchedGenes.length > 0 && <> Highlighting matches for: <strong>{matchedGenes.join(", ")}</strong></>}
            </p>
          </div>
          <span className="format-tag">VERIFIED DBs</span>
        </div>

        <div style={{ display: "grid", gap: "0.75rem", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
          {records.map((item) => (
            <article
              key={item.citation_id}
              style={{
                padding: "0.9rem",
                borderRadius: "8px",
                border: item.matched_input ? "1.5px solid #0b8c81" : "1px solid rgba(148,163,184,0.28)",
                background: item.matched_input ? "rgba(11,140,129,0.06)" : "transparent",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", marginBottom: "0.35rem" }}>
                <span style={{ fontSize: "0.72rem", fontWeight: 700, padding: "2px 7px", borderRadius: "999px", background: "rgba(56,109,214,0.12)", color: "#386dd6" }}>
                  {item.source} · {item.citation_id}
                </span>
                {item.matched_input && (
                  <span style={{ fontSize: "0.7rem", fontWeight: 700, color: "#0b8c81" }}>MATCHED</span>
                )}
              </div>
              <strong style={{ display: "block", fontSize: "0.92rem", marginBottom: "0.2rem" }}>{item.gene_or_pathway}</strong>
              <p style={{ margin: "0 0 0.35rem", fontSize: "0.8rem", opacity: 0.85 }}>{item.summary}</p>
              <div style={{ fontSize: "0.76rem", opacity: 0.82 }}>
                <strong>Pathway:</strong> {item.pathway}<br />
                <strong>Drug context:</strong> {item.drug}
              </div>
              <a href={item.url} target="_blank" rel="noreferrer" style={{ display: "inline-block", marginTop: "0.45rem", fontSize: "0.78rem", color: "#386dd6", fontWeight: 600 }}>
                Open source record →
              </a>
            </article>
          ))}
        </div>
      </section>

      {features.length > 0 && (
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Top 20 Model Features (Cisplatin Random Forest)</h2>
              <p>Real feature importances loaded from <code>model3_cisplatin_top100_features.csv</code>.</p>
            </div>
            <span className="format-tag">EXPLAINABILITY</span>
          </div>
          <div style={{ display: "grid", gap: "0.4rem" }}>
            {features.map((f) => (
              <div key={f.feature} style={{ display: "grid", gridTemplateColumns: "180px 1fr 64px", gap: "0.5rem", alignItems: "center", fontSize: "0.8rem" }}>
                <span style={{ fontWeight: f.matched_input ? 800 : 600, color: f.matched_input ? "#0b8c81" : "inherit" }}>
                  {f.feature}{f.matched_input ? " ★" : ""}
                </span>
                <div style={{ background: "rgba(148,163,184,0.18)", borderRadius: "999px", height: "8px", overflow: "hidden" }}>
                  <div
                    style={{
                      width: `${Math.max(3, (f.importance / maxImp) * 100)}%`,
                      height: "100%",
                      borderRadius: "999px",
                      background: f.type === "tissue" ? "#7554bb" : "#0b8c81",
                    }}
                  />
                </div>
                <span style={{ textAlign: "right", opacity: 0.8 }}>{f.importance.toFixed(4)}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function LiveHistoryPanel() {
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getHistory();
      setRuns(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(e.response?.data?.error || e.message || "Failed to load MongoDB history");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>MongoDB Analysis History</h2>
          <p>Latest saved `.vcf`, `.maf`, and `.pdf` analysis runs persisted in MongoDB.</p>
        </div>
        <button className="btn secondary" type="button" onClick={load} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {error && <div className="error-message" style={{ marginBottom: "0.75rem" }}>{error}</div>}

      {!loading && runs.length === 0 ? (
        <p style={{ margin: 0, fontSize: "0.9rem", opacity: 0.8 }}>No saved runs yet. Upload a file on Overview to persist a run.</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.84rem" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid rgba(148,163,184,0.3)", textAlign: "left" }}>
                <th style={{ padding: "8px" }}>File</th>
                <th style={{ padding: "8px" }}>Type</th>
                <th style={{ padding: "8px" }}>Sample</th>
                <th style={{ padding: "8px" }}>Matched Genes</th>
                <th style={{ padding: "8px" }}>Cisplatin</th>
                <th style={{ padding: "8px" }}>COSMIC Sim</th>
                <th style={{ padding: "8px" }}>Saved At</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r._id} style={{ borderBottom: "1px solid rgba(148,163,184,0.15)" }}>
                  <td style={{ padding: "8px", fontWeight: 600 }}>{r.filename}</td>
                  <td style={{ padding: "8px" }}>{r.inputType}</td>
                  <td style={{ padding: "8px" }}>{r.sampleId || "—"}</td>
                  <td style={{ padding: "8px" }}>{r.matchedGenes?.length ? r.matchedGenes.join(", ") : "—"}</td>
                  <td style={{ padding: "8px" }}>
                    {r.cisplatinResult
                      ? `${Number(r.cisplatinResult.predicted_ln_ic50).toFixed(3)} (${r.cisplatinResult.status})`
                      : "—"}
                  </td>
                  <td style={{ padding: "8px", fontWeight: 600, color: "#0b8c81" }}>
                    {r.cosmicSignatures?.cosine_similarity !== undefined && r.cosmicSignatures?.cosine_similarity !== null
                      ? Number(r.cosmicSignatures.cosine_similarity).toFixed(4)
                      : "—"}
                  </td>
                  <td style={{ padding: "8px", opacity: 0.78 }}>
                    {r.createdAt ? new Date(r.createdAt).toLocaleString() : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const TISSUE_OPTIONS = ["", "Lung", "Breast", "Pancreas", "Lymphoid", "Bone", "Bowel", "Myeloid", "Bladder/Urinary Tract", "Peripheral Nervous System"];

export function LiveManualDrugPanel({ mlResult = null }) {
  const detectedGenes = mlResult?.matched_genes || [];
  const detectedTissueRaw = mlResult?.matched_tissues?.[0] || "";
  const detectedTissue = detectedTissueRaw.replace(/^TISSUE_/i, "");

  const [genesText, setGenesText] = useState(detectedGenes.join(", "));
  const [tissue, setTissue] = useState(detectedTissue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const syncKey = `${mlResult?.filename || ""}|${detectedGenes.join(",")}|${detectedTissue}`;
  useEffect(() => {
    if (!mlResult) return;
    setGenesText(detectedGenes.join(", "));
    setTissue(detectedTissue);
    if (mlResult.multi_drug_summary) {
      setResult({
        total_drugs: mlResult.multi_drug_summary.total_drugs,
        top_sensitive: mlResult.multi_drug_summary.top_sensitive || [],
        top_resistant: mlResult.multi_drug_summary.top_resistant || [],
        fromReport: true,
      });
    }
  }, [syncKey]);

  const handlePredict = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);
    const genes = genesText.split(",").map((g) => g.trim()).filter(Boolean);
    const tissues = tissue ? [tissue] : [];
    try {
      const data = await predictAllDrugs(genes, tissues);
      setResult({ ...data, fromReport: false });
    } catch (err) {
      setError(err.response?.data?.details?.detail || err.response?.data?.error || err.message || "Prediction failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel" style={{ marginTop: "1rem", overflow: "hidden" }}>
      <div className="panel-heading">
        <div>
          <h2>272-Drug Sensitivity Explorer</h2>
          <p>
            {mlResult
              ? <>Synced with current report: <strong>{mlResult.filename}</strong> ({detectedGenes.length} matched gene{detectedGenes.length === 1 ? "" : "s"}). Edit below to test custom scenarios.</>
              : "Upload a file on Overview to auto-fill, or enter mutated genes and tissue type below."}
          </p>
        </div>
        <span className="format-tag">272 DRUGS</span>
      </div>

      <form
        onSubmit={handlePredict}
        style={{
          display: "grid",
          gap: "0.75rem",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          alignItems: "end",
          marginBottom: "1rem",
        }}
      >
        <label style={{ fontSize: "0.82rem", minWidth: 0 }}>
          Genes (comma-separated)
          <input
            type="text"
            value={genesText}
            onChange={(e) => setGenesText(e.target.value)}
            placeholder="e.g. BRCA1, TP53, CASZ1"
            style={{ width: "100%", boxSizing: "border-box", marginTop: "4px", padding: "0.5rem 0.7rem", borderRadius: "6px", border: "1px solid #cbd5e1", background: "#ffffff", color: "#0f172a" }}
          />
        </label>
        <label style={{ fontSize: "0.82rem", minWidth: 0 }}>
          Tissue Type
          <select
            value={tissue}
            onChange={(e) => setTissue(e.target.value)}
            style={{ width: "100%", boxSizing: "border-box", marginTop: "4px", padding: "0.5rem 0.7rem", borderRadius: "6px", border: "1px solid #cbd5e1", background: "#ffffff", color: "#0f172a" }}
          >
            {TISSUE_OPTIONS.map((t) => (
              <option key={t || "none"} value={t}>{t || "Any / Unspecified"}</option>
            ))}
          </select>
        </label>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button className="btn primary" type="submit" disabled={busy} style={{ width: "100%", justifyContent: "center" }}>
            {busy ? "Ranking drugs…" : "Rank All Drugs"}
          </button>
        </div>
      </form>

      {error && <div className="error-message" style={{ marginBottom: "0.75rem" }}>{error}</div>}

      {result && (
        <div style={{ display: "grid", gap: "1rem", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
          <div>
            <strong style={{ display: "block", marginBottom: "0.4rem", color: "#0b8c81" }}>
              Top {result.top_sensitive?.length || 0} Sensitive (of {result.total_drugs})
              {result.fromReport && <span style={{ fontSize: "0.72rem", fontWeight: 500, marginLeft: "6px", opacity: 0.75 }}>(Current Report)</span>}
            </strong>
            <ul style={{ margin: 0, paddingLeft: "1.1rem", fontSize: "0.84rem" }}>
              {(result.top_sensitive || []).map((d) => (
                <li key={d.drug}><strong>{d.drug}</strong> · ln(IC50) {d.predicted_ln_ic50} ({d.status})</li>
              ))}
            </ul>
          </div>
          <div>
            <strong style={{ display: "block", marginBottom: "0.4rem", color: "#dc2626" }}>
              Top {result.top_resistant?.length || 0} Resistant (of {result.total_drugs})
              {result.fromReport && <span style={{ fontSize: "0.72rem", fontWeight: 500, marginLeft: "6px", opacity: 0.75 }}>(Current Report)</span>}
            </strong>
            <ul style={{ margin: 0, paddingLeft: "1.1rem", fontSize: "0.84rem" }}>
              {(result.top_resistant || []).map((d) => (
                <li key={d.drug}><strong>{d.drug}</strong> · ln(IC50) {d.predicted_ln_ic50} ({d.status})</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
