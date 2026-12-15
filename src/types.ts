// Core domain types shared by logic modules and UI.

export type Box = 1 | 2 | 3 | 4 | 5;

export interface Word {
  /** Stable id; never changes when the word is edited. */
  id: string;
  en: string;
  pl: string;
  example?: string;
  category?: string;
  box: Box;
  attempts: number;
  correct: number;
  /** ISO timestamp of the last answer. */
  lastSeen?: string;
  /** ISO timestamp of the last wrong answer. */
  lastWrong?: string;
}

export type Difficulty = 'easy' | 'medium' | 'hard';
export type DifficultySetting = Difficulty | 'adaptive';
export type Direction = 'en-pl' | 'pl-en';
export type DirectionSetting = Direction | 'mixed';

/** Modes a single question can be asked in. */
export type QuestionMode = 'typing' | 'choice' | 'flashcards' | 'gapfill' | 'letters' | 'listening' | 'pairs';
/** Modes selectable in session setup. */
export type GameMode = QuestionMode | 'mix';

export type SessionLength = 10 | 20 | 50 | 'all' | 'endless';
export type ListeningTask = 'dictation' | 'translation';

export type Verdict = 'correct' | 'almost' | 'incorrect';
/** Outcome used for Leitner box movement. */
export type Outcome = 'correct' | 'almost' | 'wrong' | 'helped' | 'skipped';

export type LifelineId = 'firstLetter' | 'oneWord' | 'fiftyFifty' | 'extraTime' | 'skip' | 'pronounce';

export interface SessionConfig {
  length: SessionLength;
  mode: GameMode;
  direction: DirectionSetting;
  difficulty: DifficultySetting;
  timerEnabled: boolean;
  category: string | null;
  onlyHard: boolean;
  onlyNew: boolean;
  listeningTask: ListeningTask;
  /** Restrict the session to these word ids (smart review, retry mistakes). */
  wordIds?: string[];
  /** Human readable label for special sessions. */
  label?: string;
}

export interface SessionMistake {
  wordId: string;
  en: string;
  pl: string;
  given: string;
}

export interface SessionRecord {
  id: string;
  /** ISO timestamp of session end. */
  date: string;
  mode: GameMode;
  difficulty: DifficultySetting;
  score: number;
  /** 0..1 */
  accuracy: number;
  durationMs: number;
  questions: number;
  correct: number;
  mistakes: SessionMistake[];
}

export type ThemeSetting = 'light' | 'dark' | 'system';
export type VoiceLocale = 'en-GB' | 'en-US';

export interface Settings {
  voiceLocale: VoiceLocale;
  sounds: boolean;
  theme: ThemeSetting;
  defaultDifficulty: DifficultySetting;
  dailyGoal: number;
}

export interface DayActivity {
  /** Distinct word ids answered that day. */
  words: string[];
  answers: number;
  correct: number;
  xp: number;
}

export interface BackupMeta {
  /** ISO timestamp of last confirmed export (download or copy). */
  lastBackupAt?: string;
  /** Highest gentle-reminder bucket (every N study days) the user dismissed. */
  dismissedReminderBucket?: number;
}

/** A decision the user made while resolving a vocabulary conflict. */
export interface ReviewDecision {
  key: string;
  choice: 'local' | 'incoming';
  decidedAt: string;
}

export interface AppState {
  schemaVersion: number;
  words: Word[];
  history: SessionRecord[];
  xp: number;
  /** Keyed by local date YYYY-MM-DD. */
  activity: Record<string, DayActivity>;
  settings: Settings;
  backup: BackupMeta;
  reviewDecisions: ReviewDecision[];
}

/** Versioned backup snapshot. */
export interface Snapshot {
  format: 'slowka-backup';
  version: number;
  createdAt: string;
  meta: {
    schemaVersion: number;
    wordCount: number;
    historyCount: number;
    xp: number;
    lastStudyDate: string | null;
  };
  data: {
    words: Word[];
    history: SessionRecord[];
    xp: number;
    activity: Record<string, DayActivity>;
    settings: Settings;
    reviewDecisions: ReviewDecision[];
  };
}
