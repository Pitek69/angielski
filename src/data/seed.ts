// Static seed asset: seed.txt is bundled as text and parsed once.
import seedText from './seed.txt?raw';
import type { Word } from '../types';
import { parseSeed } from './seedParser';

let cache: Word[] | null = null;

/** Seed words with stable ids. Used only when storage is empty (first launch). */
export function seedWords(): Word[] {
  cache ??= parseSeed(seedText);
  return cache.map((w) => ({ ...w }));
}
