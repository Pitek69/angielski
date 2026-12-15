import { useDeferredValue, useMemo, useState } from 'react';
import type { Word } from '../types';
import { WORDS_PAGE_SIZE } from '../lib/config';
import { plural } from '../lib/dates';
import { uuid } from '../lib/ids';
import { accuracy } from '../lib/leitner';
import { foldDiacritics } from '../lib/normalize';
import { STATUS_LABELS, categoriesOf, wordStatus, type WordStatus } from '../lib/stats';
import { useStore } from '../state/store';
import { ImportDialog } from '../components/ImportDialog';
import { WordFormDialog, type WordDraft } from '../components/WordForm';
import { Badge, Button, ConfirmDialog, EmptyState, Field, Notice, PageTitle, inputClass } from '../components/ui';

const STATUS_TONE: Record<WordStatus, 'neutral' | 'warning' | 'success'> = { new: 'neutral', learning: 'warning', mastered: 'success' };
const STATUS_BAR: Record<WordStatus, string> = { new: 'bg-border', learning: 'bg-warning', mastered: 'bg-success' };

export function WordsScreen() {
  const { state, dispatch } = useStore();
  const words = state.words;
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState<'' | WordStatus>('');
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<Word | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [deleting, setDeleting] = useState<Word | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const categories = useMemo(() => categoriesOf(words), [words]);
  // Search index: folded lowercase haystack per word (rebuilt only when words change).
  const index = useMemo(() => words.map((w) => ({ w, hay: foldDiacritics(`${w.en} ${w.pl} ${w.category ?? ''}`.toLowerCase()) })), [words]);
  const filtered = useMemo(() => {
    const q = foldDiacritics(deferredQuery.trim().toLowerCase());
    return index
      .filter(({ w, hay }) => (!q || hay.includes(q)) && (!category || w.category === category) && (!status || wordStatus(w) === status))
      .map((x) => x.w);
  }, [index, deferredQuery, category, status]);

  const pages = Math.max(1, Math.ceil(filtered.length / WORDS_PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const visible = filtered.slice(current * WORDS_PAGE_SIZE, (current + 1) * WORDS_PAGE_SIZE);
  const hasFilters = !!query || !!category || !!status;
  const clearFilters = () => {
    setQuery('');
    setCategory('');
    setStatus('');
    setPage(0);
  };

  const save = (d: WordDraft) => {
    if (editing) {
      dispatch({ type: 'updateWord', id: editing.id, patch: { en: d.en, pl: d.pl, example: d.example || undefined, category: d.category || undefined } });
      setMessage(`Zapisano zmiany w „${d.en}”.`);
    } else {
      const w: Word = { id: uuid(), en: d.en, pl: d.pl, box: 1, attempts: 0, correct: 0 };
      if (d.example) w.example = d.example;
      if (d.category) w.category = d.category;
      dispatch({ type: 'addWords', words: [w] });
      setMessage(`Dodano „${d.en}”.`);
    }
    setFormOpen(false);
    setEditing(null);
  };

  return (
    <div className="space-y-4">
      <PageTitle sub={`${words.length} ${plural(words.length, 'słówko', 'słówka', 'słówek')} na liście.`}>Słówka</PageTitle>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
        >
          + Dodaj słówko
        </Button>
        <Button onClick={() => setImportOpen(true)}>Importuj z tekstu / pliku</Button>
      </div>
      {message && (
        <Notice tone="success" action={<Button size="sm" onClick={() => setMessage(null)}>OK</Button>}>
          {message}
        </Notice>
      )}

      {words.length === 0 ? (
        <EmptyState
          title="Lista słówek jest pusta"
          action={
            <>
              <Button variant="primary" onClick={() => setFormOpen(true)}>
                Dodaj słówko
              </Button>
              <Button onClick={() => setImportOpen(true)}>Importuj listę</Button>
            </>
          }
        >
          Dodaj słówka pojedynczo albo wklej całą listę w formacie „angielski ; polski”.
        </EmptyState>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Szukaj">
              {(id) => (
                <input
                  id={id}
                  type="search"
                  className={inputClass}
                  value={query}
                  placeholder="angielski, polski, kategoria…"
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(0);
                  }}
                />
              )}
            </Field>
            <Field label="Kategoria">
              {(id) => (
                <select
                  id={id}
                  className={inputClass}
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    setPage(0);
                  }}
                >
                  <option value="">Wszystkie</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Status">
              {(id) => (
                <select
                  id={id}
                  className={inputClass}
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value as '' | WordStatus);
                    setPage(0);
                  }}
                >
                  <option value="">Wszystkie</option>
                  <option value="new">Nowe</option>
                  <option value="learning">W nauce (pudełka 1–3)</option>
                  <option value="mastered">Opanowane (pudełka 4–5)</option>
                </select>
              )}
            </Field>
          </div>

          <p className="text-sm text-muted" aria-live="polite">
            Wyniki: {filtered.length}
            {hasFilters && (
              <Button size="sm" variant="ghost" className="ml-2" onClick={clearFilters}>
                Wyczyść filtry
              </Button>
            )}
          </p>

          {filtered.length === 0 ? (
            <EmptyState title="Brak wyników" action={<Button onClick={clearFilters}>Wyczyść filtry</Button>}>
              Żadne słówko nie pasuje {query ? `do „${query}”` : 'do wybranych filtrów'}.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
              {visible.map((w) => {
                const st = wordStatus(w);
                const acc = accuracy(w);
                return (
                  <li key={w.id} className="flex items-stretch">
                    <span className={`w-1.5 shrink-0 ${STATUS_BAR[st]}`} aria-hidden />
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2.5">
                      <div className="min-w-0 flex-1 basis-56">
                        <p className="truncate font-semibold" lang="en">
                          {w.en}
                        </p>
                        <p className="truncate text-sm text-muted" lang="pl">
                          {w.pl}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <Badge tone={STATUS_TONE[st]}>{STATUS_LABELS[st]}</Badge>
                        <Badge tone="primary">Pudełko {w.box}</Badge>
                        <Badge>{acc === null ? 'brak prób' : `${Math.round(acc * 100)}% (${w.correct}/${w.attempts})`}</Badge>
                        {w.category && <Badge>{w.category}</Badge>}
                        {w.example && <Badge>przykład</Badge>}
                      </div>
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setEditing(w);
                            setFormOpen(true);
                          }}
                          aria-label={`Edytuj ${w.en}`}
                        >
                          Edytuj
                        </Button>
                        <Button size="sm" variant="ghost" className="text-danger" onClick={() => setDeleting(w)} aria-label={`Usuń ${w.en}`}>
                          Usuń
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {pages > 1 && (
            <nav className="flex items-center justify-center gap-2" aria-label="Strony">
              <Button size="sm" disabled={current === 0} onClick={() => setPage(current - 1)}>
                ← Poprzednia
              </Button>
              <span className="text-sm tabular-nums">
                {current + 1} / {pages}
              </span>
              <Button size="sm" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
                Następna →
              </Button>
            </nav>
          )}
        </>
      )}

      <WordFormDialog
        open={formOpen}
        word={editing}
        existing={words}
        categories={categories}
        onSave={save}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
      />
      <ConfirmDialog
        open={!!deleting}
        danger
        title="Usunąć słówko?"
        confirmLabel="Usuń"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) {
            dispatch({ type: 'deleteWord', id: deleting.id });
            setMessage(`Usunięto „${deleting.en}”.`);
          }
          setDeleting(null);
        }}
      >
        {deleting && (
          <p>
            „{deleting.en} — {deleting.pl}” zostanie usunięte razem z postępem ({deleting.attempts} odpowiedzi). Tego nie można cofnąć — chyba że masz kopię zapasową.
          </p>
        )}
      </ConfirmDialog>
      <ImportDialog
        open={importOpen}
        existing={words}
        onClose={() => setImportOpen(false)}
        onImport={(newWords, dups) => {
          dispatch({ type: 'addWords', words: newWords });
          setImportOpen(false);
          setMessage(`Zaimportowano ${newWords.length} ${plural(newWords.length, 'słówko', 'słówka', 'słówek')}. Pominięto duplikatów: ${dups}.`);
        }}
      />
    </div>
  );
}
