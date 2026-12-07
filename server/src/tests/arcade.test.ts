import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { buildApp } from '../app';
import { prisma } from '../lib/prisma';
import { generatePairs } from '../lib/games/showdown';
import { getWattleWord, wattleDayNumber, WATTLE_WORDS } from '../lib/games/wattleWords';
import { localDateKey } from '../lib/gridQuest';

const app = buildApp();
const password = 'Passw0rd!1';
const email = 'player@arcade-test.invalid';
const peerEmail = 'peer@arcade-test.invalid';
const demoEmail = 'neighbor01@energiahub.test';
let token = '';

async function register(userEmail = email, name = 'Arcade Player') {
  const response = await request(app).post('/api/auth/register').send({ name, email: userEmail, password });
  return response.body.data.token as string;
}

beforeEach(async () => {
  await prisma.user.deleteMany({ where: { email: { in: [email, peerEmail, demoEmail] } } });
  token = await register();
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { in: [email, peerEmail, demoEmail] } } });
  await prisma.$disconnect();
});

const auth = () => ({ Authorization: `Bearer ${token}` });

describe('Watt-le API', () => {
  it('unlocks a fresh daily game after the next IST midnight', async () => {
    vi.setSystemTime(new Date('2026-12-07T18:25:00.000Z'));
    try {
      const today = await request(app).get('/api/arcade/wattle/today').set(auth()).expect(200);
      expect(today.body.data).toMatchObject({ date: '2026-12-07', status: 'playing' });
      const answer = getWattleWord(wattleDayNumber(today.body.data.date)).word;
      await request(app).post('/api/arcade/wattle/guess').set(auth()).send({ guess: answer }).expect(200);

      vi.setSystemTime(new Date('2026-12-07T18:35:00.000Z'));
      const tomorrow = await request(app).get('/api/arcade/wattle/today').set(auth()).expect(200);
      expect(tomorrow.body.data).toMatchObject({ date: '2026-12-08', status: 'playing', guesses: [] });
    } finally {
      vi.useRealTimers();
    }
  });

  it('hides the answer until a game is complete and awards XP once', async () => {
    const today = await request(app).get('/api/arcade/wattle/today?language=en').set(auth()).expect(200);
    expect(today.body.data).not.toHaveProperty('answer');

    const answer = getWattleWord(wattleDayNumber(today.body.data.date)).word;
    const firstGuess = WATTLE_WORDS.find(({ word }) => word !== answer)!.word;
    const first = await request(app).post('/api/arcade/wattle/guess').set(auth()).send({ guess: firstGuess, language: 'en' }).expect(200);
    expect(first.body.data).not.toHaveProperty('answer');
    expect(first.body.data.status).toBe('playing');

    const solved = await request(app).post('/api/arcade/wattle/guess').set(auth()).send({ guess: answer, language: 'en' }).expect(200);
    expect(solved.body.data).toMatchObject({
      status: 'won',
      answer,
      explanation: expect.any(String),
      tryHref: expect.any(String),
      xpEarned: 30,
      pointsAwarded: 30,
    });

    await request(app).post('/api/arcade/wattle/guess').set(auth()).send({ guess: answer, language: 'en' }).expect(200);
    const streak = await request(app).get('/api/arcade/streak/wattle').set(auth()).expect(200);
    expect(streak.body.data).toEqual({ current: 1, best: 1 });
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.points).toBe(30);
    expect(await prisma.pointEvent.count({ where: { userId: user.id, type: 'WATTLE_DAILY' } })).toBe(1);
  });

  it('rejects words outside the curated allowed-guess list', async () => {
    const response = await request(app).post('/api/arcade/wattle/guess').set(auth()).send({ guess: 'ZZZZZ' });
    expect(response.status).toBe(400);
  });
});

describe('Appliance Showdown API', () => {
  it('does not send round answers before play and grades daily answers server-side', async () => {
    const date = localDateKey(new Date());
    const initial = await request(app).get('/api/arcade/showdown/today').set(auth()).expect(200);
    expect(initial.body.data.rounds).toHaveLength(10);
    expect(JSON.stringify(initial.body.data.rounds)).not.toContain('answerIndex');

    const pairs = generatePairs(date, 10);
    for (let roundIndex = 0; roundIndex < pairs.length; roundIndex += 1) {
      const response = await request(app)
        .post('/api/arcade/showdown/answer')
        .set(auth())
        .send({ roundIndex, choice: pairs[roundIndex].answerIndex })
        .expect(200);
      expect(response.body.data.latestReveal.correct).toBe(true);
      expect(response.body.data.pointsAwarded).toBe(roundIndex === 9 ? 40 : 0);
    }

    const completed = await request(app).get('/api/arcade/showdown/today').set(auth()).expect(200);
    expect(completed.body.data).toMatchObject({ completed: true, correctCount: 10, xpEarned: 40, perfectBonus: 10 });
    expect(completed.body.data.reveals[0].left).toHaveProperty('monthlyKwh');
    const streak = await request(app).get('/api/arcade/streak/showdown').set(auth()).expect(200);
    expect(streak.body.data).toEqual({ current: 1, best: 1 });
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.points).toBe(40);
    expect(await prisma.pointEvent.count({ where: { userId: user.id, type: 'SHOWDOWN_DAILY' } })).toBe(1);
  });

  it('keeps endless practice free of points', async () => {
    const runId = 'c0a80123-0000-4000-8000-000000000001';
    const round = await request(app).get(`/api/arcade/showdown/endless/${runId}/0`).set(auth()).expect(200);
    const choice = await request(app)
      .post(`/api/arcade/showdown/endless/${runId}/0/answer`)
      .set(auth())
      .send({ choice: 0 })
      .expect(200);
    expect(choice.body.data).toHaveProperty('correct');
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.points).toBe(0);
    expect(await prisma.pointEvent.count({ where: { userId: user.id, type: 'SHOWDOWN_DAILY' } })).toBe(0);
    expect(round.body.data.roundIndex).toBe(0);
  });

  it('shows ranked game XP from real city members and excludes seeded demo accounts', async () => {
    await register(peerEmail, 'Local Learner');
    await register(demoEmail, 'Fictional Seed');
    const [me, peer, demo] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { email } }),
      prisma.user.findUniqueOrThrow({ where: { email: peerEmail } }),
      prisma.user.findUniqueOrThrow({ where: { email: demoEmail } }),
    ]);
    await prisma.pointEvent.createMany({
      data: [
        { userId: peer.id, type: 'WATTLE_DAILY', points: 25 },
        { userId: me.id, type: 'WATTLE_DAILY', points: 15 },
        { userId: demo.id, type: 'WATTLE_DAILY', points: 100 },
      ],
    });

    const response = await request(app).get('/api/arcade/leaderboard/wattle').set(auth()).expect(200);
    expect(response.body.data.leaderboard).toEqual([
      { rank: 1, name: 'Local L.', points: 25, isMe: false },
      { rank: 2, name: 'Arcade P.', points: 15, isMe: true },
    ]);
    expect(response.body.data.myStanding).toMatchObject({ name: 'Arcade P.', rank: 2, points: 15, rankedMembers: 2 });
    expect(JSON.stringify(response.body)).not.toContain('Fictional Seed');
  });
});
