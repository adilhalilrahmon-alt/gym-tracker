import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { actions, todayISO, useStore } from '../lib/store';
import { addDays, sevenDayAvg } from '../lib/stats';
import { showW, toLb } from '../lib/units';
import { Sheet } from './ui';
import { Check } from './motion';

const PX = 9; // width of one tenth

/** A ruler you drag under a fixed mark. One tick is 0.1. */
function Ruler({ value, onChange, unit }: { value: number; onChange: (n: number) => void; unit: string }) {
  const drag = useRef<{ x: number; v: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(402);
  useEffect(() => { if (box.current) setW(box.current.clientWidth); }, []);
  const tenths = Math.round(value * 10), half = Math.ceil(w / PX / 2) + 1;
  const ticks = Array.from({ length: half * 2 + 1 }, (_, i) => tenths - half + i);
  const move = (e: PointerEvent) => { const d = drag.current; if (d) onChange(Math.round((d.v - (e.clientX - d.x) / PX / 10) * 10) / 10); };
  const key = (e: KeyboardEvent) => { const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 0.1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -0.1 : 0; if (d) { e.preventDefault(); onChange(Math.round((value + d) * 10) / 10); } };
  return (
    <div ref={box} className="ruler" role="slider" tabIndex={0} aria-label="Weight" aria-valuenow={value} aria-valuetext={`${value} ${unit}`} onKeyDown={key}
      onPointerDown={(e) => { drag.current = { x: e.clientX, v: value }; e.currentTarget.setPointerCapture?.(e.pointerId); }} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
      <svg width="100%" height="92" aria-hidden="true">
        {ticks.map((t) => { const x = w / 2 + (t - tenths) * PX, big = t % 10 === 0, mid = t % 5 === 0; return <g key={t}><line x1={x} x2={x} y1="0" y2={big ? 40 : mid ? 28 : 18} stroke="#A8C5C2" strokeWidth={big ? 2.5 : 1.5} opacity={big ? 1 : 0.6} />{big && <text x={x} y="66" textAnchor="middle" fontFamily="Gabarito, sans-serif" fontWeight="700" fontSize="18" fill="#FBF4E6">{t / 10}</text>}</g>; })}
      </svg>
    </div>
  );
}

export function WeightSheet({ onClose }: { onClose: () => void }) {
  const weighIns = useStore((s) => s.weighIns);
  const u = useStore((s) => s.settings.weightUnit ?? 'lb');
  const last = weighIns[weighIns.length - 1];
  const [date, setDate] = useState(todayISO());
  const [val, setVal] = useState(last ? showW(last.weight, u).toFixed(1) : u === 'kg' ? '75.0' : '165.0');
  const [done, setDone] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const n = parseFloat(val), lb = toLb(n, u), ok = lb > 60 && lb < 500;
  const usual = useMemo(() => { const a = sevenDayAvg(weighIns.filter((w) => w.date < date && w.date >= addDays(date, -10))); return a[a.length - 1]?.avg ?? null; }, [weighIns, date]);
  const diff = usual != null && ok ? showW(lb, u) - showW(usual, u) : null, big = u === 'kg' ? 1 : 2.2;
  return (
    <Sheet title="Weigh in" onClose={onClose}>
      {(close) => (
        <>
          <div className="row" style={{ justifyContent: 'center', alignItems: 'baseline', gap: 6, paddingTop: 6 }}>
            <input className="weigh-num" aria-label={`Weight in ${u}`} inputMode="decimal" value={val} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setVal(e.target.value)} />
            <span className="muted" style={{ fontWeight: 700 }}>{u}</span>
          </div>
          <Ruler value={Number.isFinite(n) ? n : 165} unit={u} onChange={(v) => setVal(v.toFixed(1))} />
          <span className="muted small" style={{ textAlign: 'center', minHeight: 40 }}>
            {diff == null ? 'Drag the ruler, or tap the number to type.' : Math.abs(diff) < 0.15 ? 'Right on your 7-day average.' : `${Math.abs(diff).toFixed(1)} ${u} ${diff > 0 ? 'above' : 'below'} your 7-day average.${Math.abs(diff) > big ? ' A jump this size is mostly water or food.' : ''}`}
          </span>
          <div className="between"><label className="muted" style={{ fontWeight: 600 }} htmlFor="w-date">Day</label><input id="w-date" className="input" style={{ width: 170 }} type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} /></div>
          <button className={`btn big-btn${done ? ' done' : ''}`} disabled={!ok} onClick={() => {
            if (done) return;
            actions.logWeight(Math.round(lb * 10) / 10, date); // saved first, the tick is only for show
            setDone(true);
            timer.current = window.setTimeout(close, 650);
          }}>{done ? <span className="row" style={{ justifyContent: 'center', gap: 8 }}><Check />Saved</span> : 'Save'}</button>
          <span className="tiny muted" style={{ textAlign: 'center' }}>Your Renpho fills this in by itself when Google Health is connected.</span>
        </>
      )}
    </Sheet>
  );
}
