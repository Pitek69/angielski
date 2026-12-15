import { useMemo, useState } from 'react';
import type { Word } from '../types';
import { IMPORT_MAX_BYTES } from '../lib/config';
import { plural } from '../lib/dates';
import { readFileText } from '../lib/browser/files';
import { uuid } from '../lib/ids';
import { SEPARATOR_LABELS, SEPARATORS, parseImport, rowsToWords, type ImportRow, type Separator, type ThirdField } from '../lib/importParser';
import { Badge, Button, Dialog, Field, Notice, inputClass } from './ui';

const STATUS: Record<ImportRow['status'], { label: string; tone: 'success' | 'danger' | 'neutral' | 'warning' }> = {
  valid: { label: 'OK', tone: 'success' },
  invalid: { label: 'Błąd', tone: 'danger' },
  duplicate: { label: 'Duplikat', tone: 'neutral' },
  review: { label: 'Do decyzji', tone: 'warning' },
};
const PREVIEW_LIMIT = 300;

export function ImportDialog({ open, existing, onClose, onImport }: { open: boolean; existing: readonly Word[]; onClose: () => void; onImport: (words: Word[], skippedDuplicates: number) => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Import słówek" wide>
      {open && <ImportBody existing={existing} onClose={onClose} onImport={onImport} />}
    </Dialog>
  );
}

