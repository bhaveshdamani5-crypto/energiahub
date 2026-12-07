import { Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../lib/httpError';
import { validate } from '../middleware/validate';
import { AddressSearchContext, reverseGeocode, searchAddresses } from '../services/geocode';

const router = Router();
const searchSchema = z.object({
  q: z.string().trim().min(3).max(200),
  near: z.enum(['bengaluru']).optional(),
});
const reverseSchema = z.object({
  lat: z.coerce.number().finite().min(-90).max(90),
  lng: z.coerce.number().finite().min(-180).max(180),
});

router.get('/search', validate(searchSchema, 'query'), async (req, res, next) => {
  try {
    const { q, near } = req.query as z.infer<typeof searchSchema>;
    const context: AddressSearchContext | undefined = near === 'bengaluru' ? 'BENGALURU' : undefined;
    res.json({ success: true, data: await searchAddresses(q, context) });
  } catch (error) {
    console.warn('All configured address-search providers failed.', error);
    next(new HttpError('UPSTREAM_ERROR', 'Address search is temporarily unavailable'));
  }
});

router.get('/reverse', validate(reverseSchema, 'query'), async (req, res, next) => {
  try {
    const { lat, lng } = req.query as unknown as z.infer<typeof reverseSchema>;
    res.json({ success: true, data: await reverseGeocode(lat, lng) });
  } catch (error) {
    console.warn('All configured reverse-geocoding providers failed.', error);
    next(new HttpError('UPSTREAM_ERROR', 'Address lookup is temporarily unavailable'));
  }
});

export default router;
