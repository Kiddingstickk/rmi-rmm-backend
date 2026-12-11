import mongoose from 'mongoose';

import CommunityProfile from '../../models/community/CommunityProfile.js';
import CommunityPost from '../../models/community/CommunityPost.js';
import CommunityComment from '../../models/community/CommunityComment.js';
import Manager from '../../models/Manager.js';
import Company from '../../models/Company.js';
import CommunityVote from '../../models/community/CommunityVote.js';

const MAX_COMMENT_LENGTH = 3000;
const MAX_MENTIONS = 10;
const MAX_DEPTH = 5;

// Validate selected manager/company mentions against the database.
const validateMentions = async (mentions) => {
  if (!Array.isArray(mentions)) {
    return { error: 'Mentions must be an array' };
  }

  if (mentions.length > MAX_MENTIONS) {
    return { error: 'Too many mentions' };
  }

  const unique = [];
  const seen = new Set();

  for (const mention of mentions) {
    if (
      !mention ||
      !['manager', 'company'].includes(mention.type) ||
      !mongoose.Types.ObjectId.isValid(mention.targetId)
    ) {
      return { error: 'Invalid mention' };
    }

    const key = `${mention.type}:${mention.targetId}`;

    if (!seen.has(key)) {
      seen.add(key);
      unique.push({
        type: mention.type,
        targetId: mention.targetId
      });
    }
  }

  const managerIds = unique
    .filter((m) => m.type === 'manager')
    .map((m) => m.targetId);

  const companyIds = unique
    .filter((m) => m.type === 'company')
    .map((m) => m.targetId);

  const [managers, companies] = await Promise.all([
    managerIds.length
      ? Manager.find({ _id: { $in: managerIds } }).select('_id').lean()
      : [],
    companyIds.length
      ? Company.find({ _id: { $in: companyIds } }).select('_id').lean()
      : []
  ]);

  if (managers.length !== managerIds.length) {
    return { error: 'One or more mentioned managers do not exist' };
  }

  if (companies.length !== companyIds.length) {
    return { error: 'One or more mentioned companies do not exist' };
  }

  return { mentions: unique };
};

// Calculate the thread depth by walking up the parent chain.
const getCommentDepth = async (comment) => {
  let depth = 1;
  let current = comment;
  const visited = new Set();

  while (current.parentCommentId) {
    const parentId = current.parentCommentId.toString();

    if (visited.has(parentId)) {
      return { error: 'Invalid comment thread' };
    }

    visited.add(parentId);

    const parent = await CommunityComment.findById(parentId)
      .select('parentCommentId postId isDeleted moderationStatus')
      .lean();

    if (!parent) {
      return { error: 'Parent comment not found' };
    }

    if (
      parent.isDeleted ||
      parent.moderationStatus !== 'visible'
    ) {
      return { error: 'Parent comment is unavailable' };
    }

    if (parent.postId.toString() !== comment.postId.toString()) {
      return { error: 'Invalid comment thread' };
    }

    depth++;

    if (depth > MAX_DEPTH) {
      return { error: 'Comment thread exceeds maximum depth' };
    }

    current = parent;
  }

  return { depth };
};

