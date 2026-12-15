// Question views per mode. They only render and dispatch; all logic lives in lib/.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { VoiceLocale } from '../../types';
import { hintPattern } from '../../lib/lifelines';
import { assembleLetters, totalLetterSlots } from '../../lib/modes';
import type { Question, SelfGrade } from '../../lib/session';
import { speak } from '../../lib/browser/speech';
import { Button, inputClass } from '../ui';

const DIR_LABEL = { 'en-pl': 'Przetłumacz na polski', 'pl-en': 'Przetłumacz na angielski' } as const;

export function HintLine({ q }: { q: Question }) {
  if (q.revealedLetters === 0 && q.revealedWords.length === 0) return null;
  return (
    <p className="mt-3 rounded-lg bg-accent-soft px-3 py-2 font-mono text-lg tracking-wide text-accent" aria-label="Podpowiedź">
      {hintPattern(q.hintAnswer, q.revealedLetters, q.revealedWords)}
    </p>
  );
}

function Note({ q }: { q: Question }) {
  if (!q.note) return null;
  return <p className="mb-3 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">{q.note}</p>;
}

function AnswerForm({ onSubmit, placeholder, lang }: { onSubmit: (v: string) => void; placeholder: string; lang: string }) {
  const [value, setValue] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <form
      className="mt-4 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(value);
      }}
    >
      <input
        ref={ref}
        className={`${inputClass} text-lg`}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        aria-label="Twoja odpowiedź"
        lang={lang}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
      />
      <Button type="submit" variant="primary">
        Sprawdź
      </Button>
    </form>
  );
}

export function TypingQuestion({ q, onSubmit }: { q: Question; onSubmit: (v: string) => void }) {
  return (
    <div>
      <Note q={q} />
      <p className="text-sm text-muted">{DIR_LABEL[q.direction]}</p>
      <p className="mt-1 text-3xl font-bold break-words" lang={q.direction === 'en-pl' ? 'en' : 'pl'}>
        {q.prompt}
      </p>
      {q.category && <p className="mt-1 text-xs text-muted">Kategoria: {q.category}</p>}
      <HintLine q={q} />
      <AnswerForm onSubmit={onSubmit} placeholder={q.direction === 'en-pl' ? 'po polsku…' : 'po angielsku…'} lang={q.direction === 'en-pl' ? 'pl' : 'en'} />
    </div>
  );
}

export function GapQuestion({ q, onSubmit }: { q: Question; onSubmit: (v: string) => void }) {
  return (
    <div>
      <Note q={q} />
      <p className="text-sm text-muted">Uzupełnij zdanie angielską frazą</p>
      <p className="mt-2 text-xl leading-relaxed" lang="en">
        {q.gap!.before}
        <span className="mx-1 inline-block min-w-16 border-b-2 border-primary text-center text-primary" aria-label="luka">
          ____
        </span>
        {q.gap!.after}
      </p>
      <p className="mt-2 text-sm text-muted">
        Podpowiedź (PL): <span className="font-medium text-fg">{q.prompt}</span>
      </p>
      <HintLine q={q} />
      <AnswerForm onSubmit={onSubmit} placeholder="brakująca fraza…" lang="en" />
    </div>
  );
}

export function ListeningQuestion({ q, locale, onSubmit }: { q: Question; locale: VoiceLocale; onSubmit: (v: string) => void }) {
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const play = async () => {
    setPlaying(true);
    const ok = await speak(q.speakText, locale);
    setPlaying(false);
    if (!ok) setFailed(true);
  };
  useEffect(() => {
    void play();
    // play once per question
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.seq]);
  const dictation = q.listeningTask === 'dictation';
  return (
    <div>
      <Note q={q} />
      <p className="text-sm text-muted">{dictation ? 'Wpisz po angielsku to, co słyszysz' : 'Wpisz polskie tłumaczenie tego, co słyszysz'}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button variant="primary" onClick={() => void play()} disabled={playing}>
          {playing ? 'Odtwarzanie…' : 'Odtwórz ponownie'}
        </Button>
        <span className="text-xs text-muted">Głos: {locale}</span>
      </div>
      {failed && (
        <p className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning" role="status">
          Nie udało się odtworzyć dźwięku (brak głosu lub dźwięk zablokowany). Słowo: <span className="font-semibold" lang="en">{q.prompt}</span>
        </p>
      )}
      <HintLine q={q} />
      <AnswerForm onSubmit={onSubmit} placeholder={dictation ? 'po angielsku…' : 'po polsku…'} lang={dictation ? 'en' : 'pl'} />
    </div>
  );
}

