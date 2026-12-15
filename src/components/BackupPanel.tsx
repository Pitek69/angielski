import { useEffect, useState } from 'react';
import type { AppState, Snapshot } from '../types';
import {
  backupFileName,
  backupStatus,
  createSnapshot,
  markBackedUp,
  mergeState,
  overwriteState,
  parseBackupInput,
  previewRestore,
  snapshotToCode,
  snapshotToJson,
  type RestorePreview,
  type Resolutions,
} from '../lib/backup';
import { BACKUP_MAX_BYTES } from '../lib/config';
import { compressionSupported, deflateCodec } from '../lib/browser/compression';
import { copyText, downloadText, readFileText } from '../lib/browser/files';
import { formatDate, formatDateTime, plural, countWords } from '../lib/dates';
import { useStore } from '../state/store';
import { Button, Dialog, Field, Notice, inputClass } from './ui';

export function BackupPanel() {
  const { state } = useStore();
  const [exportOpen, setExportOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const status = backupStatus(state.backup, state.activity);
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        Postęp jest zapisany wyłącznie w tej przeglądarce. Eksport tworzy plik JSON oraz kod do skopiowania — z nich możesz odtworzyć postęp na tym lub innym urządzeniu.
      </p>
      <p className="text-sm">
        {status.lastBackupAt ? (
          <>
            Ostatnia kopia: <span className="font-semibold">{formatDateTime(status.lastBackupAt)}</span>
          </>
        ) : (
          <span className="font-semibold text-warning">Nie zrobiono jeszcze żadnej kopii.</span>
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => setExportOpen(true)}>
          Eksportuj postęp
        </Button>
        <Button onClick={() => setRestoreOpen(true)}>Przywróć postęp</Button>
      </div>
      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} />
      <RestoreDialog open={restoreOpen} onClose={() => setRestoreOpen(false)} />
    </div>
  );
}

function useExportActions() {
  const { state, dispatch } = useStore();
  const confirmBackup = () => dispatch({ type: 'backup', meta: markBackedUp(state.backup) });
  const download = (snapshot: Snapshot): boolean => {
    const ok = downloadText(backupFileName(), snapshotToJson(snapshot));
    if (ok) confirmBackup();
    return ok;
  };
  return { state, download, confirmBackup };
}

function ExportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Eksportuj postęp">
      {open && <ExportBody />}
    </Dialog>
  );
}

