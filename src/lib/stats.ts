// Aggregations for the stats screen and word list. Pure.
import type { DayActivity, SessionRecord, Word } from '../types';
import { ACCURACY_CHART_DAYS, HARDEST_MIN_ATTEMPTS, HARDEST_WORDS_COUNT, HEATMAP_WEEKS, MASTERED_MIN_BOX } from './config';
import { addDays, dayKey, startOfDay } from './dates';

export type WordStatus = 'new' | 'learning' | 'mastered';

export function wordStatus(w: Pick<Word, 'attempts' | 'box'>): WordStatus {
  if (w.attempts === 0) return 'new';
  return w.box >= MASTERED_MIN_BOX ? 'mastered' : 'learning';
}

export const STATUS_LABELS: Record<WordStatus, string> = { new: 'Nowe', learning: 'W nauce', mastered: 'Opanowane' };

export function wordsPerBox(words: readonly Word[]): [number, number, number, number, number] {
  const out: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  for (const w of words) out[w.box - 1]++;
  return out;
}

export interface AccuracyPoint {
  date: string;
  accuracy: number;
  questions: number;
}

/** Daily accuracy (weighted by questions) over the last N days that had sessions. */
export function accuracySeries(history: readonly SessionRecord[], maxDays = ACCURACY_CHART_DAYS): AccuracyPoint[] {
  const byDay = new Map<string, { correct: number; questions: number }>();
  for (const h of history) {
    if (h.questions === 0) continue;
    const k = dayKey(h.date);
    const d = byDay.get(k) ?? { correct: 0, questions: 0 };
    d.correct += h.accuracy * h.questions;
    d.questions += h.questions;
    byDay.set(k, d);
  }
  return Array.from(byDay.entries())
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .slice(-maxDays)
    .map(([date, d]) => ({ date, accuracy: d.correct / d.questions, questions: d.questions }));
}

export interface HeatCell {
  date: string;
  answers: number;
  words: number;
  future: boolean;
}

/** Calendar weeks (Monday first) ending with the current week; columns = weeks. */
export function heatmap(activity: Record<string, DayActivity>, now: Date | number = Date.now(), weeks = HEATMAP_WEEKS): HeatCell[][] {
  const today = startOfDay(now);
  const mondayOffset = (today.getDay() + 6) % 7;
  const lastMonday = addDays(today, -mondayOffset);
  const firstMonday = addDays(lastMonday, -7 * (weeks - 1));
  const cols: HeatCell[][] = [];
  for (let w = 0; w < weeks; w++) {
    const col: HeatCell[] = [];
    for (let d = 0; d < 7; d++) {
      const date = addDays(firstMonday, w * 7 + d);
      const key = dayKey(date);
      const a = activity[key];
      col.push({ date: key, answers: a?.answers ?? 0, words: a?.words.length ?? 0, future: date.getTime() > today.getTime() });
    }
    cols.push(col);
  }
  return cols;
}

export function heatLevel(answers: number): 0 | 1 | 2 | 3 | 4 {
  if (answers <= 0) return 0;
  if (answers < 10) return 1;
  if (answers < 30) return 2;
  if (answers < 60) return 3;
  return 4;
}

/** Words with the highest error rate (min attempts), ties by more attempts then lower box. */
export function hardestWords(words: readonly Word[], count = HARDEST_WORDS_COUNT): Word[] {
  return words
    .filter((w) => w.attempts >= HARDEST_MIN_ATTEMPTS && w.correct < w.attempts)
    .map((w) => ({ w, err: (w.attempts - w.correct) / w.attempts }))
    .sort((a, b) => b.err - a.err || b.w.attempts - a.w.attempts || a.w.box - b.w.box)
    .slice(0, count)
    .map((x) => x.w);
}

export function categoriesOf(words: readonly Word[]): string[] {
  const set = new Set<string>();
  for (const w of words) if (w.category) set.add(w.category);
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'pl'));
}
