// Leitner box transitions and due dates.
import type { Box, Outcome, Word } from '../types';
import { BOX_INTERVAL_DAYS, MAX_BOX } from './config';
import { addDays, startOfDay } from './dates';

export function clampBox(n: number): Box {
  if (!Number.isFinite(n)) return 1;
  return Math.min(MAX_BOX, Math.max(1, Math.round(n))) as Box;
}

/** correct -> +1 (max 5); wrong -> 1; almost / helped / skipped -> stays. */
export function nextBox(box: Box, outcome: Outcome): Box {
  switch (outcome) {
    case 'correct':
      return clampBox(box + 1);
    case 'wrong':
      return 1;
    default:
      return box;
  }
}

export function intervalDays(box: Box): number {
  return BOX_INTERVAL_DAYS[box];
}

/** Calendar day when the word becomes due; null when never seen (due immediately). */
export function dueDate(word: Pick<Word, 'box' | 'lastSeen'>): Date | null {
  if (!word.lastSeen) return null;
  return addDays(startOfDay(word.lastSeen), intervalDays(word.box));
}

export function isDue(word: Pick<Word, 'box' | 'lastSeen'>, now: Date | number = Date.now()): boolean {
  const due = dueDate(word);
  if (!due) return true;
  return due.getTime() <= startOfDay(now).getTime();
}

/** Apply an answer outcome to a word, returning a new word object. Skips are not recorded. */
export function applyOutcome(word: Word, outcome: Outcome, now: Date | number = Date.now()): Word {
  if (outcome === 'skipped') return word;
  const iso = new Date(now).toISOString();
  return {
    ...word,
    box: nextBox(word.box, outcome),
    attempts: word.attempts + 1,
    correct: word.correct + (outcome === 'correct' || outcome === 'helped' ? 1 : 0),
    lastSeen: iso,
    lastWrong: outcome === 'wrong' ? iso : word.lastWrong,
  };
}

export function accuracy(word: Pick<Word, 'attempts' | 'correct'>): number | null {
  return word.attempts > 0 ? word.correct / word.attempts : null;
}
