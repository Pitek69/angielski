import { describe, expect, it } from 'vitest';
import { STORAGE_KEY } from '../config';
import { defaultState } from '../schema';
import { loadState, memoryStore, saveState } from '../storage';
import { word } from './helpers';

const seed = () => [word('house', 'dom', { id: 's1' })];

describe('storage', () => {
  it('seeds only on empty storage', () => {
    const store = memoryStore();
    const first = loadState(seed, store);
    expect(first.status).toBe('fresh');
    expect(first.state.words).toHaveLength(1);
    const s = { ...first.state, words: [] };
    saveState(s, store);
    const second = loadState(seed, store);
    expect(second.status).toBe('loaded');
    expect(second.state.words).toHaveLength(0);
  });
  it('round trips state with schema version', () => {
    const store = memoryStore();
    const s = defaultState([word('a', 'b', { id: 'x', box: 3, attempts: 2, correct: 1 })]);
    s.xp = 77;
    expect(saveState(s, store)).toBe(true);
    expect(JSON.parse(store.getItem(STORAGE_KEY)!).schemaVersion).toBe(1);
    expect(loadState(seed, store).state).toEqual(s);
  });
  it('falls back safely on corrupted JSON and preserves it', () => {
    const store = memoryStore();
    store.setItem(STORAGE_KEY, '{broken');
    const r = loadState(seed, store);
    expect(r.status).toBe('reset');
    expect(r.state.words).toHaveLength(1);
    expect(r.message).toMatch(/uszkodzone/);
  });
  it('drops invalid entries but keeps the rest', () => {
    const store = memoryStore();
    store.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 1, words: [{ id: 'ok', en: 'a', pl: 'b', box: 1, attempts: 0, correct: 0 }, { id: 'bad', en: '', pl: 'x' }], xp: 'lots' }));
    const r = loadState(seed, store);
    expect(r.status).toBe('recovered');
    expect(r.state.words.map((w) => w.id)).toEqual(['ok']);
    expect(r.state.xp).toBe(0);
  });
  it('refuses data from a newer schema', () => {
    const store = memoryStore();
    store.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 99, words: [] }));
    expect(loadState(seed, store).status).toBe('reset');
  });
  it('survives a throwing store', () => {
    const throwing = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('quota'); }, removeItem: () => undefined };
    expect(loadState(seed, throwing).status).toBe('reset');
    expect(saveState(defaultState(), throwing)).toBe(false);
  });
});
