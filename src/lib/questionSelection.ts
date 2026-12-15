// Weighted word selection, requeue of mistakes, filters, distractor ranking.
import type { Direction, Word } from '../types';
import {
  BOX_WEIGHTS,
  CHOICE_OPTIONS,
  DISTRACTOR_SAMPLE_POOL,
  DUE_WEIGHT_FACTOR,
  HARD_WORD_ACCURACY,
  HARD_WORD_MIN_ATTEMPTS,
  HARD_WORD_RECENT_DAYS,
  NEW_WORD_WEIGHT,
  RECENT_MISS_DAYS,
  RECENT_MISS_FACTOR,
  REQUEUE_MAX_GAP,
  REQUEUE_MIN_GAP,
} from './config';
import { levenshtein } from './checkAnswer';
import { DAY_MS } from './dates';
import { isDue } from './leitner';
import { normalizeAnswer, splitAlternatives } from './normalize';
import { type Rng, shuffle, weightedIndex } from './rng';

// ---- Filters ----

export interface WordFilter {
  category: string | null;
  onlyHard: boolean;
  onlyNew: boolean;
  wordIds?: string[];
}

export function isNewWord(w: Word): boolean {
  return w.attempts === 0;
}

export function isHardWord(w: Word, now: number = Date.now()): boolean {
  if (w.attempts === 0) return false;
  if (w.attempts >= HARD_WORD_MIN_ATTEMPTS && w.correct / w.attempts < HARD_WORD_ACCURACY) return true;
  if (w.lastWrong && now - Date.parse(w.lastWrong) <= HARD_WORD_RECENT_DAYS * DAY_MS) return true;
  return false;
}

export function filterWords(words: readonly Word[], filter: WordFilter, now: number = Date.now()): Word[] {
  const idSet = filter.wordIds ? new Set(filter.wordIds) : null;
  return words.filter((w) => {
    if (idSet && !idSet.has(w.id)) return false;
    if (filter.category && (w.category ?? '') !== filter.category) return false;
    if (filter.onlyNew && !isNewWord(w)) return false;
    if (filter.onlyHard && !isHardWord(w, now)) return false;
    return true;
  });
}

// ---- Weights ----

export function selectionWeight(w: Word, now: number = Date.now()): number {
  if (w.attempts === 0) return NEW_WORD_WEIGHT;
  let weight: number = BOX_WEIGHTS[w.box];
  if (isDue(w, now)) weight *= DUE_WEIGHT_FACTOR;
  if (w.lastWrong && now - Date.parse(w.lastWrong) <= RECENT_MISS_DAYS * DAY_MS) weight *= RECENT_MISS_FACTOR;
  return weight;
}

// ---- Selector ----

export interface RequeueEntry {
  wordId: string;
  /** Question position (0-based) at which the word should be asked again. */
  at: number;
}

export interface SelectorState {
  /** Number of questions picked so far (= position of the next question). */
  position: number;
  lastId: string | null;
  askedCount: Record<string, number>;
  requeue: RequeueEntry[];
}

export function initSelector(): SelectorState {
  return { position: 0, lastId: null, askedCount: {}, requeue: [] };
}

export interface PickResult {
  word: Word;
  fromRequeue: boolean;
  state: SelectorState;
}

/**
 * Pick the next word. Due requeued words come first; otherwise weighted random,
 * preferring words not yet asked in this session, never the previous word if another exists.
 */
export function pickNextWord(pool: readonly Word[], state: SelectorState, rng: Rng, now: number = Date.now()): PickResult | null {
  if (pool.length === 0) return null;
  const byId = new Map(pool.map((w) => [w.id, w]));
  const due = state.requeue
    .filter((r) => r.at <= state.position && byId.has(r.wordId))
    .sort((a, b) => a.at - b.at);
  for (const entry of due) {
    if (entry.wordId === state.lastId && pool.length > 1) continue;
    const word = byId.get(entry.wordId)!;
    return { word, fromRequeue: true, state: advance(state, word.id, entry) };
  }

  const pending = new Set(state.requeue.map((r) => r.wordId));
  let candidates = pool.filter((w) => w.id !== state.lastId);
  if (candidates.length === 0) candidates = pool.slice();
  const notPending = candidates.filter((w) => !pending.has(w.id));
  if (notPending.length > 0) candidates = notPending;
  const unasked = candidates.filter((w) => !state.askedCount[w.id]);
  if (unasked.length > 0) candidates = unasked;
  else {
    // Everything asked: prefer the least asked words.
    const min = Math.min(...candidates.map((w) => state.askedCount[w.id] ?? 0));
    candidates = candidates.filter((w) => (state.askedCount[w.id] ?? 0) === min);
  }
  const idx = weightedIndex(candidates.map((w) => selectionWeight(w, now)), rng);
  const word = candidates[idx >= 0 ? idx : 0];
  // A word picked normally that also has a pending requeue keeps that entry removed.
  const entry = state.requeue.find((r) => r.wordId === word.id);
  return { word, fromRequeue: false, state: advance(state, word.id, entry) };
}

function advance(state: SelectorState, wordId: string, consumed?: RequeueEntry): SelectorState {
  return {
    position: state.position + 1,
    lastId: wordId,
    askedCount: { ...state.askedCount, [wordId]: (state.askedCount[wordId] ?? 0) + 1 },
    requeue: consumed ? state.requeue.filter((r) => r !== consumed) : state.requeue,
  };
}

