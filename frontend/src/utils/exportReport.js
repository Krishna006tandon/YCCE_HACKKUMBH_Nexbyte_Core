function csvCell(val) {
  const s = val === null || val === undefined ? "" : String(val);
  return `"${s.replace(/"/g, '""')}"`;
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function baseFilename(result) {
  return (result?.filename || "med03_report").replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "_");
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
  triggerDownload(new Blob([csv], { type: "text/csv;charset=utf-8;" }), `${baseFilename(result)}_analysis.csv`);
}

export function exportReportMarkdown(result) {
  if (!result) return;
  const tissues = (result.matched_tissues || []).map((t) => t.replace(/^TISSUE_/i, "")).join(", ") || "None detected";
  const genes = (result.matched_genes || []).join(", ") || "None detected";
  const cosmic = result.cosmic_signatures;

  const lines = [
    `# MED-03 Computational Oncology Report`,
    `**Team Nexbyte · HackKumbh 2026 (YCCE Nagpur)**`,
    `**Generated:** ${new Date().toLocaleString()}`,
    "",
    "## Patient / File Summary",
    `- **File:** \`${result.filename}\` (${result.input_type})`,
    `- **Sample ID:** \`${result.sample_id || "—"}\``,
    `- **Total Mutations Parsed:** \`${result.total_mutations ?? "—"}\``,
    `- **Detected Tissue Lineage:** ${tissues}`,
    `- **Matched Model Genes:** ${genes}`,
    `- **Drug Response Prediction:** \`${result.cisplatin_prediction?.predicted_ln_ic50 ?? "N/A"}\` (**${result.cisplatin_prediction?.status || "N/A"}**)`,
    "",
  ];

  if (cosmic) {
    lines.push("## COSMIC v3.4 Mutational Signatures");
    lines.push(`- **Reference Sample:** \`${cosmic.sample_id}\` (${cosmic.method || "reference"})`);
    lines.push(`- **Cosine Similarity:** **\`${cosmic.cosine_similarity ?? "N/A"}\`** (Target >= 0.90)`);
    const sigEntries = Object.entries(cosmic.active_signatures || {}).sort((a, b) => b[1] - a[1]);
    if (sigEntries.length) {
      lines.push("", "| Signature | Activity |", "| :--- | :---: |");
      for (const [k, v] of sigEntries) lines.push(`| ${k} | ${Number(v).toFixed(2)} |`);
    }
    lines.push("");
  }

  if (result.vaf_summary) {
    lines.push("## VAF Clonal Summary");
    lines.push(`- **Mean VAF:** \`${result.vaf_summary.mean_vaf}\` (n = ${result.vaf_summary.count_with_vaf})`);
    lines.push(`- **Trunk Clones (≥25%):** \`${result.vaf_summary.trunk_clones_ge_25pct}\``);
    lines.push(`- **Branch Clones (<25%):** \`${result.vaf_summary.branch_clones_lt_25pct}\``);
    lines.push("");
  }

  const nodes = result.clonal_evolution?.nodes || [];
  if (nodes.length) {
    lines.push(`## Clonal Evolution Tree (${result.clonal_evolution?.method || ""})`);
    lines.push("| Level | Clone | Detail | Parent |", "| :---: | :--- | :--- | :--- |");
    for (const n of nodes) lines.push(`| L${n.level} | ${n.label} | ${n.sublabel} | ${n.parent || "root"} |`);
    lines.push("");
  }

  lines.push("## Top Sensitive Drugs");
  const sens = result.multi_drug_summary?.top_sensitive || [];
  if (sens.length) {
    lines.push("| Drug | ln(IC50) | Status |", "| :--- | :---: | :---: |");
    for (const d of sens) lines.push(`| ${d.drug} | ${d.predicted_ln_ic50} | ${d.status} |`);
  } else {
    lines.push("_None available._");
  }
  lines.push("");

  lines.push("## Top Resistant Drugs");
  const res = result.multi_drug_summary?.top_resistant || [];
  if (res.length) {
    lines.push("| Drug | ln(IC50) | Status |", "| :--- | :---: | :---: |");
    for (const d of res) lines.push(`| ${d.drug} | ${d.predicted_ln_ic50} | ${d.status} |`);
  } else {
    lines.push("_None available._");
  }
  lines.push("");

  if (result.note) {
    lines.push("---", `> ${result.note}`, "", "_Research use only — not for clinical diagnosis or treatment. Evidence grounded in CIViC, COSMIC v3.4, and Reactome._");
  }

  triggerDownload(
    new Blob([lines.join("\n") + "\n"], { type: "text/markdown;charset=utf-8;" }),
    `${baseFilename(result)}_analysis.md`
  );
}

export function exportReportPdf(result) {
  if (!result) return;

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

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>MED-03 Analysis Report — ${result.filename}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; margin: 24px; line-height: 1.45; }
    h1 { margin: 0; font-size: 20px; color: #0f172a; }
    .sub { color: #475569; font-size: 12px; margin-bottom: 16px; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 16px; }
    .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; background: #f8fafc; }
    .card span { display: block; font-size: 11px; color: #64748b; }
    .card strong { font-size: 13px; }
    h2 { font-size: 13.5px; margin: 16px 0 6px; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 11.5px; margin-bottom: 10px; }
    th, td { border: 1px solid #e2e8f0; padding: 5px 8px; text-align: left; }
    th { background: #f1f5f9; }
    .two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .foot { margin-top: 18px; font-size: 10.5px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 8px; }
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
</body>
</html>`;

  // Hidden iframe avoids ALL browser popup blockers
  const existing = document.getElementById("med03-print-frame");
  if (existing) existing.remove();

  const iframe = document.createElement("iframe");
  iframe.id = "med03-print-frame";
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } catch (e) {
      // Fallback: download HTML report so user never loses the export
      triggerDownload(new Blob([html], { type: "text/html;charset=utf-8;" }), `${baseFilename(result)}_analysis.html`);
    }
    setTimeout(() => iframe.remove(), 2000);
  }, 250);
}
