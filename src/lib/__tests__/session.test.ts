import { describe, expect, it } from 'vitest';
import type { SessionConfig } from '../../types';
import { analyzeSetup, initialSession, sessionReducer, summarize, toSessionRecord, type SessionAction, type SessionState } from '../session';
import { word, words } from './helpers';

const cfg = (over: Partial<SessionConfig> = {}): SessionConfig => ({
  length: 10,
  mode: 'typing',
  direction: 'en-pl',
  difficulty: 'easy',
  timerEnabled: false,
  category: null,
  onlyHard: false,
  onlyNew: false,
  listeningTask: 'dictation',
  ...over,
});

function startSession(config: SessionConfig, list = words(30), speech = false, seed = 42): SessionState {
  return sessionReducer(initialSession(), { type: 'START', config, words: list, now: 1000, seed, speechAvailable: speech });
}

function answerCorrect(s: SessionState, now: number): SessionState {
  const q = s.question!;
  return sessionReducer(s, { type: 'SUBMIT', seq: q.seq, input: q.answerField, now });
}
function answerWrong(s: SessionState, now: number): SessionState {
  return sessionReducer(s, { type: 'SUBMIT', seq: s.question!.seq, input: 'zzzzzzzz', now });
}

describe('state machine', () => {
  it('starts in question phase', () => {
    const s = startSession(cfg());
    expect(s.phase).toBe('question');
    expect(s.total).toBe(10);
    expect(s.question?.mode).toBe('typing');
  });
  it('ignores double submit and duplicate scoring', () => {
    let s = startSession(cfg());
    const seq = s.question!.seq;
    s = answerCorrect(s, 2000);
    const again = sessionReducer(s, { type: 'SUBMIT', seq, input: 'x', now: 2100 });
    expect(again).toBe(s);
    expect(s.answers).toHaveLength(1);
  });
  it('ignores a timeout after the answer (timer race)', () => {
    let s = startSession(cfg({ difficulty: 'medium', timerEnabled: true }));
    const seq = s.question!.seq;
    s = answerCorrect(s, 2000);
    expect(sessionReducer(s, { type: 'TIMEOUT', seq, now: 30_000 })).toBe(s);
  });
  it('ignores early timeouts', () => {
    const s = startSession(cfg({ difficulty: 'medium', timerEnabled: true }));
    expect(sessionReducer(s, { type: 'TIMEOUT', seq: s.question!.seq, now: 5000 })).toBe(s);
    const t = sessionReducer(s, { type: 'TIMEOUT', seq: s.question!.seq, now: 1000 + 20_000 });
    expect(t.phase).toBe('feedback');
    expect(t.feedback?.timedOut).toBe(true);
    expect(t.feedback?.verdict).toBe('incorrect');
  });
  it('runs to summary after total questions', () => {
    let s = startSession(cfg({ length: 10 }));
    let now = 2000;
    while (s.phase !== 'summary') {
      s = answerCorrect(s, (now += 1000));
      s = sessionReducer(s, { type: 'NEXT', now: (now += 100) });
    }
    expect(s.answers).toHaveLength(10);
    expect(s.endReason).toBe('completed');
    expect(summarize(s).accuracy).toBe(1);
    const rec = toSessionRecord(s, 'r1');
    expect(rec).toMatchObject({ id: 'r1', questions: 10, correct: 10, accuracy: 1, mode: 'typing' });
  });
  it('"almost" = half points and no box advance', () => {
    const list = [word('experience', 'doświadczenie', { id: 'e1', box: 2 }), ...words(5)];
    let s = startSession(cfg({ direction: 'pl-en', wordIds: ['e1'], length: 'all' }), list);
    s = sessionReducer(s, { type: 'SUBMIT', seq: s.question!.seq, input: 'experiense', now: 1000 + 10_000 });
    expect(s.feedback?.verdict).toBe('almost');
    expect(s.answers[0].outcome).toBe('almost');
    expect(s.answers[0].wordAfter.box).toBe(2);
    expect(s.feedback?.points).toBe(5); // 10 base * 0.5, no speed bonus at 10 s untimed
  });
  it('correct advances box, wrong resets to 1', () => {
    const list = [word('house', 'dom', { id: 'h', box: 3 }), word('tree', 'drzewo', { id: 't', box: 3 })];
    let s = startSession(cfg({ wordIds: ['h'], length: 'all' }), list);
    s = answerCorrect(s, 2000);
    expect(s.answers[0].wordAfter.box).toBe(4);
    let s2 = startSession(cfg({ wordIds: ['t'], length: 'all' }), list);
    s2 = answerWrong(s2, 2000);
    expect(s2.answers[0].wordAfter.box).toBe(1);
  });
});

