import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import type { DifficultySetting, ThemeSetting, VoiceLocale } from '../types';
import {
  ALMOST_FACTOR,
  DAILY_GOAL_MAX,
  DAILY_GOAL_MIN,
  DIFFICULTY,
  EXTRA_TIME_SECONDS,
  FLASHCARD_POINTS,
  HINT_PENALTY,
  PAIR_COMBO_MAX_MULTIPLIER,
  PAIR_COMBO_STEP,
  PAIR_POINTS,
  PRONOUNCE_COST,
  SPEED_BONUS_MAX,
  STREAK_MULTIPLIERS,
  XP_LEVEL_STEP,
} from '../lib/config';
import { pickVoice, speak } from '../lib/browser/speech';
import { SPEECH_STATUS_TEXT, useSpeechStatus } from '../state/speech';
import { useStore } from '../state/store';
import { BackupPanel } from '../components/BackupPanel';
import { Button, Card, ConfirmDialog, Field, Notice, PageTitle, Segmented, Toggle, inputClass } from '../components/ui';

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function SettingsScreen() {
  const { state, dispatch } = useStore();
  const s = state.settings;
  const speech = useSpeechStatus();
  const location = useLocation();
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [goalText, setGoalText] = useState(String(s.dailyGoal));
  const [voiceMsg, setVoiceMsg] = useState<string | null>(null);

  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [location.hash]);

  const set = (patch: Partial<typeof s>) => dispatch({ type: 'settings', patch });
  const commitGoal = () => {
    const n = Math.round(Number(goalText));
    const v = Number.isFinite(n) ? Math.min(DAILY_GOAL_MAX, Math.max(DAILY_GOAL_MIN, n)) : s.dailyGoal;
    setGoalText(String(v));
    set({ dailyGoal: v });
  };
  const testVoice = async () => {
    const { voice, exact } = pickVoice(s.voiceLocale);
    const ok = await speak('Hello! This is a pronunciation test.', s.voiceLocale);
    if (!ok) setVoiceMsg('Nie udało się odtworzyć dźwięku. Sprawdź głośność i czy system ma zainstalowany głos angielski.');
    else if (!exact) setVoiceMsg(`Brak głosu ${s.voiceLocale} — użyto: ${voice?.name ?? 'domyślny'} (${voice?.lang ?? '?'}).`);
    else setVoiceMsg(`Głos: ${voice?.name}.`);
  };

  return (
    <div className="space-y-5">
      <PageTitle>Ustawienia</PageTitle>

      <Card className="space-y-4">
        <h2 className="font-semibold">Wygląd</h2>
        <Segmented<ThemeSetting>
          label="Motyw"
          value={s.theme}
          onChange={(v) => set({ theme: v })}
          options={[
            { value: 'light', label: 'Jasny' },
            { value: 'dark', label: 'Ciemny' },
            { value: 'system', label: 'Systemowy' },
          ]}
        />
      </Card>

      <Card className="space-y-4">
        <h2 className="font-semibold">Dźwięk i mowa</h2>
        <Toggle label="Dźwięki" checked={s.sounds} onChange={(v) => set({ sounds: v })} description="Krótkie sygnały po odpowiedzi i przy serii." />
        <Segmented<VoiceLocale>
          label="Wymowa angielska"
          value={s.voiceLocale}
          onChange={(v) => set({ voiceLocale: v })}
          options={[
            { value: 'en-GB', label: 'Brytyjska (en-GB)' },
            { value: 'en-US', label: 'Amerykańska (en-US)' },
          ]}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" onClick={() => void testVoice()} disabled={speech !== 'ready'}>
            Odtwórz przykład
          </Button>
          <span className="text-xs text-muted">{SPEECH_STATUS_TEXT[speech]}</span>
        </div>
        {voiceMsg && <p className="text-xs text-muted">{voiceMsg}</p>}
      </Card>

      <Card className="space-y-4">
        <h2 className="font-semibold">Nauka</h2>
        <Segmented<DifficultySetting>
          label="Domyślny poziom trudności"
          value={s.defaultDifficulty}
          onChange={(v) => set({ defaultDifficulty: v })}
          options={[
            { value: 'easy', label: 'Łatwy' },
            { value: 'medium', label: 'Średni' },
            { value: 'hard', label: 'Trudny' },
            { value: 'adaptive', label: 'Adaptacyjny' },
          ]}
        />
        <Field label="Cel dzienny (różne słówka)" hint={`Od ${DAILY_GOAL_MIN} do ${DAILY_GOAL_MAX}.`}>
          {(id) => (
            <input
              id={id}
              type="number"
              inputMode="numeric"
              min={DAILY_GOAL_MIN}
              max={DAILY_GOAL_MAX}
              className={`${inputClass} max-w-32`}
              value={goalText}
              onChange={(e) => setGoalText(e.target.value)}
              onBlur={commitGoal}
              onKeyDown={(e) => e.key === 'Enter' && commitGoal()}
            />
          )}
        </Field>
      </Card>

      <Card>
        <h2 className="mb-3 font-semibold">Zasady punktacji</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-96 text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="pb-1" />
                <th className="pb-1">Łatwy</th>
                <th className="pb-1">Średni</th>
                <th className="pb-1">Trudny</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {[
                ['Punkty bazowe', ...(['easy', 'medium', 'hard'] as const).map((d) => DIFFICULTY[d].basePoints)],
                ['Timer', ...(['easy', 'medium', 'hard'] as const).map((d) => (DIFFICULTY[d].timerSeconds ? `${DIFFICULTY[d].timerSeconds} s` : `wył. (opc. ${DIFFICULTY[d].optionalTimerSeconds} s)`))],
                ['Tolerancja literówek', ...(['easy', 'medium', 'hard'] as const).map((d) => DIFFICULTY[d].levenshteinTolerance)],
                ['Polskie znaki', 'nieważne', 'wymagane', 'wymagane'],
                ['Koła ratunkowe (każde)', ...(['easy', 'medium', 'hard'] as const).map((d) => DIFFICULTY[d].lifelinesEach)],
                ['Kara za podpowiedź', ...(['easy', 'medium', 'hard'] as const).map((d) => `${pct(HINT_PENALTY[d].perHint)} (maks. ${pct(HINT_PENALTY[d].cap)})`)],
                ['Życia', '—', '—', DIFFICULTY.hard.lives ?? '—'],
              ].map(([label, ...vals]) => (
                <tr key={String(label)}>
                  <td className="py-1.5 pr-3 text-muted">{label}</td>
                  {vals.map((v, i) => (
                    <td key={i} className="py-1.5 pr-3 tabular-nums">
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-muted">
          <li>Bonus za szybkość: do {SPEED_BONUS_MAX} pkt, maleje z upływem czasu.</li>
          <li>„Prawie” (literówka w granicy tolerancji): {pct(ALMOST_FACTOR)} punktów, pudełko bez zmian.</li>
          <li>Mnożnik serii: {STREAK_MULTIPLIERS.slice().reverse().map((m) => `x${m.multiplier} od ${m.minStreak}`).join(', ')} dobrych odpowiedzi z rzędu.</li>
          <li>Kary za pomoc (litera, słowo, 50/50) i koszt wymowy ({PRONOUNCE_COST} pkt) liczone są przed mnożnikiem serii; wynik nigdy nie spada poniżej zera.</li>
          <li>Odpowiedź z pomocą: pudełko bez zmian. „{`+${EXTRA_TIME_SECONDS} s`}” nie ma kary. „Pomiń”: tracisz serię, ale nie życie.</li>
          <li>Fiszki: {FLASHCARD_POINTS} pkt za „Umiem”. Pary: {PAIR_POINTS} pkt za parę, combo +{pct(PAIR_COMBO_STEP)} za każdą kolejną (maks. x{PAIR_COMBO_MAX_MULTIPLIER}).</li>
          <li>Poziom: każdy kolejny wymaga o {XP_LEVEL_STEP} XP więcej niż poprzedni. XP = zdobyte punkty.</li>
          <li>Pudełka Leitnera: dobrze = +1 (maks. 5), źle = pudełko 1. Powtórki co 0 / 1 / 3 / 7 / 14 dni.</li>
        </ul>
      </Card>

      <section id="kopia" className="scroll-mt-20">
        <Card>
          <h2 className="mb-3 font-semibold">Kopia zapasowa</h2>
          <BackupPanel />
        </Card>
      </section>

      <Card className="space-y-3">
        <h2 className="font-semibold text-danger">Resetuj postęp</h2>
        <p className="text-sm text-muted">Zeruje pudełka, statystyki słówek, historię sesji, XP i dni nauki. Lista słówek i ustawienia zostają.</p>
        {resetDone && <Notice tone="success">Postęp został zresetowany.</Notice>}
        <Button variant="danger" onClick={() => setConfirmReset(true)}>
          Resetuj postęp
        </Button>
      </Card>

      <ConfirmDialog
        open={confirmReset}
        danger
        title="Zresetować cały postęp?"
        confirmLabel="Tak, resetuj"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          dispatch({ type: 'resetProgress' });
          setConfirmReset(false);
          setResetDone(true);
        }}
      >
        <p>Stracisz {state.xp} XP, historię sesji ({state.history.length}) i postęp wszystkich słówek. Tego nie można cofnąć. Jeśli chcesz zachować możliwość powrotu, najpierw wyeksportuj kopię.</p>
      </ConfirmDialog>
    </div>
  );
}
