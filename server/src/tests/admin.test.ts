import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { buildApp } from '../app';
import { prisma } from '../lib/prisma';
import { signToken } from '../middleware/auth';

const app = buildApp();
const password = 'Passw0rd!1';
let adminId = '';
let adminToken = '';
let userId = '';
let userToken = '';

async function register(email: string, name: string) {
  const response = await request(app).post('/api/auth/register').send({ name, email, password });
  return { id: response.body.data.user.id as string, token: response.body.data.token as string };
}

beforeEach(async () => {
  await prisma.installerProfile.deleteMany({ where: { name: 'Admin Test Installer' } });
  await prisma.quiz.deleteMany({ where: { slug: 'admin-test-quiz' } });
  await prisma.user.deleteMany({ where: { email: { endsWith: '@admin-test.invalid' } } });
  const admin = await register('admin@admin-test.invalid', 'Admin Tester');
  const user = await register('user@admin-test.invalid', 'Regular Tester');
  adminId = admin.id;
  adminToken = signToken({ id: admin.id, role: 'ADMIN' });
  userId = user.id;
  userToken = user.token;
});

afterAll(async () => {
  await prisma.installerProfile.deleteMany({ where: { name: 'Admin Test Installer' } });
  await prisma.quiz.deleteMany({ where: { slug: 'admin-test-quiz' } });
  await prisma.user.deleteMany({ where: { email: { endsWith: '@admin-test.invalid' } } });
  await prisma.$disconnect();
});

describe('admin API', () => {
  it('protects analytics and user management from non-admins', async () => {
    const denied = await request(app).get('/api/admin/overview').set('Authorization', `Bearer ${userToken}`);
    expect(denied.status).toBe(403);

    const overview = await request(app).get('/api/admin/overview').set('Authorization', `Bearer ${adminToken}`);
    expect(overview.status).toBe(200);
    expect(overview.body.data.totals).toHaveProperty('users');
    const users = await request(app).get('/api/admin/users?q=Regular').set('Authorization', `Bearer ${adminToken}`);
    expect(users.status).toBe(200);
    expect(users.body.data.users[0]).toMatchObject({ id: userId, email: 'user@admin-test.invalid' });
  });

  it('prevents self-demotion and allows administrative content management', async () => {
    const demoteSelf = await request(app)
      .patch(`/api/admin/users/${adminId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'USER' });
    expect(demoteSelf.status).toBe(409);

    const updateUser = await request(app)
      .patch(`/api/admin/users/${userId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'ADMIN', ward: 'Ward 15' });
    expect(updateUser.status).toBe(200);
    expect(updateUser.body.data.user).toMatchObject({ role: 'ADMIN', ward: 'Ward 15' });

    const invalidQuiz = await request(app)
      .post('/api/admin/quizzes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ slug: 'bad slug', title: 'Bad', description: 'Not a valid quiz description.', category: 'Energy', questions: [] });
    expect(invalidQuiz.status).toBe(400);

    const quiz = await request(app)
      .post('/api/admin/quizzes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        slug: 'admin-test-quiz',
        title: 'Admin Quiz',
        description: 'A quiz created by an administrator.',
        locale: 'en',
        category: 'Energy',
        questions: [{ prompt: 'Choose the renewable source?', options: ['Coal', 'Sun'], answerIndex: 1, explanation: 'Sunlight is renewable.' }],
      });
    expect(quiz.status).toBe(201);
    const installer = await request(app)
      .post('/api/admin/installers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Admin Test Installer',
        description: 'An administrator-managed solar installer listing.',
        city: 'Bengaluru',
        wards: ['Ward 12'],
        services: ['Rooftop solar'],
        verified: true,
        active: true,
      });
    expect(installer.status).toBe(201);
    expect(installer.body.data.installer).toMatchObject({ name: 'Admin Test Installer', verified: true });
  });
});
