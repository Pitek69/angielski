import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { formatDuration } from '../lib/dates';
import { MODE_LABELS } from '../lib/modes';
import { summarize } from '../lib/session';
import { useSession } from '../state/session';
import { Button, Card, EmptyState, PageTitle, Stat } from '../components/ui';

export function SummaryScreen() {
  const { session, start } = useSession();
  const navigate = useNavigate();
  const summary = useMemo(() => summarize(session), [session]);

  if (session.phase !== 'summary') {
    return (
      <EmptyState
        title="Brak podsumowania"
        action={
          <Link to="/setup" className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-fg hover:bg-primary-hover">
            Rozpocznij sesję
          </Link>
        }
      >
        Podsumowanie pojawi się po zakończeniu sesji.
      </EmptyState>
    );
  }

  const run = (cfg: typeof session.config) => {
    const s = start(cfg);
    if (!s.error) navigate('/game');
    else navigate('/setup');
  };
  const retryMistakes = () => run({ ...session.config, mode: session.config.mode === 'pairs' ? 'typing' : session.config.mode, wordIds: summary.mistakes.map((m) => m.wordId), length: 'all', onlyHard: false, onlyNew: false, category: null, label: 'Powtórka błędów' });

  const reason =
    session.endReason === 'gameOver' ? 'Koniec gry — skończyły się życia.' : session.endReason === 'quit' ? 'Sesja zakończona przed czasem.' : 'Sesja ukończona!';

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageTitle sub={`${reason} Tryb: ${MODE_LABELS[session.mode]}.`}>Podsumowanie</PageTitle>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Wynik" value={`${summary.score} pkt`} />
        <Stat label="Skuteczność" value={`${Math.round(summary.accuracy * 100)}%`} sub={`${summary.correct} z ${summary.answered}`} />
        <Stat label="Czas" value={formatDuration(summary.durationMs)} />
        <Stat label="Najlepsza seria" value={summary.bestStreak} />
      </div>
      <p className="text-sm text-muted">
        Dobrze: {summary.correct} · Prawie: {summary.almost} · Źle: {summary.incorrect} · Pominięte: {summary.skipped}
      </p>

      <Card>
        <h2 className="mb-3 font-semibold">Błędy i poprawne odpowiedzi</h2>
        {summary.mistakes.length === 0 ? (
          <p className="text-sm text-muted">{summary.answered === 0 ? 'Nie udzielono żadnej odpowiedzi.' : 'Bez błędów — świetnie!'}</p>
        ) : (
          <ul className="divide-y divide-border">
            {summary.mistakes.map((m) => (
              <li key={m.wordId} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
                <span>
                  <span className="font-semibold">{m.en}</span> — {m.pl}
                </span>
                <span className="text-xs text-muted">
                  {m.verdict === 'almost' ? 'Prawie' : 'Źle'}
                  {m.given ? `: „${m.given}”` : ': brak odpowiedzi'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="flex flex-wrap gap-2">
        {summary.mistakes.length > 0 && (
          <Button variant="primary" onClick={retryMistakes}>
            Powtórz błędy
          </Button>
        )}
        <Button onClick={() => run(session.config)}>Jeszcze raz</Button>
        <Button variant="ghost" onClick={() => navigate('/')}>
          Home
        </Button>
      </div>
    </div>
  );
}
