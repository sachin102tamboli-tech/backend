import mongoose from 'mongoose';

const weeklyScheduleSchema = new mongoose.Schema({
  dayOfWeek: { type: Number, required: true, min: 0, max: 6 },
  startMinute: { type: Number, required: true, min: 0, max: 1439 },
  endMinute: { type: Number, required: true, min: 1, max: 1440 },
  slotMinutes: { type: Number, required: true, min: 5, max: 240 }
}, { _id: false });

const doctorSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  department: { type: String, required: true, trim: true, maxlength: 120 },
  specialization: { type: String, required: true, trim: true, maxlength: 120 },
  qualifications: [{ type: String, trim: true, maxlength: 120 }],
  consultationFee: { type: Number, required: true, min: 0 },
  weeklySchedule: { type: [weeklyScheduleSchema], default: [] },
  active: { type: Boolean, default: true, index: true }
}, { timestamps: true, versionKey: false });

export default mongoose.model('Doctor', doctorSchema);
