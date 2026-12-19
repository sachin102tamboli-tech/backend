import { Router } from 'express';
import Appointment from '../models/Appointment.js';
import Doctor from '../models/Doctor.js';
import Patient from '../models/Patient.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { asyncHandler, httpError } from '../utils/http.js';

const router = Router();
router.use(authenticate, requireRole('admin', 'receptionist', 'doctor'));

router.get('/', asyncHandler(async (req, res) => {
  const now = new Date();
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const tomorrow = new Date(todayStart);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const appointmentFilter = { startsAt: { $gte: todayStart, $lt: tomorrow } };
  if (req.user.role === 'doctor') {
    const doctor = await Doctor.findOne({ userId: req.user._id, active: true }).select('_id');
    if (!doctor) throw httpError(403, 'No active doctor profile is assigned to this account.');
    appointmentFilter.doctorId = doctor._id;
  }
  const [patients, doctors, appointmentsToday, appointmentsByStatus, recentPatients] = await Promise.all([
    Patient.countDocuments({ active: true }),
    Doctor.countDocuments({ active: true }),
    Appointment.countDocuments(appointmentFilter),
    Appointment.aggregate([
      ...(req.user.role === 'doctor' ? [{ $match: { doctorId: appointmentFilter.doctorId } }] : []),
      { $group: { _id: '$status', count: { $sum: 1 } } },
      { $project: { _id: 0, status: '$_id', count: 1 } }
    ]),
    req.user.role === 'doctor' ? Promise.resolve([]) : Patient.find({ active: true }).sort({ createdAt: -1 }).limit(5)
      .select('patientId firstName lastName createdAt')
  ]);

  res.json({
    data: {
      patients,
      doctors,
      appointmentsToday,
      appointmentsByStatus,
      recentPatients
    }
  });
}));

export default router;
