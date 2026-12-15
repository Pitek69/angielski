// Session state machine: idle -> question -> feedback -> ... -> summary.
// Pure reducer: every action carries `now`; randomness comes from a seeded RNG kept in state.
// Actions referencing a stale question (`seq`) or arriving in the wrong phase are ignored,
// which prevents double submits, duplicate scoring and timer races.
import type {
  Difficulty,
  Direction,
  GameMode,
  LifelineId,
  ListeningTask,
  Outcome,
  QuestionMode,
  SessionConfig,
  SessionRecord,
  Verdict,
  Word,
} from '../types';
import { type AdaptiveState, adaptiveStep, initAdaptive } from './adaptive';
import { checkAnswer, acceptedAnswers } from './checkAnswer';
import {
  ADAPTIVE_START,
  DIFFICULTY,
  EXTRA_TIME_SECONDS,
  FLASHCARD_POINTS,
  LIFELINE_IDS,
  PAIR_COMBO_MAX_MULTIPLIER,
  PAIR_COMBO_STEP,
  PAIR_POINTS,
  PAIRS_COUNT,
  PAIRS_TIME_SECONDS,
  PRONOUNCE_COST,
  STREAK_CELEBRATE_EVERY,
} from './config';
import { applyOutcome } from './leitner';
import { HINT_LIFELINES, lifelineApplicability, nextWordToReveal } from './lifelines';
import {
  type GapLocation,
  type LetterPuzzle,
  buildLetterPuzzle,
  canGapFill,
  canLetters,
  countUnambiguousPairs,
  effectiveSessionMode,
  eligibleQuestionModes,
  gapFillUnavailableReason,
  lettersTarget,
  locateGap,
  MODE_LABELS,
  pickMixMode,
  pickPairs,
} from './modes';
import { displayAlternative, splitAlternatives } from './normalize';
import {
  type SelectorState,
  answerField,
  buildChoiceOptions,
  countDistinctAnswers,
  filterWords,
  initSelector,
  pickDistractors,
  pickNextWord,
  promptField,
  scheduleRequeue,
  selectionWeight,
} from './questionSelection';
import { createRng, shuffle, type Rng } from './rng';
import { type ScoreBreakdown, scoreAnswer } from './scoring';

export type Phase = 'idle' | 'question' | 'feedback' | 'summary';
export type EndReason = 'completed' | 'gameOver' | 'quit';
export type SelfGrade = 'know' | 'almost' | 'dontKnow';

export interface PairItem {
  wordId: string;
  en: string;
  pl: string;
}

export interface PairsState {
  items: PairItem[];
  leftOrder: string[];
  rightOrder: string[];
  matched: string[];
  mistakes: Record<string, number>;
  pointsByWord: Record<string, number>;
  selected: { side: 'en' | 'pl'; wordId: string } | null;
  combo: number;
  bestCombo: number;
  /** Ids of the last wrong pair, for a short visual flash. */
  lastMiss: { en: string; pl: string; at: number } | null;
}

export interface Question {
  seq: number;
  wordId: string;
  mode: QuestionMode;
  direction: Direction;
  difficulty: Difficulty;
  /** Text shown as the prompt (hidden in listening mode). */
  prompt: string;
  /** Answer field with alternatives used for checking. */
  answerField: string;
  extraAccepted: string[];
  /** Answer used for hints (first alternative). */
  hintAnswer: string;
  /** Is the expected answer English (for pronunciation-as-help). */
  answerIsEnglish: boolean;
  /** The English text to speak (listening / pronounce). */
  speakText: string;
  options?: string[];
  correctIndex?: number;
  removed: number[];
  gap?: GapLocation;
  puzzle?: LetterPuzzle;
  listeningTask?: ListeningTask;
  /** Explanation when the requested mode had to fall back. */
  note?: string;
  example?: string;
  category?: string;
  revealedLetters: number;
  revealedWords: number[];
  hints: number;
  pronounced: boolean;
  startedAt: number;
  timeLimitMs: number | null;
  pairs?: PairsState;
}

export type AnswerVerdict = Verdict | 'skipped';

export interface AnswerRecord {
  seq: number;
  wordId: string;
  en: string;
  pl: string;
  mode: QuestionMode;
  verdict: AnswerVerdict;
  outcome: Outcome;
  points: number;
  elapsedMs: number;
  given: string;
  helped: boolean;
  /** Word after applying the Leitner outcome (persisted by the store). */
  wordAfter: Word;
  at: number;
}

