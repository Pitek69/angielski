import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { GameMode } from '../types';
import { backupStatus } from '../lib/backup';
import { formatDate, plural } from '../lib/dates';
import { MODE_DESCRIPTIONS, MODE_LABELS } from '../lib/modes';
import { levelProgress, studyStreak, wordsStudiedOn } from '../lib/scoring';
import { BACKUP_REMINDER_STUDY_DAYS, BACKUP_STALE_DAYS } from '../lib/config';
import { dueWords, smartConfig } from '../state/presets';
import { useSession } from '../state/session';
import { useStore } from '../state/store';
import { Button, Card, EmptyState, Notice, PageTitle, ProgressBar, Stat } from '../components/ui';

const QUICK_MODES: GameMode[] = ['typing', 'choice', 'flashcards', 'letters', 'pairs', 'gapfill', 'listening', 'mix'];

export function HomeScreen() {
  const { state, dispatch } = useStore();
  const { start } = useSession();
  const navigate = useNavigate();
  const now = Date.now();
  const words = state.words;
  const today = wordsStudiedOn(state.activity, now);
  const goal = state.settings.dailyGoal;
  const streak = studyStreak(state.activity, now);
  const lp = levelProgress(state.xp);
  const due = useMemo(() => dueWords(words, now).length, [words, now]);
  const newCount = useMemo(() => words.filter((w) => w.attempts === 0).length, [words]);
  const backup = backupStatus(state.backup, state.activity, now);

  const continueLearning = () => {
    const cfg = smartConfig(words, state.settings, now);
    if (!cfg) return;
    const s = start(cfg);
    if (!s.error) navigate('/game');
    else navigate('/setup');
  };

  return (
    <div className="space-y-5">
      <PageTitle sub="Nauka słówek angielskich z powtórkami rozłożonymi w czasie.">Cześć! Gotowy na naukę?</PageTitle>

      {words.length === 0 ? (
        <EmptyState
          title="Nie masz jeszcze żadnych słówek"
          action={
            <Link to="/words" className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-fg hover:bg-primary-hover">
              Dodaj lub zaimportuj słówka
            </Link>
          }
        >
          Aby zacząć, dodaj słówka ręcznie albo zaimportuj listę z pliku CSV/TXT na ekranie Słówka.
        </EmptyState>
      ) : (
        <Card className="bg-primary-soft">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-primary">Do powtórki dziś</p>
              <p className="text-3xl font-bold tabular-nums">
                {due} <span className="text-base font-medium text-muted">{plural(due, 'słówko', 'słówka', 'słówek')}</span>
              </p>
              <p className="mt-1 text-sm text-muted">
                {due > 0 ? 'Najpierw powtórki, potem nowe słówka.' : newCount > 0 ? `Brak powtórek — czas na nowe słówka (${newCount} czeka).` : 'Wszystko powtórzone! Wróć jutro albo zagraj dowolny tryb.'}
              </p>
            </div>
            <Button variant="primary" size="lg" onClick={continueLearning} disabled={due === 0 && newCount === 0}>
              Kontynuuj naukę
            </Button>
          </div>
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <p className="text-sm font-medium">Cel dzienny</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">
            {today} / {goal}
          </p>
          <ProgressBar className="mt-2" value={today / goal} tone={today >= goal ? 'success' : 'primary'} label="Postęp celu dziennego" />
          <p className="mt-2 text-xs text-muted">{today >= goal ? 'Cel osiągnięty — brawo!' : `Różne słówka przećwiczone dziś. Zostało ${goal - today}.`}</p>
        </Card>
        <Card>
          <p className="text-sm font-medium">Seria dni nauki</p>
          <p className="mt-1 text-2xl font-bold text-accent tabular-nums">
            {streak} {plural(streak, 'dzień', 'dni', 'dni')}
          </p>
          <p className="mt-2 text-xs text-muted">{streak === 0 ? 'Odpowiedz dziś na choć jedno pytanie, by zacząć serię.' : 'Ucz się codziennie, by jej nie przerwać.'}</p>
        </Card>
        <Card>
          <p className="text-sm font-medium">Poziom {lp.level}</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{state.xp} XP</p>
          <ProgressBar className="mt-2" value={lp.fraction} tone="accent" label="Postęp do następnego poziomu" />
          <p className="mt-2 text-xs text-muted">
            {lp.needed - lp.current} XP do poziomu {lp.level + 1}
          </p>
        </Card>
      </div>

      <Card>
        <h2 className="mb-3 font-semibold">Szybki start</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {QUICK_MODES.map((m) => (
            <Link key={m} to={`/setup?mode=${m}`} className="rounded-xl border border-border bg-surface p-3 hover:border-primary hover:bg-primary-soft">
              <p className="text-sm font-semibold">{MODE_LABELS[m]}</p>
              <p className="mt-0.5 text-xs text-muted">{MODE_DESCRIPTIONS[m]}</p>
            </Link>
          ))}
        </div>
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">Kopia zapasowa</h2>
        {backup.kind === 'never' && (
          <Notice tone="warning" title="Nie masz jeszcze kopii zapasowej" action={<Link className="font-semibold underline" to="/settings#kopia">Zrób kopię w Ustawieniach</Link>}>
            Postęp jest zapisany tylko w tej przeglądarce. Wyczyszczenie danych przeglądarki usunie go bezpowrotnie.
          </Notice>
        )}
        {backup.kind === 'stale' && (
          <Notice tone="warning" title={`Ostatnia kopia: ${formatDate(backup.lastBackupAt!)} (${backup.daysSince} dni temu)`} action={<Link className="font-semibold underline" to="/settings#kopia">Zrób nową kopię</Link>}>
            Kopia jest starsza niż {BACKUP_STALE_DAYS} dni. Postęp od tego czasu nie jest zabezpieczony.
          </Notice>
        )}
        {backup.kind === 'ok' && (
          <p className="text-sm text-muted">
            Ostatnia kopia: <span className="font-medium text-fg">{formatDate(backup.lastBackupAt!)}</span>
            {backup.daysSince === 0 ? ' (dziś)' : ` (${backup.daysSince} ${plural(backup.daysSince!, 'dzień', 'dni', 'dni')} temu)`}. Aplikacja nie może sprawdzić, czy plik nadal jest bezpieczny poza przeglądarką.
          </p>
        )}
        {backup.gentleReminder && backup.kind !== 'stale' && (
          <div className="mt-3">
            <Notice
              tone="primary"
              title={`Uczysz się już ${backup.studyDaysSince} ${plural(backup.studyDaysSince, 'dzień', 'dni', 'dni')} od ostatniej kopii`}
              action={
                <>
                  <Link className="font-semibold underline" to="/settings#kopia">
                    Zrób kopię
                  </Link>
                  <Button size="sm" variant="ghost" onClick={() => dispatch({ type: 'backup', meta: { ...state.backup, dismissedReminderBucket: backup.reminderBucket } })}>
                    Przypomnij później
                  </Button>
                </>
              }
            >
              Przypominamy co {BACKUP_REMINDER_STUDY_DAYS} dni nauki — warto zabezpieczyć postęp.
            </Notice>
          </div>
        )}
      </Card>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Wszystkie słówka" value={words.length} />
        <Stat label="Nowe" value={newCount} />
        <Stat label="Rozegrane sesje" value={state.history.length} />
      </div>
    </div>
  );
}
