import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../config/env';
import { HttpError } from '../lib/httpError';
import { prisma } from '../lib/prisma';
import { optionalAuth, requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { generateGeminiText } from '../services/gemini';
import { fetchPlacePhoto, searchNearbySolarInstallers } from '../services/googlePlaces';

const router = Router();
const solarGuideRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 4,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({
    success: false,
    error: { code: 'RATE_LIMITED', message: 'Too many solar market estimate requests. Please wait a minute and try again.' },
  }),
});
const nearbyPlacesRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({
    success: false,
    error: { code: 'RATE_LIMITED', message: 'Too many nearby solar business searches. Please wait a minute and try again.' },
  }),
});
const solarGuideRequest = z.object({
  consent: z.literal(true),
  city: z.string().trim().min(2).max(80),
  ward: z.string().trim().max(80).optional(),
  capacityKw: z.number().finite().min(0.5).max(100),
  grossCostInr: z.number().finite().min(0).max(20_000_000).optional(),
  centralAssistanceInr: z.number().finite().min(0).max(1_000_000).optional(),
});
const solarGuideResponse = z.object({
  costPerKwInr: z.object({
    min: z.number().finite().min(20_000).max(500_000),
    max: z.number().finite().min(20_000).max(500_000),
  }),
  components: z.array(z.object({
    name: z.enum(['solar_modules', 'inverter', 'mounting_structure', 'electrical_and_protection', 'installation_and_commissioning']),
    shareMinPct: z.number().finite().min(0).max(100),
    shareMaxPct: z.number().finite().min(0).max(100),
    details: z.string().trim().min(5).max(240),
  })).length(5),
  locationFactors: z.array(z.string().trim().min(5).max(240)).min(2).max(6),
  quoteChecklist: z.array(z.string().trim().min(5).max(240)).min(3).max(8),
});
const installerQuery = z.object({
  city: z.string().trim().max(80).optional(),
  ward: z.string().trim().max(80).optional(),
});
const nearbyInstallerQuery = z.object({
  lat: z.coerce.number().finite().min(-90).max(90),
  lng: z.coerce.number().finite().min(-180).max(180),
  radiusKm: z.coerce.number().finite().min(1).max(50).default(10),
});
const placePhotoQuery = z.object({
  name: z.string().min(1).max(2000).regex(/^places\/[A-Za-z0-9._=-]+\/photos\/[A-Za-z0-9._=-]+$/),
  maxWidthPx: z.coerce.number().int().min(64).max(1600).default(640),
});
const idParams = z.object({ id: z.string().min(1).max(100) });
const reviewBody = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional(),
});
const groupBuyBody = z.object({
  title: z.string().trim().min(5).max(120),
  description: z.string().trim().min(10).max(1500),
  city: z.string().trim().min(2).max(80).default('Bengaluru'),
  ward: z.string().trim().max(80).optional(),
  installerId: z.string().min(1).max(100).optional(),
});