export interface PairsResult {
  items: { wordId: string; en: string; pl: string; verdict: Verdict; points: number }[];
  bestCombo: number;
  timedOut: boolean;
}

export interface Feedback {
  seq: number;
  verdict: AnswerVerdict;
  accepted: string[];
  given: string;
  prompt: string;
  example?: string;
  points: number;
  breakdown?: ScoreBreakdown;
  timedOut: boolean;
  lifeLost: boolean;
  requeued: boolean;
  streak: number;
  celebrate: boolean;
  adaptiveChange: 'up' | 'down' | null;
  helped: boolean;
  pairs?: PairsResult;
}

export interface SessionState {
  phase: Phase;
  config: SessionConfig;
  /** Session mode after Hard's typing-only rule. */
  mode: GameMode;
  pool: Word[];
  distractorPool: Word[];
  difficulty: Difficulty;
  adaptive: AdaptiveState | null;
  total: number | null;
  asked: number;
  selector: SelectorState;
  rngState: number;
  seq: number;
  question: Question | null;
  feedback: Feedback | null;
  answers: AnswerRecord[];
  score: number;
  streak: number;
  bestStreak: number;
  lives: number | null;
  lifelines: Record<LifelineId, number>;
  modeHistory: QuestionMode[];
  speechAvailable: boolean;
  startedAt: number;
  endedAt: number | null;
  endReason: EndReason | null;
  error: string | null;
}

export type SessionAction =
  | { type: 'START'; config: SessionConfig; words: Word[]; now: number; seed: number; speechAvailable: boolean }
  | { type: 'SUBMIT'; seq: number; input: string; now: number }
  | { type: 'CHOOSE'; seq: number; index: number; now: number }
  | { type: 'GRADE'; seq: number; grade: SelfGrade; now: number }
  | { type: 'TIMEOUT'; seq: number; now: number }
  | { type: 'LIFELINE'; seq: number; id: LifelineId; now: number }
  | { type: 'PAIR_SELECT'; seq: number; side: 'en' | 'pl'; wordId: string; now: number }
  | { type: 'NEXT'; now: number }
  | { type: 'QUIT'; now: number }
  | { type: 'RESET' };

// ---------------------------------------------------------------------------
// Setup analysis (also used by the setup screen to explain problems).
// ---------------------------------------------------------------------------

export interface SetupAnalysis {
  pool: Word[];
  mode: GameMode;
  startDifficulty: Difficulty;
  total: number | null;
  problems: string[];
  notes: string[];
  canStart: boolean;
}

export function startDifficultyOf(setting: SessionConfig['difficulty']): Difficulty {
  return setting === 'adaptive' ? ADAPTIVE_START : setting;
}

function describeFilters(config: SessionConfig): string {
  const parts: string[] = [];
  if (config.wordIds) parts.push('wybrane słówka');
  if (config.category) parts.push(`kategoria „${config.category}”`);
  if (config.onlyHard) parts.push('tylko trudne');
  if (config.onlyNew) parts.push('tylko nowe');
  return parts.length ? parts.join(', ') : 'brak filtrów';
}

