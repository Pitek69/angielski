import { describe, expect, it } from 'vitest';
import type { AppState } from '../../types';
import {
  backupStatus,
  codeToSnapshot,
  createSnapshot,
  markBackedUp,
  mergeState,
  overwriteState,
  parseBackupInput,
  parseSnapshotJson,
  previewRestore,
  snapshotToCode,
  snapshotToJson,
  conflictKey,
} from '../backup';
import { deflateCodec } from '../browser/compression';
import { defaultState } from '../schema';
import { word } from './helpers';

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object') {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

function sampleState(): AppState {
  const s = defaultState([
    word('house', 'dom', { id: 'a', box: 3, attempts: 5, correct: 4, lastSeen: '2026-01-05T10:00:00.000Z' }),
    word('żółw', 'tortoise ąęśćńółźż 🐢', { id: 'b', example: 'Zażółć gęślą jaźń — “quotes”.', category: 'natura' }),
  ]);
  s.xp = 420;
  s.history = [{ id: 'h1', date: '2026-01-05T10:00:00.000Z', mode: 'typing', difficulty: 'easy', score: 50, accuracy: 0.8, durationMs: 60000, questions: 5, correct: 4, mistakes: [] }];
  s.activity = { '2026-01-05': { words: ['a'], answers: 5, correct: 4, xp: 50 } };
  return s;
}

describe('round trips', () => {
  it('JSON round trip with Unicode', () => {
    const snap = createSnapshot(sampleState(), new Date('2026-02-01T00:00:00Z'));
    const back = parseSnapshotJson(snapshotToJson(snap));
    expect(back.ok).toBe(true);
    if (back.ok) expect(back.value).toEqual(snap);
  });
  it('code round trip (deflate + base64) with Unicode', async () => {
    const snap = createSnapshot(sampleState(), new Date('2026-02-01T00:00:00Z'));
    const code = await snapshotToCode(snap, deflateCodec);
    expect(code.startsWith('SLW1:')).toBe(true);
    const back = await codeToSnapshot(code, deflateCodec);
    expect(back.ok).toBe(true);
    if (back.ok) expect(back.value.data.words[1].pl).toBe('tortoise ąęśćńółźż 🐢');
    const viaInput = await parseBackupInput(`  ${code.slice(0, 20)}\n${code.slice(20)}  `, deflateCodec);
    expect(viaInput.ok).toBe(true);
  });
});

describe('rejects bad input safely', () => {
  it('malformed JSON / wrong format / unsupported version', () => {
    expect(parseSnapshotJson('{"format":').ok).toBe(false);
    expect(parseSnapshotJson('{"format":"other"}').ok).toBe(false);
    const snap = createSnapshot(sampleState());
    expect(parseSnapshotJson(JSON.stringify({ ...snap, version: 99 }))).toMatchObject({ ok: false });
    const badWord = { ...snap, data: { ...snap.data, words: [{ ...snap.data.words[0], box: 9 }] } };
    expect(parseSnapshotJson(JSON.stringify(badWord))).toMatchObject({ ok: false });
    const dupIds = { ...snap, data: { ...snap.data, words: [snap.data.words[0], snap.data.words[0]] } };
    expect(parseSnapshotJson(JSON.stringify(dupIds)).ok).toBe(false);
  });
  it('malformed codes', async () => {
    expect((await codeToSnapshot('hello', deflateCodec)).ok).toBe(false);
    expect((await codeToSnapshot('SLW1:@@@###', deflateCodec)).ok).toBe(false);
    expect((await codeToSnapshot('SLW1:aGVsbG8gd29ybGQ=', deflateCodec)).ok).toBe(false);
    expect((await parseBackupInput('', deflateCodec)).ok).toBe(false);
  });
  it('oversized input', async () => {
    expect(parseSnapshotJson('x'.repeat(20_000_001)).ok).toBe(false);
    // zip bomb: 30 MB of zeros compresses to a tiny code but must be refused on decompression
    const bomb = await deflateCodec.compress(new Uint8Array(30_000_000));
    const { bytesToBase64 } = await import('../backup');
    const r = await codeToSnapshot('SLW1:' + bytesToBase64(bomb), deflateCodec);
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/limit/) });
  });
});

