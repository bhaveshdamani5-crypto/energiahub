import { Router } from 'express';
import { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { CONSTANTS } from '../config/constants';
import { HttpError } from '../lib/httpError';
import { getGridQuestStreak, localDateKey } from '../lib/gridQuest';
import { isSeedDemoAccount } from '../lib/leaderboard';
import { generatePair, generatePairs, AppliancePair, monthlyApplianceKwh } from '../lib/games/showdown';
import {
  getWattleWord,
  scoreWattleGuess,
  WATTLE_ALLOWED_GUESSES,
  WattleLanguage,
  wattleDayNumber,
} from '../lib/games/wattleWords';
import { slabCost } from '../lib/tariff';
import { requireAuth } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { prisma } from '../lib/prisma';
import { awardPoints } from '../services/gamification';

const router = Router();
router.use(requireAuth);

const languageQuery = z.object({ language: z.enum(['en', 'hi', 'kn']).default('en') });
const wattleGuessBody = z.object({
  guess: z.string().length(5).regex(/^[a-zA-Z]{5}$/),
  language: z.enum(['en', 'hi', 'kn']).default('en'),
});
const showdownAnswerBody = z.object({
  roundIndex: z.number().int().min(0).max(9),
  choice: z.number().int().min(0).max(1),
});
const endlessParams = z.object({
  runId: z.string().uuid(),
  roundIndex: z.coerce.number().int().min(0).max(10000),
});
const endlessAnswerBody = z.object({ choice: z.number().int().min(0).max(1) });
const streakParams = z.object({ game: z.enum(['wattle', 'showdown']) });
const arcadeLeaderboardParams = z.object({ game: z.enum(['wattle', 'showdown']) });

type Db = Prisma.TransactionClient | PrismaClient;
type WattleState = { guesses: string[]; completed: boolean; solved: boolean; xpEarned: number; streakBonus: number };
type ShowdownAnswer = { choice: number; correct: boolean };
type ShowdownState = { answers: ShowdownAnswer[]; completed: boolean; xpEarned: number; perfectBonus: number };

const EMPTY_WATTLE_STATE: WattleState = { guesses: [], completed: false, solved: false, xpEarned: 0, streakBonus: 0 };
const EMPTY_SHOWDOWN_STATE: ShowdownState = { answers: [], completed: false, xpEarned: 0, perfectBonus: 0 };
const arcadeActivityTypes = ['GRIDQUEST_DAILY', 'WATTLE_DAILY', 'SHOWDOWN_DAILY'];

function displayName(name: string) {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
}

router.get('/leaderboard/:game', validate(arcadeLeaderboardParams, 'params'), async (req, res, next) => {
  try {
    const { game } = req.params as unknown as z.infer<typeof arcadeLeaderboardParams>;
    const type = game === 'wattle' ? 'WATTLE_DAILY' : 'SHOWDOWN_DAILY';
    const me = await prisma.user.findUniqueOrThrow({
      where: { id: req.auth!.id },
      select: { id: true, name: true, email: true, city: true },
    });
    const cityUsers = await prisma.user.findMany({
      where: { city: me.city },
      select: { id: true, name: true, email: true },
    });
    const eligibleUsers = cityUsers.filter((user) => !isSeedDemoAccount(user.email));
    const totals = eligibleUsers.length
      ? await prisma.pointEvent.groupBy({
        by: ['userId'],
        where: { userId: { in: eligibleUsers.map((user) => user.id) }, type, points: { gt: 0 } },
        _sum: { points: true },
      })
      : [];
    const usersById = new Map(eligibleUsers.map((user) => [user.id, user]));
    const ranked = totals
      .map((total) => {
        const user = usersById.get(total.userId);
        return user ? { id: user.id, name: user.name, points: total._sum.points ?? 0 } : null;
      })
      .filter((user): user is { id: string; name: string; points: number } => user !== null && user.points > 0)
      .sort((left, right) => right.points - left.points || left.name.localeCompare(right.name));
    const myRank = ranked.findIndex((user) => user.id === me.id);
    const leaderboard = ranked.slice(0, 5);
    if (myRank >= 5) leaderboard.push(ranked[myRank]);
    res.json({
      success: true,
      data: {
        game,
        myStanding: {
          name: displayName(me.name),
          rank: myRank >= 0 ? myRank + 1 : null,
          points: myRank >= 0 ? ranked[myRank].points : 0,
          rankedMembers: ranked.length,
          isDemoAccount: isSeedDemoAccount(me.email),
        },
        leaderboard: leaderboard.map((user) => ({
          rank: ranked.findIndex((entry) => entry.id === user.id) + 1,
          name: displayName(user.name),
          points: user.points,
          isMe: user.id === me.id,
        })),
      },
    });
  } catch (error) {
    next(error);
  }
});

function parseWattleState(serialized: string): WattleState {
  const parsed: unknown = JSON.parse(serialized);
  if (
    typeof parsed !== 'object'
    || parsed === null
    || !Array.isArray((parsed as WattleState).guesses)
    || !(parsed as WattleState).guesses.every((guess) => typeof guess === 'string' && /^[A-Z]{5}$/.test(guess))
    || typeof (parsed as WattleState).completed !== 'boolean'
    || typeof (parsed as WattleState).solved !== 'boolean'
    || typeof (parsed as WattleState).xpEarned !== 'number'
    || typeof (parsed as WattleState).streakBonus !== 'number'
  ) {
    throw new Error('Stored Watt-le game state is invalid.');
  }
  return parsed as WattleState;
}

function parseShowdownState(serialized: string): ShowdownState {
  const parsed: unknown = JSON.parse(serialized);
  if (
    typeof parsed !== 'object'
    || parsed === null
    || !Array.isArray((parsed as ShowdownState).answers)
    || !(parsed as ShowdownState).answers.every((answer) =>
      typeof answer === 'object'
      && answer !== null
      && ((answer as ShowdownAnswer).choice === 0 || (answer as ShowdownAnswer).choice === 1)
      && typeof (answer as ShowdownAnswer).correct === 'boolean'
    )
    || typeof (parsed as ShowdownState).completed !== 'boolean'
    || typeof (parsed as ShowdownState).xpEarned !== 'number'
    || typeof (parsed as ShowdownState).perfectBonus !== 'number'
  ) {
    throw new Error('Stored Appliance Showdown state is invalid.');
  }
  return parsed as ShowdownState;
}

async function getOrCreateState(db: Db, userId: string, game: string, date: string, initialState: object) {
  return db.arcadeGameState.upsert({
    where: { userId_game_date: { userId, game, date } },
    update: {},
    create: { userId, game, date, stateJson: JSON.stringify(initialState) },
  });
}

function wattleDay(date: string) {
  return getWattleWord(wattleDayNumber(date));
}

function publicWattleState(date: string, state: WattleState, language: WattleLanguage) {
  const answer = wattleDay(date);
  const status = !state.completed ? 'playing' : state.solved ? 'won' : 'lost';
  return {
    date,
    maxGuesses: 6,
    status,
    guesses: state.guesses.map((word) => ({ word, tiles: scoreWattleGuess(answer.word, word) })),
    xpEarned: state.xpEarned,
    streakBonus: state.streakBonus,
    ...(state.completed ? {
      answer: answer.word,
      explanation: answer.explanations[language],
      tryHref: answer.href,
      tryLabel: answer.links[language],
    } : {}),
  };
}

function dateFromEvent(meta: string | null, eventId: string): string | null {
  if (!meta) return null;
  try {
    const parsed: unknown = JSON.parse(meta);
    if (typeof parsed !== 'object' || parsed === null || typeof (parsed as { date?: unknown }).date !== 'string') return null;
    return (parsed as { date: string }).date;
  } catch (error) {
    console.warn(`Could not read Arcade activity for event ${eventId}.`, error);
    return null;
  }
}

async function previousStreakBonus(db: Prisma.TransactionClient, userId: string, date: string): Promise<number> {
  const events = await db.pointEvent.findMany({
    where: { userId, type: { in: arcadeActivityTypes } },
    select: { id: true, meta: true },
  });
  const previousDates = events.flatMap((event) => {
    const eventDate = dateFromEvent(event.meta, event.id);
    return eventDate && eventDate < date ? [eventDate] : [];
  });
  return getGridQuestStreak(previousDates, new Date()).current > 0 ? 5 : 0;
}

function publicAppliance(appliance: AppliancePair['left']) {
  return { id: appliance.id, name: appliance.name };
}

function dailyPairs(date: string): AppliancePair[] {
  return generatePairs(date, 10);
}

function applianceFacts(appliance: AppliancePair['left']) {
  const monthlyKwh = monthlyApplianceKwh(appliance);
  return {
    id: appliance.id,
    name: appliance.name,
    watts: appliance.watts,
    hoursPerDay: appliance.hoursPerDay,
    dutyCycle: appliance.dutyCycle,
    monthlyKwh,
    estimatedBillInr: Math.round(slabCost(monthlyKwh)),
    co2KgPerMonth: Math.round(monthlyKwh * CONSTANTS.GRID_EMISSION_FACTOR_KG_PER_KWH * 10) / 10,
  };
}

function showdownReveal(pair: AppliancePair, choice: number) {
  const leftKwh = monthlyApplianceKwh(pair.left);
  const rightKwh = monthlyApplianceKwh(pair.right);
  const correct = choice === pair.answerIndex;
  const winner = pair.answerIndex === 0 ? pair.left : pair.right;
  const other = pair.answerIndex === 0 ? pair.right : pair.left;
  return {
    choice,
    correctIndex: pair.answerIndex,
    correct,
    left: applianceFacts(pair.left),
    right: applianceFacts(pair.right),
    explanation: `${winner.name} uses more in this example because its estimated monthly use is ${Math.max(leftKwh, rightKwh)} kWh versus ${Math.min(leftKwh, rightKwh)} kWh for ${other.name}. Actual use changes with model, settings, and time used.`,
  };
}

function publicShowdownState(date: string, pairs: AppliancePair[], state: ShowdownState) {
  return {
    date,
    rounds: pairs.map((pair, index) => ({
      roundIndex: index,
      left: publicAppliance(pair.left),
      right: publicAppliance(pair.right),
    })),
    reveals: state.answers.map((answer, index) => showdownReveal(pairs[index], answer.choice)),
    currentRound: state.answers.length,
    correctCount: state.answers.filter((answer) => answer.correct).length,
    completed: state.completed,
    xpEarned: state.xpEarned,
    perfectBonus: state.perfectBonus,
  };
}

async function getEndlessPair(userId: string, runId: string, roundIndex: number) {
  const date = localDateKey(new Date());
  const pair = generatePair(`${date}:${userId}:${runId}`, roundIndex);
  if (!pair) throw new HttpError('VALIDATION_ERROR', 'That practice round is not available.');
  return pair;
}

router.get('/wattle/today', validate(languageQuery, 'query'), async (req, res, next) => {
  try {
    const date = localDateKey(new Date());
    const row = await getOrCreateState(prisma, req.auth!.id, 'WATTLE', date, EMPTY_WATTLE_STATE);
    const language = (req.query as unknown as z.infer<typeof languageQuery>).language;
    res.json({ success: true, data: publicWattleState(date, parseWattleState(row.stateJson), language) });
  } catch (error) {
    next(error);
  }
});

router.post('/wattle/guess', validate(wattleGuessBody), async (req, res, next) => {
  try {
    const { guess: rawGuess, language } = req.body as z.infer<typeof wattleGuessBody>;
    const guess = rawGuess.toUpperCase();
    if (!WATTLE_ALLOWED_GUESSES.has(guess)) {
      throw new HttpError('VALIDATION_ERROR', 'That word is not in today’s accepted word list.');
    }

    const userId = req.auth!.id;
    const date = localDateKey(new Date());
    const answer = wattleDay(date);
    const eventId = `wattle-${userId}-${date}`;
    const outcome = await prisma.$transaction(async (tx) => {
      const row = await getOrCreateState(tx, userId, 'WATTLE', date, EMPTY_WATTLE_STATE);
      const current = parseWattleState(row.stateJson);
      if (current.completed) return { state: current, pointsAwarded: 0 };
      if (current.guesses.includes(guess)) throw new HttpError('CONFLICT', 'You already tried that word.');
      if (current.guesses.length >= 6) throw new HttpError('CONFLICT', 'You have used all six guesses.');

      const guesses = [...current.guesses, guess];
      const solved = guess === answer.word;
      const completed = solved || guesses.length === 6;
      let xpEarned = current.xpEarned;
      let streakBonus = current.streakBonus;
      let pointsAwarded = 0;
      if (completed) {
        const basePoints = solved ? [30, 30, 25, 20, 15, 10][guesses.length - 1] : 5;
        streakBonus = await previousStreakBonus(tx, userId, date);
        xpEarned = basePoints + streakBonus;
        if (await awardPoints(tx, userId, 'WATTLE_DAILY', xpEarned, {
          date,
          scorePct: solved ? Math.round((7 - guesses.length) / 6 * 100) : 0,
          solved,
          guesses: guesses.length,
          streakBonus,
        }, eventId)) {
          pointsAwarded = xpEarned;
        }
      }

      const state: WattleState = { guesses, completed, solved, xpEarned, streakBonus };
      await tx.arcadeGameState.update({
        where: { id: row.id },
        data: { stateJson: JSON.stringify(state), completed },
      });
      return { state, pointsAwarded };
    });

    res.json({
      success: true,
      data: { ...publicWattleState(date, outcome.state, language), pointsAwarded: outcome.pointsAwarded },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/showdown/today', async (req, res, next) => {
  try {
    const date = localDateKey(new Date());
    const row = await getOrCreateState(prisma, req.auth!.id, 'SHOWDOWN', date, EMPTY_SHOWDOWN_STATE);
    res.json({
      success: true,
      data: publicShowdownState(date, dailyPairs(date), parseShowdownState(row.stateJson)),
    });
  } catch (error) {
    next(error);
  }
});

router.post('/showdown/answer', validate(showdownAnswerBody), async (req, res, next) => {
  try {
    const { roundIndex, choice } = req.body as z.infer<typeof showdownAnswerBody>;
    const userId = req.auth!.id;
    const date = localDateKey(new Date());
    const pairs = dailyPairs(date);
    const eventId = `showdown-${userId}-${date}`;
    const outcome = await prisma.$transaction(async (tx) => {
      const row = await getOrCreateState(tx, userId, 'SHOWDOWN', date, EMPTY_SHOWDOWN_STATE);
      const current = parseShowdownState(row.stateJson);
      if (current.completed) return { state: current, pointsAwarded: 0, reveal: null };
      if (roundIndex !== current.answers.length) throw new HttpError('CONFLICT', 'Answer the current round before continuing.');
      const pair = pairs[roundIndex];
      if (!pair) throw new HttpError('VALIDATION_ERROR', 'That round is not available.');
      const reveal = showdownReveal(pair, choice);
      const answers = [...current.answers, { choice, correct: reveal.correct }];
      const completed = answers.length === pairs.length;
      const correctCount = answers.filter((answer) => answer.correct).length;
      const perfectBonus = completed && correctCount === pairs.length ? 10 : 0;
      let xpEarned = current.xpEarned;
      let pointsAwarded = 0;
      if (completed) {
        xpEarned = correctCount * 3 + perfectBonus;
        const metadata = { date, scorePct: correctCount * 10, correctCount, totalCount: pairs.length };
        const existing = await tx.pointEvent.findUnique({ where: { id: eventId }, select: { id: true } });
        if (!existing) {
          if (xpEarned > 0) {
            if (await awardPoints(tx, userId, 'SHOWDOWN_DAILY', xpEarned, metadata, eventId)) pointsAwarded = xpEarned;
          } else {
            await tx.pointEvent.create({
              data: { id: eventId, userId, type: 'SHOWDOWN_DAILY', points: 0, meta: JSON.stringify(metadata) },
            });
          }
        }
      }
      const state: ShowdownState = { answers, completed, xpEarned, perfectBonus };
      await tx.arcadeGameState.update({
        where: { id: row.id },
        data: { stateJson: JSON.stringify(state), completed },
      });
      return { state, pointsAwarded, reveal };
    });
    res.json({
      success: true,
      data: {
        ...publicShowdownState(date, pairs, outcome.state),
        latestReveal: outcome.reveal,
        pointsAwarded: outcome.pointsAwarded,
      },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/showdown/endless/:runId/:roundIndex', validate(endlessParams, 'params'), async (req, res, next) => {
  try {
    const { runId, roundIndex } = req.params as unknown as z.infer<typeof endlessParams>;
    const pair = await getEndlessPair(req.auth!.id, runId, roundIndex);
    res.json({
      success: true,
      data: { roundIndex, left: publicAppliance(pair.left), right: publicAppliance(pair.right) },
    });
  } catch (error) {
    next(error);
  }
});

router.get('/streak/:game', validate(streakParams, 'params'), async (req, res, next) => {
  try {
    const { game } = req.params as unknown as z.infer<typeof streakParams>;
    const type = game === 'wattle' ? 'WATTLE_DAILY' : 'SHOWDOWN_DAILY';
    const events = await prisma.pointEvent.findMany({
      where: { userId: req.auth!.id, type },
      select: { id: true, meta: true },
    });
    const dates = events.flatMap((event) => {
      const date = dateFromEvent(event.meta, event.id);
      return date ? [date] : [];
    });
    res.json({ success: true, data: getGridQuestStreak(dates, new Date()) });
  } catch (error) {
    next(error);
  }
});

router.post('/showdown/endless/:runId/:roundIndex/answer', validate(endlessParams, 'params'), validate(endlessAnswerBody), async (req, res, next) => {
  try {
    const { runId, roundIndex } = req.params as unknown as z.infer<typeof endlessParams>;
    const { choice } = req.body as z.infer<typeof endlessAnswerBody>;
    const pair = await getEndlessPair(req.auth!.id, runId, roundIndex);
    res.json({ success: true, data: { roundIndex, ...showdownReveal(pair, choice) } });
  } catch (error) {
    next(error);
  }
});

export default router;