export function analyzeSetup(config: SessionConfig, words: readonly Word[], speechAvailable: boolean, now: number = Date.now()): SetupAnalysis {
  const problems: string[] = [];
  const notes: string[] = [];
  const startDifficulty = startDifficultyOf(config.difficulty);
  let mode = config.mode;
  const hardRule = effectiveSessionMode(mode, 'hard');
  if (config.difficulty === 'hard' && hardRule.overridden) {
    notes.push(`Poziom Trudny dopuszcza tylko wpisywanie — tryb „${MODE_LABELS[config.mode]}” zostanie zastąpiony trybem „Tłumaczenie”.`);
    mode = 'typing';
  } else if (config.difficulty === 'hard' && mode === 'mix') {
    notes.push('Poziom Trudny: Mix obejmie tylko tryby z wpisywaniem (Tłumaczenie, Uzupełnij zdanie, Słuchanie).');
  } else if (config.difficulty === 'adaptive' && hardRule.overridden) {
    notes.push('Tryb adaptacyjny: po wejściu na poziom Trudny pytania przejdą na wpisywanie (Tłumaczenie).');
  }

  let pool = filterWords(words, config, now);
  if (words.length === 0) {
    problems.push('Nie masz jeszcze żadnych słówek. Dodaj je lub zaimportuj na ekranie Słówka.');
  } else if (pool.length === 0) {
    problems.push(`Żadne słówko nie spełnia filtrów (${describeFilters(config)}). Zmień kategorię lub wyłącz „tylko trudne” / „tylko nowe”.`);
  }

  if (pool.length > 0) {
    if (mode === 'gapfill') {
      const eligible = pool.filter(canGapFill);
      if (eligible.length === 0) problems.push(`Uzupełnij zdanie: ${gapFillUnavailableReason(pool)}`);
      else if (eligible.length < pool.length) notes.push(`Uzupełnij zdanie: ${eligible.length} z ${pool.length} słówek ma przykład z odnajdywalną frazą.`);
      pool = eligible;
    } else if (mode === 'letters') {
      const eligible = pool.filter((w) => canLetters(w, 'en-pl') || canLetters(w, 'pl-en'));
      if (eligible.length === 0) problems.push('Literki: wybrane słówka są za krótkie lub za długie do układania z liter.');
      pool = eligible;
    } else if (mode === 'pairs') {
      const n = countUnambiguousPairs(pool);
      if (n < PAIRS_COUNT) {
        problems.push(`Dopasuj pary potrzebuje ${PAIRS_COUNT} słówek o różnych tłumaczeniach, a filtry dają tylko ${n}. Poszerz filtry lub dodaj słówka.`);
      }
    } else if (mode === 'listening' && !speechAvailable) {
      notes.push('Synteza mowy jest niedostępna w tej przeglądarce — zamiast słuchania pojawią się pytania z wpisywaniem tłumaczenia.');
    } else if (mode === 'choice' && countDistinctAnswers(words) < 4) {
      notes.push('Za mało różnych tłumaczeń na 4 opcje — pytania przejdą na wpisywanie.');
    }
  }

  let total: number | null = null;
  if (config.length === 'endless') total = null;
  else if (mode === 'pairs') {
    const words = config.length === 'all' ? pool.length : config.length;
    total = Math.max(1, Math.floor(words / PAIRS_COUNT));
  } else if (config.length === 'all') total = pool.length;
  else {
    total = Math.min(config.length, pool.length);
    if (pool.length > 0 && pool.length < config.length) {
      notes.push(`Filtry spełnia tylko ${pool.length} ${pool.length === 1 ? 'słówko' : 'słówek'} — sesja będzie miała ${pool.length} ${pool.length === 1 ? 'pytanie' : 'pytań'} (plus powtórki błędów).`);
    }
  }
  return { pool, mode, startDifficulty, total, problems, notes, canStart: problems.length === 0 && pool.length > 0 };
}

// ---------------------------------------------------------------------------

export function initialSession(): SessionState {
  return {
    phase: 'idle',
    config: {
      length: 10,
      mode: 'typing',
      direction: 'en-pl',
      difficulty: 'easy',
      timerEnabled: false,
      category: null,
      onlyHard: false,
      onlyNew: false,
      listeningTask: 'dictation',
    },
    mode: 'typing',
    pool: [],
    distractorPool: [],
    difficulty: 'easy',
    adaptive: null,
    total: 0,
    asked: 0,
    selector: initSelector(),
    rngState: 1,
    seq: 0,
    question: null,
    feedback: null,
    answers: [],
    score: 0,
    streak: 0,
    bestStreak: 0,
    lives: null,
    lifelines: Object.fromEntries(LIFELINE_IDS.map((id) => [id, 0])) as Record<LifelineId, number>,
    modeHistory: [],
    speechAvailable: false,
    startedAt: 0,
    endedAt: null,
    endReason: null,
    error: null,
  };
}

export function timeLimitFor(difficulty: Difficulty, timerEnabled: boolean): number | null {
  if (!timerEnabled) return null;
  const cfg = DIFFICULTY[difficulty];
  return (cfg.timerSeconds ?? cfg.optionalTimerSeconds) * 1000;
}

