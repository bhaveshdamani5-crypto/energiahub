import { Router } from 'express';
import { publicConfig } from '../config/constants';

const router = Router();
router.get('/public', (_req, res) => res.json({ success: true, data: publicConfig() }));
export default router;
