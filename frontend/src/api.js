import axios from "axios";

const API_BASE = "http://localhost:5000/api";

// 1. PDF report upload -> Cisplatin + Multi-drug summary
export const analyzePdfReport = async (file) => {
  const formData = new FormData();
  formData.append("file", file);
  const { data } = await axios.post(`${API_BASE}/analyze-pdf`, formData);
  return data;
};

// 2. Manual genes + tissue -> All 286 drugs ranking
export const predictAllDrugs = async (genes, tissues) => {
  const { data } = await axios.post(`${API_BASE}/predict-all-drugs`, { genes, tissues });
  return data;
};

// 3. COSMIC v3.4 signatures by sample ID
export const getSignatures = async (sampleId) => {
  const { data } = await axios.get(`${API_BASE}/signatures/${sampleId}`);
  return data;
};

// 4. Past analyses from MongoDB
export const getHistory = async () => {
  const { data } = await axios.get(`${API_BASE}/history`);
  return data;
};