/** Default timer state for a difficulty (Easy: off, others: on). */
export function defaultTimerFor(setting: SessionConfig['difficulty']): boolean {
  return DIFFICULTY[startDifficultyOf(setting)].timerSeconds !== null;
}

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case 'RESET':
      return initialSession();
    case 'START':
      return start(action);
    case 'QUIT':
      if (state.phase === 'idle' || state.phase === 'summary') return state;
      return { ...state, phase: 'summary', question: null, endedAt: action.now, endReason: 'quit' };
    case 'NEXT':
      if (state.phase !== 'feedback') return state;
      return advanceOrFinish(state, action.now);
    default:
      break;
  }
  if (state.phase !== 'question' || !state.question || action.seq !== state.question.seq) return state;
  const q = state.question;
  switch (action.type) {
    case 'SUBMIT': {
      if (q.mode === 'choice' || q.mode === 'flashcards' || q.mode === 'pairs') return state;
      const result = checkAnswer(action.input, q.answerField, q.difficulty, q.extraAccepted);
      return resolve(state, { verdict: result.verdict, given: action.input.trim(), accepted: result.accepted, now: action.now });
    }
    case 'CHOOSE': {
      if (q.mode !== 'choice' || !q.options || q.removed.includes(action.index)) return state;
      if (action.index < 0 || action.index >= q.options.length) return state;
      const verdict: Verdict = action.index === q.correctIndex ? 'correct' : 'incorrect';
      return resolve(state, { verdict, given: q.options[action.index], accepted: acceptedAnswers(q.answerField), now: action.now });
    }
    case 'GRADE': {
      if (q.mode !== 'flashcards') return state;
      const verdict: Verdict = action.grade === 'know' ? 'correct' : action.grade === 'almost' ? 'almost' : 'incorrect';
      const label = action.grade === 'know' ? 'Umiem' : action.grade === 'almost' ? 'Prawie' : 'Nie umiem';
      return resolve(state, { verdict, given: label, accepted: acceptedAnswers(q.answerField), now: action.now, basePoints: FLASHCARD_POINTS, noSpeedBonus: true });
    }
    case 'TIMEOUT': {
      if (q.timeLimitMs === null || action.now - q.startedAt < q.timeLimitMs - 50) return state;
      if (q.mode === 'pairs') return finishPairs(state, action.now, true);
      return resolve(state, { verdict: 'incorrect', given: '', accepted: acceptedAnswers(q.answerField), now: action.now, timedOut: true });
    }
    case 'LIFELINE':
      return useLifeline(state, action.id, action.now);
    case 'PAIR_SELECT':
      return selectPair(state, action.side, action.wordId, action.now);
  }
}

function start(action: Extract<SessionAction, { type: 'START' }>): SessionState {
  const base = initialSession();
  const analysis = analyzeSetup(action.config, action.words, action.speechAvailable, action.now);
  if (!analysis.canStart) {
    return { ...base, config: action.config, error: analysis.problems[0] ?? 'Nie można rozpocząć sesji.' };
  }
  const difficulty = analysis.startDifficulty;
  const each = DIFFICULTY[difficulty].lifelinesEach;
  const state: SessionState = {
    ...base,
    config: action.config,
    mode: analysis.mode,
    pool: analysis.pool.map((w) => ({ ...w })),
    distractorPool: action.words.slice(),
    difficulty,
    adaptive: action.config.difficulty === 'adaptive' ? initAdaptive(difficulty) : null,
    total: analysis.total,
    rngState: action.seed >>> 0,
    lives: action.config.difficulty === 'hard' ? DIFFICULTY.hard.lives : null,
    lifelines: Object.fromEntries(LIFELINE_IDS.map((id) => [id, each])) as Record<LifelineId, number>,
    speechAvailable: action.speechAvailable,
    startedAt: action.now,
  };
  return nextQuestion(state, action.now);
}

function advanceOrFinish(state: SessionState, now: number): SessionState {
  if (state.lives !== null && state.lives <= 0) {
    return { ...state, phase: 'summary', question: null, endedAt: now, endReason: 'gameOver' };
  }
  if (state.total !== null && state.asked >= state.total) {
    return { ...state, phase: 'summary', question: null, endedAt: now, endReason: 'completed' };
  }
  return nextQuestion(state, now);
}

