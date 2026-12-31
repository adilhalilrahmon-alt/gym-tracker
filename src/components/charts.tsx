// Touch readouts and hatched bars for the charts, drawn after Evil Charts (MIT, © 2026 Gurbinder).
// Only the look is taken: its Recharts dependency would double the size of this app.
import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from 'react';

/** Follow a finger or mouse across a chart. `pick` gets the position as a 0–1 share of the width. */
export function useScrub(pick: (share: number) => number | null) {
  const [at, setAt] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // Where a finger came down. Nothing shows until it goes sideways or lifts, so scrolling past stays quiet.
  const start = useRef<{ x: number; on: boolean } | null>(null);
  const read = (e: PointerEvent) => {
    window.clearTimeout(timer.current);
    const r = box.current!.getBoundingClientRect();
    if (r.width) setAt(pick((e.clientX - r.left) / r.width));
  };
  const clear = () => { window.clearTimeout(timer.current); start.current = null; setAt(null); };
  return {
    at,
    bind: {
      ref: box,
      onPointerDown: (e: PointerEvent) => { if (e.pointerType === 'mouse') read(e); else start.current = { x: e.clientX, on: false }; },
      onPointerMove: (e: PointerEvent) => {
        if (e.pointerType === 'mouse') { read(e); return; }
        const s = start.current;
        if (s && Math.abs(e.clientX - s.x) > 4) s.on = true;
        if (s?.on) read(e);
      },
      // After a touch the readout stays a moment, so it can be read once the finger is out of the way.
      onPointerUp: (e: PointerEvent) => { if (e.pointerType === 'mouse' || !start.current) return; start.current = null; read(e); timer.current = window.setTimeout(() => setAt(null), 2200); },
      onPointerCancel: clear,
      onPointerLeave: (e: PointerEvent) => { if (e.pointerType === 'mouse') clear(); },
    },
  };
}

/** Frosted readout above a chart. `share` is where it points, 0–1 across the chart. */
export function Tip({ share, title, rows }: { share: number; title: string; rows: { color: string; name?: string; value: ReactNode }[] }) {
  const side = share < 0.24 ? 'l' : share > 0.76 ? 'r' : 'c';
  return (
    <div className={`tip ${side}`} style={{ left: `${share * 100}%` }} role="status">
      <strong>{title}</strong>
      {rows.map((r, i) => <span key={i}><i style={{ background: r.color }} />{r.name && <em>{r.name}</em>}<b>{r.value}</b></span>)}
    </div>
  );
}

export interface Bar { y: number; title: string; value: string; tick?: string }

/**
 * Hatched bars. The touched bar turns solid. `open` marks the last bar as still in progress
 * (this week), drawn as an outline.
 */
export function BarChart({ bars, color, height = 130, label, yFmt = (v) => String(Math.round(v)), open }: { bars: Bar[]; color: string; height?: number; label: string; yFmt?: (v: number) => string; open?: boolean }) {
  const id = useId().replace(/:/g, '');
  const W = 320, H = height + 14, pad = { l: 36, r: 6, t: 10, b: 24 };
  const slot = (W - pad.l - pad.r) / Math.max(1, bars.length), w = Math.min(26, slot * 0.68);
  const { at, bind } = useScrub((s) => { const i = Math.floor((s * W - pad.l) / slot); return bars.length ? Math.min(bars.length - 1, Math.max(0, i)) : null; });
  const top = Math.max(1, ...bars.map((b) => b.y));
  const sy = (v: number) => pad.t + (1 - v / top) * (H - pad.t - pad.b);
  const cx = (i: number) => pad.l + slot * (i + 0.5);
  const hit = at != null ? bars[at] : undefined;
  return (
    <div className="chart" {...bind}>
      <svg role="img" aria-label={`${label}: ${bars.map((b) => `${b.title}, ${b.value}`).join('; ')}`} viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', overflow: 'visible' }}>
        <defs>
          <pattern id={`h${id}`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width="5" height="5" fill={color} fillOpacity=".3" /><rect width="1.5" height="5" fill={color} /></pattern>
          <pattern id={`o${id}`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width="1" height="5" fill={color} fillOpacity=".7" /></pattern>
        </defs>
        {[0, top / 2, top].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={sy(v)} y2={sy(v)} stroke="rgba(214,240,235,.14)" strokeDasharray="2 4" />
            <text x={pad.l - 6} y={sy(v) + 4} textAnchor="end" fontSize="11.5" fill="#A8C5C2">{yFmt(v)}</text>
          </g>
        ))}
        {bars.map((b, i) => {
          const h = Math.max(b.y > 0 ? 3 : 0, sy(0) - sy(b.y)), last = open && i === bars.length - 1;
          return (
            <g key={i} opacity={at == null || at === i ? 1 : 0.45}>
              {h > 0 && <rect x={cx(i) - w / 2} y={sy(0) - h} width={w} height={h} rx={Math.min(5, h / 2)} fill={at === i ? color : `url(#${last ? 'o' : 'h'}${id})`} stroke={last ? color : 'none'} strokeWidth="1.2" strokeDasharray="3 3" />}
              {b.tick && <text x={cx(i)} y={H - 6} textAnchor="middle" fontSize="11.5" fill="#A8C5C2">{b.tick}</text>}
            </g>
          );
        })}
      </svg>
      {hit && <Tip share={cx(at!) / W} title={hit.title} rows={[{ color, value: hit.value }]} />}
    </div>
  );
}
