const express = require('express');
const multer = require('multer');
const router = express.Router();

const upload = multer({ storage: multer.memoryStorage() });

router.post('/analyze', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No .vcf or .maf file uploaded' });
  }
  res.json({
    message: 'File received. Ready to forward to Python ML service.',
    filename: req.file.originalname,
    size: req.file.size,
  });
});

router.get('/runs', (req, res) => {
  res.json({ runs: [] });
});

router.get('/evidence', (req, res) => {
  res.json({ evidence: [] });
});

router.post('/simulate', (req, res) => {
  res.json({ simulation: null, message: 'Simulation endpoint ready' });
});

router.get('/metrics/baseline', (req, res) => {
  res.json({ baseline: null, model: null });
});

module.exports = router;
