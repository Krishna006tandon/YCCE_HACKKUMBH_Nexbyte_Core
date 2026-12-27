import React, { useEffect, useState } from "react";

const ORGAN_REGIONS = [
  { key: "Brain", aliases: ["brain", "cns", "cns/brain", "peripheral nervous system"], label: "Brain / CNS", cx: 120, cy: 36, r: 15 },
  { key: "Head and Neck", aliases: ["head and neck", "esophagus"], label: "Head & Neck", cx: 120, cy: 66, r: 9 },
  { key: "Thyroid", aliases: ["thyroid"], label: "Thyroid", cx: 120, cy: 82, rx: 10, ry: 5 },
  { key: "Lung", aliases: ["lung", "pleura"], label: "Lungs", cx: 120, cy: 122, rx: 28, ry: 21 },
  { key: "Breast", aliases: ["breast"], label: "Breast", cx: 120, cy: 132, rx: 24, ry: 10.5 },
  { key: "Liver", aliases: ["liver", "biliary tract"], label: "Liver", cx: 102, cy: 157, rx: 16, ry: 9.5 },
  { key: "Stomach", aliases: ["stomach", "esophagus/stomach"], label: "Stomach", cx: 136, cy: 160, rx: 13.5, ry: 10.5 },
  { key: "Pancreas", aliases: ["pancreas"], label: "Pancreas", cx: 120, cy: 171, rx: 16, ry: 6 },
  { key: "Kidney", aliases: ["kidney"], label: "Kidneys", cx: 120, cy: 182, rx: 24, ry: 7.5 },
  { key: "Colon", aliases: ["colon", "bowel", "intestine"], label: "Colon / Bowel", cx: 120, cy: 202, rx: 23, ry: 13 },
  { key: "Ovary", aliases: ["ovary", "uterus", "cervix"], label: "Ovary / Pelvis", cx: 120, cy: 223, rx: 20, ry: 9 },
  { key: "Prostate", aliases: ["prostate", "bladder", "bladder/urinary tract", "testis"], label: "Prostate / Bladder", cx: 120, cy: 230, r: 8.5 },
  { key: "Skin", aliases: ["skin", "soft tissue"], label: "Skin", cx: 61, cy: 166, rx: 7.5, ry: 20 },
  { key: "Bone", aliases: ["bone", "lymphoid", "myeloid"], label: "Bone / Marrow", cx: 99, cy: 294, rx: 7, ry: 32 },
];

const BODY_PATH = `
  M 120 12
  C 105 12 96 24 97 41
  C 97 52 103 61 110 65
  L 110 77
  C 104 82 85 85 74 93
  C 64 100 59 114 56 134
  L 46 184
  C 43 196 38 208 36 215
  C 34 221 41 225 45 219
  L 53 204
  L 62 183
  L 72 135
  C 74 128 77 125 79 129
  C 82 146 84 166 86 184
  C 88 200 84 218 82 232
  C 80 250 82 274 84 294
  L 86 346
  C 86 357 82 367 78 372
  C 75 376 80 381 88 381
  C 98 381 102 376 102 366
  L 106 300
  L 115 244
  C 116 239 124 239 125 244
  L 134 300
  L 138 366
  C 138 376 142 381 152 381
  C 160 381 165 376 162 372
  C 158 367 154 357 154 346
  L 156 294
  C 158 274 160 250 158 232
  C 156 218 152 200 154 184
  C 156 166 158 146 161 129
  C 163 125 166 128 168 135
  L 178 183
  L 187 204
  L 195 219
  C 199 225 206 221 204 215
  C 202 208 197 196 194 184
  L 184 134
  C 181 114 176 100 166 93
  C 155 85 136 82 130 77
  L 130 65
  C 137 61 143 52 143 41
  C 144 24 135 12 120 12 Z
`;

const SCAN_STYLES = `
@keyframes med03Scan {
  0% { transform: translateY(10px); opacity: 0.2; }
  12% { opacity: 0.95; }
  88% { opacity: 0.95; }
  100% { transform: translateY(370px); opacity: 0.15; }
}
@keyframes med03Pulse {
  0%, 100% { opacity: 0.45; transform: scale(0.95); }
  50% { opacity: 1; transform: scale(1.12); }
}
@keyframes med03Ring {
  0% { stroke-dashoffset: 0; }
  100% { stroke-dashoffset: -120; }
}
`;

