import { Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../lib/httpError';
import { prisma } from '../lib/prisma';
import { requireAuth, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';

const router = Router();
router.use(requireAuth, requireRole('ADMIN'));

const userQuery = z.object({
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
const idParams = z.object({ id: z.string().min(1).max(100) });
const userPatch = z.object({
  role: z.enum(['USER', 'ADMIN']).optional(),
  city: z.string().trim().min(2).max(80).optional(),
  ward: z.string().trim().max(80).nullable().optional(),
});
const questionSchema = z.object({
  prompt: z.string().trim().min(5).max(500),
  options: z.array(z.string().trim().min(1).max(200)).min(2).max(10),
  answerIndex: z.number().int().min(0).max(9),
  explanation: z.string().trim().min(5).max(800),
}).refine((value) => value.answerIndex < value.options.length, { message: 'Answer index must identify one of the options' });
const quizSchema = z.object({
  slug: z.string().trim().min(3).max(100).regex(/^[a-z0-9-]+$/),
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(1000),
  locale: z.enum(['en', 'hi', 'kn']).default('en'),
  category: z.string().trim().min(2).max(80),
  questions: z.array(questionSchema).min(1).max(20),
  active: z.boolean().default(true),
});
const installerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().min(10).max(1500),
  city: z.string().trim().min(2).max(80).default('Bengaluru'),
  wards: z.array(z.string().trim().min(1).max(80)).max(30),
  services: z.array(z.string().trim().min(1).max(80)).min(1).max(20),
  priceRange: z.string().trim().max(100).optional(),
  verified: z.boolean().default(false),
  active: z.boolean().default(true),
});

router.get('/overview', async (_req, res, next) => {
  try {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const [
      users,
      readings,
      readingsThisMonth,
      activeOutages,
      quizzes,
      attempts,
      installers,
      openGroupBuys,
      wardRows,
      recentUsers,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.meterReading.count(),
      prisma.meterReading.count({ where: { createdAt: { gte: monthStart } } }),
      prisma.outageReport.count({ where: { status: 'ACTIVE' } }),
      prisma.quiz.count({ where: { active: true } }),
      prisma.quizAttempt.count(),
      prisma.installerProfile.count({ where: { active: true } }),
      prisma.groupBuy.count({ where: { status: 'OPEN' } }),
      prisma.user.groupBy({ by: ['ward'], _count: { _all: true }, where: { ward: { not: null } } }),
      prisma.user.findMany({
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: { id: true, name: true, email: true, city: true, ward: true, createdAt: true },
      }),
    ]);
    res.json({
      success: true,
      data: {
        totals: { users, readings, readingsThisMonth, activeOutages, quizzes, attempts, installers, openGroupBuys },
        usersByWard: wardRows.map((row) => ({ ward: row.ward ?? 'Unassigned', users: row._count._all })),
        recentUsers,
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/users', validate(userQuery, 'query'), async (req, res, next) => {
  try {
    const { q, page, pageSize } = req.query as unknown as z.infer<typeof userQuery>;
    const where = q ? {
      OR: [
        { name: { contains: q } },
        { email: { contains: q } },
        { ward: { contains: q } },
      ],
    } : {};
    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: { id: true, name: true, email: true, role: true, city: true, ward: true, points: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.user.count({ where }),
    ]);
    res.json({ success: true, data: { users, total, page, pageSize } });
  } catch (error) {
    next(error);
  }
});

router.patch('/users/:id', validate(idParams, 'params'), validate(userPatch), async (req, res, next) => {
  try {
    const { id } = req.params as z.infer<typeof idParams>;
    const input = req.body as z.infer<typeof userPatch>;
    if (id === req.auth!.id && input.role === 'USER') {
      throw new HttpError('CONFLICT', 'You cannot remove your own administrator role');
    }
    const exists = await prisma.user.findUnique({ where: { id }, select: { id: true } });
    if (!exists) throw new HttpError('NOT_FOUND', 'User not found');
    const user = await prisma.user.update({
      where: { id },
      data: input,
      select: { id: true, name: true, email: true, role: true, city: true, ward: true, points: true, createdAt: true },
    });
    res.json({ success: true, data: { user } });
  } catch (error) {
    next(error);
  }
});

router.get('/quizzes', async (_req, res, next) => {
  try {
    const quizzes = await prisma.quiz.findMany({
      select: { id: true, slug: true, title: true, locale: true, category: true, active: true, createdAt: true },
      orderBy: [{ locale: 'asc' }, { title: 'asc' }],
    });
    res.json({ success: true, data: { quizzes } });
  } catch (error) {
    next(error);
  }
});

router.post('/quizzes', validate(quizSchema), async (req, res, next) => {
  try {
    const input = req.body as z.infer<typeof quizSchema>;
    const quiz = await prisma.quiz.create({
      data: { ...input, questions: JSON.stringify(input.questions) },
      select: { id: true, slug: true, title: true, locale: true, category: true, active: true },
    });
    res.status(201).json({ success: true, data: { quiz } });
  } catch (error) {
    next(error);
  }
});

router.patch('/quizzes/:id', validate(idParams, 'params'), validate(quizSchema.partial()), async (req, res, next) => {
  try {
    const { id } = req.params as z.infer<typeof idParams>;
    const input = req.body as Partial<z.infer<typeof quizSchema>>;
    const quiz = await prisma.quiz.findUnique({ where: { id }, select: { id: true } });
    if (!quiz) throw new HttpError('NOT_FOUND', 'Quiz not found');
    const { questions, ...fields } = input;
    const data = { ...fields, ...(questions ? { questions: JSON.stringify(questions) } : {}) };
    const updated = await prisma.quiz.update({
      where: { id },
      data,
      select: { id: true, slug: true, title: true, locale: true, category: true, active: true },
    });
    res.json({ success: true, data: { quiz: updated } });
  } catch (error) {
    next(error);
  }
});

router.get('/installers', async (_req, res, next) => {
  try {
    const installers = await prisma.installerProfile.findMany({
      select: { id: true, name: true, city: true, active: true, verified: true, createdAt: true },
      orderBy: [{ active: 'desc' }, { name: 'asc' }],
    });
    res.json({ success: true, data: { installers } });
  } catch (error) {
    next(error);
  }
});

router.post('/installers', validate(installerSchema), async (req, res, next) => {
  try {
    const input = req.body as z.infer<typeof installerSchema>;
    const installer = await prisma.installerProfile.create({
      data: {
        ...input,
        wards: JSON.stringify(input.wards),
        services: JSON.stringify(input.services),
      },
      select: { id: true, name: true, city: true, active: true, verified: true },
    });
    res.status(201).json({ success: true, data: { installer } });
  } catch (error) {
    next(error);
  }
});

router.patch('/installers/:id', validate(idParams, 'params'), validate(installerSchema.partial()), async (req, res, next) => {
  try {
    const { id } = req.params as z.infer<typeof idParams>;
    const input = req.body as Partial<z.infer<typeof installerSchema>>;
    const exists = await prisma.installerProfile.findUnique({ where: { id }, select: { id: true } });
    if (!exists) throw new HttpError('NOT_FOUND', 'Installer not found');
    const { wards, services, ...fields } = input;
    const data = {
      ...fields,
      ...(wards ? { wards: JSON.stringify(wards) } : {}),
      ...(services ? { services: JSON.stringify(services) } : {}),
    };
    const installer = await prisma.installerProfile.update({
      where: { id },
      data,
      select: { id: true, name: true, city: true, active: true, verified: true },
    });
    res.json({ success: true, data: { installer } });
  } catch (error) {
    next(error);
  }
});

export default router;