function ExportBody() {
  const { state, download, confirmBackup } = useExportActions();
  // Snapshot is taken once when the dialog opens; opening alone does not count as a backup.
  const [snapshot] = useState(() => createSnapshot(state));
  const [code, setCode] = useState<string | null>(null);
  const [codeState, setCodeState] = useState<'loading' | 'ready' | 'unsupported' | 'error'>(compressionSupported() ? 'loading' : 'unsupported');
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  useEffect(() => {
    if (!compressionSupported()) return;
    let alive = true;
    snapshotToCode(snapshot, deflateCodec)
      .then((c) => {
        if (alive) {
          setCode(c);
          setCodeState('ready');
        }
      })
      .catch(() => alive && setCodeState('error'));
    return () => {
      alive = false;
    };
  }, [snapshot]);

  const onCopy = async () => {
    if (!code) return;
    if (await copyText(code)) {
      confirmBackup();
      setMsg({ tone: 'success', text: 'Kod skopiowany do schowka. Data ostatniej kopii została zaktualizowana.' });
    } else setMsg({ tone: 'danger', text: 'Nie udało się skopiować. Zaznacz kod ręcznie (Ctrl+A, Ctrl+C).' });
  };

  return (
    <div className="space-y-4 text-sm">
      <p>
        Kopia zawiera {snapshot.meta.wordCount} {plural(snapshot.meta.wordCount, 'słówko', 'słówka', 'słówek')} ze statystykami, {snapshot.meta.historyCount} {plural(snapshot.meta.historyCount, 'sesję', 'sesje', 'sesji')} w historii, XP, dni nauki, ustawienia i decyzje dotyczące konfliktów.
      </p>
      <div>
        <Button
          variant="primary"
          onClick={() =>
            setMsg(
              download(snapshot)
                ? { tone: 'success', text: `Plik ${backupFileName()} został pobrany. Data ostatniej kopii została zaktualizowana.` }
                : { tone: 'danger', text: 'Przeglądarka nie pozwoliła pobrać pliku. Skopiuj kod poniżej.' },
            )
          }
        >
          Pobierz plik JSON
        </Button>
      </div>
      <div>
        <p className="mb-1 font-medium">Kod kopii</p>
        {codeState === 'loading' && <p className="text-muted">Przygotowywanie kodu…</p>}
        {codeState === 'unsupported' && <Notice tone="warning">Ta przeglądarka nie obsługuje kompresji (CompressionStream) — użyj pliku JSON.</Notice>}
        {codeState === 'error' && <Notice tone="danger">Nie udało się wygenerować kodu — użyj pliku JSON.</Notice>}
        {codeState === 'ready' && code && (
          <>
            <textarea readOnly className={`${inputClass} h-28 font-mono text-xs`} value={code} aria-label="Kod kopii zapasowej" onFocus={(e) => e.currentTarget.select()} />
            <div className="mt-2 flex items-center gap-3">
              <Button onClick={() => void onCopy()}>Kopiuj kod</Button>
              <span className="text-xs text-muted">{code.length.toLocaleString('pl-PL')} znaków</span>
            </div>
          </>
        )}
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
        <li>Kod to dane skompresowane i zapisane w base64 — to nie jest szyfrowanie. Każdy, kto go ma, może odczytać Twoje słówka i postęp.</li>
        <li>Przy dużej historii kod może być bardzo długi — wtedy wygodniejszy jest plik.</li>
        <li>Aplikacja nie może sprawdzić, czy plik lub kod faktycznie przechowujesz poza przeglądarką. Zapisz go np. na dysku w chmurze lub w notatkach.</li>
      </ul>
    </div>
  );
}

type Step = 'input' | 'preview' | 'confirm' | 'done';

function RestoreDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Przywróć postęp" wide>
      {open && <RestoreBody onClose={onClose} />}
    </Dialog>
  );
}

