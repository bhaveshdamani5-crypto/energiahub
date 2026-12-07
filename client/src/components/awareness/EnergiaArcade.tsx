'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { millisecondsUntilNextIstMidnight } from '@/lib/dailyGameTime';

type Language = 'en' | 'hi' | 'kn';
type Tile = 'correct' | 'present' | 'absent';
type WattleGuess = { word: string; tiles: Tile[] };
type WattleGame = {
  date: string;
  maxGuesses: number;
  status: 'playing' | 'won' | 'lost';
  guesses: WattleGuess[];
  xpEarned: number;
  streakBonus: number;
  answer?: string;
  explanation?: string;
  tryHref?: string;
  tryLabel?: string;
};
type Appliance = { id: string; name: string };
type ApplianceFact = Appliance & { watts: number; hoursPerDay: number; dutyCycle: number; monthlyKwh: number; estimatedBillInr: number; co2KgPerMonth: number };
type RoundReveal = { choice: number; correctIndex: number; correct: boolean; left: ApplianceFact; right: ApplianceFact; explanation: string };
type ShowdownGame = {
  date: string;
  rounds: Array<{ roundIndex: number; left: Appliance; right: Appliance }>;
  reveals: RoundReveal[];
  currentRound: number;
  correctCount: number;
  completed: boolean;
  xpEarned: number;
  perfectBonus: number;
};
type EndlessRound = { runId: string; roundIndex: number; left: Appliance; right: Appliance; correctCount: number; reveal?: RoundReveal; finished: boolean };
type Streak = { current: number; best: number };
type ArcadeGame = 'wattle' | 'showdown';
type GameLeader = { rank: number; name: string; points: number; isMe: boolean };
type GameStanding = { name: string; rank: number | null; points: number; rankedMembers: number; isDemoAccount: boolean };

const emptyStreak: Streak = { current: 0, best: 0 };
const sampleGameLeaders: Record<ArcadeGame, Array<{ name: string; points: number }>> = {
  wattle: [
    { name: 'Aarav M.', points: 86 },
    { name: 'Ananya R.', points: 72 },
    { name: 'Kabir D.', points: 61 },
  ],
  showdown: [
    { name: 'Meera S.', points: 154 },
    { name: 'Aarav M.', points: 128 },
    { name: 'Ananya R.', points: 103 },
  ],
};

const applianceNames: Record<string, Record<Language, string>> = {
  'air-conditioner': { en: 'air conditioner', hi: 'एयर कंडीशनर', kn: 'ಹವಾನಿಯಂತ್ರಕ' },
  geyser: { en: 'water heater', hi: 'गीजर', kn: 'ನೀರು ಬಿಸಿ ಮಾಡುವ ಸಾಧನ' },
  refrigerator: { en: 'refrigerator', hi: 'रेफ्रिजरेटर', kn: 'ಫ್ರಿಜ್' },
  'ceiling-fan': { en: 'ceiling fan', hi: 'सीलिंग पंखा', kn: 'ಸೀಲಿಂಗ್ ಫ್ಯಾನ್' },
  'water-pump': { en: 'water pump', hi: 'पानी का पंप', kn: 'ನೀರಿನ ಪಂಪ್' },
  'induction-cooktop': { en: 'induction cooktop', hi: 'इंडक्शन चूल्हा', kn: 'ಇಂಡಕ್ಷನ್ ಅಡುಗೆ ಸಾಧನ' },
  television: { en: 'television', hi: 'टेलीविज़न', kn: 'ದೂರದರ್ಶನ' },
  'washing-machine': { en: 'washing machine', hi: 'वॉशिंग मशीन', kn: 'ಬಟ್ಟೆ ತೊಳೆಯುವ ಯಂತ್ರ' },
  'room-cooler': { en: 'room cooler', hi: 'रूम कूलर', kn: 'ರೂಮ್ ಕೂಲರ್' },
  laptop: { en: 'laptop', hi: 'लैपटॉप', kn: 'ಲ್ಯಾಪ್‌ಟಾಪ್' },
  'led-bulb': { en: 'LED bulb', hi: 'एलईडी बल्ब', kn: 'ಎಲ್‌ಇಡಿ ಬಲ್ಬ್' },
  router: { en: 'Wi-Fi router', hi: 'वाई-फ़ाई राउटर', kn: 'ವೈ-ಫೈ ರೌಟರ್' },
  mixer: { en: 'mixer grinder', hi: 'मिक्सर ग्राइंडर', kn: 'ಮಿಕ್ಸರ್ ಗ್ರೈಂಡರ್' },
  'clothes-iron': { en: 'electric iron', hi: 'इलेक्ट्रिक इस्त्री', kn: 'ವಿದ್ಯುತ್ ಇಸ್ತ್ರಿ' },
  'rice-cooker': { en: 'rice cooker', hi: 'राइस कुकर', kn: 'ಅಕ್ಕಿ ಕುಕ್ಕರ್' },
};

