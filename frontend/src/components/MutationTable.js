import React, { useMemo, useState } from "react";
import { VARIANT_TYPES, formatCount } from "../utils/mutationParser";

export default function MutationTable({ data }) {
  const [search,setSearch] = useState("");
  const [chrom,setChrom] = useState("all");
  const [category,setCategory] = useState("all");
  const [af,setAf] = useState("all");
  const [sort,setSort] = useState("file");
  const [page,setPage] = useState(0);
  const [selected,setSelected] = useState(null);
  const pageSize = 10;
  const rows = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    const filtered = data.rows.filter(r =>
      [r.gene,r.chromosome,r.position,r.ref,r.alt,r.category].some(v=>String(v??"").toLowerCase().includes(q)) &&
      (chrom==="all" || r.chromosome===chrom) && (category==="all" || r.category===category) &&
      (af==="all" || (af==="missing" ? r.vaf===null : r.vaf!==null && (af==="low" ? r.vaf<0.1 : r.vaf>=0.1)))
    );
    if(sort==="asc") filtered.sort((a,b)=>(a.vaf??Infinity)-(b.vaf??Infinity));
    if(sort==="desc") filtered.sort((a,b)=>(b.vaf??-1)-(a.vaf??-1));
    return filtered;
  },[data,search,chrom,category,af,sort]);
  const filter = setter => e => {setter(e.target.value);setPage(0);setSelected(null);};
  const pages=Math.max(1,Math.ceil(rows.length/pageSize));
  const current=Math.min(page,pages-1);

  return <section className="panel">
    <div className="panel-heading"><div><h2>Variant explorer</h2><p>{data ? "Browse " + formatCount(data.rows.length) + " preview records from the selected scope." : "Search and inspect individual mutation records."}</p></div>
      {data && <span className="format-tag">{formatCount(rows.length)} matched</span>}</div>
    {!data ? <div className="empty large"><span className="empty-icon">≡</span><strong>No records available</strong><p>Inspect a MAF or VCF file to populate the explorer.</p></div> : <>
      <div className="filter-grid">
        <label>Search<input type="search" value={search} onChange={filter(setSearch)} placeholder="Gene, position, allele…" /></label>
        <label>Chromosome<select value={chrom} onChange={filter(setChrom)}><option value="all">All chromosomes</option>{[...new Set(data.rows.map(r=>r.chromosome))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})).map(c=><option key={c}>{c}</option>)}</select></label>
        <label>Variant class<select value={category} onChange={filter(setCategory)}><option value="all">All classes</option>{VARIANT_TYPES.map(c=><option key={c}>{c}</option>)}</select></label>
        <label>Allele fraction<select value={af} onChange={filter(setAf)}><option value="all">All fractions</option><option value="low">Below 10%</option><option value="high">10% or above</option><option value="missing">Not available</option></select></label>
        <label>Sort<select value={sort} onChange={filter(setSort)}><option value="file">File order</option><option value="asc">AF low to high</option><option value="desc">AF high to low</option></select></label>
      </div>
      <div className="table-scroll">
        <table className="mutation-table">
          <thead><tr><th>Gene</th><th>Chr</th><th>Position</th><th>Ref</th><th>Alt</th><th>Class</th><th>Allele fraction</th><th>Inspect</th></tr></thead>
          <tbody>{rows.slice(current*pageSize,(current+1)*pageSize).map(r=><tr key={r.id} className={selected?.id===r.id?"selected-row":""}>
            <td className="strong">{r.gene||"—"}</td><td>{r.chromosome}</td><td className="mono">{formatCount(r.position)}</td><td className="mono allele">{r.ref}</td><td className="mono allele">{r.alt}</td><td>{r.category}</td>
            <td>{r.vaf===null?"—":<span className={r.vaf<0.1?"af-low":"af-value"}>{(100*r.vaf).toFixed(1)}%</span>}</td>
            <td><button type="button" className="text-button inspect" onClick={()=>setSelected(r)}>View →</button></td>
          </tr>)}</tbody>
        </table>
        {!rows.length && <div className="empty">No matching preview records.</div>}
      </div>
      <div className="pagination"><span>{formatCount(rows.length)} matching preview records</span><div><button className="btn secondary small" disabled={current===0} onClick={()=>{setPage(current-1);setSelected(null);}}>Previous</button><span>{current+1} / {pages}</span><button className="btn secondary small" disabled={current===pages-1} onClick={()=>{setPage(current+1);setSelected(null);}}>Next</button></div></div>
      {selected && <div className="variant-detail"><div className="panel-heading"><div><h3>Record detail</h3><p>Source line {selected.id+1} · input record only</p></div><button className="text-button" onClick={()=>setSelected(null)}>Close</button></div><div className="detail-grid">{[["Gene",selected.gene||"Not annotated"],["Location",selected.chromosome+":"+selected.position],["Reference",selected.ref],["Alternate",selected.alt],["Class",selected.category],["Allele fraction",selected.vaf===null?"Unavailable":(100*selected.vaf).toFixed(1)+"%"]].map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div></div>}
      <p className="fine-print">Preview filters apply to the first 1,000 readable rows. Low allele fraction does not establish drug resistance.</p>
    </>}
  </section>;
}
