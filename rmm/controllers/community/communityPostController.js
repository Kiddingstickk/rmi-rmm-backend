import mongoose from 'mongoose';

import CommunityProfile from '../../models/community/CommunityProfile.js';
import CommunityPost from '../../models/community/CommunityPost.js';
import Manager from '../../models/Manager.js';
import Company from '../../models/Company.js';
import CommunityVote from '../../models/community/CommunityVote.js';

const MAX_MENTIONS = 10;
const MAX_TAGS = 5;

const getValidatedMentions = async (mentions) => {
  if (!Array.isArray(mentions)) {
    return { error: 'Mentions must be an array' };
  }

  if (mentions.length > MAX_MENTIONS) {
    return { error: 'Too many mentions' };
  }

  const uniqueMentions = [];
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
      uniqueMentions.push({
        type: mention.type,
        targetId: mention.targetId
      });
    }
  }

  const managerIds = uniqueMentions
    .filter((mention) => mention.type === 'manager')
    .map((mention) => mention.targetId);

  const companyIds = uniqueMentions
    .filter((mention) => mention.type === 'company')
    .map((mention) => mention.targetId);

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

  return { mentions: uniqueMentions };
};

export const createCommunityPost = async (req, res) => {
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

    const { content, mentions = [], tags = [] } = req.body;

    if (typeof content !== 'string' || !content.trim()) {
      return res.status(400).json({
        message: 'Post content is required'
      });
    }

    if (content.length > 5000) {
      return res.status(400).json({
        message: 'Post content is too long'
      });
    }

    if (!Array.isArray(tags)) {
      return res.status(400).json({
        message: 'Tags must be an array'
      });
    }

    if (tags.length > MAX_TAGS) {
      return res.status(400).json({
        message: 'A maximum of 5 tags is allowed'
      });
    }

    const mentionValidation = await getValidatedMentions(mentions);

    if (mentionValidation.error) {
      return res.status(400).json({
        message: mentionValidation.error
      });
    }

    const cleanTags = tags.map((tag) => {
      if (typeof tag !== 'string') {
        return null;
      }

      const cleanTag = tag.trim().toLowerCase();

      if (!cleanTag || cleanTag.length > 30) {
        return null;
      }

      return cleanTag;
    });

    if (cleanTags.includes(null)) {
      return res.status(400).json({
        message: 'Each tag must be a non-empty string with a maximum of 30 characters'
      });
    }

    const uniqueTags = [...new Set(cleanTags)];

    const post = await CommunityPost.create({
      authorId: profile._id,
      content: content.trim(),
      mentions: mentionValidation.mentions,
      tags: uniqueTags
    });

    return res.status(201).json({
      message: 'Post created successfully',
      post: {
        id: post._id,
        content: post.content,
        mentions: post.mentions,
        tags: post.tags,
        upvotesCount: post.upvotesCount,
        downvotesCount: post.downvotesCount,
        commentsCount: post.commentsCount,
        createdAt: post.createdAt
      }
    });
  } catch (error) {
    console.error('Community post creation failed');

    return res.status(500).json({
      message: 'Unable to create post'
    });
  }
};




