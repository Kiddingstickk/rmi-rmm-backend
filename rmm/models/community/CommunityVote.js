import mongoose from 'mongoose';

const communityVoteSchema = new mongoose.Schema({
  voterId: {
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
  value: {
    type: Number,
    enum: [1, -1],
    required: true
  }
}, {
  timestamps: true,
  versionKey: false
});

// One vote per community profile per post/comment.
communityVoteSchema.index(
  { voterId: 1, targetType: 1, targetId: 1 },
  { unique: true }
);

communityVoteSchema.index({ targetType: 1, targetId: 1 });

const CommunityVote =
  mongoose.models.CommunityVote ||
  mongoose.model('CommunityVote', communityVoteSchema);

export default CommunityVote;