// Mode eligibility, gap-fill phrase location, letter puzzles, pairs and mix rotation.
import type { Difficulty, Direction, GameMode, QuestionMode, Word } from '../types';
import { DIFFICULTY, LETTERS_MAX_LETTERS, LETTERS_MIN_LETTERS, MIX_AVOID_LAST, PAIRS_COUNT } from './config';
import { collapseWhitespace, displayAlternative, splitAlternatives } from './normalize';
import { answerField, wordsConflict } from './questionSelection';
import { type Rng, shuffle } from './rng';

export const MODE_LABELS: Record<GameMode, string> = {
  typing: 'Tłumaczenie',
  choice: 'Wybór wielokrotny',
  flashcards: 'Fiszki',
  gapfill: 'Uzupełnij zdanie',
  letters: 'Literki',
  pairs: 'Dopasuj pary',
  listening: 'Słuchanie',
  mix: 'Mix',
};

export const MODE_DESCRIPTIONS: Record<GameMode, string> = {
  typing: 'Wpisz tłumaczenie słówka.',
  choice: 'Wybierz jedną z 4 odpowiedzi.',
  flashcards: 'Odwróć kartę i oceń się sam.',
  gapfill: 'Wpisz brakujące słowo w przykładowym zdaniu.',
  letters: 'Ułóż słowo z rozsypanych liter.',
  pairs: 'Połącz 6 par angielski–polski na czas.',
  listening: 'Posłuchaj i wpisz, co słyszysz, lub tłumaczenie.',
  mix: 'Różne tryby na zmianę.',
};

/** Modes where the answer is typed (allowed on Hard). */
const TYPING_MODES: ReadonlySet<QuestionMode> = new Set(['typing', 'gapfill', 'listening']);

export function isTypingMode(mode: GameMode): boolean {
  return mode === 'mix' || TYPING_MODES.has(mode as QuestionMode);
}

/** Hard is typing-only: non-typing modes become "Tłumaczenie". Mix stays but only rotates typing modes. */
export function effectiveSessionMode(mode: GameMode, difficulty: Difficulty): { mode: GameMode; overridden: boolean } {
  if (DIFFICULTY[difficulty].typingOnly && !isTypingMode(mode)) return { mode: 'typing', overridden: true };
  return { mode, overridden: false };
}

// ---- Gap fill ----

