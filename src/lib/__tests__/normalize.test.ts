import { describe, expect, it } from 'vitest';
import { alternativesOverlap, foldDiacritics, normalizeAnswer, splitAlternatives, stripParentheses, wordKey } from '../normalize';

describe('normalizeAnswer', () => {
  it('lowercases, trims and collapses whitespace', () => {
    expect(normalizeAnswer('  Living   ROOM ')).toBe('living room');
  });
  it('strips parenthesized text', () => {
    expect(normalizeAnswer('motorway (BrE)')).toBe('motorway');
    expect(normalizeAnswer('skończyć się (zapas)')).toBe('skończyć się');
    expect(stripParentheses('a (b (c)) d')).toBe('a   d');
  });
  it('strips leading "to" on verbs', () => {
    expect(normalizeAnswer('to give up')).toBe('give up');
    expect(normalizeAnswer('To Borrow')).toBe('borrow');
    expect(normalizeAnswer('to')).toBe('to');
  });
  it('strips leading articles', () => {
    expect(normalizeAnswer('the ceiling')).toBe('ceiling');
    expect(normalizeAnswer('an owl')).toBe('owl');
    expect(normalizeAnswer('a pear')).toBe('pear');
    expect(normalizeAnswer('another')).toBe('another');
  });
  it('folds diacritics and punctuation only when asked', () => {
    expect(normalizeAnswer('Żółw!')).toBe('żółw!');
    expect(normalizeAnswer('Żółw!', { fold: true })).toBe('zolw');
    expect(normalizeAnswer("chemist's", { fold: true })).toBe('chemists');
    expect(foldDiacritics('łąka ŁÓDŹ')).toBe('laka LODZ');
  });
});

describe('splitAlternatives', () => {
  it('splits on / and ;', () => {
    expect(splitAlternatives('salon / pokój dzienny')).toEqual(['salon', 'pokój dzienny']);
    expect(splitAlternatives('a; b ;c')).toEqual(['a', 'b', 'c']);
  });
  it('keeps parentheses intact and does not split inside them', () => {
    expect(splitAlternatives('motorway (BrE) / highway (AmE)')).toEqual(['motorway (BrE)', 'highway (AmE)']);
    expect(splitAlternatives('drogi (a/b) / c')).toEqual(['drogi (a/b)', 'c']);
  });
  it('carries "to" into bare verb variants', () => {
    expect(splitAlternatives('to dispatch/despatch')).toEqual(['to dispatch', 'to despatch']);
  });
});

describe('keys', () => {
  it('wordKey ignores order, case, diacritics', () => {
    expect(wordKey('B / a')).toBe(wordKey('A/b'));
    expect(wordKey('żółw')).toBe(wordKey('zolw'));
  });
  it('alternativesOverlap', () => {
    expect(alternativesOverlap('pożyczać (komuś)', 'pożyczać (od kogoś)')).toBe(true);
    expect(alternativesOverlap('kot', 'pies / kot')).toBe(true);
    expect(alternativesOverlap('kot', 'pies')).toBe(false);
  });
});
