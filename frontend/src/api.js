import axios from "axios";

const API_BASE = process.env.REACT_APP_API_BASE || "http://localhost:5001/api";

// Unified upload: .pdf, .maf, or .vcf -> triggers trained ML models + saves to MongoDB
export const analyzeUploadedFile = async (file) => {
  const formData = new FormData();
  formData.append("file", file);
  const { data } = await axios.post(`${API_BASE}/analyze-file`, formData);
  return data;
};

// 1. PDF report upload -> Cisplatin + Multi-drug summary
export const analyzePdfReport = async (file) => {
  const formData = new FormData();
  formData.append("file", file);
  const { data } = await axios.post(`${API_BASE}/analyze-pdf`, formData);
  return data;
};

// 2. MAF / VCF genomic upload -> Cisplatin + Multi-drug + COSMIC signatures
export const analyzeGenomicFile = async (file) => {
  const formData = new FormData();
  formData.append("file", file);
  const { data } = await axios.post(`${API_BASE}/analyze-genomic`, formData);
  return data;
};

// 3. Manual genes + tissue -> All drugs ranking
export const predictAllDrugs = async (genes, tissues) => {
  const { data } = await axios.post(`${API_BASE}/predict-all-drugs`, { genes, tissues });
  return data;
};

// 3b. Real multi-organ body heatmap predictions + leave-one-gene-out attribution
export const predictBodyMap = async (genes = [], drug = "Cisplatin") => {
  const { data } = await axios.post(`${API_BASE}/predict-body-map`, { genes, drug });
  return data;
};

// 4. COSMIC v3.4 signatures by sample ID
export const getSignatures = async (sampleId) => {
  const { data } = await axios.get(`${API_BASE}/signatures/${encodeURIComponent(sampleId)}`);
  return data;
};

// 5. Past analyses from MongoDB
export const getHistory = async () => {
  const { data } = await axios.get(`${API_BASE}/history`);
  return data;
};

// 6. Live model benchmark & baseline lift metrics
export const getBaselineMetrics = async () => {
  const { data } = await axios.get(`${API_BASE}/metrics/baseline`);
  return data;
};

// 7. Live 2-clone Lotka-Volterra / ODE therapy-rotation simulator
export const simulateTherapy = async (params) => {
  const { data } = await axios.post(`${API_BASE}/simulate-therapy`, params);
  return data;
};

// 8. Grounded CIVIC / COSMIC / Reactome evidence + top model features
export const getGroundedEvidence = async (genes = []) => {
  const qs = genes.length ? `?genes=${encodeURIComponent(genes.join(","))}` : "";
  const { data } = await axios.get(`${API_BASE}/evidence${qs}`);
  return data;
};
