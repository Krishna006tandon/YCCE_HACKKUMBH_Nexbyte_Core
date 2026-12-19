import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getEvaluation } from "../api";
import { Results } from "./Evaluation";
import IndelResult from "./IndelResult";
import { reportFilename } from "./ResearchReport";

test("evaluation uses returned data and keeps exploratory results separate", async () => {
  const prior = global.fetch;
  const sample = { weight: { mean: .84321, median: .91, minimum: .5, count: 4, atLeast090: 2 }, meanReconstruction: .99 };
  const models = {}, selected = {};
  for (const key of ["genes","reactome","signatures","burden","combined"]) {
    models[key] = { auroc: .62626, delta: -.011 };
    selected[key] = { C: .1 };
  }
  const payload = { status: "computed", sourceCommit: "fixture", limitations: ["Same study only"],
    lift: { additional: {models, pairedStratifiedBootstrap95: [-.1,.1]}, exploratory: {models},
      selected, split: {additional: {classes: {ductal: 35, lobular: 8}, n: 43}, exploratory: {n: 6},
      train: {n: 30}, development: {n: 7}} },
    stress: {overall: sample, byBurden: {"50": sample}}, unseen: {overall: sample} };
  global.fetch = jest.fn(async () => ({ok: true, json: async () => payload}));
  try {
    const html = renderToStaticMarkup(<Results report={await getEvaluation()}/>);
    expect(global.fetch.mock.calls[0][0]).toMatch(/\/api\/evaluation$/);
    for (const text of ["0.62626", "0.84321", "Exploratory AUROC", "Same study only", "43 patients"]) expect(html).toContain(text);
    global.fetch.mockResolvedValueOnce({ok: false, status: 503});
    await expect(getEvaluation()).rejects.toThrow("unavailable");
  } finally { global.fetch = prior; }
});

test("ID83 renders weights, counts, abstention and limits", () => {
  const result = {status: "partial", counts: [{channel:"2:Del:M:1",count:3}],
    weights: [{signature:"ID6",fraction:.62}], limitations: ["Fixture caution"]};
  const html = renderToStaticMarkup(<IndelResult result={result}/>);
  for (const text of ["ID6","62.00%","partial","2:Del:M:1","Fixture caution"]) expect(html).toContain(text);
  expect(renderToStaticMarkup(<IndelResult/>)).toContain("unavailable");
  expect(reportFilename({runId:"x/y"}, "csv")).toBe("clonalforecaster-x_y.csv");
});
