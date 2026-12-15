// Lifeline applicability and hint patterns. Pure.
import type { LifelineId, QuestionMode } from '../types';
import { EXTRA_TIME_SECONDS, PRONOUNCE_COST } from './config';
import { collapseWhitespace } from './normalize';

export const LIFELINE_LABELS: Record<LifelineId, string> = {
  firstLetter: 'Pierwsza litera',
  oneWord: 'Jedno słowo',
  fiftyFifty: '50/50',
  extraTime: `+${EXTRA_TIME_SECONDS} s`,
  skip: 'Pomiń',
  pronounce: 'Wymowa',
};

export const LIFELINE_HELP: Record<LifelineId, string> = {
  firstLetter: 'Odsłania kolejną literę każdego słowa. Kara punktowa.',
  oneWord: 'Odsłania jedno całe słowo frazy. Kara punktowa.',
  fiftyFifty: 'Usuwa dwie błędne odpowiedzi. Kara punktowa.',
  extraTime: `Dodaje ${EXTRA_TIME_SECONDS} sekund. Bez kary.`,
  skip: 'Pomija pytanie — słówko wróci później. Tracisz serię, ale nie życie.',
  pronounce: `Odtwarza angielskie słowo. Koszt ${PRONOUNCE_COST} pkt.`,
};

/** Hint-giving lifelines counted for the percentage penalty. */
export const HINT_LIFELINES: ReadonlySet<LifelineId> = new Set(['firstLetter', 'oneWord', 'fiftyFifty']);

export interface LifelineContext {
  mode: QuestionMode;
  /** The answer the user must produce (first alternative, display form). */
  answer: string;
  revealedLetters: number;
  revealedWords: readonly number[];
  removedOptions: number;
  optionCount: number;
  timerActive: boolean;
  speechAvailable: boolean;
  remaining: number;
}

export interface Applicability {
  available: boolean;
  reason?: string;
}

const LETTER_MODES: ReadonlySet<QuestionMode> = new Set(['typing', 'gapfill', 'listening', 'letters']);

export function answerWords(answer: string): string[] {
  return collapseWhitespace(answer).split(' ').filter(Boolean);
}

function letterCount(word: string): number {
  return Array.from(word.replace(/[^\p{L}\p{N}]/gu, '')).length;
}

export function lifelineApplicability(id: LifelineId, ctx: LifelineContext): Applicability {
  if (ctx.remaining <= 0) return { available: false, reason: 'Wykorzystano wszystkie użycia.' };
  if (ctx.mode === 'pairs') return { available: false, reason: 'Koła ratunkowe nie działają w trybie Dopasuj pary.' };
  const words = answerWords(ctx.answer);
  switch (id) {
    case 'firstLetter': {
      if (!LETTER_MODES.has(ctx.mode)) return { available: false, reason: 'Działa tylko przy wpisywaniu odpowiedzi.' };
      const hidden = words.some((w, i) => !ctx.revealedWords.includes(i) && letterCount(w) > ctx.revealedLetters);
      return hidden ? { available: true } : { available: false, reason: 'Wszystkie litery są już widoczne.' };
    }
    case 'oneWord': {
      if (!LETTER_MODES.has(ctx.mode)) return { available: false, reason: 'Działa tylko przy wpisywaniu odpowiedzi.' };
      if (words.length < 2) return { available: false, reason: 'Tylko dla wyrażeń z kilku słów.' };
      const hidden = words.some((w, i) => !ctx.revealedWords.includes(i) && letterCount(w) > ctx.revealedLetters);
      return hidden ? { available: true } : { available: false, reason: 'Wszystkie słowa są już widoczne.' };
    }
    case 'fiftyFifty':
      if (ctx.mode !== 'choice') return { available: false, reason: 'Tylko w wyborze wielokrotnym.' };
      if (ctx.removedOptions > 0) return { available: false, reason: 'Już użyte w tym pytaniu.' };
      if (ctx.optionCount < 4) return { available: false, reason: 'Za mało opcji.' };
      return { available: true };
    case 'extraTime':
      return ctx.timerActive ? { available: true } : { available: false, reason: 'Niedostępne — timer jest wyłączony.' };
    case 'skip':
      return { available: true };
    case 'pronounce':
      if (!ctx.speechAvailable) return { available: false, reason: 'Synteza mowy jest niedostępna w tej przeglądarce.' };
      if (ctx.mode === 'listening') return { available: false, reason: 'W trybie Słuchanie użyj przycisku „Odtwórz ponownie”.' };
      return { available: true };
  }
}

/** Index of the next word to reveal for "Jedno słowo" (first hidden word), or -1. */
export function nextWordToReveal(answer: string, revealedWords: readonly number[]): number {
  return answerWords(answer).findIndex((_, i) => !revealedWords.includes(i));
}

/**
 * Hint pattern: first `letters` letters of each word shown, revealed words shown fully,
 * hidden letters as "_" separated by spaces, words by double spaces. "come up with", 1 -> "c_ _ _  u_  w_ _ _".
 */
export function hintPattern(answer: string, letters: number, revealedWords: readonly number[] = []): string {
  return answerWords(answer)
    .map((word, wi) => {
      if (revealedWords.includes(wi)) return word;
      let shown = 0;
      let out = '';
      for (const c of Array.from(word)) {
        if (!/[\p{L}\p{N}]/u.test(c)) {
          out += c;
          continue;
        }
        shown++;
        if (shown <= letters) out += c;
        else out += out.endsWith('_') ? ' _' : '_';
      }
      return out;
    })
    .join('  ');
}
