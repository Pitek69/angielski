import { describe, expect, it } from 'vitest';
import { adaptiveStep, initAdaptive } from '../adaptive';

describe('adaptive difficulty', () => {
  it('goes up after 5 consecutive correct and resets counters', () => {
    let s = initAdaptive('medium');
    for (let i = 0; i < 4; i++) {
      const r = adaptiveStep(s, 'correct');
      expect(r.changed).toBeNull();
      s = r.state;
    }
    const r = adaptiveStep(s, 'correct');
    expect(r.changed).toBe('up');
    expect(r.state).toEqual({ level: 'hard', correctRun: 0, mistakes: 0 });
  });
  it('a mistake breaks the correct run', () => {
    let s = initAdaptive('easy');
    for (let i = 0; i < 4; i++) s = adaptiveStep(s, 'correct').state;
    s = adaptiveStep(s, 'incorrect').state;
    for (let i = 0; i < 4; i++) s = adaptiveStep(s, 'correct').state;
    expect(s.level).toBe('easy');
  });
  it('goes down after 2 mistakes and resets', () => {
    let s = initAdaptive('hard');
    s = adaptiveStep(s, 'incorrect').state;
    const r = adaptiveStep(s, 'incorrect');
    expect(r.changed).toBe('down');
    expect(r.state).toEqual({ level: 'medium', correctRun: 0, mistakes: 0 });
  });
  it('stays within bounds', () => {
    let s = initAdaptive('easy');
    s = adaptiveStep(adaptiveStep(s, 'incorrect').state, 'incorrect').state;
    expect(s.level).toBe('easy');
    let h = initAdaptive('hard');
    for (let i = 0; i < 6; i++) h = adaptiveStep(h, 'correct').state;
    expect(h.level).toBe('hard');
  });
});