export function ChoiceQuestion({ q, onChoose }: { q: Question; onChoose: (i: number) => void }) {
  return (
    <div>
      <Note q={q} />
      <p className="text-sm text-muted">{DIR_LABEL[q.direction]} — wybierz odpowiedź (klawisze 1–4)</p>
      <p className="mt-1 text-3xl font-bold break-words" lang={q.direction === 'en-pl' ? 'en' : 'pl'}>
        {q.prompt}
      </p>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {q.options!.map((opt, i) => {
          const removed = q.removed.includes(i);
          return (
            <button
              key={i}
              type="button"
              disabled={removed}
              onClick={() => onChoose(i)}
              className={`flex items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-left text-base hover:border-primary hover:bg-primary-soft disabled:cursor-not-allowed disabled:opacity-35 ${removed ? 'line-through' : ''}`}
              aria-label={removed ? `${opt} (usunięte przez 50/50)` : `${i + 1}. ${opt}`}
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-sm font-semibold tabular-nums">{i + 1}</span>
              <span>{opt}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function FlashcardQuestion({ q, onGrade, flipped, onFlip }: { q: Question; onGrade: (g: SelfGrade) => void; flipped: boolean; onFlip: () => void }) {
  return (
    <div>
      <p className="text-sm text-muted">Fiszka — przypomnij sobie tłumaczenie, odwróć kartę i oceń się (Spacja = odwróć, 1–3 = ocena)</p>
      <button
        type="button"
        onClick={onFlip}
        className="mt-3 flex min-h-44 w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-surface-2 p-6 text-center hover:border-primary"
        aria-label={flipped ? 'Karta odwrócona' : 'Odwróć kartę'}
      >
        <span className="text-3xl font-bold break-words">{q.prompt}</span>
        {flipped ? (
          <span key="back" className="anim-flip mt-4 text-2xl font-semibold text-primary">
            {q.answerField}
          </span>
        ) : (
          <span className="mt-4 text-sm text-muted">Kliknij, aby odwrócić</span>
        )}
        {flipped && q.example && <span className="mt-3 text-sm italic text-muted">„{q.example}”</span>}
      </button>
      {flipped && (
        <div className="mt-4 grid grid-cols-3 gap-2">
          <Button variant="danger" onClick={() => onGrade('dontKnow')}>
            1 · Nie umiem
          </Button>
          <Button onClick={() => onGrade('almost')}>2 · Prawie</Button>
          <Button variant="primary" onClick={() => onGrade('know')}>
            3 · Umiem
          </Button>
        </div>
      )}
    </div>
  );
}

export function LettersQuestion({ q, onSubmit }: { q: Question; onSubmit: (v: string) => void }) {
  const puzzle = q.puzzle!;
  const [picked, setPicked] = useState<string[]>([]);
  const [typing, setTyping] = useState(false);
  const total = totalLetterSlots(puzzle);
  const assembled = useMemo(() => assembleLetters(puzzle, picked), [puzzle, picked]);
  const done = picked.length === total;

  useEffect(() => {
    setPicked([]);
  }, [q.seq]);

  // Build slot view: each word shows filled letters then blanks.
  let k = 0;
  const slots = puzzle.words.map((w, wi) => (
    <span key={wi} className="inline-flex gap-1">
      {w.chars.map((c, ci) => {
        if (!w.letterPositions.includes(ci)) return <span key={ci} className="w-4 text-center text-xl">{c}</span>;
        const id = picked[k++];
        const ch = id ? puzzle.words.flatMap((x) => x.tiles).find((t) => t.id === id)?.char : '';
        return (
          <span key={ci} className={`flex h-10 w-8 items-center justify-center rounded-md border-b-2 text-xl font-semibold ${ch ? 'border-primary' : 'border-border'}`}>
            {ch}
          </span>
        );
      })}
    </span>
  ));

  return (
    <div>
      <Note q={q} />
      <p className="text-sm text-muted">Ułóż {q.direction === 'en-pl' ? 'polskie' : 'angielskie'} tłumaczenie z liter (kliknij litery po kolei lub wpisz)</p>
      <p className="mt-1 text-3xl font-bold break-words">{q.prompt}</p>
      <HintLine q={q} />
      {!typing ? (
        <>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-3" aria-label={`Ułożone: ${assembled || 'nic'}`}>
            {slots}
          </div>
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
            {puzzle.words.map((w, wi) => (
              <div key={wi} className="flex flex-wrap gap-1.5" role="group" aria-label={`Litery słowa ${wi + 1}`}>
                {w.tiles.map((t) => {
                  const used = picked.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      disabled={used || done}
                      onClick={() => setPicked((p) => [...p, t.id])}
                      className="h-11 w-11 rounded-lg border border-border bg-surface text-lg font-semibold shadow-sm hover:border-primary hover:bg-primary-soft disabled:opacity-25"
                      aria-label={`Litera ${t.char}`}
                    >
                      {t.char}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => setPicked((p) => p.slice(0, -1))} disabled={picked.length === 0}>
              Cofnij
            </Button>
            <Button onClick={() => setPicked([])} disabled={picked.length === 0}>
              Wyczyść
            </Button>
            <Button variant="ghost" onClick={() => setTyping(true)}>
              Wolę wpisać
            </Button>
            <Button variant="primary" onClick={() => onSubmit(assembled)} disabled={!done} className="ml-auto">
              Sprawdź
            </Button>
          </div>
        </>
      ) : (
        <>
          <AnswerForm onSubmit={onSubmit} placeholder="wpisz słowo…" lang={q.direction === 'en-pl' ? 'pl' : 'en'} />
          <Button variant="ghost" size="sm" className="mt-2" onClick={() => setTyping(false)}>
            Wróć do liter
          </Button>
        </>
      )}
    </div>
  );
}

export function PairsQuestion({ q, onSelect, now }: { q: Question; onSelect: (side: 'en' | 'pl', id: string) => void; now: number }) {
  const p = q.pairs!;
  const byId = new Map(p.items.map((i) => [i.wordId, i]));
  const missFresh = p.lastMiss && now - p.lastMiss.at < 700;
  const cell = (side: 'en' | 'pl', id: string) => {
    const item = byId.get(id)!;
    const matched = p.matched.includes(id);
    const selected = p.selected?.side === side && p.selected.wordId === id;
    const missed = missFresh && (side === 'en' ? p.lastMiss!.en === id : p.lastMiss!.pl === id);
    return (
      <button
        key={side + id}
        type="button"
        disabled={matched}
        onClick={() => onSelect(side, id)}
        aria-pressed={selected}
        className={`min-h-12 rounded-xl border px-3 py-2 text-left text-sm font-medium transition-colors ${
          matched
            ? 'border-success bg-success-soft text-success opacity-70'
            : missed
              ? 'anim-shake border-danger bg-danger-soft text-danger'
              : selected
                ? 'border-primary bg-primary-soft text-primary'
                : 'border-border bg-surface hover:bg-surface-2'
        }`}
        lang={side}
      >
        {side === 'en' ? item.en : item.pl}
      </button>
    );
  };
  return (
    <div>
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted">Połącz pary: kliknij słowo angielskie i jego polskie tłumaczenie.</p>
        {p.combo > 1 && <span className="anim-pop rounded-full bg-accent-soft px-2 py-0.5 text-sm font-bold text-accent">Combo x{p.combo}</span>}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-2" role="group" aria-label="Angielskie">
          {p.leftOrder.map((id) => cell('en', id))}
        </div>
        <div className="flex flex-col gap-2" role="group" aria-label="Polskie">
          {p.rightOrder.map((id) => cell('pl', id))}
        </div>
      </div>
      <p className="mt-2 text-xs text-muted">
        Dopasowano {p.matched.length} z {p.items.length}
      </p>
    </div>
  );
}
