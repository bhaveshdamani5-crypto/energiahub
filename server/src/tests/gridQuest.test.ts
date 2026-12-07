import { describe, expect, it } from 'vitest';
import {
  buildGridQuestMission,
  getGridQuestStreak,
  gradeGridQuest,
  localDateKey,
  publicGridQuestMission,
} from '../lib/gridQuest';

describe('GridQuest daily mission', () => {
  it('advances to the next mission at midnight in IST', () => {
    const beforeMidnight = new Date('2026-12-07T18:29:59.999Z');
    const afterMidnight = new Date('2026-12-07T18:30:00.000Z');

    expect(localDateKey(beforeMidnight)).toBe('2026-12-07');
    expect(localDateKey(afterMidnight)).toBe('2026-12-08');
    expect(buildGridQuestMission(afterMidnight).date).toBe('2026-12-08');
  });

  it('creates a shared date-based mission without exposing answers', () => {
    const date = new Date('2026-12-06T12:00:00.000Z');
    const first = buildGridQuestMission(date);
    const second = buildGridQuestMission(date);

    expect(first).toEqual(second);
    expect(first.id).toBe('gridquest-2026-12-06');
    expect(JSON.stringify(publicGridQuestMission(first))).not.toContain('answerIndex');
  });

  it('awards score for correct choices without speed affecting the result', () => {
    const mission = buildGridQuestMission(new Date('2026-12-06T12:00:00.000Z'));
    const correct = gradeGridQuest(mission, mission.steps.map((step) => step.answerIndex));
    const incorrect = gradeGridQuest(mission, mission.steps.map((step) => (step.answerIndex + 1) % step.options.length));

    expect(correct).toMatchObject({ correctCount: 4, scorePct: 100, points: 30 });
    expect(incorrect).toMatchObject({ correctCount: 0, scorePct: 0, points: 10 });
  });

  it('keeps current and best daily streaks separate', () => {
    const streak = getGridQuestStreak(
      ['2026-12-02', '2026-12-03', '2026-12-05'],
      new Date('2026-12-06T12:00:00.000Z'),
    );

    expect(streak).toEqual({ current: 1, best: 2 });
  });
});
