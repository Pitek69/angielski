import { describe, expect, it } from 'vitest';
import { detectSeparator, parseImport, rowsToWords, splitFields } from '../importParser';

describe('splitFields', () => {
  it('honours quoted fields', () => {
    expect(splitFields('"a; b" ; c', ';')).toEqual(['a; b', 'c']);
    expect(splitFields('"say ""hi""",cześć', ',')).toEqual(['say "hi"', 'cześć']);
  });
  it('splits on " - " but not on hyphens inside words', () => {
    expect(splitFields('well-known - dobrze znany', ' - ')).toEqual(['well-known', 'dobrze znany']);
    expect(splitFields('part-time – na pół etatu', ' - ')).toEqual(['part-time', 'na pół etatu']);
  });
});

describe('separator detection', () => {
  it('detects tab, semicolon, dash, comma', () => {
    expect(detectSeparator(['house\tdom', 'tree\tdrzewo']).separator).toBe('\t');
    expect(detectSeparator(['house ; dom', 'tree;drzewo']).separator).toBe(';');
    expect(detectSeparator(['house - dom', 'tree - drzewo']).separator).toBe(' - ');
    expect(detectSeparator(['house,dom', 'tree,drzewo']).separator).toBe(',');
  });
});

describe('parseImport', () => {
  it('parses 2, 3 (sentence) and 4 field rows', () => {
    const p = parseImport('house;dom\nto give up;poddać się;Never give up on your dreams.\ntree;drzewo;Trees are tall.;natura', []);
    expect(p.counts.valid).toBe(3);
    expect(p.rows[1]).toMatchObject({ en: 'to give up', example: 'Never give up on your dreams.' });
    expect(p.rows[2]).toMatchObject({ example: 'Trees are tall.', category: 'natura' });
  });
  it('asks for review when the 3rd column is ambiguous instead of guessing', () => {
    const p = parseImport('house;dom;dom\ntree;drzewo;natura', []);
    expect(p.counts.review).toBe(2);
    expect(p.ambiguousThird).toBe(2);
    const resolved = parseImport('house;dom;dom\ntree;drzewo;natura', [], { thirdField: 'category' });
    expect(resolved.counts.valid).toBe(2);
    expect(resolved.rows[1].category).toBe('natura');
  });
  it('reports actionable errors', () => {
    const p = parseImport('house;dom\njusttext\n;pusty\ndrzewo;', []);
    expect(p.counts.invalid).toBe(3);
    expect(p.rows[1].message).toMatch(/Brak/);
    expect(p.rows[2].message).toMatch(/angielskiego/);
    expect(p.rows[3].message).toMatch(/tłumaczenia/);
  });
  it('flags rows using a different separator', () => {
    const p = parseImport('house;dom\ntree;drzewo\ncat,kot', []);
    expect(p.rows[2].status).toBe('invalid');
    expect(p.rows[2].message).toMatch(/przecinek/);
  });
  it('flags too many fields for review', () => {
    const p = parseImport('a,b\nc,d\nhello, world,witaj, świecie,x', []);
    expect(p.rows[2].status).toBe('review');
  });
  it('skips exact duplicates and counts them', () => {
    const p = parseImport('house;dom\nHouse ; Dom\ntree;drzewo', [{ en: 'tree', pl: 'drzewo' }]);
    expect(p.counts.duplicate).toBe(2);
    expect(p.counts.valid).toBe(1);
  });
  it('warns when the English word exists with another translation', () => {
    const p = parseImport('tree;choinka', [{ en: 'tree', pl: 'drzewo' }]);
    expect(p.rows[0].status).toBe('valid');
    expect(p.rows[0].warning).toMatch(/drzewo/);
  });
  it('skips a header row and comments', () => {
    const p = parseImport('english;polish\n# comment\nhouse;dom', []);
    expect(p.headerSkipped).toBe(true);
    expect(p.counts.total).toBe(1);
  });
  it('rowsToWords creates fresh words', () => {
    const p = parseImport('house;dom', []);
    let i = 0;
    expect(rowsToWords(p.rows, () => `id${i++}`)).toEqual([{ id: 'id0', en: 'house', pl: 'dom', box: 1, attempts: 0, correct: 0 }]);
  });
});
