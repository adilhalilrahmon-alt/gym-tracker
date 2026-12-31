import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { actions, todayISO, useStore } from '../lib/store';
import { showW, toLb } from '../lib/units';
import { Sheet } from './ui';
import { Check, calm } from './motion';

/**
 * − and + around a number. Hold either to keep going, a little faster as you hold.
 * Behaviour adapted from affectUI's Number Input (MIT, © 2026 Florian Höller).
 */
function Stepper({ dir, onStep }: { dir: 1 | -1; onStep: (dir: 1 | -1) => void }) {
  const timer = useRef(0);
  const step = useRef(onStep);
  step.current = onStep;
  const stop = () => window.clearTimeout(timer.current);
  useEffect(() => stop, []);
  const press = (e: PointerEvent) => {
    if (e.button) return;
    e.preventDefault(); // keeps the keyboard as it is
    stop();
    step.current(dir);
    const again = (wait: number) => { timer.current = window.setTimeout(() => { step.current(dir); again(wait >= 400 ? 120 : Math.max(40, wait * 0.9)); }, wait); };
    again(400);
  };
  return (
    <button type="button" className="step" aria-label={dir > 0 ? 'A little more' : 'A little less'} onPointerDown={press} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()} onClick={(e) => { if (e.detail === 0) step.current(dir); }}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d={dir > 0 ? 'M12 5v14M5 12h14' : 'M5 12h14'} /></svg>
    </button>
  );
}

export function WeightSheet({ onClose }: { onClose: () => void }) {
  const last = useStore((s) => s.weighIns[s.weighIns.length - 1]);
  const u = useStore((s) => s.settings.weightUnit ?? 'lb');
  const [date, setDate] = useState(todayISO());
  const [val, setVal] = useState(last ? String(showW(last.weight, u)) : '');
  const [done, setDone] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const lb = toLb(parseFloat(val), u);
  const ok = lb > 60 && lb < 500;
  const nudge = (dir: 1 | -1) => {
    const size = u === 'kg' ? 0.1 : 0.2;
    setVal((v) => { const n = parseFloat(v); return (Number.isFinite(n) ? n + dir * size : u === 'kg' ? 75 : 165).toFixed(1); });
    if (!calm()) box.current?.animate?.([{ transform: `translateY(${dir * 5}px)`, opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'cubic-bezier(.22, 1, .36, 1)' });
  };
  return (
    <Sheet title="Log weight" onClose={onClose}>
      {(close) => (
        <>
          <p className="muted small" style={{ margin: 0 }}>Morning, after the bathroom, before eating. With Google Health connected, your Renpho fills this in on its own.</p>
          <div className="weigh">
            <Stepper dir={-1} onStep={nudge} />
            <div className="weigh-val">
              <input id="w-val" ref={box} aria-label={`Weight in ${u}`} inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} />
              <span className="small muted">{u}</span>
            </div>
            <Stepper dir={1} onStep={nudge} />
          </div>
          <div className="field">
            <label htmlFor="w-date">Date</label>
            <input id="w-date" className="input" type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} />
          </div>
          <button className={`btn big-btn${done ? ' done' : ''}`} disabled={!ok} onClick={() => {
            if (done) return;
            actions.logWeight(Math.round(lb * 10) / 10, date); // saved first, the tick is only for show
            setDone(true);
            timer.current = window.setTimeout(close, 650);
          }}>{done ? <span className="row" style={{ justifyContent: 'center', gap: 8 }}><Check />Saved</span> : 'Save'}</button>
        </>
      )}
    </Sheet>
  );
}
