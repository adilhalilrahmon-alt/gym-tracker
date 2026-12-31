import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Tip, useScrub } from './charts';
import { calm } from './motion';

const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export const Icon = {
  home: <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" {...P}><path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" /></svg>,
  progress: <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" {...P}><path d="M4 19l5-6 4 3 7-9" /></svg>,
  streak: <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" {...P}><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>,
  me: <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" {...P}><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></svg>,
  plus: <svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#2A1606" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>,
  back: <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" {...P} strokeWidth={2.4}><path d="M15 5l-7 7 7 7" /></svg>,
  star: <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" {...P} stroke="#FFB547"><path d="M12 3l1.9 5.8H20l-4.9 3.6 1.9 5.8-5-3.6-5 3.6 1.9-5.8L4 8.8h6.1z" /></svg>,
  pin: (on: boolean) => <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" {...P} fill={on ? '#FFB547' : 'none'} stroke={on ? '#FFB547' : 'currentColor'}><path d="M12 3l1.9 5.8H20l-4.9 3.6 1.9 5.8-5-3.6-5 3.6 1.9-5.8L4 8.8h6.1z" /></svg>,
  gear: <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>,
  dot: <svg aria-hidden="true" width="8" height="8" viewBox="0 0 8 8"><circle cx="4" cy="4" r="4" fill="#FF6B5E" /></svg>,
};

/**
 * Bottom sheet. Drawn on <body> so it sits above the tab bar wherever it's opened from.
 * Slides in and out, and its header can be pulled down to dismiss it (Transitions.dev, "Drawer sheet").
 * Pass children as a function to get a close() that slides out first.
 */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode | ((close: () => void) => ReactNode) }) {
  const [out, setOut] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; t: number; d: number } | null>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const close = () => {
    if (timer.current) return;
    if (calm()) { onClose(); return; }
    setOut(true);
    timer.current = window.setTimeout(onClose, 240);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button') || out) return;
    drag.current = { y: e.clientY, t: performance.now(), d: 0 };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    panel.current?.classList.add('held');
  };
  const move = (e: PointerEvent) => {
    if (!drag.current || !panel.current) return;
    const d = e.clientY - drag.current.y;
    drag.current.d = d < 0 ? d * 0.2 : d;
    panel.current.style.translate = `0 ${drag.current.d}px`;
  };
  const up = () => {
    const g = drag.current, p = panel.current;
    if (!g || !p) return;
    drag.current = null;
    p.classList.remove('held');
    p.style.translate = '';
    if (g.d > p.offsetHeight * 0.3 || g.d / Math.max(1, performance.now() - g.t) > 0.6) close();
  };
  return createPortal(
    <div className={`sheet-bg${out ? ' out' : ''}`} onClick={close}>
      <div className="sheet" ref={panel} role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <span className="sheet-grip" aria-hidden="true" />
          <div className="between">
            <h2>{title}</h2>
            <button className="btn ghost" style={{ height: 40 }} onClick={close}>Close</button>
          </div>
        </div>
        {typeof children === 'function' ? children(close) : children}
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
    <svg role="img" aria-label={`${value} of ${target} workouts this week`} width="72" height="72" viewBox="0 0 80 80">
      <defs>
        <linearGradient id={`rg${id}`} x1="0" y1="0" x2="1" y2="1">
          {done ? <><stop offset="0" stopColor="#7BEADC" /><stop offset="1" stopColor="#36D6C3" /></> : <><stop offset="0" stopColor="#FFC56B" /><stop offset="1" stopColor="#FF6B5E" /></>}
        </linearGradient>
      </defs>
      <circle cx="40" cy="40" r="32" fill="none" stroke="rgba(255,255,255,.09)" strokeWidth="7" />
      {value > 0 && <circle cx="40" cy="40" r="32" fill="none" stroke={`url(#rg${id})`} strokeWidth="7" strokeLinecap="round" style={{ transition: 'stroke-dasharray .6s cubic-bezier(.22, 1, .36, 1)' }} strokeDasharray={`${frac * c} ${c}`} transform="rotate(-90 40 40)" />}
      <text x="40" y="47" textAnchor="middle" fontFamily="Manrope, sans-serif" fontSize="20" fontWeight="600" letterSpacing="-.5" fill="#F5F3EF">{value}/{target}</text>
    </svg>
  );
}

