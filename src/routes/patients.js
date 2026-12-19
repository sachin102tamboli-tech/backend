import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import Patient from '../models/Patient.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { asyncHandler, httpError, pageOptions } from '../utils/http.js';
import { writeAudit } from '../utils/audit.js';

const router = Router();
const fields = {
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  dateOfBirth: z.coerce.date().max(new Date()),
  gender: z.enum(['female', 'male', 'other', 'undisclosed']),
  mobile: z.string().trim().min(5).max(30),
  email: z.string().email().max(254).transform((email) => email.toLowerCase()).optional(),
  address: z.string().trim().max(500).optional(),
  emergencyContact: z.object({
    name: z.string().trim().max(120).optional(),
    relationship: z.string().trim().max(80).optional(),
    mobile: z.string().trim().max(30).optional()
  }).strict().optional(),
  allergies: z.array(z.string().trim().min(1).max(200)).max(50).optional(),
  medicalHistory: z.string().trim().max(5000).optional()
};
const createPatientSchema = z.object(fields).strict();
const updatePatientSchema = z.object({
  ...fields,
  active: z.boolean().optional()
}).partial().strict().refine((body) => Object.keys(body).length > 0, 'At least one field is required.');

router.use(authenticate, requireRole('admin', 'doctor', 'receptionist', 'nurse', 'lab_technician', 'pharmacist', 'billing_staff'));

router.get('/', asyncHandler(async (req, res) => {
  const { page, limit, skip } = pageOptions(req.query);
  const filter = { active: req.query.includeInactive === 'true' ? { $in: [true, false] } : true };
  const projection = ['admin', 'doctor', 'nurse'].includes(req.user.role)
    ? undefined
    : '-allergies -medicalHistory';
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(escaped, 'i');
    filter.$or = [
      { patientId: pattern },
      { firstName: pattern },
      { lastName: pattern },
      { mobile: pattern },
      { email: pattern }
    ];
  }

  const [patients, total] = await Promise.all([
    Patient.find(filter, projection).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Patient.countDocuments(filter)
  ]);
  res.json({ data: patients, pagination: { page, limit, total } });
}));

router.post('/', requireRole('admin', 'receptionist'), validateBody(createPatientSchema), asyncHandler(async (req, res) => {
  const duplicateConditions = [{ mobile: req.body.mobile }];
  if (req.body.email) duplicateConditions.push({ email: req.body.email });
  const possibleDuplicates = await Patient.find({
    active: true,
    $or: duplicateConditions
  }).select('patientId firstName lastName dateOfBirth mobile');
  if (possibleDuplicates.length) {
    return res.status(409).json({
      error: {
        message: 'Possible duplicate patient records require staff review.',
        code: 'POSSIBLE_DUPLICATE',
        requestId: req.id
      },
      matches: possibleDuplicates
    });
  }

  const patient = await Patient.create({
    ...req.body,
    patientId: `HMS-${randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`,
    createdBy: req.user._id
  });
  await writeAudit(req, {
    action: 'patient.created',
    resourceType: 'patient',
    resourceId: patient.id,
    changes: { fields: Object.keys(req.body) }
  });
  res.status(201).json({ data: patient });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const projection = ['admin', 'doctor', 'nurse'].includes(req.user.role)
    ? undefined
    : '-allergies -medicalHistory';
  const patient = await Patient.findById(req.params.id, projection);
  if (!patient) throw httpError(404, 'Patient not found.');
  res.json({ data: patient });
}));

router.patch('/:id', requireRole('admin', 'receptionist'), validateBody(updatePatientSchema), asyncHandler(async (req, res) => {
  const patient = await Patient.findById(req.params.id);
  if (!patient) throw httpError(404, 'Patient not found.');
  Object.assign(patient, req.body);
  await patient.save();
  await writeAudit(req, {
    action: 'patient.updated',
    resourceType: 'patient',
    resourceId: patient.id,
    changes: { fields: Object.keys(req.body) }
  });
  res.json({ data: patient });
}));

export default router;