/**
 * Schedule a missed word to come back 3-5 questions later.
 * `remaining` = questions left after the current one (null = unlimited).
 * Returns the unchanged state when the session is too short.
 */
export function scheduleRequeue(state: SelectorState, wordId: string, rng: Rng, remaining: number | null): { state: SelectorState; scheduled: boolean } {
  if (remaining !== null && remaining < REQUEUE_MIN_GAP) return { state, scheduled: false };
  const maxGap = remaining === null ? REQUEUE_MAX_GAP : Math.min(REQUEUE_MAX_GAP, remaining);
  const gap = rng.int(REQUEUE_MIN_GAP, maxGap);
  // Current question sits at position - 1.
  const at = state.position - 1 + gap;
  const requeue = state.requeue.filter((r) => r.wordId !== wordId).concat({ wordId, at });
  return { state: { ...state, requeue }, scheduled: true };
}

// ---- Answers and distractors ----

export function answerField(word: Pick<Word, 'en' | 'pl'>, direction: Direction): string {
  return direction === 'en-pl' ? word.pl : word.en;
}

export function promptField(word: Pick<Word, 'en' | 'pl'>, direction: Direction): string {
  return direction === 'en-pl' ? word.en : word.pl;
}

interface NormInfo {
  en: Set<string>;
  pl: Set<string>;
  primaryEn: string;
  primaryPl: string;
}

// Normalization is cached per field text: distractor ranking runs on every question over the whole list.
const normCache = new Map<string, { set: Set<string>; primary: string }>();
function normField(field: string): { set: Set<string>; primary: string } {
  let hit = normCache.get(field);
  if (!hit) {
    const alts = splitAlternatives(field).map((a) => normalizeAnswer(a, { fold: true }));
    hit = { set: new Set(alts), primary: alts[0] ?? '' };
    if (normCache.size > 50_000) normCache.clear();
    normCache.set(field, hit);
  }
  return hit;
}

function info(w: Pick<Word, 'en' | 'pl'>): NormInfo {
  const en = normField(w.en);
  const pl = normField(w.pl);
  return { en: en.set, pl: pl.set, primaryEn: en.primary, primaryPl: pl.primary };
}

function intersects(a: Set<string>, b: Set<string>): boolean {
  for (const x of a) if (b.has(x)) return true;
  return false;
}

/** Two words are interchangeable in a question if either side shares an alternative. */
export function wordsConflict(a: Pick<Word, 'en' | 'pl'>, b: Pick<Word, 'en' | 'pl'>): boolean {
  const ia = info(a);
  const ib = info(b);
  return intersects(ia.pl, ib.pl) || intersects(ia.en, ib.en);
}

function primaryNorm(field: string): string {
  return normField(field).primary;
}

/** Rank distractor candidates by same category, similar length and similar spelling. */
export function rankDistractors(target: Word, pool: readonly Word[], direction: Direction): Word[] {
  const t = primaryNorm(answerField(target, direction));
  const scored: { w: Word; score: number }[] = [];
  for (const w of pool) {
    if (w.id === target.id || wordsConflict(w, target)) continue;
    const c = primaryNorm(answerField(w, direction));
    if (!c) continue;
    const maxLen = Math.max(t.length, c.length, 1);
    const lengthSim = 1 - Math.abs(t.length - c.length) / maxLen;
    const category = target.category && w.category === target.category ? 3 : 0;
    // Spelling similarity only matters among plausible candidates (bounded cost on big lists).
    const spellingSim = category > 0 || lengthSim > 0.6 || pool.length < 300 ? 1 - levenshtein(t, c) / maxLen : 0;
    scored.push({ w, score: category + 2 * lengthSim + 2 * spellingSim });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.w);
}

/**
 * Pick distinct distractors (no shared translation with the target or each other).
 * Returns null when not enough distinct answers exist.
 */
export function pickDistractors(target: Word, pool: readonly Word[], direction: Direction, rng: Rng, count = CHOICE_OPTIONS - 1): Word[] | null {
  const ranked = rankDistractors(target, pool, direction);
  const chosen: Word[] = [];
  const sample = shuffle(ranked.slice(0, DISTRACTOR_SAMPLE_POOL), rng);
  const ordered = sample.concat(ranked.slice(DISTRACTOR_SAMPLE_POOL));
  for (const w of ordered) {
    if (chosen.length >= count) break;
    if (chosen.some((c) => wordsConflict(c, w))) continue;
    chosen.push(w);
  }
  return chosen.length >= count ? chosen : null;
}

export interface ChoiceOptions {
  options: string[];
  correctIndex: number;
}

export function buildChoiceOptions(target: Word, distractors: readonly Word[], direction: Direction, rng: Rng): ChoiceOptions {
  const all = shuffle([target, ...distractors], rng);
  return { options: all.map((w) => answerField(w, direction)), correctIndex: all.indexOf(target) };
}

/** Count distinct answers available (used to explain choice fallback). */
export function countDistinctAnswers(pool: readonly Word[]): number {
  const kept: Word[] = [];
  for (const w of pool) {
    if (!kept.some((k) => wordsConflict(k, w))) kept.push(w);
    if (kept.length >= 50) break;
  }
  return kept.length;
}
