// Session provider: runs the pure session reducer and syncs answers to the app store exactly once.
import { createContext, useCallback, useContext, useEffect, useReducer, useRef, type ReactNode } from 'react';
import type { SessionConfig } from '../types';
import { uuid } from '../lib/ids';
import { randomSeed } from '../lib/rng';
import { initialSession, sessionReducer, toSessionRecord, type SessionAction, type SessionState } from '../lib/session';
import { useStore } from './store';
import { useSpeechStatus } from './speech';

interface SessionValue {
  session: SessionState;
  dispatch: (a: SessionAction) => void;
  start: (config: SessionConfig) => SessionState;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const { state, dispatch: storeDispatch } = useStore();
  const speech = useSpeechStatus();
  const [session, dispatch] = useReducer(sessionReducer, undefined, initialSession);
  const synced = useRef({ startedAt: -1, applied: 0, saved: false });

  // Apply new answer records to persistent state once (refs survive StrictMode double effects).
  useEffect(() => {
    const s = synced.current;
    if (s.startedAt !== session.startedAt) {
      synced.current = { startedAt: session.startedAt, applied: 0, saved: false };
    }
    const cur = synced.current;
    if (session.answers.length > cur.applied) {
      storeDispatch({ type: 'recordAnswers', records: session.answers.slice(cur.applied) });
      cur.applied = session.answers.length;
    }
    if (session.phase === 'summary' && !cur.saved && session.answers.length > 0) {
      cur.saved = true;
      storeDispatch({ type: 'addSession', record: toSessionRecord(session, uuid()) });
    }
  }, [session, storeDispatch]);

  const start = useCallback(
    (config: SessionConfig) => {
      const action: SessionAction = { type: 'START', config, words: state.words, now: Date.now(), seed: randomSeed(), speechAvailable: speech === 'ready' };
      dispatch(action);
      return sessionReducer(initialSession(), action);
    },
    [state.words, speech],
  );

  return <SessionContext.Provider value={{ session, dispatch, start }}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const v = useContext(SessionContext);
  if (!v) throw new Error('useSession outside SessionProvider');
  return v;
}
