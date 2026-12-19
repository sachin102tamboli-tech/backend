import mongoose from 'mongoose';

export const APPOINTMENT_STATUSES = [
  'booked',
  'confirmed',
  'checked_in',
  'in_consultation',
  'completed',
  'cancelled',
  'rescheduled',
  'no_show'
];

const appointmentSchema = new mongoose.Schema({
  patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  doctorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Doctor', required: true, index: true },
  startsAt: { type: Date, required: true },
  status: { type: String, enum: APPOINTMENT_STATUSES, default: 'booked', index: true },
  reason: { type: String, trim: true, maxlength: 1000 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  slotKey: { type: String, unique: true, sparse: true, select: false }
}, { timestamps: true, versionKey: false });

appointmentSchema.index({ startsAt: 1, status: 1 });

export default mongoose.model('Appointment', appointmentSchema);
