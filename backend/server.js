const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const axios = require("axios");
const multer = require("multer");
const FormData = require("form-data");
require("dotenv").config();

const app = express();
app.use(cors());
app.use(express.json());

const PYTHON_API = process.env.PYTHON_API || "http://localhost:8000";
const MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/med03";
const PORT = process.env.PORT || 5000;
const ML_TIMEOUT = 60000;

mongoose
  .connect(MONGO_URI)
  .then(() => console.log("MongoDB connected"))
  .catch((err) => console.error("MongoDB error:", err.message));

const AnalysisSchema = new mongoose.Schema({
  inputType: String,
  filename: String,
  sampleId: String,
  totalMutations: Number,
  matchedGenes: [String],
  matchedTissues: [String],
  vafSummary: Object,
  cisplatinResult: Object,
  multiDrugSummary: Object,
  cosmicSignatures: Object,
  clonalEvolution: Object,
  note: String,
  createdAt: { type: Date, default: Date.now },
});
const Analysis = mongoose.model("Analysis", AnalysisSchema);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

async function forwardFileToPython(file, endpoint) {
  const form = new FormData();
  form.append("file", file.buffer, {
    filename: file.originalname,
    contentType: file.mimetype || "application/octet-stream",
  });

  const { data } = await axios.post(`${PYTHON_API}${endpoint}`, form, {
    headers: form.getHeaders(),
    timeout: ML_TIMEOUT,
    maxContentLength: Infinity,
    maxBodyLength: Infinity,
  });

  let savedId = null;
  if (mongoose.connection.readyState === 1) {
    const saved = await Analysis.create({
      inputType: data.input_type,
      filename: data.filename,
      sampleId: data.sample_id || null,
      totalMutations: data.total_mutations ?? null,
      matchedGenes: data.matched_genes || [],
      matchedTissues: data.matched_tissues || [],
      vafSummary: data.vaf_summary || null,
      cisplatinResult: data.cisplatin_prediction || null,
      multiDrugSummary: data.multi_drug_summary || null,
      cosmicSignatures: data.cosmic_signatures || null,
      clonalEvolution: data.clonal_evolution || null,
      note: data.note || "",
    });
    savedId = saved._id;
  }

  return { id: savedId, dbSaved: Boolean(savedId), ...data };
}

// Health check for Backend + MongoDB + Python ML
app.get("/health", async (req, res) => {
  let pythonHealth = null;
  try {
    const { data } = await axios.get(`${PYTHON_API}/health`, { timeout: 5000 });
    pythonHealth = data;
  } catch (err) {
    pythonHealth = { status: "unreachable", error: err.message };
  }
  const dbStates = ["disconnected", "connected", "connecting", "disconnecting"];
  res.json({
    status: "ok",
    backend: "med03-backend",
    mongo: dbStates[mongoose.connection.readyState] || "unknown",
    python_ml: pythonHealth,
  });
});

// Unified file upload: .pdf -> /analyze-pdf, .maf/.vcf -> /analyze-genomic
app.post("/api/analyze-file", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });
    const name = (req.file.originalname || "").toLowerCase();
    let endpoint = null;
    if (name.endsWith(".pdf")) endpoint = "/analyze-pdf";
    else if (name.endsWith(".maf") || name.endsWith(".vcf")) endpoint = "/analyze-genomic";
    else {
      return res.status(400).json({ error: "Unsupported format. Upload .pdf, .maf, or .vcf." });
    }

    const result = await forwardFileToPython(req.file, endpoint);
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: "Analysis failed",
      details: err.response?.data || err.message,
    });
  }
});

// Upload PDF -> Forward to FastAPI /analyze-pdf -> Save to MongoDB
app.post("/api/analyze-pdf", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No PDF uploaded" });
    const result = await forwardFileToPython(req.file, "/analyze-pdf");
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: "Analysis failed",
      details: err.response?.data || err.message,
    });
  }
});

// Upload MAF/VCF -> Forward to FastAPI /analyze-genomic -> Save to MongoDB
app.post("/api/analyze-genomic", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No MAF/VCF file uploaded" });
    const result = await forwardFileToPython(req.file, "/analyze-genomic");
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: "Genomic analysis failed",
      details: err.response?.data || err.message,
    });
  }
});

// Manual Genes + Tissue -> All Drugs Ranking
app.post("/api/predict-all-drugs", async (req, res) => {
  try {
    const { genes = [], tissues = [] } = req.body;
    const { data } = await axios.post(
      `${PYTHON_API}/predict-all-drugs`,
      { genes, tissues },
      { timeout: ML_TIMEOUT }
    );
    res.json(data);
  } catch (err) {
    res.status(500).json({
      error: "Prediction failed",
      details: err.response?.data || err.message,
    });
  }
});

// Multi-Organ Body Heatmap -> Per-Tissue ln(IC50) + Gene Attribution
app.post("/api/predict-body-map", async (req, res) => {
  try {
    const { genes = [], drug = "Cisplatin" } = req.body || {};
    const { data } = await axios.post(
      `${PYTHON_API}/predict-body-map`,
      { genes, drug },
      { timeout: ML_TIMEOUT }
    );
    res.json(data);
  } catch (err) {
    res.status(500).json({
      error: "Body heatmap prediction failed",
      details: err.response?.data || err.message,
    });
  }
});

// Get COSMIC v3.4 Signatures for a Sample
app.get("/api/signatures/:sampleId", async (req, res) => {
  try {
    const { data } = await axios.get(
      `${PYTHON_API}/signatures/${encodeURIComponent(req.params.sampleId)}`,
      { timeout: 10000 }
    );
    res.json(data);
  } catch (err) {
    res.status(err.response?.status || 500).json({
      error: "Sample lookup failed",
      details: err.response?.data || err.message,
    });
  }
});

// Live model benchmark metrics (COSMIC HQ90, Cisplatin RF vs Ridge, 272 Multi-Drug)
app.get("/api/metrics/baseline", async (req, res) => {
  try {
    const { data } = await axios.get(`${PYTHON_API}/metrics/baseline`, { timeout: 15000 });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch baseline metrics", details: err.response?.data || err.message });
  }
});

// Live 2-clone Lotka-Volterra / ODE therapy-rotation simulation
app.post("/api/simulate-therapy", async (req, res) => {
  try {
    const { data } = await axios.post(`${PYTHON_API}/simulate-therapy`, req.body || {}, { timeout: 15000 });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: "Simulation failed", details: err.response?.data || err.message });
  }
});

// Grounded CIVIC / COSMIC / Reactome evidence + top model features
app.get("/api/evidence", async (req, res) => {
  try {
    const genes = typeof req.query.genes === "string" ? req.query.genes : "";
    const { data } = await axios.get(`${PYTHON_API}/evidence`, {
      params: genes ? { genes } : {},
      timeout: 10000,
    });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch grounded evidence", details: err.response?.data || err.message });
  }
});

// Fetch Analysis History from MongoDB
app.get("/api/history", async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ error: "MongoDB is not connected" });
    }
    const list = await Analysis.find().sort({ createdAt: -1 }).limit(20);
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch history", details: err.message });
  }
});

app.listen(PORT, () =>
  console.log(`Backend running on http://localhost:${PORT}`)
);
