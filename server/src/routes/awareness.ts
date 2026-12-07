import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { HttpError } from '../lib/httpError';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { awardBadge, awardPoints } from '../services/gamification';
import { isSeedDemoAccount } from '../lib/leaderboard';
import {
  buildGridQuestMission,
  getGridQuestStreak,
  gradeGridQuest,
  localDateKey,
  publicGridQuestMission,
  GridQuestModule,
} from '../lib/gridQuest';

const router = Router();
const localeSchema = z.object({ locale: z.enum(['en', 'hi', 'kn']).default('en') });
const slugSchema = z.object({ slug: z.string().min(1).max(100) });
const attemptBody = z.object({ answers: z.array(z.number().int().min(0).max(9)).min(1).max(20) });
const gridQuestAttemptBody = z.object({
  missionId: z.string().min(1).max(100),
  choices: z.array(z.number().int().min(0).max(3)).length(4),
});
const gridQuestVisitBody = z.object({ module: z.enum(['outages', 'solar', 'marketplace']) });
const gridQuestCoachBody = z.object({
  missionId: z.string().min(1).max(100),
  stepIndex: z.number().int().min(0).max(3),
  locale: z.enum(['en', 'hi', 'kn']).default('en'),
});
const gridQuestLeaderboardQuery = z.object({ period: z.enum(['daily', 'weekly', 'alltime']).default('daily') });
const arcadeEventTypes = ['GRIDQUEST_DAILY'];

const moduleBadges: Record<GridQuestModule, string> = {
  outages: 'GRIDQUEST_MODULE_OUTAGES',
  solar: 'GRIDQUEST_MODULE_SOLAR',
  marketplace: 'GRIDQUEST_MODULE_MARKETPLACE',
};
const localizedHints: Record<'en' | 'hi' | 'kn', Record<GridQuestModule, string>> = {
  en: {
    outages: 'Use a specific location and details someone can verify.',
    solar: 'Apply the usable-roof fraction before estimating capacity.',
    marketplace: 'Compare provider details and terms before making a group decision.',
  },
  hi: {
    outages: 'सटीक स्थान और ऐसी जानकारी दें जिसकी पुष्टि की जा सके।',
    solar: 'क्षमता का अनुमान लगाने से पहले उपयोग योग्य छत का हिस्सा निकालें।',
    marketplace: 'समूह में निर्णय लेने से पहले प्रदाताओं और शर्तों की तुलना करें।',
  },
  kn: {
    outages: 'ನಿಖರ ಸ್ಥಳ ಮತ್ತು ಪರಿಶೀಲಿಸಬಹುದಾದ ಮಾಹಿತಿಯನ್ನು ಬಳಸಿ.',
    solar: 'ಸಾಮರ್ಥ್ಯ ಅಂದಾಜಿಸುವ ಮೊದಲು ಬಳಸಬಹುದಾದ ಮೇಲ್ಛಾವಣಿ ಭಾಗವನ್ನು ಲೆಕ್ಕಿಸಿ.',
    marketplace: 'ಗುಂಪಿನ ನಿರ್ಧಾರಕ್ಕೂ ಮೊದಲು ಪೂರೈಕೆದಾರರು ಮತ್ತು ಷರತ್ತುಗಳನ್ನು ಹೋಲಿಸಿ.',
  },
};

type Question = {
  prompt: string;
  options: string[];
  answerIndex: number;
  explanation: string;
};

function parseQuestions(value: string): Question[] {
  const parsed: unknown = JSON.parse(value);
  if (!Array.isArray(parsed) || parsed.some((question) =>
    typeof question?.prompt !== 'string'
    || !Array.isArray(question.options)
    || !question.options.every((option: unknown) => typeof option === 'string')
    || !Number.isInteger(question.answerIndex)
    || question.answerIndex < 0
    || question.answerIndex >= question.options.length
    || typeof question.explanation !== 'string'
  )) {
    throw new Error('Stored quiz question data is invalid');
  }
  return parsed as Question[];
}