export interface GapLocation {
  before: string;
  match: string;
  after: string;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function gapCandidates(enField: string): string[] {
  const out = new Set<string>();
  for (const alt of splitAlternatives(enField)) {
    const base = displayAlternative(alt);
    if (!base) continue;
    out.add(base);
    const noTo = base.replace(/^to\s+/i, '');
    out.add(noTo);
    out.add(noTo.replace(/^(a|an|the)\s+/i, ''));
  }
  return Array.from(out)
    .filter((c) => Array.from(c.replace(/[^\p{L}]/gu, '')).length >= 2)
    .sort((a, b) => b.length - a.length);
}

/**
 * Locate the full target phrase in the example sentence (whole words, case-insensitive).
 * Only safe when the phrase occurs exactly once. Never alters or invents the sentence.
 */
export function locateGap(example: string | undefined, enField: string): GapLocation | null {
  if (!example || !example.trim()) return null;
  for (const candidate of gapCandidates(enField)) {
    const pattern = collapseWhitespace(candidate).split(' ').map(escapeRegex).join('\\s+');
    const re = new RegExp(`(?<![\\p{L}\\p{N}'’-])${pattern}(?![\\p{L}\\p{N}'’-])`, 'giu');
    const matches = Array.from(example.matchAll(re));
    if (matches.length !== 1) continue;
    const m = matches[0];
    const start = m.index ?? 0;
    return { before: example.slice(0, start), match: m[0], after: example.slice(start + m[0].length) };
  }
  return null;
}

export function canGapFill(word: Word): boolean {
  return locateGap(word.example, word.en) !== null;
}

/** Why gap-fill has no eligible words in a pool. */
export function gapFillUnavailableReason(pool: readonly Word[]): string {
  const withExample = pool.filter((w) => w.example && w.example.trim()).length;
  if (withExample === 0) return 'Żadne z wybranych słówek nie ma przykładowego zdania. Dodaj zdania w edycji słówek lub przez import (3. kolumna).';
  return `${withExample} słówek ma przykład, ale w żadnym nie da się bezpiecznie odnaleźć całej frazy (np. inna forma słowa lub kilka wystąpień). Zdań nie wymyślamy — popraw przykłady w edycji słówek.`;
}

// ---- Letters ----

export interface LetterTile {
  id: string;
  char: string;
}

export interface LetterWord {
  /** Target characters of this word in order (letters and fixed chars like ' or -). */
  chars: string[];
  /** Which positions in `chars` are letters to fill (others are fixed). */
  letterPositions: number[];
  tiles: LetterTile[];
}

export interface LetterPuzzle {
  target: string;
  words: LetterWord[];
}

/** The answer used for letters: first alternative without notes. */
export function lettersTarget(word: Pick<Word, 'en' | 'pl'>, direction: Direction): string {
  return displayAlternative(splitAlternatives(answerField(word, direction))[0] ?? '');
}

export function countLetters(text: string): number {
  return Array.from(text.replace(/[^\p{L}\p{N}]/gu, '')).length;
}

export function canLetters(word: Word, direction: Direction): boolean {
  const n = countLetters(lettersTarget(word, direction));
  return n >= LETTERS_MIN_LETTERS && n <= LETTERS_MAX_LETTERS;
}

const isLetter = (c: string) => /[\p{L}\p{N}]/u.test(c);

/**
 * Shuffle letters within each word (word boundaries preserved). Every tile has a unique id,
 * so repeated letters are separate tiles. Words longer than 1 letter are reshuffled until they differ.
 */
export function buildLetterPuzzle(target: string, rng: Rng): LetterPuzzle {
  const words = collapseWhitespace(target).split(' ').filter(Boolean);
  let tileId = 0;
  return {
    target: collapseWhitespace(target),
    words: words.map((w) => {
      const chars = Array.from(w);
      const letterPositions = chars.map((c, i) => (isLetter(c) ? i : -1)).filter((i) => i >= 0);
      const letters = letterPositions.map((i) => chars[i]);
      let order = shuffle(letters, rng);
      const distinct = new Set(letters).size > 1;
      for (let tries = 0; distinct && tries < 10 && order.join('') === letters.join(''); tries++) order = shuffle(letters, rng);
      return { chars, letterPositions, tiles: order.map((char) => ({ id: `t${tileId++}`, char })) };
    }),
  };
}

/** Assemble the answer string from tile ids picked in order. Fixed chars are inserted automatically. */
export function assembleLetters(puzzle: LetterPuzzle, pickedIds: readonly string[]): string {
  const byId = new Map<string, string>();
  for (const w of puzzle.words) for (const t of w.tiles) byId.set(t.id, t.char);
  let k = 0;
  const parts: string[] = [];
  for (const w of puzzle.words) {
    let built = '';
    let complete = true;
    for (let i = 0; i < w.chars.length; i++) {
      if (!w.letterPositions.includes(i)) {
        built += w.chars[i];
        continue;
      }
      const id = pickedIds[k++];
      if (id === undefined) {
        complete = false;
        break;
      }
      built += byId.get(id) ?? '';
    }
    parts.push(built);
    if (!complete) break;
  }
  return parts.join(' ');
}

export function totalLetterSlots(puzzle: LetterPuzzle): number {
  return puzzle.words.reduce((n, w) => n + w.letterPositions.length, 0);
}

// ---- Pairs ----

/** Pick `count` words with pairwise-distinct EN and PL answers; null if impossible. */
export function pickPairs(ordered: readonly Word[], count = PAIRS_COUNT): Word[] | null {
  const chosen: Word[] = [];
  for (const w of ordered) {
    if (chosen.some((c) => wordsConflict(c, w))) continue;
    chosen.push(w);
    if (chosen.length === count) return chosen;
  }
  return null;
}

export function countUnambiguousPairs(pool: readonly Word[], limit = PAIRS_COUNT): number {
  const chosen: Word[] = [];
  for (const w of pool) {
    if (chosen.some((c) => wordsConflict(c, w))) continue;
    chosen.push(w);
    if (chosen.length >= limit) break;
  }
  return chosen.length;
}

// ---- Eligibility ----

export interface ModeContext {
  direction: Direction;
  difficulty: Difficulty;
  speechAvailable: boolean;
  /** Whether enough distinct distractors exist for this word. */
  hasDistractors: boolean;
}

export function eligibleQuestionModes(word: Word, ctx: ModeContext): QuestionMode[] {
  const modes: QuestionMode[] = ['typing'];
  if (ctx.hasDistractors) modes.push('choice');
  modes.push('flashcards');
  if (canGapFill(word)) modes.push('gapfill');
  if (canLetters(word, ctx.direction)) modes.push('letters');
  if (ctx.speechAvailable) modes.push('listening');
  if (DIFFICULTY[ctx.difficulty].typingOnly) return modes.filter((m) => TYPING_MODES.has(m));
  return modes;
}

/** Choose the next mix mode, avoiding the last MIX_AVOID_LAST modes when possible. */
export function pickMixMode(candidates: readonly QuestionMode[], history: readonly QuestionMode[], rng: Rng): QuestionMode {
  if (candidates.length === 0) return 'typing';
  const recent = history.slice(-MIX_AVOID_LAST);
  let options = candidates.filter((m) => !recent.includes(m));
  if (options.length === 0) options = candidates.filter((m) => m !== history[history.length - 1]);
  if (options.length === 0) options = candidates.slice();
  return options[rng.int(0, options.length - 1)];
}
