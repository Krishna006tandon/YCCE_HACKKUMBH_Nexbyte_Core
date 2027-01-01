import React, { useEffect, useMemo, useRef, useState } from "react";
import { predictBodyMap } from "../api";

// Assets stored under frontend/public/
const HOLO_BODY_SRC = "/oncology-body-scan.jpg";
const TURNTABLE_360_SRC = "/animation-ideas/4_turntable_360.jpg";

// 14 organs calibrated to Level 1 (/oncology-body-scan.jpg, 300x400) and Level 2 (Macro Torso 480x480)
const ORGAN_REGIONS = [
  {
    key: "Brain",
    aliases: ["brain", "cns", "cns/brain", "peripheral nervous system"],
    label: "Brain / CNS",
    holo: { cx: 150, cy: 42, rx: 17, ry: 14 },
    macroZoom: { x: 50, y: 12, scale: 1.3 },
  },
  {
    key: "Thyroid",
    aliases: ["thyroid"],
    label: "Thyroid",
    holo: { cx: 150, cy: 76, rx: 10, ry: 5 },
    macroZoom: { x: 52, y: 20, scale: 1.75 },
  },
  {
    key: "Head and Neck",
    aliases: ["head and neck", "esophagus"],
    label: "Head & Neck",
    holo: { cx: 150, cy: 86, rx: 8, ry: 11 },
    macroZoom: { x: 52, y: 15, scale: 1.65 },
  },
  {
    key: "Lung",
    aliases: ["lung", "pleura"],
    label: "Lungs",
    holo: { cx: 150, cy: 120, rx: 32, ry: 22 },
    macroZoom: { x: 46, y: 34, scale: 1.75 },
  },
  {
    key: "Breast",
    aliases: ["breast"],
    label: "Breast",
    holo: { cx: 150, cy: 132, rx: 26, ry: 9 },
    macroZoom: { x: 50, y: 39, scale: 1.6 },
  },
  {
    key: "Liver",
    aliases: ["liver", "biliary tract"],
    label: "Liver",
    holo: { cx: 134, cy: 146, rx: 17, ry: 11 },
    macroZoom: { x: 42, y: 50, scale: 1.85 },
  },
  {
    key: "Stomach",
    aliases: ["stomach", "esophagus/stomach"],
    label: "Stomach",
    holo: { cx: 162, cy: 149, rx: 13, ry: 10 },
    macroZoom: { x: 58, y: 53, scale: 1.85 },
  },
  {
    key: "Pancreas",
    aliases: ["pancreas"],
    label: "Pancreas",
    holo: { cx: 150, cy: 159, rx: 15, ry: 5.5 },
    macroZoom: { x: 52, y: 58, scale: 1.8 },
  },
  {
    key: "Kidney",
    aliases: ["kidney"],
    label: "Kidneys",
    holo: { cx: 150, cy: 162, rx: 22, ry: 7.5 },
    macroZoom: { x: 42, y: 61, scale: 1.9 },
  },
  {
    key: "Bowel",
    aliases: ["bowel", "colon", "intestine"],
    label: "Colon / Bowel",
    holo: { cx: 150, cy: 184, rx: 24, ry: 18 },
    macroZoom: { x: 54, y: 71, scale: 1.75 },
  },
  {
    key: "Ovary",
    aliases: ["ovary", "uterus", "cervix"],
    label: "Ovary / Pelvis",
    holo: { cx: 150, cy: 204, rx: 17, ry: 7.5 },
    macroZoom: { x: 52, y: 85, scale: 1.75 },
  },
  {
    key: "Bladder/Urinary Tract",
    aliases: ["bladder/urinary tract", "bladder", "prostate", "testis"],
    label: "Bladder / Prostate",
    holo: { cx: 150, cy: 209, rx: 9, ry: 8.5 },
    macroZoom: { x: 52, y: 90, scale: 1.8 },
  },
  {
    key: "Skin",
    aliases: ["skin", "soft tissue"],
    label: "Skin",
    holo: { cx: 94, cy: 166, rx: 8, ry: 19 },
    macroZoom: { x: 25, y: 55, scale: 1.5 },
  },
  {
    key: "Bone",
    aliases: ["bone", "lymphoid", "myeloid"],
    label: "Bone / Spine",
    holo: { cx: 129, cy: 266, rx: 8, ry: 26 },
    macroZoom: { x: 50, y: 26, scale: 1.6 },
  },
];

const TURNTABLE_ANGLES = [
  { id: 0, label: "FRONT", deg: 0, shiftPct: 0 },
  { id: 1, label: "3/4 VIEW", deg: 45, shiftPct: -25 },
  { id: 2, label: "SIDE", deg: 90, shiftPct: -50 },
  { id: 3, label: "BACK", deg: 180, shiftPct: -75 },
];

const QUICK_DRUGS = ["Cisplatin", "Paclitaxel", "Olaparib", "Gemcitabine"];

const SCAN_STYLES = `
@keyframes med03Beacon {
  0% { opacity: 0.92; transform: scale(0.88); }
  72% { opacity: 0.18; transform: scale(1.38); }
  100% { opacity: 0; transform: scale(1.52); }
}
@keyframes med03Float {
  0%, 100% { transform: translateY(0px); }
  50% { transform: translateY(-4px); }
}
@keyframes med03Orbit {
  0% { stroke-dashoffset: 0; }
  100% { stroke-dashoffset: -160; }
}
@keyframes med03Scan {
  0% { transform: translateY(16px); opacity: 0.05; }
  12% { opacity: 0.85; }
  88% { opacity: 0.85; }
  100% { transform: translateY(456px); opacity: 0.05; }
}
@keyframes med03SpinSlow {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}
@keyframes med03Pulse {
  0%, 100% { opacity: 0.65; }
  50% { opacity: 1; }
}
`;

function getHeatColor(ic50, threshold = 3.542) {
  if (ic50 === null || ic50 === undefined || Number.isNaN(Number(ic50))) return "#38bdf8";
  const v = Number(ic50);
  if (v >= threshold + 0.6) return "#ff3b30";
  if (v >= threshold) return "#f97316";
  if (v >= threshold - 0.85) return "#facc15";
  if (v >= threshold - 1.55) return "#22c55e";
  return "#06b6d4";
}

function getStatusText(ic50, threshold = 3.542, fallbackStatus = "") {
  if (ic50 === null || ic50 === undefined || Number.isNaN(Number(ic50))) {
    return fallbackStatus || "Baseline";
  }
  const v = Number(ic50);
  if (v >= threshold) return "Resistant";
  if (v >= threshold - 0.85) return "Moderate";
  return "Sensitive";
}

