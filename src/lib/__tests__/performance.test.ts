import { describe, expect, it } from 'vitest';
import type { SessionConfig, Word } from '../../types';
import { filterWords } from '../questionSelection';
import { initialSession, sessionReducer } from '../session';
import { parseImport } from '../importParser';

function generate(n: number): Word[] {
  const cats = ['dom', 'praca', 'podróże', 'jedzenie', 'natura'];
  return Array.from({ length: n }, (_, i) => ({
    id: `g${i}`,
    en: `word${i} thing${i % 97}`,
    pl: `słowo${i} rzecz${i % 89}`,
    category: cats[i % cats.length],
    example: i % 3 === 0 ? `This is word${i} thing${i % 97} in a sentence.` : undefined,
    box: ((i % 5) + 1) as Word['box'],
    attempts: i % 7,
    correct: i % 7 > 2 ? 2 : 0,
    lastSeen: i % 7 ? new Date(Date.now() - (i % 20) * 86_400_000).toISOString() : undefined,
  }));
}

const cfg: SessionConfig = { length: 50, mode: 'mix', direction: 'mixed', difficulty: 'easy', timerEnabled: false, category: null, onlyHard: false, onlyNew: false, listeningTask: 'dictation' };

describe('performance with 3000 words', () => {
  const words = generate(3000);
  it('filters quickly', () => {
    const t = performance.now();
    for (let i = 0; i < 20; i++) filterWords(words, { category: 'dom', onlyHard: true, onlyNew: false });
    expect(performance.now() - t).toBeLessThan(200);
  });
  it('starts a session and asks 50 mixed questions quickly', () => {
    const t = performance.now();
    let s = sessionReducer(initialSession(), { type: 'START', config: cfg, words, now: Date.now(), seed: 1, speechAvailable: true });
    const startMs = performance.now() - t;
    let now = Date.now();
    while (s.phase !== 'summary') {
      const q = s.question!;
      s = q.mode === 'choice'
        ? sessionReducer(s, { type: 'CHOOSE', seq: q.seq, index: 0, now: (now += 10) })
        : q.mode === 'flashcards'
          ? sessionReducer(s, { type: 'GRADE', seq: q.seq, grade: 'know', now: (now += 10) })
          : sessionReducer(s, { type: 'SUBMIT', seq: q.seq, input: 'x', now: (now += 10) });
      s = sessionReducer(s, { type: 'NEXT', now: (now += 10) });
    }
    const total = performance.now() - t;
    expect(startMs).toBeLessThan(300);
    expect(total).toBeLessThan(1500);
  });
  it('parses an import of 3000 rows quickly', () => {
    const text = words.map((w) => `${w.en};${w.pl}`).join('\n');
    const t = performance.now();
    const p = parseImport(text, words.slice(0, 1500));
    expect(p.counts.duplicate).toBe(1500);
    expect(performance.now() - t).toBeLessThan(1500);
  });
});
