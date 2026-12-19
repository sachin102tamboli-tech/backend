import { Router } from 'express';
import { z } from 'zod';
import Appointment from '../models/Appointment.js';
import Doctor from '../models/Doctor.js';
import Patient from '../models/Patient.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { asyncHandler, httpError, pageOptions } from '../utils/http.js';
import { writeAudit } from '../utils/audit.js';
import { assertAppointmentTransition, assertScheduledSlot, buildSlotKey, holdsAppointmentSlot } from '../utils/schedule.js';

const router = Router();
const createSchema = z.object({
  patientId: z.string().regex(/^[a-f\d]{24}$/i),
  doctorId: z.string().regex(/^[a-f\d]{24}$/i),
  startsAt: z.string().datetime({ offset: true }),
  reason: z.string().trim().max(1000).optional()
}).strict();
const statusSchema = z.object({
  status: z.enum(['confirmed', 'checked_in', 'in_consultation', 'completed', 'cancelled', 'rescheduled', 'no_show'])
}).strict();
const rescheduleSchema = z.object({
  startsAt: z.string().datetime({ offset: true })
}).strict();

router.use(authenticate, requireRole('admin', 'receptionist', 'doctor'));

router.get('/', asyncHandler(async (req, res) => {
  const { page, limit, skip } = pageOptions(req.query);
  const filter = {};
  if (req.user.role === 'doctor') {
    const assignedDoctor = await Doctor.findOne({ userId: req.user._id, active: true }).select('_id');
    if (!assignedDoctor) throw httpError(403, 'No active doctor profile is assigned to this account.');
    filter.doctorId = assignedDoctor._id;
  } else if (!['admin', 'receptionist'].includes(req.user.role)) {
    throw httpError(403, 'You are not authorized to view appointments.');
  }
  if (req.query.status) {
    if (!['booked', 'confirmed', 'checked_in', 'in_consultation', 'completed', 'cancelled', 'rescheduled', 'no_show'].includes(req.query.status)) {
      throw httpError(400, 'Invalid appointment status filter.');
    }
    filter.status = req.query.status;
  }
  if (req.query.doctorId && req.user.role !== 'doctor') filter.doctorId = req.query.doctorId;
  if (req.query.patientId) filter.patientId = req.query.patientId;
  if (req.query.from || req.query.to) {
    filter.startsAt = {};
    if (req.query.from) filter.startsAt.$gte = new Date(req.query.from);
    if (req.query.to) filter.startsAt.$lte = new Date(req.query.to);
    if (Object.values(filter.startsAt).some((value) => Number.isNaN(value.getTime()))) {
      throw httpError(400, 'Invalid appointment date filter.');
    }
  }

  const [appointments, total] = await Promise.all([
    Appointment.find(filter).populate('patientId', 'patientId firstName lastName mobile')
      .populate({ path: 'doctorId', select: 'department specialization userId', populate: { path: 'userId', select: 'name' } })
      .sort({ startsAt: 1 }).skip(skip).limit(limit),
    Appointment.countDocuments(filter)
  ]);
  res.json({ data: appointments, pagination: { page, limit, total } });
}));

router.post('/', requireRole('admin', 'receptionist'), validateBody(createSchema), asyncHandler(async (req, res) => {
  const [patient, doctor] = await Promise.all([
    Patient.findOne({ _id: req.body.patientId, active: true }),
    Doctor.findOne({ _id: req.body.doctorId, active: true })
  ]);
  if (!patient) throw httpError(404, 'Active patient not found.');
  if (!doctor) throw httpError(404, 'Active doctor not found.');

  const startsAt = new Date(req.body.startsAt);
  if (startsAt <= new Date()) throw httpError(400, 'Appointment time must be in the future.');
  assertScheduledSlot(doctor, startsAt);

  let appointment;
  try {
    appointment = await Appointment.create({
      ...req.body,
      startsAt,
      createdBy: req.user._id,
      slotKey: buildSlotKey(doctor.id, startsAt)
    });
  } catch (error) {
    if (error.code === 11000) throw httpError(409, 'The doctor already has an appointment at this time.');
    throw error;
  }

  await writeAudit(req, {
    action: 'appointment.created',
    resourceType: 'appointment',
    resourceId: appointment.id,
    changes: { patientId: patient.id, doctorId: doctor.id, startsAt: startsAt.toISOString() }
  });
  res.status(201).json({ data: appointment });
}));

router.patch('/:id/status', validateBody(statusSchema), asyncHandler(async (req, res) => {
  const appointment = await Appointment.findById(req.params.id);
  if (!appointment) throw httpError(404, 'Appointment not found.');
  const nextStatus = req.body.status;
  if (req.user.role === 'doctor' && !['in_consultation', 'completed'].includes(nextStatus)) {
    throw httpError(403, 'Doctors may only start or complete consultations.');
  }
  if (!['admin', 'receptionist', 'doctor'].includes(req.user.role)) {
    throw httpError(403, 'You are not authorized to update appointment status.');
  }

  const previousStatus = appointment.status;
  assertAppointmentTransition(previousStatus, nextStatus);
  appointment.status = nextStatus;
  if (!holdsAppointmentSlot(nextStatus)) appointment.slotKey = undefined;
  await appointment.save();
  await writeAudit(req, {
    action: 'appointment.status_changed',
    resourceType: 'appointment',
    resourceId: appointment.id,
    changes: { from: previousStatus, to: nextStatus }
  });
  res.json({ data: appointment });
}));

router.post('/:id/reschedule', requireRole('admin', 'receptionist'), validateBody(rescheduleSchema), asyncHandler(async (req, res) => {
  const appointment = await Appointment.findById(req.params.id);
  if (!appointment) throw httpError(404, 'Appointment not found.');
  if (!['booked', 'confirmed'].includes(appointment.status)) {
    throw httpError(409, 'Only booked or confirmed appointments can be rescheduled.');
  }

  const startsAt = new Date(req.body.startsAt);
  if (startsAt <= new Date()) throw httpError(400, 'Appointment time must be in the future.');
  const doctor = await Doctor.findOne({ _id: appointment.doctorId, active: true });
  if (!doctor) throw httpError(409, 'The assigned doctor is no longer active.');
  assertScheduledSlot(doctor, startsAt);

  const previousStartsAt = appointment.startsAt;
  appointment.startsAt = startsAt;
  appointment.slotKey = buildSlotKey(doctor.id, startsAt);
  try {
    await appointment.save();
  } catch (error) {
    if (error.code === 11000) throw httpError(409, 'The doctor already has an appointment at this time.');
    throw error;
  }

  await writeAudit(req, {
    action: 'appointment.rescheduled',
    resourceType: 'appointment',
    resourceId: appointment.id,
    changes: { from: previousStartsAt.toISOString(), to: startsAt.toISOString() }
  });
  res.json({ data: appointment });
}));

export default router;
