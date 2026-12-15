import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseSeed } from '../../data/seedParser';
import { seedWords } from '../../data/seed';

describe('seed', () => {
  it('parses seed.txt with stable ids', () => {
    const text = readFileSync(new URL('../../data/seed.txt', import.meta.url), 'utf-8');
    const a = parseSeed(text);
    const b = parseSeed(text);
    expect(a.length).toBeGreaterThan(200);
    expect(a.map((w) => w.id)).toEqual(b.map((w) => w.id));
    expect(new Set(a.map((w) => w.id)).size).toBe(a.length);
    expect(a.every((w) => w.box === 1 && w.attempts === 0 && w.category)).toBe(true);
    expect(seedWords().length).toBe(a.length);
  });
  it('skips comments, blanks and duplicates', () => {
    expect(parseSeed('# x\n\nhouse ; dom ; dom\nhouse ; dom ; dom\ntree ; drzewo')).toHaveLength(2);
  });
});
