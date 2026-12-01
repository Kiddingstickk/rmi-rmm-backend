
import mongoose from 'mongoose';

const mentionSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['manager', 'company'],
    required: true
  },
  targetId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true
  }
}, { _id: false });

const communityPostSchema = new mongoose.Schema({

  // Pseudonymous Community author
  authorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CommunityProfile',
    required: true,
    immutable: true
  },

  // Post text, including manager/company mention tokens
  content: {
    type: String,
    required: true,
    trim: true,
    maxlength: 5000
  },

  // Resolved manager and company references
  mentions: {
    type: [mentionSchema],
    default: []
  },

  // Optional discussion topics
  tags: {
    type: [{
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 30
    }],
    default: []
  },

  // Cached voting totals
  upvotesCount: {
    type: Number,
    default: 0,
    min: 0
  },

  downvotesCount: {
    type: Number,
    default: 0,
    min: 0
  },

  // Cached comment and reply total
  commentsCount: {
    type: Number,
    default: 0,
    min: 0
  },

  // Soft deletion
  isDeleted: {
    type: Boolean,
    default: false
  },

  // Moderation
  moderationStatus: {
    type: String,
    enum: ['visible', 'hidden'],
    default: 'visible'
  }

}, {
  timestamps: true,
  versionKey: false
});

// Feed retrieval
communityPostSchema.index({ createdAt: -1 });

// Find discussions mentioning a manager or company
communityPostSchema.index({
  'mentions.type': 1,
  'mentions.targetId': 1
});

// Topic filtering
communityPostSchema.index({ tags: 1 });

const CommunityPost =
  mongoose.models.CommunityPost ||
  mongoose.model('CommunityPost', communityPostSchema);

export default CommunityPost;