export const createCommunityComment = async (req, res) => {
  try {
    const userId = req.user.id;

    const profile = await CommunityProfile.findOne({
      userId,
      isActive: true
    });

    if (!profile) {
      return res.status(403).json({
        message: 'Community profile is unavailable'
      });
    }

    const { postId } = req.params;
    const {
      content,
      parentCommentId = null,
      mentions = []
    } = req.body;

    if (!mongoose.Types.ObjectId.isValid(postId)) {
      return res.status(400).json({
        message: 'Invalid post ID'
      });
    }

    const post = await CommunityPost.findOne({
      _id: postId,
      isDeleted: false,
      moderationStatus: 'visible'
    });

    if (!post) {
      return res.status(404).json({
        message: 'Post not found'
      });
    }

    if (typeof content !== 'string' || !content.trim()) {
      return res.status(400).json({
        message: 'Comment content is required'
      });
    }

    if (content.length > MAX_COMMENT_LENGTH) {
      return res.status(400).json({
        message: 'Comment content is too long'
      });
    }

    // Top-level comment: depth 1.
    // Reply: calculate depth from its parent.
    let depth = 1;

    if (parentCommentId !== null) {
      if (!mongoose.Types.ObjectId.isValid(parentCommentId)) {
        return res.status(400).json({
          message: 'Invalid parent comment ID'
        });
      }

      const parent = await CommunityComment.findOne({
        _id: parentCommentId,
        postId,
        isDeleted: false,
        moderationStatus: 'visible'
      }).lean();

      if (!parent) {
        return res.status(404).json({
          message: 'Parent comment not found'
        });
      }

      const depthResult = await getCommentDepth(parent);

      if (depthResult.error) {
        return res.status(400).json({
          message: depthResult.error
        });
      }

      depth = depthResult.depth + 1;

      if (depth > MAX_DEPTH) {
        return res.status(400).json({
          message: 'Maximum reply depth of 5 reached'
        });
      }
    }

    const mentionValidation = await validateMentions(mentions);

    if (mentionValidation.error) {
      return res.status(400).json({
        message: mentionValidation.error
      });
    }

    const comment = await CommunityComment.create({
      postId: post._id,
      parentCommentId,
      authorId: profile._id,
      content: content.trim(),
      mentions: mentionValidation.mentions
    });

    // Count every comment and reply.
    await CommunityPost.updateOne(
      { _id: post._id },
      { $inc: { commentsCount: 1 } }
    );

    return res.status(201).json({
      message: 'Comment created successfully',
      comment: {
        id: comment._id,
        postId: comment.postId,
        parentCommentId: comment.parentCommentId,
        content: comment.content,
        mentions: comment.mentions,
        upvotesCount: comment.upvotesCount,
        downvotesCount: comment.downvotesCount,
        createdAt: comment.createdAt,
        depth
      }
    });
  } catch (error) {
    console.error('Community comment creation failed');

    return res.status(500).json({
      message: 'Unable to create comment'
    });
  }
};



export const getCommunityComments = async (req, res) => {
  try {
    const { postId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(postId)) {
      return res.status(400).json({
        message: 'Invalid post ID'
      });
    }

    const post = await CommunityPost.findOne({
      _id: postId,
      isDeleted: false,
      moderationStatus: 'visible'
    }).select('_id');

    if (!post) {
      return res.status(404).json({
        message: 'Post not found'
      });
    }

    // Fetch comments and the current user's Community profile.
    
    const userId = req.user?.id;

    const [comments, profile] = await Promise.all([
      CommunityComment.find({
        postId,
        moderationStatus: 'visible'
      })
        .sort({ createdAt: 1 })
        .limit(200)
        .populate('authorId', 'username avatarColor avatarInitial bio')
        .lean(),

      userId
        ? CommunityProfile.findOne({
            userId,
            isActive: true
          }).select('_id').lean()
        : Promise.resolve(null)
    ]);

    // Fetch all votes by this user in one database query.
    let userVotes = new Map();

    if (profile && comments.length > 0) {
      const votes = await CommunityVote.find({
        voterId: profile._id,
        targetType: 'comment',
        targetId: {
          $in: comments.map((comment) => comment._id)
        }
      })
        .select('targetId value')
        .lean();

      userVotes = new Map(
        votes.map((vote) => [
          vote.targetId.toString(),
          vote.value
        ])
      );
    }

    const commentMap = new Map();

    // Build comment nodes.
    for (const comment of comments) {
      const upvotesCount = comment.upvotesCount || 0;
      const downvotesCount = comment.downvotesCount || 0;

      commentMap.set(comment._id.toString(), {
        id: comment._id,
        postId: comment.postId,
        parentCommentId: comment.parentCommentId,

        content: comment.isDeleted
          ? '[This comment has been deleted]'
          : comment.content,

        mentions: comment.isDeleted ? [] : comment.mentions,

        author: comment.isDeleted || !comment.authorId
          ? null
          : {
              username: comment.authorId.username,
              avatarColor: comment.authorId.avatarColor,
              avatarInitial: comment.authorId.avatarInitial,
              bio: comment.authorId.bio
            },

        isOwner: Boolean(
          profile &&
          comment.authorId &&
          comment.authorId._id.toString() === profile._id.toString()
        ),

        upvotesCount,
        downvotesCount,
        score: upvotesCount - downvotesCount,

        userVote: userVotes.get(comment._id.toString()) ?? null,

        createdAt: comment.createdAt,
        updatedAt: comment.updatedAt,
        children: []
      });
    }

    // Assemble the nested comment tree.
    const rootComments = [];

    for (const comment of comments) {
      const node = commentMap.get(comment._id.toString());

      if (comment.parentCommentId) {
        const parent = commentMap.get(
          comment.parentCommentId.toString()
        );

        if (parent) {
          parent.children.push(node);
        } else {
          // Keep the comment visible if its parent wasn't fetched.
          rootComments.push(node);
        }
      } else {
        rootComments.push(node);
      }
    }

    return res.status(200).json({
      comments: rootComments,
      returned: comments.length,
      limit: 200
    });

  } catch (error) {
    console.error('Community comments retrieval failed', error);

    return res.status(500).json({
      message: 'Unable to retrieve comments'
    });
  }
};




