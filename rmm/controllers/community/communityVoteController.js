
import mongoose from 'mongoose';

import CommunityProfile from '../../models/community/CommunityProfile.js';
import CommunityPost from '../../models/community/CommunityPost.js';
import CommunityComment from '../../models/community/CommunityComment.js';
import CommunityVote from '../../models/community/CommunityVote.js';



export const voteOnCommunityContent = async (req, res) => {
  const session = await mongoose.startSession();

  try {
    const userId = req.user.id;
    const { targetType, targetId, value } = req.body;

    if (!['post', 'comment'].includes(targetType)) {
      return res.status(400).json({
        message: 'Target type must be post or comment'
      });
    }

    if (!mongoose.Types.ObjectId.isValid(targetId)) {
      return res.status(400).json({
        message: 'Invalid target ID'
      });
    }

    if (![1, -1].includes(value)) {
      return res.status(400).json({
        message: 'Vote value must be 1 or -1'
      });
    }

    const profile = await CommunityProfile.findOne({
      userId,
      isActive: true
    }).select('_id');

    if (!profile) {
      return res.status(403).json({
        message: 'Community profile is unavailable'
      });
    }

    const TargetModel = targetType === 'post'
      ? CommunityPost
      : CommunityComment;

    let action;
    let upvoteChange = 0;
    let downvoteChange = 0;
    let updatedTarget;

    await session.withTransaction(async () => {
      const target = await TargetModel.findOne({
        _id: targetId,
        isDeleted: false,
        moderationStatus: 'visible'
      })
        .select('_id postId upvotesCount downvotesCount')
        .session(session);

      if (!target) {
        throw new Error('TARGET_UNAVAILABLE');
      }

      // Verify parent post when voting on a comment.
      if (targetType === 'comment') {
        const post = await CommunityPost.findOne({
          _id: target.postId,
          isDeleted: false,
          moderationStatus: 'visible'
        })
          .select('_id')
          .session(session)
          .lean();

        if (!post) {
          throw new Error('PARENT_POST_UNAVAILABLE');
        }
      }

      const existingVote = await CommunityVote.findOne({
        voterId: profile._id,
        targetType,
        targetId
      }).session(session);

      upvoteChange = 0;
      downvoteChange = 0;

      if (existingVote) {
        if (existingVote.value === value) {
          await CommunityVote.deleteOne({
            _id: existingVote._id
          }).session(session);

          if (value === 1) {
            upvoteChange = -1;
          } else {
            downvoteChange = -1;
          }

          action = 'removed';
        } else {
          const previousValue = existingVote.value;

          existingVote.value = value;
          await existingVote.save({ session });

          if (previousValue === 1) {
            upvoteChange = -1;
          } else {
            downvoteChange = -1;
          }

          if (value === 1) {
            upvoteChange += 1;
          } else {
            downvoteChange += 1;
          }

          action = 'changed';
        }
      } else {
        await CommunityVote.create([{
          voterId: profile._id,
          targetType,
          targetId,
          value
        }], { session });

        if (value === 1) {
          upvoteChange = 1;
        } else {
          downvoteChange = 1;
        }

        action = 'added';
      }

      updatedTarget = await TargetModel.findOneAndUpdate(
        {
          _id: targetId,
          isDeleted: false,
          moderationStatus: 'visible'
        },
        {
          $inc: {
            upvotesCount: upvoteChange,
            downvotesCount: downvoteChange
          }
        },
        {
          new: true,
          session
        }
      ).select('upvotesCount downvotesCount');

      if (!updatedTarget) {
        throw new Error('TARGET_UNAVAILABLE');
      }
    });

    return res.status(200).json({
      message: 'Vote processed successfully',
      action,
      targetType,
      targetId,
      userVote: action === 'removed' ? null : value,
      upvotesCount: updatedTarget.upvotesCount,
      downvotesCount: updatedTarget.downvotesCount,
      score: updatedTarget.upvotesCount - updatedTarget.downvotesCount
    });

  } catch (error) {
    if (error.message === 'TARGET_UNAVAILABLE') {
      return res.status(404).json({
        message: 'Content not found or unavailable'
      });
    }

    if (error.message === 'PARENT_POST_UNAVAILABLE') {
      return res.status(404).json({
        message: 'Parent post not found or unavailable'
      });
    }

    if (error.code === 11000) {
      return res.status(409).json({
        message: 'Vote conflict. Please try again.'
      });
    }

    console.error('Community voting failed', error);

    return res.status(500).json({
      message: 'Unable to process vote'
    });
  } finally {
    await session.endSession();
  }
};
