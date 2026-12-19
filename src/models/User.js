import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';

export const USER_ROLES = [
  'admin',
  'doctor',
  'receptionist',
  'nurse',
  'lab_technician',
  'pharmacist',
  'billing_staff'
];

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, required: true, enum: USER_ROLES },
  department: { type: String, trim: true, maxlength: 120 },
  active: { type: Boolean, default: true, index: true },
  tokenVersion: { type: Number, default: 0, select: false }
}, { timestamps: true, versionKey: false });

userSchema.pre('save', async function hashPassword() {
  if (this.isModified('passwordHash')) {
    this.passwordHash = await bcrypt.hash(this.passwordHash, 12);
  }
});

userSchema.methods.verifyPassword = function verifyPassword(password) {
  return bcrypt.compare(password, this.passwordHash);
};

userSchema.methods.toJSON = function toJSON() {
  const user = this.toObject();
  delete user.passwordHash;
  delete user.tokenVersion;
  return user;
};

export default mongoose.model('User', userSchema);
