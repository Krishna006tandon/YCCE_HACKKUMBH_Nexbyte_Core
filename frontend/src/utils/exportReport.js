function csvCell(val) {
  const s = val === null || val === undefined ? "" : String(val);
  return `"${s.replace(/"/g, '""')}"`;
}

export function exportReportCsv(result) {
  if (!result) return;
  const rows = [
    ["Section", "Key", "Value", "Extra"],
    ["Summary", "Filename", result.filename, result.input_type],
    ["Summary", "Sample ID", result.sample_id || "", ""],
    ["Summary", "Total Mutations", result.total_mutations ?? "", ""],
    ["Summary", "Matched Tissues", (result.matched_tissues || []).join("; "), ""],
    ["Summary", "Matched Genes", (result.matched_genes || []).join("; "), ""],
    ["Prediction", "Predicted ln(IC50)", result.cisplatin_prediction?.predicted_ln_ic50 ?? "", result.cisplatin_prediction?.status || ""],
    ["COSMIC", "Reference Sample", result.cosmic_signatures?.sample_id || "", result.cosmic_signatures?.method || ""],
    ["COSMIC", "Cosine Similarity", result.cosmic_signatures?.cosine_similarity ?? "", "Target >= 0.90"],
  ];

  if (result.vaf_summary) {
    rows.push(["VAF", "Mean VAF", result.vaf_summary.mean_vaf, `Count: ${result.vaf_summary.count_with_vaf}`]);
    rows.push(["VAF", "Trunk Clones (>=25%)", result.vaf_summary.trunk_clones_ge_25pct, ""]);
    rows.push(["VAF", "Branch Clones (<25%)", result.vaf_summary.branch_clones_lt_25pct, ""]);
  }

  for (const [sig, val] of Object.entries(result.cosmic_signatures?.active_signatures || {})) {
    rows.push(["COSMIC Signature", sig, val, ""]);
  }

  for (const n of result.clonal_evolution?.nodes || []) {
    rows.push(["Clonal Node", n.id, `${n.label}: ${n.sublabel}`, `Level ${n.level} | Parent: ${n.parent || "root"}`]);
  }

  for (const d of result.multi_drug_summary?.top_sensitive || []) {
    rows.push(["Top Sensitive Drug", d.drug, d.predicted_ln_ic50, d.status]);
  }

  for (const d of result.multi_drug_summary?.top_resistant || []) {
    rows.push(["Top Resistant Drug", d.drug, d.predicted_ln_ic50, d.status]);
  }

  const csv = rows.map((r) => r.map(csvCell).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const base = (result.filename || "med03_report").replace(/\.[^.]+$/, "");
  a.href = url;
  a.download = `${base}_analysis.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportReportPdf(result) {
  if (!result) return;
  const win = window.open("", "_blank", "width=900,height=720");
  if (!win) {
    alert("Please allow popups to generate the printable PDF report.");
    return;
  }

  const tissues = (result.matched_tissues || []).map((t) => t.replace(/^TISSUE_/i, "")).join(", ") || "None detected";
  const genes = (result.matched_genes || []).join(", ") || "None detected";
  const cosmic = result.cosmic_signatures;
  const sensRows = (result.multi_drug_summary?.top_sensitive || [])
    .map((d) => `<tr><td>${d.drug}</td><td>${d.predicted_ln_ic50}</td><td style="color:#0f766e;font-weight:700">${d.status}</td></tr>`)
    .join("");
  const resRows = (result.multi_drug_summary?.top_resistant || [])
    .map((d) => `<tr><td>${d.drug}</td><td>${d.predicted_ln_ic50}</td><td style="color:#b91c1c;font-weight:700">${d.status}</td></tr>`)
    .join("");
  const nodeRows = (result.clonal_evolution?.nodes || [])
    .map((n) => `<tr><td>L${n.level}</td><td>${n.label}</td><td>${n.sublabel}</td><td>${n.parent || "root"}</td></tr>`)
    .join("");
  const sigRows = Object.entries(cosmic?.active_signatures || {})
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `<tr><td>${k}</td><td>${Number(v).toFixed(2)}</td></tr>`)
    .join("");

  win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>MED-03 Analysis Report — ${result.filename}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; margin: 28px; line-height: 1.45; }
    h1 { margin: 0; font-size: 20px; color: #0f172a; }
    .sub { color: #475569; font-size: 12px; margin-bottom: 18px; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 18px; }
    .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; background: #f8fafc; }
    .card span { display: block; font-size: 11px; color: #64748b; }
    .card strong { font-size: 14px; }
    h2 { font-size: 14px; margin: 18px 0 8px; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 10px; }
    th, td { border: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; }
    th { background: #f1f5f9; }
    .two { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
    .foot { margin-top: 22px; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 8px; }
  </style>
</head>
<body>
  <h1>MED-03 Computational Oncology Report</h1>
  <div class="sub">Team Nexbyte · HackKumbh 2026 (YCCE Nagpur) · Generated: ${new Date().toLocaleString()}</div>

  <div class="grid">
    <div class="card"><span>File / Type</span><strong>${result.filename} (${result.input_type})</strong></div>
    <div class="card"><span>Detected Tissue</span><strong>${tissues}</strong></div>
    <div class="card"><span>Drug Response</span><strong>${result.cisplatin_prediction?.predicted_ln_ic50 ?? "N/A"} (${result.cisplatin_prediction?.status || "N/A"})</strong></div>
    <div class="card"><span>Sample ID</span><strong>${result.sample_id || "—"}</strong></div>
    <div class="card"><span>COSMIC Cosine Sim</span><strong>${cosmic?.cosine_similarity ?? "N/A"}</strong></div>
    <div class="card"><span>Mutations Parsed</span><strong>${result.total_mutations ?? "—"}</strong></div>
  </div>

  <h2>Matched Model Genes</h2>
  <p style="font-size:12px;margin:0">${genes}</p>

  ${sigRows ? `<h2>Active COSMIC v3.4 Signatures (${cosmic.sample_id})</h2><table><thead><tr><th>Signature</th><th>Activity</th></tr></thead><tbody>${sigRows}</tbody></table>` : ""}

  ${nodeRows ? `<h2>Clonal Evolution Tree (${result.clonal_evolution?.method || ""})</h2><table><thead><tr><th>Level</th><th>Clone</th><th>Detail</th><th>Parent</th></tr></thead><tbody>${nodeRows}</tbody></table>` : ""}

  <div class="two">
    <div>
      <h2>Top Sensitive Drugs</h2>
      <table><thead><tr><th>Drug</th><th>ln(IC50)</th><th>Status</th></tr></thead><tbody>${sensRows || "<tr><td colspan='3'>None</td></tr>"}</tbody></table>
    </div>
    <div>
      <h2>Top Resistant Drugs</h2>
      <table><thead><tr><th>Drug</th><th>ln(IC50)</th><th>Status</th></tr></thead><tbody>${resRows || "<tr><td colspan='3'>None</td></tr>"}</tbody></table>
    </div>
  </div>

  <div class="foot">
    ${result.note || ""}<br/>
    Research use only — not for clinical diagnosis or treatment. Evidence grounded in CIViC, COSMIC v3.4, and Reactome.
  </div>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`);
  win.document.close();
}
