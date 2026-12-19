import React from "react";

export default function IndelResult({ result }) {
  const status = result?.status || "unavailable";
  const counts = result?.counts || [];
  const weights = result?.weights || [];
  return <div className="research-result">
    <div className="result-status"><strong>Indel signatures · ID83</strong>
      <span className={"status-pill " + status}>{status}</span></div>
    {result?.sourceVersion && <p className="fine-print">{result.method} · {result.sourceVersion}</p>}
    {counts.length > 0 && <>
      <p>{counts.reduce((n, row) => n + row.count, 0)} classified events across {counts.length} channels</p>
      {Number.isFinite(result.reconstructionCosine) && <p>Reconstruction cosine {result.reconstructionCosine.toFixed(5)}</p>}
      {weights.length > 0 && <div className="weight-list">{[...weights].sort((a,b) => b.fraction-a.fraction).map(row =>
        <div key={row.signature}><span>{row.signature}</span><div className="bar-track"><div style={{width: (100*row.fraction)+"%"}}/></div>
          <strong>{(100*row.fraction).toFixed(2)}%</strong></div>)}</div>}
      <details><summary>Channel counts</summary><div className="table-scroll"><table className="mutation-table"><thead><tr><th>Channel</th><th>Events</th></tr></thead>
        <tbody>{counts.map(row => <tr key={row.channel}><td>{row.channel}</td><td>{row.count}</td></tr>)}</tbody></table></div></details>
    </>}
    {(result?.limitations || ["No ID83 result returned."]).map(item => <p className="limitation" key={item}>{item}</p>)}
  </div>;
}
