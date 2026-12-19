import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { config } from '../config/env.js';
import { asyncHandler, httpError } from '../utils/http.js';

export const authenticate = asyncHandler(async (req, res, next) => {
  const authorization = req.get('authorization');
  if (!authorization?.startsWith('Bearer ')) {
    throw httpError(401, 'Authentication is required.');
  }

  let token;
  try {
    token = jwt.verify(authorization.slice(7), config.JWT_SECRET, {
      issuer: 'hospital-management-api',
      audience: 'hospital-management-client'
    });
  } catch {
    throw httpError(401, 'The access token is invalid or expired.');
  }

  const user = await User.findById(token.sub).select('+tokenVersion');
  if (!user || !user.active || user.tokenVersion !== token.ver) {
    throw httpError(401, 'The account session is no longer valid.');
  }

  req.user = user;
  next();
});

export function requireRole(...roles) {
  return function authorizeRole(req, res, next) {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(httpError(403, 'You are not authorized to perform this action.'));
    }
    next();
  };
}
