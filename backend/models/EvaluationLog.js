const mongoose = require('mongoose');

const EvaluationLogSchema = new mongoose.Schema(
  {
    modelName: { type: String, required: true },
    auroc: { type: Number },
    cIndex: { type: Number },
    signatureCosineSim: { type: Number },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('EvaluationLog', EvaluationLogSchema);
