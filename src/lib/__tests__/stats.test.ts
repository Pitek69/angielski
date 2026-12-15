import { describe, expect, it } from 'vitest';
import { accuracySeries, hardestWords, heatmap, wordStatus, wordsPerBox } from '../stats';
import { recordAnswers, resetProgress } from '../progress';
import { defaultState } from '../schema';
import { word } from './helpers';
import type { AnswerRecord } from '../session';

describe('stats', () => {
  it('words per box and status', () => {
    const ws = [word('a', 'b', { box: 1 }), word('c', 'd', { box: 5, attempts: 3, correct: 3 }), word('e', 'f', { box: 2, attempts: 1, correct: 1 })];
    expect(wordsPerBox(ws)).toEqual([1, 1, 0, 0, 1]);
    expect(ws.map(wordStatus)).toEqual(['new', 'mastered', 'learning']);
  });
  it('accuracy series weighted by questions', () => {
    const h = (date: string, accuracy: number, questions: number) => ({ id: date + accuracy, date, mode: 'typing' as const, difficulty: 'easy' as const, score: 0, accuracy, durationMs: 0, questions, correct: 0, mistakes: [] });
    const s = accuracySeries([h('2026-01-02T10:00:00', 1, 10), h('2026-01-02T12:00:00', 0, 30), h('2026-01-01T10:00:00', 0.5, 4)]);
    expect(s.map((p) => p.date)).toEqual(['2026-01-01', '2026-01-02']);
    expect(s[1].accuracy).toBeCloseTo(0.25);
  });
  it('heatmap has full weeks ending this week', () => {
    const cols = heatmap({ '2026-03-10': { words: ['a'], answers: 12, correct: 10, xp: 5 } }, new Date(2026, 2, 11), 4);
    expect(cols).toHaveLength(4);
    expect(cols.every((c) => c.length === 7)).toBe(true);
    expect(cols.flat().find((c) => c.date === '2026-03-10')?.answers).toBe(12);
    expect(cols[3][0].date).toBe('2026-03-09');
    expect(cols[3][6].future).toBe(true);
  });
  it('hardest words by error rate', () => {
    const ws = [word('a', 'b', { attempts: 4, correct: 1 }), word('c', 'd', { attempts: 10, correct: 2 }), word('e', 'f', { attempts: 1, correct: 0 }), word('g', 'h', { attempts: 5, correct: 5 })];
    expect(hardestWords(ws).map((w) => w.en)).toEqual(['c', 'a']);
  });
});

describe('progress', () => {
  it('records answers into words, activity and XP', () => {
    const s = defaultState([word('a', 'b', { id: 'a' })]);
    const at = new Date(2026, 0, 5, 12).getTime();
    const rec = (verdict: AnswerRecord['verdict'], points: number): AnswerRecord => ({
      seq: 1, wordId: 'a', en: 'a', pl: 'b', mode: 'typing', verdict, outcome: 'correct', points, elapsedMs: 0, given: '', helped: false,
      wordAfter: { id: 'a', en: 'a', pl: 'b', box: 2, attempts: 1, correct: 1, lastSeen: new Date(at).toISOString() }, at,
    });
    const next = recordAnswers(s, [rec('correct', 10), rec('skipped', 0)]);
    expect(next.xp).toBe(10);
    expect(next.words[0].box).toBe(2);
    expect(next.activity['2026-01-05']).toEqual({ words: ['a'], answers: 1, correct: 1, xp: 10 });
    const reset = resetProgress(next);
    expect(reset.words[0]).toEqual({ id: 'a', en: 'a', pl: 'b', box: 1, attempts: 0, correct: 0 });
    expect(reset.xp).toBe(0);
  });
});
