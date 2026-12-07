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

  const streakAwardAt = new Date(thisMonday.getTime() - 10 * 7 * 86_400_000);
  const streakEventId = `seed-streak-${userId}`;
  await seedPoints(userId, streakEventId, 'STREAK_4', 50, undefined, streakAwardAt);
  await prisma.pointEvent.updateMany({
    where: { id: streakEventId, userId, type: 'STREAK_4' },
    data: { createdAt: streakAwardAt },
  });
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

async function seedAwarenessQuizzes() {
  const questionsByLocale = {
    en: {
      title: 'Clean Energy Basics',
      description: 'Learn how renewable electricity and rooftop solar work.',
      questions: [
        { prompt: 'Which source is renewable?', options: ['Coal', 'Sunlight', 'Diesel'], answerIndex: 1, explanation: 'Sunlight is naturally replenished and does not run out on human timescales.' },
        { prompt: 'What does a rooftop solar panel produce?', options: ['Electricity from sunlight', 'Petrol', 'Natural gas'], answerIndex: 0, explanation: 'Photovoltaic cells convert sunlight directly into electricity.' },
        { prompt: 'What can reduce solar output on a roof?', options: ['Shade from trees', 'A clean inverter', 'A sunny day'], answerIndex: 0, explanation: 'Shade blocks sunlight and can reduce panel generation.' },
        { prompt: 'When is electricity use usually measured?', options: ['Kilowatt-hours (kWh)', 'Kilometres', 'Litres'], answerIndex: 0, explanation: 'A kilowatt-hour measures energy used over time.' },
        { prompt: 'Which action can lower household electricity use?', options: ['Leaving lights on', 'Switching off unused appliances', 'Opening the refrigerator often'], answerIndex: 1, explanation: 'Turning off devices when not needed reduces avoidable consumption.' },
      ],
    },
    hi: {
      title: 'स्वच्छ ऊर्जा की मूल बातें',
      description: 'नवीकरणीय बिजली और छत पर सौर ऊर्जा के बारे में जानें।',
      questions: [
        { prompt: 'कौन सा ऊर्जा स्रोत नवीकरणीय है?', options: ['कोयला', 'सूर्य का प्रकाश', 'डीज़ल'], answerIndex: 1, explanation: 'सूर्य का प्रकाश प्राकृतिक रूप से मिलता रहता है।' },
        { prompt: 'छत का सौर पैनल क्या बनाता है?', options: ['सूर्य के प्रकाश से बिजली', 'पेट्रोल', 'प्राकृतिक गैस'], answerIndex: 0, explanation: 'फोटोवोल्टाइक सेल सूर्य के प्रकाश को बिजली में बदलते हैं।' },
        { prompt: 'छत पर सौर बिजली किससे कम हो सकती है?', options: ['पेड़ों की छाया', 'साफ इन्वर्टर', 'धूप वाला दिन'], answerIndex: 0, explanation: 'छाया पैनल तक पहुंचने वाले प्रकाश को कम करती है।' },
        { prompt: 'बिजली की खपत आमतौर पर किसमें मापी जाती है?', options: ['किलोवाट-घंटा (kWh)', 'किलोमीटर', 'लीटर'], answerIndex: 0, explanation: 'किलोवाट-घंटा समय के साथ उपयोग हुई ऊर्जा की इकाई है।' },
        { prompt: 'घर में बिजली बचाने का कौन सा तरीका उपयोगी है?', options: ['लाइट चालू छोड़ना', 'उपयोग न होने पर उपकरण बंद करना', 'फ्रिज बार-बार खोलना'], answerIndex: 1, explanation: 'जरूरत न होने पर उपकरण बंद करने से खपत घटती है।' },
      ],
    },
    kn: {
      title: 'ಶುದ್ಧ ಇಂಧನದ ಮೂಲಭೂತಗಳು',
      description: 'ನವೀಕರಿಸಬಹುದಾದ ವಿದ್ಯುತ್ ಮತ್ತು ಮನೆಮೇಲಿನ ಸೌರಶಕ್ತಿಯ ಬಗ್ಗೆ ತಿಳಿಯಿರಿ.',
      questions: [
        { prompt: 'ಯಾವುದು ನವೀಕರಿಸಬಹುದಾದ ಇಂಧನ ಮೂಲ?', options: ['ಕಲ್ಲಿದ್ದಲು', 'ಸೂರ್ಯನ ಬೆಳಕು', 'ಡೀಸೆಲ್'], answerIndex: 1, explanation: 'ಸೂರ್ಯನ ಬೆಳಕು ನಿರಂತರವಾಗಿ ದೊರೆಯುವ ನೈಸರ್ಗಿಕ ಮೂಲವಾಗಿದೆ.' },
        { prompt: 'ಮನೆಯ ಮೇಲಿನ ಸೌರ ಫಲಕ ಏನನ್ನು ಉತ್ಪಾದಿಸುತ್ತದೆ?', options: ['ಸೂರ್ಯನ ಬೆಳಕಿನಿಂದ ವಿದ್ಯುತ್', 'ಪೆಟ್ರೋಲ್', 'ನೈಸರ್ಗಿಕ ಅನಿಲ'], answerIndex: 0, explanation: 'ಫೋಟೋವೋಲ್ಟಾಯಿಕ್ ಕೋಶಗಳು ಬೆಳಕನ್ನು ನೇರವಾಗಿ ವಿದ್ಯುತ್ ಆಗಿ ಪರಿವರ್ತಿಸುತ್ತವೆ.' },
        { prompt: 'ಸೌರ ವಿದ್ಯುತ್ ಉತ್ಪಾದನೆ ಯಾವುದರಿಂದ ಕಡಿಮೆಯಾಗಬಹುದು?', options: ['ಮರಗಳ ನೆರಳು', 'ಸ್ವಚ್ಛ ಇನ್‌ವರ್ಟರ್', 'ಬಿಸಿಲಿನ ದಿನ'], answerIndex: 0, explanation: 'ನೆರಳು ಫಲಕಗಳಿಗೆ ತಲುಪುವ ಸೂರ್ಯನ ಬೆಳಕನ್ನು ಕಡಿಮೆ ಮಾಡುತ್ತದೆ.' },
        { prompt: 'ವಿದ್ಯುತ್ ಬಳಕೆಯನ್ನು ಸಾಮಾನ್ಯವಾಗಿ ಯಾವುದರಲ್ಲಿ ಅಳೆಯುತ್ತಾರೆ?', options: ['ಕಿಲೋವಾಟ್-ಗಂಟೆ (kWh)', 'ಕಿಲೋಮೀಟರ್', 'ಲೀಟರ್'], answerIndex: 0, explanation: 'ಕಿಲೋವಾಟ್-ಗಂಟೆ ಒಂದು ಅವಧಿಯಲ್ಲಿನ ಶಕ್ತಿಯ ಬಳಕೆಯನ್ನು ಅಳೆಯುತ್ತದೆ.' },
        { prompt: 'ಮನೆಯ ವಿದ್ಯುತ್ ಬಳಕೆಯನ್ನು ಕಡಿಮೆ ಮಾಡಲು ಯಾವುದು ಸಹಾಯ ಮಾಡುತ್ತದೆ?', options: ['ದೀಪಗಳನ್ನು ಆನ್ ಇಡುವುದು', 'ಬಳಸದ ಸಾಧನಗಳನ್ನು ಆಫ್ ಮಾಡುವುದು', 'ಫ್ರಿಜ್ ಅನ್ನು ಪದೇಪದೇ ತೆರೆಯುವುದು'], answerIndex: 1, explanation: 'ಬಳಕೆಯಿಲ್ಲದ ಸಾಧನಗಳನ್ನು ಆಫ್ ಮಾಡಿದರೆ ಅನಗತ್ಯ ವಿದ್ಯುತ್ ಬಳಕೆ ಕಡಿಮೆಯಾಗುತ್ತದೆ.' },
      ],
    },
  };
  for (const [locale, quiz] of Object.entries(questionsByLocale)) {
    await prisma.quiz.upsert({
      where: { slug: `clean-energy-basics-${locale}` },
      update: {},
      create: {
        slug: `clean-energy-basics-${locale}`,
        title: quiz.title,
        description: quiz.description,
        locale,
        category: 'Energy literacy',
        questions: JSON.stringify(quiz.questions),
      },
    });
  }
  return Object.keys(questionsByLocale).length;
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
  const quizCount = await seedAwarenessQuizzes();
  const localToday = new Date(Date.now() + 330 * 60_000);
  const month = new Date(Date.UTC(localToday.getUTCFullYear(), localToday.getUTCMonth() - 1, 1));
  const period = `${month.getUTCFullYear()}-${String(month.getUTCMonth() + 1).padStart(2, '0')}`;
  const saverId = await awardMonthlySavers(prisma, period);
  console.log(`Seeded ${admin.email} (Admin@123), ${demo.email} (Demo@1234), and ${DEMO_USERS.length} neighborhood accounts with 14 weeks of readings.`);
  console.log(`Seeded ${quizCount} clean-energy quizzes in English, Hindi, and Kannada.`);
  console.log(`Monthly energy saver: ${saverId ?? 'no positive reduction this period'}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
