import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const envPaths = [
  fileURLToPath(new URL('../../../HSM_atlas-credentials.env', import.meta.url)),
  fileURLToPath(new URL('../../.env', import.meta.url))
].filter(existsSync);

if (envPaths.length) {
  dotenv.config({ path: envPaths });
} else {
  dotenv.config();
}

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  MONGO_URI: z.string().optional(),
  MONGODB_URI: z.string().optional(),
  MONGODB_USERNAME: z.string().optional(),
  MONGODB_PASSWORD: z.string().optional(),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('15m'),
  CORS_ORIGIN: z.string().default('http://localhost:4200')
}).refine((environment) => Boolean(environment.MONGO_URI || environment.MONGODB_URI), {
  path: ['MONGODB_URI'],
  message: 'MONGODB_URI or MONGO_URI is required'
}).refine((environment) => Boolean(environment.MONGODB_USERNAME) === Boolean(environment.MONGODB_PASSWORD), {
  path: ['MONGODB_USERNAME'],
  message: 'MONGODB_USERNAME and MONGODB_PASSWORD must be provided together'
});

const result = schema.safeParse(process.env);
if (!result.success) {
  const details = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
  throw new Error(`Invalid environment configuration: ${details}`);
}

export const config = {
  ...result.data,
  MONGO_URI: result.data.MONGO_URI || result.data.MONGODB_URI,
  corsOrigins: result.data.CORS_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean)
};