function nextQuestion(state: SessionState, now: number): SessionState {
  const rng = createRng(state.rngState);
  const seq = state.seq + 1;
  const difficulty = state.adaptive?.level ?? state.difficulty;
  const timeLimit = timeLimitFor(difficulty, state.config.timerEnabled);

  if (state.mode === 'pairs') {
    const ordered = orderForPairs(state, rng, now);
    const words = pickPairs(ordered);
    if (!words) return { ...state, phase: 'summary', question: null, endedAt: now, endReason: 'completed', rngState: rng.state() };
    const items = words.map((w) => ({ wordId: w.id, en: w.en, pl: w.pl }));
    const askedCount = { ...state.selector.askedCount };
    for (const w of words) askedCount[w.id] = (askedCount[w.id] ?? 0) + 1;
    const question: Question = {
      ...emptyQuestion(seq, words[0], 'pairs', 'en-pl', difficulty, now, PAIRS_TIME_SECONDS * 1000),
      pairs: {
        items,
        leftOrder: shuffle(items.map((i) => i.wordId), rng),
        rightOrder: shuffle(items.map((i) => i.wordId), rng),
        matched: [],
        mistakes: {},
        pointsByWord: {},
        selected: null,
        combo: 0,
        bestCombo: 0,
        lastMiss: null,
      },
    };
    return {
      ...state,
      phase: 'question',
      seq,
      asked: state.asked + 1,
      question,
      feedback: null,
      selector: { ...state.selector, position: state.selector.position + 1, askedCount },
      modeHistory: [...state.modeHistory, 'pairs'],
      rngState: rng.state(),
    };
  }

  const pick = pickNextWord(state.pool, state.selector, rng, now);
  if (!pick) return { ...state, phase: 'summary', question: null, endedAt: now, endReason: 'completed', rngState: rng.state() };
  const word = pick.word;
  const question = buildQuestion(state, word, seq, difficulty, timeLimit, rng, now);
  return {
    ...state,
    phase: 'question',
    seq,
    asked: state.asked + 1,
    question,
    feedback: null,
    selector: pick.state,
    modeHistory: [...state.modeHistory, question.mode],
    rngState: rng.state(),
  };
}

function orderForPairs(state: SessionState, rng: Rng, now: number): Word[] {
  const asked = state.selector.askedCount;
  return state.pool
    .map((w) => ({ w, key: (asked[w.id] ?? 0) * 1000 - rng.next() * selectionWeight(w, now) }))
    .sort((a, b) => a.key - b.key)
    .map((x) => x.w);
}

function emptyQuestion(seq: number, word: Word, mode: QuestionMode, direction: Direction, difficulty: Difficulty, now: number, timeLimitMs: number | null): Question {
  const field = answerField(word, direction);
  return {
    seq,
    wordId: word.id,
    mode,
    direction,
    difficulty,
    prompt: promptField(word, direction),
    answerField: field,
    extraAccepted: [],
    hintAnswer: displayAlternative(splitAlternatives(field)[0] ?? field),
    answerIsEnglish: direction === 'pl-en',
    speakText: displayAlternative(splitAlternatives(word.en)[0] ?? word.en),
    removed: [],
    example: word.example,
    category: word.category,
    revealedLetters: 0,
    revealedWords: [],
    hints: 0,
    pronounced: false,
    startedAt: now,
    timeLimitMs,
  };
}

function buildQuestion(state: SessionState, word: Word, seq: number, difficulty: Difficulty, timeLimit: number | null, rng: Rng, now: number): Question {
  let direction: Direction = state.config.direction === 'mixed' ? (rng.next() < 0.5 ? 'en-pl' : 'pl-en') : state.config.direction;
  let note: string | undefined;
  let mode: QuestionMode;
  let distractors: Word[] | null = null;

  if (state.mode === 'mix') {
    distractors = DIFFICULTY[difficulty].typingOnly ? null : pickDistractors(word, state.distractorPool, direction, rng);
    const candidates = eligibleQuestionModes(word, {
      direction,
      difficulty,
      speechAvailable: state.speechAvailable,
      hasDistractors: distractors !== null,
    });
    mode = pickMixMode(candidates, state.modeHistory, rng);
  } else {
    const eff = effectiveSessionMode(state.mode, difficulty);
    mode = eff.mode as QuestionMode;
    if (eff.overridden) note = 'Poziom Trudny: tylko wpisywanie odpowiedzi.';
  }

  if (mode === 'choice') {
    distractors ??= pickDistractors(word, state.distractorPool, direction, rng);
    if (!distractors) {
      mode = 'typing';
      note = 'Za mało różnych odpowiedzi, by pokazać 4 opcje — wpisz tłumaczenie.';
    }
  }
  let gap: GapLocation | null = null;
  if (mode === 'gapfill') {
    gap = locateGap(word.example, word.en);
    if (!gap) {
      mode = 'typing';
      note = 'To słówko nie ma przykładu z odnajdywalną frazą — wpisz tłumaczenie.';
    } else direction = 'pl-en';
  }
  if (mode === 'letters' && !canLetters(word, direction)) {
    const other: Direction = direction === 'en-pl' ? 'pl-en' : 'en-pl';
    if (canLetters(word, other)) direction = other;
    else {
      mode = 'typing';
      note = 'To słówko nie nadaje się do układania z liter — wpisz tłumaczenie.';
    }
  }
  if (mode === 'listening') {
    if (!state.speechAvailable) {
      mode = 'typing';
      note = 'Synteza mowy jest niedostępna — zamiast słuchania wpisz tłumaczenie.';
    } else {
      direction = state.config.listeningTask === 'dictation' ? 'pl-en' : 'en-pl';
    }
  }

  const limit = mode === 'flashcards' ? null : timeLimit;
  const q = emptyQuestion(seq, word, mode, direction, difficulty, now, limit);
  q.note = note;
  if (mode === 'choice' && distractors) {
    const { options, correctIndex } = buildChoiceOptions(word, distractors, direction, rng);
    q.options = options;
    q.correctIndex = correctIndex;
  }
  if (mode === 'gapfill' && gap) {
    q.gap = gap;
    q.prompt = word.pl;
    q.extraAccepted = [gap.match];
    q.hintAnswer = gap.match;
    q.answerIsEnglish = true;
  }
  if (mode === 'letters') {
    q.puzzle = buildLetterPuzzle(lettersTarget(word, direction), rng);
    q.hintAnswer = q.puzzle.target;
  }
  if (mode === 'listening') {
    q.listeningTask = state.config.listeningTask;
    q.prompt = word.en;
    q.answerIsEnglish = state.config.listeningTask === 'dictation';
  }
  return q;
}

