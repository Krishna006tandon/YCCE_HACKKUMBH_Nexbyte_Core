const API_BASE = process.env.REACT_APP_API_BASE || "";

export async function analyzeUploadedFile(file, options) {
  const form = new FormData();
  form.append("file", file);
  form.append("runId", options.runId);
  form.append("sampleId", options.sampleId);
  if (options.genomeBuild) form.append("genomeBuild", options.genomeBuild);
  if (options.territory) form.append("territory", options.territory);
  if (options.purity !== "" && options.purity != null) form.append("purity", options.purity);
  if (options.diseaseContext) form.append("diseaseContext", options.diseaseContext);
  form.append("selectionFactors", JSON.stringify(options.selectionFactors || {}));
  if (options.copyNumberFile) form.append("copyNumberFile", options.copyNumberFile);

  const response = await fetch(`${API_BASE}/api/analyze`, {
    method: "POST",
    body: form,
    cache: "no-store",
    signal: options.signal,
  });
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error(`Local analysis engine returned an invalid response (HTTP ${response.status}).`);
  }
  if (!response.ok) {
    const error = new Error(payload.error || `Local analysis engine returned HTTP ${response.status}.`);
    error.response = { status: response.status, data: payload };
    throw error;
  }
  return payload;
}

export async function getEngineHealth(signal) {
  const response = await fetch(`${API_BASE}/health`, {
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error(`Local analysis engine returned HTTP ${response.status}.`);
  return response.json();
}

export async function getEvaluation(signal) {
  const response = await fetch(`${API_BASE}/api/evaluation`, { cache: "no-store", signal });
  if (!response.ok) throw new Error("Evaluation unavailable");
  const payload = await response.json();
  if (payload.status !== "computed" || !payload.lift?.additional?.models?.combined ||
      !payload.lift?.exploratory?.models || !payload.stress?.byBurden?.["50"] ||
      !payload.unseen?.overall?.weight || !payload.stress?.overall?.weight ||
      !payload.sourceCommit || !Array.isArray(payload.limitations)) throw new Error("Incomplete evaluation");
  return payload;
}