export const getCommunityFeed = async (req, res) => {
  try {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);

    if (
      !Number.isSafeInteger(page) ||
      !Number.isSafeInteger(limit) ||
      page < 1 ||
      limit < 1 ||
      limit > 20
    ) {
      return res.status(400).json({
        message: 'Invalid pagination parameters. Page must be a positive integer and limit must be between 1 and 20'
      });
    }

    const skip = (page - 1) * limit;

    if (!Number.isSafeInteger(skip) || skip > 10000) {
      return res.status(400).json({
        message: 'Requested page is too large'
      });
    }

    const sortBy = req.query.sort || 'newest';

    if (!['newest', 'popular'].includes(sortBy)) {
      return res.status(400).json({
        message: 'Invalid sort option. Use newest or popular'
      });
    }

    const filter = {
      isDeleted: false,
      moderationStatus: 'visible'
    };

    let posts;

    if (sortBy === 'newest') {
      posts = await CommunityPost.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .populate({
          path: 'authorId',
          select: 'username avatarColor avatarInitial bio',
          match: { isActive: true }
        })
        .lean();
    } else {
      posts = await CommunityPost.aggregate([
        { $match: filter },
        {
          $addFields: {
            popularityScore: {
              $divide: [
                {
                  $add: [
                    { $multiply: ['$upvotesCount', 2] },
                    { $multiply: ['$commentsCount', 3] },
                    { $multiply: ['$downvotesCount', -1] }
                  ]
                },
                {
                  $pow: [
                    {
                      $add: [
                        2,
                        {
                          $divide: [
                            {
                              $subtract: [
                                new Date(),
                                '$createdAt'
                              ]
                            },
                            3600000
                          ]
                        }
                      ]
                    },
                    0.8
                  ]
                }
              ]
            }
          }
        },
        {
          $sort: {
            popularityScore: -1,
            createdAt: -1,
            _id: -1
          }
        },
        { $skip: skip },
        { $limit: limit },
        {
          $lookup: {
            from: 'communityprofiles',
            let: { authorId: '$authorId' },
            pipeline: [
              {
                $match: {
                  $expr: { $eq: ['$_id', '$$authorId'] },
                  isActive: true
                }
              }
            ],
            as: 'authorId'
          }
        },
        {
          $unwind: {
            path: '$authorId',
            preserveNullAndEmptyArrays: true
          }
        },
        {
          $project: {
            content: 1,
            mentions: 1,
            tags: 1,
            upvotesCount: 1,
            downvotesCount: 1,
            commentsCount: 1,
            createdAt: 1,
            updatedAt: 1,
            popularityScore: 1,
            'authorId.username': 1,
            'authorId.avatarColor': 1,
            'authorId.avatarInitial': 1,
            'authorId.bio': 1
          }
        }
      ]);
    }

   const userId = req.user?.id;

   const [total, profile] = await Promise.all([
     CommunityPost.countDocuments(filter),

     userId
       ? CommunityProfile.findOne({
           userId,
           isActive: true
         }).select('_id').lean()
       : Promise.resolve(null)
   ]);

    let userVotes = new Map();

    if (profile && posts.length > 0) {
      const votes = await CommunityVote.find({
        voterId: profile._id,
        targetType: 'post',
        targetId: { $in: posts.map((post) => post._id) }
      }).select('targetId value').lean();

      userVotes = new Map(
        votes.map((vote) => [
          vote.targetId.toString(),
          vote.value
        ])
      );
    }

    const results = posts.map((post) => {
      const upvotesCount = post.upvotesCount || 0;
      const downvotesCount = post.downvotesCount || 0;

      return {
        id: post._id,
        content: post.content,
        mentions: post.mentions || [],
        tags: post.tags || [],

        author: post.authorId
          ? {
              username: post.authorId.username,
              avatarColor: post.authorId.avatarColor,
              avatarInitial: post.authorId.avatarInitial,
              bio: post.authorId.bio
            }
          : null,

        upvotesCount,
        downvotesCount,
        score: upvotesCount - downvotesCount,
        commentsCount: post.commentsCount || 0,

        userVote: userVotes.get(post._id.toString()) ?? null,

        createdAt: post.createdAt,
        updatedAt: post.updatedAt
      };
    });

    return res.status(200).json({
      sort: sortBy,
      posts: results,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    });

  } catch (error) {
    console.error('Community feed retrieval failed');

    return res.status(500).json({
      message: 'Unable to load Community feed'
    });
  }
};



export const getCommunityPostById = async (req, res) => {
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
    })
      .populate({
        path: 'authorId',
        select: 'username avatarColor avatarInitial bio',
        match: { isActive: true }
      })
      .lean();

    if (!post) {
      return res.status(404).json({
        message: 'Post not found'
      });
    }

    const userId = req.user?.id;

    const profile = userId
      ? await CommunityProfile.findOne({
          userId,
          isActive: true
        })
          .select('_id')
          .lean()
      : null;

    // Check whether the logged-in user's community profile
    // is the author of this post.
    const isOwner = Boolean(
      profile?._id &&
      post.authorId?._id &&
      String(profile._id) === String(post.authorId._id)
    );

    const vote = profile
      ? await CommunityVote.findOne({
          postId: post._id,
          profileId: profile._id
        }).lean()
      : null;

    const upvotesCount = await CommunityVote.countDocuments({
      postId: post._id,
      value: 1
    });

    const downvotesCount = await CommunityVote.countDocuments({
      postId: post._id,
      value: -1
    });

    const commentsCount = await mongoose.model('CommunityComment').countDocuments({
      postId: post._id,
      isDeleted: false
    });

    const score = upvotesCount - downvotesCount;

    return res.status(200).json({
      post: {
        id: post._id,
        content: post.content,
        mentions: post.mentions || [],
        tags: post.tags || [],

        author: post.authorId
          ? {
              id: post.authorId._id,
              username: post.authorId.username,
              avatarColor: post.authorId.avatarColor,
              avatarInitial: post.authorId.avatarInitial,
              bio: post.authorId.bio
            }
          : null,

        isOwner,

        upvotesCount,
        downvotesCount,
        score,
        commentsCount,
        userVote: vote ? vote.value : null,
        createdAt: post.createdAt,
        updatedAt: post.updatedAt
      }
    });

  } catch (error) {
    console.error('Get community post error:', error);

    return res.status(500).json({
      message: 'Server error while fetching post'
    });
  }
};



