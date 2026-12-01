import mongoose from 'mongoose';

const communityProfileSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true,
    immutable: true
  },

  username: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    minlength: 3,
    maxlength: 24
  },

  avatarColor: {
    type: String,
    required: true,
    match: /^#[0-9A-Fa-f]{6}$/
  },

  avatarInitial: {
    type: String,
    required: true,
    maxlength: 1
  },

  bio: {
    type: String,
    trim: true,
    maxlength: 160,
    default: ''
  },

  isActive: {
    type: Boolean,
    default: true
  }

}, {
  timestamps: true,
  versionKey: false
});

communityProfileSchema.set('toJSON', {
  transform: function (doc, ret) {
    delete ret.userId;
    delete ret.__v;
    return ret;
  }
});

const CommunityProfile =
  mongoose.models.CommunityProfile ||
  mongoose.model('CommunityProfile', communityProfileSchema);

export default CommunityProfile;
