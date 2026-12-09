import express from 'express';
import auth from '../../shared/middleware/auth.js';
import optionalAuth from '../../shared/middleware/optionalAuth.js';

import {
  getMyCommunityProfile
} from '../controllers/community/communityProfileController.js';

import {
  searchMentionManagers,
  searchMentionCompanies
} from '../controllers/community/communityMentionController.js';

import {
  createCommunityPost,
  getCommunityFeed,
  getCommunityPostById,
  editCommunityPost,
  deleteCommunityPost
} from '../controllers/community/communityPostController.js';

import {
  createCommunityComment,
  getCommunityComments,
  editCommunityComment,
  deleteCommunityComment
} from '../controllers/community/communityCommentController.js';

import {
  voteOnCommunityContent
} from '../controllers/community/communityVoteController.js';

import { createCommunityReport } from '../controllers/community/communityReportController.js';

const router = express.Router();

// Community profile
router.get('/me', auth, getMyCommunityProfile);

// Mention autocomplete
router.get('/mentions/managers', auth, searchMentionManagers);
router.get('/mentions/companies', auth, searchMentionCompanies);
router.get('/posts', optionalAuth, getCommunityFeed);
router.post('/posts', auth, createCommunityPost);
router.get(
  '/posts/:postId/comments',
  optionalAuth,
  getCommunityComments
);
router.get('/posts/:postId', optionalAuth, getCommunityPostById);
router.post('/posts/:postId/comments', auth, createCommunityComment);
router.patch('/comments/:commentId', auth, editCommunityComment);
router.delete('/comments/:commentId', auth, deleteCommunityComment);
router.post('/vote', auth, voteOnCommunityContent);
router.patch('/posts/:postId', auth, editCommunityPost);
router.delete('/posts/:postId', auth, deleteCommunityPost);
router.post('/reports', auth, createCommunityReport);


export default router;