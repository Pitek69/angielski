// Session config presets (defaults per difficulty, smart review, retry).
import type { DifficultySetting, GameMode, SessionConfig, Settings, Word } from '../types';
import { SMART_SESSION_LENGTH } from '../lib/config';
import { isDue } from '../lib/leitner';
import { defaultTimerFor } from '../lib/session';

/** Preferred mode per difficulty: Easy -> choice, Medium/Hard -> typing. */
export function preferredMode(difficulty: DifficultySetting): GameMode {
  return difficulty === 'easy' ? 'choice' : 'typing';
}

export function defaultConfig(settings: Settings, overrides: Partial<SessionConfig> = {}): SessionConfig {
  const difficulty = overrides.difficulty ?? settings.defaultDifficulty;
  return {
    length: 10,
    mode: preferredMode(difficulty),
    direction: difficulty === 'hard' ? 'pl-en' : 'en-pl',
    difficulty,
    timerEnabled: defaultTimerFor(difficulty),
    category: null,
    onlyHard: false,
    onlyNew: false,
    listeningTask: 'dictation',
    ...overrides,
  };
}

export function dueWords(words: readonly Word[], now: number = Date.now()): Word[] {
  return words.filter((w) => w.attempts > 0 && isDue(w, now));
}

/** "Kontynuuj naukę": due reviews first, topped up with new words. */
export function smartConfig(words: readonly Word[], settings: Settings, now: number = Date.now()): SessionConfig | null {
  const due = dueWords(words, now)
    .sort((a, b) => a.box - b.box)
    .slice(0, SMART_SESSION_LENGTH);
  const ids = due.map((w) => w.id);
  if (ids.length < SMART_SESSION_LENGTH) {
    for (const w of words) {
      if (ids.length >= SMART_SESSION_LENGTH) break;
      if (w.attempts === 0) ids.push(w.id);
    }
  }
  if (ids.length === 0) return null;
  return defaultConfig(settings, { mode: 'mix', direction: 'mixed', length: 'all', wordIds: ids, label: 'Kontynuuj naukę' });
}
