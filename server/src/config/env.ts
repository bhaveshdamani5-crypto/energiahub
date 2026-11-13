import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

// Load .env.test when running tests, otherwise .env
dotenv.config({
  quiet: true,
  path: path.resolve(__dirname, '../../', process.env.NODE_ENV === 'test' ? '.env.test' : '.env'),
});

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  CLIENT_ORIGIN: z.string().url().default('http://localhost:3000'),
  OPENWEATHER_API_KEY: z.string().optional().default(''),
  GOOGLE_MAPS_API_KEY: z.string().optional().default(''),
  NOMINATIM_USER_AGENT: z.string().default('EnergiaHub/1.0 (local renewable energy calculator)'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
  console.error(`\nInvalid environment configuration:\n${issues}\n\nCopy server/.env.example to server/.env and fill it in.\n`);
  process.exit(1);
}

export const env = parsed.data;
