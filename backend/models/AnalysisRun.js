const mongoose = require('mongoose');

const AnalysisRunSchema = new mongoose.Schema(
  {
    sampleId: { type: String, required: true },
    filename: { type: String, required: true },
    fileType: { type: String, enum: ['vcf', 'maf'], required: true },
    totalMutations: { type: Number, default: 0 },
    signatures: { type: Array, default: [] },
    disruptedPathways: { type: Array, default: [] },
    clonalTree: { type: Object, default: {} },
    fishplotData: { type: Array, default: [] },
  },
  { timestamps: true }
);

module.exports = mongoose.model('AnalysisRun', AnalysisRunSchema);
