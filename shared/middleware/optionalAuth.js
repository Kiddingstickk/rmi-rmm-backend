
import jwt from 'jsonwebtoken';

const optionalAuth = (req, res, next) => {
  const authHeader = req.header('Authorization');
  const token = authHeader?.replace(/^Bearer\s+/i, '').trim();

  // Public visitors are allowed to continue without a token.
  if (!token) {
    req.user = null;
    return next();
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const userId = decoded.userId || decoded.id || null;

    // A valid token with an unexpected structure is treated
    // as an anonymous visitor for public read requests.
    req.user = userId
      ? { ...decoded, id: userId }
      : null;
  } catch {
    // An invalid/expired token must not block public reading.
    req.user = null;
  }

  return next();
};

export default optionalAuth;
