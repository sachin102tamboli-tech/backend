import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { config } from './config/env.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { requestId } from './middleware/requestId.js';
import appointmentsRouter from './routes/appointments.js';
import authRouter from './routes/auth.js';
import dashboardRouter from './routes/dashboard.js';
import doctorsRouter from './routes/doctors.js';
import patientsRouter from './routes/patients.js';
import usersRouter from './routes/users.js';

const app = express();
app.disable('x-powered-by');
app.use(requestId);
app.use(helmet());
const vercelOrigins = [
  process.env.VERCEL_URL,
  process.env.VERCEL_PROJECT_PRODUCTION_URL,
  process.env.VERCEL_BRANCH_URL
].filter(Boolean).map((host) => `https://${host}`);
app.use(cors({
  origin(origin, callback) {
    if (!origin || config.corsOrigins.includes(origin) || vercelOrigins.includes(origin)) {
      return callback(null, true);
    }
    const error = new Error('Origin is not allowed by CORS.');
    error.status = 403;
    return callback(error);
  }
}));
app.use(express.json({ limit: '1mb' }));
app.use('/api/auth', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { message: 'Too many authentication attempts. Try again later.' } }
}));

app.get('/api/health', (req, res) => {
  const isReady = mongoose.connection.readyState === 1;
  res.status(isReady ? 200 : 503).json({
    data: { status: isReady ? 'ok' : 'starting', requestId: req.id }
  });
});
app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);
app.use('/api/patients', patientsRouter);
app.use('/api/doctors', doctorsRouter);
app.use('/api/appointments', appointmentsRouter);
app.use('/api/dashboard', dashboardRouter);
app.use(notFound);
app.use(errorHandler);

export default app;
