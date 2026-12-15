import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { DifficultySetting, DirectionSetting, GameMode, ListeningTask, SessionConfig, SessionLength } from '../types';
import { DIFFICULTY, PAIRS_TIME_SECONDS } from '../lib/config';
import { MODE_DESCRIPTIONS, MODE_LABELS, isTypingMode } from '../lib/modes';
import { analyzeSetup, defaultTimerFor, startDifficultyOf } from '../lib/session';
import { categoriesOf } from '../lib/stats';
import { defaultConfig, preferredMode } from '../state/presets';
import { useSession } from '../state/session';
import { SPEECH_STATUS_TEXT, useSpeechStatus } from '../state/speech';
import { useStore } from '../state/store';
import { Button, Card, Field, Notice, PageTitle, Segmented, Toggle, inputClass } from '../components/ui';

const MODES: GameMode[] = ['typing', 'choice', 'flashcards', 'gapfill', 'letters', 'pairs', 'listening', 'mix'];
const DIFF_LABELS: Record<DifficultySetting, string> = { easy: 'Łatwy', medium: 'Średni', hard: 'Trudny', adaptive: 'Adaptacyjny' };
const DIFF_HELP: Record<DifficultySetting, string> = {
  easy: 'Bez timera (opcjonalnie 30 s), tolerancja 2 literówek, bez polskich znaków. 5 użyć każdego koła.',
  medium: '20 s, tolerancja 1 literówki, polskie znaki wymagane. 3 użycia każdego koła.',
  hard: '10 s, tylko wpisywanie, bez tolerancji, 3 życia — przy 0 koniec gry. 1 użycie każdego koła.',
  adaptive: 'Startuje od Średniego. 5 dobrych odpowiedzi z rzędu = poziom wyżej, 2 błędy = poziom niżej.',
};

