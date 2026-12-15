import { describe, expect, it } from 'vitest';
import { hintPenaltyFraction, levelFromXp, levelProgress, scoreAnswer, speedBonus, streakMultiplier, studyStreak, xpForLevel } from '../scoring';

const base = { difficulty: 'medium' as const, elapsedMs: 20_000, timeLimitMs: 20_000, streak: 1, hints: 0, fixedCost: 0 };

describe('scoring', () => {
  it('streak multipliers x1 / x1.5 / x2 / x3', () => {
    expect(streakMultiplier(1)).toBe(1);
    expect(streakMultiplier(3)).toBe(1.5);
    expect(streakMultiplier(6)).toBe(2);
    expect(streakMultiplier(10)).toBe(3);
  });
  it('speed bonus decreases with time', () => {
    expect(speedBonus(0, 20_000)).toBe(10);
    expect(speedBonus(10_000, 20_000)).toBe(5);
    expect(speedBonus(30_000, 20_000)).toBe(0);
  });
  it('points depend on difficulty', () => {
    expect(scoreAnswer({ ...base, verdict: 'correct', difficulty: 'easy' }).total).toBe(10);
    expect(scoreAnswer({ ...base, verdict: 'correct', difficulty: 'hard' }).total).toBe(20);
  });
  it('"almost" earns half points', () => {
    const full = scoreAnswer({ ...base, verdict: 'correct' }).total;
    const half = scoreAnswer({ ...base, verdict: 'almost' }).total;
    expect(full).toBe(15);
    expect(half).toBe(8);
  });
  it('incorrect earns zero', () => {
    expect(scoreAnswer({ ...base, verdict: 'incorrect' }).total).toBe(0);
  });
  it('help penalty is applied BEFORE the streak multiplier', () => {
    // base 15, 1 hint = -30% -> 10.5, x2 streak -> 21
    expect(scoreAnswer({ ...base, verdict: 'correct', hints: 1, streak: 6 }).total).toBe(21);
    // fixed cost 3: (15 - 3) * 2 = 24
    expect(scoreAnswer({ ...base, verdict: 'correct', fixedCost: 3, streak: 6 }).total).toBe(24);
  });
  it('penalty capped at 60% (Easy lower)', () => {
    expect(hintPenaltyFraction(1, 'medium')).toBeCloseTo(0.3);
    expect(hintPenaltyFraction(5, 'medium')).toBeCloseTo(0.6);
    expect(hintPenaltyFraction(5, 'easy')).toBeCloseTo(0.4);
    expect(hintPenaltyFraction(1, 'easy')).toBeCloseTo(0.2);
  });
  it('never below zero', () => {
    const r = scoreAnswer({ ...base, verdict: 'almost', hints: 5, fixedCost: 100, streak: 10 });
    expect(r.total).toBe(0);
  });
});

describe('levels', () => {
  it('derives level from XP', () => {
    expect(levelFromXp(0)).toBe(1);
    expect(levelFromXp(99)).toBe(1);
    expect(levelFromXp(100)).toBe(2);
    expect(levelFromXp(xpForLevel(7))).toBe(7);
    expect(levelFromXp(xpForLevel(7) - 1)).toBe(6);
    expect(levelProgress(150)).toMatchObject({ level: 2, current: 50, needed: 200 });
  });
});

describe('study streak', () => {
  const day = (a: number) => ({ words: ['x'], answers: a, correct: 0, xp: 0 });
  it('counts consecutive days ending today or yesterday', () => {
    const now = new Date(2026, 2, 10, 12);
    expect(studyStreak({ '2026-03-10': day(3), '2026-03-09': day(1), '2026-03-07': day(5) }, now)).toBe(2);
    expect(studyStreak({ '2026-03-09': day(1), '2026-03-08': day(1) }, now)).toBe(2);
    expect(studyStreak({ '2026-03-08': day(1) }, now)).toBe(0);
  });
});
