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

mongoose
  .connect(MONGO_URI)
  .then(() => console.log("MongoDB connected"))
  .catch((err) => console.error("MongoDB error:", err));

const AnalysisSchema = new mongoose.Schema({
  inputType: String,
  filename: String,
  matchedGenes: [String],
  matchedTissues: [String],
  cisplatinResult: Object,
  multiDrugSummary: Object,
  createdAt: { type: Date, default: Date.now },
});
const Analysis = mongoose.model("Analysis", AnalysisSchema);

const upload = multer({ storage: multer.memoryStorage() });

// Upload PDF -> Forward to FastAPI /analyze-pdf -> Save to MongoDB
app.post("/api/analyze-pdf", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No PDF uploaded" });

    const form = new FormData();
    form.append("file", req.file.buffer, {
      filename: req.file.originalname,
      contentType: req.file.mimetype,
    });

    const { data } = await axios.post(`${PYTHON_API}/analyze-pdf`, form, {
      headers: form.getHeaders(),
    });

    const saved = await Analysis.create({
      inputType: data.input_type,
      filename: data.filename,
      matchedGenes: data.matched_genes,
      matchedTissues: data.matched_tissues,
      cisplatinResult: data.cisplatin_prediction,
      multiDrugSummary: data.multi_drug_summary,
    });

    res.json({ id: saved._id, ...data });
  } catch (err) {
    res.status(500).json({
      error: "Analysis failed",
      details: err.response?.data || err.message,
    });
  }
});

// Manual Genes + Tissue -> All 286 Drugs Ranking
app.post("/api/predict-all-drugs", async (req, res) => {
  try {
    const { genes = [], tissues = [] } = req.body;
    const { data } = await axios.post(`${PYTHON_API}/predict-all-drugs`, {
      genes,
      tissues,
    });
    res.json(data);
  } catch (err) {
    res.status(500).json({
      error: "Prediction failed",
      details: err.response?.data || err.message,
    });
  }
});

// Get COSMIC v3.4 Signatures for a Sample
app.get("/api/signatures/:sampleId", async (req, res) => {
  try {
    const { data } = await axios.get(
      `${PYTHON_API}/signatures/${req.params.sampleId}`
    );
    res.json(data);
  } catch (err) {
    res.status(404).json({
      error: "Sample not found",
      details: err.response?.data || err.message,
    });
  }
});

// Fetch Analysis History from MongoDB
app.get("/api/history", async (req, res) => {
  const list = await Analysis.find().sort({ createdAt: -1 }).limit(20);
  res.json(list);
});

app.listen(PORT, () =>
  console.log(`Backend running on http://localhost:${PORT}`)
);
