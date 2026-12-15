// Plain-SVG charts using semantic tokens. Single-series forms: no legend, selective direct labels,
// recessive grid, hover tooltip per mark, and a table view for accessibility.
import { useState } from 'react';
import type { AccuracyPoint, HeatCell } from '../lib/stats';
import { heatLevel } from '../lib/stats';
import { formatDate, formatDateShort, countWords } from '../lib/dates';

interface Tip {
  x: number | string;
  y: number;
  text: string;
}

function Tooltip({ tip }: { tip: Tip | null }) {
  if (!tip) return null;
  return (
    <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg border border-border bg-surface px-2 py-1 text-xs whitespace-nowrap text-fg shadow" style={{ left: tip.x, top: tip.y - 6 }}>
      {tip.text}
    </div>
  );
}

export function BoxBarChart({ counts }: { counts: number[] }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const W = 420;
  const H = 200;
  const pad = { l: 8, r: 8, t: 22, b: 28 };
  const max = Math.max(1, ...counts);
  const bw = (W - pad.l - pad.r) / counts.length;
  const barW = Math.min(56, bw - 10);
  const plotH = H - pad.t - pad.b;
  return (
    <div className="relative" onMouseLeave={() => setTip(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Słówka w pudełkach: ${counts.map((c, i) => `pudełko ${i + 1}: ${c}`).join(', ')}`}>
        <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} stroke="var(--border)" strokeWidth={1} />
        {counts.map((c, i) => {
          const h = (c / max) * plotH;
          const x = pad.l + i * bw + (bw - barW) / 2;
          const y = H - pad.b - h;
          const r = Math.min(4, h / 2);
          const path = h > 0 ? `M${x},${H - pad.b} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${H - pad.b} Z` : '';
          return (
            <g key={i}>
              {path && <path d={path} fill="var(--chart-1)" />}
              <text x={x + barW / 2} y={y - 6} textAnchor="middle" fontSize={12} fill="var(--fg)" className="tabular-nums">
                {c}
              </text>
              <text x={x + barW / 2} y={H - 9} textAnchor="middle" fontSize={11} fill="var(--muted)">
                Pudełko {i + 1}
              </text>
              <rect
                x={pad.l + i * bw}
                y={pad.t - 10}
                width={bw}
                height={plotH + 10}
                fill="transparent"
                onMouseMove={(e) => {
                  const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                  setTip({ x: ((x + barW / 2) / W) * box.width, y: (y / H) * box.height, text: `Pudełko ${i + 1}: ${countWords(c)}` });
                }}
              />
            </g>
          );
        })}
      </svg>
      <Tooltip tip={tip} />
    </div>
  );
}

export function AccuracyLineChart({ points }: { points: AccuracyPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 560;
  const H = 220;
  const pad = { l: 40, r: 12, t: 14, b: 28 };
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;
  const n = points.length;
  const xAt = (i: number) => pad.l + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const yAt = (v: number) => pad.t + (1 - v) * plotH;
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${xAt(i)},${yAt(p.accuracy)}`).join(' ');
  const labelIdx = new Set([0, n - 1, Math.floor((n - 1) / 2)]);
  const hp = hover !== null ? points[hover] : null;
  return (
    <div
      className="relative"
      onMouseLeave={() => setHover(null)}
      onMouseMove={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - box.left) / box.width) * W;
        let best = 0;
        for (let i = 1; i < n; i++) if (Math.abs(xAt(i) - x) < Math.abs(xAt(best) - x)) best = i;
        setHover(best);
      }}
    >
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Skuteczność w kolejnych dniach nauki">
        {[0, 0.5, 1].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={yAt(v)} y2={yAt(v)} stroke="var(--border)" strokeWidth={1} strokeDasharray={v === 0 ? undefined : '3 4'} />
            <text x={pad.l - 6} y={yAt(v) + 4} textAnchor="end" fontSize={11} fill="var(--muted)">
              {v * 100}%
            </text>
          </g>
        ))}
        {points.map((p, i) =>
          labelIdx.has(i) ? (
            <text key={p.date} x={xAt(i)} y={H - 8} textAnchor={i === 0 && n > 1 ? 'start' : i === n - 1 && n > 1 ? 'end' : 'middle'} fontSize={11} fill="var(--muted)">
              {formatDateShort(p.date)}
            </text>
          ) : null,
        )}
        {hover !== null && <line x1={xAt(hover)} x2={xAt(hover)} y1={pad.t} y2={H - pad.b} stroke="var(--muted)" strokeWidth={1} />}
        <path d={d} fill="none" stroke="var(--chart-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => (
          <circle key={p.date} cx={xAt(i)} cy={yAt(p.accuracy)} r={hover === i ? 5 : n > 20 ? 0 : 4} fill="var(--chart-1)" stroke="var(--surface)" strokeWidth={2} />
        ))}
      </svg>
      {hp && hover !== null && (
        <Tooltip tip={{ x: `${(xAt(hover) / W) * 100}%`, y: 0, text: `${formatDate(hp.date)}: ${Math.round(hp.accuracy * 100)}% (${hp.questions} odp.)` }} />
      )}
    </div>
  );
}

const DAY_LABELS = ['Pn', '', 'Śr', '', 'Pt', '', 'Nd'];

export function ActivityHeatmap({ weeks }: { weeks: HeatCell[][] }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const cell = 14;
  const gap = 3;
  const left = 22;
  const top = 16;
  const W = left + weeks.length * (cell + gap);
  const H = top + 7 * (cell + gap);
  return (
    <div className="relative overflow-x-auto" onMouseLeave={() => setTip(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="max-w-none" role="img" aria-label="Kalendarz aktywności: liczba odpowiedzi w poszczególnych dniach">
        {DAY_LABELS.map((l, i) => (
          <text key={i} x={0} y={top + i * (cell + gap) + 11} fontSize={9} fill="var(--muted)">
            {l}
          </text>
        ))}
        {weeks.map((col, w) =>
          col.map((c, d) => {
            const x = left + w * (cell + gap);
            const y = top + d * (cell + gap);
            const showMonth = d === 0 && c.date.endsWith('-01') ? true : d === 0 && Number(c.date.slice(8)) <= 7;
            return (
              <g key={c.date}>
                {showMonth && (
                  <text x={x} y={10} fontSize={9} fill="var(--muted)">
                    {new Intl.DateTimeFormat('pl-PL', { month: 'short' }).format(new Date(c.date + 'T12:00:00'))}
                  </text>
                )}
                {!c.future && (
                  <rect
                    x={x}
                    y={y}
                    width={cell}
                    height={cell}
                    rx={3}
                    fill={`var(--heat-${heatLevel(c.answers)})`}
                    onMouseMove={() => setTip({ x: x + cell / 2, y, text: `${formatDate(c.date)}: ${c.answers} odp., ${countWords(c.words)}` })}
                  />
                )}
              </g>
            );
          }),
        )}
      </svg>
      <Tooltip tip={tip} />
      <div className="mt-2 flex items-center gap-1 text-xs text-muted">
        <span>mniej</span>
        {[0, 1, 2, 3, 4].map((l) => (
          <span key={l} className="inline-block h-3 w-3 rounded-sm" style={{ background: `var(--heat-${l})` }} />
        ))}
        <span>więcej odpowiedzi</span>
      </div>
    </div>
  );
}
