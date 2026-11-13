import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { buildApp } from '../app';
import { prisma } from '../lib/prisma';

const app = buildApp();
const EMAIL = 'tester@energiahub.test';
const valid = { name: 'Test User', email: EMAIL, password: 'Passw0rd!1', ward: 'Ward 12', householdSize: 4 };

beforeEach(async () => {
  await prisma.user.deleteMany({ where: { email: { endsWith: '@energiahub.test' } } });
});
afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { endsWith: '@energiahub.test' } } });
  await prisma.$disconnect();
});

describe('health & config', () => {
  it('GET /api/health returns ok in the envelope', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
  });

  it('allows the launcher-selected localhost web port in development', async () => {
    const response = await request(app).get('/api/health').set('Origin', 'http://localhost:3001');
    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:3001');
  });

  it('GET /api/config/public exposes tunables but no secrets', async () => {
    const res = await request(app).get('/api/config/public');
    expect(res.status).toBe(200);
    expect(res.body.data.GRID_EMISSION_FACTOR_KG_PER_KWH).toBe(0.82);
    expect(JSON.stringify(res.body)).not.toMatch(/JWT|DATABASE|KEY/i);
  });

  it('unknown route returns the NOT_FOUND envelope', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false, error: { code: 'NOT_FOUND' } });
  });
});

describe('auth flow', () => {
  it('register -> login -> me works and never leaks passwordHash', async () => {
    const reg = await request(app).post('/api/auth/register').send(valid);
    expect(reg.status).toBe(201);
    expect(reg.body.data.token).toBeTruthy();
    expect(reg.body.data.user.email).toBe(EMAIL);
    expect(reg.body.data.user.passwordHash).toBeUndefined();

    const login = await request(app).post('/api/auth/login').send({ email: EMAIL, password: valid.password });
    expect(login.status).toBe(200);

    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${login.body.data.token}`);
    expect(me.status).toBe(200);
    expect(me.body.data.user.ward).toBe('Ward 12');
    expect(me.body.data.user.householdSize).toBe(4);
  });

  it('lowercases emails so login is case-insensitive', async () => {
    await request(app).post('/api/auth/register').send({ ...valid, email: 'Tester@EnergiaHub.test' });
    const login = await request(app).post('/api/auth/login').send({ email: 'TESTER@energiahub.TEST', password: valid.password });
    expect(login.status).toBe(200);
  });

  it('duplicate email returns 409 CONFLICT', async () => {
    await request(app).post('/api/auth/register').send(valid);
    const dup = await request(app).post('/api/auth/register').send(valid);
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('CONFLICT');
  });

  it('wrong password and unknown email give the same 401 message', async () => {
    await request(app).post('/api/auth/register').send(valid);
    const wrongPw = await request(app).post('/api/auth/login').send({ email: EMAIL, password: 'nope-nope-1' });
    const wrongEmail = await request(app).post('/api/auth/login').send({ email: 'ghost@energiahub.test', password: 'nope-nope-1' });
    expect(wrongPw.status).toBe(401);
    expect(wrongEmail.status).toBe(401);
    expect(wrongPw.body.error.message).toBe(wrongEmail.body.error.message);
  });

  it('validation errors use the standard shape', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'A', email: 'bad', password: '123' });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(res.body.error.details)).toBe(true);
  });

  it('malformed JSON returns 400 VALIDATION_ERROR (no stack trace)', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{bad json');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(JSON.stringify(res.body)).not.toMatch(/at .*\(/);
  });

  it('/me requires a valid token', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Authorization', 'Bearer garbage')).status).toBe(401);
  });

  it('PATCH /me updates profile fields', async () => {
    const reg = await request(app).post('/api/auth/register').send(valid);
    const res = await request(app)
      .patch('/api/auth/me')
      .set('Authorization', `Bearer ${reg.body.data.token}`)
      .send({ ward: 'Ward 15', householdSize: 5 });
    expect(res.status).toBe(200);
    expect(res.body.data.user.ward).toBe('Ward 15');
    expect(res.body.data.user.householdSize).toBe(5);
  });
});
