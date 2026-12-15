import type { Word } from '../../types';

let n = 0;
export function word(en: string, pl: string, extra: Partial<Word> = {}): Word {
  n++;
  return { id: extra.id ?? `w${n}-${en}`, en, pl, box: 1, attempts: 0, correct: 0, ...extra };
}

/** n distinct words with distinct translations. */
export function words(count: number, category?: string): Word[] {
  return Array.from({ length: count }, (_, i) => word(`word${i}x`, `slowo${i}y`, { id: `id${i}`, category }));
}
