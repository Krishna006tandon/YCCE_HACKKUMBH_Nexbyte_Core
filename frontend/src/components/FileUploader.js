import React, { useRef, useState } from "react";
import { formatBytes } from "../utils/mutationParser";

export default function FileUploader({ file, busy, error, data, onPick, onAnalyze, onClear }) {
  const input = useRef(null);
  const [dragging, setDragging] = useState(false);
  function handleDrop(event) {
    event.preventDefault();
    setDragging(false);
    if (!busy) onPick(event.dataTransfer.files[0]);
  }
  return (
    <section className="panel upload-panel" aria-labelledby="upload-title">
      <div className="panel-heading">
        <div>
          <h2 id="upload-title">Upload mutation data</h2>
          <p>Select one cancer mutation file to start exploring.</p>
        </div>
        <span className="tag">MAF / VCF</span>
      </div>
      <div className={"drop-zone " + (dragging ? "is-dragging" : "")}
        onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true); }}
        onDragLeave={() => setDragging(false)} onDrop={handleDrop}>
        <div className="upload-symbol" aria-hidden="true">↑</div>
        <h3>Drag and drop genomic data</h3>
        <p>Supported: .maf and .vcf · up to 25 MB</p>
        <input ref={input} type="file" accept=".maf,.vcf" hidden disabled={busy}
          onChange={(event) => { onPick(event.target.files[0]); event.target.value = ""; }} />
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => input.current.click()}>
          Browse files
        </button>
      </div>
      {file && <div className="file-row">
        <span className="file-badge">{file.name.split(".").pop().toUpperCase()}</span>
        <div className="min-w-0 flex-1"><strong>{file.name}</strong><p>{formatBytes(file.size)} {data ? "· Input checked" : "· Ready to check"}</p></div>
        <button className="text-button" type="button" onClick={onClear} disabled={busy}>Remove</button>
      </div>}
      {error && <div className="error-message" role="alert">{error}</div>}
      <div className="upload-actions">
        <button type="button" className="btn btn-primary" disabled={!file || busy} onClick={onAnalyze}>{busy ? "Checking file..." : "Validate & inspect file →"}</button>
      </div>
      <p className="help-line">Files stay in this browser. Nothing is sent to a server in this version.</p>
    </section>
  );
}
