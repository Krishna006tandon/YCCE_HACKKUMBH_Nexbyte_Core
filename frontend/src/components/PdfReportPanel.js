import React, { useRef, useState } from "react";
import { analyzeUploadedFile } from "../api";
import ClonalPlots from "./ClonalPlots";
import { SignatureBreakdown } from "./CosmicSimilarityPanel";
import BodyHeatmap from "./BodyHeatmap";
import { exportReportCsv, exportReportMarkdown, exportReportPdf } from "../utils/exportReport";

function formatDrugItem(item) {
  if (typeof item === "string") return item;
  if (!item || typeof item !== "object") return String(item);
  const name = item.drug || item.name || item.drug_name || JSON.stringify(item);
  const score =
    item.predicted_ln_ic50 ?? item.ln_ic50 ?? item.score ?? item.ic50;
  return score !== undefined ? `${name} (${Number(score).toFixed(2)})` : name;
}

export default function PdfReportPanel({ externalResult = null, externalBusy = false, externalError = "" }) {
  const inputRef = useRef(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [localResult, setLocalResult] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedFile || loading) return;
    setLoading(true);
    setError("");
    setLocalResult(null);
    try {
      const data = await analyzeUploadedFile(selectedFile);
      setLocalResult(data);
    } catch (err) {
      setError(
        err.response?.data?.details?.detail ||
          err.response?.data?.error ||
          err.message ||
          "Analysis failed."
      );
    } finally {
      setLoading(false);
    }
  };

  const result = localResult || externalResult;
  const activeError = error || externalError;
  const isBusy = loading || externalBusy;

  return (
    <section className="panel" style={{ marginTop: "1rem" }}>
      <div className="panel-heading">
        <div>
          <h2>ML Drug-Resistance &amp; PDF Report Analysis</h2>
          <p>
            Automatically triggered when you upload a <strong>.MAF / .VCF</strong> above, or upload a clinical <strong>.PDF</strong> report below.
          </p>
        </div>
        <span className="format-tag">{result?.input_type || "PDF / MAF / VCF"}</span>
      </div>

      <form onSubmit={handleSubmit} style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", alignItems: "center", marginBottom: "1rem" }}>
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.maf,.vcf,application/pdf"
          disabled={isBusy}
          onChange={(e) => {
            setSelectedFile(e.target.files[0] || null);
            setError("");
          }}
        />
        <button
          className="btn primary"
          type="submit"
          disabled={!selectedFile || isBusy}
        >
          {loading ? "Running ML models…" : "Analyze Report / File"}
        </button>
        {(selectedFile || localResult) && (
          <button
            className="text-button"
            type="button"
            disabled={isBusy}
            onClick={() => {
              setSelectedFile(null);
              setLocalResult(null);
              setError("");
              if (inputRef.current) inputRef.current.value = "";
              window.location.reload();
            }}
          >
            Clear
          </button>
        )}
        {result && (
          <div style={{ marginLeft: "auto", display: "flex", gap: "0.5rem" }}>
            <button
              className="btn secondary"
              type="button"
              onClick={() => exportReportCsv(result)}
            >
              ↓ Export CSV
            </button>
            <button
              className="btn secondary"
              type="button"
              onClick={() => exportReportMarkdown(result)}
            >
              ↓ Export .MD
            </button>
            <button
              className="btn secondary"
              type="button"
              onClick={() => exportReportPdf(result)}
            >
              ↓ Export PDF
            </button>
          </div>
        )}
      </form>

      {externalBusy && !loading && (
        <div style={{ marginBottom: "1rem", fontSize: "0.9rem", opacity: 0.85 }}>
          Running live Python ML models (Cisplatin + multi-drug resistance)…
        </div>
      )}

      {activeError && (
        <div role="alert" className="error-message" style={{ marginBottom: "1rem" }}>
          {activeError}
        </div>
      )}

      {result && (
        <div style={{ display: "grid", gap: "1rem", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
          <div style={{ padding: "0.85rem", border: "1px solid rgba(148,163,184,0.2)", borderRadius: "8px" }}>
            <strong style={{ display: "block", marginBottom: "0.35rem" }}>Source &amp; Matched Genes</strong>
            <p style={{ margin: 0, fontSize: "0.9rem" }}>
              <strong>{result.filename}</strong> ({result.input_type})
              <br />
              {result.matched_genes?.length ? result.matched_genes.join(", ") : "None detected"}
            </p>
          </div>

          <div style={{ padding: "0.85rem", border: "1px solid rgba(148,163,184,0.2)", borderRadius: "8px" }}>
            <strong style={{ display: "block", marginBottom: "0.35rem" }}>Matched Tissues</strong>
            <p style={{ margin: 0, fontSize: "0.9rem" }}>
              {result.matched_tissues?.length ? result.matched_tissues.join(", ") : "None detected"}
            </p>
          </div>

          <div style={{ padding: "0.85rem", border: "1px solid rgba(148,163,184,0.2)", borderRadius: "8px" }}>
            <strong style={{ display: "block", marginBottom: "0.35rem" }}>Cisplatin Prediction</strong>
            <p style={{ margin: 0, fontSize: "0.9rem" }}>
              ln(IC50):{" "}
              <strong>
                {result.cisplatin_prediction?.predicted_ln_ic50 !== undefined
                  ? Number(result.cisplatin_prediction.predicted_ln_ic50).toFixed(3)
                  : "N/A"}
              </strong>
              <br />
              Status: <strong>{result.cisplatin_prediction?.status || "N/A"}</strong>
            </p>
          </div>

          <div style={{ padding: "0.85rem", border: "1px solid rgba(148,163,184,0.2)", borderRadius: "8px" }}>
            <strong style={{ display: "block", marginBottom: "0.35rem" }}>Top Sensitive Drugs</strong>
            <ul style={{ margin: 0, paddingLeft: "1.1rem", fontSize: "0.88rem" }}>
              {(result.multi_drug_summary?.top_sensitive || []).map((item, idx) => (
                <li key={idx}>{formatDrugItem(item)}</li>
              ))}
            </ul>
          </div>

          <div style={{ padding: "0.85rem", border: "1px solid rgba(148,163,184,0.2)", borderRadius: "8px" }}>
            <strong style={{ display: "block", marginBottom: "0.35rem" }}>Top Resistant Drugs</strong>
            <ul style={{ margin: 0, paddingLeft: "1.1rem", fontSize: "0.88rem" }}>
              {(result.multi_drug_summary?.top_resistant || []).map((item, idx) => (
                <li key={idx}>{formatDrugItem(item)}</li>
              ))}
            </ul>
          </div>

          <div style={{ gridColumn: "1 / -1", padding: "1rem", border: `1px solid ${result.cosmic_signatures ? "#99f6e4" : "#fde68a"}`, borderRadius: "10px", background: result.cosmic_signatures ? "#f0fdfa" : "#fffbeb" }}>
            {result.cosmic_signatures ? (
              <SignatureBreakdown signatures={result.cosmic_signatures} />
            ) : (
              <div style={{ display: "grid", gap: "0.4rem", fontSize: "0.88rem" }}>
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                  <strong>COSMIC v3.4 Cosine Similarity</strong>
                  {result.cosmic_reference_summary && (
                    <span style={{ fontSize: "0.76rem", padding: "2px 8px", borderRadius: "999px", background: "rgba(56,189,248,0.16)", color: "#38bdf8", border: "1px solid rgba(56,189,248,0.35)" }}>
                      Model 1 Cohort Mean: {result.cosmic_reference_summary.mean_cosine_similarity} ({result.cosmic_reference_summary.reference_samples} samples)
                    </span>
                  )}
                </div>
                <p style={{ margin: 0, opacity: 0.85 }}>
                  Uploaded sample ID <strong>{result.sample_id || "unknown"}</strong> is not in the pre-fitted COSMIC v3.4 reference matrix (e.g. <code>TCGA-3C-AALI-01</code>).
                  {result.cosmic_reference_summary && (
                    <> Live Model 1 HQ90 cohort cosine similarity range: <strong>{result.cosmic_reference_summary.min_cosine_similarity}</strong> – <strong>{result.cosmic_reference_summary.max_cosine_similarity}</strong>.</>
                  )}{" "}
                  Open the <strong>Mutational signatures</strong> tab to look up any reference TCGA sample ID.
                </p>
              </div>
            )}
          </div>

          {result.vaf_summary && (
            <div style={{ gridColumn: result.note ? "span 1" : "1 / -1", padding: "0.9rem", border: "1px solid #e2e8f0", borderRadius: "10px", background: "#f8fafc" }}>
              <strong style={{ display: "block", marginBottom: "0.35rem" }}>VAF Clonal Summary</strong>
              <p style={{ margin: 0, fontSize: "0.9rem" }}>
                Mean VAF: <strong>{result.vaf_summary.mean_vaf}</strong>
                <br />
                Trunk (≥25%): <strong>{result.vaf_summary.trunk_clones_ge_25pct}</strong> · Branch (&lt;25%):{" "}
                <strong>{result.vaf_summary.branch_clones_lt_25pct}</strong>
              </p>
            </div>
          )}

          {result.note && (
            <div style={{ gridColumn: result.vaf_summary ? "span 2" : "1 / -1", padding: "0.9rem", border: "1px solid #e2e8f0", borderRadius: "10px", background: "#f8fafc", fontSize: "0.88rem", display: "flex", alignItems: "center" }}>
              <div>
                <strong>Note:</strong> {result.note}
                {result.dbSaved && <span style={{ marginLeft: "0.6rem", color: "#0f766e", fontWeight: 600 }}>(Saved to MongoDB)</span>}
              </div>
            </div>
          )}
        </div>
      )}

      <BodyHeatmap
        matchedTissues={result?.matched_tissues || []}
        matchedGenes={result?.matched_genes || []}
        resistanceStatus={result?.cisplatin_prediction?.status || ""}
        predictedIc50={result?.cisplatin_prediction?.predicted_ln_ic50 ?? null}
      />
      <ClonalPlots clonalEvolution={result?.clonal_evolution} />
    </section>
  );
}
