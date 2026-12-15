import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { formatDate, formatDuration } from '../lib/dates';
import { MODE_LABELS } from '../lib/modes';
import { accuracySeries, hardestWords, heatmap, wordsPerBox } from '../lib/stats';
import { useStore } from '../state/store';
import { AccuracyLineChart, ActivityHeatmap, BoxBarChart } from '../components/Charts';
import { Card, EmptyState, PageTitle, Stat } from '../components/ui';

export function StatsScreen() {
  const { state } = useStore();
  const boxes = useMemo(() => wordsPerBox(state.words), [state.words]);
  const series = useMemo(() => accuracySeries(state.history), [state.history]);
  const weeks = useMemo(() => heatmap(state.activity), [state.activity]);
  const hardest = useMemo(() => hardestWords(state.words), [state.words]);
  const studyDays = Object.values(state.activity).filter((d) => d.answers > 0).length;
  const totalAnswers = Object.values(state.activity).reduce((n, d) => n + d.answers, 0);
  const startLink = (
    <Link to="/setup" className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-fg hover:bg-primary-hover">
      Rozpocznij sesję
    </Link>
  );

  return (
    <div className="space-y-5">
      <PageTitle>Statystyki</PageTitle>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Słówka" value={state.words.length} />
        <Stat label="Dni nauki" value={studyDays} />
        <Stat label="Odpowiedzi" value={totalAnswers} />
        <Stat label="Sesje" value={state.history.length} />
      </div>

      <Card>
        <h2 className="font-semibold">Słówka w pudełkach</h2>
        <p className="mb-3 text-xs text-muted">Pudełko 1 = powtarzane codziennie, 5 = co 14 dni (opanowane).</p>
        {state.words.length === 0 ? (
          <EmptyState title="Brak słówek" action={<Link to="/words" className="font-semibold text-primary underline">Dodaj słówka</Link>}>
            Wykres pojawi się, gdy dodasz słówka.
          </EmptyState>
        ) : (
          <>
            <BoxBarChart counts={boxes} />
            <details className="mt-2 text-xs text-muted">
              <summary className="cursor-pointer">Pokaż jako tabelę</summary>
              <table className="mt-1 text-sm text-fg">
                <tbody>
                  {boxes.map((c, i) => (
                    <tr key={i}>
                      <td className="pr-4">Pudełko {i + 1}</td>
                      <td className="tabular-nums">{c}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </>
        )}
      </Card>

      <Card>
        <h2 className="font-semibold">Skuteczność w czasie</h2>
        <p className="mb-3 text-xs text-muted">Odsetek poprawnych odpowiedzi w dniach z sesjami (ostatnie 30 takich dni).</p>
        {series.length === 0 ? (
          <EmptyState title="Brak ukończonych sesji" action={startLink}>
            Wykres skuteczności pokaże się po pierwszej sesji z odpowiedziami.
          </EmptyState>
        ) : (
          <>
            <AccuracyLineChart points={series} />
            <details className="mt-2 text-xs text-muted">
              <summary className="cursor-pointer">Pokaż jako tabelę</summary>
              <table className="mt-1 text-sm text-fg">
                <tbody>
                  {series.map((p) => (
                    <tr key={p.date}>
                      <td className="pr-4">{formatDate(p.date)}</td>
                      <td className="pr-4 tabular-nums">{Math.round(p.accuracy * 100)}%</td>
                      <td className="tabular-nums text-muted">{p.questions} odp.</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </>
        )}
      </Card>

      <Card>
        <h2 className="font-semibold">Kalendarz aktywności</h2>
        <p className="mb-3 text-xs text-muted">Ostatnie 20 tygodni. Kolor = liczba odpowiedzi danego dnia.</p>
        {studyDays === 0 ? (
          <EmptyState title="Jeszcze się nie uczyłeś" action={startLink}>
            Każdy dzień z choćby jedną odpowiedzią pojawi się w kalendarzu.
          </EmptyState>
        ) : (
          <ActivityHeatmap weeks={weeks} />
        )}
      </Card>

      <Card>
        <h2 className="font-semibold">20 najtrudniejszych słówek</h2>
        <p className="mb-3 text-xs text-muted">Najwyższy odsetek błędów (co najmniej 2 próby).</p>
        {hardest.length === 0 ? (
          <EmptyState title="Brak trudnych słówek" action={startLink}>
            Lista pojawi się, gdy będziesz mieć słówka z co najmniej dwiema próbami i jakimś błędem.
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="pb-1">#</th>
                  <th className="pb-1">Angielski</th>
                  <th className="pb-1">Polski</th>
                  <th className="pb-1 text-right">Błędy</th>
                  <th className="pb-1 text-right">Pudełko</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {hardest.map((w, i) => (
                  <tr key={w.id}>
                    <td className="py-1.5 pr-2 tabular-nums text-muted">{i + 1}</td>
                    <td className="py-1.5 pr-2 font-medium">{w.en}</td>
                    <td className="py-1.5 pr-2">{w.pl}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">
                      {Math.round(((w.attempts - w.correct) / w.attempts) * 100)}% ({w.attempts - w.correct}/{w.attempts})
                    </td>
                    <td className="py-1.5 text-right tabular-nums">{w.box}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {state.history.length > 0 && (
        <Card>
          <h2 className="mb-3 font-semibold">Ostatnie sesje</h2>
          <ul className="divide-y divide-border text-sm">
            {state.history
              .slice(-10)
              .reverse()
              .map((h) => (
                <li key={h.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                  <span>
                    {formatDate(h.date)} · {MODE_LABELS[h.mode]}
                  </span>
                  <span className="tabular-nums text-muted">
                    {h.score} pkt · {Math.round(h.accuracy * 100)}% · {formatDuration(h.durationMs)}
                  </span>
                </li>
              ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
