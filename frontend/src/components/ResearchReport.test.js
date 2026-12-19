import { buildEngineReport, engineReportCsv } from "./ResearchReport";

const engineResponse = {
  schemaVersion: "1.0",
  runId: "run-123",
  sampleId: "SYNTH_SAMPLE",
  inputSha256: "a".repeat(64),
  status: "partial",
  elapsedMs: 42,
  limitations: ["Sequencing territory was not provided."],
  result: {
    signatures: { status: "unavailable", sourceVersion: null, weights: [], limitations: ["Territory unknown."] },
    pathways: { status: "computed", sourceVersion: "Reactome test", items: [], edges: [], limitations: [] },
    clones: { status: "unavailable", nodes: [], limitations: [] },
    forecast: { status: "unavailable", scenarios: [], limitations: [] },
    evidence: {
      status: "partial",
      sourceVersion: "CIViC test",
      items: [{ id: "1", url: "https://civicdb.org/evidence/1", description: '=HYPERLINK("https://example.test","open")' }],
      limitations: ["Exact disease context was not matched."],
    },
  },
};

test("report retains API provenance, module results, and limitations", () => {
  const report = buildEngineReport(engineResponse);

  expect(report).toMatchObject({
    runId: "run-123",
    sampleId: "SYNTH_SAMPLE",
    inputSha256: "a".repeat(64),
    status: "partial",
    result: {
      pathways: { sourceVersion: "Reactome test" },
      evidence: { items: [{ url: "https://civicdb.org/evidence/1" }] },
    },
    limitations: ["Sequencing territory was not provided."],
  });
  expect(buildEngineReport(null)).toBeNull();
});

test("CSV export preserves evidence and neutralizes formula-like engine text", () => {
  const csv = engineReportCsv(buildEngineReport(engineResponse));

  expect(csv).toContain("https://civicdb.org/evidence/1");
  expect(csv).toContain("'=HYPERLINK(");
  expect(csv).toContain("Sequencing territory was not provided.");
  expect(csv).toContain("Reactome test");
});
