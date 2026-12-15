// All tunable constants live here. Logic modules import from this file only.
import type { Difficulty, LifelineId } from '../types';

/** Days until a word in box 1..5 is due again (index 0 unused). */
export const BOX_INTERVAL_DAYS = [0, 0, 1, 3, 7, 14] as const;
export const MAX_BOX = 5;

export interface DifficultyConfig {
  /** Default timer in seconds (null = off by default). */
  timerSeconds: number | null;
  /** Timer used when the user turns it on for a level that is off by default. */
  optionalTimerSeconds: number;
  levenshteinTolerance: number;
  /** Ignore punctuation and diacritics when checking. */
  foldDiacritics: boolean;
  lifelinesEach: number;
  lives: number | null;
  basePoints: number;
  typingOnly: boolean;
}

export const DIFFICULTY: Record<Difficulty, DifficultyConfig> = {
  easy: {
    timerSeconds: null,
    optionalTimerSeconds: 30,
    levenshteinTolerance: 2,
    foldDiacritics: true,
    lifelinesEach: 5,
    lives: null,
    basePoints: 10,
    typingOnly: false,
  },
  medium: {
    timerSeconds: 20,
    optionalTimerSeconds: 20,
    levenshteinTolerance: 1,
    foldDiacritics: false,
    lifelinesEach: 3,
    lives: null,
    basePoints: 15,
    typingOnly: false,
  },
  hard: {
    timerSeconds: 10,
    optionalTimerSeconds: 10,
    levenshteinTolerance: 0,
    foldDiacritics: false,
    lifelinesEach: 1,
    lives: 3,
    basePoints: 20,
    typingOnly: true,
  },
};

/** Answers of this many letters or fewer get no typo tolerance. */
export const TOLERANCE_NONE_MAX_LEN = 3;
/** Answers up to this length get at most 1 typo of tolerance. */
export const TOLERANCE_ONE_MAX_LEN = 5;

// ---- Scoring ----
/** Maximum speed bonus (points) for an instant answer. */
export const SPEED_BONUS_MAX = 10;
/** Without a timer, answers faster than this get a proportional speed bonus. */
export const UNTIMED_SPEED_REFERENCE_MS = 10_000;
/** "Almost" answers earn this fraction of points. */
export const ALMOST_FACTOR = 0.5;
/** Streak thresholds (correct answers in a row, including current) -> multiplier. */
export const STREAK_MULTIPLIERS: ReadonlyArray<{ minStreak: number; multiplier: number }> = [
  { minStreak: 10, multiplier: 3 },
  { minStreak: 6, multiplier: 2 },
  { minStreak: 3, multiplier: 1.5 },
  { minStreak: 0, multiplier: 1 },
];
/** Streak values that trigger a short celebration. */
export const STREAK_CELEBRATE_EVERY = 5;
/** Points for a self-graded flashcard ("Umiem"). */
export const FLASHCARD_POINTS = 6;

// ---- Help penalties ----
export const HINT_PENALTY: Record<Difficulty, { perHint: number; cap: number }> = {
  easy: { perHint: 0.2, cap: 0.4 },
  medium: { perHint: 0.3, cap: 0.6 },
  hard: { perHint: 0.3, cap: 0.6 },
};
/** Fixed point cost of the pronunciation lifeline. */
export const PRONOUNCE_COST = 3;
/** Seconds added by the "+10 s" lifeline. */
export const EXTRA_TIME_SECONDS = 10;

export const LIFELINE_IDS: readonly LifelineId[] = ['firstLetter', 'oneWord', 'fiftyFifty', 'extraTime', 'skip', 'pronounce'];

// ---- Levels / XP ----
/** XP needed for level n -> n+1 grows by this step: level L requires XP_LEVEL_STEP * L*(L-1)/2 total. */
export const XP_LEVEL_STEP = 100;

// ---- Daily goal ----
export const DEFAULT_DAILY_GOAL = 20;
export const DAILY_GOAL_MIN = 5;
export const DAILY_GOAL_MAX = 300;

// ---- Selection ----
/** Selection weight by box (index 0 unused). */
export const BOX_WEIGHTS = [0, 16, 8, 4, 2, 1] as const;
export const NEW_WORD_WEIGHT = 10;
export const DUE_WEIGHT_FACTOR = 1.5;
export const RECENT_MISS_DAYS = 3;
export const RECENT_MISS_FACTOR = 2.5;
/** A missed word comes back this many questions later (inclusive range). */
export const REQUEUE_MIN_GAP = 3;
export const REQUEUE_MAX_GAP = 5;
/** "Tylko trudne": accuracy below this (with enough attempts) or missed recently. */
export const HARD_WORD_ACCURACY = 0.6;
export const HARD_WORD_MIN_ATTEMPTS = 2;
export const HARD_WORD_RECENT_DAYS = 7;
export const CHOICE_OPTIONS = 4;
/** How many top-ranked distractor candidates are sampled from. */
export const DISTRACTOR_SAMPLE_POOL = 8;

// ---- Modes ----
export const PAIRS_COUNT = 6;
export const PAIRS_TIME_SECONDS = 60;
export const PAIR_POINTS = 5;
/** Combo bonus per consecutive correct match beyond the first (fraction of PAIR_POINTS). */
export const PAIR_COMBO_STEP = 0.5;
export const PAIR_COMBO_MAX_MULTIPLIER = 3;
export const LETTERS_MAX_LETTERS = 24;
export const LETTERS_MIN_LETTERS = 2;
/** In mix mode, avoid repeating any of the last N modes when possible. */
export const MIX_AVOID_LAST = 2;
export const SMART_SESSION_LENGTH = 20;

// ---- Adaptive difficulty ----
export const ADAPTIVE_UP_AFTER_CORRECT = 5;
export const ADAPTIVE_DOWN_AFTER_MISTAKES = 2;
export const ADAPTIVE_START: Difficulty = 'medium';

// ---- Words screen ----
export const WORDS_PAGE_SIZE = 50;
export const WORD_MAX_LENGTH = 200;
export const EXAMPLE_MAX_LENGTH = 500;
export const MASTERED_MIN_BOX = 4;

// ---- Import ----
export const IMPORT_MAX_BYTES = 2_000_000;
export const IMPORT_MAX_FIELDS = 4;

// ---- Backup ----
export const BACKUP_FORMAT = 'slowka-backup';
export const BACKUP_VERSION = 1;
export const BACKUP_CODE_PREFIX = 'SLW1:';
/** Max size of a JSON backup file / decompressed code. */
export const BACKUP_MAX_BYTES = 20_000_000;
/** Max length of a pasted code (base64 chars). */
export const BACKUP_MAX_CODE_CHARS = 8_000_000;
export const BACKUP_STALE_DAYS = 14;
export const BACKUP_REMINDER_STUDY_DAYS = 7;

// ---- Stats ----
export const HARDEST_WORDS_COUNT = 20;
export const HARDEST_MIN_ATTEMPTS = 2;
export const ACCURACY_CHART_DAYS = 30;
export const HEATMAP_WEEKS = 20;

// ---- History ----
export const HISTORY_MAX = 1000;

// ---- Storage ----
export const STORAGE_KEY = 'slowka.state';
export const SAVE_DEBOUNCE_MS = 300;
