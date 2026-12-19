import mongoose from 'mongoose';
import app from './app.js';
import { config } from './config/env.js';
import { connectDatabase } from './config/database.js';

await connectDatabase();

const server = app.listen(config.PORT, () => {
  console.log(`Hospital Management API listening on port ${config.PORT}`);
});

async function shutdown(signal) {
  console.log(`${signal} received; shutting down.`);
  server.close(async () => {
    await mongoose.disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