export function SetupScreen() {
  const { state } = useStore();
  const { session, start } = useSession();
  const speech = useSpeechStatus();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [modeTouched, setModeTouched] = useState(false);
  const [config, setConfig] = useState<SessionConfig>(() => {
    const modeParam = params.get('mode') as GameMode | null;
    const base = session.phase !== 'idle' && !session.config.wordIds ? { ...session.config } : defaultConfig(state.settings);
    if (modeParam && MODES.includes(modeParam)) {
      base.mode = modeParam;
      if (base.difficulty === 'hard' && !isTypingMode(modeParam)) base.difficulty = 'medium';
      base.timerEnabled = defaultTimerFor(base.difficulty);
    }
    delete base.wordIds;
    delete base.label;
    return base;
  });
  const [startError, setStartError] = useState<string | null>(null);
  const categories = useMemo(() => categoriesOf(state.words), [state.words]);
  const analysis = useMemo(() => analyzeSetup(config, state.words, speech === 'ready'), [config, state.words, speech]);

  const set = (patch: Partial<SessionConfig>) => {
    setStartError(null);
    setConfig((c) => ({ ...c, ...patch }));
  };
  const setDifficulty = (d: DifficultySetting) => {
    const patch: Partial<SessionConfig> = { difficulty: d, timerEnabled: defaultTimerFor(d) };
    if (!modeTouched) patch.mode = preferredMode(d);
    if (d === 'hard') patch.direction = 'pl-en';
    set(patch);
  };

  const startDiff = startDifficultyOf(config.difficulty);
  const cfg = DIFFICULTY[startDiff];
  const timerSeconds = config.mode === 'pairs' ? PAIRS_TIME_SECONDS : cfg.timerSeconds ?? cfg.optionalTimerSeconds;

  const onStart = () => {
    const s = start(config);
    if (s.error) setStartError(s.error);
    else navigate('/game');
  };

  const clearFilters = () => set({ category: null, onlyHard: false, onlyNew: false });
  const hasFilters = !!config.category || config.onlyHard || config.onlyNew;

  return (
    <div className="space-y-5">
      <PageTitle sub="Wybierz tryb i ustawienia sesji.">Nowa sesja</PageTitle>

      <Card>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Tryb</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup">
            {MODES.map((m) => {
              const checked = config.mode === m;
              const blockedOnHard = config.difficulty === 'hard' && !isTypingMode(m);
              return (
                <label
                  key={m}
                  className={`cursor-pointer rounded-xl border p-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus ${checked ? 'border-primary bg-primary-soft' : 'border-border hover:bg-surface-2'}`}
                >
                  <input
                    type="radio"
                    name="mode"
                    className="sr-only"
                    checked={checked}
                    onChange={() => {
                      setModeTouched(true);
                      set({ mode: m });
                    }}
                  />
                  <span className={`block text-sm font-semibold ${checked ? 'text-primary' : ''}`}>{MODE_LABELS[m]}</span>
                  <span className="mt-0.5 block text-xs text-muted">{MODE_DESCRIPTIONS[m]}</span>
                  {blockedOnHard && <span className="mt-1 block text-xs font-medium text-warning">Na Trudnym: zamiast tego Tłumaczenie</span>}
                </label>
              );
            })}
          </div>
        </fieldset>
      </Card>

      <Card className="space-y-5">
        <Segmented<DifficultySetting>
          label="Poziom trudności"
          value={config.difficulty}
          onChange={setDifficulty}
          options={(['easy', 'medium', 'hard', 'adaptive'] as const).map((d) => ({ value: d, label: DIFF_LABELS[d] }))}
        />
        <p className="-mt-3 text-xs text-muted">{DIFF_HELP[config.difficulty]}</p>

        <Segmented<string>
          label="Długość sesji"
          value={String(config.length)}
          onChange={(v) => set({ length: (v === 'all' || v === 'endless' ? v : Number(v)) as SessionLength })}
          options={[
            { value: '10', label: '10' },
            { value: '20', label: '20' },
            { value: '50', label: '50' },
            { value: 'all', label: 'Wszystkie' },
            { value: 'endless', label: 'Bez końca' },
          ]}
        />
        {config.mode === 'pairs' && <p className="-mt-3 text-xs text-muted">W parach długość liczy się w słówkach: jedna runda to 6 par.</p>}

        {config.mode !== 'gapfill' && config.mode !== 'listening' && (
          <Segmented<DirectionSetting>
            label="Kierunek"
            value={config.direction}
            onChange={(v) => set({ direction: v })}
            options={[
              { value: 'en-pl', label: 'EN → PL' },
              { value: 'pl-en', label: 'PL → EN' },
              { value: 'mixed', label: 'Mieszany' },
            ]}
          />
        )}
        {config.mode === 'gapfill' && <p className="text-xs text-muted">Uzupełnij zdanie: zawsze wpisujesz angielską frazę w angielskim przykładzie.</p>}

        {(config.mode === 'listening' || config.mode === 'mix') && (
          <div>
            <Segmented<ListeningTask>
              label="Słuchanie: co wpisujesz?"
              value={config.listeningTask}
              onChange={(v) => set({ listeningTask: v })}
              options={[
                { value: 'dictation', label: 'To, co słyszę (EN)' },
                { value: 'translation', label: 'Tłumaczenie (PL)' },
              ]}
            />
            <p className="mt-1 text-xs text-muted">{SPEECH_STATUS_TEXT[speech]}</p>
          </div>
        )}

        <Toggle
          label="Timer"
          checked={config.timerEnabled}
          onChange={(v) => set({ timerEnabled: v })}
          description={
            config.timerEnabled
              ? `${timerSeconds} s na ${config.mode === 'pairs' ? 'rundę' : 'pytanie'}. Pasek zmienia kolor, gdy czas się kończy.`
              : config.difficulty === 'hard'
                ? 'Wyłączony — na Trudnym nadal obowiązują 3 życia.'
                : 'Wyłączony — odpowiadasz bez limitu czasu.'
          }
        />
      </Card>

      <Card className="space-y-4">
        <h2 className="font-semibold">Filtry słówek</h2>
        <Field label="Kategoria">
          {(id) => (
            <select id={id} className={inputClass} value={config.category ?? ''} onChange={(e) => set({ category: e.target.value || null })}>
              <option value="">Wszystkie kategorie</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Toggle label="Tylko trudne słówka" checked={config.onlyHard} onChange={(v) => set({ onlyHard: v })} description="Skuteczność poniżej 60% lub błąd w ostatnich 7 dniach." />
        <Toggle label="Tylko nowe" checked={config.onlyNew} onChange={(v) => set({ onlyNew: v })} description="Słówka, na które jeszcze nie odpowiadałeś." />
        <p className="text-sm text-muted">
          Pasujące słówka: <span className="font-semibold text-fg tabular-nums">{analysis.pool.length}</span>
          {analysis.total !== null && analysis.canStart && <> · pytań w sesji: <span className="font-semibold text-fg tabular-nums">{analysis.total}</span>{config.mode === 'pairs' && ' (rund)'}</>}
        </p>
      </Card>

      {(analysis.problems.length > 0 || analysis.notes.length > 0 || startError) && (
        <div className="space-y-2">
          {analysis.problems.map((p) => (
            <Notice
              key={p}
              tone="danger"
              title="Nie można rozpocząć"
              action={
                <>
                  {hasFilters && <Button size="sm" onClick={clearFilters}>Wyczyść filtry</Button>}
                  {state.words.length === 0 && <Button size="sm" onClick={() => navigate('/words')}>Przejdź do słówek</Button>}
                  {config.mode !== 'typing' && <Button size="sm" onClick={() => set({ mode: 'typing' })}>Zmień tryb na Tłumaczenie</Button>}
                </>
              }
            >
              {p}
            </Notice>
          ))}
          {analysis.notes.map((n) => (
            <Notice key={n} tone="warning">
              {n}
            </Notice>
          ))}
          {startError && <Notice tone="danger">{startError}</Notice>}
        </div>
      )}

      <div className="sticky bottom-20 z-10 md:bottom-4">
        <Button variant="primary" size="lg" className="w-full shadow-lg" disabled={!analysis.canStart} onClick={onStart}>
          Rozpocznij sesję
        </Button>
      </div>
    </div>
  );
}
