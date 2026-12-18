import React, { useMemo, useState } from "react";

const COLORS = ["#386dd6", "#cb872e", "#0b8c81", "#c75c6e", "#7554bb", "#6076b8"];

function CandidateTree({ nodes }) {
  const width = 640;
  const rootY = 48;
  const branchY = 170;
  const rootX = width / 2;
  const positions = useMemo(() => {
    const root = nodes[0];
    const branches = nodes.slice(1);
    const result = {};
    if (root) result[root.id] = { x: rootX, y: rootY };
    branches.forEach((node, index) => {
      result[node.id] = {
        x: width * (index + 1) / (branches.length + 1),
        y: branchY,
      };
    });
    return result;
  }, [nodes]);
  const byId = Object.fromEntries(nodes.map((node) => [node.id, node]));

  if (!nodes.length) return null;
  return (
    <div className="plot-card">
      <h3>Candidate ancestry hypothesis</h3>
      <svg viewBox={`0 0 ${width} 245`} role="img" aria-label="Candidate clonal cluster tree">
        <defs>
          <marker id="candidate-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#65758a" />
          </marker>
        </defs>
        {nodes.filter((node) => node.parentId && byId[node.parentId]).map((node) => {
          const parent = positions[node.parentId];
          const child = positions[node.id];
          return <line key={`${node.parentId}-${node.id}`} x1={parent.x} y1={parent.y + 24} x2={child.x} y2={child.y - 28} stroke="#65758a" strokeWidth="2" markerEnd="url(#candidate-arrow)" />;
        })}
        {nodes.map((node, index) => {
          const point = positions[node.id];
          const color = COLORS[index % COLORS.length];
          return <g key={node.id}>
            <rect x={point.x - 76} y={point.y - 25} width="152" height="50" rx="8" fill={color} opacity="0.92"/>
            <text x={point.x} y={point.y - 4} textAnchor="middle" fill="#fff" fontSize="12" fontWeight="700">{node.label}</text>
            <text x={point.x} y={point.y + 13} textAnchor="middle" fill="#fff" fontSize="10">{node.variantCount} observed variants</text>
          </g>;
        })}
      </svg>
      <p className="fine-print">Edges are candidate parent hypotheses, not established lineage. Single-sample VAF/CCF clusters cannot resolve ancestry.</p>
    </div>
  );
}

function scenarioPath(points) {
  if (!points.length) return "";
  const top = points.map((point) => `${point.x},${point.top}`).join(" ");
  const bottom = [...points].reverse().map((point) => `${point.x},${point.bottom}`).join(" ");
  return `M ${top} L ${bottom} Z`;
}

function Fishplot({ scenario }) {
  const [selectedStep, setSelectedStep] = useState(0);
  if (!scenario?.timepoints?.length || !scenario.series?.length) return null;
  const width = 680;
  const height = 330;
  const left = 58;
  const right = 18;
  const top = 28;
  const bottom = 52;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const x = (index) => left + index * plotWidth / Math.max(1, scenario.timepoints.length - 1);
  const y = (fraction) => top + (1 - fraction) * plotHeight;
  const accumulated = scenario.timepoints.map(() => 0);
  const bands = scenario.series.map((series, seriesIndex) => {
    const points = scenario.timepoints.map((_, index) => {
      const lower = accumulated[index];
      const upper = lower + series.values[index];
      accumulated[index] = upper;
      return { x: x(index), top: y(upper), bottom: y(lower) };
    });
    return { ...series, color: COLORS[seriesIndex % COLORS.length], path: scenarioPath(points) };
  });
  const focusX = x(selectedStep);

  return (
    <div className="plot-card">
      <h3>Hypothetical simulated relative fractions</h3>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Simulated clonal relative-fraction fishplot">
        {[0, 0.25, 0.5, 0.75, 1].map((fraction) => <g key={fraction}>
          <line x1={left} y1={y(fraction)} x2={width - right} y2={y(fraction)} stroke="#e1e7ee" strokeWidth="1"/>
          <text x={left - 8} y={y(fraction) + 4} textAnchor="end" fill="#596b7d" fontSize="10">{Math.round(fraction * 100)}%</text>
        </g>)}
        {bands.map((band) => <path key={band.cloneId} d={band.path} fill={band.color} opacity="0.82" stroke="#fff" strokeWidth="1">
          <title>{band.cloneId} simulated relative fraction</title>
        </path>)}
        {scenario.timepoints.map((step, index) => <text key={step} x={x(index)} y={height - 20} textAnchor="middle" fill="#34495e" fontSize="10">Step {step}</text>)}
        <line x1={focusX} y1={top} x2={focusX} y2={height - bottom} stroke="#172943" strokeDasharray="4 4" strokeWidth="1.5"/>
      </svg>
      <label className="plot-step">Inspect modeled step {scenario.timepoints[selectedStep]}
        <input type="range" min="0" max={scenario.timepoints.length - 1} step="1" value={selectedStep} onChange={(event) => setSelectedStep(Number(event.target.value))}/>
      </label>
      <div className="plot-legend">{bands.map((band) => <span key={band.cloneId}><i style={{ background: band.color }}/>{band.cloneId}: {(100 * band.values[selectedStep]).toFixed(1)}%</span>)}</div>
      <p className="fine-print">Modeled relative fractions only; arbitrary steps, user-defined assumptions, not observed progression or a clinical prediction.</p>
    </div>
  );
}

export default function ClonalPlots({ clones, forecast }) {
  const scenario = forecast?.scenarios?.[0];
  if (!clones?.nodes?.length) {
    return <div className="empty"><strong>Clone visualization unavailable</strong><p>{(clones?.limitations || ["Run the local engine with measured VAF or read counts."]).join(" ")}</p></div>;
  }
  return <div className="clonal-plots">
    <CandidateTree nodes={clones.nodes}/>
    {scenario ? <Fishplot key={scenario.name + scenario.timepoints.join(",")} scenario={scenario}/> :
      <div className="empty"><strong>No scenario has been simulated</strong><p>Enter a clone-specific selection factor in the scenario panel and run it explicitly.</p></div>}
  </div>;
}
