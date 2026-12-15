// Tiny WebAudio beeps (no assets). Silent failure when unsupported.
type Kind = 'correct' | 'almost' | 'wrong' | 'streak';

let ctx: AudioContext | null = null;

function context(): AudioContext | null {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx ??= new Ctor();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

const PATTERNS: Record<Kind, [number, number][]> = {
  correct: [[660, 0.08], [880, 0.12]],
  almost: [[600, 0.1], [600, 0.1]],
  wrong: [[220, 0.18]],
  streak: [[660, 0.07], [880, 0.07], [1100, 0.14]],
};

export function beep(kind: Kind): void {
  const ac = context();
  if (!ac) return;
  try {
    let t = ac.currentTime;
    for (const [freq, dur] of PATTERNS[kind]) {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = kind === 'wrong' ? 'triangle' : 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.12, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain).connect(ac.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
      t += dur;
    }
  } catch {
    // ignore
  }
}
