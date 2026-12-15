// Import of word lists: separator detection, quoted fields, validation, duplicates, review of ambiguous rows.
import type { Word } from '../types';
import { EXAMPLE_MAX_LENGTH, IMPORT_MAX_BYTES, IMPORT_MAX_FIELDS, WORD_MAX_LENGTH } from './config';
import { wordKey } from './normalize';

export type Separator = '\t' | ';' | ' - ' | ',';
export const SEPARATORS: readonly Separator[] = ['\t', ';', ' - ', ','];
export const SEPARATOR_LABELS: Record<Separator, string> = {
  '\t': 'tabulator',
  ';': 'średnik ( ; )',
  ' - ': 'myślnik ( - )',
  ',': 'przecinek ( , )',
};

/** How to read a 3rd column when a row has exactly 3 fields. */
export type ThirdField = 'auto' | 'example' | 'category';

export interface ImportOptions {
  separator?: Separator | 'auto';
  thirdField?: ThirdField;
}

export type RowStatus = 'valid' | 'invalid' | 'duplicate' | 'review';

export interface ImportRow {
  line: number;
  raw: string;
  status: RowStatus;
  en?: string;
  pl?: string;
  example?: string;
  category?: string;
  message?: string;
  warning?: string;
}

export interface ImportPreview {
  separator: Separator;
  autoDetected: boolean;
  rows: ImportRow[];
  counts: Record<RowStatus, number> & { total: number };
  headerSkipped: boolean;
  /** Rows whose 3rd column could be an example or a category. */
  ambiguousThird: number;
  error?: string;
}

/** Split one line by separator, honouring "quoted fields" with "" escapes. */
export function splitFields(line: string, sep: Separator): string[] {
  const fields: string[] = [];
  let i = 0;
  let current = '';
  let inQuotes = false;
  let wasQuoted = false;
  while (i < line.length) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      current += ch;
      i++;
      continue;
    }
    if (ch === '"' && current.trim() === '') {
      inQuotes = true;
      wasQuoted = true;
      current = '';
      i++;
      continue;
    }
    const sepMatch = sep === ' - ' ? matchDash(line, i) : line.startsWith(sep, i) ? sep.length : 0;
    if (sepMatch > 0) {
      fields.push(wasQuoted ? current : current.trim());
      current = '';
      wasQuoted = false;
      i += sepMatch;
      continue;
    }
    if (!(wasQuoted && /\s/.test(ch))) current += ch;
    i++;
  }
  fields.push(wasQuoted ? current : current.trim());
  return fields.map((f) => f.trim());
}

/** " - " or " – " (en dash) or " — ". Returns matched length or 0. */
function matchDash(line: string, i: number): number {
  const m = /^\s+[-–—]\s+/.exec(line.slice(i, i + 8));
  return m && i > 0 ? m[0].length : 0;
}

function usableCount(n: number): boolean {
  return n >= 2 && n <= IMPORT_MAX_FIELDS;
}

export function detectSeparator(lines: readonly string[]): { separator: Separator; score: number } {
  let best: { separator: Separator; score: number } = { separator: ';', score: 0 };
  for (const sep of SEPARATORS) {
    let score = 0;
    for (const line of lines) {
      const n = splitFields(line, sep).filter((f, idx) => f !== '' || idx < 2).length;
      if (usableCount(n)) score++;
    }
    if (score > best.score) best = { separator: sep, score };
  }
  return best;
}

const HEADER_EN = /^(english|angielski|ang\.?|en|word|słowo|slowo)$/i;
const HEADER_PL = /^(polish|polski|pol\.?|pl|translation|tłumaczenie|tlumaczenie)$/i;

function looksLikeSentence(text: string): boolean {
  const words = text.trim().split(/\s+/).length;
  return words >= 3 || /[.!?…]$/.test(text.trim());
}

