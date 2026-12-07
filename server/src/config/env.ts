import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

// Load .env.test when running tests, otherwise .env
const envFile = process.env.NODE_ENV === 'test' ? '.env.test' : '.env';
const envPaths = [
  path.resolve(process.cwd(), envFile),
  path.resolve(__dirname, '../../', envFile),
];
dotenv.config({ quiet: true, path: envPaths[0] });
if (!process.env.DATABASE_URL || !process.env.JWT_SECRET) {
  dotenv.config({ quiet: true, path: envPaths[1] });
}

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  CLIENT_ORIGIN: z.string().url().default('http://localhost:3000'),
  GOOGLE_MAPS_API_KEY: z.string().optional().default(''),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
  GEMINI_TTS_MODEL: z.string().default('gemini-3.8-flash-tts'),
  GEMINI_TTS_VOICE: z.string().default('Kore'),
  NOMINATIM_USER_AGENT: z.string().default('EnergiaHub/1.0 (local renewable energy calculator)'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
  console.error(`\nInvalid environment configuration:\n${issues}\n\nCopy server/.env.example to server/.env and fill it in.\n`);
  process.exit(1);
}

export const env = parsed.data;
