import mongoose from 'mongoose';
import { z } from 'zod';
import { connectDatabase } from '../config/database.js';
import User from '../models/User.js';

const schema = z.object({
  BOOTSTRAP_ADMIN_NAME: z.string().trim().min(1).max(120),
  BOOTSTRAP_ADMIN_EMAIL: z.string().email().max(254),
  BOOTSTRAP_ADMIN_PASSWORD: z.string().min(12).max(128)
});

const result = schema.safeParse(process.env);
if (!result.success) {
  console.error('Set BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL, and a 12+ character BOOTSTRAP_ADMIN_PASSWORD before seeding.');
  process.exitCode = 1;
} else {
  try {
    await connectDatabase();
    const existing = await User.findOne({ role: 'admin' });
    if (existing) throw new Error('An admin account already exists; refusing to create another bootstrap admin.');
    await User.create({
      name: result.data.BOOTSTRAP_ADMIN_NAME,
      email: result.data.BOOTSTRAP_ADMIN_EMAIL,
      passwordHash: result.data.BOOTSTRAP_ADMIN_PASSWORD,
      role: 'admin'
    });
    console.log('Bootstrap administrator created.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
