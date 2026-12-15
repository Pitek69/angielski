// Applying session results to persistent app state. Pure.
import type { AppState, SessionRecord, Word } from '../types';
import { HISTORY_MAX } from './config';
import { dayKey } from './dates';
import type { AnswerRecord } from './session';

/** Apply answer records: word stats, daily activity, XP. Idempotency is ensured by the caller (records applied once). */
export function recordAnswers(state: AppState, records: readonly AnswerRecord[]): AppState {
  if (records.length === 0) return state;
  const updates = new Map<string, Word>();
  for (const r of records) updates.set(r.wordId, r.wordAfter);
  const words = state.words.map((w) => {
    const u = updates.get(w.id);
    if (!u) return w;
    const next: Word = { ...w, box: u.box, attempts: u.attempts, correct: u.correct };
    if (u.lastSeen) next.lastSeen = u.lastSeen;
    if (u.lastWrong) next.lastWrong = u.lastWrong;
    return next;
  });
  const activity = { ...state.activity };
  let xp = state.xp;
  for (const r of records) {
    xp += r.points;
    const key = dayKey(r.at);
    const day = activity[key] ? { ...activity[key], words: activity[key].words.slice() } : { words: [], answers: 0, correct: 0, xp: 0 };
    day.xp += r.points;
    if (r.verdict !== 'skipped') {
      day.answers += 1;
      if (r.verdict === 'correct') day.correct += 1;
      if (!day.words.includes(r.wordId)) day.words.push(r.wordId);
    }
    activity[key] = day;
  }
  return { ...state, words, activity, xp };
}

export function addSessionRecord(state: AppState, record: SessionRecord): AppState {
  if (state.history.some((h) => h.id === record.id)) return state;
  return { ...state, history: [...state.history, record].slice(-HISTORY_MAX) };
}

/** "Resetuj postęp": keep words and settings, clear all learning progress. */
export function resetProgress(state: AppState): AppState {
  return {
    ...state,
    words: state.words.map((w) => {
      const clean: Word = { id: w.id, en: w.en, pl: w.pl, box: 1, attempts: 0, correct: 0 };
      if (w.example) clean.example = w.example;
      if (w.category) clean.category = w.category;
      return clean;
    }),
    history: [],
    xp: 0,
    activity: {},
    reviewDecisions: [],
  };
}
