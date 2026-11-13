import bcrypt from 'bcryptjs';
import { prisma } from '../src/lib/prisma';
import { awardMonthlySavers } from '../src/services/gamification';

const DEMO_USERS = [
  'Aarav Mehta', 'Ananya Rao', 'Ishaan Shah', 'Diya Nair', 'Kabir Das', 'Meera Iyer',
  'Vivaan Patel', 'Saanvi Gupta', 'Arjun Menon', 'Kiara Joshi', 'Reyansh Kumar',
  'Aadhya Reddy', 'Advik Bose', 'Myra Kulkarni', 'Rohan Shetty', 'Tara Kapoor',
  'Dhruv Sinha', 'Ira Chawla', 'Neel Verma', 'Avni Pillai', 'Kian Thomas',
  'Sara Fernandes', 'Yuvaan Jain', 'Nila Banerjee',
];
const WARDS = ['Ward 12', 'Ward 15', 'Ward 21'];

async function seedBaseUsers() {
  const admin = await prisma.user.upsert({
    where: { email: 'admin@energiahub.test' },
    update: {},
    create: {
      email: 'admin@energiahub.test',
      name: 'Admin User',
      passwordHash: await bcrypt.hash('Admin@123', 10),
      role: 'ADMIN',
      ward: 'Ward 12',
    },
  });
  const demo = await prisma.user.upsert({
    where: { email: 'demo@energiahub.test' },
    update: {},
    create: {
      email: 'demo@energiahub.test',
      name: 'Demo User',
      passwordHash: await bcrypt.hash('Demo@1234', 10),
      ward: 'Ward 12',
      householdSize: 4,
    },
  });
  return { admin, demo };
}

function mondayStart(now: Date) {
  const local = new Date(now.getTime() + 330 * 60_000);
  local.setUTCHours(0, 0, 0, 0);
  local.setUTCDate(local.getUTCDate() - ((local.getUTCDay() + 6) % 7));
  return new Date(local.getTime() - 330 * 60_000);
}

async function seedReadings(userId: string, userIndex: number) {
  const thisMonday = mondayStart(new Date());
  const baseDailyKwh = userIndex === 0 ? 14 : 2 + ((userIndex * 7) % 13);
  const weeklyTrend = userIndex === 0 ? 0.035 : 0.008 + ((userIndex * 3) % 5) * 0.004;
  let cumulative = 850 + userIndex * 37;

  for (let week = 0; week < 14; week += 1) {
    const readAt = new Date(thisMonday.getTime() - (13 - week) * 7 * 86_400_000);
    if (week > 0) {
      const dailyKwh = baseDailyKwh * (1 - weeklyTrend * (week - 1));
      cumulative += dailyKwh * 7;
    }
    const readingId = `seed-reading-${userId}-${week}`;
    await prisma.meterReading.upsert({
      where: { id: readingId },
      update: {},
      create: {
        id: readingId,
        userId,
        readingKwh: Math.round(cumulative * 10) / 10,
        readAt,
        isBaseline: week === 0,
      },
    });
    await seedPoints(userId, `seed-point-${userId}-${week}`, 'READING', 10, { readingId, seeded: true }, readAt);
  }

  await seedPoints(userId, `seed-streak-${userId}`, 'STREAK_4', 50);
  await prisma.badge.upsert({
    where: { userId_code_period: { userId, code: 'FIRST_READING', period: '' } },
    update: {},
    create: { userId, code: 'FIRST_READING' },
  });
  await prisma.badge.upsert({
    where: { userId_code_period: { userId, code: 'STREAK_4', period: '' } },
    update: {},
    create: { userId, code: 'STREAK_4' },
  });
}

async function seedPoints(userId: string, id: string, type: string, points: number, meta?: unknown, createdAt?: Date) {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.pointEvent.findUnique({ where: { id }, select: { id: true } });
    if (existing) return;
    await tx.pointEvent.create({
      data: {
        id,
        userId,
        type,
        points,
        ...(meta === undefined ? {} : { meta: JSON.stringify(meta) }),
        ...(createdAt ? { createdAt } : {}),
      },
    });
    await tx.user.update({ where: { id: userId }, data: { points: { increment: points } } });
  });
}

async function main() {
  const { admin, demo } = await seedBaseUsers();
  const demoUsers = [demo];
  for (let index = 0; index < DEMO_USERS.length; index += 1) {
    const name = DEMO_USERS[index];
    const email = `neighbor${String(index + 1).padStart(2, '0')}@energiahub.test`;
    const user = await prisma.user.upsert({
      where: { email },
      update: { name, ward: WARDS[index % WARDS.length], householdSize: 2 + (index % 5) },
      create: {
        email,
        name,
        passwordHash: await bcrypt.hash('Demo@1234', 10),
        ward: WARDS[index % WARDS.length],
        householdSize: 2 + (index % 5),
      },
    });
    demoUsers.push(user);
  }
  for (let index = 0; index < demoUsers.length; index += 1) {
    await seedReadings(demoUsers[index].id, index);
  }
  const localToday = new Date(Date.now() + 330 * 60_000);
  const month = new Date(Date.UTC(localToday.getUTCFullYear(), localToday.getUTCMonth() - 1, 1));
  const period = `${month.getUTCFullYear()}-${String(month.getUTCMonth() + 1).padStart(2, '0')}`;
  const saverId = await awardMonthlySavers(prisma, period);
  console.log(`Seeded ${admin.email} (Admin@123), ${demo.email} (Demo@1234), and ${DEMO_USERS.length} neighborhood accounts with 14 weeks of readings.`);
  console.log(`Monthly energy saver: ${saverId ?? 'no positive reduction this period'}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
