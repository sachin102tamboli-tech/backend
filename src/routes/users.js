import { Router } from 'express';
import { z } from 'zod';
import User, { USER_ROLES } from '../models/User.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { asyncHandler, httpError, pageOptions } from '../utils/http.js';
import { writeAudit } from '../utils/audit.js';

const router = Router();
const createUserSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().email().max(254).transform((email) => email.toLowerCase()),
  password: z.string().min(12).max(128),
  role: z.enum(USER_ROLES),
  department: z.string().trim().max(120).optional()
}).strict();
const updateUserSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  role: z.enum(USER_ROLES).optional(),
  department: z.string().trim().max(120).optional(),
  active: z.boolean().optional()
}).strict().refine((body) => Object.keys(body).length > 0, 'At least one field is required.');

router.use(authenticate, requireRole('admin'));

router.get('/', asyncHandler(async (req, res) => {
  const { page, limit, skip } = pageOptions(req.query);
  const filter = {};
  if (req.query.role) {
    if (!USER_ROLES.includes(req.query.role)) throw httpError(400, 'Invalid role filter.');
    filter.role = req.query.role;
  }
  if (req.query.active === 'true' || req.query.active === 'false') {
    filter.active = req.query.active === 'true';
  }

  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter)
  ]);
  res.json({ data: users, pagination: { page, limit, total } });
}));

router.post('/', validateBody(createUserSchema), asyncHandler(async (req, res) => {
  const user = await User.create({
    ...req.body,
    passwordHash: req.body.password
  });
  await writeAudit(req, {
    action: 'user.created',
    resourceType: 'user',
    resourceId: user.id,
    changes: { role: user.role, active: user.active }
  });
  res.status(201).json({ data: user });
}));

router.patch('/:id', validateBody(updateUserSchema), asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).select('+tokenVersion');
  if (!user) throw httpError(404, 'User not found.');
  if (user.id === req.user.id && req.body.active === false) {
    throw httpError(400, 'You cannot deactivate your own account.');
  }

  const before = { role: user.role, active: user.active };
  Object.assign(user, req.body);
  if (req.body.active === false || (req.body.role && req.body.role !== before.role)) {
    user.tokenVersion += 1;
  }
  await user.save();
  await writeAudit(req, {
    action: 'user.updated',
    resourceType: 'user',
    resourceId: user.id,
    changes: { before, after: { role: user.role, active: user.active } }
  });
  res.json({ data: user });
}));

export default router;