export default function BodyHeatmap({ matchedTissues = [], resistanceStatus = "", predictedIc50 = null }) {
  const [hovered, setHovered] = useState(null);
  const [selectedKey, setSelectedKey] = useState("");
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const cleanedTissues = matchedTissues.map((t) =>
    t.replace(/^TISSUE_/i, "").toLowerCase().trim()
  );

  const matchedKey = matchedTissues.join(",");
  useEffect(() => {
    if (matchedKey) setSelectedKey("");
  }, [matchedKey]);

  const isAutoMatched = (organ) =>
    cleanedTissues.some((t) =>
      organ.aliases.some((alias) => t === alias || t.includes(alias) || alias.includes(t))
    );

  const isOrganActive = (organ) =>
    isAutoMatched(organ) || (selectedKey && organ.key.toLowerCase() === selectedKey.toLowerCase());

  const activeOrganList = ORGAN_REGIONS.filter((o) => isOrganActive(o));
  const selectedOrganObj = ORGAN_REGIONS.find((o) => o.key === selectedKey) || null;
  const focusOrgan = hovered || selectedOrganObj || activeOrganList[0] || null;
  const isResistant = resistanceStatus === "Resistant";
  const isSensitive = resistanceStatus === "Sensitive";
  const heatColor = isResistant ? "#ff4d2d" : isSensitive ? "#22c55e" : "#f59e0b";
  const gradId = isResistant ? "bhHot" : isSensitive ? "bhCool" : "bhWarm";

  // Map ln(IC50) roughly to 0-100% heat meter for visual feedback
  const ic50Pct =
    predictedIc50 !== null && predictedIc50 !== undefined
      ? Math.max(8, Math.min(98, Math.round(((Number(predictedIc50) + 2) / 8) * 100)))
      : isResistant
      ? 82
      : isSensitive
      ? 28
      : 50;

  const handleMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: (-ny * 10).toFixed(2), ry: (nx * 18).toFixed(2) });
  };

  return (
    <div
      style={{
        position: "relative",
        display: "flex",
        flexWrap: "wrap",
        gap: "28px",
        alignItems: "center",
        padding: "22px 24px",
        background:
          "radial-gradient(circle at 22% 35%, rgba(14,165,233,0.18), transparent 46%), radial-gradient(circle at 80% 70%, rgba(239,68,68,0.10), transparent 45%), linear-gradient(135deg, #060b16 0%, #0d1526 52%, #09101f 100%)",
        color: "#f8fafc",
        borderRadius: "14px",
        border: "1px solid rgba(56,189,248,0.28)",
        marginTop: "1rem",
        boxShadow: "0 18px 42px rgba(2, 6, 23, 0.45), inset 0 1px 0 rgba(255,255,255,0.06)",
        overflow: "hidden",
      }}
    >
      <style>{SCAN_STYLES}</style>

      {/* Subtle background grid */}
      <div
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage:
            "linear-gradient(rgba(56,189,248,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(56,189,248,0.04) 1px, transparent 1px)",
          backgroundSize: "26px 26px",
          pointerEvents: "none",
        }}
      />

      {/* Interactive 3D Tilt Scanner Stage */}
      <div
        onMouseMove={handleMove}
        onMouseLeave={() => setTilt({ rx: 0, ry: 0 })}
        style={{
          position: "relative",
          flex: "0 0 auto",
          margin: "0 auto",
          perspective: "900px",
          padding: "4px 12px",
        }}
      >
        <div
          style={{
            transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
            transition: "transform 160ms ease-out",
            transformStyle: "preserve-3d",
          }}
        >
          <svg viewBox="0 0 240 410" width="230" height="390" style={{ display: "block" }}>
            <defs>
              <clipPath id="bhClip">
                <path d={BODY_PATH} />
              </clipPath>

              <linearGradient id="bhBase3D" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#1e3a8a" stopOpacity="0.95" />
                <stop offset="22%" stopColor="#0284c7" stopOpacity="0.95" />
                <stop offset="50%" stopColor="#10b981" stopOpacity="0.88" />
                <stop offset="78%" stopColor="#0284c7" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#1e3a8a" stopOpacity="0.95" />
              </linearGradient>

              <radialGradient id="bhCore" cx="50%" cy="37%" r="45%">
                <stop offset="0%" stopColor={isResistant ? "#ef4444" : "#f59e0b"} stopOpacity="0.82" />
                <stop offset="42%" stopColor="#f97316" stopOpacity="0.52" />
                <stop offset="75%" stopColor="#eab308" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
              </radialGradient>

              <linearGradient id="bhSpec" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#000" stopOpacity="0.58" />
                <stop offset="26%" stopColor="#fff" stopOpacity="0.16" />
                <stop offset="48%" stopColor="#e0f2fe" stopOpacity="0.3" />
                <stop offset="74%" stopColor="#fff" stopOpacity="0.06" />
                <stop offset="100%" stopColor="#000" stopOpacity="0.6" />
              </linearGradient>

              <linearGradient id="bhScanLine" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#38bdf8" stopOpacity="0" />
                <stop offset="50%" stopColor="#7dd3fc" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
              </linearGradient>

              <radialGradient id="bhHot" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#fef08a" stopOpacity="1" />
                <stop offset="30%" stopColor="#ff4d2d" stopOpacity="0.98" />
                <stop offset="68%" stopColor="#dc2626" stopOpacity="0.72" />
                <stop offset="100%" stopColor="#dc2626" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="bhCool" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ecfdf5" stopOpacity="1" />
                <stop offset="32%" stopColor="#22c55e" stopOpacity="0.95" />
                <stop offset="70%" stopColor="#06b6d4" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#06b6d4" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="bhWarm" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#fef9c3" stopOpacity="1" />
                <stop offset="38%" stopColor="#f59e0b" stopOpacity="0.92" />
                <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
              </radialGradient>

              <filter id="bhBloom" x="-60%" y="-60%" width="220%" height="220%">
                <feGaussianBlur stdDeviation="7" result="b" />
                <feMerge>
                  <feMergeNode in="b" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Holographic Floor Scanner Rings */}
            <ellipse cx="120" cy="389" rx="76" ry="11" fill="rgba(56,189,248,0.12)" stroke="#38bdf8" strokeOpacity="0.45" strokeWidth="1" />
            <ellipse
              cx="120"
              cy="389"
              rx="60"
              ry="7.5"
              fill="none"
              stroke="#7dd3fc"
              strokeOpacity="0.65"
              strokeWidth="1.2"
              strokeDasharray="16 10"
              style={{ animation: "med03Ring 6s linear infinite" }}
            />

            {/* Clipped 3D Thermal Anatomy */}
            <g clipPath="url(#bhClip)">
              <path d={BODY_PATH} fill="url(#bhBase3D)" />
              <ellipse cx="120" cy="146" rx="72" ry="132" fill="url(#bhCore)" />
              <ellipse cx="120" cy="38" rx="22" ry="26" fill="url(#bhWarm)" opacity="0.52" />

              {/* Subtle Anatomical Ribcage / Spine / Pelvis Wireframe */}
              <g fill="none" stroke="rgba(224,242,254,0.22)" strokeWidth="0.95">
                <line x1="120" y1="68" x2="120" y2="234" strokeDasharray="3 3" />
                <path d="M96,95 Q120,104 144,95" />
                <path d="M91,110 Q120,119 149,110" />
                <path d="M90,126 Q120,136 150,126" />
                <path d="M93,142 Q120,151 147,142" />
                <path d="M97,158 Q120,165 143,158" />
                <path d="M90,210 Q120,224 150,210" />
                <path d="M94,228 Q120,238 146,228" />
              </g>

              {/* Diffused Active Organ Heat Plumes */}
              {activeOrganList.map((o) => (
                <ellipse
                  key={`plume_${o.key}`}
                  cx={o.cx}
                  cy={o.cy}
                  rx={(o.rx || o.r) * 2.1}
                  ry={(o.ry || o.r) * 2.1}
                  fill={`url(#${gradId})`}
                  filter="url(#bhBloom)"
                />
              ))}

              {/* Sweeping Hologram Scan Laser */}
              <rect
                x="28"
                y="0"
                width="184"
                height="4"
                fill="url(#bhScanLine)"
                style={{ animation: "med03Scan 4.2s ease-in-out infinite" }}
              />

              {/* 3D Specular Lighting */}
              <path d={BODY_PATH} fill="url(#bhSpec)" />
            </g>

            {/* Outer Rim Light */}
            <path d={BODY_PATH} fill="none" stroke="#38bdf8" strokeOpacity="0.72" strokeWidth="1.4" filter="url(#bhBloom)" />

            {/* Interactive Organ Targets + Pulsing Active Ring */}
            {ORGAN_REGIONS.map((organ) => {
              const active = isOrganActive(organ);
              const isHov = hovered?.key === organ.key;
              const props = {
                fill: active ? `url(#${gradId})` : isHov ? "rgba(255,255,255,0.28)" : "rgba(15,23,42,0.12)",
                stroke: active ? "#ffffff" : isHov ? "#e0f2fe" : "rgba(255,255,255,0.18)",
                strokeWidth: active ? 1.5 : isHov ? 1.2 : 0.65,
                filter: active ? "url(#bhBloom)" : undefined,
                style: { cursor: "pointer", transition: "all 0.22s ease" },
                onMouseEnter: () => setHovered(organ),
                onMouseLeave: () => setHovered(null),
                onClick: () => setSelectedKey((p) => (p === organ.key ? "" : organ.key)),
              };
              return (
                <g key={organ.key}>
                  {active && (
                    <circle
                      cx={organ.cx}
                      cy={organ.cy}
                      r={(organ.rx || organ.r) + 6}
                      fill="none"
                      stroke={heatColor}
                      strokeWidth="1.6"
                      style={{
                        transformOrigin: `${organ.cx}px ${organ.cy}px`,
                        animation: "med03Pulse 1.8s ease-in-out infinite",
                      }}
                    />
                  )}
                  {organ.r ? (
                    <circle cx={organ.cx} cy={organ.cy} r={organ.r} {...props} />
                  ) : (
                    <ellipse cx={organ.cx} cy={organ.cy} rx={organ.rx} ry={organ.ry} {...props} />
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Right Glassmorphic Telemetry Panel */}
      <div style={{ position: "relative", flex: "1 1 280px", minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
          <h3 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 800, letterSpacing: "-0.01em", color: "#f8fafc" }}>
            3D Thermal Oncology Scanner
          </h3>
          <span
            style={{
              fontSize: "0.7rem",
              fontWeight: 700,
              padding: "3px 10px",
              borderRadius: "999px",
              background: "rgba(56,189,248,0.16)",
              color: "#7dd3fc",
              border: "1px solid rgba(56,189,248,0.4)",
            }}
          >
            LIVE 3D HEATMAP
          </span>
        </div>

        <p style={{ margin: "6px 0 0", fontSize: "0.84rem", color: "#94a3b8" }}>
          Move cursor across the figure for 3D tilt. Click any organ or chip below to inspect thermal resistance intensity.
        </p>

        {/* Active / Hovered Telemetry Card */}
        <div
          style={{
            marginTop: "14px",
            padding: "14px 16px",
            background: "rgba(15, 23, 42, 0.72)",
            backdropFilter: "blur(8px)",
            border: `1px solid ${focusOrgan && isOrganActive(focusOrgan) ? heatColor : "rgba(148,163,184,0.22)"}`,
            borderRadius: "10px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
            <strong style={{ fontSize: "0.98rem", color: "#f8fafc" }}>
              {focusOrgan ? focusOrgan.label : "No Active Organ Selected"}
            </strong>
            {focusOrgan && isOrganActive(focusOrgan) && (
              <span
                style={{
                  fontSize: "0.74rem",
                  fontWeight: 800,
                  padding: "2px 9px",
                  borderRadius: "999px",
                  background: isResistant ? "rgba(239,68,68,0.2)" : isSensitive ? "rgba(34,197,94,0.2)" : "rgba(245,158,11,0.2)",
                  color: isResistant ? "#f87171" : isSensitive ? "#4ade80" : "#fbbf24",
                }}
              >
                {resistanceStatus || "Detected"}
              </span>
            )}
          </div>

          <p style={{ margin: "6px 0 0", fontSize: "0.82rem", color: "#cbd5e1" }}>
            {focusOrgan && isOrganActive(focusOrgan) ? (
              <>
                {predictedIc50 !== null && predictedIc50 !== undefined ? (
                  <>Predicted ln(IC50): <strong>{Number(predictedIc50).toFixed(3)}</strong> · </>
                ) : null}
                Source:{" "}
                <strong>{isAutoMatched(focusOrgan) ? "Auto-detected from report" : "Interactive preview"}</strong>
                {activeOrganList.length > 1 && (
                  <>
                    <br />
                    <span style={{ color: "#94a3b8" }}>
                      All active regions ({activeOrganList.length}):{" "}
                      <strong style={{ color: "#e2e8f0" }}>
                        {activeOrganList.map((o) => o.label).join(", ")}
                      </strong>
                    </span>
                  </>
                )}
              </>
            ) : matchedTissues.length > 0 ? (
              `Detected lineage: ${matchedTissues.map((t) => t.replace(/^TISSUE_/i, "")).join(", ")}`
            ) : (
              "Uploaded file has no tissue tag — pick an organ chip below to preview response."
            )}
          </p>

          {/* Thermal Intensity Bar */}
          {focusOrgan && isOrganActive(focusOrgan) && (
            <div style={{ marginTop: "10px" }}>
              <div style={{ height: "7px", borderRadius: "999px", background: "rgba(148,163,184,0.2)", overflow: "hidden" }}>
                <div
                  style={{
                    width: `${ic50Pct}%`,
                    height: "100%",
                    borderRadius: "999px",
                    background: "linear-gradient(90deg, #06b6d4 0%, #22c55e 40%, #f59e0b 70%, #ef4444 100%)",
                    transition: "width 300ms ease",
                  }}
                />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.7rem", color: "#94a3b8", marginTop: "3px" }}>
                <span>Cool / Sensitive</span>
                <span>Heat Index: {ic50Pct}%</span>
                <span>Hot / Resistant</span>
              </div>
            </div>
          )}
        </div>

        {/* One-Tap Organ Selector Chips */}
        <div style={{ marginTop: "14px" }}>
          <div style={{ fontSize: "0.74rem", color: "#94a3b8", marginBottom: "6px", fontWeight: 600 }}>
            ORGAN REGIONS
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
            {ORGAN_REGIONS.map((o) => {
              const active = isOrganActive(o);
              return (
                <button
                  key={o.key}
                  type="button"
                  onClick={() => setSelectedKey((p) => (p === o.key ? "" : o.key))}
                  style={{
                    padding: "4px 9px",
                    fontSize: "0.74rem",
                    fontWeight: active ? 700 : 500,
                    borderRadius: "999px",
                    cursor: "pointer",
                    border: `1px solid ${active ? heatColor : "rgba(148,163,184,0.25)"}`,
                    background: active ? `${heatColor}2b` : "rgba(30,41,59,0.55)",
                    color: active ? "#f8fafc" : "#cbd5e1",
                    transition: "all 150ms ease",
                  }}
                >
                  {o.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Thermal Scale Legend */}
        <div style={{ marginTop: "16px" }}>
          <div style={{ height: "7px", borderRadius: "999px", background: "linear-gradient(90deg, #1d4ed8 0%, #06b6d4 26%, #22c55e 50%, #f59e0b 75%, #ef4444 100%)" }} />
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.72rem", color: "#94a3b8", marginTop: "4px" }}>
            <span>Baseline</span>
            <span>Sensitive</span>
            <span>Moderate</span>
            <span>Resistant</span>
          </div>
        </div>
      </div>
    </div>
  );
}
