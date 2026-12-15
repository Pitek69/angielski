import { useEffect, useRef } from 'react';
import type { Feedback } from '../../lib/session';
import { Button } from '../ui';

const LEVEL_NAMES = { easy: 'Łatwy', medium: 'Średni', hard: 'Trudny' } as const;

export function FeedbackPanel({ feedback, onNext, isLast, gameOver, level }: { feedback: Feedback; onNext: () => void; isLast: boolean; gameOver: boolean; level: keyof typeof LEVEL_NAMES }) {
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => btn.current?.focus(), [feedback.seq]);
  const v = feedback.verdict;
  const tone = v === 'correct' ? 'bg-success-soft text-success' : v === 'almost' ? 'bg-warning-soft text-warning' : v === 'skipped' ? 'bg-surface-2 text-muted' : 'bg-danger-soft text-danger';
  const accepted = feedback.accepted.join(' / ');
  let title: string;
  if (feedback.pairs) title = v === 'correct' ? 'Wszystkie pary bez błędu!' : feedback.pairs.timedOut ? 'Czas minął!' : 'Runda zakończona';
  else if (v === 'correct') title = feedback.helped ? 'Dobrze (z pomocą)' : 'Dobrze!';
  else if (v === 'almost') title = `Prawie! Poprawna odpowiedź: ${accepted}`;
  else if (v === 'skipped') title = 'Pominięto';
  else title = feedback.timedOut ? 'Czas minął!' : 'Niestety, źle';

  return (
    <div className={`anim-fade mt-4 rounded-2xl p-4 ${tone} ${v === 'incorrect' ? 'anim-shake' : ''}`} role="status" aria-live="polite">
      <p className="text-lg font-bold">{title}</p>
      {!feedback.pairs && (
        <div className="mt-2 space-y-1 text-sm text-fg">
          <p>
            <span className="text-muted">Pytanie:</span> {feedback.prompt}
          </p>
          {v !== 'correct' && feedback.given && (
            <p>
              <span className="text-muted">Twoja odpowiedź:</span> <span className={v === 'incorrect' ? 'line-through' : ''}>{feedback.given}</span>
            </p>
          )}
          <p>
            <span className="text-muted">{feedback.accepted.length > 1 ? 'Akceptowane odpowiedzi:' : 'Poprawna odpowiedź:'}</span> <span className="font-semibold">{accepted}</span>
          </p>
          {feedback.example && (
            <p className="italic">
              <span className="not-italic text-muted">Przykład:</span> „{feedback.example}”
            </p>
          )}
        </div>
      )}
      {feedback.pairs && (
        <ul className="mt-2 grid gap-1 text-sm text-fg sm:grid-cols-2">
          {feedback.pairs.items.map((i) => (
            <li key={i.wordId} className="flex items-center gap-2">
              <span aria-hidden className={i.verdict === 'correct' ? 'text-success' : i.verdict === 'almost' ? 'text-warning' : 'text-danger'}>
                {i.verdict === 'correct' ? '✓' : i.verdict === 'almost' ? '~' : '✗'}
              </span>
              <span>
                {i.en} — {i.pl}
              </span>
              <span className="sr-only">{i.verdict === 'correct' ? 'bez błędu' : i.verdict === 'almost' ? 'z pomyłką' : 'nie dopasowano'}</span>
            </li>
          ))}
          <li className="text-muted sm:col-span-2">Najlepsze combo: x{feedback.pairs.bestCombo}</li>
        </ul>
      )}
      <div className="mt-3 flex flex-wrap gap-2 text-xs text-fg">
        {feedback.points > 0 && <span className="rounded-full bg-surface px-2 py-0.5 font-semibold">+{feedback.points} pkt</span>}
        {feedback.breakdown && feedback.breakdown.multiplier > 1 && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-accent">mnożnik serii x{feedback.breakdown.multiplier}</span>}
        {feedback.breakdown && feedback.breakdown.penalty > 0 && <span className="rounded-full bg-surface px-2 py-0.5">kara za pomoc −{Math.round(feedback.breakdown.penalty)} pkt</span>}
        {v === 'almost' && <span className="rounded-full bg-surface px-2 py-0.5">połowa punktów, pudełko bez zmian</span>}
        {feedback.helped && v === 'correct' && <span className="rounded-full bg-surface px-2 py-0.5">z pomocą — pudełko bez zmian</span>}
        {feedback.lifeLost && <span className="rounded-full bg-danger-soft px-2 py-0.5 font-semibold text-danger">−1 życie</span>}
        {feedback.requeued && <span className="rounded-full bg-surface px-2 py-0.5">to słówko wróci za kilka pytań</span>}
        {feedback.adaptiveChange && (
          <span className="rounded-full bg-primary-soft px-2 py-0.5 font-semibold text-primary">
            {feedback.adaptiveChange === 'up' ? 'Poziom w górę' : 'Poziom w dół'}: {LEVEL_NAMES[level]}
          </span>
        )}
      </div>
      <div className="mt-4">
        <Button ref={btn} variant="primary" onClick={onNext}>
          {gameOver ? 'Koniec żyć — zobacz podsumowanie' : isLast ? 'Podsumowanie' : 'Dalej'} <span className="text-xs opacity-80">(Enter)</span>
        </Button>
      </div>
    </div>
  );
}
