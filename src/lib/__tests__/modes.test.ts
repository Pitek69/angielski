import { describe, expect, it } from 'vitest';
import { createRng } from '../rng';
import {
  assembleLetters,
  buildLetterPuzzle,
  canGapFill,
  canLetters,
  effectiveSessionMode,
  eligibleQuestionModes,
  locateGap,
  pickMixMode,
  pickPairs,
} from '../modes';
import { word, words } from './helpers';

describe('gap-fill phrase location', () => {
  it('finds the full phrase, case-insensitively, with "to" stripped', () => {
    const g = locateGap('I gave up smoking last year.', 'to give up');
    expect(g).toBeNull(); // inflected form is not located (never guessed)
    const g2 = locateGap('Never give up on your dreams.', 'to give up')!;
    expect(g2).toEqual({ before: 'Never ', match: 'give up', after: ' on your dreams.' });
  });
  it('matches whole words only', () => {
    expect(locateGap('The cathedral is old.', 'cat')).toBeNull();
    expect(locateGap('My cat is old.', 'cat')).toMatchObject({ match: 'cat' });
  });
  it('handles alternatives and parentheses', () => {
    expect(locateGap('We took the highway home.', 'motorway (BrE) / highway (AmE)')).toMatchObject({ match: 'highway' });
    expect(locateGap('Turn the Music Down, please.', 'to turn down')).toBeNull();
    expect(locateGap('Please turn down the music.', 'to turn down')).toMatchObject({ before: 'Please ', match: 'turn down' });
  });
  it('rejects ambiguous multiple occurrences and missing examples', () => {
    expect(locateGap('A cat and a cat.', 'cat')).toBeNull();
    expect(locateGap(undefined, 'cat')).toBeNull();
    expect(canGapFill(word('cat', 'kot'))).toBe(false);
    expect(canGapFill(word('cat', 'kot', { example: 'The cat sleeps.' }))).toBe(true);
  });
  it('allows flexible whitespace inside the phrase', () => {
    expect(locateGap('We need to set  up a company.', 'to set up')).toMatchObject({ match: 'to set  up' });
  });
});

describe('letter puzzle', () => {
  it('keeps word boundaries and every letter (including repeats)', () => {
    const p = buildLetterPuzzle('look after', createRng(3));
    expect(p.words).toHaveLength(2);
    expect(p.words[0].tiles.map((t) => t.char).sort().join('')).toBe('kloo');
    expect(p.words[1].tiles.map((t) => t.char).sort().join('')).toBe('aefrt');
    const ids = p.words.flatMap((w) => w.tiles.map((t) => t.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('shuffles words with distinct letters', () => {
    for (let s = 1; s < 20; s++) {
      const p = buildLetterPuzzle('mirror', createRng(s));
      expect(p.words[0].tiles.map((t) => t.char).join('')).not.toBe('mirror');
    }
  });
  it('assembles from tile ids in order, any of the repeated tiles works', () => {
    const p = buildLetterPuzzle('book', createRng(1));
    const tiles = p.words[0].tiles;
    const oTiles = tiles.filter((t) => t.char === 'o');
    const b = tiles.find((t) => t.char === 'b')!;
    const k = tiles.find((t) => t.char === 'k')!;
    expect(assembleLetters(p, [b.id, oTiles[1].id, oTiles[0].id, k.id])).toBe('book');
    expect(assembleLetters(p, [b.id, oTiles[0].id])).toBe('bo');
  });
  it('fixed characters (apostrophe, hyphen) are not tiles', () => {
    const p = buildLetterPuzzle("chemist's part-time", createRng(1));
    expect(p.words[0].tiles).toHaveLength(8);
    expect(p.words[1].tiles).toHaveLength(8);
    const order = p.words.flatMap((w) => w.letterPositions.map((pos) => w.tiles.find((t) => t.char === w.chars[pos])!));
    // pick a valid order respecting repeats
    const used = new Set<string>();
    const ids = p.words.flatMap((w) => w.letterPositions.map((pos) => {
      const t = w.tiles.find((x) => x.char === w.chars[pos] && !used.has(x.id))!;
      used.add(t.id);
      return t.id;
    }));
    expect(order.length).toBe(16);
    expect(assembleLetters(p, ids)).toBe("chemist's part-time");
  });
  it('eligibility by length', () => {
    expect(canLetters(word('a', 'b'), 'en-pl')).toBe(false);
    expect(canLetters(word('house', 'dom'), 'en-pl')).toBe(true);
  });
});

describe('mode eligibility', () => {
  const w = word('house', 'dom', { example: 'Our house is small.' });
  it('lists modes a word qualifies for', () => {
    const m = eligibleQuestionModes(w, { direction: 'en-pl', difficulty: 'easy', speechAvailable: true, hasDistractors: true });
    expect(m).toEqual(['typing', 'choice', 'flashcards', 'gapfill', 'letters', 'listening']);
    const m2 = eligibleQuestionModes(word('x', 'y'), { direction: 'en-pl', difficulty: 'easy', speechAvailable: false, hasDistractors: false });
    expect(m2).toEqual(['typing', 'flashcards']);
  });
  it('Hard keeps only typing modes', () => {
    const m = eligibleQuestionModes(w, { direction: 'en-pl', difficulty: 'hard', speechAvailable: true, hasDistractors: true });
    expect(m).toEqual(['typing', 'gapfill', 'listening']);
    expect(effectiveSessionMode('choice', 'hard')).toEqual({ mode: 'typing', overridden: true });
    expect(effectiveSessionMode('flashcards', 'hard').mode).toBe('typing');
    expect(effectiveSessionMode('listening', 'hard')).toEqual({ mode: 'listening', overridden: false });
    expect(effectiveSessionMode('choice', 'easy').overridden).toBe(false);
  });
  it('mix avoids recent modes', () => {
    const rng = createRng(1);
    for (let i = 0; i < 50; i++) {
      const m = pickMixMode(['typing', 'choice', 'flashcards'], ['choice', 'typing'], rng);
      expect(m).toBe('flashcards');
    }
    expect(pickMixMode(['typing'], ['typing'], rng)).toBe('typing');
    expect(pickMixMode(['typing', 'choice'], ['choice'], rng)).toBe('typing');
  });
});

describe('pairs', () => {
  it('picks 6 unambiguous pairs or null', () => {
    expect(pickPairs(words(6))).toHaveLength(6);
    const ambiguous = [...words(5), word('other', 'slowo0y')];
    expect(pickPairs(ambiguous)).toBeNull();
  });
});
