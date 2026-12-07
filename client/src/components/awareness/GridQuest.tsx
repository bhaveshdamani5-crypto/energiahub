'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { api, errorMessage } from '@/lib/api';
import { millisecondsUntilNextIstMidnight } from '@/lib/dailyGameTime';

type QuestModule = 'outages' | 'solar' | 'marketplace';
type QuestStep = {
  id: string;
  module: QuestModule;
  moduleLabel: string;
  href: string;
  prompt: string;
  options: string[];
};
type QuestMission = { id: string; date: string; title: string; briefing: string; steps: QuestStep[] };
type QuestProgress = {
  todayCompleted: boolean;
  todayScorePct: number | null;
  currentStreak: number;
  bestStreak: number;
  moduleStamps: QuestModule[];
};
type LeaderboardEntry = { rank: number; name: string; ward: string | null; points: number; activities: number; isMe: boolean };
type QuestPeriod = 'daily' | 'weekly' | 'alltime';
type QuestLeaderboard = { leaderboard: LeaderboardEntry[]; myName: string; myRank: number | null; myPoints: number; isDemoAccount: boolean };
type QuestResult = {
  correctCount: number;
  totalCount: number;
  scorePct: number;
  pointsEarned: number;
  alreadyCompleted: boolean;
  notice?: string;
  review: Array<{ id: string; module: QuestModule; moduleLabel: string; prompt: string; selectedIndex: number; correctIndex: number; correct: boolean; explanation: string }>;
};

function localizedExplanation(id: string, english: string, locale: 'en' | 'hi' | 'kn') {
  if (locale === 'en') return english;
  if (id === 'verify-outage') {
    return locale === 'hi'
      ? 'समुदाय की मदद के लिए वही जानकारी साझा करें जिसे आप स्वयं सत्यापित कर सकते हैं; अपुष्ट संदेश को तथ्य न मानें।'
      : 'ಸಮುದಾಯಕ್ಕೆ ಸಹಾಯವಾಗಲು ನೀವು ಸ್ವತಃ ಪರಿಶೀಲಿಸಬಹುದಾದ ಮಾಹಿತಿಯನ್ನು ಮಾತ್ರ ಹಂಚಿಕೊಳ್ಳಿ; ದೃಢೀಕರಿಸದ ಸಂದೇಶವನ್ನು ನಿಜವೆಂದು ಪರಿಗಣಿಸಬೇಡಿ.';
  }
  if (id === 'backup-safety') {
    return locale === 'hi'
      ? 'बैकअप बिजली के लिए अपने सिस्टम की सही व्यवस्था जाँचें और निर्माता के सुरक्षा निर्देशों का पालन करें।'
      : 'ಬ್ಯಾಕಪ್ ವಿದ್ಯುತ್‌ಗಾಗಿ ನಿಮ್ಮ ವ್ಯವಸ್ಥೆಯ ಸಂರಚನೆಯನ್ನು ಪರಿಶೀಲಿಸಿ ಮತ್ತು ತಯಾರಕರ ಸುರಕ್ಷತಾ ಸೂಚನೆಗಳನ್ನು ಅನುಸರಿಸಿ.';
  }
  if (id === 'size-solar') {
    const [usableArea, areaPerKw] = english.match(/\d+(?:\.\d+)?/g) ?? [];
    if (usableArea && areaPerKw) {
      return locale === 'hi'
        ? `इस अनुमान में ${usableArea} m² उपयोगी छत क्षेत्र को ${areaPerKw} m² प्रति kW से भाग दिया गया है।`
        : `ಈ ಅಂದಾಜಿನಲ್ಲಿ ${usableArea} m² ಬಳಸಬಹುದಾದ ಮೇಲ್ಛಾವಣಿ ಪ್ರದೇಶವನ್ನು ಪ್ರತಿ kWಗೆ ${areaPerKw} m² ಎಂದು ಭಾಗಿಸಲಾಗಿದೆ.`;
    }
    return locale === 'hi' ? 'पहले उपयोगी छत क्षेत्र का अनुमान लगाएँ, फिर क्षमता निकालें।' : 'ಮೊದಲು ಬಳಸಬಹುದಾದ ಮೇಲ್ಛಾವಣಿ ಪ್ರದೇಶವನ್ನು ಅಂದಾಜಿಸಿ, ನಂತರ ಸಾಮರ್ಥ್ಯ ಲೆಕ್ಕಿಸಿ.';
  }
  return locale === 'hi'
    ? 'कीमत, उपकरण और शर्तों की तुलना करके सोच-समझकर निर्णय लें।'
    : 'ಬೆಲೆ, ಉಪಕರಣ ಮತ್ತು ಷರತ್ತುಗಳನ್ನು ಹೋಲಿಸಿ ತಿಳಿದ ನಿರ್ಧಾರ ತೆಗೆದುಕೊಳ್ಳಿ.';
}

