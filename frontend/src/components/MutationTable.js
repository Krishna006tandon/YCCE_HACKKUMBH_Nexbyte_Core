import React, { useMemo, useState } from "react";

export default function MutationTable({ data }) {
  const [search, setSearch] = useState("");
  const [vafFilter, setVafFilter] = useState("all");
  const [page, setPage] = useState(0);
  const pageSize = 8;
  const filtered = useMemo(() => {
    if (!data) return [];
    const q = search.toLowerCase().trim();
    return data.rows.filter((row) => {
      const matches = [row.gene, row.chromosome, row.position, row.ref, row.alt].some((v) => String(v ?? "").toLowerCase().includes(q));
      return matches && (vafFilter === "all" || (row.vaf !== null && (vafFilter === "low" ? row.vaf < 0.1 : row.vaf >= 0.1)));
    });
  }, [data, search, vafFilter]);
  if (!data) return <section className="panel"><h2>Mutation records</h2><div className="empty-state"><strong>No mutation file loaded</strong><p>Validate a file to inspect variants here.</p></div></section>;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages - 1);
  return (
    <section className="panel">
      <div className="panel-heading flex-wrap">
        <div><h2>Mutation records</h2><p>Showing first {data.rows.length.toLocaleString()} readable records from the file.</p></div>
        <div className="table-controls">
          <input className="field" type="search" value={search} placeholder="Search gene, chromosome..." aria-label="Search mutation records" onChange={(e) => {setSearch(e.target.value);setPage(0);}} />
          <select className="field" value={vafFilter} aria-label="Filter allele fraction" onChange={(e) => {setVafFilter(e.target.value);setPage(0);}}>
            <option value="all">All allele fractions</option><option value="low">Below 10%</option><option value="high">10% or above</option>
          </select>
        </div>
      </div>
      <div className="table-scroll">
        <table className="mutation-table">
          <thead><tr><th>Gene</th><th>Chromosome</th><th>Position</th><th>Reference</th><th>Alternate</th><th>{data.format === "vcf" ? "First sample AF" : "Tumor VAF"}</th></tr></thead>
          <tbody>{filtered.slice(current * pageSize, (current + 1) * pageSize).map((row) => <tr key={row.id}>
            <td className="font-semibold">{row.gene || "—"}</td><td>{row.chromosome}</td><td>{row.position.toLocaleString()}</td><td>{row.ref}</td><td>{row.alt}</td>
            <td>{row.vaf === null ? "—" : <span className={row.vaf < 0.1 ? "low-vaf" : ""}>{(row.vaf * 100).toFixed(1)}%</span>}</td>
          </tr>)}</tbody>
        </table>
        {!filtered.length && <p className="empty-state">No matching records.</p>}
      </div>
      <div className="pagination">
        <span>{filtered.length} matching preview records</span>
        <div><button type="button" className="btn btn-secondary btn-small" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button><span>{current + 1} / {pages}</span><button type="button" className="btn btn-secondary btn-small" disabled={current + 1 === pages} onClick={() => setPage(current + 1)}>Next</button></div>
      </div>
      <p className="help-line">Low allele fraction is not proof of a resistant clone. VCF allele fractions use the first sample, which is not necessarily tumor tissue.</p>
    </section>
  );
}
