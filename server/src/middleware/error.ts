import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { HttpError } from '../lib/httpError';

export function notFound(_req: Request, res: Response) {
  res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Route not found' } });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: err.issues[0] ? `${err.issues[0].path.join('.') || 'input'}: ${err.issues[0].message}` : 'Invalid input',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({
      success: false,
      error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) },
    });
  }
  const anyErr = err as { type?: string };
  if (anyErr?.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Malformed JSON body' } });
  }
  if (anyErr?.type === 'entity.too.large') {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Request body too large' } });
  }
  console.error('Unhandled error:', err);
  return res.status(500).json({ success: false, error: { code: 'INTERNAL', message: 'Something went wrong' } });
}
