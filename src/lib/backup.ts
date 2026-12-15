// Backup snapshots: JSON + compressed code, safe validation, restore preview, overwrite and merge.
// Pure logic; compression is injected (browser wrapper by default).
import type { AppState, BackupMeta, DayActivity, ReviewDecision, SessionRecord, Snapshot, Word } from '../types';
import {
  BACKUP_CODE_PREFIX,
  BACKUP_FORMAT,
  BACKUP_MAX_BYTES,
  BACKUP_MAX_CODE_CHARS,
  BACKUP_REMINDER_STUDY_DAYS,
  BACKUP_STALE_DAYS,
  BACKUP_VERSION,
  HISTORY_MAX,
} from './config';
import { calendarDaysBetween, dayKey, isValidIso } from './dates';
import { wordKey } from './normalize';
import {
  SCHEMA_VERSION,
  sanitizeActivity,
  sanitizeReviewDecision,
  sanitizeSessionRecord,
  sanitizeSettings,
  sanitizeWord,
  strictList,
} from './schema';
import { levelFromXp } from './scoring';

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export interface Codec {
  compress(data: Uint8Array): Promise<Uint8Array>;
  /** Must reject when output exceeds maxBytes. */
  decompress(data: Uint8Array, maxBytes: number): Promise<Uint8Array>;
}

// ---------------------------------------------------------------------------
// Snapshot creation and serialization
// ---------------------------------------------------------------------------

export function lastStudyDate(activity: Record<string, DayActivity>): string | null {
  const days = Object.keys(activity).filter((k) => activity[k].answers > 0).sort();
  return days.length ? days[days.length - 1] : null;
}

export function createSnapshot(state: AppState, now: Date | number = Date.now()): Snapshot {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: new Date(now).toISOString(),
    meta: {
      schemaVersion: SCHEMA_VERSION,
      wordCount: state.words.length,
      historyCount: state.history.length,
      xp: state.xp,
      lastStudyDate: lastStudyDate(state.activity),
    },
    data: {
      words: state.words,
      history: state.history,
      xp: state.xp,
      activity: state.activity,
      settings: state.settings,
      reviewDecisions: state.reviewDecisions,
    },
  };
}

export function snapshotToJson(snapshot: Snapshot): string {
  return JSON.stringify(snapshot, null, 2);
}

export function backupFileName(now: Date | number = Date.now()): string {
  return `slowka-kopia-${dayKey(now)}.json`;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Strict validation: any invalid part rejects the whole snapshot. */
export function validateSnapshot(raw: unknown): Result<Snapshot> {
  if (!isObj(raw)) return { ok: false, error: 'To nie jest plik kopii zapasowej (brak obiektu JSON).' };
  if (raw.format !== BACKUP_FORMAT) return { ok: false, error: 'To nie jest kopia zapasowa tej aplikacji (nieznany format).' };
  if (typeof raw.version !== 'number' || !Number.isInteger(raw.version)) return { ok: false, error: 'Brak wersji kopii zapasowej.' };
  if (raw.version > BACKUP_VERSION) return { ok: false, error: `Kopia pochodzi z nowszej wersji aplikacji (wersja ${raw.version}). Zaktualizuj aplikację.` };
  if (raw.version < 1) return { ok: false, error: `Nieobsługiwana wersja kopii (${raw.version}).` };
  if (!isValidIso(raw.createdAt)) return { ok: false, error: 'Kopia ma nieprawidłową datę utworzenia.' };
  const data = raw.data;
  if (!isObj(data)) return { ok: false, error: 'Kopia nie zawiera danych.' };

  const words = strictList(data.words, sanitizeWord, 'słówka', 100_000);
  if (!words.ok) return { ok: false, error: words.error! };
  const ids = new Set<string>();
  for (const w of words.value!) {
    if (ids.has(w.id)) return { ok: false, error: `Powtórzony identyfikator słówka „${w.en}”.` };
    ids.add(w.id);
  }
  const history = strictList(data.history ?? [], sanitizeSessionRecord, 'historia sesji', 100_000);
  if (!history.ok) return { ok: false, error: history.error! };
  const activity = sanitizeActivity(data.activity ?? {});
  if (!activity) return { ok: false, error: 'Dane aktywności (dni nauki) są nieprawidłowe.' };
  const decisions = strictList(data.reviewDecisions ?? [], sanitizeReviewDecision, 'decyzje', 100_000);
  if (!decisions.ok) return { ok: false, error: decisions.error! };
  const xp = data.xp;
  if (typeof xp !== 'number' || !Number.isInteger(xp) || xp < 0 || xp > 1e9) return { ok: false, error: 'Nieprawidłowa liczba XP.' };

  const snapshot: Snapshot = {
    format: BACKUP_FORMAT,
    version: raw.version,
    createdAt: raw.createdAt as string,
    meta: {
      schemaVersion: SCHEMA_VERSION,
      wordCount: words.value!.length,
      historyCount: history.value!.length,
      xp,
      lastStudyDate: lastStudyDate(activity),
    },
    data: {
      words: words.value!,
      history: history.value!,
      xp,
      activity,
      settings: sanitizeSettings(data.settings),
      reviewDecisions: decisions.value!,
    },
  };
  return { ok: true, value: snapshot };
}

export function parseSnapshotJson(text: string): Result<Snapshot> {
  if (text.length > BACKUP_MAX_BYTES) return { ok: false, error: 'Plik jest za duży, by był kopią tej aplikacji.' };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Plik nie jest poprawnym JSON-em (może być uszkodzony lub niekompletny).' };
  }
  return validateSnapshot(raw);
}

