import { useState } from 'react';
import type { Word } from '../types';
import { EXAMPLE_MAX_LENGTH, WORD_MAX_LENGTH } from '../lib/config';
import { wordKey } from '../lib/normalize';
import { Button, Dialog, Field, inputClass } from './ui';

export interface WordDraft {
  en: string;
  pl: string;
  example: string;
  category: string;
}

/** Add / edit dialog. Editing never touches id or progress (handled by the store). */
export function WordFormDialog({ open, word, existing, categories, onSave, onClose }: { open: boolean; word: Word | null; existing: readonly Word[]; categories: string[]; onSave: (d: WordDraft) => void; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title={word ? 'Edytuj słówko' : 'Dodaj słówko'}>
      {open && <WordFormBody key={word?.id ?? 'new'} word={word} existing={existing} categories={categories} onSave={onSave} onClose={onClose} />}
    </Dialog>
  );
}

function WordFormBody({ word, existing, categories, onSave, onClose }: { word: Word | null; existing: readonly Word[]; categories: string[]; onSave: (d: WordDraft) => void; onClose: () => void }) {
  const [d, setD] = useState<WordDraft>({ en: word?.en ?? '', pl: word?.pl ?? '', example: word?.example ?? '', category: word?.category ?? '' });
  const [touched, setTouched] = useState(false);
  const errors: string[] = [];
  if (!d.en.trim()) errors.push('Wpisz słowo po angielsku.');
  if (!d.pl.trim()) errors.push('Wpisz tłumaczenie.');
  if (d.en.length > WORD_MAX_LENGTH || d.pl.length > WORD_MAX_LENGTH) errors.push(`Maksymalnie ${WORD_MAX_LENGTH} znaków.`);
  if (d.example.length > EXAMPLE_MAX_LENGTH) errors.push(`Przykład: maksymalnie ${EXAMPLE_MAX_LENGTH} znaków.`);
  const duplicate = d.en.trim() && d.pl.trim() && existing.some((w) => w.id !== word?.id && wordKey(w.en) === wordKey(d.en) && wordKey(w.pl) === wordKey(d.pl));
  if (duplicate) errors.push('Takie słówko już istnieje.');

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (errors.length === 0) onSave({ en: d.en.trim(), pl: d.pl.trim(), example: d.example.trim(), category: d.category.trim() });
      }}
    >
      <Field label="Angielski" hint='Warianty oddziel „/” lub „;”, np. „flat (BrE) / apartment (AmE)”. Tekst w nawiasach jest opcjonalny.'>
        {(id) => <input id={id} className={inputClass} value={d.en} onChange={(e) => setD({ ...d, en: e.target.value })} lang="en" autoFocus />}
      </Field>
      <Field label="Polski" hint="Każdy wariant jest akceptowany jako poprawna odpowiedź.">
        {(id) => <input id={id} className={inputClass} value={d.pl} onChange={(e) => setD({ ...d, pl: e.target.value })} lang="pl" />}
      </Field>
      <Field label="Przykładowe zdanie (opcjonalnie)" hint="Potrzebne do trybu Uzupełnij zdanie — musi zawierać całą angielską frazę.">
        {(id) => <textarea id={id} className={inputClass} rows={2} value={d.example} onChange={(e) => setD({ ...d, example: e.target.value })} lang="en" />}
      </Field>
      <Field label="Kategoria (opcjonalnie)">
        {(id) => (
          <>
            <input id={id} className={inputClass} list={`${id}-list`} value={d.category} onChange={(e) => setD({ ...d, category: e.target.value })} />
            <datalist id={`${id}-list`}>
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </>
        )}
      </Field>
      {word && <p className="text-xs text-muted">Edycja zachowuje postęp (pudełko {word.box}, {word.attempts} odpowiedzi).</p>}
      {touched && errors.length > 0 && (
        <ul className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <div className="flex justify-end gap-2 pt-2">
        <Button onClick={onClose}>Anuluj</Button>
        <Button type="submit" variant="primary">
          Zapisz
        </Button>
      </div>
    </form>
  );
}