function RestoreBody({ onClose }: { onClose: () => void }) {
  const { state, dispatch } = useStore();
  const { download } = useExportActions();
  const [step, setStep] = useState<Step>('input');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [preview, setPreview] = useState<RestorePreview | null>(null);
  const [mode, setMode] = useState<'overwrite' | 'merge' | null>(null);
  const [resolutions, setResolutions] = useState<Resolutions>({});
  const [preExported, setPreExported] = useState(false);
  const [result, setResult] = useState<string>('');

  const check = async (input: string) => {
    setBusy(true);
    setError(null);
    const r = await parseBackupInput(input, deflateCodec);
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setSnapshot(r.value);
    setPreview(previewRestore(state, r.value));
    setStep('preview');
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const r = await readFileText(file, BACKUP_MAX_BYTES);
    if (!r.ok) setError(r.error);
    else {
      setText('');
      await check(r.text);
    }
  };

  const conflicts = preview?.merge.conflicts ?? [];
  const unresolved = conflicts.filter((c) => !resolutions[c.key]);
  const canContinue = mode === 'overwrite' || (mode === 'merge' && unresolved.length === 0);

  const apply = () => {
    if (!snapshot || !mode) return;
    let next: AppState;
    if (mode === 'overwrite') {
      next = overwriteState(state, snapshot);
      setResult(`Nadpisano dane: teraz masz ${countWords(next.words.length)} i ${next.xp} XP.`);
    } else {
      const m = mergeState(state, snapshot, resolutions);
      next = m.state;
      setResult(`Scalono: dodano ${countWords(m.stats.added)}, zaktualizowano ${m.stats.updated}, dodano ${m.stats.historyAdded} ${plural(m.stats.historyAdded, 'sesję', 'sesje', 'sesji')} i ${m.stats.daysAdded} dni nauki.`);
    }
    dispatch({ type: 'replace', state: next });
    setStep('done');
  };

  if (step === 'input') {
    return (
      <div className="space-y-4 text-sm">
        <p>Wybierz plik kopii (JSON) albo wklej kod. Najpierw zobaczysz podgląd — nic nie zmieni się bez Twojego potwierdzenia.</p>
        <Field label="Plik kopii (.json)">
          {(id) => <input id={id} type="file" accept=".json,application/json" className="block w-full text-sm file:mr-3 file:rounded-lg file:border file:border-border file:bg-surface-2 file:px-3 file:py-1.5 file:text-fg" onChange={(e) => void onFile(e.target.files?.[0])} />}
        </Field>
        <Field label="…lub wklej kod kopii">
          {(id) => <textarea id={id} className={`${inputClass} h-28 font-mono text-xs`} value={text} onChange={(e) => setText(e.target.value)} placeholder="SLW1:…" />}
        </Field>
        {error && (
          <Notice tone="danger" title="Nie można użyć tej kopii">
            {error} Twoje obecne dane nie zostały zmienione.
          </Notice>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Anuluj</Button>
          <Button variant="primary" disabled={!text.trim() || busy} onClick={() => void check(text)}>
            {busy ? 'Sprawdzanie…' : 'Sprawdź kopię'}
          </Button>
        </div>
      </div>
    );
  }

  if (step === 'preview' && preview && snapshot) {
    const row = (label: string, a: string | number, b: string | number) => (
      <tr className="border-t border-border">
        <td className="py-1.5 pr-3 text-muted">{label}</td>
        <td className="py-1.5 pr-3 tabular-nums">{a}</td>
        <td className="py-1.5 tabular-nums font-semibold">{b}</td>
      </tr>
    );
    const date = (d: string | null) => (d ? formatDate(d) : 'brak');
    return (
      <div className="space-y-4 text-sm">
        <p>
          Kopia z dnia <span className="font-semibold">{formatDateTime(preview.createdAt)}</span>. Porównanie:
        </p>
        <table className="w-full max-w-lg text-left">
          <thead className="text-xs text-muted">
            <tr>
              <th />
              <th className="pb-1">Obecnie</th>
              <th className="pb-1">W kopii</th>
            </tr>
          </thead>
          <tbody>
            {row('Słówka', preview.current.wordCount, preview.incoming.wordCount)}
            {row('Poziom', preview.current.level, preview.incoming.level)}
            {row('XP', preview.current.xp, preview.incoming.xp)}
            {row('Ostatnia nauka', date(preview.current.lastStudyDate), date(preview.incoming.lastStudyDate))}
            {row('Sesje w historii', preview.current.historyCount, preview.incoming.historyCount)}
            {row('Dni nauki', preview.current.studyDays, preview.incoming.studyDays)}
          </tbody>
        </table>

        <fieldset className="space-y-2">
          <legend className="mb-1 font-medium">Jak przywrócić?</legend>
          <label className={`block cursor-pointer rounded-xl border p-3 ${mode === 'overwrite' ? 'border-primary bg-primary-soft' : 'border-border'}`}>
            <input type="radio" name="restore-mode" className="mr-2" checked={mode === 'overwrite'} onChange={() => setMode('overwrite')} />
            <span className="font-semibold">Nadpisz</span>
            <span className="mt-1 block text-xs text-muted">
              Zastępuje słówka, postęp, historię, XP i dni nauki danymi z kopii. Po: {countWords(preview.incoming.wordCount)}, poziom {preview.overwrite.levelAfter}.
              {preview.overwrite.wordsLost > 0 && <span className="font-semibold text-danger"> Stracisz słówka, których nie ma w kopii: {preview.overwrite.wordsLost}.</span>} Ustawienia urządzenia (motyw, głos, dźwięki) zostają.
            </span>
          </label>
          <label className={`block cursor-pointer rounded-xl border p-3 ${mode === 'merge' ? 'border-primary bg-primary-soft' : 'border-border'}`}>
            <input type="radio" name="restore-mode" className="mr-2" checked={mode === 'merge'} onChange={() => setMode('merge')} />
            <span className="font-semibold">Scal</span>
            <span className="mt-1 block text-xs text-muted">
              Łączy dane: dodaje nowe słówka ({preview.merge.added}), aktualizuje istniejące ({preview.merge.updated}) (wyższe pudełko, większe liczniki), sumuje historię i dni nauki bez duplikatów. XP: większa wartość ({preview.merge.xpAfter}), poziom {preview.merge.levelAfter}. Po: {countWords(preview.merge.wordCountAfter)}.
              {conflicts.length > 0 && <span className="font-semibold text-warning"> Konflikty tłumaczeń: {conflicts.length} — zdecydujesz poniżej.</span>}
            </span>
          </label>
        </fieldset>

        {mode === 'overwrite' && (
          <Notice tone="warning" title="Najpierw zabezpiecz obecne dane">
            <p>Nadpisanie usunie obecny postęp z tej przeglądarki. Zalecamy pobrać jego kopię przed kontynuacją.</p>
            <div className="mt-2">
              <Button size="sm" onClick={() => setPreExported(download(createSnapshot(state)))}>
                {preExported ? 'Pobrano kopię obecnych danych ✓' : 'Pobierz kopię obecnych danych'}
              </Button>
            </div>
          </Notice>
        )}

        {mode === 'merge' && conflicts.length > 0 && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium">Konflikty tłumaczeń ({unresolved.length} bez decyzji)</p>
              <Button size="sm" onClick={() => setResolutions(Object.fromEntries(conflicts.map((c) => [c.key, 'local'])))}>
                Zostaw wszystkie moje
              </Button>
            </div>
            <ul className="max-h-64 space-y-2 overflow-auto">
              {conflicts.map((c) => (
                <li key={c.key} className="rounded-xl border border-border p-3">
                  <fieldset>
                    <legend className="sr-only">Konflikt dla {c.local.en}</legend>
                    <label className="flex cursor-pointer items-start gap-2">
                      <input type="radio" name={c.key} checked={resolutions[c.key] === 'local'} onChange={() => setResolutions({ ...resolutions, [c.key]: 'local' })} />
                      <span>
                        <span className="text-xs text-muted">Moje: </span>
                        {c.local.en} — {c.local.pl}
                      </span>
                    </label>
                    <label className="mt-1 flex cursor-pointer items-start gap-2">
                      <input type="radio" name={c.key} checked={resolutions[c.key] === 'incoming'} onChange={() => setResolutions({ ...resolutions, [c.key]: 'incoming' })} />
                      <span>
                        <span className="text-xs text-muted">Z kopii: </span>
                        {c.incoming.en} — {c.incoming.pl}
                      </span>
                    </label>
                  </fieldset>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
          <Button onClick={onClose}>Anuluj</Button>
          <Button onClick={() => setStep('input')}>Wróć</Button>
          <Button variant="primary" disabled={!canContinue} onClick={() => setStep('confirm')}>
            Dalej
          </Button>
        </div>
      </div>
    );
  }

  if (step === 'confirm' && preview) {
    return (
      <div className="space-y-4 text-sm">
        <Notice tone={mode === 'overwrite' ? 'danger' : 'warning'} title={mode === 'overwrite' ? 'Potwierdź nadpisanie' : 'Potwierdź scalenie'}>
          {mode === 'overwrite'
            ? `Obecne ${countWords(preview.current.wordCount)} i ${preview.current.xp} XP zostanie zastąpione danymi z kopii (${countWords(preview.incoming.wordCount)}, ${preview.incoming.xp} XP). Tego nie można cofnąć${preExported ? '' : ' bez kopii obecnych danych'}.`
            : `Po scaleniu będziesz mieć ${countWords(preview.merge.wordCountAfter)} i ${preview.merge.xpAfter} XP.`}
        </Notice>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Anuluj</Button>
          <Button onClick={() => setStep('preview')}>Wróć</Button>
          <Button variant={mode === 'overwrite' ? 'danger' : 'primary'} onClick={apply}>
            {mode === 'overwrite' ? 'Nadpisz' : 'Scal'}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-sm">
      <Notice tone="success" title="Gotowe">
        {result}
      </Notice>
      <div className="flex justify-end">
        <Button variant="primary" onClick={onClose}>
          Zamknij
        </Button>
      </div>
    </div>
  );
}