interface ResolveInput {
  verdict: AnswerVerdict;
  given: string;
  accepted: string[];
  now: number;
  timedOut?: boolean;
  basePoints?: number;
  noSpeedBonus?: boolean;
}

function resolve(state: SessionState, input: ResolveInput): SessionState {
  const q = state.question!;
  const rng = createRng(state.rngState);
  const elapsedMs = Math.max(0, input.now - q.startedAt);
  const helped = q.hints > 0 || (q.pronounced && q.answerIsEnglish);
  let outcome: Outcome;
  if (input.verdict === 'correct') outcome = helped ? 'helped' : 'correct';
  else if (input.verdict === 'almost') outcome = 'almost';
  else if (input.verdict === 'incorrect') outcome = 'wrong';
  else outcome = 'skipped';

  const streak = input.verdict === 'correct' ? state.streak + 1 : input.verdict === 'almost' ? state.streak : 0;
  const breakdown =
    input.verdict === 'skipped'
      ? undefined
      : scoreAnswer({
          verdict: input.verdict,
          difficulty: q.difficulty,
          elapsedMs,
          timeLimitMs: q.timeLimitMs,
          streak,
          hints: q.hints,
          fixedCost: q.pronounced ? PRONOUNCE_COST : 0,
          basePoints: input.basePoints,
          noSpeedBonus: input.noSpeedBonus,
        });
  const points = breakdown?.total ?? 0;

  const lifeLost = state.lives !== null && input.verdict === 'incorrect';
  const lives = state.lives === null ? null : Math.max(0, state.lives - (lifeLost ? 1 : 0));

  let adaptive = state.adaptive;
  let adaptiveChange: Feedback['adaptiveChange'] = null;
  if (adaptive) {
    const step = adaptiveStep(adaptive, input.verdict);
    adaptive = step.state;
    adaptiveChange = step.changed;
  }

  const poolIdx = state.pool.findIndex((w) => w.id === q.wordId);
  const before = state.pool[poolIdx];
  const wordAfter = applyOutcome(before, outcome, input.now);
  const pool = state.pool.slice();
  pool[poolIdx] = wordAfter;

  let selector = state.selector;
  let total = state.total;
  let requeued = false;
  if ((input.verdict === 'incorrect' || input.verdict === 'skipped') && !(lives !== null && lives <= 0)) {
    const isAll = state.config.length === 'all';
    const remaining = total === null || isAll ? null : total - state.asked;
    const r = scheduleRequeue(selector, q.wordId, rng, remaining);
    selector = r.state;
    requeued = r.scheduled;
    if (requeued && isAll && total !== null) total += 1;
  }

  const record: AnswerRecord = {
    seq: q.seq,
    wordId: q.wordId,
    en: before.en,
    pl: before.pl,
    mode: q.mode,
    verdict: input.verdict,
    outcome,
    points,
    elapsedMs,
    given: input.given,
    helped,
    wordAfter,
    at: input.now,
  };
  const feedback: Feedback = {
    seq: q.seq,
    verdict: input.verdict,
    accepted: input.accepted,
    given: input.given,
    prompt: q.mode === 'gapfill' && q.gap ? `${q.gap.before}____${q.gap.after}` : q.prompt,
    example: before.example,
    points,
    breakdown,
    timedOut: !!input.timedOut,
    lifeLost,
    requeued,
    streak,
    celebrate: input.verdict === 'correct' && streak > 0 && streak % STREAK_CELEBRATE_EVERY === 0,
    adaptiveChange,
    helped,
  };
  return {
    ...state,
    phase: 'feedback',
    pool,
    selector,
    total,
    feedback,
    answers: [...state.answers, record],
    score: state.score + points,
    streak,
    bestStreak: Math.max(state.bestStreak, streak),
    lives,
    adaptive,
    difficulty: adaptive?.level ?? state.difficulty,
    rngState: rng.state(),
  };
}

