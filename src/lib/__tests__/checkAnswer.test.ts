import { describe, expect, it } from 'vitest';
import { checkAnswer, levenshtein } from '../checkAnswer';

describe('levenshtein', () => {
  it('computes edit distance', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(levenshtein('', 'abc')).toBe(3);
    expect(levenshtein('żółw', 'zolw')).toBe(3);
  });
});

describe('checkAnswer alternatives', () => {
  it('accepts any alternative, compared separately', () => {
    const field = 'motorway (BrE) / highway (AmE)';
    expect(checkAnswer('highway', field, 'hard').verdict).toBe('correct');
    expect(checkAnswer('motorway', field, 'hard').verdict).toBe('correct');
    expect(checkAnswer('motorway highway', field, 'hard').verdict).toBe('incorrect');
    expect(checkAnswer('x', field, 'hard').accepted).toEqual(['motorway', 'highway']);
  });
  it('handles "to dispatch/despatch"', () => {
    expect(checkAnswer('despatch', 'to dispatch/despatch', 'hard').verdict).toBe('correct');
    expect(checkAnswer('to dispatch', 'to dispatch/despatch', 'hard').verdict).toBe('correct');
  });
  it('ignores leading to / articles / parentheses', () => {
    expect(checkAnswer('give up', 'to give up', 'hard').verdict).toBe('correct');
    expect(checkAnswer('the forest', 'forest', 'hard').verdict).toBe('correct');
    expect(checkAnswer('forest', 'a forest', 'hard').verdict).toBe('correct');
    expect(checkAnswer('skończyć się', 'skończyć się (zapas)', 'hard').verdict).toBe('correct');
  });
  it('empty input is incorrect', () => {
    expect(checkAnswer('   ', 'dom', 'easy').verdict).toBe('incorrect');
  });
});

describe('diacritics by difficulty', () => {
  it('Easy ignores diacritics and punctuation', () => {
    expect(checkAnswer('zolw', 'żółw', 'easy').verdict).toBe('correct');
    expect(checkAnswer('lazienka', 'łazienka', 'easy').verdict).toBe('correct');
    expect(checkAnswer('chemists', "chemist's", 'easy').verdict).toBe('correct');
  });
  it('Medium requires diacritics (missing ones are errors)', () => {
    expect(checkAnswer('lazienka', 'łazienka', 'medium').verdict).toBe('almost');
    expect(checkAnswer('zolw', 'żółw', 'medium').verdict).toBe('incorrect');
    expect(checkAnswer('łazienka', 'łazienka', 'medium').verdict).toBe('correct');
  });
  it('Hard requires diacritics exactly', () => {
    expect(checkAnswer('lazienka', 'łazienka', 'hard').verdict).toBe('incorrect');
    expect(checkAnswer('chemists', "chemist's", 'hard').verdict).toBe('incorrect');
  });
});

describe('tolerance 2 / 1 / 0', () => {
  const field = 'experience';
  it('Easy accepts 2 typos as almost', () => {
    expect(checkAnswer('experiense', field, 'easy').verdict).toBe('almost');
    expect(checkAnswer('expirianse', field, 'easy').verdict).toBe('incorrect');
    expect(checkAnswer('exparianse', field, 'easy').verdict).toBe('incorrect');
    expect(checkAnswer('expiriense', field, 'easy').verdict).toBe('almost');
  });
  it('Medium accepts 1 typo', () => {
    expect(checkAnswer('experiense', field, 'medium').verdict).toBe('almost');
    expect(checkAnswer('expiriense', field, 'medium').verdict).toBe('incorrect');
  });
  it('Hard accepts none', () => {
    expect(checkAnswer('experiense', field, 'hard').verdict).toBe('incorrect');
    expect(checkAnswer('experience', field, 'hard').verdict).toBe('correct');
  });
  it('short words get reduced tolerance', () => {
    expect(checkAnswer('cot', 'cat', 'easy').verdict).toBe('incorrect');
    expect(checkAnswer('hpuse', 'house', 'easy').verdict).toBe('almost');
    expect(checkAnswer('hpusw', 'house', 'easy').verdict).toBe('incorrect');
  });
  it('reports the closest alternative', () => {
    expect(checkAnswer('highwy', 'motorway / highway', 'medium')).toMatchObject({ verdict: 'almost', closest: 'highway' });
  });
});