interface GridQuestEventMeta {
  date?: string;
  missionId?: string;
  scorePct?: number;
  correctCount?: number;
  totalCount?: number;
}

function parseGridQuestMeta(meta: string | null, eventId: string): GridQuestEventMeta | null {
  if (!meta) return null;
  try {
    const parsed: unknown = JSON.parse(meta);
    if (typeof parsed !== 'object' || parsed === null || typeof (parsed as GridQuestEventMeta).date !== 'string') return null;
    return parsed as GridQuestEventMeta;
  } catch (error) {
    console.warn(`Could not read GridQuest progress for event ${eventId}.`, error);
    return null;
  }
}

function localDateStart(dateKey: string): Date {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day) - 330 * 60_000);
}

function weekStartDateKey(dateKey: string): string {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

function publicName(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
}

async function getGridQuestEvents(userId: string) {
  const events = await prisma.pointEvent.findMany({
    where: { userId, type: { in: arcadeEventTypes } },
    orderBy: { createdAt: 'desc' },
    select: { id: true, type: true, points: true, meta: true, createdAt: true },
  });
  return events.flatMap((event) => {
    const meta = parseGridQuestMeta(event.meta, event.id);
    return meta?.date ? [{ ...event, date: meta.date, scorePct: meta.scorePct ?? 0 }] : [];
  });
}

router.get('/gridquest/today', (_req, res) => {
  res.json({ success: true, data: { mission: publicGridQuestMission(buildGridQuestMission()) } });
});

router.get('/gridquest/progress', requireAuth, async (req, res, next) => {
  try {
    const [events, badges] = await Promise.all([
      getGridQuestEvents(req.auth!.id),
      prisma.badge.findMany({
        where: { userId: req.auth!.id, code: { startsWith: 'GRIDQUEST_MODULE_' } },
        select: { code: true },
      }),
    ]);
    const mission = buildGridQuestMission();
    const streak = getGridQuestStreak(events.map((event) => event.date), new Date());
    const todayEvent = events.find((event) => event.type === 'GRIDQUEST_DAILY' && event.date === mission.date);
    res.json({
      success: true,
      data: {
        todayCompleted: Boolean(todayEvent),
        todayScorePct: todayEvent?.scorePct ?? null,
        currentStreak: streak.current,
        bestStreak: streak.best,
        moduleStamps: badges.map((badge) => badge.code.replace('GRIDQUEST_MODULE_', '').toLowerCase()),
      },
    });
  } catch (error) {
    next(error);
  }
});

router.post('/gridquest/attempt', requireAuth, validate(gridQuestAttemptBody), async (req, res, next) => {
  try {
    const { missionId, choices } = req.body as z.infer<typeof gridQuestAttemptBody>;
    const mission = buildGridQuestMission();
    if (missionId !== mission.id) throw new HttpError('VALIDATION_ERROR', 'Today’s mission has changed. Reload the page to continue.');
    if (choices.some((choice, index) => choice >= mission.steps[index].options.length)) {
      throw new HttpError('VALIDATION_ERROR', 'Choose one of the options shown for every mission step.');
    }

    const graded = gradeGridQuest(mission, choices);
    const eventId = `gridquest-${req.auth!.id}-${mission.date}`;
    const award = await prisma.$transaction(async (tx) => {
      const previous = await tx.pointEvent.findUnique({ where: { id: eventId }, select: { id: true } });
      if (previous) return { pointsEarned: 0, alreadyCompleted: true };
      const pointsEarned = await awardPoints(
        tx,
        req.auth!.id,
        'GRIDQUEST_DAILY',
        graded.points,
        { date: mission.date, missionId: mission.id, scorePct: graded.scorePct, correctCount: graded.correctCount, totalCount: graded.totalCount },
        eventId,
      );
      return { pointsEarned: pointsEarned ? graded.points : 0, alreadyCompleted: !pointsEarned };
    });

    res.status(201).json({
      success: true,
      data: {
        ...graded,
        pointsEarned: award.pointsEarned,
        alreadyCompleted: award.alreadyCompleted,
        ...(award.alreadyCompleted ? { notice: 'You already earned today’s mission points. You can still review your answers.' } : {}),
      },
    });
  } catch (error) {
    next(error);
  }
});

router.post('/gridquest/visit', requireAuth, validate(gridQuestVisitBody), async (req, res, next) => {
  try {
    const { module } = req.body as z.infer<typeof gridQuestVisitBody>;
    const created = await prisma.$transaction((tx) => awardBadge(tx, req.auth!.id, moduleBadges[module]));
    res.json({ success: true, data: { module, visited: true, alreadyVisited: !created } });
  } catch (error) {
    next(error);
  }
});

router.get('/gridquest/leaderboard', requireAuth, validate(gridQuestLeaderboardQuery, 'query'), async (req, res, next) => {
  try {
    const { period } = req.query as unknown as z.infer<typeof gridQuestLeaderboardQuery>;
    const todayKey = localDateKey(new Date());
    const startKey = period === 'daily' ? todayKey : period === 'weekly' ? weekStartDateKey(todayKey) : null;
    const [events, currentUser] = await Promise.all([
      prisma.pointEvent.findMany({
        where: {
          type: { in: arcadeEventTypes },
          ...(startKey === null ? {} : { createdAt: { gte: localDateStart(startKey) } }),
        },
        include: { user: { select: { id: true, name: true, email: true, ward: true } } },
        orderBy: { points: 'desc' },
      }),
      prisma.user.findUniqueOrThrow({ where: { id: req.auth!.id }, select: { name: true, email: true } }),
    ]);
    const totals = new Map<string, { id: string; name: string; ward: string | null; points: number; activities: number }>();
    for (const event of events) {
      if (isSeedDemoAccount(event.user.email)) continue;
      const meta = parseGridQuestMeta(event.meta, event.id);
      if (!meta?.date || meta.date > todayKey || (startKey !== null && meta.date < startKey)) continue;
      const current = totals.get(event.user.id) ?? {
        id: event.user.id,
        name: event.user.name,
        ward: event.user.ward,
        points: 0,
        activities: 0,
      };
      current.points += event.points;
      current.activities += 1;
      totals.set(current.id, current);
    }
    const ranked = [...totals.values()].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
    const myRank = ranked.findIndex((entry) => entry.id === req.auth!.id);
    const leaderboard = ranked.slice(0, 10).map((entry, index) => ({
      rank: index + 1,
      name: publicName(entry.name),
      ward: entry.ward,
      points: entry.points,
      activities: entry.activities,
      isMe: entry.id === req.auth!.id,
    }));
    if (myRank >= 10) {
      const currentEntry = ranked[myRank];
      leaderboard.push({
        rank: myRank + 1,
        name: publicName(currentEntry.name),
        ward: currentEntry.ward,
        points: currentEntry.points,
        activities: currentEntry.activities,
        isMe: true,
      });
    }
    res.json({
      success: true,
      data: {
        period,
        leaderboard,
        myName: publicName(currentUser.name),
        myRank: myRank >= 0 && !isSeedDemoAccount(currentUser.email) ? myRank + 1 : null,
        myPoints: myRank >= 0 ? ranked[myRank].points : 0,
        isDemoAccount: isSeedDemoAccount(currentUser.email),
      },
    });
  } catch (error) {
    next(error);
  }
});

router.post('/gridquest/hint', requireAuth, validate(gridQuestCoachBody), async (req, res) => {
  const { missionId, stepIndex, locale } = req.body as z.infer<typeof gridQuestCoachBody>;
  const mission = buildGridQuestMission();
  if (missionId !== mission.id) {
    res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Today’s mission has changed. Reload the page to continue.' } });
    return;
  }
  const step = mission.steps[stepIndex];
  const fallbackHint = locale === 'en' ? step.hint : localizedHints[locale][step.module];
  res.json({ success: true, data: { hint: fallbackHint, source: 'guide' } });
});

router.get('/quizzes', validate(localeSchema, 'query'), async (req, res, next) => {
  try {
    const { locale } = req.query as unknown as z.infer<typeof localeSchema>;
    const quizzes = await prisma.quiz.findMany({
      where: { locale, active: true },
      orderBy: [{ category: 'asc' }, { title: 'asc' }],
      select: { id: true, slug: true, title: true, description: true, locale: true, category: true, questions: true },
    });
    res.json({
      success: true,
      data: {
        quizzes: quizzes.map(({ questions, ...quiz }) => ({ ...quiz, questionCount: parseQuestions(questions).length })),
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/quizzes/:slug', validate(slugSchema, 'params'), async (req, res, next) => {
  try {
    const { slug } = req.params as z.infer<typeof slugSchema>;
    const quiz = await prisma.quiz.findFirst({ where: { slug, active: true } });
    if (!quiz) throw new HttpError('NOT_FOUND', 'Quiz not found');
    const questions = parseQuestions(quiz.questions);
    res.json({
      success: true,
      data: {
        quiz: {
          id: quiz.id,
          slug: quiz.slug,
          title: quiz.title,
          description: quiz.description,
          locale: quiz.locale,
          category: quiz.category,
          questions: questions.map(({ prompt, options }) => ({ prompt, options })),
        },
      },
    });
  } catch (error) {
    next(error);
  }
});

router.post('/quizzes/:slug/attempt', requireAuth, validate(slugSchema, 'params'), validate(attemptBody), async (req, res, next) => {
  try {
    const { slug } = req.params as z.infer<typeof slugSchema>;
    const { answers } = req.body as z.infer<typeof attemptBody>;
    const quiz = await prisma.quiz.findFirst({ where: { slug, active: true } });
    if (!quiz) throw new HttpError('NOT_FOUND', 'Quiz not found');
    const questions = parseQuestions(quiz.questions);
    if (answers.length !== questions.length || answers.some((answer, index) => answer >= questions[index].options.length)) {
      throw new HttpError('VALIDATION_ERROR', `Submit one valid answer for each of the ${questions.length} questions`);
    }

    const correctCount = answers.reduce((count, answer, index) => count + (answer === questions[index].answerIndex ? 1 : 0), 0);
    const scorePct = Math.round((correctCount / questions.length) * 100);
    const result = await prisma.$transaction(async (tx) => {
      const previousAttempts = await tx.quizAttempt.count({ where: { userId: req.auth!.id, quizId: quiz.id } });
      const pointsEarned = previousAttempts === 0 ? correctCount * 10 : 0;
      const attempt = await tx.quizAttempt.create({
        data: { userId: req.auth!.id, quizId: quiz.id, correctCount, totalCount: questions.length, scorePct, pointsEarned },
      });
      if (pointsEarned) {
        await awardPoints(tx, req.auth!.id, 'AWARENESS_QUIZ', pointsEarned, { quizId: quiz.id, attemptId: attempt.id }, `quiz-${req.auth!.id}-${quiz.id}`);
      }
      return { attempt, pointsEarned };
    });
    res.status(201).json({
      success: true,
      data: {
        ...result,
        certificateEligible: scorePct >= 80,
        review: questions.map((question, index) => ({
          prompt: question.prompt,
          selectedIndex: answers[index],
          correctIndex: question.answerIndex,
          correct: answers[index] === question.answerIndex,
          explanation: question.explanation,
        })),
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/attempts/mine', requireAuth, async (req, res, next) => {
  try {
    const attempts = await prisma.quizAttempt.findMany({
      where: { userId: req.auth!.id },
      include: { quiz: { select: { slug: true, title: true, locale: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ success: true, data: { attempts } });
  } catch (error) {
    next(error);
  }
});

export default router;
