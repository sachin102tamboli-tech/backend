import mongoose from 'mongoose';

const patientSchema = new mongoose.Schema({
  patientId: { type: String, required: true, unique: true, index: true },
  firstName: { type: String, required: true, trim: true, maxlength: 80 },
  lastName: { type: String, required: true, trim: true, maxlength: 80 },
  dateOfBirth: { type: Date, required: true },
  gender: { type: String, enum: ['female', 'male', 'other', 'undisclosed'], required: true },
  mobile: { type: String, required: true, trim: true, maxlength: 30, index: true },
  email: { type: String, trim: true, lowercase: true, maxlength: 254 },
  address: { type: String, trim: true, maxlength: 500 },
  emergencyContact: {
    name: { type: String, trim: true, maxlength: 120 },
    relationship: { type: String, trim: true, maxlength: 80 },
    mobile: { type: String, trim: true, maxlength: 30 }
  },
  allergies: [{ type: String, trim: true, maxlength: 200 }],
  medicalHistory: { type: String, trim: true, maxlength: 5000 },
  active: { type: Boolean, default: true, index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true, versionKey: false });

patientSchema.index({ lastName: 1, firstName: 1 });
patientSchema.index({ email: 1 }, { sparse: true });

export default mongoose.model('Patient', patientSchema);
