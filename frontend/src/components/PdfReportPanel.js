import React, { useRef, useState } from "react";
import { analyzePdfReport } from "../api";

function formatDrugItem(item) {
  if (typeof item === "string") return item;
  if (!item || typeof item !== "object") return String(item);
  const name = item.drug || item.name || item.drug_name || JSON.stringify(item);
  const score =
    item.predicted_ln_ic50 ?? item.ln_ic50 ?? item.score ?? item.ic50;
  return score !== undefined ? `${name} (${Number(score).toFixed(2)})` : name;
}

export default function PdfReportPanel() {
  const inputRef = useRef(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedFile || loading) return;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const data = await analyzePdfReport(selectedFile);
      setResult(data);
    } catch (err) {
      setError(
        err.response?.data?.details?.detail ||
          err.response?.data?.error ||
          err.message ||
          "PDF analysis failed."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="panel" style={{ marginTop: "1rem" }}>
      <div className="panel-heading">
        <div>
          <h2>PDF Report Drug-Resistance Analysis</h2>
          <p>Upload a clinical/genomic PDF report to predict Cisplatin &amp; multi-drug sensitivity.</p>
        </div>
        <span className="format-tag">PDF</span>
      </div>

      <form onSubmit={handleSubmit} style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", alignItems: "center", marginBottom: "1rem" }}>
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,application/pdf"
          disabled={loading}
          onChange={(e) => {
            setSelectedFile(e.target.files[0] || null);
            setError("");
          }}
        />
        <button
          className="btn primary"
          type="submit"
          disabled={!selectedFile || loading}
        >
          {loading ? "Analyzing PDF…" : "Analyze PDF Report"}
        </button>
        {selectedFile && (
          <button
            className="text-button"
            type="button"
            disabled={loading}
            onClick={() => {
              setSelectedFile(null);
              setResult(null);
              setError("");
              if (inputRef.current) inputRef.current.value = "";
            }}
          >
            Clear
          </button>
        )}
      </form>

      {error && (
        <div role="alert" className="error-message" style={{ marginBottom: "1rem" }}>
          {error}
        </div>
      )}

      {result && (
        <div style={{ display: "grid", gap: "1rem", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
          <div style={{ padding: "0.85rem", border: "1px solid rgba(148,163,184,0.2)", borderRadius: "8px" }}>
            <strong style={{ display: "block", marginBottom: "0.35rem" }}>Matched Genes</strong>
            <p style={{ margin: 0, fontSize: "0.9rem" }}>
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

          {result.note && (
            <div style={{ gridColumn: "1 / -1", padding: "0.85rem", border: "1px solid rgba(148,163,184,0.2)", borderRadius: "8px", fontSize: "0.88rem" }}>
              <strong>Note:</strong> {result.note}
            </div>
          )}
        </div>
      )}

      <div style={{ marginTop: "1.25rem" }}>
        <strong style={{ display: "block", marginBottom: "0.5rem" }}>Clonal Evolution Tree &amp; Fishplot</strong>
        <img
          src="/clonal_tree_and_fishplot.png"
          alt="Clonal Evolution Tree and Fishplot"
          style={{ width: "100%", maxWidth: "100%", borderRadius: "8px", border: "1px solid rgba(148,163,184,0.2)" }}
        />
      </div>
    </section>
  );
}
