import React, { useState } from "react";

const PATHWAYS = [
  { id: "p_hrr", label: "HRR / DNA Repair", code: "R-HSA-5693532", genes: ["BRCA1", "BRCA2", "RAD51", "ATM", "PALB2", "CFAP74"], sig: "SBS3 (HRD)", drug: "Cisplatin / Olaparib" },
  { id: "p_tp53", label: "TP53 Checkpoint", code: "R-HSA-6806003", genes: ["TP53", "MDM2", "CDKN1A", "CASZ1", "MIIP"], sig: "SBS1 (Clock-like)", drug: "Platinum / Chemo" },
  { id: "p_cc", label: "Cell Cycle / G2-M", code: "R-HSA-1640170", genes: ["RB1", "CDK4", "WEE1", "MAP3K1", "UBR4", "CHD1L"], sig: "SBS2 / SBS13 (APOBEC)", drug: "MK-1775 / BI-2536" },
];

export default function PathwayNetworkGraph({ matchedGenes = [] }) {
  const [hovered, setHovered] = useState(null);
  const geneSet = new Set(matchedGenes.map((g) => String(g).toUpperCase()));

  // Build visible gene nodes: prioritize matched genes, fall back to representative canonical anchors
  const geneNodes = [];
  const used = new Set();
  for (const pw of PATHWAYS) {
    const hits = pw.genes.filter((g) => geneSet.has(g));
    const display = hits.length > 0 ? hits.slice(0, 2) : [pw.genes[0]];
    for (const g of display) {
      if (!used.has(g)) {
        used.add(g);
        geneNodes.push({ id: `g_${g}`, label: g, pathwayId: pw.id, hit: geneSet.has(g) });
      }
    }
  }

  const W = 780;
  const H = 290;
  const geneX = 110;
  const pwX = 330;
  const sigX = 535;
  const drugX = 685;

  const ySpread = (count, idx, top = 46, bot = 244) =>
    count <= 1 ? (top + bot) / 2 : top + (idx / (count - 1)) * (bot - top);

  const pwPos = Object.fromEntries(PATHWAYS.map((p, i) => [p.id, { x: pwX, y: ySpread(PATHWAYS.length, i, 56, 234) }]));
  const gPos = Object.fromEntries(geneNodes.map((g, i) => [g.id, { x: geneX, y: ySpread(geneNodes.length, i, 38, 252) }]));
  const sigPos = Object.fromEntries(PATHWAYS.map((p, i) => [p.id, { x: sigX, y: ySpread(PATHWAYS.length, i, 56, 234) }]));
  const dPos = Object.fromEntries(PATHWAYS.map((p, i) => [p.id, { x: drugX, y: ySpread(PATHWAYS.length, i, 56, 234) }]));

  const pwHits = Object.fromEntries(
    PATHWAYS.map((p) => [p.id, geneNodes.some((g) => g.pathwayId === p.id && g.hit)])
  );

  return (
    <section className="panel" style={{ marginBottom: "1rem" }}>
      <div className="panel-heading">
        <div>
          <h2>Pathway-Aggregated Interaction Network</h2>
          <p>
            Gene → Reactome Pathway → COSMIC Signature → Drug Context map.
            {matchedGenes.length > 0
              ? <> Highlighted in teal: <strong>{matchedGenes.length}</strong> matched gene(s) from your uploaded file.</>
              : " Upload a .maf/.vcf file to highlight sample-specific disrupted pathways."}
          </p>
        </div>
        <span className="format-tag">REACTOME MAP</span>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", background: "#f8fafc", borderRadius: "10px", border: "1px solid #e2e8f0" }}>
        {/* Column Headers */}
        {[
          [geneX, "Somatic Genes"],
          [pwX, "Reactome Pathways"],
          [sigX, "COSMIC Signatures"],
          [drugX, "Therapeutic Axis"],
        ].map(([x, txt]) => (
          <text key={txt} x={x} y={20} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#475569">
            {txt}
          </text>
        ))}

        {/* Edges: Gene -> Pathway */}
        {geneNodes.map((g) => {
          const gp = gPos[g.id];
          const pp = pwPos[g.pathwayId];
          const active = g.hit || hovered === g.pathwayId;
          return (
            <line
              key={`e_${g.id}`}
              x1={gp.x + 48}
              y1={gp.y}
              x2={pp.x - 74}
              y2={pp.y}
              stroke={active ? "#0b8c81" : "#cbd5e1"}
              strokeWidth={active ? 2.5 : 1.4}
            />
          );
        })}

        {/* Edges: Pathway -> Signature -> Drug */}
        {PATHWAYS.map((p) => {
          const pp = pwPos[p.id];
          const sp = sigPos[p.id];
          const dp = dPos[p.id];
          const active = pwHits[p.id] || hovered === p.id;
          return (
            <g key={`pe_${p.id}`}>
              <line x1={pp.x + 74} y1={pp.y} x2={sp.x - 62} y2={sp.y} stroke={active ? "#386dd6" : "#cbd5e1"} strokeWidth={active ? 2.4 : 1.4} />
              <line x1={sp.x + 62} y1={sp.y} x2={dp.x - 66} y2={dp.y} stroke={active ? "#7554bb" : "#cbd5e1"} strokeWidth={active ? 2.4 : 1.4} />
            </g>
          );
        })}

        {/* Gene nodes */}
        {geneNodes.map((g) => {
          const pos = gPos[g.id];
          return (
            <g key={g.id} onMouseEnter={() => setHovered(g.pathwayId)} onMouseLeave={() => setHovered(null)} style={{ cursor: "pointer" }}>
              <rect x={pos.x - 48} y={pos.y - 14} width={96} height={28} rx="14" fill={g.hit ? "#0b8c81" : "#ffffff"} stroke={g.hit ? "#0f766e" : "#94a3b8"} strokeWidth="1.5" />
              <text x={pos.x} y={pos.y + 4} textAnchor="middle" fontSize="10.5" fontWeight="700" fill={g.hit ? "#ffffff" : "#1e293b"}>
                {g.label}{g.hit ? " ★" : ""}
              </text>
            </g>
          );
        })}

        {/* Pathway nodes */}
        {PATHWAYS.map((p) => {
          const pos = pwPos[p.id];
          const active = pwHits[p.id];
          return (
            <g key={p.id} onMouseEnter={() => setHovered(p.id)} onMouseLeave={() => setHovered(null)} style={{ cursor: "pointer" }}>
              <rect x={pos.x - 74} y={pos.y - 22} width={148} height={44} rx="8" fill={active ? "#e0f2fe" : "#ffffff"} stroke={active ? "#0284c7" : "#94a3b8"} strokeWidth={active ? 2 : 1.4} />
              <text x={pos.x} y={pos.y - 3} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#0f172a">{p.label}</text>
              <text x={pos.x} y={pos.y + 12} textAnchor="middle" fontSize="9.2" fill="#475569">{p.code}</text>
            </g>
          );
        })}

        {/* Signature nodes */}
        {PATHWAYS.map((p) => {
          const pos = sigPos[p.id];
          const active = pwHits[p.id];
          return (
            <g key={`s_${p.id}`}>
              <rect x={pos.x - 62} y={pos.y - 18} width={124} height={36} rx="8" fill={active ? "#dbeafe" : "#ffffff"} stroke={active ? "#386dd6" : "#94a3b8"} strokeWidth="1.4" />
              <text x={pos.x} y={pos.y + 4} textAnchor="middle" fontSize="9.8" fontWeight="700" fill="#1e293b">{p.sig}</text>
            </g>
          );
        })}

        {/* Drug nodes */}
        {PATHWAYS.map((p) => {
          const pos = dPos[p.id];
          const active = pwHits[p.id];
          return (
            <g key={`d_${p.id}`}>
              <rect x={pos.x - 66} y={pos.y - 18} width={132} height={36} rx="8" fill={active ? "#ede9fe" : "#ffffff"} stroke={active ? "#7554bb" : "#94a3b8"} strokeWidth="1.4" />
              <text x={pos.x} y={pos.y + 4} textAnchor="middle" fontSize="9.6" fontWeight="700" fill="#1e293b">{p.drug}</text>
            </g>
          );
        })}
      </svg>
    </section>
  );
}
