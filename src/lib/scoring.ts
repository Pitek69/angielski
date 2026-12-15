// Points, streak multiplier, help penalties, XP levels, study streak.
import type { DayActivity, Difficulty, Verdict } from '../types';
import {
  ALMOST_FACTOR,
  DIFFICULTY,
  HINT_PENALTY,
  SPEED_BONUS_MAX,
  STREAK_MULTIPLIERS,
  UNTIMED_SPEED_REFERENCE_MS,
  XP_LEVEL_STEP,
} from './config';
import { addDays, dayKey, startOfDay } from './dates';

export function streakMultiplier(streak: number): number {
  for (const s of STREAK_MULTIPLIERS) if (streak >= s.minStreak) return s.multiplier;
  return 1;
}

export function speedBonus(elapsedMs: number, timeLimitMs: number | null): number {
  const limit = timeLimitMs ?? UNTIMED_SPEED_REFERENCE_MS;
  if (limit <= 0) return 0;
  const remaining = Math.max(0, limit - Math.max(0, elapsedMs));
  return Math.round(SPEED_BONUS_MAX * (remaining / limit));
}

/** Fraction of points removed for hints (letters, words, 50/50), capped per difficulty. */
export function hintPenaltyFraction(hints: number, difficulty: Difficulty): number {
  const { perHint, cap } = HINT_PENALTY[difficulty];
  return Math.min(cap, Math.max(0, hints) * perHint);
}

export interface ScoreInput {
  verdict: Verdict;
  difficulty: Difficulty;
  elapsedMs: number;
  timeLimitMs: number | null;
  /** Streak including this answer (0 if this answer breaks it). */
  streak: number;
  hints: number;
  /** Fixed point cost (e.g. pronunciation), subtracted before the multiplier. */
  fixedCost: number;
  /** Override base points (flashcards / pairs). */
  basePoints?: number;
  noSpeedBonus?: boolean;
}

export interface ScoreBreakdown {
  base: number;
  speed: number;
  penalty: number;
  multiplier: number;
  total: number;
}

/**
 * total = max(0, (base + speed) * verdictFactor * (1 - hintPenalty) - fixedCost) * streakMultiplier.
 * Penalties are applied BEFORE the multiplier and the result is never below zero.
 */
export function scoreAnswer(input: ScoreInput): ScoreBreakdown {
  const base = input.basePoints ?? DIFFICULTY[input.difficulty].basePoints;
  if (input.verdict === 'incorrect') return { base, speed: 0, penalty: 0, multiplier: 1, total: 0 };
  const speed = input.noSpeedBonus ? 0 : speedBonus(input.elapsedMs, input.timeLimitMs);
  const factor = input.verdict === 'almost' ? ALMOST_FACTOR : 1;
  const raw = (base + speed) * factor;
  const afterHints = raw * (1 - hintPenaltyFraction(input.hints, input.difficulty));
  const afterCost = Math.max(0, afterHints - Math.max(0, input.fixedCost));
  const penalty = raw - afterCost;
  const multiplier = input.verdict === 'correct' ? streakMultiplier(input.streak) : 1;
  return { base, speed, penalty, multiplier, total: Math.max(0, Math.round(afterCost * multiplier)) };
}

// ---- Levels ----

/** Total XP required to reach a level (level 1 = 0 XP). */
export function xpForLevel(level: number): number {
  return (XP_LEVEL_STEP * level * (level - 1)) / 2;
}

export function levelFromXp(xp: number): number {
  const safe = Math.max(0, Number.isFinite(xp) ? xp : 0);
  // Solve STEP * L(L-1)/2 <= xp for the largest integer L.
  let level = Math.floor((1 + Math.sqrt(1 + (8 * safe) / XP_LEVEL_STEP)) / 2);
  while (xpForLevel(level + 1) <= safe) level++;
  while (level > 1 && xpForLevel(level) > safe) level--;
  return Math.max(1, level);
}

export function levelProgress(xp: number): { level: number; current: number; needed: number; fraction: number } {
  const level = levelFromXp(xp);
  const start = xpForLevel(level);
  const end = xpForLevel(level + 1);
  const current = Math.max(0, xp - start);
  const needed = end - start;
  return { level, current, needed, fraction: needed > 0 ? Math.min(1, current / needed) : 0 };
}

// ---- Study streak ----

function studied(day: DayActivity | undefined): boolean {
  return !!day && day.answers > 0;
}

/** Consecutive study days ending today (or yesterday, if today has no activity yet). */
export function studyStreak(activity: Record<string, DayActivity>, now: Date | number = Date.now()): number {
  let cursor = startOfDay(now);
  if (!studied(activity[dayKey(cursor)])) cursor = addDays(cursor, -1);
  let count = 0;
  while (studied(activity[dayKey(cursor)])) {
    count++;
    cursor = addDays(cursor, -1);
  }
  return count;
}

export function wordsStudiedOn(activity: Record<string, DayActivity>, now: Date | number = Date.now()): number {
  return activity[dayKey(now)]?.words.length ?? 0;
}
