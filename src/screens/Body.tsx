import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { actions, MEASURE_KEYS, todayISO, useStore, type Measurement, type MeasureKey, type Scan } from '../lib/store';
import { addDays, dayNumber, parseDate, sevenDayAvg } from '../lib/stats';
import { goalPace } from '../lib/insights';
import { WANT_SMALLER, dayNo, isoOf, verdict, type BodyDay } from '../lib/body';
import type { FitTarget, Site } from '../lib/body3d';
import { useBodyModel } from '../lib/useBody';
import { Body3D, useBodyMesh } from '../components/Body3D';
import { ScanSheet } from '../components/ScanSheet';
import { Icon, LineChart, Sheet, dayLabel } from '../components/ui';
import { Seg } from '../components/motion';
import { showLen, showW, toInches, type BodyUnit } from '../lib/units';

const LABELS: Record<MeasureKey, string> = { neck: 'Neck', shoulders: 'Shoulders', chest: 'Chest', biceps: 'Biceps, flexed', waist: 'Waist, at the navel', hips: 'Hips', thigh: 'Mid-thigh', calf: 'Calf' };
const NAME: Record<MeasureKey, string> = { neck: 'Neck', shoulders: 'Shoulders', chest: 'Chest', biceps: 'Biceps', waist: 'Waist', hips: 'Hips', thigh: 'Thigh', calf: 'Calf' };
const HOW: Record<MeasureKey, string> = {
  neck: 'Just under the Adam\'s apple, sloping slightly down at the front.', shoulders: 'Around the widest part of the delts, arms hanging loose.', chest: 'Across the nipples, after a normal breath out.',
  biceps: 'Elbow at 90°, flexed, around the peak.', waist: 'Level across the navel, after breathing out. Don\'t suck in.', hips: 'Feet together, around the fullest part of the glutes.',
  thigh: 'Halfway between the hip crease and the kneecap.', calf: 'The widest point, weight on both feet.',
};
const fmt = (iso: string, year = false) => parseDate(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) });
const signed = (n: number, dp = 1) => { const r = Math.round(n * 10 ** dp) / 10 ** dp; return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toFixed(dp)}`; };

function MeasureSheet({ onClose }: { onClose: () => void }) {
  const last = useStore((s) => s.measurements[s.measurements.length - 1]);
  const unit = useStore((s) => s.settings.bodyUnit ?? 'in');
  const [date, setDate] = useState(todayISO());
  const [help, setHelp] = useState<MeasureKey | null>(null);
  const [vals, setVals] = useState<Record<MeasureKey, string>>(() => Object.fromEntries(MEASURE_KEYS.map((k) => [k, last ? String(showLen(last[k], unit)) : ''])) as Record<MeasureKey, string>);
  const inches = MEASURE_KEYS.map((k) => toInches(parseFloat(vals[k]), unit));
  const ok = inches.every((n) => n > 5 && n < 80);
  // Switching units converts what is already typed, so nothing has to be entered twice.
  const convert = (to: BodyUnit) => { if (to === unit) return; setVals(Object.fromEntries(MEASURE_KEYS.map((k) => { const n = parseFloat(vals[k]); return [k, Number.isFinite(n) ? String(showLen(toInches(n, unit), to)) : vals[k]]; })) as Record<MeasureKey, string>); actions.updateSettings({ bodyUnit: to }); };
  return (
    <Sheet title="Tape day" onClose={onClose}>
      <div className="between"><span className="muted small">In the morning, before eating. Snug, not tight.</span>
        <Seg role="group" aria-label="Units"><button aria-pressed={unit === 'in'} onClick={() => convert('in')}>in</button><button aria-pressed={unit === 'cm'} onClick={() => convert('cm')}>cm</button></Seg></div>
      <div className="grid2">
        {MEASURE_KEYS.map((k) => (
          <div key={k} className="field"><label htmlFor={`m-${k}`}>{LABELS[k]}</label><input id={`m-${k}`} className="input" inputMode="decimal" value={vals[k]} onFocus={(e) => { setHelp(k); e.currentTarget.select(); }} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} /></div>
        ))}
      </div>
      <span className="small muted" style={{ minHeight: 40 }}>{help ? HOW[help] : 'Tap a box to see where the tape goes.'}</span>
      <div className="between"><label className="muted" htmlFor="m-date" style={{ fontWeight: 600 }}>Day</label><input id="m-date" className="input" style={{ width: 170 }} type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} /></div>
      <button className="btn big-btn" disabled={!ok} onClick={() => { actions.logMeasurement({ date, ...Object.fromEntries(MEASURE_KEYS.map((k, i) => [k, Math.round(inches[i] * 100) / 100])) } as Measurement); onClose(); }}>Save</button>
    </Sheet>
  );
}

/** Drag to any day. The line is your weight; diamonds are scans, dots are tape days. */
function Timeline({ start, days, value, onChange, weightAt, tapes, scans, from }: { start: number; days: number; value: number; onChange: (n: number) => void; weightAt: (iso: string) => number | null; tapes: number[]; scans: number[]; from: number | null }) {
  const W = 340, H = 64, P = 14;
  const x = (n: number) => P + ((n - start) / Math.max(1, days)) * (W - P * 2);
  const pts = useMemo(() => { const out: { n: number; w: number }[] = [], step = Math.max(1, Math.round(days / 90)); for (let n = start; n <= start + days; n += step) { const w = weightAt(isoOf(n)); if (w != null) out.push({ n, w }); } return out; }, [start, days, weightAt]);
  const lo = Math.min(...pts.map((p) => p.w)), hi = Math.max(...pts.map((p) => p.w));
  const y = (w: number) => (hi - lo < 0.5 ? 28 : 10 + (1 - (w - lo) / (hi - lo)) * 36);
  const ref = useRef<HTMLDivElement>(null);
  // A finger that lands here on its way down the page doesn't change the day: only a tap or a sideways drag does.
  const touch = useRef<{ x: number; on: boolean } | null>(null);
  const pick = (cx: number) => {
    const r = ref.current!.getBoundingClientRect(), f = Math.max(0, Math.min(1, ((cx - r.left) / r.width - P / W) / (1 - (P * 2) / W)));
    let n = Math.round(start + f * days);
    const near = [...scans, ...tapes].filter((t) => Math.abs(t - n) <= Math.max(1, Math.round(days / 45))).sort((a, b) => Math.abs(a - n) - Math.abs(b - n))[0];
    if (near != null) n = near;
    if (n !== value) onChange(n);
  };
  const key = (e: KeyboardEvent) => { const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (!d) return; e.preventDefault(); onChange(Math.max(start, Math.min(start + days, value + d))); };
  return (
    <div ref={ref} className="scrub" role="slider" tabIndex={0} aria-label="Day to show" aria-valuemin={start} aria-valuemax={start + days} aria-valuenow={value} aria-valuetext={fmt(isoOf(value), true)} onKeyDown={key}
      onPointerDown={(e: PointerEvent<HTMLDivElement>) => { e.currentTarget.setPointerCapture?.(e.pointerId); touch.current = { x: e.clientX, on: e.pointerType === 'mouse' }; if (touch.current.on) pick(e.clientX); }}
      onPointerMove={(e) => { const f = touch.current; if (!f) return; if (Math.abs(e.clientX - f.x) > 4) f.on = true; if (f.on) pick(e.clientX); }}
      onPointerUp={(e) => { if (touch.current) pick(e.clientX); touch.current = null; }} onPointerCancel={() => { touch.current = null; }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" aria-hidden="true">
        {from != null && <rect x={x(Math.min(from, value))} y="0" width={Math.abs(x(value) - x(from))} height="54" fill="#FBF4E6" opacity=".09" />}
        <path d={pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.n).toFixed(1)} ${y(p.w).toFixed(1)}`).join(' ')} fill="none" stroke="#FFC53D" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {tapes.map((t) => <span key={`t${t}`} className="mk tape" style={{ left: `${(x(t) / W) * 100}%` }} />)}
      {scans.map((t) => <span key={`s${t}`} className="mk scan" style={{ left: `${(x(t) / W) * 100}%` }} />)}
      <span className="knob" style={{ left: `${(x(value) / W) * 100}%` }} />
    </div>
  );
}

