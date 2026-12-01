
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

const communityCommentSchema = new mongoose.Schema({

  // Post this comment belongs to
  postId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CommunityPost',
    required: true,
    immutable: true
  },

  // Null for a top-level comment; otherwise parent comment ID
  parentCommentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CommunityComment',
    default: null,
    immutable: true
  },

  // Pseudonymous author
  authorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CommunityProfile',
    required: true,
    immutable: true
  },

  content: {
    type: String,
    required: true,
    trim: true,
    maxlength: 3000
  },

  mentions: {
    type: [mentionSchema],
    default: []
  },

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

  isDeleted: {
    type: Boolean,
    default: false
  },

  moderationStatus: {
    type: String,
    enum: ['visible', 'hidden'],
    default: 'visible'
  }

}, {
  timestamps: true,
  versionKey: false
});

// Retrieve comments belonging to a post
communityCommentSchema.index({
  postId: 1,
  createdAt: 1
});

// Retrieve replies belonging to a comment
communityCommentSchema.index({
  parentCommentId: 1,
  createdAt: 1
});

// Find comments mentioning a manager or company
communityCommentSchema.index({
  'mentions.type': 1,
  'mentions.targetId': 1
});

const CommunityComment =
  mongoose.models.CommunityComment ||
  mongoose.model('CommunityComment', communityCommentSchema);

export default CommunityComment;
