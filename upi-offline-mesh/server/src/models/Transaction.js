const mongoose = require('mongoose');

const timelineEventSchema = new mongoose.Schema(
  {
    step: String,
    label: String,
    status: { type: String, enum: ['done', 'pending', 'failed'], default: 'done' },
    timestamp: { type: Date, default: Date.now },
    detail: String
  },
  { _id: false }
);

const verificationCheckSchema = new mongoose.Schema(
  {
    name: String,
    label: String,
    passed: Boolean,
    timestamp: { type: Date, default: Date.now },
    detail: String
  },
  { _id: false }
);

const transactionSchema = new mongoose.Schema(
  {
    paymentId: {
      type: String,
      unique: true,
      sparse: true,
      index: true
    },
    packetHash: {
      type: String,
      required: true,
      unique: true,
      index: true
    },
    senderVpa: {
      type: String,
      required: true,
      lowercase: true,
      index: true
    },
    receiverVpa: {
      type: String,
      required: true,
      lowercase: true,
      index: true
    },
    amount: {
      type: Number,
      required: true
    },
    signedAt: {
      type: Date,
      required: true
    },
    settledAt: {
      type: Date,
      default: null
    },
    bridgeNodeId: {
      type: String,
      default: 'pending-mesh'
    },
    hopCount: {
      type: Number,
      default: 0
    },
    status: {
      type: String,
      enum: ['PENDING', 'SETTLED', 'REJECTED'],
      required: true
    },
    rejectionReason: {
      type: String,
      default: null
    },
    timeline: {
      type: [timelineEventSchema],
      default: []
    },
    verificationChecks: {
      type: [verificationCheckSchema],
      default: []
    }
  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model('Transaction', transactionSchema);
