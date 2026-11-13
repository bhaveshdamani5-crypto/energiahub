import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { HttpError } from '../lib/httpError';
import { requireAuth, signToken } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { env } from '../config/env';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.NODE_ENV === 'test' ? 10000 : 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) =>
    res.status(429).json({ success: false, error: { code: 'RATE_LIMITED', message: 'Too many attempts, please try again later' } }),
});

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
  city: z.string().trim().min(2).max(60).optional(),
  ward: z.string().trim().min(1).max(60).optional(),
  householdSize: z.coerce.number().int().min(1).max(20).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});

const profileSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    city: z.string().trim().min(2).max(60),
    ward: z.string().trim().min(1).max(60).nullable(),
    householdSize: z.coerce.number().int().min(1).max(20),
  })
  .partial();

const publicUser = (u: {
  id: string; email: string; name: string; role: string; city: string; ward: string | null; householdSize: number; points: number; createdAt: Date;
}) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  role: u.role,
  city: u.city,
  ward: u.ward,
  householdSize: u.householdSize,
  points: u.points,
  createdAt: u.createdAt,
});

router.post('/register', authLimiter, validate(registerSchema), async (req, res, next) => {
  try {
    const { name, email, password, city, ward, householdSize } = req.body as z.infer<typeof registerSchema>;
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) throw new HttpError('CONFLICT', 'An account with this email already exists');
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: { name, email, passwordHash, ...(city && { city }), ...(ward && { ward }), ...(householdSize && { householdSize }) },
    });
    res.status(201).json({ success: true, data: { token: signToken(user), user: publicUser(user) } });
  } catch (e) {
    next(e);
  }
});

router.post('/login', authLimiter, validate(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body as z.infer<typeof loginSchema>;
    const user = await prisma.user.findUnique({ where: { email } });
    const ok = user ? await bcrypt.compare(password, user.passwordHash) : false;
    if (!user || !ok) throw new HttpError('UNAUTHORIZED', 'Invalid email or password');
    res.json({ success: true, data: { token: signToken(user), user: publicUser(user) } });
  } catch (e) {
    next(e);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.auth!.id } });
    if (!user) throw new HttpError('UNAUTHORIZED', 'Account no longer exists');
    res.json({ success: true, data: { user: publicUser(user) } });
  } catch (e) {
    next(e);
  }
});

router.patch('/me', requireAuth, validate(profileSchema), async (req, res, next) => {
  try {
    const user = await prisma.user.update({ where: { id: req.auth!.id }, data: req.body });
    res.json({ success: true, data: { user: publicUser(user) } });
  } catch (e) {
    next(e);
  }
});

export default router;
