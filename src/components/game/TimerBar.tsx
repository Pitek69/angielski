import { useEffect, useRef, useState } from 'react';

/** Progress bar counting down; changes color as time runs out; fires onTimeout once per question. */
export function TimerBar({ startedAt, limitMs, onTimeout, paused }: { startedAt: number; limitMs: number; onTimeout: () => void; paused?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef(false);
  const cb = useRef(onTimeout);
  cb.current = onTimeout;

  useEffect(() => {
    fired.current = false;
  }, [startedAt]);

  useEffect(() => {
    if (paused) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (!fired.current && t - startedAt >= limitMs) {
        fired.current = true;
        cb.current();
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [startedAt, limitMs, paused]);

  const remaining = Math.max(0, limitMs - (now - startedAt));
  const fraction = remaining / limitMs;
  const color = fraction > 0.5 ? 'bg-primary' : fraction > 0.25 ? 'bg-accent-strong' : 'bg-danger';
  const secs = Math.ceil(remaining / 1000);
  return (
    <div className="flex items-center gap-3">
      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-surface-2" role="timer" aria-label={`Pozostało ${secs} s`}>
        <div className={`h-full rounded-full ${color} transition-[width] duration-100 ease-linear`} style={{ width: `${fraction * 100}%` }} />
      </div>
      <span className={`w-10 text-right text-sm tabular-nums ${fraction <= 0.25 ? 'font-bold text-danger' : 'text-muted'}`} aria-hidden>
        {secs} s
      </span>
    </div>
  );
}
