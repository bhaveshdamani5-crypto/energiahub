import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { buildApp } from '../app';
import { prisma } from '../lib/prisma';
import { buildGridQuestMission } from '../lib/gridQuest';

const app = buildApp();
const password = 'Passw0rd!1';
let token = '';

async function register(email: string) {
  const response = await request(app).post('/api/auth/register').send({ name: 'Quiz Learner', email, password });
  return response.body.data.token as string;
}

beforeEach(async () => {
  await prisma.quiz.deleteMany({ where: { slug: { startsWith: 'test-quiz-' } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: '@awareness-test.invalid' } } });
  await prisma.quiz.create({
    data: {
      slug: 'test-quiz-en',
      title: 'Test Quiz',
      description: 'A focused quiz for API tests.',
      locale: 'en',
      category: 'Energy',
      questions: JSON.stringify([
        { prompt: 'Question one?', options: ['Correct', 'Wrong'], answerIndex: 0, explanation: 'First explanation.' },
        { prompt: 'Question two?', options: ['Wrong', 'Correct'], answerIndex: 1, explanation: 'Second explanation.' },
      ]),
    },
  });
  token = await register('learner@awareness-test.invalid');
});

afterAll(async () => {
  await prisma.quiz.deleteMany({ where: { slug: { startsWith: 'test-quiz-' } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: '@awareness-test.invalid' } } });
  await prisma.$disconnect();
});

describe('awareness quiz API', () => {
  it('lists translated quiz metadata without exposing answer keys', async () => {
    const list = await request(app).get('/api/awareness/quizzes?locale=en');
    expect(list.status).toBe(200);
    expect(list.body.data.quizzes[0]).toMatchObject({ slug: 'test-quiz-en', questionCount: 2 });
    const quiz = await request(app).get('/api/awareness/quizzes/test-quiz-en');
    expect(quiz.status).toBe(200);
    expect(quiz.body.data.quiz.questions[0]).toEqual({ prompt: 'Question one?', options: ['Correct', 'Wrong'] });
    expect(JSON.stringify(quiz.body)).not.toContain('answerIndex');
  });

  it('grades attempts on the server and awards quiz XP only once', async () => {
    const unauthorized = await request(app).post('/api/awareness/quizzes/test-quiz-en/attempt').send({ answers: [0, 1] });
    expect(unauthorized.status).toBe(401);
    const first = await request(app)
      .post('/api/awareness/quizzes/test-quiz-en/attempt')
      .set('Authorization', `Bearer ${token}`)
      .send({ answers: [0, 1] });
    expect(first.status).toBe(201);
    expect(first.body.data).toMatchObject({
      attempt: { correctCount: 2, totalCount: 2, scorePct: 100 },
      pointsEarned: 20,
      certificateEligible: true,
    });

    const second = await request(app)
      .post('/api/awareness/quizzes/test-quiz-en/attempt')
      .set('Authorization', `Bearer ${token}`)
      .send({ answers: [0, 0] });
    expect(second.status).toBe(201);
    expect(second.body.data).toMatchObject({
      attempt: { correctCount: 1, scorePct: 50 },
      pointsEarned: 0,
      certificateEligible: false,
    });
    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'learner@awareness-test.invalid' } });
    expect(user.points).toBe(20);
    expect(await prisma.quizAttempt.count({ where: { userId: user.id } })).toBe(2);
  });

  it('rejects missing or out-of-range answers', async () => {
    const short = await request(app)
      .post('/api/awareness/quizzes/test-quiz-en/attempt')
      .set('Authorization', `Bearer ${token}`)
      .send({ answers: [0] });
    expect(short.status).toBe(400);
    const invalid = await request(app)
      .post('/api/awareness/quizzes/test-quiz-en/attempt')
      .set('Authorization', `Bearer ${token}`)
      .send({ answers: [0, 5] });
    expect(invalid.status).toBe(400);
  });
});

