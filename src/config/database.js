import mongoose from 'mongoose';
import { config } from './env.js';

export async function connectDatabase() {
  const uri = new URL(config.MONGO_URI);
  const options = {};

  if (!uri.username && !uri.password && config.MONGODB_USERNAME) {
    options.user = config.MONGODB_USERNAME;
    options.pass = config.MONGODB_PASSWORD;
  }

  await mongoose.connect(config.MONGO_URI, options);
}
