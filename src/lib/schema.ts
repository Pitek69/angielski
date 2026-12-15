// Defaults and defensive sanitizers for persisted / imported data. Pure.
import type {
  AppState,
  BackupMeta,
  DayActivity,
  DifficultySetting,
  GameMode,
  ReviewDecision,
  SessionRecord,
  Settings,
  Word,
} from '../types';
import { DAILY_GOAL_MAX, DAILY_GOAL_MIN, DEFAULT_DAILY_GOAL, EXAMPLE_MAX_LENGTH, HISTORY_MAX, WORD_MAX_LENGTH } from './config';
import { isValidIso } from './dates';
import { clampBox } from './leitner';

export const SCHEMA_VERSION = 1;

export const DEFAULT_SETTINGS: Settings = {
  voiceLocale: 'en-GB',
  sounds: true,
  theme: 'system',
  defaultDifficulty: 'easy',
  dailyGoal: DEFAULT_DAILY_GOAL,
};

export function defaultState(words: Word[] = []): AppState {
  return {
    schemaVersion: SCHEMA_VERSION,
    words,
    history: [],
    xp: 0,
    activity: {},
    settings: { ...DEFAULT_SETTINGS },
    backup: {},
    reviewDecisions: [],
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 1e9;

const DIFFICULTIES: DifficultySetting[] = ['easy', 'medium', 'hard', 'adaptive'];
const MODES: GameMode[] = ['typing', 'choice', 'flashcards', 'gapfill', 'letters', 'listening', 'pairs', 'mix'];

/** Validate one word; returns null when invalid. */
export function sanitizeWord(raw: unknown): Word | null {
  if (!isObj(raw)) return null;
  const { id, en, pl, example, category, box, attempts, correct, lastSeen, lastWrong } = raw;
  if (!isStr(id, 100) || !id.trim()) return null;
  if (!isStr(en, WORD_MAX_LENGTH) || !en.trim()) return null;
  if (!isStr(pl, WORD_MAX_LENGTH) || !pl.trim()) return null;
  if (example !== undefined && !isStr(example, EXAMPLE_MAX_LENGTH)) return null;
  if (category !== undefined && !isStr(category, 80)) return null;
  if (typeof box !== 'number' || !Number.isInteger(box) || box < 1 || box > 5) return null;
  if (!isCount(attempts) || !isCount(correct) || correct > attempts) return null;
  if (lastSeen !== undefined && !isValidIso(lastSeen)) return null;
  if (lastWrong !== undefined && !isValidIso(lastWrong)) return null;
  const word: Word = { id, en: en.trim(), pl: pl.trim(), box: clampBox(box), attempts, correct };
  if (typeof example === 'string' && example.trim()) word.example = example.trim();
  if (typeof category === 'string' && category.trim()) word.category = category.trim();
  if (lastSeen) word.lastSeen = lastSeen as string;
  if (lastWrong) word.lastWrong = lastWrong as string;
  return word;
}

export function sanitizeSessionRecord(raw: unknown): SessionRecord | null {
  if (!isObj(raw)) return null;
  const { id, date, mode, difficulty, score, accuracy, durationMs, questions, correct, mistakes } = raw;
  if (!isStr(id, 100) || !isValidIso(date)) return null;
  if (!MODES.includes(mode as GameMode) || !DIFFICULTIES.includes(difficulty as DifficultySetting)) return null;
  if (!isCount(score) || !isCount(durationMs) || !isCount(questions) || !isCount(correct)) return null;
  if (typeof accuracy !== 'number' || !(accuracy >= 0 && accuracy <= 1)) return null;
  const cleanMistakes: SessionRecord['mistakes'] = [];
  if (Array.isArray(mistakes)) {
    for (const m of mistakes.slice(0, 500)) {
      if (isObj(m) && isStr(m.wordId, 100) && isStr(m.en, WORD_MAX_LENGTH) && isStr(m.pl, WORD_MAX_LENGTH)) {
        cleanMistakes.push({ wordId: m.wordId, en: m.en, pl: m.pl, given: isStr(m.given, WORD_MAX_LENGTH) ? m.given : '' });
      }
    }
  } else if (mistakes !== undefined) return null;
  return {
    id,
    date: date as string,
    mode: mode as GameMode,
    difficulty: difficulty as DifficultySetting,
    score,
    accuracy,
    durationMs,
    questions,
    correct,
    mistakes: cleanMistakes,
  };
}

export function sanitizeDayActivity(raw: unknown): DayActivity | null {
  if (!isObj(raw)) return null;
  const { words, answers, correct, xp } = raw;
  if (!Array.isArray(words) || !words.every((w) => isStr(w, 100))) return null;
  if (!isCount(answers) || !isCount(correct) || !isCount(xp)) return null;
  return { words: Array.from(new Set(words as string[])), answers, correct, xp };
}

export function sanitizeActivity(raw: unknown): Record<string, DayActivity> | null {
  if (!isObj(raw)) return null;
  const out: Record<string, DayActivity> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
    const day = sanitizeDayActivity(value);
    if (!day) return null;
    out[key] = day;
  }
  return out;
}

export function sanitizeSettings(raw: unknown): Settings {
  const s = { ...DEFAULT_SETTINGS };
  if (!isObj(raw)) return s;
  if (raw.voiceLocale === 'en-GB' || raw.voiceLocale === 'en-US') s.voiceLocale = raw.voiceLocale;
  if (typeof raw.sounds === 'boolean') s.sounds = raw.sounds;
  if (raw.theme === 'light' || raw.theme === 'dark' || raw.theme === 'system') s.theme = raw.theme;
  if (DIFFICULTIES.includes(raw.defaultDifficulty as DifficultySetting)) s.defaultDifficulty = raw.defaultDifficulty as DifficultySetting;
  if (typeof raw.dailyGoal === 'number' && Number.isFinite(raw.dailyGoal)) {
    s.dailyGoal = Math.min(DAILY_GOAL_MAX, Math.max(DAILY_GOAL_MIN, Math.round(raw.dailyGoal)));
  }
  return s;
}

export function sanitizeReviewDecision(raw: unknown): ReviewDecision | null {
  if (!isObj(raw)) return null;
  if (!isStr(raw.key, 500) || (raw.choice !== 'local' && raw.choice !== 'incoming') || !isValidIso(raw.decidedAt)) return null;
  return { key: raw.key, choice: raw.choice, decidedAt: raw.decidedAt as string };
}

export function sanitizeBackupMeta(raw: unknown): BackupMeta {
  const meta: BackupMeta = {};
  if (!isObj(raw)) return meta;
  if (isValidIso(raw.lastBackupAt)) meta.lastBackupAt = raw.lastBackupAt;
  if (isCount(raw.dismissedReminderBucket)) meta.dismissedReminderBucket = raw.dismissedReminderBucket;
  return meta;
}

export interface StrictResult<T> {
  ok: boolean;
  value?: T;
  error?: string;
}

/** Strict validation of a list: every entry must be valid. */
export function strictList<T>(raw: unknown, sanitize: (x: unknown) => T | null, label: string, max: number): StrictResult<T[]> {
  if (!Array.isArray(raw)) return { ok: false, error: `Pole „${label}” ma nieprawidłowy format.` };
  if (raw.length > max) return { ok: false, error: `Za dużo elementów w „${label}” (${raw.length}).` };
  const out: T[] = [];
  for (let i = 0; i < raw.length; i++) {
    const v = sanitize(raw[i]);
    if (!v) return { ok: false, error: `Element nr ${i + 1} w „${label}” jest nieprawidłowy.` };
    out.push(v);
  }
  return { ok: true, value: out };
}

/**
 * Lenient load of persisted app state: invalid entries are dropped, missing parts default.
 * Returns null if the structure is unusable.
 */
export function sanitizeAppState(raw: unknown): { state: AppState; dropped: number } | null {
  if (!isObj(raw) || !Array.isArray(raw.words)) return null;
  let dropped = 0;
  const seen = new Set<string>();
  const words: Word[] = [];
  for (const w of raw.words) {
    const clean = sanitizeWord(w);
    if (!clean || seen.has(clean.id)) {
      dropped++;
      continue;
    }
    seen.add(clean.id);
    words.push(clean);
  }
  const history: SessionRecord[] = [];
  if (Array.isArray(raw.history)) {
    for (const h of raw.history.slice(-HISTORY_MAX)) {
      const clean = sanitizeSessionRecord(h);
      if (clean) history.push(clean);
      else dropped++;
    }
  }
  const activity = sanitizeActivity(raw.activity) ?? {};
  const reviewDecisions: ReviewDecision[] = [];
  if (Array.isArray(raw.reviewDecisions)) {
    for (const d of raw.reviewDecisions) {
      const clean = sanitizeReviewDecision(d);
      if (clean) reviewDecisions.push(clean);
    }
  }
  return {
    state: {
      schemaVersion: SCHEMA_VERSION,
      words,
      history,
      xp: isCount(raw.xp) ? raw.xp : 0,
      activity,
      settings: sanitizeSettings(raw.settings),
      backup: sanitizeBackupMeta(raw.backup),
      reviewDecisions,
    },
    dropped,
  };
}
