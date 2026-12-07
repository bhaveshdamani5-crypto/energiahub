import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { buildApp } from '../app';
import { prisma } from '../lib/prisma';

const app = buildApp();

describe('retired community map routes', () => {
  it('does not expose map or installation APIs', async () => {
    const map = await request(app).get('/api/vpp/live');
    const installations = await request(app).get('/api/installations/mine');
    const installationTables = await prisma.$queryRaw<Array<{ name: string }>>`
      SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'Installation'
    `;

    expect(map.status).toBe(404);
    expect(installations.status).toBe(404);
    expect(installationTables).toHaveLength(0);
  });
});