function ImportBody({ existing, onClose, onImport }: { existing: readonly Word[]; onClose: () => void; onImport: (words: Word[], skippedDuplicates: number) => void }) {
  const [text, setText] = useState('');
  const [separator, setSeparator] = useState<Separator | 'auto'>('auto');
  const [thirdField, setThirdField] = useState<ThirdField>('auto');
  const [fileError, setFileError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'problems'>('all');

  const preview = useMemo(() => (text.trim() ? parseImport(text, existing, { separator, thirdField }) : null), [text, existing, separator, thirdField]);
  const rows = preview ? (filter === 'problems' ? preview.rows.filter((r) => r.status !== 'valid') : preview.rows) : [];

  const onFile = async (file: File | undefined) => {
    setFileError(null);
    if (!file) return;
    const r = await readFileText(file, IMPORT_MAX_BYTES);
    if (r.ok) setText(r.text);
    else setFileError(r.error);
  };

  const doImport = () => {
    if (!preview) return;
    onImport(rowsToWords(preview.rows, uuid), preview.counts.duplicate);
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Format: <code className="rounded bg-surface-2 px-1">angielski ; polski ; przykład (opcjonalnie) ; kategoria (opcjonalnie)</code>. Separator: tabulator, „;”, „ - ” lub „,” — wykrywany automatycznie. Pola z separatorem w środku weź w cudzysłów "...". Nic nie zostanie zapisane przed potwierdzeniem.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Wklej tekst">
          {(id) => <textarea id={id} className={`${inputClass} font-mono text-sm`} rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={'house ; dom\nto give up ; poddać się ; Never give up! ; czasowniki'} />}
        </Field>
        <div className="space-y-3">
          <Field label="…lub wybierz plik CSV / TXT">
            {(id) => <input id={id} type="file" accept=".csv,.txt,.tsv,text/plain,text/csv" className="block w-full text-sm file:mr-3 file:rounded-lg file:border file:border-border file:bg-surface-2 file:px-3 file:py-1.5 file:text-fg" onChange={(e) => void onFile(e.target.files?.[0])} />}
          </Field>
          {fileError && <Notice tone="danger">{fileError}</Notice>}
          <Field label="Separator">
            {(id) => (
              <select id={id} className={inputClass} value={separator} onChange={(e) => setSeparator(e.target.value as Separator | 'auto')}>
                <option value="auto">Wykryj automatycznie{preview && separator === 'auto' ? ` (${SEPARATOR_LABELS[preview.separator]})` : ''}</option>
                {SEPARATORS.map((s) => (
                  <option key={s} value={s}>
                    {SEPARATOR_LABELS[s]}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
      </div>

      {preview && preview.error && <Notice tone="danger">{preview.error}</Notice>}
      {preview && !preview.error && (
        <>
          <div className="flex flex-wrap gap-2 text-sm">
            <Badge tone="success">Poprawne: {preview.counts.valid}</Badge>
            <Badge tone="danger">Błędne: {preview.counts.invalid}</Badge>
            <Badge tone="warning">Do decyzji: {preview.counts.review}</Badge>
            <Badge>Duplikaty (pominięte): {preview.counts.duplicate}</Badge>
            {preview.headerSkipped && <Badge>Pominięto wiersz nagłówka</Badge>}
          </div>

          {(preview.ambiguousThird > 0 || thirdField !== 'auto') && (
            <Notice tone="warning" title="Jak traktować 3. kolumnę w wierszach z 3 polami?">
              <p>Nie zgadujemy po cichu: wybierz, czy 3. pole to przykładowe zdanie, czy kategoria.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {(['auto', 'category', 'example'] as const).map((t) => (
                  <Button key={t} size="sm" variant={thirdField === t ? 'primary' : 'secondary'} onClick={() => setThirdField(t)}>
                    {t === 'auto' ? 'Tylko pewne (zdania)' : t === 'category' ? 'To kategoria' : 'To przykład'}
                  </Button>
                ))}
              </div>
            </Notice>
          )}
          {preview.counts.review > 0 && preview.ambiguousThird === 0 && (
            <Notice tone="warning">Wiersze „do decyzji” mają za dużo pól. Popraw je w tekście (np. cudzysłowy) — inaczej nie zostaną zaimportowane.</Notice>
          )}

          <div className="flex gap-2 text-sm">
            <Button size="sm" variant={filter === 'all' ? 'primary' : 'secondary'} onClick={() => setFilter('all')}>
              Wszystkie
            </Button>
            <Button size="sm" variant={filter === 'problems' ? 'primary' : 'secondary'} onClick={() => setFilter('problems')}>
              Tylko problemy
            </Button>
          </div>
          <div className="max-h-80 overflow-auto rounded-xl border border-border">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-surface-2 text-xs text-muted">
                <tr>
                  <th className="px-2 py-1.5">Wiersz</th>
                  <th className="px-2 py-1.5">Status</th>
                  <th className="px-2 py-1.5">Angielski</th>
                  <th className="px-2 py-1.5">Polski</th>
                  <th className="px-2 py-1.5">Przykład / kategoria / uwagi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.slice(0, PREVIEW_LIMIT).map((r) => (
                  <tr key={r.line} className="align-top">
                    <td className="px-2 py-1.5 tabular-nums text-muted">{r.line}</td>
                    <td className="px-2 py-1.5">
                      <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
                    </td>
                    <td className="px-2 py-1.5">{r.en ?? <span className="font-mono text-xs text-muted">{r.raw}</span>}</td>
                    <td className="px-2 py-1.5">{r.pl}</td>
                    <td className="px-2 py-1.5 text-xs">
                      {r.example && <p className="italic">„{r.example}”</p>}
                      {r.category && <p>Kategoria: {r.category}</p>}
                      {r.message && <p className={r.status === 'invalid' ? 'text-danger' : r.status === 'review' ? 'text-warning' : 'text-muted'}>{r.message}</p>}
                      {r.warning && <p className="text-warning">{r.warning}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > PREVIEW_LIMIT && <p className="px-3 py-2 text-xs text-muted">Pokazano {PREVIEW_LIMIT} z {rows.length} wierszy podglądu.</p>}
            {rows.length === 0 && <p className="px-3 py-4 text-center text-sm text-muted">Brak wierszy do pokazania.</p>}
          </div>
        </>
      )}

      <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
        <Button onClick={onClose}>Anuluj</Button>
        <Button variant="primary" disabled={!preview || preview.counts.valid === 0} onClick={doImport}>
          Importuj {preview?.counts.valid ?? 0} {plural(preview?.counts.valid ?? 0, 'słówko', 'słówka', 'słówek')}
        </Button>
      </div>
    </div>
  );
}
