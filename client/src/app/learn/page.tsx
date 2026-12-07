'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Spinner } from '@/components/ui/Spinner';
import { GridQuest } from '@/components/awareness/GridQuest';
import { EnergiaArcade } from '@/components/awareness/EnergiaArcade';

type QuizSummary = { id: string; slug: string; title: string; description: string; locale: string; category: string; questionCount: number };
type Quiz = Omit<QuizSummary, 'questionCount'> & { questions: Array<{ prompt: string; options: string[] }> };
type AttemptResult = {
  attempt: { scorePct: number; correctCount: number; totalCount: number };
  pointsEarned: number;
  certificateEligible: boolean;
  review: Array<{ prompt: string; selectedIndex: number; correctIndex: number; correct: boolean; explanation: string }>;
};
type AttemptHistory = { id: string; scorePct: number; pointsEarned: number; createdAt: string; quiz: { title: string; locale: string } };
type PuzzleId = 'gridquest' | 'wattle' | 'showdown';

const puzzleGames: Array<{ id: PuzzleId; logo: string; name: string; subtitle: string; tone: string }> = [
  { id: 'gridquest', logo: '🏙️', name: 'GridQuest', subtitle: 'Save the City', tone: 'from-cyan-500 to-blue-700' },
  { id: 'wattle', logo: '🔤', name: 'Watt-le', subtitle: 'Daily energy word', tone: 'from-amber-400 to-orange-600' },
  { id: 'showdown', logo: '⚡', name: 'Appliance Showdown', subtitle: 'Spot the energy use', tone: 'from-emerald-400 to-teal-700' },
];

