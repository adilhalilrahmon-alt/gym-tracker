import { useMemo, useRef, useState, type PointerEvent } from 'react';
import type { Workout } from '../lib/store';
import { durationMin, parseDate, sessionsByDay, type HeatCell } from '../lib/stats';

export const HEAT = ['#0C2A32', '#2C8C86', '#62DBC0'];

/**
 * Six months of days. Slide a finger over the squares to read a day.
 * Month labels, fluid squares and the readout are adapted from beUI's Heat Calendar (MIT, © 2026 Saurabh Chauhan).
 */
export function HeatMap({ cells, workouts }: { cells: HeatCell[]; workouts: Workout[] }) {
  const [day, setDay] = useState<string | null>(null);
  const byDay = useMemo(() => sessionsByDay(workouts), [workouts]);
  const weeks = cells.length / 7;
  // A label sits on the first full week of each month, with room for the next one.
  const months: { w: number; t: string }[] = [];
  for (let w = 0; w < weeks; w++) {
    const d = parseDate(cells[w * 7].date);
    if (d.getDate() <= 7 && w < weeks - 1) months.push({ w, t: d.toLocaleDateString('en-CA', { month: 'short' }).replace('.', '') });
  }
  const from = useRef<number | null>(null);
  const read = (e: PointerEvent) => {
    // Scrolling past with a finger picks nothing; a tap or a sideways slide does.
    if (e.pointerType !== 'mouse') {
      if (e.type === 'pointerdown') { from.current = e.clientX; return; }
      if (from.current == null || (e.type === 'pointermove' && Math.abs(e.clientX - from.current) < 5)) return;
      if (e.type === 'pointerup') from.current = null;
    }
    const d = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-day]')?.dataset.day;
    if (d) setDay(d);
  };
  const done = day ? byDay.get(day) ?? [] : [];
  return (
    <div className="col" style={{ gap: 8 }}>
      <div className={`heat${day ? ' picked' : ''}`} role="img" aria-label="Heat map of workouts over the last 26 weeks" style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }} onPointerDown={read} onPointerMove={read} onPointerUp={read} onPointerCancel={() => { from.current = null; }}>
        {months.map((m) => <em key={m.w} style={{ gridColumn: `${m.w + 1} / span 3` }}>{m.t}</em>)}
        {cells.map((c, i) => c.level < 0 ? null : (
          <span key={c.date} data-day={c.date} className={day === c.date ? 'on' : undefined} style={{ gridColumn: Math.floor(i / 7) + 1, gridRow: (i % 7) + 2 }}><i style={{ background: HEAT[c.level] }} /></span>
        ))}
      </div>
      <span className="small" role="status">
        {day
          ? <><strong>{parseDate(day).toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric' })}</strong> <span className="muted">· {done.length ? done.map((w) => `${w.label ?? 'Workout'}, ${durationMin(w)} min`).join(' · ') : 'Rest day'}</span></>
          : <span className="muted">Slide over the squares to see a day.</span>}
      </span>
    </div>
  );
}
