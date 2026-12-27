const mongoose = require('mongoose');

const EvidenceCacheSchema = new mongoose.Schema(
  {
    source: { type: String, enum: ['CIVIC', 'COSMIC', 'Reactome'], required: true },
    geneOrPathway: { type: String, required: true },
    drug: { type: String, default: '' },
    evidenceLevel: { type: String, default: '' },
    citationId: { type: String, required: true },
    summary: { type: String, required: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('EvidenceCache', EvidenceCacheSchema);
