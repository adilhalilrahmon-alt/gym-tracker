import { useId, type ReactNode } from 'react';
import { C } from '../lib/theme';
import { createPortal } from 'react-dom';

const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export const Icon = {
  home: <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" {...P}><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" /></svg>,
  progress: <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" {...P}><path d="M4 19l5-6 4 3 7-9" /></svg>,
  streak: <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" {...P}><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>,
  me: <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" {...P}><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></svg>,
  plus: <svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#2A1600" strokeWidth="3" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>,
  back: <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" {...P} strokeWidth={2.4}><path d="M15 5l-7 7 7 7" /></svg>,
  star: <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" {...P} stroke={C.gold} style={{ filter: `drop-shadow(0 0 6px ${C.gold})` }}><path d="M12 3l1.9 5.8H20l-4.9 3.6 1.9 5.8-5-3.6-5 3.6 1.9-5.8L4 8.8h6.1z" /></svg>,
  pin: (on: boolean) => <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" {...P} fill={on ? C.gold : 'none'} stroke={on ? C.gold : 'currentColor'}><path d="M12 3l1.9 5.8H20l-4.9 3.6 1.9 5.8-5-3.6-5 3.6 1.9-5.8L4 8.8h6.1z" /></svg>,
  gear: <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>,
  dot: <svg aria-hidden="true" width="8" height="8" viewBox="0 0 8 8"><circle cx="4" cy="4" r="4" fill={C.magenta} /></svg>,
};

/** Bottom sheet. Drawn on <body> so it sits above the tab bar wherever it's opened from. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return createPortal(
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="between">
          <h2>{title}</h2>
          <button className="btn ghost" style={{ height: 40 }} onClick={onClose}>Close</button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function Ring({ value, target }: { value: number; target: number }) {
  const id = useId().replace(/:/g, '');
  const c = 2 * Math.PI * 32;
  const frac = Math.min(1, value / Math.max(1, target));
  const done = value >= target;
  return (
    <svg role="img" aria-label={`${value} of ${target} workouts this week`} width="76" height="76" viewBox="0 0 80 80" style={{ overflow: 'visible' }}>
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
          {done ? <><stop offset="0" stopColor={C.lime} /><stop offset="1" stopColor={C.cyan} /></> : <><stop offset="0" stopColor={C.cyan} /><stop offset="1" stopColor={C.magenta} /></>}
        </linearGradient>
        <filter id={`${id}f`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      </defs>
      <circle cx="40" cy="40" r="38" fill="none" stroke={C.cyan} strokeOpacity=".25" strokeWidth="1" strokeDasharray="2 4" />
      <circle cx="40" cy="40" r="32" fill="none" stroke="rgba(120,170,255,.12)" strokeWidth="8" />
      {value > 0 && <circle className="ring-arc" cx="40" cy="40" r="32" fill="none" stroke={`url(#${id}g)`} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${frac * c} ${c}`} transform="rotate(-90 40 40)" filter={`url(#${id}f)`} />}
      <text x="40" y="46" textAnchor="middle" fontFamily="Orbitron, sans-serif" fontSize="17" fontWeight="700" fill={C.text}>{value}/{target}</text>
    </svg>
  );
}

export interface Series { values: { x: number; y: number }[]; color: string; dots?: boolean; width?: number }

/** Day number (days since 1970, as the charts use) → "Nov 11". */
export const dayLabel = (x: number) => new Date(x * 864e5).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** Tiny trend line for list rows. */
export function Spark({ values, color = C.cyan }: { values: number[]; color?: string }) {
  if (values.length < 2) return <svg width="64" height="24" aria-hidden="true" />;
  const lo = Math.min(...values), hi = Math.max(...values), span = hi - lo || 1;
  const pts = values.map((v, i) => [2 + (i / (values.length - 1)) * 60, 21 - ((v - lo) / span) * 18]);
  const last = pts[pts.length - 1];
  return (
    <svg width="64" height="24" viewBox="0 0 64 24" aria-hidden="true" style={{ overflow: 'visible' }}>
      <polyline fill="none" stroke={color} strokeOpacity=".35" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" points={pts.map((p) => p.join(',')).join(' ')} />
      <polyline fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" points={pts.map((p) => p.join(',')).join(' ')} />
      <circle cx={last[0]} cy={last[1]} r="2.4" fill="#fff" />
    </svg>
  );
}

/**
 * Small line chart; x values are day numbers. Pass xLabel to print dates under the chart.
 * goalEdge: keep the axis fitted to the data and show an off-chart goal as a label at the edge.
 */
