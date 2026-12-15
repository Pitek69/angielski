// Calendar-day helpers based on the local time zone.

export const DAY_MS = 86_400_000;

/** Local date key YYYY-MM-DD. */
export function dayKey(date: Date | string | number): string {
  const d = new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Local midnight for a date key or date. */
export function startOfDay(date: Date | string | number): Date {
  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const [y, m, d] = date.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const d = new Date(date);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** Whole calendar days between two dates (b - a), DST-safe. */
export function calendarDaysBetween(a: Date | string | number, b: Date | string | number): number {
  const da = startOfDay(a);
  const db = startOfDay(b);
  return Math.round((Date.UTC(db.getFullYear(), db.getMonth(), db.getDate()) - Date.UTC(da.getFullYear(), da.getMonth(), da.getDate())) / DAY_MS);
}

export function isValidIso(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 40 && !Number.isNaN(Date.parse(value));
}

const plDate = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' });
const plDateShort = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'short' });
const plDateTime = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function formatDate(value: string | number | Date): string {
  return plDate.format(startOfDay(value));
}
export function formatDateShort(value: string | number | Date): string {
  return plDateShort.format(startOfDay(value));
}
export function formatDateTime(value: string | number | Date): string {
  return plDateTime.format(new Date(value));
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m} min ${s} s` : `${s} s`;
}

/** Polish plural form chooser: pl(1,'słówko','słówka','słówek'). */
export function plural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one;
  const n10 = n % 10;
  const n100 = n % 100;
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
  return many;
}

/** "1 słówko", "3 słówka", "5 słówek". */
export function countWords(n: number): string {
  return `${n} ${plural(n, 'słówko', 'słówka', 'słówek')}`;
}
