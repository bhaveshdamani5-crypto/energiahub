import express from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const mockPrisma = vi.hoisted(() => ({
  notification: {
    findMany: vi.fn(),
    count: vi.fn(),
    findFirst: vi.fn(),
    updateMany: vi.fn(),
  },
}));

vi.mock('../lib/prisma', () => ({ prisma: mockPrisma }));

import notificationsRoutes from '../routes/notifications';
import { signToken } from '../middleware/auth';
import { errorHandler, notFound } from '../middleware/error';

const app = express();
app.use(express.json());
app.use('/api/notifications', notificationsRoutes);
app.use(notFound);
app.use(errorHandler);

const userToken = signToken({ id: 'user-id', role: 'USER' });

beforeEach(() => {
  vi.clearAllMocks();
  mockPrisma.notification.findMany.mockResolvedValue([]);
  mockPrisma.notification.count.mockResolvedValue(0);
  mockPrisma.notification.findFirst.mockResolvedValue({ id: 'notification-id' });
  mockPrisma.notification.updateMany.mockResolvedValue({ count: 1 });
});

describe('in-app notifications API', () => {
  it('requires authentication and lists only the signed-in user’s alerts', async () => {
    const unauthenticated = await request(app).get('/api/notifications');
    expect(unauthenticated.status).toBe(401);

    const response = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${userToken}`);
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({ notifications: [], unreadCount: 0 });
    expect(mockPrisma.notification.findMany.mock.calls[0][0].where.userId).toBe('user-id');
    expect(mockPrisma.notification.count.mock.calls[0][0].where).toEqual({ userId: 'user-id', readAt: null });
  });

  it('marks an owned alert as read and prevents access to another user’s alert', async () => {
    const response = await request(app)
      .patch('/api/notifications/notification-id/read')
      .set('Authorization', `Bearer ${userToken}`)
      .send({});
    expect(response.status).toBe(200);
    expect(response.body.data.read).toBe(true);
    expect(mockPrisma.notification.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: 'notification-id', userId: 'user-id', readAt: null },
    });

    mockPrisma.notification.findFirst.mockResolvedValueOnce(null);
    const forbidden = await request(app)
      .patch('/api/notifications/other-user-alert/read')
      .set('Authorization', `Bearer ${userToken}`)
      .send({});
    expect(forbidden.status).toBe(404);
    expect(mockPrisma.notification.updateMany).toHaveBeenCalledTimes(1);
  });
});
