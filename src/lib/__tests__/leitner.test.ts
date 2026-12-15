import { describe, expect, it } from 'vitest';
import { applyOutcome, dueDate, isDue, nextBox } from '../leitner';
import { word } from './helpers';

describe('Leitner movement', () => {
  it('correct moves up, max 5', () => {
    expect(nextBox(1, 'correct')).toBe(2);
    expect(nextBox(4, 'correct')).toBe(5);
    expect(nextBox(5, 'correct')).toBe(5);
  });
  it('wrong goes to box 1', () => {
    expect(nextBox(4, 'wrong')).toBe(1);
  });
  it('almost / helped / skipped stay', () => {
    expect(nextBox(3, 'almost')).toBe(3);
    expect(nextBox(3, 'helped')).toBe(3);
    expect(nextBox(3, 'skipped')).toBe(3);
  });
  it('applyOutcome updates counters and dates', () => {
    const now = new Date(2026, 5, 10, 12).getTime();
    const w = applyOutcome(word('a', 'b', { box: 2 }), 'wrong', now);
    expect(w).toMatchObject({ box: 1, attempts: 1, correct: 0, lastSeen: new Date(now).toISOString(), lastWrong: new Date(now).toISOString() });
    const almost = applyOutcome(word('a', 'b', { box: 2 }), 'almost', now);
    expect(almost).toMatchObject({ box: 2, attempts: 1, correct: 0 });
    const skipped = word('a', 'b', { box: 2 });
    expect(applyOutcome(skipped, 'skipped', now)).toBe(skipped);
  });
});

describe('due dates', () => {
  const seen = new Date(2026, 0, 10, 18).toISOString();
  it('intervals 0/1/3/7/14 days', () => {
    const expected = [10, 11, 13, 17, 24];
    for (let box = 1; box <= 5; box++) {
      expect(dueDate({ box: box as 1, lastSeen: seen })!.getDate()).toBe(expected[box - 1]);
    }
  });
  it('isDue compares calendar days', () => {
    expect(isDue({ box: 2, lastSeen: seen }, new Date(2026, 0, 10, 23))).toBe(false);
    expect(isDue({ box: 2, lastSeen: seen }, new Date(2026, 0, 11, 0, 1))).toBe(true);
    expect(isDue({ box: 1, lastSeen: seen }, new Date(2026, 0, 10, 19))).toBe(true);
    expect(isDue({ box: 3 }, Date.now())).toBe(true);
  });
});