// ---- Lifelines ----

export function lifelineContext(state: SessionState) {
  const q = state.question!;
  return {
    mode: q.mode,
    answer: q.hintAnswer,
    revealedLetters: q.revealedLetters,
    revealedWords: q.revealedWords,
    removedOptions: q.removed.length,
    optionCount: q.options?.length ?? 0,
    timerActive: q.timeLimitMs !== null,
    speechAvailable: state.speechAvailable,
  };
}

function useLifeline(state: SessionState, id: LifelineId, now: number): SessionState {
  const q = state.question!;
  const app = lifelineApplicability(id, { ...lifelineContext(state), remaining: state.lifelines[id] });
  if (!app.available) return state;
  const lifelines = { ...state.lifelines, [id]: state.lifelines[id] - 1 };
  const hints = q.hints + (HINT_LIFELINES.has(id) ? 1 : 0);
  switch (id) {
    case 'firstLetter':
      return { ...state, lifelines, question: { ...q, hints, revealedLetters: q.revealedLetters + 1 } };
    case 'oneWord': {
      const idx = nextWordToReveal(q.hintAnswer, q.revealedWords);
      return { ...state, lifelines, question: { ...q, hints, revealedWords: [...q.revealedWords, idx] } };
    }
    case 'fiftyFifty': {
      const rng = createRng(state.rngState);
      const wrong = (q.options ?? []).map((_, i) => i).filter((i) => i !== q.correctIndex);
      const removed = shuffle(wrong, rng).slice(0, 2);
      return { ...state, lifelines, rngState: rng.state(), question: { ...q, hints, removed } };
    }
    case 'extraTime':
      return { ...state, lifelines, question: { ...q, timeLimitMs: (q.timeLimitMs ?? 0) + EXTRA_TIME_SECONDS * 1000 } };
    case 'pronounce':
      return { ...state, lifelines, question: { ...q, pronounced: true } };
    case 'skip': {
      const next = resolve({ ...state, lifelines }, { verdict: 'skipped', given: '', accepted: acceptedAnswers(q.answerField), now });
      return next;
    }
  }
}

// ---- Pairs ----

function comboPoints(combo: number): number {
  const mult = Math.min(PAIR_COMBO_MAX_MULTIPLIER, 1 + PAIR_COMBO_STEP * Math.max(0, combo - 1));
  return Math.round(PAIR_POINTS * mult);
}

function selectPair(state: SessionState, side: 'en' | 'pl', wordId: string, now: number): SessionState {
  const q = state.question!;
  const p = q.pairs;
  if (!p || p.matched.includes(wordId) || !p.items.some((i) => i.wordId === wordId)) return state;
  if (!p.selected || p.selected.side === side) {
    const selected = p.selected && p.selected.side === side && p.selected.wordId === wordId ? null : { side, wordId };
    return { ...state, question: { ...q, pairs: { ...p, selected } } };
  }
  const enId = side === 'en' ? wordId : p.selected.wordId;
  const plId = side === 'pl' ? wordId : p.selected.wordId;
  let next: PairsState;
  if (enId === plId) {
    const combo = p.combo + 1;
    next = {
      ...p,
      selected: null,
      matched: [...p.matched, enId],
      combo,
      bestCombo: Math.max(p.bestCombo, combo),
      pointsByWord: { ...p.pointsByWord, [enId]: comboPoints(combo) },
    };
  } else {
    next = {
      ...p,
      selected: null,
      combo: 0,
      mistakes: { ...p.mistakes, [enId]: (p.mistakes[enId] ?? 0) + 1, [plId]: (p.mistakes[plId] ?? 0) + 1 },
      lastMiss: { en: enId, pl: plId, at: now },
    };
  }
  const updated = { ...state, question: { ...q, pairs: next } };
  if (next.matched.length === next.items.length) return finishPairs(updated, now, false);
  return updated;
}

