import { Router } from 'express';
import { z } from 'zod';
import Doctor from '../models/Doctor.js';
import User from '../models/User.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { asyncHandler, httpError, pageOptions } from '../utils/http.js';
import { writeAudit } from '../utils/audit.js';

const router = Router();
const scheduleSchema = z.array(z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  startMinute: z.number().int().min(0).max(1439),
  endMinute: z.number().int().min(1).max(1440),
  slotMinutes: z.number().int().min(5).max(240)
}).strict().refine((slot) => slot.endMinute > slot.startMinute && (slot.endMinute - slot.startMinute) % slot.slotMinutes === 0, {
  message: 'Schedule duration must be a positive multiple of slotMinutes.'
})).max(21).superRefine((slots, context) => {
  slots.forEach((slot, index) => {
    const overlaps = slots.some((other, otherIndex) => otherIndex !== index
      && other.dayOfWeek === slot.dayOfWeek
      && slot.startMinute < other.endMinute
      && other.startMinute < slot.endMinute);
    if (overlaps) {
      context.addIssue({
        code: 'custom',
        path: [index],
        message: 'Schedule blocks on the same day cannot overlap.'
      });
    }
  });
});
const fields = {
  userId: z.string().regex(/^[a-f\d]{24}$/i),
  department: z.string().trim().min(1).max(120),
  specialization: z.string().trim().min(1).max(120),
  qualifications: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
  consultationFee: z.number().finite().min(0),
  weeklySchedule: scheduleSchema.optional()
};
const createDoctorSchema = z.object(fields).strict();
const updateDoctorSchema = z.object({
  department: fields.department.optional(),
  specialization: fields.specialization.optional(),
  qualifications: fields.qualifications,
  consultationFee: fields.consultationFee.optional(),
  weeklySchedule: fields.weeklySchedule,
  active: z.boolean().optional()
}).strict().refine((body) => Object.keys(body).length > 0, 'At least one field is required.');

router.use(authenticate);

router.get('/', asyncHandler(async (req, res) => {
  const { page, limit, skip } = pageOptions(req.query);
  const filter = { active: true };
  if (typeof req.query.department === 'string' && req.query.department.trim()) {
    filter.department = req.query.department.trim().slice(0, 120);
  }
  const [doctors, total] = await Promise.all([
    Doctor.find(filter).populate('userId', 'name email active').sort({ department: 1, specialization: 1 }).skip(skip).limit(limit),
    Doctor.countDocuments(filter)
  ]);
  res.json({ data: doctors, pagination: { page, limit, total } });
}));

router.get('/:id/slots', asyncHandler(async (req, res) => {
  const doctor = await Doctor.findOne({ _id: req.params.id, active: true });
  if (!doctor) throw httpError(404, 'Doctor not found.');
  res.json({ data: doctor.weeklySchedule });
}));

router.post('/', requireRole('admin'), validateBody(createDoctorSchema), asyncHandler(async (req, res) => {
  const user = await User.findOne({ _id: req.body.userId, role: 'doctor', active: true });
  if (!user) throw httpError(400, 'An active doctor user account is required.');
  const doctor = await Doctor.create(req.body);
  await writeAudit(req, {
    action: 'doctor.created',
    resourceType: 'doctor',
    resourceId: doctor.id,
    changes: { department: doctor.department, specialization: doctor.specialization }
  });
  res.status(201).json({ data: doctor });
}));

router.patch('/:id', requireRole('admin'), validateBody(updateDoctorSchema), asyncHandler(async (req, res) => {
  const doctor = await Doctor.findById(req.params.id);
  if (!doctor) throw httpError(404, 'Doctor not found.');
  Object.assign(doctor, req.body);
  await doctor.save();
  await writeAudit(req, {
    action: 'doctor.updated',
    resourceType: 'doctor',
    resourceId: doctor.id,
    changes: { fields: Object.keys(req.body) }
  });
  res.json({ data: doctor });
}));

export default router;