describe('Hard: three lives', () => {
  it('terminates at zero lives', () => {
    let s = startSession(cfg({ difficulty: 'hard', length: 'endless', timerEnabled: true }));
    expect(s.lives).toBe(3);
    let now = 2000;
    for (let i = 0; i < 3; i++) {
      s = answerWrong(s, (now += 500));
      expect(s.feedback?.lifeLost).toBe(true);
      s = sessionReducer(s, { type: 'NEXT', now: (now += 100) });
    }
    expect(s.lives).toBe(0);
    expect(s.phase).toBe('summary');
    expect(s.endReason).toBe('gameOver');
  });
  it('skip loses streak but not a life', () => {
    let s = startSession(cfg({ difficulty: 'hard', length: 20, timerEnabled: true }));
    s = answerCorrect(s, 1500);
    s = sessionReducer(s, { type: 'NEXT', now: 1600 });
    expect(s.streak).toBe(1);
    s = sessionReducer(s, { type: 'LIFELINE', seq: s.question!.seq, id: 'skip', now: 1700 });
    expect(s.feedback?.verdict).toBe('skipped');
    expect(s.lives).toBe(3);
    expect(s.streak).toBe(0);
    expect(s.lifelines.skip).toBe(0);
    expect(s.feedback?.requeued).toBe(true);
  });
  it('Hard forces typing for non-typing modes', () => {
    const s = startSession(cfg({ difficulty: 'hard', mode: 'choice' }));
    expect(s.mode).toBe('typing');
    expect(s.question?.mode).toBe('typing');
    expect(analyzeSetup(cfg({ difficulty: 'hard', mode: 'flashcards' }), words(10), false).notes[0]).toMatch(/Trudny/);
  });
});

describe('requeue inside a session', () => {
  it('a wrong word comes back 3-5 questions later', () => {
    for (let seed = 1; seed < 15; seed++) {
      let s = startSession(cfg({ length: 20 }), words(30), false, seed);
      const missed = s.question!.wordId;
      s = answerWrong(s, 2000);
      expect(s.feedback?.requeued).toBe(true);
      let gap = 0;
      for (let i = 1; i <= 6; i++) {
        s = sessionReducer(s, { type: 'NEXT', now: 2000 + i * 10 });
        if (s.question!.wordId === missed) {
          gap = i;
          break;
        }
        s = answerCorrect(s, 2000 + i * 10 + 5);
      }
      expect(gap).toBeGreaterThanOrEqual(3);
      expect(gap).toBeLessThanOrEqual(5);
    }
  });
  it('"all" length grows to fit requeues', () => {
    let s = startSession(cfg({ length: 'all' }), words(6));
    expect(s.total).toBe(6);
    s = answerWrong(s, 2000);
    expect(s.total).toBe(7);
  });
});

