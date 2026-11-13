import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { buildApp } from '../app';
import { prisma } from '../lib/prisma';

const app = buildApp();
const password = 'Passw0rd!1';
let userA: { id: string; token: string };
let userB: { id: string; token: string };

async function register(email: string, name: string) {
  const response = await request(app).post('/api/auth/register').send({
    name,
    email,
    password,
    ward: 'Ward 12',
    householdSize: 4,
  });
  return { id: response.body.data.user.id as string, token: response.body.data.token as string };
}

async function addReading(token: string, readingKwh: number, readAt = new Date()) {
  return request(app).post('/api/readings').set('Authorization', `Bearer ${token}`).send({ readingKwh, readAt: readAt.toISOString() });
}

beforeEach(async () => {
  await prisma.user.deleteMany({ where: { email: { endsWith: '@energiahub.test' } } });
  userA = await register('dashboard-a@energiahub.test', 'Dashboard User');
  userB = await register('dashboard-b@energiahub.test', 'Another User');
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { endsWith: '@energiahub.test' } } });
  await prisma.$disconnect();
});

describe('readings and dashboard API', () => {
  it('accepts a baseline, rejects a lower reading unless reset is confirmed', async () => {
    const baselineAt = new Date(Date.now() - 20_000);
    const baseline = await addReading(userA.token, 1200, baselineAt);
    expect(baseline.status).toBe(201);
    expect(baseline.body.data.reading.isBaseline).toBe(true);

    const lower = await addReading(userA.token, 20, new Date(Date.now() - 10_000));
    expect(lower.status).toBe(409);
    expect(lower.body.error.message).toMatch(/New meter \/ reset/);
    const reset = await request(app)
      .post('/api/readings')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ readingKwh: 20, readAt: new Date(Date.now() - 5000).toISOString(), isBaseline: true });
    expect(reset.status).toBe(201);
    expect(reset.body.data.reading.isBaseline).toBe(true);
  });

  it('does not award reading points twice on the same local calendar day', async () => {
    const firstAt = new Date(Date.now() - 10_000);
    const first = await addReading(userA.token, 1000, firstAt);
    const second = await addReading(userA.token, 1001, new Date(firstAt.getTime() + 1000));
    expect(first.body.data.pointsEarned).toBe(10);
    expect(second.body.data.pointsEarned).toBe(0);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userA.id } });
    expect(user.points).toBe(10);
  });

  it('returns an empty-state summary without NaN values for a new account', async () => {
    const response = await request(app).get('/api/dashboard/summary').set('Authorization', `Bearer ${userA.token}`);
    expect(response.status).toBe(200);
    expect(response.body.data.hasData).toBe(false);
    expect(response.body.data.thisMonth).toMatchObject({ kwh: 0, costInr: 0, projectedMonthCostInr: 0, co2Kg: 0 });
    expect(response.body.data.peers.scope).toBe('none');
    expect(JSON.stringify(response.body)).not.toMatch(/NaN|Infinity/);
  });

  it('prevents a user from deleting another user’s reading', async () => {
    const created = await addReading(userA.token, 1000);
    const readingId = created.body.data.reading.id;
    const denied = await request(app).delete(`/api/readings/${readingId}`).set('Authorization', `Bearer ${userB.token}`);
    expect(denied.status).toBe(404);
    expect(await prisma.meterReading.count({ where: { id: readingId } })).toBe(1);
  });

  it('returns a privacy-safe leaderboard with the current user highlighted', async () => {
    await addReading(userA.token, 1000);
    const response = await request(app).get('/api/leaderboard?scope=ward').set('Authorization', `Bearer ${userA.token}`);
    expect(response.status).toBe(200);
    expect(response.body.data.leaderboard.some((row: { isMe: boolean }) => row.isMe)).toBe(true);
    expect(JSON.stringify(response.body)).not.toContain('dashboard-a@energiahub.test');
  });

  it('falls back from too few ward peers to qualified city peers', async () => {
    const now = Date.now();
    await addReading(userA.token, 1000, new Date(now - 20 * 86_400_000));
    await addReading(userA.token, 1200, new Date(now - 10 * 86_400_000));
    for (let index = 0; index < 3; index += 1) {
      const peer = await register(`city-peer-${index}@energiahub.test`, `City Peer ${index}`);
      await prisma.user.update({ where: { id: peer.id }, data: { ward: 'Ward 15' } });
      await addReading(peer.token, 1000, new Date(now - 20 * 86_400_000));
      await addReading(peer.token, 1140, new Date(now - 10 * 86_400_000));
    }

    const response = await request(app).get('/api/dashboard/summary').set('Authorization', `Bearer ${userA.token}`);
    expect(response.status).toBe(200);
    expect(response.body.data.peers.scope).toBe('city');
    expect(response.body.data.peers.sampleSize).toBe(3);
  });
});