// Live 60fps 3D-illusion rotating DNA Double Helix highlighting real matched driver genes
function LiveDnaHelix({ topGenes = [], accentColor = "#38bdf8" }) {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    let rafId;
    let last = performance.now();
    const tick = (now) => {
      const dt = (now - last) / 1000;
      last = now;
      setPhase((p) => (p + dt * 1.15) % (Math.PI * 2));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const rungs = 16;
  const cx = 150;
  const amp = 46;
  const topY = 46;
  const stepY = 19.5;

  // Map top matched driver genes onto evenly spaced central rungs
  const geneRungMap = {};
  topGenes.slice(0, 4).forEach((g, idx) => {
    const rungIdx = Math.min(rungs - 2, 3 + idx * 3);
    geneRungMap[rungIdx] = g;
  });

  const nodes = [];
  for (let i = 0; i < rungs; i++) {
    const angle = phase + i * 0.44;
    const x1 = cx + Math.sin(angle) * amp;
    const x2 = cx - Math.sin(angle) * amp;
    const z1 = Math.cos(angle); // -1 (back) to +1 (front)
    const y = topY + i * stepY;
    const gene = geneRungMap[i] || null;
    nodes.push({ i, x1, x2, z1, y, gene });
  }

  return (
    <svg
      viewBox="0 0 300 400"
      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
    >
      <defs>
        <filter id="dnaGlow" x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="3.2" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Backbone subtle connector paths */}
      <polyline
        fill="none"
        stroke="#38bdf8"
        strokeOpacity="0.32"
        strokeWidth="1.6"
        points={nodes.map((n) => `${n.x1.toFixed(1)},${n.y.toFixed(1)}`).join(" ")}
      />
      <polyline
        fill="none"
        stroke={accentColor}
        strokeOpacity="0.32"
        strokeWidth="1.6"
        points={nodes.map((n) => `${n.x2.toFixed(1)},${n.y.toFixed(1)}`).join(" ")}
      />

      {/* Base-pair rungs + glowing mutated gene markers */}
      {nodes.map(({ i, x1, x2, z1, y, gene }) => {
        const depth = (z1 + 1) / 2; // 0..1
        const isRes = gene && gene.delta > 0;
        const rungColor = gene ? (isRes ? "#ff4d4d" : "#22c55e") : "#38bdf8";
        const opacity = gene ? 0.95 : 0.22 + depth * 0.48;
        const r1 = gene ? 5.2 : 2.2 + depth * 2;
        const r2 = gene ? 5.2 : 2.2 + (1 - depth) * 2;
        const labelRight = i % 2 === 0;

        return (
          <g key={i}>
            <line
              x1={x1}
              y1={y}
              x2={x2}
              y2={y}
              stroke={rungColor}
              strokeOpacity={opacity}
              strokeWidth={gene ? 2.8 : 1.1}
              filter={gene ? "url(#dnaGlow)" : undefined}
            />
            <circle cx={x1} cy={y} r={r1} fill={gene ? rungColor : "#7dd3fc"} fillOpacity={opacity} filter={gene ? "url(#dnaGlow)" : undefined} />
            <circle cx={x2} cy={y} r={r2} fill={gene ? rungColor : accentColor} fillOpacity={opacity} filter={gene ? "url(#dnaGlow)" : undefined} />
            {gene && (
              <g>
                <line
                  x1={labelRight ? Math.max(x1, x2) + 6 : Math.min(x1, x2) - 6}
                  y1={y}
                  x2={labelRight ? 228 : 72}
                  y2={y}
                  stroke={rungColor}
                  strokeWidth="1"
                  strokeOpacity="0.85"
                />
                <rect
                  x={labelRight ? 228 : 10}
                  y={y - 9}
                  width="62"
                  height="18"
                  rx="9"
                  fill="rgba(4,8,18,0.9)"
                  stroke={rungColor}
                  strokeWidth="1"
                />
                <text
                  x={labelRight ? 259 : 41}
                  y={y + 3.2}
                  textAnchor="middle"
                  fill="#f8fafc"
                  fontSize="7.8"
                  fontWeight="700"
                  fontFamily="monospace"
                >
                  {gene.gene.slice(0, 7)}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function findOrganPrediction(organ, organsMap) {
  if (!organsMap || typeof organsMap !== "object") return null;
  const entries = Object.entries(organsMap);
  for (const [k, v] of entries) {
    const kl = k.toLowerCase().trim();
    if (organ.key.toLowerCase() === kl) return v;
    if (organ.aliases.some((a) => kl === a || kl.includes(a) || a.includes(kl))) return v;
  }
  return null;
}

export default function BodyHeatmap({
  matchedTissues = [],
  matchedGenes = [],
  resistanceStatus = "",
  predictedIc50 = null,
}) {
  // Primary mode: "drilldown" (Idea 3) | "turntable" (Idea 4)
  const [mode, setMode] = useState("drilldown");
  // Drill-down level: 1 = Body, 2 = Organ Macro, 3 = Tumor / Gene Cellular View
  const [drillLevel, setDrillLevel] = useState(1);
  // Turntable state (0..3 index + drag tracking)
  const [angleIdx, setAngleIdx] = useState(0);
  const dragStartX = useRef(null);
  const [isDragging, setIsDragging] = useState(false);

  const [selectedDrug, setSelectedDrug] = useState("Cisplatin");
  const [therapyDay, setTherapyDay] = useState(0);
  const [hoveredKey, setHoveredKey] = useState("");
  const [selectedKey, setSelectedKey] = useState("Lung");
  const [bodyData, setBodyData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState("");

  const genesKey = (matchedGenes || []).join(",");
  const matchedKey = (matchedTissues || []).join(",");
  const publicBase = process.env.PUBLIC_URL || "";

  const cleanedTissues = useMemo(
    () => (matchedTissues || []).map((t) => t.replace(/^TISSUE_/i, "").toLowerCase().trim()),
    [matchedTissues]
  );

  const isAutoMatched = (organ) =>
    cleanedTissues.some((t) =>
      organ.aliases.some((alias) => t === alias || t.includes(alias) || alias.includes(t))
    );

  useEffect(() => {
    const auto = ORGAN_REGIONS.find((o) => isAutoMatched(o));
    if (auto) setSelectedKey(auto.key);
  }, [matchedKey]);

  useEffect(() => {
    let active = true;
    const loadBodyMap = async () => {
      setLoading(true);
      setApiError("");
      try {
        const res = await predictBodyMap(matchedGenes, selectedDrug);
        if (active) setBodyData(res);
      } catch (err) {
        if (active) {
          setBodyData(null);
          setApiError(
            err.response?.data?.error || "ML backend offline — showing visual preview"
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    loadBodyMap();
    return () => {
      active = false;
    };
  }, [selectedDrug, genesKey]);

  const threshold = bodyData?.threshold ?? 3.542;
  const availableDrugs = useMemo(() => {
    const list = bodyData?.available_drugs || [];
    const merged = [...QUICK_DRUGS];
    list.forEach((d) => {
      if (!merged.includes(d)) merged.push(d);
    });
    return merged;
  }, [bodyData]);

  const getOrganMetrics = (organ) => {
    const ml = findOrganPrediction(organ, bodyData?.organs);
    let baseIc50 = ml?.predicted_ln_ic50 ?? null;

    if (baseIc50 === null && isAutoMatched(organ) && predictedIc50 !== null && predictedIc50 !== undefined) {
      baseIc50 = Number(predictedIc50);
    }

    if (baseIc50 === null) {
      return { ic50: null, status: "No data", color: "#38bdf8", topGenes: [], source: "scan_only" };
    }

    const drift =
      therapyDay > 0
        ? baseIc50 >= threshold
          ? (therapyDay / 180) * 0.72
          : (therapyDay / 180) * 0.22
        : 0;
    const adjusted = Number((baseIc50 + drift).toFixed(3));
    return {
      ic50: adjusted,
      baseIc50: Number(baseIc50.toFixed(3)),
      deltaFromThreshold: Number((adjusted - threshold).toFixed(3)),
      status: getStatusText(adjusted, threshold, resistanceStatus),
      color: getHeatColor(adjusted, threshold),
      topGenes: ml?.top_genes || [],
      source: ml ? "live_ml" : "report",
    };
  };

  const organSummaries = ORGAN_REGIONS.map((o) => ({ organ: o, metrics: getOrganMetrics(o) }));
  const resistantCount = organSummaries.filter((x) => x.metrics.status === "Resistant").length;
  const moderateCount = organSummaries.filter((x) => x.metrics.status === "Moderate").length;
  const sensitiveCount = organSummaries.filter((x) => x.metrics.status === "Sensitive").length;

  const focusOrgan =
    ORGAN_REGIONS.find((o) => o.key === hoveredKey) ||
    ORGAN_REGIONS.find((o) => o.key === selectedKey) ||
    ORGAN_REGIONS[3];

  const focusMetrics = getOrganMetrics(focusOrgan);
  const meterPct =
    focusMetrics.ic50 !== null
      ? Math.max(6, Math.min(98, Math.round(50 + ((focusMetrics.ic50 - threshold) / 3.0) * 44)))
      : 0;

  const isLive = Boolean(bodyData && !apiError);
  const activeAngle = TURNTABLE_ANGLES[angleIdx] || TURNTABLE_ANGLES[0];

  // Drag-to-spin handlers for 360° Turntable
  const handleTurntableDown = (e) => {
    dragStartX.current = e.clientX;
    setIsDragging(true);
  };
  const handleTurntableMove = (e) => {
    if (dragStartX.current === null) return;
    const dx = e.clientX - dragStartX.current;
    if (Math.abs(dx) >= 48) {
      const step = dx > 0 ? -1 : 1;
      setAngleIdx((prev) => (prev + step + TURNTABLE_ANGLES.length) % TURNTABLE_ANGLES.length);
      dragStartX.current = e.clientX;
    }
  };
  const handleTurntableUp = () => {
    dragStartX.current = null;
    setIsDragging(false);
  };

  const handleOrganClick = (organKey, jumpToMacro = false) => {
    setSelectedKey(organKey);
    if (mode === "drilldown" && jumpToMacro) {
      setDrillLevel(2);
    }
  };

  return (
    <div
      style={{
        position: "relative",
        padding: "22px 24px",
        background:
          "radial-gradient(circle at 18% 25%, rgba(14,165,233,0.14), transparent 44%), radial-gradient(circle at 82% 72%, rgba(239,68,68,0.10), transparent 45%), linear-gradient(135deg, #050a14 0%, #0a1222 55%, #060c18 100%)",
        color: "#f8fafc",
        borderRadius: "14px",
        border: "1px solid rgba(56,189,248,0.28)",
        marginTop: "1rem",
        boxShadow: "0 18px 42px rgba(2, 6, 23, 0.52), inset 0 1px 0 rgba(255,255,255,0.06)",
        overflow: "hidden",
      }}
    >
      <style>{SCAN_STYLES}</style>

      {/* Top Header + Mode Switcher + Controls */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          paddingBottom: "14px",
          marginBottom: "18px",
          borderBottom: "1px solid rgba(148,163,184,0.18)",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <h3 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 800, color: "#f8fafc" }}>
              Interactive Oncology Body Explorer
            </h3>
            <span
              style={{
                fontSize: "0.68rem",
                fontWeight: 700,
                padding: "3px 10px",
                borderRadius: "999px",
                background: isLive ? "rgba(34,197,94,0.16)" : "rgba(245,158,11,0.16)",
                color: isLive ? "#4ade80" : "#fbbf24",
                border: `1px solid ${isLive ? "rgba(34,197,94,0.45)" : "rgba(245,158,11,0.45)"}`,
              }}
            >
              {loading ? "UPDATING ML…" : isLive ? "LIVE MULTI-ORGAN ML" : "PREVIEW MODE"}
            </span>
          </div>
          <p style={{ margin: "4px 0 0", fontSize: "0.82rem", color: "#94a3b8" }}>
            {mode === "drilldown"
              ? "Click any organ to drill down: Body → Organ Macro → Tumor / Gene Profile."
              : "Drag left / right across the scanner (or click angle tabs) to spin 360°."}
          </p>
        </div>

        {/* Mode Switcher + Drug Select + Day Slider */}
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
          <div
            style={{
              display: "inline-flex",
              background: "rgba(15,23,42,0.88)",
              padding: "3px",
              borderRadius: "999px",
              border: "1px solid rgba(56,189,248,0.34)",
            }}
          >
            {[
              { id: "drilldown", label: "3-Level Drill-Down" },
              { id: "turntable", label: "360° Turntable" },
            ].map((tab) => {
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMode(tab.id)}
                  style={{
                    padding: "5px 12px",
                    fontSize: "0.74rem",
                    fontWeight: active ? 700 : 500,
                    borderRadius: "999px",
                    border: "none",
                    cursor: "pointer",
                    background: active ? "linear-gradient(90deg, #0284c7, #06b6d4)" : "transparent",
                    color: active ? "#f8fafc" : "#94a3b8",
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <select
            aria-label="Select drug for body heatmap"
            value={selectedDrug}
            onChange={(e) => setSelectedDrug(e.target.value)}
            style={{
              padding: "5px 10px",
              fontSize: "0.75rem",
              borderRadius: "8px",
              border: "1px solid rgba(148,163,184,0.3)",
              background: "#0f172a",
              color: "#e2e8f0",
              cursor: "pointer",
            }}
          >
            {availableDrugs.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              fontSize: "0.75rem",
              color: "#94a3b8",
              background: "rgba(15,23,42,0.7)",
              padding: "5px 10px",
              borderRadius: "8px",
              border: "1px solid rgba(148,163,184,0.22)",
            }}
          >
            <span>Day</span>
            <input
              type="range"
              min="0"
              max="180"
              step="30"
              value={therapyDay}
              onChange={(e) => setTherapyDay(Number(e.target.value))}
              style={{ width: "74px", accentColor: "#38bdf8", cursor: "pointer" }}
            />
            <span style={{ color: "#f8fafc", fontWeight: 700, minWidth: "28px", textAlign: "right" }}>
              D{therapyDay}
            </span>
          </label>
        </div>
      </div>

      {/* Main Split Layout */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "22px", alignItems: "flex-start" }}>
        {/* Left Interactive Visual Stage */}
        <div style={{ flex: "1 1 390px", maxWidth: "460px", margin: "0 auto", width: "100%" }}>
          {/* IDEA 3: 3-LEVEL MEDICAL DRILL-DOWN */}
          {mode === "drilldown" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {/* Breadcrumb Step Bar */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  flexWrap: "wrap",
                  padding: "6px 10px",
                  borderRadius: "10px",
                  background: "rgba(15,23,42,0.78)",
                  border: "1px solid rgba(56,189,248,0.24)",
                  fontSize: "0.74rem",
                }}
              >
                {[
                  { lvl: 1, label: "1. Full Body" },
                  { lvl: 2, label: `2. ${focusOrgan.label}` },
                  { lvl: 3, label: "3. Tumor / Gene" },
                ].map((step, i) => {
                  const active = drillLevel === step.lvl;
                  return (
                    <React.Fragment key={step.lvl}>
                      {i > 0 && <span style={{ color: "#64748b" }}>›</span>}
                      <button
                        type="button"
                        onClick={() => setDrillLevel(step.lvl)}
                        style={{
                          padding: "4px 10px",
                          borderRadius: "999px",
                          cursor: "pointer",
                          border: `1px solid ${active ? "#38bdf8" : "transparent"}`,
                          background: active ? "rgba(14,165,233,0.24)" : "transparent",
                          color: active ? "#e0f2fe" : "#94a3b8",
                          fontWeight: active ? 700 : 500,
                        }}
                      >
                        {step.label}
                      </button>
                    </React.Fragment>
                  );
                })}
              </div>

              {/* Drill-Down Stage Frame */}
              <div
                style={{
                  position: "relative",
                  aspectRatio: "3 / 4",
                  borderRadius: "14px",
                  overflow: "hidden",
                  background: "#040812",
                  border: `1px solid ${drillLevel > 1 ? focusMetrics.color : "rgba(56,189,248,0.38)"}`,
                  boxShadow: "0 18px 44px rgba(0,0,0,0.62)",
                }}
              >
                {/* LEVEL 1: Full Realistic PET-CT Body Scan */}
                {drillLevel === 1 && (
                  <div style={{ width: "100%", height: "100%", animation: "med03Float 5.2s ease-in-out infinite" }}>
                    <svg viewBox="0 0 300 400" style={{ display: "block", width: "100%", height: "100%" }}>
                      <defs>
                        <filter id="ddGlow" x="-60%" y="-60%" width="220%" height="220%">
                          <feGaussianBlur stdDeviation="3" result="b" />
                          <feMerge>
                            <feMergeNode in="b" />
                            <feMergeNode in="SourceGraphic" />
                          </feMerge>
                        </filter>
                        <filter id="ddHeat" x="-90%" y="-90%" width="280%" height="280%">
                          <feGaussianBlur stdDeviation="9" />
                        </filter>
                        <linearGradient id="ddLaser" x1="0%" y1="0%" x2="100%" y2="0%">
                          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0" />
                          <stop offset="50%" stopColor="#7dd3fc" stopOpacity="0.92" />
                          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
                        </linearGradient>
                      </defs>

                      <image href={`${publicBase}${HOLO_BODY_SRC}`} x="0" y="0" width="300" height="400" preserveAspectRatio="xMidYMid slice" />

                      {/* Sweeping laser scanline */}
                      <rect x="30" y="0" width="240" height="3" fill="url(#ddLaser)" style={{ animation: "med03Scan 4.4s ease-in-out infinite", pointerEvents: "none" }} />

                      {/* Live affected organ thermal glow */}
                      <g style={{ mixBlendMode: "screen", pointerEvents: "none" }}>
                        {organSummaries.map(({ organ, metrics: m }) => {
                          const pos = organ.holo;
                          const isSel = focusOrgan.key === organ.key;
                          const auto = isAutoMatched(organ);
                          const isRes = m.status === "Resistant";
                          if (!isSel && !auto && !isRes) return null;
                          return (
                            <ellipse
                              key={`plume_${organ.key}`}
                              cx={pos.cx}
                              cy={pos.cy}
                              rx={pos.rx * (isSel ? 1.25 : 0.95)}
                              ry={pos.ry * (isSel ? 1.25 : 0.95)}
                              fill={m.color}
                              fillOpacity={isSel ? 0.55 : 0.34}
                              filter="url(#ddHeat)"
                              style={{ animation: "med03Pulse 2.2s ease-in-out infinite" }}
                            />
                          );
                        })}
                      </g>

                      {organSummaries.map(({ organ, metrics: m }) => {
                        const pos = organ.holo;
                        const isSel = focusOrgan.key === organ.key;
                        const auto = isAutoMatched(organ);
                        const isRes = m.status === "Resistant";
                        return (
                          <g key={organ.key}>
                            {(isSel || auto) && (
                              <ellipse
                                cx={pos.cx}
                                cy={pos.cy}
                                rx={pos.rx + 2}
                                ry={pos.ry + 2}
                                fill="none"
                                stroke={isSel ? "#ffffff" : m.color}
                                strokeWidth={isSel ? 2 : 1.5}
                                style={{
                                  transformOrigin: `${pos.cx}px ${pos.cy}px`,
                                  animation: "med03Beacon 2.2s ease-out infinite",
                                  pointerEvents: "none",
                                }}
                              />
                            )}
                            <circle
                              cx={pos.cx}
                              cy={pos.cy}
                              r={isSel ? 5.5 : auto ? 4.5 : isRes ? 4 : 3}
                              fill={isSel ? "#ffffff" : m.color}
                              stroke="#040812"
                              strokeWidth="1.4"
                              filter={isSel || auto || isRes ? "url(#ddGlow)" : undefined}
                              style={{ pointerEvents: "none" }}
                            />
                            <ellipse
                              cx={pos.cx}
                              cy={pos.cy}
                              rx={Math.max(pos.rx, 18)}
                              ry={Math.max(pos.ry, 15)}
                              fill="transparent"
                              style={{ cursor: "pointer" }}
                              onMouseEnter={() => setHoveredKey(organ.key)}
                              onMouseLeave={() => setHoveredKey("")}
                              onClick={() => handleOrganClick(organ.key, true)}
                            />
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                )}

                {/* LEVEL 2: Pixel-Accurate SVG ViewBox Zoom into Selected Organ on the SAME Body Scan */}
                {drillLevel === 2 && (() => {
                  const pos = focusOrgan.holo;
                  const cropW = Math.max(96, pos.rx * 3.8);
                  const cropH = (cropW * 4) / 3;
                  const vbX = Math.max(0, Math.min(300 - cropW, pos.cx - cropW / 2));
                  const vbY = Math.max(0, Math.min(400 - cropH, pos.cy - cropH / 2));
                  const currIdx = ORGAN_REGIONS.findIndex((o) => o.key === focusOrgan.key);
                  const prevOrgan = ORGAN_REGIONS[(currIdx - 1 + ORGAN_REGIONS.length) % ORGAN_REGIONS.length];
                  const nextOrgan = ORGAN_REGIONS[(currIdx + 1) % ORGAN_REGIONS.length];

                  return (
                    <div style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden", background: "#050a14" }}>
                      <svg
                        viewBox={`${vbX} ${vbY} ${cropW} ${cropH}`}
                        style={{ display: "block", width: "100%", height: "100%" }}
                      >
                        <defs>
                          <filter id="l2Heat" x="-90%" y="-90%" width="280%" height="280%">
                            <feGaussianBlur stdDeviation="5" />
                          </filter>
                          <filter id="l2Glow" x="-60%" y="-60%" width="220%" height="220%">
                            <feGaussianBlur stdDeviation="1.8" result="b" />
                            <feMerge>
                              <feMergeNode in="b" />
                              <feMergeNode in="SourceGraphic" />
                            </feMerge>
                          </filter>
                          <radialGradient id="l2CoreHot" cx="50%" cy="50%" r="50%">
                            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.92" />
                            <stop offset="35%" stopColor="#fde047" stopOpacity="0.7" />
                            <stop offset="72%" stopColor={focusMetrics.color} stopOpacity="0.4" />
                            <stop offset="100%" stopColor={focusMetrics.color} stopOpacity="0" />
                          </radialGradient>
                        </defs>

                        {/* Exact same /oncology-body-scan.jpg zoomed tightly onto focusOrgan */}
                        <image
                          href={`${publicBase}${HOLO_BODY_SRC}`}
                          x="0"
                          y="0"
                          width="300"
                          height="400"
                        />

                        {/* Focused Thermal Hotspot Plume locked directly onto the organ */}
                        <g style={{ mixBlendMode: "screen", pointerEvents: "none" }}>
                          <ellipse
                            cx={pos.cx}
                            cy={pos.cy}
                            rx={pos.rx * 1.18}
                            ry={pos.ry * 1.18}
                            fill="url(#l2CoreHot)"
                            fillOpacity="0.68"
                            filter="url(#l2Heat)"
                            style={{ animation: "med03Pulse 2s ease-in-out infinite" }}
                          />
                        </g>

                        {/* Expanding Pulse Beacon locked onto exact organ center */}
                        <ellipse
                          cx={pos.cx}
                          cy={pos.cy}
                          rx={pos.rx + 2}
                          ry={pos.ry + 2}
                          fill="none"
                          stroke={focusMetrics.color}
                          strokeWidth="1.2"
                          style={{
                            transformOrigin: `${pos.cx}px ${pos.cy}px`,
                            animation: "med03Beacon 2.1s ease-out infinite",
                            pointerEvents: "none",
                          }}
                        />

                        {/* Rotating Dashed Surgical Lock-On Ring */}
                        <circle
                          cx={pos.cx}
                          cy={pos.cy}
                          r={Math.max(pos.rx, pos.ry) + 5}
                          fill="none"
                          stroke="#ffffff"
                          strokeWidth="0.9"
                          strokeDasharray="4 3"
                          filter="url(#l2Glow)"
                          style={{
                            transformOrigin: `${pos.cx}px ${pos.cy}px`,
                            animation: "med03SpinSlow 14s linear infinite",
                            pointerEvents: "none",
                          }}
                        />

                        {/* Center Crosshair */}
                        <g stroke="#e0f2fe" strokeOpacity="0.7" strokeWidth="0.6" style={{ pointerEvents: "none" }}>
                          <line x1={pos.cx - 8} y1={pos.cy} x2={pos.cx - 2.5} y2={pos.cy} />
                          <line x1={pos.cx + 2.5} y1={pos.cy} x2={pos.cx + 8} y2={pos.cy} />
                          <line x1={pos.cx} y1={pos.cy - 8} x2={pos.cx} y2={pos.cy - 2.5} />
                          <line x1={pos.cx} y1={pos.cy + 2.5} x2={pos.cx} y2={pos.cy + 8} />
                        </g>

                        {/* Clickable Hotspot Area -> Level 3 */}
                        <ellipse
                          cx={pos.cx}
                          cy={pos.cy}
                          rx={Math.max(pos.rx, 14)}
                          ry={Math.max(pos.ry, 12)}
                          fill="transparent"
                          style={{ cursor: "pointer" }}
                          onClick={() => setDrillLevel(3)}
                        />
                      </svg>

                      {/* Depth Vignette */}
                      <div
                        aria-hidden="true"
                        style={{
                          position: "absolute",
                          inset: 0,
                          background: "radial-gradient(circle at 50% 50%, transparent 40%, rgba(4,8,18,0.72) 100%)",
                          pointerEvents: "none",
                        }}
                      />

                      {/* Prev / Next Organ Quick-Step + Dive to Level 3 Button */}
                      <div
                        style={{
                          position: "absolute",
                          left: "12px",
                          right: "12px",
                          bottom: "44px",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "8px",
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedKey(prevOrgan.key)}
                          style={{
                            padding: "6px 10px",
                            borderRadius: "999px",
                            background: "rgba(4,8,18,0.88)",
                            border: "1px solid rgba(148,163,184,0.38)",
                            color: "#e2e8f0",
                            fontSize: "0.72rem",
                            fontWeight: 600,
                            cursor: "pointer",
                          }}
                        >
                          ‹ {prevOrgan.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDrillLevel(3)}
                          style={{
                            padding: "6px 13px",
                            borderRadius: "999px",
                            background: "rgba(4,8,18,0.92)",
                            border: `1px solid ${focusMetrics.color}`,
                            color: "#f8fafc",
                            fontSize: "0.72rem",
                            fontWeight: 700,
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                          }}
                        >
                          Dive to Genes →
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedKey(nextOrgan.key)}
                          style={{
                            padding: "6px 10px",
                            borderRadius: "999px",
                            background: "rgba(4,8,18,0.88)",
                            border: "1px solid rgba(148,163,184,0.38)",
                            color: "#e2e8f0",
                            fontSize: "0.72rem",
                            fontWeight: 600,
                            cursor: "pointer",
                          }}
                        >
                          {nextOrgan.label} ›
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* LEVEL 3: Organ-Specific Cellular & Gene Driver Panel (No Mismatched Lung Image!) */}
                {drillLevel === 3 && (
                  <div
                    style={{
                      position: "relative",
                      width: "100%",
                      height: "100%",
                      overflow: "hidden",
                      background: `radial-gradient(circle at 50% 34%, ${focusMetrics.color}2e 0%, rgba(14,165,233,0.12) 42%, #040812 82%)`,
                    }}
                  >
                    {/* Live rotating 3D-illusion DNA Double Helix with real mutated driver gene markers */}
                    <LiveDnaHelix topGenes={focusMetrics.topGenes} accentColor={focusMetrics.color} />

                    <div
                      style={{
                        position: "relative",
                        zIndex: 1,
                        width: "100%",
                        height: "100%",
                        padding: "54px 18px 54px",
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "center",
                        gap: "10px",
                      }}
                    >
                      <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#7dd3fc", letterSpacing: "0.08em" }}>
                        LEVEL 3 · CELLULAR &amp; GENE DRIVERS
                      </div>
                      <div style={{ fontSize: "1.28rem", fontWeight: 800, color: "#f8fafc" }}>
                        {focusOrgan.label} · {selectedDrug}
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
                        <span style={{ fontSize: "0.84rem", color: focusMetrics.color, fontWeight: 800, fontFamily: "monospace" }}>
                          {focusMetrics.ic50 !== null
                            ? `ln(IC50) ${focusMetrics.ic50.toFixed(3)}`
                            : "NO PREDICTION"}
                        </span>
                        <span
                          style={{
                            fontSize: "0.7rem",
                            fontWeight: 800,
                            padding: "2px 9px",
                            borderRadius: "999px",
                            color: focusMetrics.color,
                            border: `1px solid ${focusMetrics.color}`,
                            background: `${focusMetrics.color}20`,
                          }}
                        >
                          {focusMetrics.status.toUpperCase()}
                        </span>
                        <span style={{ fontSize: "0.72rem", color: "#94a3b8", fontFamily: "monospace" }}>
                          thr {threshold.toFixed(2)}
                        </span>
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: "7px", marginTop: "6px" }}>
                        {focusMetrics.topGenes.length > 0 ? (
                          focusMetrics.topGenes.map((g) => {
                            const pos = g.delta > 0;
                            const gc = pos ? "#f87171" : "#4ade80";
                            return (
                              <div
                                key={g.gene}
                                style={{
                                  padding: "8px 12px",
                                  borderRadius: "10px",
                                  background: "rgba(4,8,18,0.82)",
                                  border: `1px solid ${gc}66`,
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  fontSize: "0.82rem",
                                }}
                              >
                                <strong style={{ fontFamily: "monospace", color: "#f8fafc" }}>{g.gene}</strong>
                                <span style={{ color: "#cbd5e1", fontSize: "0.74rem" }}>
                                  {pos ? "Drives resistance" : "Drives sensitivity"}
                                </span>
                                <strong style={{ fontFamily: "monospace", color: gc }}>
                                  {pos ? "+" : ""}{Number(g.delta).toFixed(3)}
                                </strong>
                              </div>
                            );
                          })
                        ) : (
                          <div style={{ padding: "11px 13px", borderRadius: "10px", background: "rgba(4,8,18,0.78)", border: "1px solid rgba(148,163,184,0.28)", fontSize: "0.78rem", color: "#cbd5e1", lineHeight: 1.45 }}>
                            {apiError || "Upload a MAF / VCF / PDF report with matched genes to inspect real leave-one-gene-out drivers for this organ."}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setDrillLevel(1)}
                        style={{
                          alignSelf: "flex-start",
                          marginTop: "6px",
                          padding: "6px 12px",
                          borderRadius: "999px",
                          background: "rgba(15,23,42,0.9)",
                          border: "1px solid rgba(56,189,248,0.45)",
                          color: "#e0f2fe",
                          fontSize: "0.74rem",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        ← Back to Full Body
                      </button>
                    </div>
                  </div>
                )}

                {/* Fixed Top Overlay Badge */}
                <div
                  style={{
                    position: "absolute",
                    top: "10px",
                    left: "10px",
                    right: "10px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    pointerEvents: "none",
                  }}
                >
                  <span
                    style={{
                      padding: "4px 10px",
                      borderRadius: "999px",
                      fontSize: "0.68rem",
                      fontWeight: 700,
                      fontFamily: "monospace",
                      background: "rgba(4,8,18,0.84)",
                      border: `1px solid ${drillLevel > 1 ? focusMetrics.color : "rgba(56,189,248,0.35)"}`,
                      color: "#e0f2fe",
                    }}
                  >
                    {drillLevel === 1
                      ? "LVL 1 · CLICK ANY ORGAN TO DIVE"
                      : drillLevel === 2
                      ? `LVL 2 · ${focusOrgan.label.toUpperCase()} MACRO`
                      : `LVL 3 · DNA & RESISTANCE`}
                  </span>
                  {drillLevel > 1 && (
                    <button
                      type="button"
                      onClick={() => setDrillLevel((l) => Math.max(1, l - 1))}
                      style={{
                        pointerEvents: "auto",
                        padding: "4px 10px",
                        borderRadius: "999px",
                        fontSize: "0.68rem",
                        fontWeight: 700,
                        background: "rgba(4,8,18,0.88)",
                        border: "1px solid rgba(148,163,184,0.4)",
                        color: "#f8fafc",
                        cursor: "pointer",
                      }}
                    >
                      ← Back
                    </button>
                  )}
                </div>

                {/* Fixed Bottom Legend */}
                <div
                  style={{
                    position: "absolute",
                    left: "12px",
                    right: "12px",
                    bottom: "10px",
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "5px 10px",
                    borderRadius: "8px",
                    background: "rgba(4,8,18,0.84)",
                    border: "1px solid rgba(56,189,248,0.28)",
                    pointerEvents: "none",
                  }}
                >
                  <span style={{ fontSize: "0.65rem", fontWeight: 700, color: "#4ade80", fontFamily: "monospace" }}>
                    SENSITIVE
                  </span>
                  <div style={{ flex: 1, height: "6px", borderRadius: "999px", background: "linear-gradient(90deg, #06b6d4 0%, #22c55e 30%, #facc15 65%, #ff3b30 100%)" }} />
                  <span style={{ fontSize: "0.65rem", fontWeight: 700, color: "#f87171", fontFamily: "monospace" }}>
                    RESISTANT
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* IDEA 4: 360° TURNTABLE ROTATION (DRAG TO SPIN) */}
          {mode === "turntable" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {/* Angle Quick Tabs */}
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                {TURNTABLE_ANGLES.map((a) => {
                  const active = angleIdx === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setAngleIdx(a.id)}
                      style={{
                        flex: "1 1 auto",
                        padding: "6px 10px",
                        borderRadius: "999px",
                        fontSize: "0.72rem",
                        fontWeight: active ? 700 : 500,
                        fontFamily: "monospace",
                        cursor: "pointer",
                        border: `1px solid ${active ? "#38bdf8" : "rgba(148,163,184,0.26)"}`,
                        background: active ? "rgba(14,165,233,0.24)" : "rgba(15,23,42,0.72)",
                        color: active ? "#e0f2fe" : "#94a3b8",
                      }}
                    >
                      {a.label} ({a.deg}°)
                    </button>
                  );
                })}
              </div>

              {/* Draggable 360° Viewport */}
              <div
                onPointerDown={handleTurntableDown}
                onPointerMove={handleTurntableMove}
                onPointerUp={handleTurntableUp}
                onPointerLeave={handleTurntableUp}
                style={{
                  position: "relative",
                  aspectRatio: "3 / 4",
                  borderRadius: "14px",
                  overflow: "hidden",
                  background: "#060b16",
                  border: "1px solid rgba(56,189,248,0.42)",
                  boxShadow: "0 18px 44px rgba(0,0,0,0.62)",
                  cursor: isDragging ? "grabbing" : "grab",
                  userSelect: "none",
                  touchAction: "none",
                }}
              >
                <div
                  style={{
                    width: "400%",
                    height: "100%",
                    display: "flex",
                    transform: `translateX(${activeAngle.shiftPct}%)`,
                    transition: "transform 420ms cubic-bezier(0.22,1,0.36,1)",
                  }}
                >
                  <img
                    src={`${publicBase}${TURNTABLE_360_SRC}`}
                    alt="360-degree holographic human anatomy turntable"
                    draggable={false}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      pointerEvents: "none",
                    }}
                  />
                </div>

                {/* Live Degree & Drag Hint Overlay */}
                <div
                  style={{
                    position: "absolute",
                    top: "12px",
                    left: "12px",
                    right: "12px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    pointerEvents: "none",
                  }}
                >
                  <span style={{ padding: "4px 10px", borderRadius: "999px", fontSize: "0.7rem", fontWeight: 700, fontFamily: "monospace", background: "rgba(4,8,18,0.84)", border: "1px solid rgba(56,189,248,0.4)", color: "#7dd3fc" }}>
                    {activeAngle.label} · {activeAngle.deg}°
                  </span>
                  <span style={{ padding: "4px 10px", borderRadius: "999px", fontSize: "0.68rem", fontWeight: 600, background: "rgba(4,8,18,0.78)", color: "#cbd5e1" }}>
                    ⇄ DRAG TO SPIN
                  </span>
                </div>

                {/* Bottom Scrubber Slider */}
                <div
                  style={{
                    position: "absolute",
                    left: "14px",
                    right: "14px",
                    bottom: "12px",
                    padding: "8px 12px",
                    borderRadius: "10px",
                    background: "rgba(4,8,18,0.86)",
                    border: "1px solid rgba(56,189,248,0.28)",
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  <span style={{ fontSize: "0.68rem", color: "#94a3b8", fontFamily: "monospace" }}>0°</span>
                  <input
                    type="range"
                    min="0"
                    max="3"
                    step="1"
                    value={angleIdx}
                    onChange={(e) => setAngleIdx(Number(e.target.value))}
                    style={{ flex: 1, accentColor: "#38bdf8", cursor: "pointer" }}
                  />
                  <span style={{ fontSize: "0.68rem", color: "#94a3b8", fontFamily: "monospace" }}>180°</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right: Real ML Telemetry Panel */}
        <div style={{ flex: "1 1 320px", minWidth: 0, display: "flex", flexDirection: "column", gap: "12px" }}>
          {/* Quick Drug Pills */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            {QUICK_DRUGS.map((drug) => {
              const active = selectedDrug === drug;
              return (
                <button
                  key={drug}
                  type="button"
                  onClick={() => setSelectedDrug(drug)}
                  style={{
                    padding: "5px 12px",
                    fontSize: "0.75rem",
                    fontWeight: active ? 700 : 500,
                    borderRadius: "999px",
                    cursor: "pointer",
                    border: `1px solid ${active ? "#38bdf8" : "rgba(148,163,184,0.28)"}`,
                    background: active ? "rgba(14,165,233,0.24)" : "rgba(15,23,42,0.7)",
                    color: active ? "#e0f2fe" : "#cbd5e1",
                  }}
                >
                  {drug}
                </button>
              );
            })}
          </div>

          {/* Summary Counters */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px" }}>
            <div style={{ padding: "10px 12px", borderRadius: "10px", background: "rgba(239,68,68,0.14)", border: "1px solid rgba(239,68,68,0.38)" }}>
              <div style={{ fontSize: "0.68rem", color: "#fca5a5", fontWeight: 700 }}>RESISTANT</div>
              <div style={{ fontSize: "1.25rem", fontWeight: 800, color: "#fef2f2" }}>{resistantCount}</div>
            </div>
            <div style={{ padding: "10px 12px", borderRadius: "10px", background: "rgba(250,204,21,0.12)", border: "1px solid rgba(250,204,21,0.34)" }}>
              <div style={{ fontSize: "0.68rem", color: "#fde68a", fontWeight: 700 }}>MODERATE</div>
              <div style={{ fontSize: "1.25rem", fontWeight: 800, color: "#fefce8" }}>{moderateCount}</div>
            </div>
            <div style={{ padding: "10px 12px", borderRadius: "10px", background: "rgba(34,197,94,0.12)", border: "1px solid rgba(34,197,94,0.34)" }}>
              <div style={{ fontSize: "0.68rem", color: "#86efac", fontWeight: 700 }}>SENSITIVE</div>
              <div style={{ fontSize: "1.25rem", fontWeight: 800, color: "#f0fdf4" }}>{sensitiveCount}</div>
            </div>
          </div>

          {/* Selected Organ Card */}
          <div
            style={{
              padding: "16px 18px",
              background: "rgba(15, 23, 42, 0.82)",
              borderRadius: "12px",
              border: `1px solid ${focusMetrics.ic50 !== null ? focusMetrics.color : "rgba(148,163,184,0.24)"}`,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "10px" }}>
              <div>
                <div style={{ fontSize: "1.08rem", fontWeight: 800, color: "#f8fafc" }}>
                  {focusOrgan.label} · {selectedDrug}
                </div>
                <div style={{ fontSize: "0.78rem", color: "#94a3b8", marginTop: "2px" }}>
                  {isAutoMatched(focusOrgan) ? "Auto-matched organ from report" : "Selected organ"}
                  {therapyDay > 0 ? ` · Day ${therapyDay} simulation` : ""}
                </div>
              </div>
              <span
                style={{
                  fontSize: "0.72rem",
                  fontWeight: 800,
                  padding: "3px 10px",
                  borderRadius: "999px",
                  color: focusMetrics.color,
                  border: `1px solid ${focusMetrics.color}`,
                  background: `${focusMetrics.color}22`,
                }}
              >
                {focusMetrics.status.toUpperCase()}
              </span>
            </div>

            <div style={{ marginTop: "12px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", marginBottom: "5px" }}>
                <span style={{ color: "#94a3b8" }}>Predicted ln(IC50)</span>
                <span style={{ fontFamily: "monospace", fontWeight: 700, color: "#f8fafc" }}>
                  {focusMetrics.ic50 !== null ? focusMetrics.ic50.toFixed(3) : "N/A"}
                  {focusMetrics.deltaFromThreshold !== undefined && (
                    <span style={{ marginLeft: "8px", fontSize: "0.74rem", color: focusMetrics.deltaFromThreshold >= 0 ? "#f87171" : "#4ade80" }}>
                      ({focusMetrics.deltaFromThreshold >= 0 ? "+" : ""}{focusMetrics.deltaFromThreshold.toFixed(2)} vs thr)
                    </span>
                  )}
                </span>
              </div>
              <div style={{ height: "9px", borderRadius: "999px", background: "rgba(148,163,184,0.2)", overflow: "hidden" }}>
                <div
                  style={{
                    width: `${meterPct}%`,
                    height: "100%",
                    borderRadius: "999px",
                    background: focusMetrics.ic50 !== null
                      ? `linear-gradient(90deg, #06b6d4 0%, #22c55e 32%, #facc15 65%, ${focusMetrics.color} 100%)`
                      : "rgba(148,163,184,0.3)",
                    transition: "width 280ms ease",
                  }}
                />
              </div>
            </div>

            <div style={{ marginTop: "14px", paddingTop: "12px", borderTop: "1px solid rgba(148,163,184,0.18)" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#94a3b8", marginBottom: "7px", letterSpacing: "0.04em" }}>
                TOP DRIVING GENES (LEAVE-ONE-GENE-OUT DELTA)
              </div>
              {focusMetrics.topGenes.length > 0 ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  {focusMetrics.topGenes.map((item) => {
                    const pos = item.delta > 0;
                    const gc = pos ? "#f87171" : "#4ade80";
                    const barW = Math.min(100, Math.max(12, Math.abs(item.delta) * 160));
                    return (
                      <div key={item.gene} style={{ padding: "6px 9px", borderRadius: "8px", background: "rgba(30,41,59,0.62)", fontSize: "0.78rem" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                          <strong style={{ fontFamily: "monospace", color: "#f8fafc" }}>{item.gene}</strong>
                          <span style={{ color: "#94a3b8", fontSize: "0.72rem" }}>{pos ? "pushes resistance" : "pushes sensitivity"}</span>
                          <strong style={{ fontFamily: "monospace", color: gc }}>
                            {pos ? "+" : ""}{Number(item.delta).toFixed(3)}
                          </strong>
                        </div>
                        <div style={{ height: "4px", borderRadius: "999px", background: "rgba(148,163,184,0.18)", overflow: "hidden" }}>
                          <div style={{ width: `${barW}%`, height: "100%", borderRadius: "999px", background: gc }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div style={{ fontSize: "0.76rem", color: "#94a3b8" }}>
                  {apiError || (matchedGenes.length === 0 ? "Upload a report with matched genes to compute organ attribution." : "No non-zero marginal gene shift for this organ/drug.")}
                </div>
              )}
            </div>
          </div>

          {/* All Organs Readings Grid */}
          <div style={{ padding: "12px 14px", borderRadius: "12px", background: "rgba(15,23,42,0.7)", border: "1px solid rgba(148,163,184,0.2)" }}>
            <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#94a3b8", marginBottom: "8px", letterSpacing: "0.04em" }}>
              ALL ORGAN READINGS ({ORGAN_REGIONS.length})
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(145px, 1fr))", gap: "6px" }}>
              {organSummaries.map(({ organ, metrics: m }) => {
                const active = focusOrgan.key === organ.key;
                return (
                  <button
                    key={organ.key}
                    type="button"
                    onClick={() => handleOrganClick(organ.key, true)}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "6px",
                      padding: "6px 9px",
                      fontSize: "0.73rem",
                      borderRadius: "8px",
                      cursor: "pointer",
                      border: `1px solid ${active ? m.color : "rgba(148,163,184,0.18)"}`,
                      background: active ? `${m.color}24` : "rgba(30,41,59,0.5)",
                      color: "#e2e8f0",
                      textAlign: "left",
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", fontWeight: active ? 700 : 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      <span style={{ width: "6px", height: "6px", borderRadius: "999px", background: m.color, flexShrink: 0 }} />
                      {organ.label}
                    </span>
                    <span style={{ fontFamily: "monospace", fontSize: "0.7rem", color: m.ic50 !== null ? m.color : "#64748b", fontWeight: 700 }}>
                      {m.ic50 !== null ? m.ic50.toFixed(2) : "—"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
