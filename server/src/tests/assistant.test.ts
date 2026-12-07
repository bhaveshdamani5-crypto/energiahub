import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { buildApp } from '../app';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';

const app = buildApp();
const password = 'Passw0rd!1';
let userA: { id: string; token: string };
let userB: { id: string; token: string };

async function register(email: string, name: string) {
  const response = await request(app).post('/api/auth/register').send({ name, email, password });
  return { id: response.body.data.user.id as string, token: response.body.data.token as string };
}

beforeEach(async () => {
  await prisma.user.deleteMany({ where: { email: { endsWith: '@urja.test' } } });
  userA = await register('urja-a@urja.test', 'Urja A');
  userB = await register('urja-b@urja.test', 'Urja B');
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { endsWith: '@urja.test' } } });
  await prisma.$disconnect();
});

describe('Urja bill API', () => {
  it('requires sign-in for Gemini voice input and output', async () => {
    const output = await request(app).post('/api/assistant/speak').send({ text: 'Hello from Urja', language: 'en' });
    const input = await request(app).post('/api/assistant/voice').send({ mimeType: 'audio/wav', fileBase64: 'UklGRg==', language: 'en' });
    expect(output.status).toBe(401);
    expect(input.status).toBe(401);
  });

  it('validates audio uploads before sending them to Gemini', async () => {
    const response = await request(app)
      .post('/api/assistant/voice')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ mimeType: 'audio/wav', fileBase64: 'UklGRg==', language: 'en' });
    expect(response.status).toBe(400);
  });

  it('requires authentication and explicit consent before bill analysis', async () => {
    const file = { mimeType: 'image/png', fileBase64: 'aGVsbG8=' };
    const unauthenticated = await request(app).post('/api/assistant/bills/analyse').send({ ...file, consent: true });
    expect(unauthenticated.status).toBe(401);

    const noConsent = await request(app)
      .post('/api/assistant/bills/analyse')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ ...file, consent: false });
    expect(noConsent.status).toBe(400);

    const invalidFile = await request(app)
      .post('/api/assistant/bills/analyse')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ ...file, mimeType: 'application/pdf', consent: true });
    expect(invalidFile.status).toBe(400);
  });

  it('uses Gemini for consented meter-photo OCR and returns a reviewable reading without storing the image', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64');
    const originalKey = env.GEMINI_API_KEY;
    env.GEMINI_API_KEY = 'test-gemini-key';
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ readingKwh: 12345.6, rawText: '12345.6', confidence: 96 }) }] } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    try {
      const noConsent = await request(app)
        .post('/api/assistant/readings/analyse')
        .set('Authorization', `Bearer ${userA.token}`)
        .send({ consent: false, mimeType: 'image/png', fileBase64: png });
      expect(noConsent.status).toBe(400);
      expect(fetchMock).not.toHaveBeenCalled();

      const response = await request(app)
        .post('/api/assistant/readings/analyse')
        .set('Authorization', `Bearer ${userA.token}`)
        .send({ consent: true, mimeType: 'image/png', fileBase64: png });
      expect(response.status).toBe(200);
      expect(response.body.data).toMatchObject({
        readingKwh: 12345.6,
        rawText: '12345.6',
        confidence: 96,
        needsReview: true,
        fileStored: false,
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(await prisma.meterReading.count({ where: { userId: userA.id } })).toBe(0);
    } finally {
      fetchMock.mockRestore();
      env.GEMINI_API_KEY = originalKey;
    }
  });

  it('extracts bill units, payable amount, and billing month with Gemini OCR', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64');
    const originalKey = env.GEMINI_API_KEY;
    env.GEMINI_API_KEY = 'test-gemini-key';
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({
        billingMonth: '2026-10',
        unitsKwh: '1,248.5',
        amountInr: '₹8,420',
        confidence: 0.94,
      }) }] } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    try {
      const response = await request(app)
        .post('/api/assistant/bills/analyse')
        .set('Authorization', `Bearer ${userA.token}`)
        .send({ consent: true, mimeType: 'image/png', fileBase64: png });

      expect(response.status).toBe(200);
      expect(response.body.data).toMatchObject({
        billingMonth: '2026-10',
        unitsKwh: 1248.5,
        amountInr: 8420,
        confidence: 0.94,
        needsReview: true,
        fileStored: false,
      });
      const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
        contents: { parts: { text?: string }[] }[];
      };
      expect(requestBody.contents[0].parts[0].text).toContain('billed/consumed energy');
      expect(requestBody.contents[0].parts[0].text).toContain('total amount payable');
    } finally {
      fetchMock.mockRestore();
      env.GEMINI_API_KEY = originalKey;
    }
  });

  it('stores monthly bill summaries privately and rejects duplicate months', async () => {
    const first = await request(app)
      .post('/api/assistant/bills')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ billingMonth: '2026-10', unitsKwh: 248.5, amountInr: 1830 });
    expect(first.status).toBe(201);
    expect(first.body.data.bill).toMatchObject({ billingMonth: '2026-10', unitsKwh: 248.5, amountInr: 1830 });
    expect(first.body.data.pointsEarned).toBe(10);
    expect(await prisma.pointEvent.count({ where: { userId: userA.id, type: 'BILL_SAVED' } })).toBe(1);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userA.id } })).points).toBe(10);

    const duplicate = await request(app)
      .post('/api/assistant/bills')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ billingMonth: '2026-10', unitsKwh: 250, amountInr: 1900 });
    expect(duplicate.status).toBe(409);
    expect(await prisma.pointEvent.count({ where: { userId: userA.id, type: 'BILL_SAVED' } })).toBe(1);

    const secondUserBills = await request(app)
      .get('/api/assistant/bills')
      .set('Authorization', `Bearer ${userB.token}`);
    expect(secondUserBills.status).toBe(200);
    expect(secondUserBills.body.data.bills).toEqual([]);
  });

  it('rejects invalid bill units and month formats', async () => {
    const response = await request(app)
      .post('/api/assistant/bills')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ billingMonth: 'October 2026', unitsKwh: -5, amountInr: 1200 });
    expect(response.status).toBe(400);
  });
});