// ---------------------------------------------------------------------------
// Code: JSON -> deflate -> base64
// ---------------------------------------------------------------------------

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(text: string): Uint8Array | null {
  try {
    const binary = atob(text);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

export async function snapshotToCode(snapshot: Snapshot, codec: Codec): Promise<string> {
  const json = JSON.stringify(snapshot);
  const compressed = await codec.compress(new TextEncoder().encode(json));
  return BACKUP_CODE_PREFIX + bytesToBase64(compressed);
}

export async function codeToSnapshot(code: string, codec: Codec): Promise<Result<Snapshot>> {
  const trimmed = code.replace(/\s+/g, '');
  if (trimmed.length > BACKUP_MAX_CODE_CHARS) return { ok: false, error: 'Kod jest za długi.' };
  if (!trimmed.startsWith(BACKUP_CODE_PREFIX)) return { ok: false, error: `To nie jest kod kopii tej aplikacji (kod powinien zaczynać się od „${BACKUP_CODE_PREFIX}”).` };
  const bytes = base64ToBytes(trimmed.slice(BACKUP_CODE_PREFIX.length));
  if (!bytes || bytes.length === 0) return { ok: false, error: 'Kod jest uszkodzony (nieprawidłowe znaki base64). Skopiuj go ponownie w całości.' };
  let json: string;
  try {
    const raw = await codec.decompress(bytes, BACKUP_MAX_BYTES);
    json = new TextDecoder('utf-8', { fatal: true }).decode(raw);
  } catch (e) {
    const tooBig = e instanceof Error && e.message === 'too-large';
    return { ok: false, error: tooBig ? 'Rozpakowane dane przekraczają limit — kod odrzucony.' : 'Nie udało się rozpakować kodu — jest niepełny lub uszkodzony.' };
  }
  return parseSnapshotJson(json);
}

/** Accept either a JSON file's text or a pasted code. */
export async function parseBackupInput(text: string, codec: Codec): Promise<Result<Snapshot>> {
  const t = text.trim();
  if (!t) return { ok: false, error: 'Wklej kod lub wybierz plik kopii.' };
  if (t.startsWith('{')) return parseSnapshotJson(t);
  return codeToSnapshot(t, codec);
}

// ---------------------------------------------------------------------------
// Restore: preview, overwrite, merge
// ---------------------------------------------------------------------------

export interface StateSummary {
  wordCount: number;
  xp: number;
  level: number;
  lastStudyDate: string | null;
  historyCount: number;
  studyDays: number;
}

export function summarizeData(data: { words: Word[]; xp: number; activity: Record<string, DayActivity>; history: SessionRecord[] }): StateSummary {
  return {
    wordCount: data.words.length,
    xp: data.xp,
    level: levelFromXp(data.xp),
    lastStudyDate: lastStudyDate(data.activity),
    historyCount: data.history.length,
    studyDays: Object.values(data.activity).filter((d) => d.answers > 0).length,
  };
}

export interface Conflict {
  key: string;
  localId: string;
  local: { en: string; pl: string };
  incoming: { en: string; pl: string };
}

export type Resolutions = Record<string, 'local' | 'incoming'>;

export interface MergeStats {
  added: number;
  updated: number;
  unchanged: number;
  historyAdded: number;
  daysAdded: number;
}

export interface MergeResult {
  state: AppState;
  conflicts: Conflict[];
  /** Conflicts without a decision (local translation kept). */
  unresolved: Conflict[];
  stats: MergeStats;
}

export interface RestorePreview {
  createdAt: string;
  current: StateSummary;
  incoming: StateSummary;
  overwrite: { wordsLost: number; wordsNew: number; xpAfter: number; levelAfter: number };
  merge: { added: number; updated: number; conflicts: Conflict[]; xpAfter: number; levelAfter: number; wordCountAfter: number };
}

/** Preview restore effects. Does not mutate `current` or `snapshot`. */
export function previewRestore(current: AppState, snapshot: Snapshot): RestorePreview {
  const incomingIds = new Set(snapshot.data.words.map((w) => w.id));
  const currentIds = new Set(current.words.map((w) => w.id));
  const merged = mergeState(current, snapshot, {});
  return {
    createdAt: snapshot.createdAt,
    current: summarizeData(current),
    incoming: summarizeData(snapshot.data),
    overwrite: {
      wordsLost: current.words.filter((w) => !incomingIds.has(w.id)).length,
      wordsNew: snapshot.data.words.filter((w) => !currentIds.has(w.id)).length,
      xpAfter: snapshot.data.xp,
      levelAfter: levelFromXp(snapshot.data.xp),
    },
    merge: {
      added: merged.stats.added,
      updated: merged.stats.updated,
      conflicts: merged.conflicts,
      xpAfter: merged.state.xp,
      levelAfter: levelFromXp(merged.state.xp),
      wordCountAfter: merged.state.words.length,
    },
  };
}

/** Overwrite replaces the personal study state; device settings and backup metadata stay. */
export function overwriteState(current: AppState, snapshot: Snapshot): AppState {
  const d = structuredClone(snapshot.data);
  return {
    ...current,
    words: d.words,
    history: d.history.slice(-HISTORY_MAX),
    xp: d.xp,
    activity: d.activity,
    reviewDecisions: d.reviewDecisions,
  };
}

function latest(a?: string, b?: string): string | undefined {
  if (!a) return b;
  if (!b) return a;
  return Date.parse(a) >= Date.parse(b) ? a : b;
}

export function conflictKey(localId: string, incoming: { en: string; pl: string }): string {
  return `${localId}::${wordKey(incoming.en)}::${wordKey(incoming.pl)}`;
}

/**
 * Merge: match by id, else by normalized English. Higher box, larger totals and XP (max, not sum),
 * latest dates, union of words, sessions (by id) and study days. Translation differences become conflicts.
 */
export function mergeState(current: AppState, snapshot: Snapshot, resolutions: Resolutions, now: Date | number = Date.now()): MergeResult {
  const incoming = snapshot.data;
  const words = current.words.map((w) => ({ ...w }));
  const indexById = new Map(words.map((w, i) => [w.id, i]));
  const indexByKey = new Map<string, number>();
  words.forEach((w, i) => {
    const k = wordKey(w.en);
    if (!indexByKey.has(k)) indexByKey.set(k, i);
  });
  const matchedLocal = new Set<number>();
  const decisions = new Map<string, ReviewDecision>();
  for (const d of [...current.reviewDecisions, ...incoming.reviewDecisions]) {
    const prev = decisions.get(d.key);
    if (!prev || Date.parse(d.decidedAt) > Date.parse(prev.decidedAt)) decisions.set(d.key, d);
  }

  const conflicts: Conflict[] = [];
  const unresolved: Conflict[] = [];
  const stats: MergeStats = { added: 0, updated: 0, unchanged: 0, historyAdded: 0, daysAdded: 0 };
  const nowIso = new Date(now).toISOString();

  for (const inc of incoming.words) {
    let idx = indexById.get(inc.id);
    if (idx === undefined || matchedLocal.has(idx)) {
      const byKey = indexByKey.get(wordKey(inc.en));
      idx = byKey !== undefined && !matchedLocal.has(byKey) ? byKey : undefined;
    }
    if (idx === undefined) {
      if (indexById.has(inc.id)) continue; // id taken by another matched word; skip to stay safe
      words.push({ ...inc });
      indexById.set(inc.id, words.length - 1);
      matchedLocal.add(words.length - 1);
      stats.added++;
      continue;
    }
    matchedLocal.add(idx);
    const local = words[idx];
    const merged: Word = {
      ...local,
      box: Math.max(local.box, inc.box) as Word['box'],
      attempts: Math.max(local.attempts, inc.attempts),
      correct: Math.max(local.correct, inc.correct),
      lastSeen: latest(local.lastSeen, inc.lastSeen),
      lastWrong: latest(local.lastWrong, inc.lastWrong),
      example: local.example ?? inc.example,
      category: local.category ?? inc.category,
    };
    if (!merged.lastSeen) delete merged.lastSeen;
    if (!merged.lastWrong) delete merged.lastWrong;
    if (!merged.example) delete merged.example;
    if (!merged.category) delete merged.category;
    const sameTranslation = wordKey(local.en) === wordKey(inc.en) && wordKey(local.pl) === wordKey(inc.pl);
    if (!sameTranslation) {
      const conflict: Conflict = { key: conflictKey(local.id, inc), localId: local.id, local: { en: local.en, pl: local.pl }, incoming: { en: inc.en, pl: inc.pl } };
      conflicts.push(conflict);
      const choice = resolutions[conflict.key] ?? decisions.get(conflict.key)?.choice;
      if (choice === 'incoming') {
        merged.en = inc.en;
        merged.pl = inc.pl;
      } else if (!choice) unresolved.push(conflict);
      if (resolutions[conflict.key]) decisions.set(conflict.key, { key: conflict.key, choice: resolutions[conflict.key], decidedAt: nowIso });
    }
    if (JSON.stringify(merged) === JSON.stringify(local)) stats.unchanged++;
    else stats.updated++;
    words[idx] = merged;
  }

  const historyIds = new Set(current.history.map((h) => h.id));
  const history = current.history.slice();
  for (const h of incoming.history) {
    if (!historyIds.has(h.id)) {
      history.push(h);
      historyIds.add(h.id);
      stats.historyAdded++;
    }
  }
  history.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));

  const activity: Record<string, DayActivity> = {};
  for (const [k, v] of Object.entries(current.activity)) activity[k] = { ...v, words: v.words.slice() };
  for (const [k, v] of Object.entries(incoming.activity)) {
    const mine = activity[k];
    if (!mine) {
      activity[k] = { ...v, words: v.words.slice() };
      stats.daysAdded++;
      continue;
    }
    activity[k] = {
      words: Array.from(new Set([...mine.words, ...v.words])),
      answers: Math.max(mine.answers, v.answers),
      correct: Math.max(mine.correct, v.correct),
      xp: Math.max(mine.xp, v.xp),
    };
  }

  return {
    state: {
      ...current,
      words,
      history: history.slice(-HISTORY_MAX),
      xp: Math.max(current.xp, incoming.xp),
      activity,
      reviewDecisions: Array.from(decisions.values()),
    },
    conflicts,
    unresolved,
    stats,
  };
}