describe('lifelines in session', () => {
  it('never spends a use on an impossible action', () => {
    const s = startSession(cfg({ timerEnabled: false }));
    const after = sessionReducer(s, { type: 'LIFELINE', seq: s.question!.seq, id: 'extraTime', now: 1100 });
    expect(after).toBe(s);
    const ff = sessionReducer(s, { type: 'LIFELINE', seq: s.question!.seq, id: 'fiftyFifty', now: 1100 });
    expect(ff).toBe(s);
  });
  it('hint reduces points and keeps the box', () => {
    const list = [word('ceiling', 'sufit', { id: 'c', box: 2 }), ...words(5)];
    let s = startSession(cfg({ wordIds: ['c'], length: 'all', difficulty: 'medium' }), list);
    s = sessionReducer(s, { type: 'LIFELINE', seq: s.question!.seq, id: 'firstLetter', now: 1100 });
    expect(s.question!.revealedLetters).toBe(1);
    expect(s.lifelines.firstLetter).toBe(2);
    s = answerCorrect(s, 1000 + 20_000);
    expect(s.answers[0].outcome).toBe('helped');
    expect(s.answers[0].wordAfter.box).toBe(2);
    expect(s.feedback?.points).toBe(11); // 15 * 0.7 = 10.5 -> 11
  });
  it('50/50 removes two wrong options', () => {
    let s = startSession(cfg({ mode: 'choice' }));
    expect(s.question!.options).toHaveLength(4);
    s = sessionReducer(s, { type: 'LIFELINE', seq: s.question!.seq, id: 'fiftyFifty', now: 1100 });
    expect(s.question!.removed).toHaveLength(2);
    expect(s.question!.removed).not.toContain(s.question!.correctIndex);
    const blocked = sessionReducer(s, { type: 'CHOOSE', seq: s.question!.seq, index: s.question!.removed[0], now: 1200 });
    expect(blocked).toBe(s);
  });
});

