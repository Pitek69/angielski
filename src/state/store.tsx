// App state provider: one reducer over AppState, persisted through lib/storage (debounced).
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import type { AppState, BackupMeta, Settings, SessionRecord, Word } from '../types';
import { SAVE_DEBOUNCE_MS } from '../lib/config';
import { addSessionRecord, recordAnswers, resetProgress } from '../lib/progress';
import type { AnswerRecord } from '../lib/session';
import { loadState, saveState } from '../lib/storage';
import { seedWords } from '../data/seed';

export type StoreAction =
  | { type: 'replace'; state: AppState }
  | { type: 'recordAnswers'; records: AnswerRecord[] }
  | { type: 'addSession'; record: SessionRecord }
  | { type: 'addWords'; words: Word[] }
  | { type: 'updateWord'; id: string; patch: Pick<Word, 'en' | 'pl'> & { example?: string; category?: string } }
  | { type: 'deleteWord'; id: string }
  | { type: 'settings'; patch: Partial<Settings> }
  | { type: 'backup'; meta: BackupMeta }
  | { type: 'resetProgress' };

function reducer(state: AppState, action: StoreAction): AppState {
  switch (action.type) {
    case 'replace':
      return action.state;
    case 'recordAnswers':
      return recordAnswers(state, action.records);
    case 'addSession':
      return addSessionRecord(state, action.record);
    case 'addWords':
      return { ...state, words: [...state.words, ...action.words] };
    case 'updateWord':
      return {
        ...state,
        words: state.words.map((w) => {
          if (w.id !== action.id) return w;
          const next: Word = { ...w, en: action.patch.en, pl: action.patch.pl };
          if (action.patch.example) next.example = action.patch.example;
          else delete next.example;
          if (action.patch.category) next.category = action.patch.category;
          else delete next.category;
          return next;
        }),
      };
    case 'deleteWord':
      return { ...state, words: state.words.filter((w) => w.id !== action.id) };
    case 'settings':
      return { ...state, settings: { ...state.settings, ...action.patch } };
    case 'backup':
      return { ...state, backup: action.meta };
    case 'resetProgress':
      return resetProgress(state);
  }
}

interface StoreValue {
  state: AppState;
  dispatch: (a: StoreAction) => void;
  loadMessage: string | null;
  dismissLoadMessage: () => void;
  saveFailed: boolean;
}

const StoreContext = createContext<StoreValue | null>(null);

export const initialLoad = loadState(seedWords);
const initial = initialLoad;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initial.state);
  const [loadMessage, setLoadMessage] = useState<string | null>(initial.message ?? null);
  const [saveFailed, setSaveFailed] = useState(false);
  const latest = useRef(state);
  const dirty = useRef(initial.status !== 'loaded');
  const timer = useRef<number | null>(null);

  const flush = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    if (!dirty.current) return;
    dirty.current = false;
    setSaveFailed(!saveState(latest.current));
  }, []);

  useEffect(() => {
    if (latest.current === state && !dirty.current) return;
    latest.current = state;
    dirty.current = true;
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, SAVE_DEBOUNCE_MS);
  }, [state, flush]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [flush]);

  const value = useMemo<StoreValue>(
    () => ({ state, dispatch, loadMessage, dismissLoadMessage: () => setLoadMessage(null), saveFailed }),
    [state, loadMessage, saveFailed],
  );
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const v = useContext(StoreContext);
  if (!v) throw new Error('useStore outside StoreProvider');
  return v;
}