type Since = 'first' | 'scan' | 'd30' | 'd90' | 'goal';

/** One question: is my body changing the way I want? */
export function Body({ onWeight, onSettings }: { onWeight: () => void; onSettings: () => void }) {
  const s = useStore((x) => x), set = s.settings;
  const model = useBodyModel();
  const { mesh, error, retry } = useBodyMesh();
  const unit: BodyUnit = set.bodyUnit ?? 'in', wu = set.weightUnit ?? 'lb', today = todayISO();
  const [sheet, setSheet] = useState<'tape' | 'scan' | null>(null);
  const [pickDay, setPickDay] = useState<number | null>(null);
  const [since, setSince] = useState<Since>('first');
  const [mode, setMode] = useState<'look' | 'change' | 'pair'>('look');
  const [boost, setBoost] = useState(false);
  const [focus, setFocus] = useState<Site | null>(null);
  const [limit, setLimit] = useState(0.3);
  const [sure, setSure] = useState<string | null>(null);

  const start = dayNo(model.start), end = dayNo(model.end), sel = Math.max(start, Math.min(end, pickDay ?? end));
  const now = model.at(isoOf(sel));
  const scanDays = model.scans.map((x) => dayNo(x.date)), tapes = s.measurements.map((x) => dayNo(x.date));
  const lastScan = scanDays.filter((d) => d < sel).pop();
  const fromDay = since === 'first' ? start : since === 'scan' ? lastScan ?? start : since === 'd30' ? Math.max(start, sel - 30) : since === 'd90' ? Math.max(start, sel - 90) : null;
  const goalDay: BodyDay | null = since === 'goal' && now.weight ? model.atWeight(now, set.goalWeight) : null;
  const then: BodyDay | null = goalDay ?? (fromDay != null && fromDay < sel ? model.at(isoOf(fromDay)) : null);
  // Looking ahead, the goal is the "after"; otherwise the chosen day is.
  const [a, b] = goalDay ? [now, goalDay] : [then, now];
  const target = (d: BodyDay): FitTarget => ({ tape: d.m, heightCm: set.heightCm, bf: d.bf ?? 20, ffmi: d.ffmi ?? 19 });
  const v = a && b ? verdict(a, b, (lb) => `${showW(lb, wu)} ${wu}`) : null;
  const sinceText = goalDay ? `From today to ${showW(set.goalWeight, wu)} ${wu}` : a ? `Since ${fmt(a.date, a.date.slice(0, 4) !== today.slice(0, 4))}` : '';
  const showing = mode !== 'look' && !!a;

  const avg = sevenDayAvg(s.weighIns).filter((p) => p.date >= addDays(today, -90)), recent = s.weighIns.filter((w) => w.date >= addDays(today, -90));
  const pace = goalPace(s.weighIns, set.goalWeight, today);
  const real = model.tapeDays > 0;
  const how = !real && !model.scans.length ? 'An average build at your height and weight. Your tape or a scan makes it yours.'
    : now.taped ? 'Measured with your tape that day' : now.bfSource === 'scan' ? 'From your scan that day'
      : real ? `Worked out from your ${model.scans.length ? 'scans, tape' : 'tape'} and weight` : 'Built from your scan. Add your tape to fit it to your own frame.';
  const len = (n: number) => `${showLen(n, unit)}`;
  const site = focus && b ? { k: focus, now: b.m[focus], then: a?.m[focus] ?? null } : null;
  const trend = useMemo(() => { if (!focus) return []; const out: { x: number; y: number }[] = [], step = Math.max(1, Math.round((end - start) / 60)); for (let n = start; n <= end; n += step) out.push({ x: n, y: showLen(model.at(isoOf(n)).m[focus], unit) }); return out; }, [focus, start, end, model, unit]);
  const chip = (id: Since, label: string, on = true) => <button key={id} aria-pressed={since === id} disabled={!on} onClick={() => setSince(id)}>{label}</button>;

  return (
    <main className="screen">
      <div className="stage" style={{ height: 'max(500px, min(66vh, 620px))' }}>
        {mesh ? <Body3D mesh={mesh} shape={target(b ?? now)} then={a ? target(a) : null} mode={mode === 'change' && a ? 'change' : 'look'} pair={mode === 'pair' && !!a} boost={showing && boost ? 3 : 1} look={set.avatar} focus={focus} onPick={setFocus} onLimit={setLimit}
          label={`Your body on ${fmt(now.date, true)}. Drag to turn it, tap a spot to zoom in.`} />
          : <div className="load">{error ? <button className="btn" onClick={retry}>Couldn't load your body. Try again</button> : 'Building your body'}</div>}
        <div className="scene-top" style={{ pointerEvents: 'none' }}>
          {site ? (
            <div className="col spot-read" style={{ gap: 2 }}>
              <span style={{ fontWeight: 700 }}>{NAME[site.k]}</span>
              <span className="big">{len(site.now)} <span className="small" style={{ letterSpacing: 0 }}>{unit}</span></span>
              {site.then != null && <span style={{ fontWeight: 600 }}>{signed(showLen(site.now, unit) - showLen(site.then, unit))} {unit}, {sinceText.replace(/^./, (c) => c.toLowerCase())}</span>}
            </div>
          ) : <div className="col" style={{ gap: 2 }}><h1>{goalDay ? `At ${showW(set.goalWeight, wu)} ${wu}` : sel === end ? 'Your body' : fmt(now.date, now.date.slice(0, 4) !== today.slice(0, 4))}</h1><span className="small" hidden={mode === 'pair'} style={{ fontWeight: 600, maxWidth: 142, color: '#D6E9E4' }}>{goalDay ? 'A forecast from how your own weight has split so far' : how}</span></div>}
          <button className="round" style={{ pointerEvents: 'auto' }} aria-label={site ? 'Zoom out' : 'Settings'} onClick={() => (site ? setFocus(null) : onSettings())}>{site ? Icon.close : Icon.gear}</button>
        </div>
        {mode === 'pair' && a && !site && <div style={{ position: 'absolute', left: 0, right: 0, bottom: 66, display: 'grid', gridTemplateColumns: '1fr 1fr', textAlign: 'center', fontWeight: 700, pointerEvents: 'none' }}><span>{goalDay ? 'Today' : fmt(a.date)}</span><span>{goalDay ? 'Goal' : sel === end ? 'Today' : fmt(now.date)}</span></div>}
        {!site && <div className="stage-foot"><Seg role="group" aria-label="View">
          <button aria-pressed={mode === 'look'} onClick={() => setMode('look')}>You</button>
          <button aria-pressed={mode === 'change'} onClick={() => setMode('change')} disabled={!a}>Change</button>
          <button aria-pressed={mode === 'pair'} onClick={() => setMode('pair')} disabled={!a}>Side by side</button>
        </Seg></div>}
      </div>

      {showing && !site && (
        <div className="col" style={{ gap: 10 }}>
          {mode === 'change' && <div className="col" style={{ gap: 5 }}><div className="scale-bar" /><div className="between tiny muted"><span>{(limit * 10).toFixed(1)} mm in</span><span>no change</span><span>{(limit * 10).toFixed(1)} mm out</span></div></div>}
          <label className="between"><span className="col grow" style={{ gap: 0 }}><strong>Exaggerate 3×</strong><span className="small muted">{boost ? 'Showing three times the real change.' : 'Real change is millimetres, so it\'s easy to miss at true size.'}</span></span><input type="checkbox" className="tog" checked={boost} onChange={(e) => setBoost(e.target.checked)} /></label>
        </div>
      )}
      {site && trend.length > 2 && <section className="col" style={{ gap: 6 }}><LineChart label={`${NAME[site.k]} over time`} height={120} goalEdge xLabel={dayLabel} yFmt={(n) => n.toFixed(1)} tipY={(n) => `${n.toFixed(1)} ${unit}`} series={[{ values: trend, color: '#FFC53D' }]} /><span className="small muted">Exact on tape days. In between, it follows your fat, muscle and weight.</span></section>}

      {end - start > 1 && (
        <div className="col" style={{ gap: 2 }}>
          <Timeline start={start} days={end - start} value={sel} onChange={(n) => { setPickDay(n === end ? null : n); if (since === 'goal') setSince('first'); }} weightAt={model.weightAt} tapes={tapes} scans={scanDays} from={goalDay ? null : fromDay} />
          <div className="between tiny muted"><span>{fmt(model.start)}</span><span>Drag to go back in time</span><span>{end === dayNo(today) ? 'Today' : fmt(model.end)}</span></div>
        </div>
      )}
      <div className="chips" role="group" aria-label="Compare with">
        {chip('first', 'Since the start', start < sel)}{scanDays.length > 0 && chip('scan', 'Since last scan', lastScan != null)}{chip('d90', '90 days', start < sel)}{chip('d30', '30 days', start < sel)}{chip('goal', `Goal ${showW(set.goalWeight, wu)}`, !!now.weight && Math.abs(now.weight - set.goalWeight) > 1)}
      </div>

      {v && a && b ? (
        <section className="card col" style={{ gap: 14 }}>
          <div className="col" style={{ gap: 4 }}><span className="eyebrow">{sinceText}</span><h2 style={{ fontSize: 25 }}>{goalDay ? 'If the split holds' : v.head}</h2><p className="muted">{v.detail}</p></div>
          {[['Fat', a.fatLb!, b.fatLb!, '#FF7A4D'], ['Lean', a.leanLb!, b.leanLb!, '#62DBC0']].map(([n, x, y, c]) => (
            <div key={n as string} className="col" style={{ gap: 5 }}>
              <span className="between"><strong>{n}</strong><span className="num" style={{ fontSize: 19 }}>{showW(y as number, wu)} {wu} <span className="muted" style={{ fontWeight: 500 }}>{signed(showW(y as number, wu) - showW(x as number, wu))}</span></span></span>
              <div style={{ position: 'relative', height: 14, borderRadius: 7, background: 'var(--deep)' }}>
                <div style={{ position: 'absolute', inset: 0, right: 'auto', width: `${((y as number) / b.weight!) * 100}%`, borderRadius: 7, background: c as string }} />
                <div style={{ position: 'absolute', top: -4, bottom: -4, width: 3, borderRadius: 2, background: 'var(--ink)', left: `calc(${Math.min(100, ((x as number) / b.weight!) * 100)}% - 1.5px)` }} />
              </div>
            </div>
          ))}
          <span className="between"><span className="muted">Body fat</span><strong>{b.bf!.toFixed(1)}%, was {a.bf!.toFixed(1)}%</strong></span>
          <span className="tiny muted">The white marks are where you were. {now.bfSource === 'scan' ? 'This day is a scan.' : now.bfSource === 'between' ? 'Between two scans, so this is worked out.' : now.bfSource === 'since' ? 'After your last scan, so this is worked out from weight.' : now.bfSource === 'tape' ? 'From your tape and scale. A scan would make it much surer.' : 'From your smart scale, which can be several points off.'}</span>
        </section>
      ) : now.bf != null && <section className="card between"><span className="col"><span className="eyebrow">Body fat</span><span className="mid">{now.bf.toFixed(1)}%</span></span><span className="col end"><span className="eyebrow">Lean</span><span className="mid">{showW(now.leanLb!, wu)} {wu}</span></span></section>}

      <section className="sect">
        <div className="between"><h2>Measurements</h2><button className={`btn sm ${real ? 'subtle' : ''}`} onClick={() => setSheet('tape')}>{real ? 'Tape again' : 'Add your tape'}</button></div>
        <span className="small muted">{real ? `Last taped ${fmt(s.measurements[s.measurements.length - 1].date)}. Tap one to see it on your body.` : 'Eight numbers, about four minutes. Until then these are estimates.'}</span>
        <div className="rows">
          {MEASURE_KEYS.map((k) => { const y = (b ?? now).m[k], d = a ? showLen(y, unit) - showLen(a.m[k], unit) : 0, flat = Math.abs(d) < 0.1; return (
            <button key={k} className="list-item" style={{ minHeight: 50, padding: '8px 0' }} aria-pressed={focus === k} onClick={(e) => { setFocus(focus === k ? null : k); e.currentTarget.closest('.screen')?.scrollTo({ top: 0, behavior: 'smooth' }); }}>
              <strong className="grow">{NAME[k]}</strong>
              {a && <span className={flat ? 'muted' : WANT_SMALLER[k] ? (d < 0 ? 'up' : 'warn') : d > 0 ? 'up' : 'muted'}>{flat ? 'same' : signed(d)}</span>}
              <span className="num" style={{ fontSize: 21, minWidth: 74, textAlign: 'right' }}>{len(y)} <span className="tiny muted">{unit}</span></span>
            </button>
          ); })}
        </div>
      </section>

      <section className="sect">
        <div className="between"><h2>Scans</h2><button className={`btn sm ${model.scans.length ? 'subtle' : ''}`} onClick={() => setSheet('scan')}>Add a scan</button></div>
        {model.scans.length ? (
          <div className="rows">{[...model.scans].reverse().map((x: Scan) => { const d = model.at(x.date); return (
            <div key={x.date} className="list-item"><button className="plain col grow" style={{ gap: 1 }} onClick={(e) => { setPickDay(dayNo(x.date)); e.currentTarget.closest('.screen')?.scrollTo({ top: 0, behavior: 'smooth' }); }}><strong>{x.method === 'dexa' ? 'DEXA' : x.method === 'bodpod' ? 'Bod Pod' : 'Scan'}, {fmt(x.date, true)}</strong><span className="small muted">{sure === x.date ? 'Tap the tick to remove it. ' : ''}{x.bodyFat}% fat{d.leanLb ? `, ${showW(d.leanLb, wu)} ${wu} lean` : ''}{x.almi ? `, ALMI ${x.almi}` : ''}</span></button>
              <button className="icon-btn" aria-label={`Remove the scan from ${fmt(x.date)}`} style={sure === x.date ? { background: 'var(--coral)', color: '#2B0F05' } : undefined} onClick={() => { if (sure === x.date) actions.removeScan(x.date); else { setSure(x.date); setTimeout(() => setSure(null), 3000); } }}>{sure === x.date ? Icon.check : Icon.close}</button></div>); })}</div>
        ) : <p className="muted">A DEXA or Bod Pod result tells fat from muscle, which a scale can't. Two of them show what you really lost or gained.</p>}
      </section>

      <section className="sect">
        <div className="between"><h2>Weight</h2><button className="btn subtle sm" onClick={onWeight}>Weigh in</button></div>
        <LineChart label="Weight over the last 90 days" height={150} xLabel={dayLabel} goal={showW(set.goalWeight, wu)} goalEdge goalLabel={`goal ${showW(set.goalWeight, wu)}`} yFmt={(n) => n.toFixed(0)} tipY={(n) => `${n.toFixed(1)} ${wu}`}
          series={[{ values: recent.map((w) => ({ x: dayNumber(w.date), y: showW(w.weight, wu) })), color: '#A8C5C2', dots: true, width: 0, name: 'Weigh-in' }, { values: avg.map((p) => ({ x: dayNumber(p.date), y: showW(p.avg, wu) })), color: '#FFC53D', name: '7-day average' }]} />
        <span className="small muted">Dots are weigh-ins, the line is your 7-day average.{pace?.date ? ` At this pace you reach ${showW(set.goalWeight, wu)} ${wu} around ${fmt(pace.date, pace.date.slice(0, 4) !== today.slice(0, 4))}.` : pace?.away ? ' Right now it\'s moving away from your goal.' : ''}</span>
      </section>

      {sheet === 'tape' && <MeasureSheet onClose={() => setSheet(null)} />}
      {sheet === 'scan' && <ScanSheet onClose={() => setSheet(null)} />}
    </main>
  );
}