const tileStyles: Record<Tile, string> = {
  correct: 'border-emerald-600 bg-emerald-600 text-white',
  present: 'border-amber-500 bg-amber-500 text-white',
  absent: 'border-slate-600 bg-slate-600 text-white',
};

const keyboardRows = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];

function applianceAssumption(appliance: ApplianceFact) {
  return `${appliance.watts} W × ${appliance.hoursPerDay} h/day × ${Math.round(appliance.dutyCycle * 100)}% active time`;
}

function translatedApplianceExplanation(reveal: RoundReveal, language: Language) {
  if (language === 'en') return reveal.explanation;
  const leftKwh = reveal.left.monthlyKwh;
  const rightKwh = reveal.right.monthlyKwh;
  const higher = leftKwh >= rightKwh ? reveal.left : reveal.right;
  const lower = leftKwh >= rightKwh ? reveal.right : reveal.left;
  const higherName = applianceNames[higher.id]?.[language] ?? higher.name;
  const lowerName = applianceNames[lower.id]?.[language] ?? lower.name;
  if (language === 'hi') {
    return `इस उदाहरण में ${higherName} की अनुमानित मासिक खपत अधिक है: ${higher.monthlyKwh} kWh, जबकि ${lowerName} की ${lower.monthlyKwh} kWh है। वास्तविक खपत मॉडल, सेटिंग और उपयोग के समय पर निर्भर करती है।`;
  }
  return `ಈ ಉದಾಹರಣೆಯಲ್ಲಿ ${higherName} ಅಂದಾಜು ಮಾಸಿಕ ಬಳಕೆ ಹೆಚ್ಚು: ${higher.monthlyKwh} kWh; ${lowerName} ಬಳಕೆ ${lower.monthlyKwh} kWh. ನಿಜವಾದ ಬಳಕೆ ಮಾದರಿ, ಸೆಟ್ಟಿಂಗ್ ಮತ್ತು ಬಳಸುವ ಸಮಯಕ್ಕೆ ಅನುಗುಣವಾಗಿ ಬದಲಾಗುತ್ತದೆ.`;
}

