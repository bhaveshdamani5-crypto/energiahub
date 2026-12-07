import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { CONSTANTS } from '../config/constants';
import { env } from '../config/env';
import { HttpError } from '../lib/httpError';
import { prisma } from '../lib/prisma';
import { estimateSolar, solarAssumptions } from '../lib/solarCalc';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { onSolarAssessmentSaved } from '../services/gamification';
import { getPeakSunHours } from '../services/sunHours';
import { getSatelliteRoofArea } from '../services/solarRoof';
import { getOsmBuildingFootprint } from '../services/osmBuildingFootprint';
import { generateGeminiText } from '../services/gemini';

const router = Router();
const locationQuery = z.object({
  lat: z.coerce.number().finite().min(-90).max(90),
  lng: z.coerce.number().finite().min(-180).max(180),
});
const estimateBody = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  roofAreaM2: z.number().finite().min(1).max(5000),
  monthlyConsumptionKwh: z.number().finite().min(0).max(10000),
  tariffInrPerKwh: z.number().finite().min(1).max(30).optional(),
  costPerKwInr: z.number().finite().min(20000).max(120000).optional(),
  stateCategory: z.enum(['GENERAL', 'SPECIAL']).default('GENERAL'),
});
const geminiEstimateBody = z.object({
  consent: z.literal(true),
  roofAreaM2: estimateBody.shape.roofAreaM2,
  peakSunHours: z.number().finite().min(1).max(10),
  monthlyConsumptionKwh: estimateBody.shape.monthlyConsumptionKwh,
  tariffInrPerKwh: z.number().finite().min(1).max(30),
  costPerKwInr: z.number().finite().min(20000).max(120000),
  stateCategory: z.enum(['GENERAL', 'SPECIAL']).default('GENERAL'),
  areaPerKwM2: z.number().finite().min(1).max(100),
  usableRoofFraction: z.number().finite().min(0.1).max(1),
  performanceRatio: z.number().finite().min(0.1).max(1),
  daysPerMonth: z.number().int().min(28).max(31),
  subsidyEnabled: z.boolean(),
  subsidyFirst2KwInrPerKw: z.number().finite().min(0).max(1_000_000),
  subsidy3rdKwInr: z.number().finite().min(0).max(1_000_000),
  subsidyMaxInr: z.number().finite().min(0).max(10_000_000),
}).strict();
const polygonSchema = z.array(z.tuple([z.number().finite().min(-90).max(90), z.number().finite().min(-180).max(180)])).min(3).max(500).optional();
const saveBody = estimateBody.extend({
  label: z.string().trim().max(100).optional(),
  address: z.string().trim().max(500).optional(),
  polygon: polygonSchema,
});
const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});
const idParams = z.object({ id: z.string().min(1).max(100) });
const geminiEstimateRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({
    success: false,
    error: { code: 'RATE_LIMITED', message: 'Too many Gemini solar estimates. Please wait a minute before trying again.' },
  }),
});

function publicAssessment(assessment: {
  polygon: string | null;
  inputs: string;
  [key: string]: unknown;
}) {
  const { polygon, inputs, ...rest } = assessment;
  return {
    ...rest,
    polygon: polygon ? JSON.parse(polygon) : null,
    inputs: JSON.parse(inputs),
  };
}

async function calculate(input: z.infer<typeof estimateBody>) {
  const sun = await getPeakSunHours(input.lat, input.lng);
  const result = estimateSolar({
    roofAreaM2: input.roofAreaM2,
    peakSunHours: sun.peakSunHours,
    monthlyConsumptionKwh: input.monthlyConsumptionKwh,
    tariffInrPerKwh: input.tariffInrPerKwh,
    costPerKwInr: input.costPerKwInr,
    stateCategory: input.stateCategory,
  });
  return {
    inputs: input,
    peakSunHours: sun.peakSunHours,
    sunHoursSource: sun.source,
    result,
    assumptions: solarAssumptions({
      roofAreaM2: input.roofAreaM2,
      peakSunHours: sun.peakSunHours,
      monthlyConsumptionKwh: input.monthlyConsumptionKwh,
      tariffInrPerKwh: input.tariffInrPerKwh,
      costPerKwInr: input.costPerKwInr,
      stateCategory: input.stateCategory,
    }, sun.peakSunHours),
  };
}

