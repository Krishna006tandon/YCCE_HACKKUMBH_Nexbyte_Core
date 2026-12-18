import React, { useRef, useState } from "react";
import { formatBytes } from "../utils/mutationParser";

export default function FileUploader({
  file, copyNumberFile, busy, error, data, genomeBuild, territory, purity, diseaseContext,
  onSettingsChange, onPick, onAnalyze, onClear, onSample
}) {
  const input = useRef(null);
  const copyNumberInput = useRef(null);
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
      <div className="analysis-settings">
        <label>Confirmed genome build
          <select value={genomeBuild} onChange={(e)=>onSettingsChange({genomeBuild:e.target.value})} disabled={busy}>
            <option value="">Use verified file metadata only</option><option value="GRCh37">GRCh37 / hg19</option><option value="GRCh38">GRCh38 / hg38</option>
          </select>
        </label>
        <label>Sequencing territory
          <select value={territory} onChange={(e)=>onSettingsChange({territory:e.target.value})} disabled={busy}>
            <option value="">Not specified</option><option value="exome">Exome</option><option value="genome">Whole genome</option>
          </select>
        </label>
      </div>
      <details className="advanced-settings" open={Boolean(purity || diseaseContext || copyNumberFile)}>
        <summary>Optional purity, copy-number, and evidence context</summary>
        <p>Purity and exact variant-level copy number are needed for CCF; VAF-proxy analysis remains available without them.</p>
        <div className="analysis-settings">
          <label>Tumor purity (optional, 0–1)
            <input type="number" min="0.01" max="1" step="0.01" value={purity} placeholder="e.g. 0.65" onChange={(e)=>onSettingsChange({purity:e.target.value})} disabled={busy}/>
          </label>
          <label>Disease context (exact CIViC label, optional)
            <input type="text" maxLength="200" value={diseaseContext} placeholder="e.g. Breast Cancer" onChange={(e)=>onSettingsChange({diseaseContext:e.target.value})} disabled={busy}/>
          </label>
        </div>
        <div className="sample-field">
          <input ref={copyNumberInput} type="file" accept=".tsv,text/tab-separated-values" hidden disabled={busy}
            onChange={(e)=>{onSettingsChange({copyNumberFile:e.target.files[0]||null});e.target.value="";}}/>
          <button className="btn secondary" type="button" disabled={busy} onClick={()=>copyNumberInput.current.click()}>
            {copyNumberFile ? "Replace variant copy-number TSV" : "Add variant copy-number TSV (optional)"}
          </button>
          {copyNumberFile&&<small>Selected: {copyNumberFile.name}. Requires exact sample, locus, total CN, and variant multiplicity columns; no segment guessing.</small>}
          <small>CN TSV schema: Tumor_Sample_Barcode, Chromosome, Start_Position, Reference_Allele, Tumor_Seq_Allele2, Total_Copy_Number, Variant_Multiplicity (tab-separated).</small>
        </div>
      </details>
      <button className="btn primary full" type="button" disabled={!file || busy} onClick={onAnalyze}>
        {busy ? "Running local research analysis…" : data ? "Analyze selected sample" : "Inspect and analyze mutation file"} <span aria-hidden="true">→</span>
      </button>
      <div className="input-privacy"><span className="status-dot"/> Files are sent only to the loopback engine at 127.0.0.1; no cloud service or database is used.</div>
    </section>
  );
}