export const editCommunityComment = async (req, res) => {
  try {
    const userId = req.user.id;
    const { commentId } = req.params;
    const { content, mentions = [] } = req.body;

    if (!mongoose.Types.ObjectId.isValid(commentId)) {
      return res.status(400).json({ message: 'Invalid comment ID' });
    }

    if (typeof content !== 'string' || !content.trim()) {
      return res.status(400).json({ message: 'Comment content is required' });
    }

    if (content.length > MAX_COMMENT_LENGTH) {
      return res.status(400).json({ message: 'Comment content is too long' });
    }

    const profile = await CommunityProfile.findOne({
      userId,
      isActive: true
    }).select('_id');

    if (!profile) {
      return res.status(403).json({ message: 'Community profile is unavailable' });
    }

    const comment = await CommunityComment.findOne({
      _id: commentId,
      authorId: profile._id,
      isDeleted: false,
      moderationStatus: 'visible'
    });

    if (!comment) {
      return res.status(404).json({
        message: 'Comment not found or you are not its author'
      });
    }

    const post = await CommunityPost.findOne({
      _id: comment.postId,
      isDeleted: false,
      moderationStatus: 'visible'
    }).select('_id').lean();

    if (!post) {
      return res.status(404).json({
        message: 'Post not found or unavailable'
      });
    }

    const mentionValidation = await validateMentions(mentions);

    if (mentionValidation.error) {
      return res.status(400).json({
        message: mentionValidation.error
      });
    }

    comment.content = content.trim();
    comment.mentions = mentionValidation.mentions;

    await comment.save();

    return res.status(200).json({
      message: 'Comment updated successfully',
      comment: {
        id: comment._id,
        postId: comment.postId,
        parentCommentId: comment.parentCommentId,
        content: comment.content,
        mentions: comment.mentions,
        upvotesCount: comment.upvotesCount,
        downvotesCount: comment.downvotesCount,
        updatedAt: comment.updatedAt
      }
    });
  } catch (error) {
    console.error('Community comment edit failed');

    return res.status(500).json({
      message: 'Unable to edit comment'
    });
  }
};


export const deleteCommunityComment = async (req, res) => {
  try {
    const userId = req.user.id;
    const { commentId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(commentId)) {
      return res.status(400).json({ message: 'Invalid comment ID' });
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

    const comment = await CommunityComment.findOne({
      _id: commentId,
      authorId: profile._id,
      isDeleted: false
    });

    if (!comment) {
      return res.status(404).json({
        message: 'Comment not found or you are not its author'
      });
    }

    comment.isDeleted = true;
    comment.content = '[This comment has been deleted]';
    comment.mentions = [];

    await comment.save();

    return res.status(200).json({
      message: 'Comment deleted successfully',
      commentId: comment._id,
      isDeleted: true
    });
  } catch (error) {
    console.error('Community comment deletion failed');

    return res.status(500).json({
      message: 'Unable to delete comment'
    });
  }
};