function finishPairs(state: SessionState, now: number, timedOut: boolean): SessionState {
  const q = state.question!;
  const p = q.pairs!;
  const pool = state.pool.slice();
  const records: AnswerRecord[] = [];
  const items: PairsResult['items'] = [];
  let streak = state.streak;
  let bestStreak = state.bestStreak;
  let total = 0;
  for (const item of p.items) {
    const matched = p.matched.includes(item.wordId);
    const verdict: Verdict = !matched ? 'incorrect' : (p.mistakes[item.wordId] ?? 0) > 0 ? 'almost' : 'correct';
    const outcome: Outcome = verdict === 'correct' ? 'correct' : verdict === 'almost' ? 'almost' : 'wrong';
    const points = matched ? p.pointsByWord[item.wordId] ?? 0 : 0;
    const idx = pool.findIndex((w) => w.id === item.wordId);
    const wordAfter = applyOutcome(pool[idx], outcome, now);
    pool[idx] = wordAfter;
    if (verdict === 'correct') streak++;
    else if (verdict === 'incorrect') streak = 0;
    bestStreak = Math.max(bestStreak, streak);
    total += points;
    items.push({ ...item, verdict, points });
    records.push({
      seq: q.seq,
      wordId: item.wordId,
      en: item.en,
      pl: item.pl,
      mode: 'pairs',
      verdict,
      outcome,
      points,
      elapsedMs: now - q.startedAt,
      given: matched ? item.pl : '',
      helped: false,
      wordAfter,
      at: now,
    });
  }
  const allGood = items.every((i) => i.verdict === 'correct');
  const feedback: Feedback = {
    seq: q.seq,
    verdict: allGood ? 'correct' : items.some((i) => i.verdict === 'incorrect') ? 'incorrect' : 'almost',
    accepted: [],
    given: '',
    prompt: 'Dopasuj pary',
    points: total,
    timedOut,
    lifeLost: false,
    requeued: false,
    streak,
    celebrate: allGood,
    adaptiveChange: null,
    helped: false,
    pairs: { items, bestCombo: p.bestCombo, timedOut },
  };
  return {
    ...state,
    phase: 'feedback',
    pool,
    feedback,
    answers: [...state.answers, ...records],
    score: state.score + total,
    streak,
    bestStreak,
  };
}

// ---- Summary ----

export interface SessionSummary {
  score: number;
  answered: number;
  correct: number;
  almost: number;
  incorrect: number;
  skipped: number;
  accuracy: number;
  durationMs: number;
  bestStreak: number;
  mistakes: { wordId: string; en: string; pl: string; given: string; verdict: Verdict }[];
}

export function summarize(state: SessionState): SessionSummary {
  const answered = state.answers.filter((a) => a.verdict !== 'skipped');
  const correct = answered.filter((a) => a.verdict === 'correct').length;
  const almost = answered.filter((a) => a.verdict === 'almost').length;
  const incorrect = answered.filter((a) => a.verdict === 'incorrect').length;
  const seen = new Set<string>();
  const mistakes: SessionSummary['mistakes'] = [];
  for (const a of state.answers) {
    if ((a.verdict === 'incorrect' || a.verdict === 'almost') && !seen.has(a.wordId)) {
      seen.add(a.wordId);
      mistakes.push({ wordId: a.wordId, en: a.en, pl: a.pl, given: a.given, verdict: a.verdict });
    }
  }
  return {
    score: state.score,
    answered: answered.length,
    correct,
    almost,
    incorrect,
    skipped: state.answers.length - answered.length,
    accuracy: answered.length ? correct / answered.length : 0,
    durationMs: Math.max(0, (state.endedAt ?? state.startedAt) - state.startedAt),
    bestStreak: state.bestStreak,
    mistakes,
  };
}

export function toSessionRecord(state: SessionState, id: string): SessionRecord {
  const s = summarize(state);
  return {
    id,
    date: new Date(state.endedAt ?? state.startedAt).toISOString(),
    mode: state.mode,
    difficulty: state.config.difficulty,
    score: s.score,
    accuracy: s.accuracy,
    durationMs: Math.round(s.durationMs),
    questions: s.answered,
    correct: s.correct,
    mistakes: s.mistakes.map(({ wordId, en, pl, given }) => ({ wordId, en, pl, given })),
  };
}
