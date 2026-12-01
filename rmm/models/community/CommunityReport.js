import mongoose from 'mongoose';

const communityReportSchema = new mongoose.Schema({
  reporterId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CommunityProfile',
    required: true,
    immutable: true
  },
  targetType: {
    type: String,
    enum: ['post', 'comment'],
    required: true
  },
  targetId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    immutable: true
  },
  reason: {
    type: String,
    enum: [
      'spam',
      'harassment',
      'hate',
      'inappropriate',
      'misinformation',
      'other'
    ],
    required: true
  },
  details: {
    type: String,
    trim: true,
    maxlength: 1000,
    default: ''
  },
  status: {
    type: String,
    enum: ['pending', 'reviewed', 'dismissed', 'actioned'],
    default: 'pending'
  }
}, {
  timestamps: true,
  versionKey: false
});

// Prevent repeated reports from the same profile for the same target.
communityReportSchema.index(
  { reporterId: 1, targetType: 1, targetId: 1 },
  { unique: true }
);

communityReportSchema.index({ status: 1, createdAt: -1 });

const CommunityReport =
  mongoose.models.CommunityReport ||
  mongoose.model('CommunityReport', communityReportSchema);

export default CommunityReport;