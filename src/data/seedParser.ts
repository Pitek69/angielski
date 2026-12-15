// Pure parser for seed.txt ("english ; polish ; category" per line).
import type { Word } from '../types';
import { stableId } from '../lib/ids';
import { wordKey } from '../lib/normalize';

export function parseSeed(text: string): Word[] {
  const words: Word[] = [];
  const seen = new Set<string>();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(' ; ').map((p) => p.trim());
    if (parts.length < 2 || !parts[0] || !parts[1]) continue;
    const [en, pl, category] = parts;
    const key = `${wordKey(en)}=${wordKey(pl)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const word: Word = { id: stableId(`seed:${en}|${pl}`), en, pl, box: 1, attempts: 0, correct: 0 };
    if (category) word.category = category;
    words.push(word);
  }
  return words;
}