export default function LearnPage() {
  const { user, loading: authLoading } = useAuth();
  const [locale, setLocale] = useState<'en' | 'hi' | 'kn'>('en');
  const [activePuzzle, setActivePuzzle] = useState<PuzzleId>('wattle');
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [attempts, setAttempts] = useState<AttemptHistory[]>([]);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadQuizzes = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api<{ quizzes: QuizSummary[] }>(`/awareness/quizzes?locale=${locale}`);
      setQuizzes(data.quizzes);
      setQuiz(null);
      setResult(null);
    } catch (reason) {
      setError(errorMessage(reason, 'Could not load learning quizzes.'));
    } finally {
      setLoading(false);
    }
  }, [locale]);

  const loadAttempts = useCallback(async () => {
    if (!user) {
      setAttempts([]);
      return;
    }
    try {
      const data = await api<{ attempts: AttemptHistory[] }>('/awareness/attempts/mine');
      setAttempts(data.attempts);
    } catch (reason) {
      setError(errorMessage(reason, 'Could not load your quiz history.'));
    }
  }, [user]);

  useEffect(() => { void loadQuizzes(); }, [loadQuizzes]);
  useEffect(() => { if (!authLoading) void loadAttempts(); }, [authLoading, loadAttempts]);

  async function openQuiz(slug: string) {
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const data = await api<{ quiz: Quiz }>(`/awareness/quizzes/${slug}`);
      setQuiz(data.quiz);
      setAnswers(Array(data.quiz.questions.length).fill(-1));
    } catch (reason) {
      setError(errorMessage(reason, 'Could not open this quiz.'));
    } finally {
      setLoading(false);
    }
  }

  async function submitQuiz(event: React.FormEvent) {
    event.preventDefault();
    if (!quiz) return;
    if (answers.some((answer) => answer < 0)) {
      setError('Answer each question before submitting.');
      return;
    }
    if (!user) {
      setError('Log in to submit your answers and earn points.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const data = await api<AttemptResult>(`/awareness/quizzes/${quiz.slug}/attempt`, {
        method: 'POST',
        json: { answers },
      });
      setResult(data);
      await loadAttempts();
    } catch (reason) {
      setError(errorMessage(reason, 'Could not submit your answers.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="max-w-3xl">
        <p className="text-sm font-bold uppercase tracking-widest text-emerald-700">EnergiaHub learning</p>
        <h1 className="mt-2 text-3xl font-black text-slate-950">Puzzle Section</h1>
        <p className="mt-2 text-slate-600">Choose a game, build clean-energy know-how, and earn XP. Explanations are available in English, Hindi, or Kannada.</p>
      </header>

      <div className="flex flex-wrap items-end gap-3 print:hidden">
        <Select label="Explanation & quiz language" value={locale} onChange={(event) => {
          const value = event.target.value;
          if (value === 'en' || value === 'hi' || value === 'kn') setLocale(value);
        }} options={[
          { value: 'en', label: 'English' }, { value: 'hi', label: 'हिन्दी' }, { value: 'kn', label: 'ಕನ್ನಡ' },
        ]} />
        {quiz && <Button variant="secondary" onClick={() => { setQuiz(null); setResult(null); }}>All quizzes</Button>}
      </div>

      <section aria-label="Puzzle Section" className="grid gap-4 lg:grid-cols-[250px_minmax(0,1fr)]">
        <nav aria-label="Choose a puzzle" className="flex snap-x gap-3 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
          {puzzleGames.map((puzzle) => (
            <button
              key={puzzle.id}
              type="button"
              aria-pressed={activePuzzle === puzzle.id}
              onClick={() => setActivePuzzle(puzzle.id)}
              className={`flex min-w-[205px] snap-start items-center gap-3 rounded-2xl border p-3 text-left transition lg:min-w-0 ${activePuzzle === puzzle.id ? 'border-emerald-700 bg-emerald-50 shadow-sm ring-2 ring-emerald-100' : 'border-slate-200 bg-white hover:border-emerald-300 hover:bg-emerald-50/50'}`}
            >
              <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-gradient-to-br ${puzzle.tone} text-2xl shadow-sm`} aria-hidden="true">{puzzle.logo}</span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-black text-slate-900">{puzzle.name}</span>
                <span className="mt-0.5 block truncate text-xs text-slate-500">{puzzle.subtitle}</span>
              </span>
            </button>
          ))}
        </nav>
        <div className="min-w-0">
          {activePuzzle === 'gridquest'
            ? <GridQuest authenticated={Boolean(user && !authLoading)} locale={locale} />
            : <EnergiaArcade authenticated={Boolean(user && !authLoading)} language={locale} game={activePuzzle} />}
          {locale !== 'en' && <p className="mt-3 text-xs text-slate-500">Game explanations and Energy Guide hints use the selected language. Some game instructions and quiz questions remain in English.</p>}
        </div>
      </section>

      {error && <Card><p role="alert" className="text-sm text-red-700">{error}</p>{!user && <Link href="/login" className="mt-2 inline-block text-sm font-bold text-emerald-700 underline">Log in</Link>}</Card>}
      {loading && <div className="flex items-center gap-3 py-8"><Spinner /><span className="text-sm text-slate-600">Loading learning content…</span></div>}

      {!loading && !quiz && (
        quizzes.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {quizzes.map((item) => (
              <Card key={item.id}>
                <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">{item.category} · {item.questionCount} questions</p>
                <h2 className="mt-2 text-xl font-bold text-slate-900">{item.title}</h2>
                <p className="mt-2 text-sm text-slate-600">{item.description}</p>
                <Button className="mt-4" onClick={() => void openQuiz(item.slug)}>Start quiz</Button>
              </Card>
            ))}
          </div>
        ) : !error ? <Card>No quizzes are available in this language yet.</Card> : null
      )}

      {quiz && !result && !loading && (
        <Card className="print:hidden">
          <h2 className="text-xl font-bold">{quiz.title}</h2>
          <p className="mt-1 text-sm text-slate-600">{quiz.description}</p>
          <form onSubmit={submitQuiz} className="mt-5 space-y-5">
            {quiz.questions.map((question, questionIndex) => (
              <fieldset key={`${quiz.id}-${questionIndex}`} className="rounded-xl border border-slate-200 p-4">
                <legend className="px-1 font-semibold text-slate-900">{questionIndex + 1}. {question.prompt}</legend>
                <div className="mt-2 space-y-2">
                  {question.options.map((option, optionIndex) => (
                    <label key={optionIndex} className="flex cursor-pointer items-start gap-2 rounded-lg p-2 hover:bg-slate-50">
                      <input
                        type="radio"
                        name={`question-${questionIndex}`}
                        value={optionIndex}
                        checked={answers[questionIndex] === optionIndex}
                        onChange={() => setAnswers((current) => current.map((answer, index) => index === questionIndex ? optionIndex : answer))}
                        className="mt-1 accent-emerald-600"
                      />
                      <span className="text-sm text-slate-700">{option}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
            <Button type="submit" loading={submitting}>Submit answers</Button>
            {!user && <p className="text-sm text-slate-600">You can preview the quiz while signed out. <Link className="font-semibold text-emerald-700 underline" href="/login">Log in</Link> to submit it and earn points.</p>}
          </form>
        </Card>
      )}

      {quiz && result && (
        <section className="space-y-4">
          <Card className="print:hidden">
            <h2 className="text-2xl font-extrabold">Score: {result.attempt.scorePct}%</h2>
            <p className="mt-1 text-slate-600">{result.attempt.correctCount} of {result.attempt.totalCount} correct · {result.pointsEarned} XP earned</p>
            {result.certificateEligible
              ? <Button className="mt-4" onClick={() => window.print()}>Print / save certificate PDF</Button>
              : <p className="mt-4 text-sm text-slate-600">Score 80% or higher to earn a certificate. Review the explanations and try again.</p>}
          </Card>
          {result.certificateEligible && (
            <Card className="hidden border-4 border-emerald-600 p-10 text-center print:block">
              <p className="text-sm font-bold uppercase tracking-[0.3em] text-emerald-700">EnergiaHub · Clean Energy Learning</p>
              <h2 className="mt-12 text-4xl font-black">Certificate of Completion</h2>
              <p className="mt-6 text-lg">This certifies that</p>
              <p className="mt-2 text-3xl font-bold">{user?.name}</p>
              <p className="mt-6 text-lg">completed <strong>{quiz.title}</strong> with a score of {result.attempt.scorePct}%.</p>
              <p className="mt-12 text-sm text-slate-500">{new Date().toLocaleDateString()}</p>
            </Card>
          )}
          <Card className="print:hidden">
            <h3 className="font-bold">Answer review</h3>
            <div className="mt-3 space-y-3">
              {result.review.map((item, index) => (
                <div key={index} className={`rounded-xl p-3 ${item.correct ? 'bg-emerald-50' : 'bg-amber-50'}`}>
                  <p className="font-semibold">{item.correct ? 'Correct' : 'Review'}: {item.prompt}</p>
                  <p className="mt-1 text-sm text-slate-700">{item.explanation}</p>
                </div>
              ))}
            </div>
          </Card>
        </section>
      )}

      {user && !authLoading && (
        <Card className="print:hidden">
          <h2 className="font-bold">My learning history</h2>
          {!attempts.length ? <p className="mt-2 text-sm text-slate-600">Your completed quizzes will appear here.</p> : (
            <ul className="mt-3 divide-y divide-slate-100">
              {attempts.slice(0, 10).map((attempt) => <li key={attempt.id} className="flex justify-between gap-3 py-2 text-sm"><span>{attempt.quiz.title}</span><span className="text-slate-600">{attempt.scorePct}% · +{attempt.pointsEarned} XP</span></li>)}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
