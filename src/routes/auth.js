import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import User from '../models/User.js';
import { authenticate } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { config } from '../config/env.js';
import { asyncHandler, httpError } from '../utils/http.js';
import { writeAudit } from '../utils/audit.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().email().max(254).transform((email) => email.toLowerCase()),
  password: z.string().min(1).max(128)
}).strict();

router.post('/login', validateBody(loginSchema), asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: req.body.email }).select('+passwordHash +tokenVersion');
  if (!user || !user.active || !(await user.verifyPassword(req.body.password))) {
    throw httpError(401, 'Email or password is incorrect.');
  }
  req.user = user;

  const token = jwt.sign(
    { ver: user.tokenVersion },
    config.JWT_SECRET,
    {
      subject: user.id,
      issuer: 'hospital-management-api',
      audience: 'hospital-management-client',
      expiresIn: config.JWT_EXPIRES_IN
    }
  );
  await writeAudit(req, {
    action: 'auth.login',
    resourceType: 'user',
    resourceId: user.id,
    changes: { role: user.role }
  });

  res.json({ data: { accessToken: token, tokenType: 'Bearer', user } });
}));

router.post('/logout', authenticate, asyncHandler(async (req, res) => {
  req.user.tokenVersion += 1;
  await req.user.save();
  await writeAudit(req, {
    action: 'auth.logout',
    resourceType: 'user',
    resourceId: req.user.id
  });
  res.status(204).end();
}));

export default router;