export interface Series { values: { x: number; y: number }[]; color: string; dots?: boolean; width?: number; /** Shown in the touch readout. */ name?: string }

/** Day number (days since 1970, as the charts use) → "Nov 11". */
export const dayLabel = (x: number) => new Date(x * 864e5).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** Gentle curve through the points (monotone in x, so it never loops back). */
function smooth(p: { x: number; y: number }[]) {
  if (p.length < 3) return p.map((q, i) => `${i ? 'L' : 'M'}${q.x},${q.y}`).join(' ');
  let d = `M${p[0].x},${p[0].y}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], e = p[Math.min(p.length - 1, i + 2)];
    const t = 0.18;
    const c1x = b.x + (c.x - a.x) * t, c1y = b.y + (c.y - a.y) * t;
    const c2x = c.x - (e.x - b.x) * t, c2y = c.y - (e.y - b.y) * t;
    d += ` C${Math.min(Math.max(c1x, b.x), c.x)},${c1y} ${Math.max(Math.min(c2x, c.x), b.x)},${c2y} ${c.x},${c.y}`;
  }
  return d;
}

/** Tiny trend line for list rows. */
export function Spark({ values, color = '#FFB547' }: { values: number[]; color?: string }) {
  if (values.length < 2) return <svg width="64" height="24" aria-hidden="true" />;
  const lo = Math.min(...values), hi = Math.max(...values), span = hi - lo || 1;
  const pts = values.map((v, i) => ({ x: 2 + (i / (values.length - 1)) * 58, y: 21 - ((v - lo) / span) * 18 }));
  const end = pts[pts.length - 1];
  return <svg width="64" height="24" viewBox="0 0 64 24" aria-hidden="true"><path d={smooth(pts)} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /><circle cx={end.x} cy={end.y} r="2.2" fill={color} /></svg>;
}

/**
 * Small line chart; x values are day numbers. Pass xLabel to print dates under the chart.
 * Slide a finger across it to read any point; tipX and tipY word the readout.
 * goalEdge: keep the axis fitted to the data and show an off-chart goal as a label at the edge.
 */
export function LineChart({ series, goal, goalEdge, goalLabel, height = 140, label, xLabel, yFmt = (v) => String(Math.round(v)), tipX, tipY, zero }: { series: Series[]; goal?: number; goalEdge?: boolean; goalLabel?: string; height?: number; label: string; xLabel?: (x: number) => string; yFmt?: (v: number) => string; tipX?: (x: number) => string; tipY?: (v: number) => string; zero?: boolean }) {
  const W = 320, H = height + (xLabel ? 14 : 0), pad = { l: 34, r: 12, t: 10, b: xLabel ? 32 : 18 };
  const all = series.flatMap((s) => s.values);
  const uid = useId().replace(/:/g, '');
  const title = tipX ?? xLabel;
  const { at, bind } = useScrub((share) => {
    if (!title || all.length < 2) return null;
    const lo = Math.min(...all.map((p) => p.x)), hi = Math.max(...all.map((p) => p.x), lo + 1);
    const x = lo + ((share * W - pad.l) / (W - pad.l - pad.r)) * (hi - lo);
    return all.reduce((a, p) => (Math.abs(p.x - x) < Math.abs(a - x) ? p.x : a), all[0].x);
  });
  if (all.length === 0) return <p className="muted small">No data yet.</p>;
  const ys = all.map((p) => p.y).concat(goal != null && !goalEdge ? [goal] : []).concat(zero ? [0] : []);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (y1 - y0 < 4) { y0 -= 2; y1 += 2; }
  else if (goalEdge) { const padY = (y1 - y0) * 0.08; y0 -= padY; y1 += padY; }
  const goalOff = goal != null && goalEdge ? (goal < y0 ? 'below' : goal > y1 ? 'above' : null) : null;
  const x0 = Math.min(...all.map((p) => p.x)), x1 = Math.max(...all.map((p) => p.x), x0 + 1);
  const sx = (x: number) => pad.l + ((x - x0) / (x1 - x0)) * (W - pad.l - pad.r);
  const sy = (y: number) => pad.t + (1 - (y - y0) / (y1 - y0)) * (H - pad.t - pad.b);
  const base = sy(y0);
  const hits = at == null ? [] : series.flatMap((s) => { const p = s.values.find((v) => v.x === at); return p ? [{ s, y: p.y }] : []; });
  return (
    <div className="chart" {...bind}>
    <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', overflow: 'visible' }}>
      <defs>
        {series.map((s, i) => (
          <linearGradient key={i} id={`lg${uid}${i}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={s.color} stopOpacity=".28" />
            <stop offset="1" stopColor={s.color} stopOpacity="0" />
          </linearGradient>
        ))}
      </defs>
      {[y0, (y0 + y1) / 2, y1].map((v) => (
        <g key={v}>
          <line x1={pad.l} x2={W - pad.r} y1={sy(v)} y2={sy(v)} stroke="rgba(255,255,255,.07)" strokeWidth="1" strokeDasharray="2 4" />
          <text x={pad.l - 6} y={sy(v) + 4} textAnchor="end" fontSize="10" fill="#A7AECB">{yFmt(v)}</text>
        </g>
      ))}
      {xLabel && [...new Set([x0, Math.round((x0 + x1) / 2), x1])].filter((x) => x1 > x0 || x === x0).map((x, i, arr) => (
        <text key={x} x={sx(x)} y={H - 6} textAnchor={arr.length > 1 && i === 0 ? 'start' : i === arr.length - 1 && arr.length > 1 ? 'end' : 'middle'} fontSize="10" fill="#A7AECB">{xLabel(x)}</text>
      ))}
      {goal != null && !goalOff && <line x1={pad.l} x2={W - pad.r} y1={sy(goal)} y2={sy(goal)} stroke="#FFB547" strokeWidth="1.5" strokeDasharray="5 5" />}
      {goalOff && <text x={W - pad.r} y={goalOff === 'below' ? sy(y0) - 5 : sy(y1) + 11} textAnchor="end" fontSize="10" fontWeight="800" fill="#FFB547">{goalLabel ?? `goal ${goal}`} {goalOff === 'below' ? '↓' : '↑'}</text>}
      {zero && y0 < 0 && y1 > 0 && <line x1={pad.l} x2={W - pad.r} y1={sy(0)} y2={sy(0)} stroke="#A7AECB" strokeWidth="1" strokeDasharray="2 4" />}
      {series.map((s, i) => {
        const pts = s.values.map((p) => ({ x: sx(p.x), y: sy(p.y) }));
        const line = s.values.length > 1 && (s.width ?? 2.5) > 0;
        const area = line && series.length === 1 && !zero;
        const end = pts[pts.length - 1];
        return (
          <g key={i}>
            {area && <path d={`${smooth(pts)} L${end.x},${base} L${pts[0].x},${base} Z`} fill={`url(#lg${uid}${i})`} />}
            {line && <path d={smooth(pts)} fill="none" stroke={s.color} strokeWidth={s.width ?? 2.2} strokeLinecap="round" strokeLinejoin="round" />}
            {(s.dots || s.values.length === 1) && pts.map((p, j) => <circle key={j} cx={p.x} cy={p.y} r="2.6" fill={s.color} fillOpacity={line ? 1 : .75} />)}
            {line && end && <><circle cx={end.x} cy={end.y} r="7" fill={s.color} fillOpacity=".18" /><circle cx={end.x} cy={end.y} r="3.4" fill="#F5F3EF" stroke={s.color} strokeWidth="2" /></>}
          </g>
        );
      })}
      {hits.length > 0 && <line x1={sx(at!)} x2={sx(at!)} y1={pad.t} y2={base} stroke="rgba(245,243,239,.45)" strokeWidth="1" strokeDasharray="3 3" />}
      {hits.map(({ s, y }, i) => <circle key={i} cx={sx(at!)} cy={sy(y)} r="4.4" fill={s.color} stroke="#0A1026" strokeWidth="2" />)}
    </svg>
    {hits.length > 0 && title && <Tip share={sx(at!) / W} title={title(at!)} rows={hits.map(({ s, y }) => ({ color: s.color, name: s.name, value: (tipY ?? yFmt)(y) }))} />}
    </div>
  );
}
