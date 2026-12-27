import React, { useRef, useState } from "react";
import { formatBytes } from "../utils/mutationParser";

export default function FileUploader({ file, busy, error, data, onPick, onAnalyze, onClear, onSample }) {
  const input = useRef(null);
  const [dragging, setDragging] = useState(false);
  return (
    <section className="panel upload-panel">
      <div className="panel-heading">
        <div><h2>Genomic input</h2><p>Upload a mutation call file to begin.</p></div>
        <span className="format-tag">MAF / VCF</span>
      </div>
      <div className={"drop-zone " + (dragging ? "is-dragging" : "")}
        onDragOver={(e) => {e.preventDefault(); if(!busy) setDragging(true);}}
        onDragLeave={(e) => {if(!e.currentTarget.contains(e.relatedTarget)) setDragging(false);}}
        onDrop={(e) => {e.preventDefault();setDragging(false);if(!busy) onPick(e.dataTransfer.files[0]);}}>
        <div className="upload-symbol" aria-hidden="true"><span>↑</span></div>
        <div><h3>Drop your genomic file here</h3><p>Uncompressed .maf or .vcf · maximum 25 MB</p></div>
        <input ref={input} type="file" accept=".maf,.vcf" hidden disabled={busy}
          onChange={(e) => {onPick(e.target.files[0]); e.target.value="";}} />
        <button className="btn secondary" type="button" onClick={() => input.current.click()} disabled={busy}>Browse files</button>
      </div>
      {file && <div className="file-row">
        <span className="file-badge">{file.name.split(".").pop().toUpperCase()}</span>
        <div className="file-detail"><strong>{file.name}</strong><small>{formatBytes(file.size)} · {data ? "Inspected" : "Ready for inspection"}</small></div>
        <button type="button" className="text-button" disabled={busy} onClick={onClear}>Remove</button>
      </div>}
      {error && <div role="alert" className="error-message">{error}</div>}
      {data?.samples.length > 0 && <div className="sample-field">
        <label htmlFor="scope-select">{data.format === "maf" ? "Tumor sample scope" : "Allele fraction sample"}</label>
        <select id="scope-select" value={data.sample} onChange={(e) => onSample(e.target.value)} disabled={busy}>
          {data.format === "maf" && <option value="">All samples (combined)</option>}
          {data.samples.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <small>{data.format === "maf" ? "Select a single sample before patient-level modeling." : "Record counts include all VCF rows; allele fractions use this sample only."}</small>
      </div>}
      <button className="btn primary full" type="button" disabled={!file || busy} onClick={onAnalyze}>
        {busy ? "Inspecting file…" : data ? "Inspect again" : "Inspect mutation file"} <span aria-hidden="true">→</span>
      </button>
      <div className="input-privacy"><span className="status-dot"/> Local processing · genomic files are not transmitted.</div>
    </section>
  );
}