router.get('/sun-hours', validate(locationQuery, 'query'), async (req, res) => {
  const { lat, lng } = req.query as unknown as z.infer<typeof locationQuery>;
  res.json({ success: true, data: await getPeakSunHours(lat, lng) });
});

router.get('/roof-area', validate(locationQuery, 'query'), async (req, res) => {
  const { lat, lng } = req.query as unknown as z.infer<typeof locationQuery>;
  res.json({ success: true, data: await getSatelliteRoofArea(lat, lng) });
});

router.get('/building-footprint', validate(locationQuery, 'query'), async (req, res) => {
  const { lat, lng } = req.query as unknown as z.infer<typeof locationQuery>;
  res.json({ success: true, data: await getOsmBuildingFootprint(lat, lng) });
});

router.post('/estimate', validate(estimateBody), async (req, res, next) => {
  try {
    const input = req.body as z.infer<typeof estimateBody>;
    res.json({ success: true, data: await calculate(input) });
  } catch (error) {
    next(error);
  }
});

router.post('/gemini-estimate', geminiEstimateRateLimit, validate(geminiEstimateBody), async (req, res, next) => {
  try {
    if (!env.GEMINI_API_KEY) {
      throw new HttpError('NOT_CONFIGURED', 'Add GEMINI_API_KEY to server/.env to try the experimental estimate.');
    }
    const input = req.body as z.infer<typeof geminiEstimateBody>;
    const maxCapacityKw = input.roofAreaM2 * input.usableRoofFraction / input.areaPerKwM2;
    const maxMonthlyGenerationKwh = maxCapacityKw * input.peakSunHours * input.performanceRatio * input.daysPerMonth;
    const prompt = [
      'Independently calculate a rough residential rooftop solar estimate from the numeric assumptions below.',
      'Use only these assumptions. Do not invent weather, shading, roof direction, electricity tariffs, prices, or subsidies.',
      'Calculate maximum capacity as roof area times usable-roof fraction divided by area per kW. If monthly consumption is provided, recommend the lesser of maximum capacity and monthly consumption divided by peak sun-hours, performance ratio, and days per month. If consumption is omitted, use maximum capacity.',
      'Calculate monthly generation as recommended capacity times peak sun-hours times performance ratio times days per month. Monthly savings equal monthly generation times tariff. Gross cost equals capacity times cost per kW. Apply the provided PM Surya Ghar CFA tiers and cap for the selected stateCategory only when subsidyEnabled is true. Net cost is gross cost minus CFA. Simple payback is net cost divided by annual savings, or null if annual savings are zero.',
      'Return only valid JSON with numeric fields recommendedCapacityKw, monthlyGenerationKwh, monthlySavingsInr, netCostInr, and paybackYears (number or null). Round capacity to two decimals and other numeric values to two decimals. Do not include markdown.',
      `Assumptions JSON: ${JSON.stringify(input)}`,
    ].join('\n');
    const text = await generateGeminiText(prompt, undefined, true);
    if (!text) throw new HttpError('NOT_CONFIGURED', 'Add GEMINI_API_KEY to server/.env to try the experimental estimate.');
    let parsed: unknown;
    try {
      parsed = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
    } catch {
      throw new HttpError('UPSTREAM_ERROR', 'Gemini returned an unreadable estimate. Use the standard calculator result.');
    }
    const checked = z.object({
      recommendedCapacityKw: z.coerce.number().finite().min(0).max(maxCapacityKw + 0.1),
      monthlyGenerationKwh: z.coerce.number().finite().min(0).max(maxMonthlyGenerationKwh * 1.1 + 1),
      monthlySavingsInr: z.coerce.number().finite().min(0).max(maxMonthlyGenerationKwh * input.tariffInrPerKwh * 1.1 + 1),
      netCostInr: z.coerce.number().finite().min(0).max(maxCapacityKw * input.costPerKwInr + 1),
      paybackYears: z.coerce.number().finite().min(0).max(100).nullable(),
    }).safeParse(parsed);
    if (!checked.success) {
      throw new HttpError('UPSTREAM_ERROR', 'Gemini returned an out-of-range estimate. Use the standard calculator result.');
    }
    res.json({ success: true, data: checked.data });
  } catch (error) {
    next(error);
  }
});

