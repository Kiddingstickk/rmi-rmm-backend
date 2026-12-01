
import mongoose from 'mongoose';

import CommunityProfile from '../../models/community/CommunityProfile.js';
import CommunityPost from '../../models/community/CommunityPost.js';
import CommunityComment from '../../models/community/CommunityComment.js';
import CommunityReport from '../../models/community/CommunityReport.js';

const VALID_REASONS = [
  'spam',
  'harassment',
  'hate',
  'inappropriate',
  'misinformation',
  'other'
];

export const createCommunityReport = async (req, res) => {
  try {
    const { targetType, targetId, reason, details = '' } = req.body;

    if (!['post', 'comment'].includes(targetType)) {
      return res.status(400).json({
        message: 'Invalid report target type'
      });
    }

    if (!mongoose.Types.ObjectId.isValid(targetId)) {
      return res.status(400).json({
        message: 'Invalid target ID'
      });
    }

    if (!VALID_REASONS.includes(reason)) {
      return res.status(400).json({
        message: 'Invalid report reason'
      });
    }

    if (typeof details !== 'string' || details.length > 1000) {
      return res.status(400).json({
        message: 'Report details must be 1000 characters or fewer'
      });
    }

    const profile = await CommunityProfile.findOne({
      userId: req.user.id,
      isActive: true
    }).select('_id');

    if (!profile) {
      return res.status(403).json({
        message: 'Community profile unavailable'
      });
    }

    // Verify that the reported content exists and is not deleted.
    let target;

    if (targetType === 'post') {
      target = await CommunityPost.findOne({
        _id: targetId,
        isDeleted: false,
        moderationStatus: 'visible'
      }).select('_id');
    } else {
      target = await CommunityComment.findOne({
        _id: targetId,
        isDeleted: false,
        moderationStatus: 'visible'
      }).select('_id postId');
    }

    if (!target) {
      return res.status(404).json({
        message: 'Reported content not found'
      });
    }

    if (targetType === 'comment') {
      const parentPost = await CommunityPost.findOne({
        _id: target.postId,
        isDeleted: false,
        moderationStatus: 'visible'
      }).select('_id').lean();

      if (!parentPost) {
        return res.status(404).json({
          message: 'Reported content not found'
        });
      }
    }

    const report = await CommunityReport.create({
      reporterId: profile._id,
      targetType,
      targetId,
      reason,
      details: details.trim()
    });

    return res.status(201).json({
      message: 'Report submitted successfully',
      report: {
        id: report._id,
        targetType: report.targetType,
        targetId: report.targetId,
        reason: report.reason,
        status: report.status,
        createdAt: report.createdAt
      }
    });

  } catch (error) {
    // Unique index prevents duplicate reports.
    if (error.code === 11000) {
      return res.status(409).json({
        message: 'You have already reported this content'
      });
    }

    console.error('Community report creation failed');

    return res.status(500).json({
      message: 'Unable to submit report'
    });
  }
};