describe('modes in session', () => {
  it('choice falls back to typing with an explanation', () => {
    const list = [word('a1', 'x'), word('b1', 'x'), word('c1', 'y')];
    const s = startSession(cfg({ mode: 'choice' }), list);
    expect(s.question!.mode).toBe('typing');
    expect(s.question!.note).toMatch(/4 opcje/);
  });
  it('flashcards self-grade: know / almost / dont know', () => {
    const list = [word('house', 'dom', { id: 'h', box: 3 }), ...words(5)];
    const grade = (g: 'know' | 'almost' | 'dontKnow') => {
      const s = startSession(cfg({ mode: 'flashcards', wordIds: ['h'], length: 'all' }), list);
      return sessionReducer(s, { type: 'GRADE', seq: s.question!.seq, grade: g, now: 2000 }).answers[0].wordAfter.box;
    };
    expect(grade('know')).toBe(4);
    expect(grade('almost')).toBe(3);
    expect(grade('dontKnow')).toBe(1);
  });
  it('gap-fill explains when no word qualifies', () => {
    const a = analyzeSetup(cfg({ mode: 'gapfill' }), words(10), false);
    expect(a.canStart).toBe(false);
    expect(a.problems[0]).toMatch(/przykładowego zdania/);
    const list = [word('cat', 'kot', { example: 'My cat sleeps.' }), ...words(5)];
    const s = startSession(cfg({ mode: 'gapfill' }), list);
    expect(s.question!.gap).toEqual({ before: 'My ', match: 'cat', after: ' sleeps.' });
    expect(s.pool).toHaveLength(1);
  });
  it('listening falls back to typing without speech', () => {
    const s = startSession(cfg({ mode: 'listening' }), words(10), false);
    expect(s.question!.mode).toBe('typing');
    expect(s.question!.note).toMatch(/mowy/);
    const t = startSession(cfg({ mode: 'listening' }), words(10), true);
    expect(t.question!.mode).toBe('listening');
  });
  it('pairs explains when 6 unambiguous pairs are impossible', () => {
    const a = analyzeSetup(cfg({ mode: 'pairs' }), words(5), false);
    expect(a.canStart).toBe(false);
    expect(a.problems[0]).toMatch(/6/);
  });
  it('pairs round with combo', () => {
    let s = startSession(cfg({ mode: 'pairs', length: 10 }), words(12));
    const p = s.question!.pairs!;
    expect(p.items).toHaveLength(6);
    const ids = p.items.map((i) => i.wordId);
    // one mistake first
    s = sessionReducer(s, { type: 'PAIR_SELECT', seq: s.question!.seq, side: 'en', wordId: ids[0], now: 1100 });
    s = sessionReducer(s, { type: 'PAIR_SELECT', seq: s.question!.seq, side: 'pl', wordId: ids[1], now: 1200 });
    expect(s.question!.pairs!.combo).toBe(0);
    for (const id of ids) {
      s = sessionReducer(s, { type: 'PAIR_SELECT', seq: s.question!.seq, side: 'en', wordId: id, now: 1300 });
      s = sessionReducer(s, { type: 'PAIR_SELECT', seq: s.question!.seq, side: 'pl', wordId: id, now: 1400 });
    }
    expect(s.phase).toBe('feedback');
    expect(s.feedback!.pairs!.bestCombo).toBe(6);
    const verdicts = s.feedback!.pairs!.items.map((i) => i.verdict);
    expect(verdicts.filter((v) => v === 'almost')).toHaveLength(2);
    expect(s.answers).toHaveLength(6);
    expect(s.score).toBeGreaterThan(30);
  });
  it('mix rotates modes without immediate repeats', () => {
    const list = words(30).map((w, i) => ({ ...w, example: i % 2 ? `A ${w.en} here.` : undefined }));
    let s = startSession(cfg({ mode: 'mix', length: 'all' }), list, true);
    let now = 2000;
    const modes: string[] = [];
    while (s.phase !== 'summary') {
      modes.push(s.question!.mode);
      const q = s.question!;
      const a: SessionAction =
        q.mode === 'choice' ? { type: 'CHOOSE', seq: q.seq, index: q.correctIndex!, now: (now += 100) }
        : q.mode === 'flashcards' ? { type: 'GRADE', seq: q.seq, grade: 'know', now: (now += 100) }
        : { type: 'SUBMIT', seq: q.seq, input: q.mode === 'gapfill' ? q.gap!.match : q.answerField, now: (now += 100) };
      s = sessionReducer(s, a);
      expect(s.feedback?.verdict).toBe('correct');
      s = sessionReducer(s, { type: 'NEXT', now: (now += 10) });
    }
    for (let i = 1; i < modes.length; i++) expect(modes[i]).not.toBe(modes[i - 1]);
    expect(new Set(modes).size).toBeGreaterThanOrEqual(5);
  });
  it('adaptive changes level after 5 correct', () => {
    let s = startSession(cfg({ difficulty: 'adaptive', length: 20 }));
    expect(s.difficulty).toBe('medium');
    let now = 2000;
    for (let i = 0; i < 5; i++) {
      s = answerCorrect(s, (now += 100));
      if (i < 4) s = sessionReducer(s, { type: 'NEXT', now: (now += 10) });
    }
    expect(s.feedback?.adaptiveChange).toBe('up');
    expect(s.difficulty).toBe('hard');
    s = sessionReducer(s, { type: 'NEXT', now: (now += 10) });
    expect(s.question!.difficulty).toBe('hard');
    expect(s.lives).toBeNull();
  });
});

describe('setup analysis', () => {
  it('explains empty filters', () => {
    const a = analyzeSetup(cfg({ category: 'brak' }), words(5, 'dom'), false);
    expect(a.canStart).toBe(false);
    expect(a.problems[0]).toMatch(/filtrów/);
  });
  it('notes short pools', () => {
    const a = analyzeSetup(cfg({ length: 50 }), words(8), false);
    expect(a.total).toBe(8);
    expect(a.notes.join(' ')).toMatch(/8/);
  });
});
