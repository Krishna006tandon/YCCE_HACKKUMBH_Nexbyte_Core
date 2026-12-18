import React, { useState } from "react";
import { getSignatures } from "../api";

export function SignatureBreakdown({ signatures }) {
  if (!signatures) return null;
  const cosine = signatures.cosine_similarity;
  const meetsTarget = cosine !== null && cosine !== undefined && Number(cosine) >= 0.9;
  const entries = Object.entries(signatures.active_signatures || {}).sort((a, b) => b[1] - a[1]);
  const maxVal = entries.length ? Math.max(...entries.map((e) => Number(e[1]) || 0), 1) : 1;

  return (
    <div style={{ display: "grid", gap: "0.75rem" }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "0.5rem" }}>
        <div>
          <span style={{ fontSize: "0.82rem", opacity: 0.78 }}>
            {signatures.method === "live_sbs6_cosine_match" ? "Closest COSMIC Reference Sample" : "Sample ID"}
          </span>
          <div style={{ fontWeight: 700 }}>
            {signatures.sample_id}
            {signatures.method === "live_sbs6_cosine_match" && (
              <span style={{ fontSize: "0.74rem", fontWeight: 500, opacity: 0.75, marginLeft: "0.5rem" }}>
                (Live SBS6 match · {signatures.snv_count} SNVs)
              </span>
            )}
          </div>
        </div>
        <div style={{ textAlign: "right" }}>
          <span style={{ fontSize: "0.82rem", opacity: 0.78 }}>COSMIC v3.4 Cosine Similarity</span>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", justifyContent: "flex-end" }}>
            <strong style={{ fontSize: "1.35rem", color: meetsTarget ? "#34d399" : "#fbbf24" }}>
              {cosine !== null && cosine !== undefined ? Number(cosine).toFixed(4) : "N/A"}
            </strong>
            {cosine !== null && cosine !== undefined && (
              <span
                style={{
                  fontSize: "0.72rem",
                  fontWeight: 700,
                  padding: "2px 8px",
                  borderRadius: "999px",
                  background: meetsTarget ? "rgba(52,211,153,0.16)" : "rgba(251,191,36,0.16)",
                  color: meetsTarget ? "#34d399" : "#fbbf24",
                  border: `1px solid ${meetsTarget ? "rgba(52,211,153,0.4)" : "rgba(251,191,36,0.4)"}`,
                }}
              >
                {meetsTarget ? "≥ 0.90 Target Met" : "Below 0.90"}
              </span>
            )}
          </div>
        </div>
      </div>

      {entries.length > 0 && (
        <div style={{ display: "grid", gap: "0.45rem" }}>
          <strong style={{ fontSize: "0.82rem", opacity: 0.85 }}>Active Mutational Signatures</strong>
          {entries.map(([sig, val]) => (
            <div key={sig} style={{ display: "grid", gridTemplateColumns: "72px 1fr 56px", gap: "0.5rem", alignItems: "center", fontSize: "0.82rem" }}>
              <span style={{ fontWeight: 600 }}>{sig}</span>
              <div style={{ background: "rgba(148,163,184,0.18)", borderRadius: "999px", height: "8px", overflow: "hidden" }}>
                <div
                  style={{
                    width: `${Math.max(4, (Number(val) / maxVal) * 100)}%`,
                    height: "100%",
                    background: "linear-gradient(90deg, #38bdf8, #818cf8)",
                    borderRadius: "999px",
                  }}
                />
              </div>
              <span style={{ textAlign: "right", opacity: 0.85 }}>{Number(val).toFixed(2)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CosmicSimilarityPanel({ initialSignatures = null }) {
  const [sampleId, setSampleId] = useState(initialSignatures?.sample_id || "TCGA-3C-AALI-01");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [lookupResult, setLookupResult] = useState(null);

  const active = lookupResult || initialSignatures;

  const handleLookup = async (e) => {
    e.preventDefault();
    const id = sampleId.trim();
    if (!id || loading) return;
    setLoading(true);
    setError("");
    try {
      const data = await getSignatures(id);
      setLookupResult(data);
    } catch (err) {
      setError(
        err.response?.data?.details?.detail ||
          err.response?.data?.error ||
          err.message ||
          "Sample not found."
      );
      setLookupResult(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="panel" style={{ marginTop: "1rem" }}>
      <div className="panel-heading">
        <div>
          <h2>COSMIC v3.4 Cosine Similarity &amp; Active Signatures</h2>
          <p>Model 1 mutational signature fit against reference COSMIC v3.4 profiles (target ≥ 0.90).</p>
        </div>
        <span className="format-tag">COSMIC v3.4</span>
      </div>

      <form onSubmit={handleLookup} style={{ display: "flex", flexWrap: "wrap", gap: "0.6rem", alignItems: "center", marginBottom: "1rem" }}>
        <input
          type="text"
          value={sampleId}
          onChange={(e) => setSampleId(e.target.value)}
          placeholder="Sample ID (e.g. TCGA-3C-AALI-01)"
          style={{
            flex: "1 1 220px",
            padding: "0.5rem 0.75rem",
            borderRadius: "6px",
            border: "1px solid rgba(148,163,184,0.3)",
            background: "rgba(15,23,42,0.5)",
            color: "inherit",
          }}
        />
        <button className="btn primary" type="submit" disabled={loading || !sampleId.trim()}>
          {loading ? "Loading…" : "Fetch Similarity"}
        </button>
      </form>

      {error && <div role="alert" className="error-message" style={{ marginBottom: "0.75rem" }}>{error}</div>}
      {active ? (
        <SignatureBreakdown signatures={active} />
      ) : (
        <p style={{ margin: 0, fontSize: "0.88rem", opacity: 0.78 }}>
          Upload a `.maf` / `.vcf` file with a matching sample ID or enter a sample ID above to view COSMIC cosine similarity.
        </p>
      )}
    </section>
  );
}