router.post('/solar-guidance', solarGuideRateLimit, async (req, res, next) => {
  try {
    const input = solarGuideRequest.parse(req.body);
    if (!env.GEMINI_API_KEY) {
      throw new HttpError('NOT_CONFIGURED', 'Gemini solar market guidance needs GEMINI_API_KEY. Your calculator estimate and published installer listings remain available.');
    }

    const prompt = [
      'Create a cautious, unverified budget guide for a rooftop solar installation in the stated Indian city and locality.',
      'You do not have live quote or web-search data. Do not claim these are current verified prices, name installers, fabricate sources, or imply a particular ward has a confirmed market rate.',
      'Give a broad indicative installed cost per kW in INR and a cost-share breakdown for exactly these five components: solar_modules, inverter, mounting_structure, electrical_and_protection, installation_and_commissioning.',
      'The five component minimum shares must sum to 100 and the five maximum shares must sum to 100. Give short practical details for each component.',
      'Include two to six location factors that can change a quote (such as roof access, shading, structure, wiring, approvals, and site survey), and three to eight questions to ask an installer.',
      'Do not estimate or promise government subsidy, savings, payback, or eligibility; the app calculator shows those separately. Return only JSON with exactly costPerKwInr {min,max}, components [{name,shareMinPct,shareMaxPct,details}], locationFactors, and quoteChecklist.',
      `Location: ${input.ward ? `${input.ward}, ` : ''}${input.city}.`,
      `System size: ${input.capacityKw} kW.`,
      ...(input.grossCostInr === undefined ? [] : [`EnergiaHub calculator's gross budget input: ₹${input.grossCostInr}.`]),
      ...(input.centralAssistanceInr === undefined ? [] : [`Calculator's central-assistance assumption (do not recalculate): ₹${input.centralAssistanceInr}.`]),
    ].join(' ');
    const text = await generateGeminiText(prompt, undefined, true);
    if (!text) throw new HttpError('NOT_CONFIGURED', 'Gemini solar market guidance is not configured.');

    let parsed: unknown;
    try {
      parsed = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
    } catch {
      throw new HttpError('UPSTREAM_ERROR', 'Gemini returned an unreadable solar market guide. Please try again later.');
    }
    const result = solarGuideResponse.safeParse(parsed);
    if (!result.success) {
      throw new HttpError('UPSTREAM_ERROR', 'Gemini returned incomplete or invalid solar cost details. Your calculator estimate is still available.');
    }
    const { costPerKwInr, components } = result.data;
    const minShareTotal = components.reduce((total, item) => total + item.shareMinPct, 0);
    const maxShareTotal = components.reduce((total, item) => total + item.shareMaxPct, 0);
    if (costPerKwInr.min > costPerKwInr.max || Math.abs(minShareTotal - 100) > 2 || Math.abs(maxShareTotal - 100) > 2
      || components.some((item) => item.shareMinPct > item.shareMaxPct)) {
      throw new HttpError('UPSTREAM_ERROR', 'Gemini returned inconsistent solar cost ranges. Please try again later.');
    }

    const grossMinInr = Math.round(costPerKwInr.min * input.capacityKw);
    const grossMaxInr = Math.round(costPerKwInr.max * input.capacityKw);
    res.json({
      success: true,
      data: {
        ...result.data,
        city: input.city,
        ward: input.ward ?? null,
        capacityKw: input.capacityKw,
        costPerKwInr,
        grossCostInr: { min: grossMinInr, max: grossMaxInr },
        netCostAfterAssistanceInr: input.centralAssistanceInr === undefined
          ? null
          : {
            min: Math.max(0, grossMinInr - input.centralAssistanceInr),
            max: Math.max(0, grossMaxInr - input.centralAssistanceInr),
          },
        components: components.map((item) => ({
          ...item,
          costInr: {
            min: Math.round(grossMinInr * item.shareMinPct / 100),
            max: Math.round(grossMaxInr * item.shareMaxPct / 100),
          },
        })),
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/installers', validate(installerQuery, 'query'), async (req, res, next) => {
  try {
    const { city, ward } = req.query as unknown as z.infer<typeof installerQuery>;
    const profiles = await prisma.installerProfile.findMany({
      where: {
        active: true,
        ...(city ? { city: { contains: city } } : {}),
        ...(ward ? { wards: { contains: ward } } : {}),
      },
      include: {
        reviews: {
          select: { rating: true, comment: true, createdAt: true, user: { select: { name: true } } },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: [{ verified: 'desc' }, { name: 'asc' }],
    });
    res.json({
      success: true,
      data: {
        installers: profiles.map(({ wards, services, reviews, ...profile }) => ({
          ...profile,
          wards: JSON.parse(wards) as string[],
          services: JSON.parse(services) as string[],
          reviewCount: reviews.length,
          averageRating: reviews.length ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : null,
          reviews: reviews.slice(0, 5),
        })),
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/nearby', validate(nearbyInstallerQuery, 'query'), nearbyPlacesRateLimit, async (req, res, next) => {
  try {
    const input = req.query as unknown as z.infer<typeof nearbyInstallerQuery>;
    const installers = await searchNearbySolarInstallers(input);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, data: { installers, radiusKm: input.radiusKm } });
  } catch (error) {
    next(error);
  }
});

router.get('/place-photo', validate(placePhotoQuery, 'query'), async (req, res, next) => {
  try {
    const { name, maxWidthPx } = req.query as unknown as z.infer<typeof placePhotoQuery>;
    const photo = await fetchPlacePhoto(name, maxWidthPx);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.type(photo.contentType).send(photo.bytes);
  } catch (error) {
    next(error);
  }
});

router.post('/installers/:id/reviews', requireAuth, validate(idParams, 'params'), validate(reviewBody), async (req, res, next) => {
  try {
    const { id: installerId } = req.params as z.infer<typeof idParams>;
    const { rating, comment } = req.body as z.infer<typeof reviewBody>;
    const profile = await prisma.installerProfile.findFirst({ where: { id: installerId, active: true }, select: { id: true } });
    if (!profile) throw new HttpError('NOT_FOUND', 'Installer not found');
    const review = await prisma.installerReview.upsert({
      where: { userId_installerId: { userId: req.auth!.id, installerId } },
      update: { rating, comment },
      create: { userId: req.auth!.id, installerId, rating, comment },
      select: { id: true, rating: true, comment: true, createdAt: true },
    });
    res.status(201).json({ success: true, data: { review } });
  } catch (error) {
    next(error);
  }
});

router.get('/group-buys', optionalAuth, async (req, res, next) => {
  try {
    const groups = await prisma.groupBuy.findMany({
      where: { status: { in: ['OPEN', 'UNLOCKED'] } },
      include: {
        _count: { select: { participants: true } },
        installer: { select: { id: true, name: true, verified: true } },
        participants: {
          where: req.auth ? { userId: req.auth.id } : undefined,
          select: { id: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({
      success: true,
      data: {
        groupBuys: groups.map(({ _count, participants, ...group }) => ({
          ...group,
          participantCount: _count.participants,
          discountUnlocked: group.status === 'UNLOCKED' || _count.participants >= group.targetHouseholds,
          hasJoined: participants.length > 0,
        })),
      },
    });
  } catch (error) {
    next(error);
  }
});

router.post('/group-buys', requireAuth, validate(groupBuyBody), async (req, res, next) => {
  try {
    const input = req.body as z.infer<typeof groupBuyBody>;
    if (input.installerId) {
      const installer = await prisma.installerProfile.findFirst({ where: { id: input.installerId, active: true }, select: { id: true } });
      if (!installer) throw new HttpError('NOT_FOUND', 'Installer not found');
    }
    const groupBuy = await prisma.$transaction(async (tx) => {
      const group = await tx.groupBuy.create({
        data: {
          creatorId: req.auth!.id,
          installerId: input.installerId,
          title: input.title,
          description: input.description,
          city: input.city,
          ward: input.ward,
        },
      });
      await tx.groupBuyParticipant.create({ data: { groupBuyId: group.id, userId: req.auth!.id } });
      return group;
    });
    res.status(201).json({ success: true, data: { groupBuy, participantCount: 1, discountUnlocked: false } });
  } catch (error) {
    next(error);
  }
});

router.post('/group-buys/:id/join', requireAuth, validate(idParams, 'params'), async (req, res, next) => {
  try {
    const { id } = req.params as z.infer<typeof idParams>;
    const result = await prisma.$transaction(async (tx) => {
      const group = await tx.groupBuy.findUnique({ where: { id } });
      if (!group || !['OPEN', 'UNLOCKED'].includes(group.status)) throw new HttpError('NOT_FOUND', 'Open group buy not found');
      const existing = await tx.groupBuyParticipant.findUnique({ where: { groupBuyId_userId: { groupBuyId: id, userId: req.auth!.id } } });
      if (existing) throw new HttpError('CONFLICT', 'You already joined this group buy');
      const count = await tx.groupBuyParticipant.count({ where: { groupBuyId: id } });
      if (count >= group.targetHouseholds) throw new HttpError('CONFLICT', 'This group buy has reached its household target');
      await tx.groupBuyParticipant.create({ data: { groupBuyId: id, userId: req.auth!.id } });
      const participantCount = count + 1;
      const discountUnlocked = participantCount >= group.targetHouseholds;
      const updated = discountUnlocked
        ? await tx.groupBuy.update({ where: { id }, data: { status: 'UNLOCKED' } })
        : group;
      return { groupBuy: updated, participantCount, discountUnlocked };
    });
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

router.delete('/group-buys/:id/join', requireAuth, validate(idParams, 'params'), async (req, res, next) => {
  try {
    const { id } = req.params as z.infer<typeof idParams>;
    const group = await prisma.groupBuy.findUnique({ where: { id } });
    if (!group || group.status !== 'OPEN') throw new HttpError('CONFLICT', 'You can only leave an open group buy');
    const deleted = await prisma.groupBuyParticipant.deleteMany({ where: { groupBuyId: id, userId: req.auth!.id } });
    if (!deleted.count) throw new HttpError('NOT_FOUND', 'You have not joined this group buy');
    res.json({ success: true, data: { left: true } });
  } catch (error) {
    next(error);
  }
});

export default router;
