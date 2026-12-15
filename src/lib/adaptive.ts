// Adaptive difficulty: up after N consecutive correct, down after M mistakes.
import type { Difficulty, Verdict } from '../types';
import { ADAPTIVE_DOWN_AFTER_MISTAKES, ADAPTIVE_START, ADAPTIVE_UP_AFTER_CORRECT } from './config';

const ORDER: Difficulty[] = ['easy', 'medium', 'hard'];

export interface AdaptiveState {
  level: Difficulty;
  correctRun: number;
  mistakes: number;
}

export function initAdaptive(level: Difficulty = ADAPTIVE_START): AdaptiveState {
  return { level, correctRun: 0, mistakes: 0 };
}

export interface AdaptiveStep {
  state: AdaptiveState;
  changed: 'up' | 'down' | null;
}

/** Counters reset after every level change. "Almost" breaks the correct run but is not a mistake. */
export function adaptiveStep(state: AdaptiveState, verdict: Verdict | 'skipped'): AdaptiveStep {
  const idx = ORDER.indexOf(state.level);
  if (verdict === 'correct') {
    const correctRun = state.correctRun + 1;
    if (correctRun >= ADAPTIVE_UP_AFTER_CORRECT && idx < ORDER.length - 1) {
      return { state: { level: ORDER[idx + 1], correctRun: 0, mistakes: 0 }, changed: 'up' };
    }
    return { state: { ...state, correctRun }, changed: null };
  }
  if (verdict === 'incorrect') {
    const mistakes = state.mistakes + 1;
    if (mistakes >= ADAPTIVE_DOWN_AFTER_MISTAKES && idx > 0) {
      return { state: { level: ORDER[idx - 1], correctRun: 0, mistakes: 0 }, changed: 'down' };
    }
    return { state: { ...state, correctRun: 0, mistakes }, changed: null };
  }
  return { state: { ...state, correctRun: 0 }, changed: null };
}
