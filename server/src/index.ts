import { buildApp } from './app';
import { env } from './config/env';
import { prisma } from './lib/prisma';

const app = buildApp();
const server = app.listen(env.PORT, () => {
  console.log(`EnergiaHub API listening on http://localhost:${env.PORT}`);
});

const shutdown = async () => {
  server.close();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
