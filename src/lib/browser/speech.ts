// speechSynthesis wrapper with graceful fallback.
import type { VoiceLocale } from '../../types';

export type SpeechStatus = 'unsupported' | 'loading' | 'no-voice' | 'ready';

function synth(): SpeechSynthesis | null {
  try {
    return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function' ? window.speechSynthesis : null;
  } catch {
    return null;
  }
}

export function speechSupported(): boolean {
  return synth() !== null;
}

export function englishVoices(): SpeechSynthesisVoice[] {
  const s = synth();
  if (!s) return [];
  try {
    return s.getVoices().filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith('en'));
  } catch {
    return [];
  }
}

/** Exact locale match first, then any English voice. */
export function pickVoice(locale: VoiceLocale): { voice: SpeechSynthesisVoice | null; exact: boolean } {
  const voices = englishVoices();
  const norm = (l: string) => l.toLowerCase().replace('_', '-');
  const exact = voices.find((v) => norm(v.lang) === locale.toLowerCase());
  if (exact) return { voice: exact, exact: true };
  return { voice: voices[0] ?? null, exact: false };
}

export function onVoicesChanged(cb: () => void): () => void {
  const s = synth();
  if (!s) return () => undefined;
  s.addEventListener?.('voiceschanged', cb);
  return () => s.removeEventListener?.('voiceschanged', cb);
}

/** Speak English text. Resolves false when speech is unavailable or fails. */
export function speak(text: string, locale: VoiceLocale, rate = 0.95): Promise<boolean> {
  const s = synth();
  if (!s || !text.trim()) return Promise.resolve(false);
  return new Promise((resolve) => {
    try {
      s.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const { voice } = pickVoice(locale);
      if (voice) u.voice = voice;
      u.lang = voice?.lang ?? locale;
      u.rate = rate;
      let settled = false;
      const done = (ok: boolean) => {
        if (!settled) {
          settled = true;
          resolve(ok);
        }
      };
      u.onend = () => done(true);
      u.onerror = (e) => done(e.error === 'interrupted' || e.error === 'canceled');
      s.speak(u);
      // Some browsers never fire events when no audio device exists.
      window.setTimeout(() => done(s.speaking || s.pending), 4000);
    } catch {
      resolve(false);
    }
  });
}

export function stopSpeaking(): void {
  try {
    synth()?.cancel();
  } catch {
    // ignore
  }
}