/** Parse pasted text / file contents into a preview. Nothing is saved here. */
export function parseImport(text: string, existing: readonly Pick<Word, 'en' | 'pl'>[], options: ImportOptions = {}): ImportPreview {
  const emptyCounts = { valid: 0, invalid: 0, duplicate: 0, review: 0, total: 0 };
  if (text.length > IMPORT_MAX_BYTES) {
    return { separator: ';', autoDetected: true, rows: [], counts: emptyCounts, headerSkipped: false, ambiguousThird: 0, error: 'Plik jest za duży (limit ok. 2 MB). Podziel go na mniejsze części.' };
  }
  const allLines = text.replace(/^﻿/, '').split(/\r?\n/);
  const contentLines = allLines.map((raw, idx) => ({ raw, line: idx + 1 })).filter((l) => l.raw.trim() !== '' && !l.raw.trim().startsWith('#'));
  const autoDetected = !options.separator || options.separator === 'auto';
  const separator = autoDetected ? detectSeparator(contentLines.map((l) => l.raw)).separator : (options.separator as Separator);
  const thirdField = options.thirdField ?? 'auto';

  const existingKeys = new Set(existing.map((w) => `${wordKey(w.en)}=${wordKey(w.pl)}`));
  const existingEn = new Map(existing.map((w) => [wordKey(w.en), w.pl]));
  const seenKeys = new Set<string>();
  const rows: ImportRow[] = [];
  let headerSkipped = false;
  let ambiguousThird = 0;

  contentLines.forEach(({ raw, line }, index) => {
    let fields = splitFields(raw, separator);
    while (fields.length > 2 && fields[fields.length - 1] === '') fields = fields.slice(0, -1);
    if (index === 0 && fields.length >= 2 && HEADER_EN.test(fields[0]) && HEADER_PL.test(fields[1])) {
      headerSkipped = true;
      return;
    }
    const row: ImportRow = { line, raw, status: 'invalid' };
    if (fields.length < 2) {
      const other = SEPARATORS.find((s) => s !== separator && usableCount(splitFields(raw, s).length));
      row.message = other
        ? `Brak separatora „${SEPARATOR_LABELS[separator]}”. Ten wiersz wygląda na rozdzielony znakiem: ${SEPARATOR_LABELS[other]} — ujednolić separator w całym pliku.`
        : `Brak tłumaczenia. Oczekiwany format: angielski${separator === '\t' ? ' [TAB] ' : separator}polski.`;
      rows.push(row);
      return;
    }
    if (fields.length > IMPORT_MAX_FIELDS) {
      row.status = 'review';
      row.message = `Wiersz ma ${fields.length} pól (maks. ${IMPORT_MAX_FIELDS}). Separator występuje też w treści — weź takie pole w cudzysłów "..." albo zmień separator.`;
      rows.push(row);
      return;
    }
    const [en, pl, third, fourth] = fields;
    if (!en) {
      row.message = 'Brak słowa angielskiego (1. kolumna jest pusta).';
      rows.push(row);
      return;
    }
    if (!pl) {
      row.message = 'Brak tłumaczenia (2. kolumna jest pusta).';
      rows.push(row);
      return;
    }
    if (en.length > WORD_MAX_LENGTH || pl.length > WORD_MAX_LENGTH) {
      row.message = `Słowo lub tłumaczenie jest dłuższe niż ${WORD_MAX_LENGTH} znaków — sprawdź, czy separator jest właściwy.`;
      rows.push(row);
      return;
    }
    row.en = en;
    row.pl = pl;
    if (fields.length === 4) {
      if (third) row.example = third;
      if (fourth) row.category = fourth;
    } else if (fields.length === 3 && third) {
      const mode = thirdField === 'auto' ? (looksLikeSentence(third) ? 'example' : 'unknown') : thirdField;
      if (mode === 'example') row.example = third;
      else if (mode === 'category') row.category = third;
      else {
        ambiguousThird++;
        row.status = 'review';
        row.message = `Nie wiadomo, czy „${third}” to przykład czy kategoria. Wybierz powyżej, jak traktować 3. kolumnę.`;
        rows.push(row);
        return;
      }
    }
    if (row.example && row.example.length > EXAMPLE_MAX_LENGTH) {
      row.message = `Przykład jest dłuższy niż ${EXAMPLE_MAX_LENGTH} znaków.`;
      rows.push(row);
      return;
    }
    if (row.category && row.category.length > 80) {
      row.message = 'Nazwa kategorii jest za długa (maks. 80 znaków).';
      rows.push(row);
      return;
    }
    const key = `${wordKey(en)}=${wordKey(pl)}`;
    if (existingKeys.has(key) || seenKeys.has(key)) {
      row.status = 'duplicate';
      row.message = existingKeys.has(key) ? 'Już jest na liście — pominięte.' : 'Powtórzone w importowanym tekście — pominięte.';
      rows.push(row);
      return;
    }
    seenKeys.add(key);
    const existingPl = existingEn.get(wordKey(en));
    if (existingPl !== undefined) row.warning = `Masz już „${en}” z tłumaczeniem „${existingPl}”. Zostanie dodane jako osobne słówko.`;
    row.status = 'valid';
    rows.push(row);
  });

  const counts = { ...emptyCounts };
  for (const r of rows) counts[r.status]++;
  counts.total = rows.length;
  return { separator, autoDetected, rows, counts, headerSkipped, ambiguousThird };
}

/** Turn valid rows into new words (fresh progress). */
export function rowsToWords(rows: readonly ImportRow[], makeId: () => string): Word[] {
  return rows
    .filter((r) => r.status === 'valid' && r.en && r.pl)
    .map((r) => {
      const w: Word = { id: makeId(), en: r.en!, pl: r.pl!, box: 1, attempts: 0, correct: 0 };
      if (r.example) w.example = r.example;
      if (r.category) w.category = r.category;
      return w;
    });
}
