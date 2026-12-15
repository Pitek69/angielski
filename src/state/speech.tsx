// Speech availability as React state (voices load asynchronously in most browsers).
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { englishVoices, onVoicesChanged, speechSupported, type SpeechStatus } from '../lib/browser/speech';

const SpeechContext = createContext<SpeechStatus>('unsupported');

export function SpeechProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SpeechStatus>(() => (speechSupported() ? (englishVoices().length ? 'ready' : 'loading') : 'unsupported'));
  useEffect(() => {
    if (!speechSupported()) return;
    const update = () => setStatus(englishVoices().length ? 'ready' : 'loading');
    update();
    const off = onVoicesChanged(update);
    const t = window.setTimeout(() => setStatus((s) => (s === 'loading' ? (englishVoices().length ? 'ready' : 'no-voice') : s)), 2500);
    return () => {
      off();
      window.clearTimeout(t);
    };
  }, []);
  return <SpeechContext.Provider value={status}>{children}</SpeechContext.Provider>;
}

export function useSpeechStatus(): SpeechStatus {
  return useContext(SpeechContext);
}

export const SPEECH_STATUS_TEXT: Record<SpeechStatus, string> = {
  ready: 'Synteza mowy dostępna.',
  loading: 'Wczytywanie głosów…',
  'no-voice': 'Brak angielskiego głosu w systemie — tryb Słuchanie i Wymowa będą niedostępne.',
  unsupported: 'Ta przeglądarka nie obsługuje syntezy mowy — tryb Słuchanie i Wymowa będą niedostępne.',
};