// ---------------------------------------------------------------------------
// Backup status and reminders
// ---------------------------------------------------------------------------

export interface BackupStatus {
  kind: 'never' | 'ok' | 'stale';
  lastBackupAt: string | null;
  daysSince: number | null;
  /** Distinct study days after the last backup day (or in total if never). */
  studyDaysSince: number;
  /** Gentle reminder: every N additional study days, until dismissed for that bucket. */
  gentleReminder: boolean;
  reminderBucket: number;
}

export function backupStatus(meta: BackupMeta, activity: Record<string, DayActivity>, now: Date | number = Date.now()): BackupStatus {
  const last = meta.lastBackupAt ?? null;
  const lastDay = last ? dayKey(last) : null;
  const studyDaysSince = Object.entries(activity).filter(([k, v]) => v.answers > 0 && (!lastDay || k > lastDay)).length;
  const reminderBucket = Math.floor(studyDaysSince / BACKUP_REMINDER_STUDY_DAYS);
  const gentleReminder = reminderBucket >= 1 && reminderBucket > (meta.dismissedReminderBucket ?? 0);
  if (!last) return { kind: 'never', lastBackupAt: null, daysSince: null, studyDaysSince, gentleReminder, reminderBucket };
  const daysSince = calendarDaysBetween(last, now);
  return { kind: daysSince > BACKUP_STALE_DAYS ? 'stale' : 'ok', lastBackupAt: last, daysSince, studyDaysSince, gentleReminder, reminderBucket };
}

/** Meta after a confirmed export (download succeeded or copy clicked). */
export function markBackedUp(meta: BackupMeta, now: Date | number = Date.now()): BackupMeta {
  return { ...meta, lastBackupAt: new Date(now).toISOString(), dismissedReminderBucket: 0 };
}
