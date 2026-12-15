// Answer checking with alternatives and Levenshtein tolerance per difficulty.
import type { Difficulty, Verdict } from '../types';
import { DIFFICULTY, TOLERANCE_NONE_MAX_LEN, TOLERANCE_ONE_MAX_LEN } from './config';
import { displayAlternative, normalizeAnswer, splitAlternatives } from './normalize';

export interface CheckResult {
  verdict: Verdict;
  /** All accepted answers, for display. */
  accepted: string[];
  /** The alternative closest to the input (display form). */
  closest: string;
  distance: number;
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const ac = Array.from(a);
  const bc = Array.from(b);
  if (ac.length === 0) return bc.length;
  if (bc.length === 0) return ac.length;
  let prev = new Array<number>(bc.length + 1);
  let curr = new Array<number>(bc.length + 1);
  for (let j = 0; j <= bc.length; j++) prev[j] = j;
  for (let i = 1; i <= ac.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= bc.length; j++) {
      const cost = ac[i - 1] === bc[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[bc.length];
}

/** Tolerance for a given target, reduced for very short answers. */
export function effectiveTolerance(target: string, difficulty: Difficulty): number {
  const base = DIFFICULTY[difficulty].levenshteinTolerance;
  const len = Array.from(target.replace(/\s/g, '')).length;
  if (len <= TOLERANCE_NONE_MAX_LEN) return 0;
  if (len <= TOLERANCE_ONE_MAX_LEN) return Math.min(base, 1);
  return base;
}

export function acceptedAnswers(field: string): string[] {
  return splitAlternatives(field).map(displayAlternative);
}

/**
 * Check user input against an answer field ("a / b ; c").
 * Every alternative is compared separately; the best match wins.
 */
export function checkAnswer(input: string, field: string, difficulty: Difficulty, extraAccepted: string[] = []): CheckResult {
  const fold = DIFFICULTY[difficulty].foldDiacritics;
  const alternatives = [...splitAlternatives(field), ...extraAccepted];
  const accepted = Array.from(new Set(alternatives.map(displayAlternative)));
  const given = normalizeAnswer(input, { fold });
  if (!given) {
    return { verdict: 'incorrect', accepted, closest: accepted[0] ?? '', distance: Infinity };
  }
  let best = { distance: Infinity, alt: accepted[0] ?? '', tolerance: 0 };
  for (const alt of alternatives) {
    const target = normalizeAnswer(alt, { fold });
    if (!target) continue;
    const distance = levenshtein(given, target);
    if (distance < best.distance) {
      best = { distance, alt: displayAlternative(alt), tolerance: effectiveTolerance(target, difficulty) };
    }
    if (distance === 0) break;
  }
  let verdict: Verdict = 'incorrect';
  if (best.distance === 0) verdict = 'correct';
  else if (best.distance <= best.tolerance) verdict = 'almost';
  return { verdict, accepted, closest: best.alt, distance: best.distance };
}
