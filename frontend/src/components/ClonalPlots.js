import React, { useState } from "react";

// Build smooth cubic Bezier path for a list of (x, y) points
function smoothPath(points) {
  if (!points.length) return "";
  if (points.length === 1) return `M ${points[0][0]} ${points[0][1]}`;
  let d = `M ${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    const cx = (x0 + x1) / 2;
    d += ` C ${cx.toFixed(1)} ${y0.toFixed(1)}, ${cx.toFixed(1)} ${y1.toFixed(1)}, ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  }
  return d;
}

function buildBandPath(upperPts, lowerPts) {
  const top = smoothPath(upperPts);
  const revLower = [...lowerPts].reverse();
  let bottom = ` L ${revLower[0][0].toFixed(1)} ${revLower[0][1].toFixed(1)}`;
  for (let i = 0; i < revLower.length - 1; i++) {
    const [x0, y0] = revLower[i];
    const [x1, y1] = revLower[i + 1];
    const cx = (x0 + x1) / 2;
    bottom += ` C ${cx.toFixed(1)} ${y0.toFixed(1)}, ${cx.toFixed(1)} ${y1.toFixed(1)}, ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  }
  return `${top}${bottom} Z`;
}

function computeTreeLayout(nodes) {
  const byLevel = {};
  let maxLevel = 0;
  for (const n of nodes || []) {
    const lvl = Number.isFinite(n.level) ? n.level : 0;
    if (lvl > maxLevel) maxLevel = lvl;
    if (!byLevel[lvl]) byLevel[lvl] = [];
    byLevel[lvl].push(n);
  }

  const maxCols = Math.max(1, ...Object.values(byLevel).map((arr) => arr.length));
  const boxW = 158;
  const boxH = 52;
  const gapX = 28;
  const gapY = 40;
  const padX = 24;
  const padY = 20;

  const width = Math.max(380, maxCols * boxW + (maxCols - 1) * gapX + padX * 2);
  const height = (maxLevel + 1) * boxH + maxLevel * gapY + padY * 2;

  const positions = {};
  for (let lvl = 0; lvl <= maxLevel; lvl++) {
    const row = byLevel[lvl] || [];
    const totalRowW = row.length * boxW + Math.max(0, row.length - 1) * gapX;
    const startX = (width - totalRowW) / 2 + boxW / 2;
    const y = padY + lvl * (boxH + gapY);
    row.forEach((node, idx) => {
      positions[node.id] = { x: startX + idx * (boxW + gapX), y, w: boxW, h: node.id === "normal" ? 44 : boxH };
    });
  }

  return { positions, width, height };
}

function PhylogenyTree({ nodes }) {
  const byId = Object.fromEntries((nodes || []).map((n) => [n.id, n]));
  const edges = (nodes || []).filter((n) => n.parent && byId[n.parent]);
  const { positions, width, height } = computeTreeLayout(nodes);

  return (
    <div style={{ background: "#ffffff", borderRadius: "10px", padding: "12px", border: "1px solid #e2e8f0" }}>
      <h3 style={{ textAlign: "center", color: "#0f172a", fontSize: "1rem", fontWeight: 700, margin: "0 0 8px" }}>
        a) Tumor Clonal Evolution Tree (Phylogeny)
      </h3>
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: "100%", height: "auto", display: "block" }}>
        <defs>
          <marker id="clonal-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
          </marker>
        </defs>

        {edges.map((node) => {
          const p = positions[node.parent];
          const c = positions[node.id];
          if (!p || !c) return null;
          return (
            <line
              key={`${node.parent}-${node.id}`}
              x1={p.x}
              y1={p.y + p.h}
              x2={c.x}
              y2={c.y - 3}
              stroke="#475569"
              strokeWidth="2.2"
              markerEnd="url(#clonal-arrow)"
            />
          );
        })}

        {(nodes || []).map((node) => {
          const pos = positions[node.id];
          if (!pos) return null;
          const isDark = node.color === "#dc2626";
          const textColor = isDark ? "#ffffff" : "#0f172a";
          return (
            <g key={node.id}>
              <rect
                x={pos.x - pos.w / 2}
                y={pos.y}
                width={pos.w}
                height={pos.h}
                rx="9"
                fill={node.color}
                stroke="#1e293b"
                strokeWidth="1.8"
              />
              <text
                x={pos.x}
                y={pos.y + (node.id === "normal" ? 26 : 21)}
                textAnchor="middle"
                fill={textColor}
                fontSize="11.5"
                fontWeight="700"
              >
                {node.label}
              </text>
              {node.id !== "normal" && (
                <text
                  x={pos.x}
                  y={pos.y + 39}
                  textAnchor="middle"
                  fill={textColor}
                  fontSize="10"
                  fontWeight="600"
                >
                  {node.sublabel}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function FishplotChart({ fishplot }) {
  const [hovered, setHovered] = useState(null);
  const stages = fishplot?.stages || ["Diagnosis", "Post-Chemo", "Remission", "Relapse"];
  const rawSeries = fishplot?.series || [];

  // Mirror inside-out around 0% just like a classic clonal fishplot:
  // innermost: clone5 (relapse red), then clone4 (resistant pink), clone3 (yellow), clone2 (green), outermost: clone1 (founder blue)
  const order = ["clone5", "clone4", "clone3", "clone2", "clone1"];
  const byId = Object.fromEntries(rawSeries.map((s) => [s.id, s]));
  const ordered = order.map((id) => byId[id]).filter(Boolean);

  const width = 560;
  const height = 285;
  const padL = 52;
  const padR = 24;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const midY = padT + plotH / 2;

  const stageTotals = stages.map((_, i) =>
    ordered.reduce((acc, s) => acc + Math.max(0, Number(s.values[i] || 0)), 0)
  );
  const maxHalf = Math.max(50, ...stageTotals.map((t) => t / 2 + 4));
  const xFor = (i) => padL + (i / Math.max(1, stages.length - 1)) * plotW;
  const yFor = (val) => midY - (val / maxHalf) * (plotH / 2);

  // Build cumulative stacked bands symmetrically around 0
  const cumulative = stages.map(() => 0);
  const bands = ordered.map((s) => {
    const inner = stages.map((_, i) => cumulative[i]);
    const outer = stages.map((_, i) => {
      const next = inner[i] + Math.max(0, Number(s.values[i] || 0)) / 2;
      cumulative[i] = next;
      return next;
    });

    const topPath = buildBandPath(
      stages.map((_, i) => [xFor(i), yFor(outer[i])]),
      stages.map((_, i) => [xFor(i), yFor(inner[i])])
    );
    const botPath = buildBandPath(
      stages.map((_, i) => [xFor(i), yFor(-inner[i])]),
      stages.map((_, i) => [xFor(i), yFor(-outer[i])])
    );
    return { ...s, topPath, botPath };
  });

  const yTicks = [40, 20, 0, -20, -40];

  return (
    <div style={{ background: "#ffffff", borderRadius: "10px", padding: "12px", border: "1px solid #e2e8f0" }}>
      <h3 style={{ textAlign: "center", color: "#0f172a", fontSize: "1rem", fontWeight: 700, margin: "0 0 8px" }}>
        b) Clonal Prevalence Fishplot Across Clinical Stages
      </h3>

      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: "100%", height: "auto", display: "block" }}>
        {/* Axes */}
        <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#94a3b8" strokeWidth="1.2" />
        <line x1={padL} y1={padT + plotH} x2={padL + plotW} y2={padT + plotH} stroke="#94a3b8" strokeWidth="1.2" />

        {/* Y ticks */}
        {yTicks.map((t) => {
          const y = yFor(t);
          if (y < padT - 2 || y > padT + plotH + 2) return null;
          return (
            <g key={t}>
              <line x1={padL - 4} y1={y} x2={padL} y2={y} stroke="#94a3b8" strokeWidth="1" />
              <text x={padL - 8} y={y + 4} textAnchor="end" fill="#475569" fontSize="10.5">
                {Math.abs(t)}%
              </text>
            </g>
          );
        })}

        <text
          transform={`translate(14, ${padT + plotH / 2}) rotate(-90)`}
          textAnchor="middle"
          fill="#334155"
          fontSize="11"
          fontWeight="600"
        >
          Clonal Prevalence (%)
        </text>

        {/* Fishplot symmetric bands */}
        {bands.map((b) => {
          const active = hovered?.id === b.id;
          return (
            <g
              key={b.id}
              opacity={hovered && !active ? 0.45 : 1}
              style={{ cursor: "pointer", transition: "opacity 120ms ease" }}
              onMouseEnter={() => setHovered(b)}
              onMouseLeave={() => setHovered(null)}
            >
              <path d={b.topPath} fill={b.color} stroke="#ffffff" strokeWidth="0.9" />
              <path d={b.botPath} fill={b.color} stroke="#ffffff" strokeWidth="0.9" />
            </g>
          );
        })}

        {/* Vertical stage markers */}
        {stages.map((label, i) => {
          const x = xFor(i);
          return (
            <g key={label}>
              <line
                x1={x}
                y1={padT}
                x2={x}
                y2={padT + plotH}
                stroke="#475569"
                strokeWidth="1"
                strokeDasharray="4 4"
                opacity="0.7"
              />
              <text x={x} y={padT + plotH + 20} textAnchor="middle" fill="#0f172a" fontSize="11" fontWeight="700">
                {label}
              </text>
            </g>
          );
        })}
      </svg>

      {hovered && (
        <div style={{ textAlign: "center", fontSize: "0.78rem", color: "#1e293b", marginBottom: "6px" }}>
          <strong>{hovered.name}:</strong>{" "}
          {stages.map((st, idx) => `${st}: ${hovered.values[idx]}%`).join(" · ")}
        </div>
      )}

      {/* Legend */}
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "8px 16px", marginTop: "6px" }}>
        {rawSeries.map((s) => (
          <div key={s.id} style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.78rem", color: "#334155" }}>
            <span style={{ display: "inline-block", width: "14px", height: "8px", borderRadius: "2px", background: s.color }} />
            <span>{s.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ClonalPlots({ clonalEvolution }) {
  if (!clonalEvolution?.nodes || !clonalEvolution?.fishplot) {
    return (
      <div
        style={{
          marginTop: "1rem",
          padding: "1.25rem",
          border: "1px dashed rgba(148,163,184,0.35)",
          borderRadius: "8px",
          fontSize: "0.9rem",
          opacity: 0.85,
        }}
      >
        Upload a <strong>.MAF</strong>, <strong>.VCF</strong>, or <strong>.PDF</strong> file to generate the live Tumor Clonal Evolution Tree &amp; Clonal Prevalence Fishplot.
      </div>
    );
  }

  return (
    <div style={{ marginTop: "1.25rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.6rem", flexWrap: "wrap", gap: "0.5rem" }}>
        <strong>Clonal Evolution Tree &amp; Fishplot (Live Generated)</strong>
        <span style={{ fontSize: "0.75rem", opacity: 0.78 }}>
          Method: {clonalEvolution.method === "vaf_clustered" ? "VAF-clustered from uploaded variants" : "Gene-inferred (no VAF column)"} · Cisplatin:{" "}
          <strong>{clonalEvolution.cisplatin_status}</strong>
        </span>
      </div>
      <div style={{ display: "grid", gap: "1rem", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))" }}>
        <PhylogenyTree nodes={clonalEvolution.nodes} />
        <FishplotChart fishplot={clonalEvolution.fishplot} />
      </div>
    </div>
  );
}