export const editCommunityPost = async (req, res) => {
  try {
    const { postId } = req.params;
    const { content, mentions, tags } = req.body;

    if (!mongoose.Types.ObjectId.isValid(postId)) {
      return res.status(400).json({
        message: 'Invalid post ID'
      });
    }

    // At least one editable field must be provided.
    if (
      content === undefined &&
      mentions === undefined &&
      tags === undefined
    ) {
      return res.status(400).json({
        message: 'No changes provided'
      });
    }

    const profile = await CommunityProfile.findOne({
      userId: req.user.id,
      isActive: true
    }).select('_id');

    if (!profile) {
      return res.status(403).json({
        message: 'Community profile is unavailable'
      });
    }

    // Find the post and verify ownership.
    const post = await CommunityPost.findOne({
      _id: postId,
      authorId: profile._id,
      isDeleted: false
    });

    if (!post) {
      return res.status(404).json({
        message: 'Post not found or you are not authorized to edit it'
      });
    }

    // Validate updated content.
    if (content !== undefined) {
      if (typeof content !== 'string' || !content.trim()) {
        return res.status(400).json({
          message: 'Post content cannot be empty'
        });
      }

      if (content.length > 5000) {
        return res.status(400).json({
          message: 'Post content is too long'
        });
      }

      post.content = content.trim();
    }

    // Validate updated mentions.
    if (mentions !== undefined) {
      const mentionValidation = await getValidatedMentions(mentions);

      if (mentionValidation.error) {
        return res.status(400).json({
          message: mentionValidation.error
        });
      }

      post.mentions = mentionValidation.mentions;
    }

    // Validate and clean updated tags.
    if (tags !== undefined) {
      if (!Array.isArray(tags)) {
        return res.status(400).json({
          message: 'Tags must be an array'
        });
      }

      if (tags.length > MAX_TAGS) {
        return res.status(400).json({
          message: 'A maximum of 5 tags is allowed'
        });
      }

      const cleanTags = tags.map((tag) => {
        if (typeof tag !== 'string') {
          return null;
        }

        const cleanTag = tag.trim().toLowerCase();

        if (!cleanTag || cleanTag.length > 30) {
          return null;
        }

        return cleanTag;
      });

      if (cleanTags.includes(null)) {
        return res.status(400).json({
          message: 'Each tag must be a non-empty string with a maximum of 30 characters'
        });
      }

      post.tags = [...new Set(cleanTags)];
    }

    await post.save();

    return res.status(200).json({
      message: 'Post updated successfully',
      post: {
        id: post._id,
        content: post.content,
        mentions: post.mentions,
        tags: post.tags,
        upvotesCount: post.upvotesCount,
        downvotesCount: post.downvotesCount,
        commentsCount: post.commentsCount,
        createdAt: post.createdAt,
        updatedAt: post.updatedAt
      }
    });

  } catch (error) {
    console.error('Community post editing failed');

    return res.status(500).json({
      message: 'Unable to edit post'
    });
  }
};



export const deleteCommunityPost = async (req, res) => {
  try {
    const { postId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(postId)) {
      return res.status(400).json({
        message: 'Invalid post ID'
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

    const post = await CommunityPost.findOne({
      _id: postId,
      authorId: profile._id,
      isDeleted: false
    });

    if (!post) {
      return res.status(404).json({
        message: 'Post not found or you are not authorized to delete it'
      });
    }

    post.isDeleted = true;
    await post.save();

    return res.status(200).json({
      message: 'Post deleted successfully',
      postId: post._id
    });

  } catch (error) {
    console.error('Community post deletion failed');

    return res.status(500).json({
      message: 'Unable to delete post'
    });
  }
};