const moduleLabels: Record<QuestModule, string> = {
  outages: 'Outage Map',
  solar: 'PM Surya Ghar',
  marketplace: 'Installer Marketplace',
};

interface Props {
  authenticated: boolean;
  locale: 'en' | 'hi' | 'kn';
}

export function GridQuest({ authenticated, locale }: Props) {
  const [mission, setMission] = useState<QuestMission | null>(null);
  const [progress, setProgress] = useState<QuestProgress | null>(null);
  const [period, setPeriod] = useState<QuestPeriod>('daily');
  const [leaders, setLeaders] = useState<LeaderboardEntry[]>([]);
  const [myName, setMyName] = useState('');
  const [myRank, setMyRank] = useState<number | null>(null);
  const [myPoints, setMyPoints] = useState(0);
  const [isDemoAccount, setIsDemoAccount] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [choices, setChoices] = useState<number[]>([]);
  const [result, setResult] = useState<QuestResult | null>(null);
  const [guideHint, setGuideHint] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [shareStatus, setShareStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [guideLoading, setGuideLoading] = useState(false);
  const [error, setError] = useState('');
  const audioContext = useRef<AudioContext | null>(null);

  const loadLeaderboard = useCallback(async () => {
    if (!authenticated) return;
    const data = await api<QuestLeaderboard>(`/awareness/gridquest/leaderboard?period=${period}`);
    setLeaders(data.leaderboard);
    setMyName(data.myName);
    setMyRank(data.myRank);
    setMyPoints(data.myPoints);
    setIsDemoAccount(data.isDemoAccount);
  }, [authenticated, period]);

  const loadTodayMission = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { mission: dailyMission } = await api<{ mission: QuestMission }>('/awareness/gridquest/today');
      setMission(dailyMission);
      setStepIndex(0);
      setChoices([]);
      setResult(null);
      setGuideHint('');
    } catch (reason) {
      setError(errorMessage(reason, 'Could not load today’s GridQuest mission.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadTodayMission(); }, [loadTodayMission]);

  const loadProgress = useCallback(async () => {
    if (!authenticated) {
      setProgress(null);
      setLeaders([]);
      setMyName('');
      setMyRank(null);
      setMyPoints(0);
      setIsDemoAccount(false);
      return;
    }
    setError('');
    try {
      const [nextProgress] = await Promise.all([
        api<QuestProgress>('/awareness/gridquest/progress'),
        loadLeaderboard(),
      ]);
      setProgress(nextProgress);
    } catch (reason) {
      setError(errorMessage(reason, 'Could not load your GridQuest progress.'));
    }
  }, [authenticated, loadLeaderboard]);

  useEffect(() => { void loadProgress(); }, [loadProgress]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadTodayMission();
      void loadProgress();
    }, millisecondsUntilNextIstMidnight());
    return () => window.clearTimeout(timer);
  }, [loadProgress, loadTodayMission]);

  const step = mission?.steps[stepIndex];

  useEffect(() => () => {
    if (audioContext.current) void audioContext.current.close();
  }, []);

  function playSound(kind: 'tap' | 'complete') {
    if (!soundEnabled || typeof window === 'undefined') return;
    try {
      const context = audioContext.current ?? new window.AudioContext();
      audioContext.current = context;
      if (context.state === 'suspended') void context.resume();
      const notes = kind === 'complete' ? [523.25, 659.25, 783.99] : [587.33];
      notes.forEach((frequency, index) => {
        const start = context.currentTime + index * 0.1;
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(frequency, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.045, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.2);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.22);
      });
    } catch (reason) {
      setSoundEnabled(false);
      setError(errorMessage(reason, 'Sound effects are not available in this browser.'));
    }
  }

  async function getGuideHint() {
    if (!mission || !step) return;
    setGuideLoading(true);
    setGuideHint('');
    setError('');
    try {
      const data = await api<{ hint: string }>('/awareness/gridquest/hint', {
        method: 'POST',
        json: { missionId: mission.id, stepIndex, locale },
      });
      setGuideHint(data.hint);
    } catch (reason) {
      setError(errorMessage(reason, 'The Energy Guide could not load a hint.'));
    } finally {
      setGuideLoading(false);
    }
  }

  async function recordModuleVisit(module: QuestModule) {
    if (!authenticated) return;
    try {
      await api('/awareness/gridquest/visit', { method: 'POST', json: { module } });
      setProgress((current) => current && current.moduleStamps.includes(module)
        ? current
        : current ? { ...current, moduleStamps: [...current.moduleStamps, module] } : current);
    } catch (reason) {
      setError(errorMessage(reason, `Could not save your ${moduleLabels[module]} Passport stamp.`));
    }
  }

  function chooseOption(optionIndex: number) {
    playSound('tap');
    setChoices((current) => {
      const next = [...current];
      next[stepIndex] = optionIndex;
      return next;
    });
  }

  function advanceStep() {
    if (choices[stepIndex] === undefined || !mission) return;
    setGuideHint('');
    setStepIndex((current) => Math.min(current + 1, mission.steps.length));
  }

  function restartMission() {
    setStepIndex(0);
    setChoices([]);
    setResult(null);
    setGuideHint('');
    setError('');
  }

  async function submitMission() {
    if (!mission || choices.length !== mission.steps.length || choices.some((choice) => choice === undefined)) return;
    if (!authenticated) {
      setError('Log in to save your score, streak, and Energy Passport.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const nextResult = await api<QuestResult>('/awareness/gridquest/attempt', {
        method: 'POST',
        json: { missionId: mission.id, choices },
      });
      setResult(nextResult);
      playSound('complete');
      await loadProgress();
    } catch (reason) {
      setError(errorMessage(reason, 'Could not submit today’s mission.'));
    } finally {
      setSubmitting(false);
    }
  }

  function changePeriod(nextPeriod: QuestPeriod) {
    setPeriod(nextPeriod);
  }

  async function shareResult() {
    if (!mission || !result) return;
    const grid = result.review.map((item) => item.correct ? '🟩' : '🟥').join('');
    const text = `EnergiaHub GridQuest · ${mission.date}\n${grid}\n${result.scorePct}% energy-ready · ${result.pointsEarned} XP`;
    setShareStatus('');
    try {
      const nativeShare: unknown = Reflect.get(navigator, 'share');
      if (typeof nativeShare === 'function') {
        await Reflect.apply(nativeShare, navigator, [{ title: 'GridQuest result', text }]);
        setShareStatus('Result shared.');
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setShareStatus('Emoji result copied.');
      }
      else throw new Error('Sharing is not supported in this browser.');
    } catch (reason) {
      if (reason instanceof Error && reason.name === 'AbortError') return;
      setError(errorMessage(reason, 'Could not share the result.'));
    }
  }

  function downloadResultCard() {
    if (!mission || !result) return;
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 630;
    const context = canvas.getContext('2d');
    if (!context) {
      setError('Could not create the share card in this browser.');
      return;
    }

    const gradient = context.createLinearGradient(0, 0, 1200, 630);
    gradient.addColorStop(0, '#047857');
    gradient.addColorStop(1, '#0f172a');
    context.fillStyle = gradient;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#a7f3d0';
    context.font = 'bold 26px sans-serif';
    context.fillText('ENERGIAHUB · DAILY CITY MISSION', 80, 90);
    context.fillStyle = '#ffffff';
    context.font = 'bold 58px sans-serif';
    context.fillText(mission.title.slice(0, 30), 80, 190);
    context.font = 'bold 96px sans-serif';
    context.fillText(`${result.scorePct}%`, 80, 330);
    context.font = '28px sans-serif';
    context.fillText(`Energy-ready · +${result.pointsEarned} XP`, 85, 380);
    result.review.forEach((item, index) => {
      const x = 90 + index * 125;
      context.fillStyle = item.correct ? '#34d399' : '#fbbf24';
      context.fillRect(x, 455, 76, 76);
      context.fillStyle = '#064e3b';
      context.font = 'bold 42px sans-serif';
      context.fillText(item.correct ? '✓' : '×', x + 20, 508);
    });
    context.fillStyle = '#d1fae5';
    context.font = '22px sans-serif';
    context.fillText(`${mission.date} · Solve the mission. Explore clean energy.`, 80, 580);

    canvas.toBlob((blob) => {
      if (!blob) {
        setError('Could not export the GridQuest share card.');
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `gridquest-${mission.date}.png`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setShareStatus('PNG share card downloaded.');
    }, 'image/png');
  }

  if (loading) {
    return <Card className="flex items-center gap-3"><Spinner /><span className="text-sm text-slate-600">Preparing today’s city mission…</span></Card>;
  }
  if (!mission) return error ? <Card><p role="alert" className="text-sm text-red-700">{error}</p></Card> : null;

  const visibleLeaders = leaders.slice(0, 5);
  const myEntry = leaders.find((leader) => leader.isMe);
  if (myEntry && !visibleLeaders.some((leader) => leader.isMe)) visibleLeaders.push(myEntry);

  return (
    <section aria-labelledby="gridquest-title" className="relative space-y-4">
      {result && (
        <div className="gridquest-confetti" aria-hidden="true">
          {Array.from({ length: 28 }, (_, index) => (
            <span
              key={index}
              className="gridquest-confetti-piece"
              style={{
                left: `${(index * 37) % 100}%`,
                backgroundColor: ['#34d399', '#fbbf24', '#38bdf8', '#fb7185'][index % 4],
                animationDelay: `${(index % 7) * 90}ms`,
              }}
            />
          ))}
        </div>
      )}
      <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-700 via-teal-800 to-slate-950 p-5 text-white shadow-lg sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-200">Today’s interactive city mission</p>
            <h2 id="gridquest-title" className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">GridQuest: Save the City</h2>
            <p className="mt-2 text-sm leading-6 text-emerald-50/90">{mission.briefing}</p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-pressed={soundEnabled}
              onClick={() => { setError(''); setSoundEnabled((enabled) => !enabled); }}
              className="rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-bold hover:bg-white/20"
            >
              {soundEnabled ? '🔊 Sound on' : '🔇 Sound off'}
            </button>
            <div className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-center">
              <p className="motion-safe:animate-pulse text-2xl" aria-hidden="true">🔥</p>
              <p className="text-xl font-black tabular-nums">{progress?.currentStreak ?? 0}</p>
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-100">day streak</p>
            </div>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          {mission.steps.map((item, index) => (
            <span key={item.id} className={`rounded-full border px-3 py-1 text-xs font-bold ${index < stepIndex || result ? 'border-emerald-200 bg-emerald-300/20 text-white' : 'border-white/20 bg-black/10 text-emerald-50'}`}>
              {index < stepIndex || result ? '✓ ' : `${index + 1}. `}{item.moduleLabel}
            </span>
          ))}
        </div>
        {!authenticated && <p className="mt-4 text-xs text-emerald-100">Play the mission, then log in to save your XP, streak, and Passport stamps.</p>}
      </div>

      {authenticated && progress?.todayCompleted && !result && (
        <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
          You completed today’s mission with {progress.todayScorePct}% accuracy. Replay for practice—daily XP is awarded once. The next daily mission unlocks tomorrow at 12:00 AM IST.
        </p>
      )}
      {error && <Card><p role="alert" className="text-sm text-red-700">{error}</p></Card>}

      {result ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(260px,0.7fr)]">
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-black uppercase tracking-wider text-emerald-700">Mission debrief</p>
                <h3 className="mt-1 text-2xl font-black text-slate-950">{result.scorePct}% energy-ready</h3>
                <p className="mt-1 text-sm text-slate-600">{result.correctCount} of {result.totalCount} decisions were correct · {result.pointsEarned} XP earned</p>
                <p className="mt-2 text-xs font-semibold text-emerald-800">The next daily mission unlocks tomorrow at 12:00 AM IST.</p>
              </div>
              <span className="motion-safe:animate-pulse rounded-2xl bg-amber-50 px-4 py-3 text-center text-2xl" aria-label={`${progress?.currentStreak ?? 0} day streak`}>
                🔥 <span className="text-lg font-black text-amber-900">{progress?.currentStreak ?? 0}</span>
              </span>
            </div>
            <div
              className="mt-4 h-3 overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-label="Mission score"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={result.scorePct}
            >
              <div className="gridquest-xp-fill h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400" style={{ width: `${result.scorePct}%` }} />
            </div>
            <p className="mt-2 text-xs font-bold text-slate-500">Daily result grid: <span aria-label={result.review.map((item) => item.correct ? 'correct' : 'review').join(', ')}>{result.review.map((item) => item.correct ? '🟩' : '🟥').join(' ')}</span></p>
            {result.notice && <p className="mt-4 rounded-xl bg-sky-50 p-3 text-sm text-sky-900">{result.notice}</p>}
            <div className="mt-5 space-y-3">
              {result.review.map((item) => (
                <div key={item.module} className={`rounded-xl p-3 ${item.correct ? 'bg-emerald-50' : 'bg-amber-50'}`}>
                  <p className="text-xs font-black uppercase tracking-wide text-slate-500">{item.moduleLabel} · {item.correct ? 'Correct' : 'Learn from this'}</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">{item.prompt}</p>
                  <p className="mt-1 text-sm text-slate-700">{localizedExplanation(item.id, item.explanation, locale)}</p>
                </div>
              ))}
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={restartMission}>Practice again</Button>
              <Button variant="secondary" onClick={() => void shareResult()}>Share result</Button>
              <Button variant="secondary" onClick={downloadResultCard}>Download result card</Button>
            </div>
            {shareStatus && <p role="status" className="mt-3 text-xs font-semibold text-emerald-700">{shareStatus}</p>}
          </Card>

          <Card>
            <p className="text-xs font-black uppercase tracking-wider text-emerald-700">Energy Passport</p>
            <h3 className="mt-1 text-xl font-black text-slate-950">Explore the modules</h3>
            <p className="mt-1 text-sm text-slate-600">Open a real module to earn its Passport stamp.</p>
            <div className="mt-4 space-y-2">
              {mission.steps.map((item) => {
                const visited = progress?.moduleStamps.includes(item.module) ?? false;
                return (
                  <Link
                    key={item.module}
                    href={item.href}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => void recordModuleVisit(item.module)}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-sm font-bold text-slate-800 transition hover:border-emerald-300 hover:bg-emerald-50"
                  >
                    <span>{item.moduleLabel}</span><span className={visited ? 'text-emerald-700' : 'text-slate-400'}>{visited ? '✓ Stamped' : 'Explore ↗'}</span>
                  </Link>
                );
              })}
            </div>
            <p className="mt-4 text-xs text-slate-500">Best daily streak: {progress?.bestStreak ?? 0} days</p>
          </Card>
        </div>
      ) : step ? (
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-emerald-700">Decision {stepIndex + 1} of {mission.steps.length} · {step.moduleLabel}</p>
              <h3 className="mt-2 max-w-3xl text-xl font-black leading-snug text-slate-950">{step.prompt}</h3>
            </div>
            <Link
              href={step.href}
              target="_blank"
              rel="noreferrer"
              onClick={() => void recordModuleVisit(step.module)}
              className="rounded-xl border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-50"
            >
              Explore {step.moduleLabel} ↗
            </Link>
          </div>
          <div className="mt-5 grid gap-3">
            {step.options.map((option, index) => (
              <button
                key={option}
                type="button"
                aria-pressed={choices[stepIndex] === index}
                onClick={() => chooseOption(index)}
                className={`rounded-2xl border p-4 text-left text-sm font-semibold transition ${choices[stepIndex] === index ? 'border-emerald-600 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-100' : 'border-slate-200 text-slate-700 hover:border-emerald-300 hover:bg-slate-50'}`}
              >
                <span className="mr-3 inline-grid h-7 w-7 place-items-center rounded-full bg-white text-xs font-black text-emerald-800 shadow-sm">{String.fromCharCode(65 + index)}</span>{option}
              </button>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <Button type="button" variant="secondary" disabled={!authenticated} onClick={() => void getGuideHint()} loading={guideLoading}>Get an Energy Guide hint</Button>
            <Button type="button" onClick={advanceStep} disabled={choices[stepIndex] === undefined}>
              {stepIndex === mission.steps.length - 1 ? 'Review mission →' : 'Next decision →'}
            </Button>
          </div>
          {!authenticated && <p className="mt-2 text-xs text-slate-500">Log in to ask the Energy Guide for a hint.</p>}
          {guideHint && (
            <p role="status" className="mt-4 rounded-xl bg-sky-50 p-3 text-sm text-sky-950">
              <strong>Energy Guide:</strong> {guideHint}
            </p>
          )}
        </Card>
      ) : (
        <Card>
          <p className="text-xs font-black uppercase tracking-wider text-emerald-700">Final check</p>
          <h3 className="mt-1 text-xl font-black text-slate-950">Ready for the mission debrief?</h3>
          <p className="mt-1 text-sm text-slate-600">Your choices are scored on the server. Complete the mission to see the explanations and earn up to 30 XP.</p>
          <div className="mt-4 space-y-2">
            {mission.steps.map((item, index) => (
              <button key={item.id} type="button" onClick={() => setStepIndex(index)} className="flex w-full items-center justify-between rounded-xl bg-slate-50 p-3 text-left text-sm hover:bg-emerald-50">
                <span><strong>{item.moduleLabel}:</strong> {item.options[choices[index]]}</span><span className="ml-2 text-emerald-700">Edit</span>
              </button>
            ))}
          </div>
          {authenticated ? (
            <Button className="mt-5" onClick={() => void submitMission()} loading={submitting}>Complete mission</Button>
          ) : (
            <Link href="/login" className="mt-5 inline-flex rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800">Log in to save and earn XP</Link>
          )}
        </Card>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-xs font-black uppercase tracking-wider text-emerald-700">Community challenge</p><h3 className="mt-1 text-lg font-black text-slate-950">GridQuest leaderboard</h3></div>
          <div className="inline-flex rounded-xl bg-slate-100 p-1" role="group" aria-label="GridQuest leaderboard period">
            {(['daily', 'weekly', 'alltime'] as const).map((value) => (
              <button key={value} type="button" aria-pressed={period === value} onClick={() => void changePeriod(value)} className={`rounded-lg px-3 py-1.5 text-xs font-bold capitalize ${period === value ? 'bg-white text-emerald-800 shadow-sm' : 'text-slate-600'}`}>{value}</button>
            ))}
          </div>
        </div>
        {!authenticated ? (
          <p className="mt-3 text-sm text-slate-600"><Link href="/login" className="font-bold text-emerald-700 underline">Log in</Link> to see your community ranking.</p>
        ) : leaders.length ? (
          <ol className="mt-3 divide-y divide-slate-100">
            {visibleLeaders.map((leader) => (
              <li key={leader.rank} className={`flex items-center gap-3 py-2 text-sm ${leader.isMe ? 'font-bold text-emerald-900' : 'text-slate-700'}`}>
                <span className="w-8 font-black text-slate-400">#{leader.rank}</span><span className="min-w-0 flex-1 truncate">{leader.name}{leader.isMe ? ' · You' : ''}</span><span className="font-black tabular-nums">{leader.points} XP · {leader.activities} plays</span>
              </li>
            ))}
          </ol>
        ) : (
          <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
            {isDemoAccount
              ? 'Seeded demo accounts are excluded from member rankings.'
              : myName
              ? <><strong className="text-slate-900">{myName}</strong> · Not ranked yet. Complete a GridQuest mission to join the live leaderboard.</>
              : 'No GridQuest scores have been recorded for this period yet.'}
          </div>
        )}
        {authenticated && myRank !== null && <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-900">Your {period} standing: {myName} · #{myRank} · {myPoints} XP</p>}
        {authenticated && <p className="mt-3 text-xs text-slate-500">Only your shortened name is shown. Scores combine daily Arcade XP, not speed.</p>}
      </Card>
    </section>
  );
}
