import { describe, expect, it } from 'vitest';
import { hintPattern, lifelineApplicability, nextWordToReveal, type LifelineContext } from '../lifelines';

const ctx = (over: Partial<LifelineContext> = {}): LifelineContext => ({
  mode: 'typing',
  answer: 'come up with',
  revealedLetters: 0,
  revealedWords: [],
  removedOptions: 0,
  optionCount: 0,
  timerActive: true,
  speechAvailable: true,
  remaining: 3,
  ...over,
});

describe('hint pattern', () => {
  it('reveals one more letter per use', () => {
    expect(hintPattern('come up with', 1)).toBe('c_ _ _  u_  w_ _ _');
    expect(hintPattern('come up with', 2)).toBe('co_ _  up  wi_ _');
    expect(hintPattern('come up with', 0, [1])).toBe('_ _ _ _  up  _ _ _ _');
  });
});

describe('lifeline applicability', () => {
  it('first letter only for typed answers with hidden letters', () => {
    expect(lifelineApplicability('firstLetter', ctx()).available).toBe(true);
    expect(lifelineApplicability('firstLetter', ctx({ mode: 'choice' })).available).toBe(false);
    expect(lifelineApplicability('firstLetter', ctx({ answer: 'up', revealedLetters: 2 })).available).toBe(false);
  });
  it('one word only for phrases', () => {
    expect(lifelineApplicability('oneWord', ctx()).available).toBe(true);
    expect(lifelineApplicability('oneWord', ctx({ answer: 'house' })).available).toBe(false);
    expect(lifelineApplicability('oneWord', ctx({ revealedWords: [0, 1, 2] })).available).toBe(false);
    expect(nextWordToReveal('come up with', [0])).toBe(1);
  });
  it('50/50 only in multiple choice, once', () => {
    expect(lifelineApplicability('fiftyFifty', ctx()).available).toBe(false);
    expect(lifelineApplicability('fiftyFifty', ctx({ mode: 'choice', optionCount: 4 })).available).toBe(true);
    expect(lifelineApplicability('fiftyFifty', ctx({ mode: 'choice', optionCount: 4, removedOptions: 2 })).available).toBe(false);
  });
  it('+10 s unavailable when timer is off', () => {
    expect(lifelineApplicability('extraTime', ctx({ timerActive: false }))).toEqual({ available: false, reason: 'Niedostępne — timer jest wyłączony.' });
  });
  it('pronounce needs speech and is pointless in listening', () => {
    expect(lifelineApplicability('pronounce', ctx({ speechAvailable: false })).available).toBe(false);
    expect(lifelineApplicability('pronounce', ctx({ mode: 'listening' })).available).toBe(false);
  });
  it('nothing available when uses are exhausted or in pairs', () => {
    expect(lifelineApplicability('skip', ctx({ remaining: 0 })).available).toBe(false);
    expect(lifelineApplicability('skip', ctx({ mode: 'pairs' })).available).toBe(false);
  });
});
