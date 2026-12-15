// The ONLY module touching localStorage. Schema-versioned, with safe fallback on corrupted data.
import type { AppState, Word } from '../types';
import { STORAGE_KEY } from './config';
import { SCHEMA_VERSION, defaultState, sanitizeAppState } from './schema';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** In-memory fallback when localStorage is blocked (private mode, sandbox). */
export function memoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

let fallback: KeyValueStore | null = null;

export function defaultStore(): KeyValueStore {
  try {
    const ls = globalThis.localStorage;
    if (ls) {
      const probe = '__slowka_probe__';
      ls.setItem(probe, '1');
      ls.removeItem(probe);
      return ls;
    }
  } catch {
    // fall through
  }
  fallback ??= memoryStore();
  return fallback;
}

export type LoadStatus = 'fresh' | 'loaded' | 'recovered' | 'reset';

export interface LoadResult {
  state: AppState;
  status: LoadStatus;
  /** Human readable note for the UI (Polish). */
  message?: string;
}

/** Migrate older schema versions. Only v1 exists; unknown future versions are refused. */
function migrate(raw: Record<string, unknown>): Record<string, unknown> | null {
  const version = typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 0;
  if (version > SCHEMA_VERSION) return null;
  // v0 (no version field) has the same shape as v1.
  return { ...raw, schemaVersion: SCHEMA_VERSION };
}

/**
 * Load the app state. Empty storage -> seed words (first launch only).
 * Corrupted data is preserved under a separate key and the app starts safely.
 */
export function loadState(seed: () => Word[], store: KeyValueStore = defaultStore()): LoadResult {
  let text: string | null = null;
  try {
    text = store.getItem(STORAGE_KEY);
  } catch {
    return { state: defaultState(seed()), status: 'reset', message: 'Pamięć przeglądarki jest niedostępna — postęp nie zostanie zapisany.' };
  }
  if (text === null) return { state: defaultState(seed()), status: 'fresh' };
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null) throw new Error('not an object');
    const migrated = migrate(parsed as Record<string, unknown>);
    if (!migrated) {
      preserveCorrupt(store, text);
      return { state: defaultState(seed()), status: 'reset', message: 'Zapisane dane pochodzą z nowszej wersji aplikacji. Zachowano je osobno, a aplikacja wystartowała od nowa.' };
    }
    const result = sanitizeAppState(migrated);
    if (!result) throw new Error('invalid structure');
    if (result.dropped > 0) {
      return { state: result.state, status: 'recovered', message: `Pominięto ${result.dropped} uszkodzonych wpisów w zapisanych danych.` };
    }
    return { state: result.state, status: 'loaded' };
  } catch {
    preserveCorrupt(store, text);
    return {
      state: defaultState(seed()),
      status: 'reset',
      message: 'Zapisane dane były uszkodzone. Zachowano ich kopię, a aplikacja wystartowała z listą startową. Możesz przywrócić postęp z kopii zapasowej.',
    };
  }
}

function preserveCorrupt(store: KeyValueStore, text: string): void {
  try {
    store.setItem(`${STORAGE_KEY}.corrupt-${Date.now()}`, text);
  } catch {
    // Quota exceeded: nothing else we can do safely.
  }
}

export function saveState(state: AppState, store: KeyValueStore = defaultStore()): boolean {
  try {
    store.setItem(STORAGE_KEY, JSON.stringify({ ...state, schemaVersion: SCHEMA_VERSION }));
    return true;
  } catch {
    return false;
  }
}

export function clearState(store: KeyValueStore = defaultStore()): void {
  try {
    store.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