describe('restore', () => {
  it('preview does not mutate', () => {
    const current = deepFreeze(sampleState());
    const incoming = deepFreeze(createSnapshot({ ...sampleState(), xp: 900 }));
    const p = previewRestore(current, incoming);
    expect(p.incoming).toMatchObject({ wordCount: 2, xp: 900, level: 4, lastStudyDate: '2026-01-05' });
    expect(p.merge.xpAfter).toBe(900);
  });
  it('overwrite replaces study state, keeps device settings', () => {
    const current = sampleState();
    current.settings.theme = 'dark';
    const other = defaultState([word('cat', 'kot', { id: 'z' })]);
    other.settings.theme = 'light';
    const result = overwriteState(current, createSnapshot(other));
    expect(result.words.map((w) => w.id)).toEqual(['z']);
    expect(result.xp).toBe(0);
    expect(result.history).toEqual([]);
    expect(result.settings.theme).toBe('dark');
  });
  it('merge keeps the higher box and larger totals (no sums), latest dates, union', () => {
    const current = sampleState();
    const other = sampleState();
    other.words[0] = { ...other.words[0], box: 5, attempts: 3, correct: 3, lastSeen: '2026-03-01T10:00:00.000Z' };
    other.words.push(word('tree', 'drzewo', { id: 'c' }));
    other.xp = 100;
    other.history.push({ ...other.history[0], id: 'h2' });
    other.activity['2026-03-01'] = { words: ['a'], answers: 2, correct: 2, xp: 20 };
    other.activity['2026-01-05'] = { words: ['b'], answers: 3, correct: 3, xp: 10 };
    const m = mergeState(current, createSnapshot(other), {});
    const a = m.state.words.find((w) => w.id === 'a')!;
    expect(a).toMatchObject({ box: 5, attempts: 5, correct: 4, lastSeen: '2026-03-01T10:00:00.000Z' });
    expect(m.state.words).toHaveLength(3);
    expect(m.state.xp).toBe(420);
    expect(m.state.history.map((h) => h.id)).toEqual(['h1', 'h2']);
    expect(m.state.activity['2026-01-05']).toEqual({ words: ['a', 'b'], answers: 5, correct: 4, xp: 50 });
    expect(m.stats).toMatchObject({ added: 1, updated: 1, historyAdded: 1, daysAdded: 1 });
  });
  it('matches by normalized English when ids differ', () => {
    const current = defaultState([word('House', 'dom', { id: 'x1', box: 2 })]);
    const other = defaultState([word('house ', 'dom', { id: 'x2', box: 4 })]);
    const m = mergeState(current, createSnapshot(other), {});
    expect(m.state.words).toHaveLength(1);
    expect(m.state.words[0]).toMatchObject({ id: 'x1', box: 4 });
  });
  it('merging the same snapshot twice changes nothing more (duplicate handling)', () => {
    const current = sampleState();
    const snap = createSnapshot({ ...sampleState(), xp: 10 });
    const once = mergeState(current, snap, {}).state;
    const twice = mergeState(once, snap, {});
    expect(twice.state).toEqual(once);
    expect(twice.stats.added).toBe(0);
    const self = mergeState(current, createSnapshot(current), {});
    expect(self.state).toEqual(current);
  });
  it('lists translation conflicts and never changes them silently', () => {
    const current = defaultState([word('tree', 'drzewo', { id: 't' })]);
    const other = defaultState([word('tree', 'choinka', { id: 't' })]);
    const snap = createSnapshot(other);
    const m = mergeState(current, snap, {});
    expect(m.conflicts).toHaveLength(1);
    expect(m.unresolved).toHaveLength(1);
    expect(m.state.words[0].pl).toBe('drzewo');
    const key = conflictKey('t', { en: 'tree', pl: 'choinka' });
    const resolved = mergeState(current, snap, { [key]: 'incoming' });
    expect(resolved.state.words[0].pl).toBe('choinka');
    expect(resolved.unresolved).toHaveLength(0);
    expect(resolved.state.reviewDecisions[0]).toMatchObject({ key, choice: 'incoming' });
    // a remembered decision applies again on the next merge
    const again = mergeState({ ...current, reviewDecisions: resolved.state.reviewDecisions }, snap, {});
    expect(again.state.words[0].pl).toBe('choinka');
  });
});

describe('backup status and reminders', () => {
  const day = { words: ['a'], answers: 1, correct: 1, xp: 1 };
  it('never backed up', () => {
    expect(backupStatus({}, {}, new Date(2026, 0, 1)).kind).toBe('never');
  });
  it('14-day warning uses calendar days', () => {
    const last = new Date(2026, 0, 1, 23, 0).toISOString();
    expect(backupStatus({ lastBackupAt: last }, {}, new Date(2026, 0, 15, 1)).kind).toBe('ok');
    expect(backupStatus({ lastBackupAt: last }, {}, new Date(2026, 0, 16, 0, 30)).kind).toBe('stale');
  });
  it('gentle reminder after every 7 additional study days', () => {
    const last = new Date(2026, 0, 1, 12).toISOString();
    const act: Record<string, typeof day> = { '2026-01-01': day };
    for (let d = 2; d <= 7; d++) act[`2026-01-0${d}`] = day;
    let s = backupStatus({ lastBackupAt: last }, act, new Date(2026, 0, 8));
    expect(s.studyDaysSince).toBe(6);
    expect(s.gentleReminder).toBe(false);
    act['2026-01-08'] = day;
    s = backupStatus({ lastBackupAt: last }, act, new Date(2026, 0, 8));
    expect(s.studyDaysSince).toBe(7);
    expect(s.gentleReminder).toBe(true);
    // dismissed for bucket 1, comes back at 14
    expect(backupStatus({ lastBackupAt: last, dismissedReminderBucket: 1 }, act, new Date(2026, 0, 8)).gentleReminder).toBe(false);
    for (let d = 9; d <= 15; d++) act[`2026-01-${String(d).padStart(2, '0')}`] = day;
    expect(backupStatus({ lastBackupAt: last, dismissedReminderBucket: 1 }, act, new Date(2026, 0, 15)).gentleReminder).toBe(true);
  });
  it('markBackedUp resets reminders', () => {
    const m = markBackedUp({ dismissedReminderBucket: 3 }, new Date(2026, 0, 1));
    expect(m.dismissedReminderBucket).toBe(0);
    expect(m.lastBackupAt).toBeDefined();
  });
});