router.post('/assessments', requireAuth, validate(saveBody), async (req, res, next) => {
  try {
    const input = req.body as z.infer<typeof saveBody>;
    const calculated = await calculate(input);
    const { result } = calculated;
    const saved = await prisma.$transaction(async (tx) => {
      const assessment = await tx.solarAssessment.create({
        data: {
          userId: req.auth!.id,
          label: input.label,
          lat: input.lat,
          lng: input.lng,
          address: input.address,
          roofAreaM2: input.roofAreaM2,
          polygon: input.polygon ? JSON.stringify(input.polygon) : null,
          peakSunHours: calculated.peakSunHours,
          sunHoursSource: calculated.sunHoursSource,
          usableAreaM2: result.usableAreaM2,
          maxCapacityKw: result.maxCapacityKw,
          recommendedCapacityKw: result.recommendedCapacityKw,
          grossCostInr: result.grossCostInr,
          subsidyInr: result.subsidyInr,
          netCostInr: result.netCostInr,
          dailyGenerationKwh: result.dailyGenerationKwh,
          monthlyGenerationKwh: result.monthlyGenerationKwh,
          monthlySavingsInr: result.monthlySavingsInr,
          annualSavingsInr: result.annualSavingsInr,
          paybackYears: result.paybackYears,
          co2AvoidedKgPerYear: result.co2AvoidedKgPerYear,
          inputs: JSON.stringify({ ...calculated.inputs, polygon: input.polygon }),
        },
      });
      const pointsAwarded = await onSolarAssessmentSaved(tx, req.auth!.id, assessment.id);
      return { assessment, pointsAwarded };
    });
    res.status(201).json({
      success: true,
      data: {
        assessment: publicAssessment(saved.assessment),
        pointsEarned: saved.pointsAwarded ? CONSTANTS.POINTS.SOLAR_ASSESSMENT : 0,
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/assessments', requireAuth, validate(listQuery, 'query'), async (req, res, next) => {
  try {
    const { page, pageSize } = req.query as unknown as z.infer<typeof listQuery>;
    const where = { userId: req.auth!.id };
    const [assessments, total] = await Promise.all([
      prisma.solarAssessment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.solarAssessment.count({ where }),
    ]);
    res.json({
      success: true,
      data: { assessments: assessments.map(publicAssessment), page, pageSize, total },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/assessments/:id', requireAuth, validate(idParams, 'params'), async (req, res, next) => {
  try {
    const { id } = req.params as z.infer<typeof idParams>;
    const assessment = await prisma.solarAssessment.findFirst({ where: { id, userId: req.auth!.id } });
    if (!assessment) throw new HttpError('NOT_FOUND', 'Solar assessment not found');
    res.json({ success: true, data: { assessment: publicAssessment(assessment) } });
  } catch (error) {
    next(error);
  }
});

router.delete('/assessments/:id', requireAuth, validate(idParams, 'params'), async (req, res, next) => {
  try {
    const { id } = req.params as z.infer<typeof idParams>;
    const deleted = await prisma.solarAssessment.deleteMany({ where: { id, userId: req.auth!.id } });
    if (!deleted.count) throw new HttpError('NOT_FOUND', 'Solar assessment not found');
    res.json({ success: true, data: { deleted: true } });
  } catch (error) {
    next(error);
  }
});

router.get('/static-map', validate(locationQuery.extend({ zoom: z.coerce.number().int().min(1).max(21).default(19) }), 'query'), async (req, res, next) => {
  if (!env.GOOGLE_MAPS_API_KEY) return next(new HttpError('NOT_CONFIGURED', 'Google Maps snapshots are not configured'));
  const { lat, lng, zoom } = req.query as unknown as z.infer<typeof locationQuery> & { zoom: number };
  const url = new URL('https://maps.googleapis.com/maps/api/staticmap');
  url.search = new URLSearchParams({
    center: `${lat},${lng}`,
    zoom: String(zoom),
    size: '640x400',
    maptype: 'satellite',
    key: env.GOOGLE_MAPS_API_KEY,
  }).toString();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new HttpError('UPSTREAM_ERROR', `Google Maps snapshot returned HTTP ${response.status}`);
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.startsWith('image/')) throw new HttpError('UPSTREAM_ERROR', 'Google Maps did not return an image');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    next(error instanceof HttpError ? error : new HttpError('UPSTREAM_ERROR', 'Google Maps snapshot is temporarily unavailable'));
  }
});

export default router;