function GameLeaderboard({
  game,
  completed,
  pointsEarned,
  streak,
}: {
  game: ArcadeGame;
  completed: boolean;
  pointsEarned: number;
  streak: Streak;
}) {
  const title = game === 'wattle' ? 'Watt-le' : 'Appliance Showdown';
  const [entries, setEntries] = useState<GameLeader[]>([]);
  const [standing, setStanding] = useState<GameStanding | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setEntries([]);
    setStanding(null);
    api<{ leaderboard: GameLeader[]; myStanding: GameStanding }>(`/arcade/leaderboard/${game}`)
      .then((data) => {
        if (!active) return;
        setEntries(data.leaderboard);
        setStanding(data.myStanding);
      })
      .catch((reason) => {
        if (active) setError(errorMessage(reason, 'Could not load the game leaderboard.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [game, completed]);

  return (
    <Card className="h-fit border-indigo-200 bg-gradient-to-br from-indigo-50 to-white">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-black uppercase tracking-widest text-indigo-700">Daily streak</p>
          <h3 className="mt-1 text-2xl font-black text-indigo-950">🔥 {streak.current} days</h3>
          <p className="text-xs text-indigo-800">Best: {streak.best} days</p>
        </div>
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-indigo-600 text-xl text-white" aria-hidden="true">{game === 'wattle' ? '🔤' : '⚡'}</span>
      </div>
      <div className="mt-4 rounded-xl bg-white p-3">
        <p className="text-xs font-black uppercase tracking-wider text-slate-500">{title} · today</p>
        <p className="mt-1 text-sm font-bold text-slate-900">{completed ? `Your score: +${pointsEarned} XP` : 'Complete today’s game to record your score.'}</p>
      </div>
      <div className="mt-4">
        <p className="text-sm font-black text-slate-950">City leaderboard</p>
        <p className="text-[11px] text-slate-500">Registered players · all-time game XP</p>
        <ol className="mt-2 space-y-2">
          {entries.map((entry) => (
            <li key={`${entry.rank}-${entry.name}`} className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm ${entry.isMe ? 'bg-emerald-100' : 'bg-white'}`}>
              <span className="w-7 shrink-0 font-black text-indigo-500">#{entry.rank}</span>
              <span className="min-w-0 flex-1 truncate font-semibold text-slate-800">{entry.name}{entry.isMe ? ' · You' : ''}</span>
              <span className="text-right text-xs font-bold text-indigo-800">{entry.points.toLocaleString('en-IN')} XP</span>
            </li>
          ))}
        </ol>
        {!loading && !error && entries.length < 3 && (
          <div className="mt-3 rounded-xl border border-dashed border-indigo-200 bg-white/80 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-black text-indigo-950">Sample score preview</p>
              <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-indigo-800">Fictional demo data</span>
            </div>
            <p className="mt-1 text-[10px] leading-4 text-slate-500">Illustrative names and scores only; these are not registered players and do not count toward rankings.</p>
            <ol className="mt-2 space-y-1.5">
              {sampleGameLeaders[game].map((sample, index) => (
                <li key={`${game}-${sample.name}`} className="flex items-center gap-2 text-xs">
                  <span className="w-12 shrink-0 font-bold text-slate-400">Demo {index + 1}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold text-slate-700">{sample.name}</span>
                  <span className="font-bold tabular-nums text-indigo-800">{sample.points} XP</span>
                </li>
              ))}
            </ol>
          </div>
        )}
        {loading && <p role="status" className="mt-2 text-xs text-slate-500">Loading real player scores…</p>}
        {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
        {!loading && !error && !entries.length && (
          <p className="mt-2 text-xs leading-5 text-slate-600">{standing?.isDemoAccount
            ? 'Demo accounts are excluded from member rankings.'
            : 'No registered players have earned points in this game yet. Complete today’s challenge to get ranked.'}</p>
        )}
        {standing && !standing.isDemoAccount && (
          <p className="mt-2 text-xs font-semibold text-indigo-900">{standing.rank
            ? `Your position: #${standing.rank} of ${standing.rankedMembers} · ${standing.points} XP`
            : `${standing.name}: unranked until you earn points in this game.`}</p>
        )}
        {completed && <p className="mt-3 rounded-xl bg-white p-3 text-xs font-semibold leading-5 text-emerald-900">Next daily {title} unlocks tomorrow at 12:00 AM IST.</p>}
      </div>
    </Card>
  );
}

export function EnergiaArcade({ authenticated, language, game }: { authenticated: boolean; language: Language; game: ArcadeGame }) {
  const [wattle, setWattle] = useState<WattleGame | null>(null);
  const [showdown, setShowdown] = useState<ShowdownGame | null>(null);
  const [streak, setStreak] = useState<Streak>(emptyStreak);
  const [currentGuess, setCurrentGuess] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [shareStatus, setShareStatus] = useState('');
  const [endless, setEndless] = useState<EndlessRound | null>(null);
  const audioContext = useRef<AudioContext | null>(null);

  const loadGames = useCallback(async () => {
    if (!authenticated) return;
    setLoading(true);
    setError('');
    try {
      const [wordGame, applianceGame, gameStreak] = await Promise.all([
        api<WattleGame>(`/arcade/wattle/today?language=${language}`),
        api<ShowdownGame>('/arcade/showdown/today'),
        api<Streak>(`/arcade/streak/${game}`),
      ]);
      setWattle(wordGame);
      setShowdown(applianceGame);
      setStreak(gameStreak);
      setCurrentGuess('');
      setEndless(null);
    } catch (reason) {
      setError(errorMessage(reason, 'Could not load today’s games.'));
    } finally {
      setLoading(false);
    }
  }, [authenticated, game, language]);

  async function refreshStreak(gameId: ArcadeGame) {
    try {
      setStreak(await api<Streak>(`/arcade/streak/${gameId}`));
    } catch (reason) {
      setError(errorMessage(reason, 'The game is saved, but its streak could not be refreshed.'));
    }
  }

  useEffect(() => { void loadGames(); }, [loadGames]);
  useEffect(() => {
    if (!authenticated) return undefined;
    const timer = window.setTimeout(() => { void loadGames(); }, millisecondsUntilNextIstMidnight());
    return () => window.clearTimeout(timer);
  }, [authenticated, loadGames]);
  useEffect(() => () => { if (audioContext.current) void audioContext.current.close(); }, []);

  const playSound = useCallback((kind: 'tap' | 'correct' | 'wrong' | 'complete') => {
    if (!soundEnabled || typeof window === 'undefined') return;
    try {
      const context = audioContext.current ?? new window.AudioContext();
      audioContext.current = context;
      if (context.state === 'suspended') void context.resume();
      const notes = kind === 'complete' ? [523.25, 659.25, 783.99] : kind === 'correct' ? [659.25, 783.99] : kind === 'wrong' ? [220] : [587.33];
      notes.forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, context.currentTime + index * 0.1);
        gain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + index * 0.1 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + index * 0.1 + 0.18);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(context.currentTime + index * 0.1);
        oscillator.stop(context.currentTime + index * 0.1 + 0.2);
      });
    } catch {
      setError('Sound could not be played in this browser. You can continue playing without it.');
    }
  }, [soundEnabled]);

  const submitGuess = useCallback(async (value = currentGuess) => {
    const guess = value.trim().toUpperCase();
    if (!wattle || wattle.status !== 'playing' || submitting) return;
    if (guess.length !== 5) {
      setError('Enter a five-letter word.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const next = await api<WattleGame & { pointsAwarded: number }>('/arcade/wattle/guess', {
        method: 'POST',
        json: { guess, language },
      });
      setWattle(next);
      setCurrentGuess('');
      if (next.status !== 'playing') {
        playSound('complete');
        await refreshStreak('wattle');
      } else {
        playSound('tap');
      }
    } catch (reason) {
      setError(errorMessage(reason, 'That guess could not be submitted.'));
    } finally {
      setSubmitting(false);
    }
  }, [currentGuess, language, playSound, submitting, wattle]);

  function handleWattleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (game !== 'wattle' || wattle?.status !== 'playing' || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      void submitGuess();
    } else if (event.key === 'Backspace') {
      event.preventDefault();
      setCurrentGuess((value) => value.slice(0, -1));
    } else if (/^[a-zA-Z]$/.test(event.key) && currentGuess.length < 5) {
      event.preventDefault();
      setCurrentGuess((value) => `${value}${event.key.toUpperCase()}`);
    }
  }

  function pressLetter(letter: string) {
    if (letter === 'ENTER') {
      void submitGuess();
    } else if (letter === '⌫') {
      setCurrentGuess((value) => value.slice(0, -1));
    } else if (currentGuess.length < 5) {
      setCurrentGuess((value) => `${value}${letter}`);
    }
  }

  async function answerDailyRound(choice: number) {
    if (!showdown || showdown.completed || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const next = await api<ShowdownGame & { latestReveal: RoundReveal | null; pointsAwarded: number }>('/arcade/showdown/answer', {
        method: 'POST',
        json: { roundIndex: showdown.currentRound, choice },
      });
      setShowdown(next);
      playSound(next.completed ? 'complete' : next.latestReveal?.correct ? 'correct' : 'wrong');
      if (next.completed) await refreshStreak('showdown');
    } catch (reason) {
      setError(errorMessage(reason, 'Your answer could not be submitted.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function startEndless() {
    setSubmitting(true);
    setError('');
    try {
      const runId = crypto.randomUUID();
      const round = await api<{ roundIndex: number; left: Appliance; right: Appliance }>(`/arcade/showdown/endless/${runId}/0`);
      setEndless({ ...round, runId, correctCount: 0, finished: false });
    } catch (reason) {
      setError(errorMessage(reason, 'Practice mode could not start.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function answerEndlessRound(choice: number) {
    if (!endless || endless.finished || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const result = await api<RoundReveal>(`/arcade/showdown/endless/${endless.runId}/${endless.roundIndex}/answer`, {
        method: 'POST',
        json: { choice },
      });
      playSound(result.correct ? 'correct' : 'wrong');
      if (!result.correct) {
        setEndless({ ...endless, reveal: result, finished: true });
      } else {
        const nextIndex = endless.roundIndex + 1;
        const next = await api<{ roundIndex: number; left: Appliance; right: Appliance }>(`/arcade/showdown/endless/${endless.runId}/${nextIndex}`);
        setEndless({ ...next, runId: endless.runId, correctCount: endless.correctCount + 1, finished: false, reveal: result });
      }
    } catch (reason) {
      setError(errorMessage(reason, 'Your practice answer could not be submitted.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function shareWattle() {
    if (!wattle?.answer || !wattle.status.match(/won|lost/)) return;
    const result = wattle.guesses.map(({ tiles }) => tiles.map((tile) => tile === 'correct' ? '🟩' : tile === 'present' ? '🟨' : '⬛').join('')).join('\n');
    const text = `Watt-le ${wattle.status === 'won' ? `${wattle.guesses.length}/6` : 'X/6'}\n${result}\nLearn to use energy wisely on EnergiaHub`;
    try {
      await navigator.clipboard.writeText(text);
      setShareStatus('Result copied — share your energy-learning score!');
    } catch {
      setShareStatus('Your browser blocked clipboard access. Select and copy the result from the game grid.');
    }
  }

  const keyboardColours = new Map<string, Tile>();
  wattle?.guesses.forEach(({ word, tiles }) => word.split('').forEach((letter, index) => {
    const previous = keyboardColours.get(letter);
    const next = tiles[index];
    if (next === 'correct' || (next === 'present' && previous !== 'correct') || !previous) keyboardColours.set(letter, next);
  }));

  if (!authenticated) {
    return (
      <Card className="overflow-hidden border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-amber-50">
        <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-700">Puzzle Section</p>
        <h2 className="mt-2 text-2xl font-black text-slate-950">Play to learn. Save energy for real.</h2>
        <p className="mt-2 max-w-2xl text-sm text-slate-600">Play daily clean-energy puzzles and sign in to save your progress, streaks, and XP.</p>
        <Link href="/login" className="mt-4 inline-flex rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800">Sign in to play</Link>
      </Card>
    );
  }

  return (
    <section className="space-y-4" onKeyDown={handleWattleKeyDown}>
      <Card className="overflow-hidden border-emerald-200 bg-gradient-to-br from-slate-950 via-emerald-950 to-teal-900 p-0 text-white">
        <div className="flex flex-wrap items-center justify-between gap-4 p-5 sm:p-7">
          <div className="max-w-2xl">
            <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">Daily clean-energy puzzle · {wattle?.date ?? 'Today'}</p>
            <h2 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">{game === 'wattle' ? 'Watt-le' : 'Appliance Showdown'}</h2>
            <p className="mt-2 text-sm leading-6 text-emerald-50/80">Learn practical energy habits through play. Scores are server-checked, explanations are curated in your selected language, and sound is optional.</p>
          </div>
          <button type="button" aria-pressed={soundEnabled} onClick={() => setSoundEnabled((enabled) => !enabled)} className="rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-bold transition hover:bg-white/20">
            {soundEnabled ? '🔊 Sound on' : '🔇 Sound off'}
          </button>
        </div>
      </Card>

      {error && <Card><p role="alert" className="text-sm font-medium text-red-700">{error}</p></Card>}
      {loading && <Card><p className="text-sm text-slate-600">Loading today’s games…</p></Card>}

      {!loading && game === 'wattle' && wattle && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]">
          <Card className="mx-auto w-full max-w-2xl">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="text-xs font-black uppercase tracking-widest text-emerald-700">Daily word puzzle</p><h3 className="mt-1 text-2xl font-black text-slate-950">Watt-le</h3></div>
              <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900">6 tries · daily XP</span>
            </div>
            <p className="mt-2 text-sm text-slate-600">Guess the five-letter energy word. Green is the right place; yellow belongs elsewhere. Each word teaches a practical way to understand or save electricity.</p>
            <div className="mx-auto mt-5 grid w-fit grid-cols-5 gap-1.5 sm:gap-2" aria-label="Watt-le guess grid">
              {Array.from({ length: 6 }, (_, row) => {
                const guess = wattle.guesses[row];
                const active = row === wattle.guesses.length && wattle.status === 'playing';
                return Array.from({ length: 5 }, (_, column) => {
                  const letter = guess?.word[column] ?? (active ? currentGuess[column] : '');
                  const tile = guess?.tiles[column];
                  return <div key={`${row}-${column}`} aria-label={tile ? `${letter}, ${tile}` : letter || 'empty'} className={`grid h-12 w-12 place-items-center rounded-lg border-2 text-xl font-black uppercase transition-all sm:h-14 sm:w-14 ${tile ? tileStyles[tile] : letter ? 'border-slate-400 bg-slate-50 text-slate-900' : 'border-slate-200 bg-white text-slate-900'}`}>{letter}</div>;
                });
              })}
            </div>
            {wattle.status === 'playing' ? (
              <div className="mx-auto mt-5 max-w-md space-y-2" aria-label="On-screen keyboard">
                {keyboardRows.map((row) => (
                  <div key={row} className="flex justify-center gap-1">
                    {row.split('').map((letter) => {
                      const colour = keyboardColours.get(letter);
                      return <button key={letter} type="button" onClick={() => pressLetter(letter)} className={`h-10 min-w-7 flex-1 rounded-md text-xs font-black sm:h-11 sm:min-w-9 sm:text-sm ${colour ? tileStyles[colour] : 'bg-slate-200 text-slate-800 hover:bg-slate-300'}`}>{letter}</button>;
                    })}
                    {row === 'ZXCVBNM' && <>
                      <button type="button" onClick={() => pressLetter('⌫')} aria-label="Delete letter" className="rounded-md bg-slate-200 px-2 text-xs font-bold text-slate-800 hover:bg-slate-300">⌫</button>
                      <button type="button" onClick={() => void submitGuess()} disabled={submitting} className="rounded-md bg-emerald-700 px-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50">Enter</button>
                    </>}
                  </div>
                ))}
                <p className="text-center text-xs text-slate-500">Use your keyboard or the on-screen keys. Sound is optional and starts only after you turn it on.</p>
              </div>
            ) : (
              <div className="mt-5 rounded-2xl bg-emerald-50 p-4" aria-live="polite">
                <p className="text-xs font-black uppercase tracking-widest text-emerald-800">{wattle.status === 'won' ? 'Energy word unlocked!' : 'Today’s word'}</p>
                <h4 className="mt-1 text-2xl font-black text-slate-950">{wattle.answer}</h4>
                <p className="mt-2 text-sm leading-6 text-slate-700">{wattle.explanation}</p>
                <Link href={wattle.tryHref ?? '/learn'} className="mt-3 inline-flex font-bold text-emerald-800 underline underline-offset-2">{wattle.tryLabel ?? 'Learn more'} →</Link>
                <p className="mt-3 text-xs font-semibold text-slate-600">+{wattle.xpEarned} XP{wattle.streakBonus ? ` · includes ${wattle.streakBonus} streak XP` : ''}</p>
                <Button variant="secondary" className="mt-3" onClick={() => void shareWattle()}>Copy share result</Button>
                {shareStatus && <p role="status" className="mt-2 text-xs text-slate-600">{shareStatus}</p>}
              </div>
            )}
          </Card>
          <div className="space-y-4">
            <GameLeaderboard game="wattle" completed={wattle.status !== 'playing'} pointsEarned={wattle.xpEarned} streak={streak} />
            <Card className="bg-amber-50/60">
              <p className="text-xs font-black uppercase tracking-widest text-amber-800">Energy nudge</p>
              <p className="mt-2 text-sm leading-6 text-slate-700">Understand what appliances use, switch off what is not needed, and use clean electricity wisely. Explanations come from a reviewed built-in learning set.</p>
            </Card>
          </div>
        </div>
      )}

      {!loading && game === 'showdown' && showdown && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]">
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="text-xs font-black uppercase tracking-widest text-emerald-700">Daily 10-round challenge</p><h3 className="mt-1 text-2xl font-black text-slate-950">Appliance Showdown</h3></div>
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-900">{showdown.completed ? `${showdown.correctCount}/10 correct` : `Round ${showdown.currentRound + 1} of 10`}</span>
            </div>
            <p className="mt-2 text-sm text-slate-600">Which appliance uses more electricity in the example? These are transparent planning estimates; real use depends on the appliance, settings, and your habits.</p>
            {!showdown.completed && showdown.rounds[showdown.currentRound] && (
              <>
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {[showdown.rounds[showdown.currentRound].left, showdown.rounds[showdown.currentRound].right].map((appliance, index) => (
                    <button key={appliance.id} type="button" disabled={submitting} onClick={() => void answerDailyRound(index)} className="group min-h-36 rounded-2xl border-2 border-slate-200 bg-gradient-to-br from-white to-slate-50 p-5 text-left transition hover:-translate-y-0.5 hover:border-emerald-500 hover:shadow-md disabled:opacity-50">
                      <span className="text-3xl" aria-hidden="true">{appliance.id === 'air-conditioner' ? '❄️' : appliance.id === 'geyser' ? '🚿' : appliance.id === 'refrigerator' ? '🧊' : appliance.id === 'ceiling-fan' ? '🌀' : appliance.id === 'water-pump' ? '💧' : appliance.id === 'induction-cooktop' || appliance.id === 'rice-cooker' ? '🍳' : appliance.id === 'television' ? '📺' : appliance.id === 'washing-machine' ? '🧺' : appliance.id === 'led-bulb' ? '💡' : appliance.id === 'router' ? '📶' : appliance.id === 'laptop' ? '💻' : '🔌'}</span>
                      <span className="mt-3 block text-base font-black text-slate-950">{appliance.name}</span>
                      <span className="mt-1 block text-xs font-semibold text-slate-500">Tap to choose which uses more</span>
                    </button>
                  ))}
                </div>
                <p className="mt-3 text-xs text-slate-500">No trick questions: each pair has a clear difference using the published default assumptions.</p>
              </>
            )}
            {showdown.reveals.length > 0 && (
              <div className="mt-5 space-y-3">
                <h4 className="font-bold text-slate-900">Round review</h4>
                {showdown.reveals.slice(-2).reverse().map((reveal, index) => (
                  <div key={`${reveal.left.id}-${reveal.right.id}-${showdown.currentRound}-${index}`} className={`rounded-xl p-4 ${reveal.correct ? 'bg-emerald-50' : 'bg-amber-50'}`}>
                    <p className="text-sm font-black text-slate-900">{reveal.correct ? 'Correct choice' : 'Not quite'} · {reveal.left.name}: {reveal.left.monthlyKwh} kWh/month · {reveal.right.name}: {reveal.right.monthlyKwh} kWh/month</p>
                    <p className="mt-1 text-sm leading-5 text-slate-700">{translatedApplianceExplanation(reveal, language)}</p>
                    <p className="mt-2 text-xs text-slate-500">Estimated bill impact: ₹{reveal.left.estimatedBillInr} vs ₹{reveal.right.estimatedBillInr} · emissions: {reveal.left.co2KgPerMonth} vs {reveal.right.co2KgPerMonth} kg CO₂/month</p>
                    <p className="mt-1 text-xs text-slate-500">Assumptions: {reveal.left.name} {applianceAssumption(reveal.left)}; {reveal.right.name} {applianceAssumption(reveal.right)}. Bill uses the app’s illustrative tariff.</p>
                  </div>
                ))}
              </div>
            )}
            {showdown.completed && (
              <div className="mt-5 rounded-2xl bg-emerald-50 p-4" aria-live="polite">
                <p className="text-xs font-black uppercase tracking-widest text-emerald-800">Challenge complete</p>
                <h4 className="mt-1 text-2xl font-black text-slate-950">{showdown.correctCount}/10 choices understood</h4>
                <p className="mt-1 text-sm text-slate-700">+{showdown.xpEarned} XP{showdown.perfectBonus ? ' · perfect-run bonus included' : ''}. Compare your own bill and appliance labels before making changes.</p>
              </div>
            )}
          </Card>
          <div className="space-y-4">
          <GameLeaderboard game="showdown" completed={showdown.completed} pointsEarned={showdown.xpEarned} streak={streak} />
          <Card className="h-fit border-sky-200 bg-sky-50/60">
            <p className="text-xs font-black uppercase tracking-widest text-sky-800">Endless practice · no XP</p>
            <h3 className="mt-2 text-xl font-black text-slate-950">Can you spot the energy hog?</h3>
            <p className="mt-2 text-sm leading-6 text-slate-700">Keep answering until you miss. Practice uses the same appliance assumptions and reveals the estimated monthly units after each choice. It never affects your points or streak.</p>
            {!endless || endless.finished ? (
              <Button className="mt-4 w-full" loading={submitting} onClick={() => void startEndless()}>{endless ? `Try again · ${endless.correctCount} in a row` : 'Start endless practice'}</Button>
            ) : (
              <>
                <p className="mt-4 text-sm font-bold text-sky-950">Practice streak: {endless.correctCount} correct</p>
                <div className="mt-3 space-y-2">
                  {[endless.left, endless.right].map((appliance, index) => <Button key={appliance.id} variant="secondary" className="w-full justify-between" loading={submitting} onClick={() => void answerEndlessRound(index)}>{appliance.name}<span aria-hidden="true">→</span></Button>)}
                </div>
              </>
            )}
            {endless?.reveal && (
              <div className={`mt-3 rounded-xl p-3 text-sm ${endless.reveal.correct ? 'bg-emerald-100 text-emerald-950' : 'bg-amber-100 text-amber-950'}`}>
                <p>{translatedApplianceExplanation(endless.reveal, language)}</p>
                <p className="mt-2 text-xs">Estimates: {endless.reveal.left.name} {endless.reveal.left.monthlyKwh} kWh/month ({applianceAssumption(endless.reveal.left)}) · {endless.reveal.right.name} {endless.reveal.right.monthlyKwh} kWh/month ({applianceAssumption(endless.reveal.right)}).</p>
              </div>
            )}
            <p className="mt-4 rounded-xl border border-sky-200 bg-white p-3 text-xs leading-5 text-slate-600">To reduce energy use, start with run time and settings, then compare efficient alternatives when replacing equipment. Never sacrifice safety or essential comfort. Bill and CO₂ figures use illustrative app defaults, not your personal tariff or an appliance test.</p>
          </Card>
          </div>
        </div>
      )}
    </section>
  );
}
