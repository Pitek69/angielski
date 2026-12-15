import { describe, expect, it } from 'vitest';
import { createRng } from '../rng';
import {
  buildChoiceOptions,
  filterWords,
  initSelector,
  pickDistractors,
  pickNextWord,
  rankDistractors,
  scheduleRequeue,
  selectionWeight,
} from '../questionSelection';
import { alternativesOverlap } from '../normalize';
import { word, words } from './helpers';

describe('weighted selection', () => {
  it('lower boxes and recent misses weigh more', () => {
    const now = Date.now();
    const seen = new Date(now - 2 * 86_400_000).toISOString();
    const box1 = word('a', 'b', { box: 1, attempts: 2, correct: 1, lastSeen: seen });
    const box5 = word('c', 'd', { box: 5, attempts: 5, correct: 5, lastSeen: seen });
    const missed = word('e', 'f', { box: 1, attempts: 2, correct: 1, lastSeen: seen, lastWrong: seen });
    expect(selectionWeight(box1, now)).toBeGreaterThan(selectionWeight(box5, now));
    expect(selectionWeight(missed, now)).toBeGreaterThan(selectionWeight(box1, now));
  });
  it('picks low boxes more often', () => {
    const pool = [word('a', 'b', { box: 1, attempts: 1, correct: 0, lastSeen: new Date().toISOString() }), word('c', 'd', { box: 5, attempts: 9, correct: 9, lastSeen: new Date().toISOString() })];
    const rng = createRng(7);
    let low = 0;
    for (let i = 0; i < 400; i++) {
      const p = pickNextWord(pool, { ...initSelector() }, rng)!;
      if (p.word === pool[0]) low++;
    }
    expect(low).toBeGreaterThan(300);
  });
});

describe('no consecutive repeats', () => {
  it('never returns the same word twice in a row when another exists', () => {
    const pool = words(2);
    const rng = createRng(1);
    let state = initSelector();
    let last = '';
    for (let i = 0; i < 200; i++) {
      const p = pickNextWord(pool, state, rng)!;
      expect(p.word.id).not.toBe(last);
      last = p.word.id;
      state = p.state;
    }
  });
  it('a single-word pool may repeat', () => {
    const pool = words(1);
    let state = initSelector();
    const rng = createRng(2);
    for (let i = 0; i < 3; i++) {
      const p = pickNextWord(pool, state, rng)!;
      expect(p.word.id).toBe(pool[0].id);
      state = p.state;
    }
  });
  it('asks every word once before repeating', () => {
    const pool = words(10);
    let state = initSelector();
    const rng = createRng(3);
    const seen = new Set<string>();
    for (let i = 0; i < 10; i++) {
      const p = pickNextWord(pool, state, rng)!;
      seen.add(p.word.id);
      state = p.state;
    }
    expect(seen.size).toBe(10);
  });
});

describe('requeue spacing', () => {
  it('a missed word returns 3-5 questions later', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const pool = words(20);
      const rng = createRng(seed);
      let state = initSelector();
      const first = pickNextWord(pool, state, rng)!;
      state = first.state;
      const r = scheduleRequeue(state, first.word.id, rng, 15);
      expect(r.scheduled).toBe(true);
      state = r.state;
      let gap = 0;
      for (let i = 1; i <= 8; i++) {
        const p = pickNextWord(pool, state, rng)!;
        state = p.state;
        if (p.word.id === first.word.id) {
          gap = i;
          expect(p.fromRequeue).toBe(true);
          break;
        }
      }
      expect(gap).toBeGreaterThanOrEqual(3);
      expect(gap).toBeLessThanOrEqual(5);
    }
  });
  it('is not scheduled when the session is too short', () => {
    const rng = createRng(1);
    const state = { ...initSelector(), position: 1, lastId: 'x' };
    expect(scheduleRequeue(state, 'x', rng, 2).scheduled).toBe(false);
    expect(scheduleRequeue(state, 'x', rng, null).scheduled).toBe(true);
  });
  it('respects the remaining length', () => {
    const rng = createRng(5);
    for (let i = 0; i < 30; i++) {
      const state = { ...initSelector(), position: 1, lastId: 'x' };
      const r = scheduleRequeue(state, 'x', rng, 3);
      expect(r.state.requeue[0].at).toBe(3);
    }
  });
});

describe('filters', () => {
  it('category, only new, only hard, ids', () => {
    const now = Date.now();
    const list = [
      word('a', 'b', { category: 'dom' }),
      word('c', 'd', { category: 'praca', attempts: 4, correct: 1 }),
      word('e', 'f', { category: 'dom', attempts: 4, correct: 4 }),
    ];
    expect(filterWords(list, { category: 'dom', onlyHard: false, onlyNew: false }, now)).toHaveLength(2);
    expect(filterWords(list, { category: null, onlyHard: false, onlyNew: true }, now)).toEqual([list[0]]);
    expect(filterWords(list, { category: null, onlyHard: true, onlyNew: false }, now)).toEqual([list[1]]);
    expect(filterWords(list, { category: null, onlyHard: false, onlyNew: false, wordIds: [list[2].id] }, now)).toEqual([list[2]]);
  });
});

describe('distractors', () => {
  it('are distinct and never share a translation with the target', () => {
    const target = word('to borrow', 'pożyczać (od kogoś)', { category: 'czasowniki' });
    const pool = [
      target,
      word('to lend', 'pożyczać (komuś)', { category: 'czasowniki' }),
      word('to earn', 'zarabiać', { category: 'czasowniki' }),
      word('to make money', 'zarabiać', { category: 'czasowniki' }),
      word('to spend', 'wydawać', { category: 'czasowniki' }),
      word('to choose', 'wybierać', { category: 'czasowniki' }),
      word('house', 'dom'),
    ];
    for (let seed = 1; seed < 30; seed++) {
      const d = pickDistractors(target, pool, 'en-pl', createRng(seed))!;
      expect(d).toHaveLength(3);
      const opts = [target, ...d];
      for (let i = 0; i < opts.length; i++)
        for (let j = i + 1; j < opts.length; j++) expect(alternativesOverlap(opts[i].pl, opts[j].pl)).toBe(false);
      expect(d.map((w) => w.en)).not.toContain('to lend');
    }
  });
  it('ranks same category and similar spelling first', () => {
    const target = word('cherry', 'wiśnia', { category: 'jedzenie' });
    const ranked = rankDistractors(target, [word('keyboard', 'klawiatura', { category: 'tech' }), word('strawberry', 'truskawka', { category: 'jedzenie' }), word('cheery', 'radosny')], 'en-pl');
    expect(ranked[0].en).toBe('strawberry');
  });
  it('returns null with fewer than 3 distinct answers', () => {
    const target = word('a1', 'x');
    expect(pickDistractors(target, [target, word('b1', 'y'), word('c1', 'y'), word('d1', 'x / z')], 'en-pl', createRng(1))).toBeNull();
  });
  it('builds 4 options containing the answer', () => {
    const pool = words(6);
    const d = pickDistractors(pool[0], pool, 'en-pl', createRng(1))!;
    const { options, correctIndex } = buildChoiceOptions(pool[0], d, 'en-pl', createRng(1));
    expect(options).toHaveLength(4);
    expect(options[correctIndex]).toBe(pool[0].pl);
    expect(new Set(options).size).toBe(4);
  });
});
