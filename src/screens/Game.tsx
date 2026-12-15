import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { LifelineId } from '../types';
import { beep } from '../lib/browser/audio';
import { speak, stopSpeaking } from '../lib/browser/speech';
import { lifelineApplicability } from '../lib/lifelines';
import { MODE_LABELS } from '../lib/modes';
import { lifelineContext } from '../lib/session';
import { useSession } from '../state/session';
import { useStore } from '../state/store';
import { FeedbackPanel } from '../components/game/FeedbackPanel';
import { Lifelines } from '../components/game/Lifelines';
import { ChoiceQuestion, FlashcardQuestion, GapQuestion, LettersQuestion, ListeningQuestion, PairsQuestion, TypingQuestion } from '../components/game/Questions';
import { TimerBar } from '../components/game/TimerBar';
import { Button, Card, ConfirmDialog, EmptyState, Notice } from '../components/ui';

const LEVEL = { easy: 'Łatwy', medium: 'Średni', hard: 'Trudny' } as const;

export function GameScreen() {
  const { session, dispatch } = useSession();
  const { state } = useStore();
  const navigate = useNavigate();
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [celebrate, setCelebrate] = useState<number | null>(null);
  const q = session.question;
  const fb = session.feedback;
  const settings = state.settings;

  // Keep latest session for the keyboard handler.
  const ref = useRef(session);
  ref.current = session;

  useEffect(() => {
    if (session.phase === 'summary') navigate('/summary', { replace: true });
  }, [session.phase, navigate]);

  useEffect(() => {
    setFlipped(false);
  }, [q?.seq]);

  useEffect(() => () => stopSpeaking(), []);

  // Sounds + celebration once per feedback.
  const lastFeedback = useRef<number | null>(null);
  useEffect(() => {
    if (!fb || lastFeedback.current === fb.seq) return;
    lastFeedback.current = fb.seq;
    if (settings.sounds) {
      if (fb.celebrate) beep('streak');
      else if (fb.verdict === 'correct') beep('correct');
      else if (fb.verdict === 'almost') beep('almost');
      else if (fb.verdict === 'incorrect') beep('wrong');
    }
    if (fb.celebrate) {
      setCelebrate(fb.seq);
      const t = window.setTimeout(() => setCelebrate(null), 1600);
      return () => window.clearTimeout(t);
    }
  }, [fb, settings.sounds]);

  // Tick for pairs mismatch flash.
  useEffect(() => {
    if (q?.mode !== 'pairs' || !q.pairs?.lastMiss) return;
    setNow(Date.now());
    const t = window.setTimeout(() => setNow(Date.now()), 750);
    return () => window.clearTimeout(t);
  }, [q?.mode, q?.pairs?.lastMiss]);

  const next = useCallback(() => dispatch({ type: 'NEXT', now: Date.now() }), [dispatch]);

  const applyLifeline = (id: LifelineId) => {
    const s = ref.current;
    if (!s.question) return;
    const app = lifelineApplicability(id, { ...lifelineContext(s), remaining: s.lifelines[id] });
    if (!app.available) return;
    dispatch({ type: 'LIFELINE', seq: s.question.seq, id, now: Date.now() });
    if (id === 'pronounce') void speak(s.question.speakText, settings.voiceLocale);
  };

  // Keyboard: Enter = next (feedback), 1-4 = option, Space/Enter flip + 1-3 grade on flashcards.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const s = ref.current;
      const target = e.target as HTMLElement | null;
      const inField = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      const onButton = !!target && target.tagName === 'BUTTON';
      if (document.querySelector('dialog[open]')) return;
      if (s.phase === 'feedback' && e.key === 'Enter' && !onButton && !inField) {
        e.preventDefault();
        dispatch({ type: 'NEXT', now: Date.now() });
        return;
      }
      if (s.phase !== 'question' || !s.question || inField) return;
      const cq = s.question;
      if (cq.mode === 'choice' && /^[1-4]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        if (idx < (cq.options?.length ?? 0) && !cq.removed.includes(idx)) {
          e.preventDefault();
          dispatch({ type: 'CHOOSE', seq: cq.seq, index: idx, now: Date.now() });
        }
      }
      if (cq.mode === 'flashcards') {
        if ((e.key === ' ' || e.key === 'Enter') && !onButton) {
          e.preventDefault();
          setFlipped(true);
        } else if (/^[1-3]$/.test(e.key) && flippedRef.current) {
          e.preventDefault();
          const grade = e.key === '1' ? 'dontKnow' : e.key === '2' ? 'almost' : 'know';
          dispatch({ type: 'GRADE', seq: cq.seq, grade, now: Date.now() });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dispatch]);
  const flippedRef = useRef(flipped);
  flippedRef.current = flipped;

  if (session.phase === 'idle' || (!q && session.phase !== 'summary')) {
    return (
      <EmptyState
        title="Brak aktywnej sesji"
        action={
          <Link to="/setup" className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-fg hover:bg-primary-hover">
            Skonfiguruj sesję
          </Link>
        }
      >
        {session.error ?? 'Wybierz tryb i ustawienia, aby rozpocząć naukę.'}
      </EmptyState>
    );
  }
  if (!q) return null;

  const level = session.adaptive?.level ?? session.difficulty;
  const isLast = session.total !== null && session.asked >= session.total;
  const gameOver = session.lives !== null && session.lives <= 0;
  const progressLabel = session.total === null ? `${session.asked}` : `${session.asked} / ${session.total}`;
  const seq = q.seq;
  const submit = (v: string) => dispatch({ type: 'SUBMIT', seq, input: v, now: Date.now() });

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span className="font-semibold tabular-nums" aria-label="Postęp">
          Pytanie {progressLabel}
        </span>
        <span className="tabular-nums" aria-label="Punkty">
          <span className="text-muted">Punkty:</span> <span className="font-semibold">{session.score}</span>
        </span>
        <span className={`tabular-nums ${session.streak >= 3 ? 'font-bold text-accent' : ''}`} aria-label="Seria">
          <span className="text-muted">Seria:</span> {session.streak}
        </span>
        {session.lives !== null && (
          <span aria-label={`Życia: ${session.lives} z 3`} className="font-semibold text-danger">
            {'♥'.repeat(session.lives)}
            <span className="text-border">{'♥'.repeat(Math.max(0, 3 - session.lives))}</span>
          </span>
        )}
        <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs">
          {session.adaptive ? `Adaptacyjny · ${LEVEL[level]}` : LEVEL[level]} · {MODE_LABELS[q.mode]}
        </span>
        <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setConfirmQuit(true)}>
          Zakończ
        </Button>
      </div>

      {session.total !== null && (
        <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
          <div className="h-full bg-primary" style={{ width: `${(Math.max(0, session.asked - (session.phase === 'question' ? 1 : 0)) / session.total) * 100}%` }} />
        </div>
      )}

      {celebrate !== null && (
        <div className="pointer-events-none fixed inset-x-0 top-20 z-40 flex justify-center" aria-live="polite">
          <span className="anim-pop rounded-full bg-accent-strong px-5 py-2 text-lg font-bold text-on-accent shadow-lg">Seria {fb?.streak}! Tak trzymaj!</span>
        </div>
      )}

      <Card>
        {q.timeLimitMs !== null && session.phase === 'question' && (
          <div className="mb-4">
            <TimerBar startedAt={q.startedAt} limitMs={q.timeLimitMs} onTimeout={() => dispatch({ type: 'TIMEOUT', seq, now: Date.now() })} />
          </div>
        )}
        {session.phase === 'question' ? (
          <div key={seq}>
            {q.mode === 'typing' && <TypingQuestion q={q} onSubmit={submit} />}
            {q.mode === 'gapfill' && <GapQuestion q={q} onSubmit={submit} />}
            {q.mode === 'listening' && <ListeningQuestion q={q} locale={settings.voiceLocale} onSubmit={submit} />}
            {q.mode === 'letters' && <LettersQuestion q={q} onSubmit={submit} />}
            {q.mode === 'choice' && <ChoiceQuestion q={q} onChoose={(i) => dispatch({ type: 'CHOOSE', seq, index: i, now: Date.now() })} />}
            {q.mode === 'flashcards' && <FlashcardQuestion q={q} flipped={flipped} onFlip={() => setFlipped(true)} onGrade={(g) => dispatch({ type: 'GRADE', seq, grade: g, now: Date.now() })} />}
            {q.mode === 'pairs' && <PairsQuestion q={q} now={now} onSelect={(side, id) => dispatch({ type: 'PAIR_SELECT', seq, side, wordId: id, now: Date.now() })} />}
          </div>
        ) : (
          fb && <FeedbackPanel feedback={fb} onNext={next} isLast={isLast} gameOver={gameOver} level={level} />
        )}
      </Card>

      {session.phase === 'question' && q.mode !== 'pairs' && (
        <div className="mt-4">
          <p className="mb-2 text-xs font-medium text-muted">Koła ratunkowe</p>
          <Lifelines session={session} onUse={applyLifeline} />
        </div>
      )}

      {session.phase === 'question' && q.mode === 'choice' && q.removed.length > 0 && (
        <div className="mt-3">
          <Notice tone="neutral">50/50 usunęło dwie błędne odpowiedzi.</Notice>
        </div>
      )}

      <ConfirmDialog
        open={confirmQuit}
        title="Zakończyć sesję?"
        confirmLabel="Zakończ i podsumuj"
        onCancel={() => setConfirmQuit(false)}
        onConfirm={() => {
          setConfirmQuit(false);
          dispatch({ type: 'QUIT', now: Date.now() });
        }}
      >
        Dotychczasowe odpowiedzi i punkty zostały już zapisane. Bieżące pytanie zostanie pominięte bez kary.
      </ConfirmDialog>
    </div>
  );
}