describe('GridQuest API', () => {
  it('serves the same daily mission without exposing the answer key', async () => {
    const first = await request(app).get('/api/awareness/gridquest/today');
    const second = await request(app).get('/api/awareness/gridquest/today');

    expect(first.status).toBe(200);
    expect(first.body.data.mission).toEqual(second.body.data.mission);
    expect(first.body.data.mission.steps).toHaveLength(4);
    expect(JSON.stringify(first.body)).not.toContain('answerIndex');
  });

  it('awards daily mission XP once and updates the daily streak', async () => {
    const mission = buildGridQuestMission();
    const choices = mission.steps.map((step) => step.answerIndex);
    const submit = () => request(app)
      .post('/api/awareness/gridquest/attempt')
      .set('Authorization', `Bearer ${token}`)
      .send({ missionId: mission.id, choices });

    const first = await submit();
    expect(first.status).toBe(201);
    expect(first.body.data).toMatchObject({
      correctCount: 4,
      totalCount: 4,
      scorePct: 100,
      pointsEarned: 30,
      alreadyCompleted: false,
    });

    const second = await submit();
    expect(second.status).toBe(201);
    expect(second.body.data).toMatchObject({ pointsEarned: 0, alreadyCompleted: true });

    const progress = await request(app)
      .get('/api/awareness/gridquest/progress')
      .set('Authorization', `Bearer ${token}`);
    expect(progress.body.data).toMatchObject({ todayCompleted: true, todayScorePct: 100, currentStreak: 1, bestStreak: 1 });
    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'learner@awareness-test.invalid' } });
    expect(user.points).toBe(30);
    expect(await prisma.pointEvent.count({ where: { userId: user.id, type: 'GRIDQUEST_DAILY' } })).toBe(1);
  });

  it('shows the signed-in player by name before they have a leaderboard score', async () => {
    const leaderboard = await request(app)
      .get('/api/awareness/gridquest/leaderboard?period=daily')
      .set('Authorization', `Bearer ${token}`);

    expect(leaderboard.status).toBe(200);
    expect(leaderboard.body.data).toMatchObject({
      leaderboard: [],
      myName: 'Quiz L.',
      myRank: null,
      myPoints: 0,
    });
  });

  it('includes the signed-in player in the leaderboard when ranked below the top ten', async () => {
    const currentUser = await prisma.user.findUniqueOrThrow({ where: { email: 'learner@awareness-test.invalid' } });
    const missionDate = buildGridQuestMission().date;
    const competitors = await Promise.all(Array.from({ length: 10 }, (_, index) => prisma.user.create({
      data: {
        email: `ranked-player-${index}@awareness-test.invalid`,
        name: `Ranked Player ${index}`,
        passwordHash: 'test-hash',
      },
    })));
    await prisma.pointEvent.createMany({
      data: [
        ...competitors.map((user, index) => ({
          userId: user.id,
          type: 'GRIDQUEST_DAILY',
          points: 100 - index,
          meta: JSON.stringify({ date: missionDate, missionId: 'test-mission', scorePct: 100 }),
        })),
        {
          userId: currentUser.id,
          type: 'GRIDQUEST_DAILY',
          points: 1,
          meta: JSON.stringify({ date: missionDate, missionId: 'test-mission', scorePct: 25 }),
        },
      ],
    });

    const leaderboard = await request(app)
      .get('/api/awareness/gridquest/leaderboard?period=daily')
      .set('Authorization', `Bearer ${token}`);

    expect(leaderboard.status).toBe(200);
    expect(leaderboard.body.data).toMatchObject({
      myName: 'Quiz L.',
      myRank: 11,
      myPoints: 1,
    });
    expect(leaderboard.body.data.leaderboard).toHaveLength(11);
    expect(leaderboard.body.data.leaderboard[10]).toMatchObject({
      rank: 11,
      name: 'Quiz L.',
      points: 1,
      isMe: true,
    });
  });

  it('records module passport stamps and includes players in the daily leaderboard', async () => {
    const mission = buildGridQuestMission();
    await request(app)
      .post('/api/awareness/gridquest/visit')
      .set('Authorization', `Bearer ${token}`)
      .send({ module: 'solar' })
      .expect(200);
    await request(app)
      .post('/api/awareness/gridquest/attempt')
      .set('Authorization', `Bearer ${token}`)
      .send({ missionId: mission.id, choices: mission.steps.map((step) => step.answerIndex) })
      .expect(201);

    const progress = await request(app)
      .get('/api/awareness/gridquest/progress')
      .set('Authorization', `Bearer ${token}`);
    expect(progress.body.data.moduleStamps).toContain('solar');

    const leaderboard = await request(app)
      .get('/api/awareness/gridquest/leaderboard?period=daily')
      .set('Authorization', `Bearer ${token}`);
    expect(leaderboard.body.data.leaderboard[0]).toMatchObject({
      name: 'Quiz L.',
      points: 30,
      isMe: true,
    });
    expect(leaderboard.body.data).toMatchObject({ myName: 'Quiz L.', myRank: 1, myPoints: 30 });

    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'learner@awareness-test.invalid' } });
    await prisma.pointEvent.create({
      data: {
        id: `gridquest-legacy-${user.id}`,
        userId: user.id,
        type: 'GRIDQUEST_DAILY',
        points: 5,
        meta: JSON.stringify({ date: '2020-01-01', missionId: 'legacy' }),
      },
    });
    const allTime = await request(app)
      .get('/api/awareness/gridquest/leaderboard?period=alltime')
      .set('Authorization', `Bearer ${token}`);
    expect(allTime.status).toBe(200);
    expect(allTime.body.data).toMatchObject({
      leaderboard: [{ name: 'Quiz L.', points: 35, isMe: true }],
      myRank: 1,
      myPoints: 35,
    });
  });

  it('serves static localized Energy Guide hints without calling an LLM', async () => {
    const mission = buildGridQuestMission();
    const english = await request(app)
      .post('/api/awareness/gridquest/hint')
      .set('Authorization', `Bearer ${token}`)
      .send({ missionId: mission.id, stepIndex: 0, locale: 'en' });
    const hindi = await request(app)
      .post('/api/awareness/gridquest/hint')
      .set('Authorization', `Bearer ${token}`)
      .send({ missionId: mission.id, stepIndex: 0, locale: 'hi' });

    expect(english.status).toBe(200);
    expect(english.body.data).toEqual({ hint: mission.steps[0].hint, source: 'guide' });
    expect(hindi.status).toBe(200);
    expect(hindi.body.data.hint).toContain('सटीक स्थान');
  });
});