export function LineChart({ series, goal, goalEdge, goalLabel, height = 140, label, xLabel, yFmt = (v) => String(Math.round(v)), zero }: { series: Series[]; goal?: number; goalEdge?: boolean; goalLabel?: string; height?: number; label: string; xLabel?: (x: number) => string; yFmt?: (v: number) => string; zero?: boolean }) {
  const id = useId().replace(/:/g, '');
  const W = 320, H = height + (xLabel ? 14 : 0), pad = { l: 34, r: 12, t: 10, b: xLabel ? 32 : 18 };
  const all = series.flatMap((s) => s.values);
  if (all.length === 0) return <p className="muted small">No data yet.</p>;
  const ys = all.map((p) => p.y).concat(goal != null && !goalEdge ? [goal] : []).concat(zero ? [0] : []);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (y1 - y0 < 4) { y0 -= 2; y1 += 2; }
  else if (goalEdge) { const padY = (y1 - y0) * 0.08; y0 -= padY; y1 += padY; }
  const goalOff = goal != null && goalEdge ? (goal < y0 ? 'below' : goal > y1 ? 'above' : null) : null;
  const x0 = Math.min(...all.map((p) => p.x)), x1 = Math.max(...all.map((p) => p.x), x0 + 1);
  const sx = (x: number) => pad.l + ((x - x0) / (x1 - x0)) * (W - pad.l - pad.r);
  const sy = (y: number) => pad.t + (1 - (y - y0) / (y1 - y0)) * (H - pad.t - pad.b);
  const base = H - pad.b;
  const tick = { fontSize: 9.5, fill: C.muted, fontFamily: 'JetBrains Mono, monospace' };
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', overflow: 'visible' }}>
      <defs>
        <filter id={`${id}glow`} x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation="2.6" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        {series.map((s, i) => (
          <linearGradient key={i} id={`${id}a${i}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={s.color} stopOpacity=".32" /><stop offset="1" stopColor={s.color} stopOpacity="0" /></linearGradient>
        ))}
      </defs>
      {[y0, (y0 + y1) / 2, y1].map((v) => (
        <g key={v}>
          <line x1={pad.l} x2={W - pad.r} y1={sy(v)} y2={sy(v)} stroke={C.cyan} strokeOpacity=".12" strokeWidth="1" strokeDasharray="2 5" />
          <text x={pad.l - 6} y={sy(v) + 3.5} textAnchor="end" {...tick}>{yFmt(v)}</text>
        </g>
      ))}
      {xLabel && [...new Set([x0, Math.round((x0 + x1) / 2), x1])].filter((x) => x1 > x0 || x === x0).map((x, i, arr) => (
        <text key={x} x={sx(x)} y={H - 6} textAnchor={arr.length > 1 && i === 0 ? 'start' : i === arr.length - 1 && arr.length > 1 ? 'end' : 'middle'} {...tick}>{xLabel(x)}</text>
      ))}
      {goal != null && !goalOff && <line x1={pad.l} x2={W - pad.r} y1={sy(goal)} y2={sy(goal)} stroke={C.gold} strokeWidth="1.5" strokeDasharray="5 5" filter={`url(#${id}glow)`} />}
      {goalOff && <text x={W - pad.r} y={goalOff === 'below' ? sy(y0) - 5 : sy(y1) + 11} textAnchor="end" fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace" fill={C.gold}>{goalLabel ?? `goal ${goal}`} {goalOff === 'below' ? '↓' : '↑'}</text>}
      {zero && y0 < 0 && y1 > 0 && <line x1={pad.l} x2={W - pad.r} y1={sy(0)} y2={sy(0)} stroke={C.muted} strokeWidth="1" strokeDasharray="2 4" />}
      {series.map((s, i) => {
        const line = s.values.length > 1 && (s.width ?? 2.5) > 0;
        const d = s.values.map((p, j) => `${j ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
        const last = s.values[s.values.length - 1];
        return (
          <g key={i}>
            {line && !zero && <path className="chart-area" d={`${d} L${sx(last.x).toFixed(1)},${base} L${sx(s.values[0].x).toFixed(1)},${base} Z`} fill={`url(#${id}a${i})`} />}
            {line && <path className="chart-line" pathLength={1} d={d} fill="none" stroke={s.color} strokeWidth={s.width ?? 2.5} strokeLinecap="round" strokeLinejoin="round" filter={`url(#${id}glow)`} />}
            {(s.dots || s.values.length === 1) && s.values.map((p, j) => <circle className="chart-dot" key={j} cx={sx(p.x)} cy={sy(p.y)} r="2.6" fill={s.color} fillOpacity={line ? 1 : 0.75} />)}
            {line && (
              <g>
                <circle className="live-dot" cx={sx(last.x)} cy={sy(last.y)} r="3" fill={s.color} />
                <circle cx={sx(last.x)} cy={sy(last.y)} r="3.2" fill="#fff" stroke={s.color} strokeWidth="1.5" />
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}
