import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { actions, MEASURE_KEYS, todayISO, useStore, type BodyRef, type Measurement, type MeasureKey } from '../lib/store';
import { parseDate } from '../lib/stats';
import { SAMPLE, waistRatio } from '../lib/avatar';
import { dayNo, girthDelta, isoOf, type BodyDay, type Girths } from '../lib/body';
import { useBodyModel } from '../lib/useBody';
import { AvatarFocus, BIGGER, FrontAvatar, SMALLER, SideAvatar, heatPaint, setHeightCm, type Heat } from '../components/Avatar';
import { Icon, Sheet } from '../components/ui';
import { Settings } from './Settings';
import { avatarFromPhoto, useSyncStatus } from '../lib/sync';
import { showLen, showW, toInches, type BodyUnit, type WeightUnit } from '../lib/units';

/** Inches / cm switch. Changing it here changes it everywhere. */
function UnitSwitch({ unit, onChange }: { unit: BodyUnit; onChange?: (u: BodyUnit) => void }) {
  const pick = (u: BodyUnit) => { if (u !== unit) { actions.updateSettings({ bodyUnit: u }); onChange?.(u); } };
  return (
    <div className="seg" role="group" aria-label="Measurement units">
      <button type="button" aria-pressed={unit === 'in'} onClick={() => pick('in')}>in</button>
      <button type="button" aria-pressed={unit === 'cm'} onClick={() => pick('cm')}>cm</button>
    </div>
  );
}

const LABELS: Record<MeasureKey, string> = { neck: 'Neck', shoulders: 'Shoulders', chest: 'Chest', biceps: 'Biceps (flexed)', waist: 'Waist (at navel)', hips: 'Hips', thigh: 'Mid-thigh', calf: 'Calf' };
const NAME = (k: MeasureKey) => LABELS[k].replace(/ \(.*\)/, '');
const fmt = (iso: string, year = false) => parseDate(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) });
const sign = (n: number, dp = 1) => { const r = Math.round(n * 10 ** dp) / 10 ** dp; return `${r > 0 ? '+' : r < 0 ? '−' : '±'}${Math.abs(r).toFixed(dp)}`; };

function MeasureSheet({ onClose }: { onClose: () => void }) {
  const last = useStore((s) => s.measurements[s.measurements.length - 1]);
  const unit = useStore((s) => s.settings.bodyUnit ?? 'in');
  const [date, setDate] = useState(todayISO());
  const [vals, setVals] = useState<Record<MeasureKey, string>>(() => Object.fromEntries(MEASURE_KEYS.map((k) => [k, last ? String(showLen(last[k], unit)) : ''])) as Record<MeasureKey, string>);
  const inches = MEASURE_KEYS.map((k) => toInches(parseFloat(vals[k]), unit));
  const ok = inches.every((n) => n > 5 && n < 80);
  // Switching units converts whatever is already typed, so nothing has to be re-entered.
  const convert = (to: BodyUnit) => setVals(Object.fromEntries(MEASURE_KEYS.map((k) => {
    const n = parseFloat(vals[k]);
    return [k, Number.isFinite(n) ? String(showLen(toInches(n, unit), to)) : vals[k]];
  })) as Record<MeasureKey, string>);
  return (
    <Sheet title="Log measurements" onClose={onClose}>
      <div className="between">
        <p className="muted small" style={{ margin: 0 }}>Morning, before eating. Tape snug, not tight.</p>
        <UnitSwitch unit={unit} onChange={convert} />
      </div>
      <div className="grid2" style={{ maxHeight: '48vh', overflowY: 'auto' }}>
        {MEASURE_KEYS.map((k) => (
          <div key={k} className="field">
            <label htmlFor={`m-${k}`}>{LABELS[k]} ({unit})</label>
            <input id={`m-${k}`} className="input" inputMode="decimal" value={vals[k]} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} />
          </div>
        ))}
        <div className="field">
          <label htmlFor="m-date">Date</label>
          <input id="m-date" className="input" type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>
      <button className="btn big-btn" disabled={!ok} onClick={() => {
        const m = { date, ...Object.fromEntries(MEASURE_KEYS.map((k, i) => [k, Math.round(inches[i] * 100) / 100])) } as Measurement;
        actions.logMeasurement(m);
        onClose();
      }}>Save</button>
    </Sheet>
  );
}

/** One body-fat result from a better method. Every estimate is shifted to agree with it. */
function ScanSheet({ onClose }: { onClose: () => void }) {
  const ref = useStore((s) => s.settings.bodyRef);
  const [date, setDate] = useState(ref?.date ?? todayISO());
  const [bf, setBf] = useState(ref ? String(ref.bodyFat) : '');
  const [method, setMethod] = useState<BodyRef['method']>(ref?.method ?? 'dexa');
  const n = parseFloat(bf);
  const ok = n > 3 && n < 60 && !!date;
  return (
    <Sheet title="Calibrate with a scan" onClose={onClose}>
      <p className="muted small" style={{ margin: 0 }}>Tape formulas and smart scales can each be several points off for one person. One result from a DEXA or Bod Pod lets the app correct for that. Every day after it then follows your tape and weight from there.</p>
      <div className="seg" role="group" aria-label="Scan type" style={{ alignSelf: 'flex-start' }}>
        {(['dexa', 'bodpod', 'other'] as const).map((k) => <button key={k} type="button" aria-pressed={method === k} onClick={() => setMethod(k)}>{k === 'dexa' ? 'DEXA' : k === 'bodpod' ? 'Bod Pod' : 'Other'}</button>)}
      </div>
      <div className="grid2">
        <div className="field">
          <label htmlFor="r-bf">Body fat (%)</label>
          <input id="r-bf" className="input" inputMode="decimal" value={bf} onChange={(e) => setBf(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="r-date">Scan date</label>
          <input id="r-date" className="input" type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>
      <button className="btn big-btn" disabled={!ok} onClick={() => { actions.updateSettings({ bodyRef: { date, bodyFat: Math.round(n * 10) / 10, method } }); onClose(); }}>Save</button>
      {ref && <button className="btn subtle" onClick={() => { actions.updateSettings({ bodyRef: undefined }); onClose(); }}>Remove the scan</button>}
    </Sheet>
  );
}

type Cmp = 'start' | 'm1' | 'm3' | 'goal' | 'off';

/**
 * Drag anywhere on the strip to pick a day. The line is your 7-day weight average; dots are
 * tape days (the drag snaps to them when close); the dashed mark is the day you compare with.
 */
function Timeline({ start, days, value, onChange, weightAt, tape, compare }: { start: number; days: number; value: number; onChange: (n: number) => void; weightAt: (iso: string) => number | null; tape: number[]; compare: number | null }) {
  const W = 320, H = 58, PADX = 8;
  const x = (n: number) => PADX + ((n - start) / Math.max(1, days)) * (W - PADX * 2);
  const pts = useMemo(() => {
    const out: { n: number; w: number }[] = [];
    const step = Math.max(1, Math.round(days / 80));
    for (let n = start; n <= start + days; n += step) { const w = weightAt(isoOf(n)); if (w != null) out.push({ n, w }); }
    return out;
  }, [start, days, weightAt]);
  const lo = Math.min(...pts.map((p) => p.w)), hi = Math.max(...pts.map((p) => p.w));
  const y = (w: number) => (hi - lo < 0.5 ? 26 : 8 + (1 - (w - lo) / (hi - lo)) * 34);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.n).toFixed(1)} ${y(p.w).toFixed(1)}`).join(' ');
  const ref = useRef<HTMLDivElement>(null);
  const pick = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (clientX - r.left - (PADX / W) * r.width) / (r.width * (1 - (PADX * 2) / W))));
    let n = Math.round(start + f * days);
    const near = tape.find((t) => Math.abs(t - n) <= Math.max(1, Math.round(days / 60)));
    if (near != null) n = near;
    if (n !== value) onChange(n);
  };
  const down = (e: PointerEvent<HTMLDivElement>) => { e.currentTarget.setPointerCapture?.(e.pointerId); pick(e.clientX); };
  const move = (e: PointerEvent<HTMLDivElement>) => { if (e.currentTarget.hasPointerCapture?.(e.pointerId)) pick(e.clientX); };
  const key = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : 0;
    if (e.key === 'Home') onChange(start); else if (e.key === 'End') onChange(start + days); else if (d) onChange(Math.max(start, Math.min(start + days, value + d)));
    else return;
    e.preventDefault();
  };
  return (
    <div ref={ref} className="scrub" role="slider" tabIndex={0} aria-label="Day to show" aria-valuemin={start} aria-valuemax={start + days} aria-valuenow={value} aria-valuetext={fmt(isoOf(value), true)}
      onPointerDown={down} onPointerMove={move} onKeyDown={key}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" aria-hidden="true">
        <line x1={PADX} x2={W - PADX} y1={50} y2={50} stroke="rgba(255,255,255,.12)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        {line && <path d={line} fill="none" stroke="#FFD9B0" strokeOpacity=".55" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />}
        {compare != null && <line x1={x(compare)} x2={x(compare)} y1={4} y2={52} stroke="#FFFFFF" strokeOpacity=".55" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />}
        <line x1={x(value)} x2={x(value)} y1={2} y2={54} stroke="#FFB547" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      {tape.map((t) => <span key={t} className="scrub-dot" style={{ left: `${(x(t) / W) * 100}%` }} />)}
      <span className="scrub-knob" style={{ left: `${(x(value) / W) * 100}%` }} />
    </div>
  );
}

const SLICE_RATIO: Partial<Record<MeasureKey, number>> = { chest: 1.35, hips: 1.2, shoulders: 1.6, neck: 1.1 };

/** Top-down slice through one tape site: then (dashed) and now (solid), each site to its own scale. */
function Slice({ k, then, now, bf, bfThen, unit }: { k: MeasureKey; then: number; now: number; bf: number; bfThen: number; unit: BodyUnit }) {
  const ratio = (b: number) => (k === 'waist' ? waistRatio(b) : SLICE_RATIO[k] ?? 1.02);
  // Semi-axes of an ellipse with this circumference and width-to-depth ratio (π(a+b) ≈ C).
  const axes = (c: number, r: number) => { const a = (c * r) / (Math.PI * (1 + r)); return { a, b: a / r }; };
  const t = axes(then, ratio(bfThen)), n = axes(now, ratio(bf));
  const k0 = Math.min(46 / Math.max(t.a, n.a), 33 / Math.max(t.b, n.b));
  const d = (now - then) * 2.54;
  const p = heatPaint(d);
  const du = showLen(now, unit) - showLen(then, unit);
  return (
    <div className="slice col" style={{ alignItems: 'center', gap: 2 }}>
      <svg viewBox="0 0 110 74" width="100%" height="62" aria-hidden="true">
        <ellipse cx="55" cy="37" rx={n.a * k0} ry={n.b * k0} fill={p?.fill ?? '#FFD9B0'} fillOpacity={p ? p.opacity * 0.45 : 0.08} stroke="#FFD9B0" strokeOpacity=".85" strokeWidth="1.1" />
        <ellipse cx="55" cy="37" rx={t.a * k0} ry={t.b * k0} fill="none" stroke="#FFFFFF" strokeOpacity=".75" strokeWidth="1" strokeDasharray="3 2.5" />
      </svg>
      <span className="tiny muted" style={{ fontWeight: 700 }}>{NAME(k)}</span>
      <span className="small"><strong>{showLen(now, unit)}</strong> <span className={Math.abs(du) < 0.1 ? 'muted' : d < 0 ? 'up' : 'hot'}>{Math.abs(du) < 0.1 ? '±0' : sign(du)}</span></span>
    </div>
  );
}

function Legend({ then }: { then: string }) {
  return (
    <div className="row tiny muted" style={{ justifyContent: 'center', gap: 14, flexWrap: 'wrap' }}>
      <span className="row" style={{ gap: 5 }}><i className="swatch" style={{ background: SMALLER }} />Smaller</span>
      <span className="row" style={{ gap: 5 }}><i className="swatch" style={{ background: BIGGER }} />Bigger</span>
      <span className="row" style={{ gap: 5 }}><i className="swatch dash" />{then}</span>
    </div>
  );
}

export function Me() {
  const s = useStore((x) => x);
  const model = useBodyModel();
  const [sheet, setSheet] = useState(false);
  const [scanSheet, setScanSheet] = useState(false);
  const [cmp, setCmp] = useState<Cmp>('start');
  const [layout, setLayout] = useState<'body' | 'then'>('body');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pickDay, setPickDay] = useState<number | null>(null);
  const photo = useRef<HTMLInputElement>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoMsg, setPhotoMsg] = useState('');
  const [scan, setScan] = useState<'front' | 'side' | null>(null);
  const sync = useSyncStatus();
  const onPhoto = async (f: File) => {
    setPhotoBusy(true); setPhotoMsg('');
    try {
      const img = await createImageBitmap(f);
      const k = Math.min(1, 768 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      const features = await avatarFromPhoto(c.toDataURL('image/jpeg', 0.82));
      actions.updateSettings({ avatar: features });
      setPhotoMsg('Avatar updated. The photo was not saved anywhere.');
    } catch (e) { setPhotoMsg((e as Error).message); } finally { setPhotoBusy(false); }
  };
  setHeightCm(s.settings.heightCm);

  const set = s.settings;
  const unit: BodyUnit = set.bodyUnit ?? 'in';
  const wu: WeightUnit = set.weightUnit ?? 'lb';
  const startN = dayNo(model.start), endN = dayNo(model.end);
  const selN = Math.max(startN, Math.min(endN, pickDay ?? endN));
  const sel = isoOf(selN);
  const now: BodyDay = model.at(sel);
  const hasTape = s.measurements.length > 0;
  const m: Girths = now.m ?? SAMPLE;
  const bf = now.bf ?? 18;
  const tapeDays = s.measurements.map((x) => dayNo(x.date));

  // What to compare with.
  const cmpN = cmp === 'start' ? startN : cmp === 'm1' ? Math.max(startN, selN - 30) : cmp === 'm3' ? Math.max(startN, selN - 91) : null;
  const then: BodyDay | null = cmpN != null && cmpN < selN ? model.at(isoOf(cmpN)) : null;
  const goalM = now.m && now.weight && Math.abs(set.goalWeight / now.weight - 1) > 0.01 ? model.atWeight(now.m, now.weight, set.goalWeight) : null;
  const isGoal = cmp === 'goal' && !!goalM;
  const ghost: Girths | null = isGoal ? goalM : then?.m ?? null;
  const ghostBf = isGoal ? undefined : then?.bf ?? undefined;
  const heat: Heat | null = now.m && ghost ? (isGoal ? girthDelta(now.m, ghost) : girthDelta(ghost, now.m)) : null;
  const sinceLabel = then ? `since ${fmt(then.date, then.date.slice(0, 4) !== sel.slice(0, 4))}` : '';
  const goalLabel = `at ${showW(set.goalWeight, wu)} ${wu}`;

  const dueIn = hasTape ? 14 - Math.round(dayNo(todayISO()) - dayNo(s.measurements[s.measurements.length - 1].date)) : 0;
  const status = !hasTape ? 'Sample shape' : now.measured ? 'Measured that day' : now.weight == null ? 'Held at your nearest tape day' : 'Estimated from weight';
  const statusSub = hasTape && !now.measured && now.fromTape != null ? `nearest tape ${now.fromTape} day${now.fromTape === 1 ? '' : 's'} away` : null;
  const bfText = now.bf != null ? `${now.bf.toFixed(1)}%` : '—';
  const scanName = set.bodyRef?.method === 'bodpod' ? 'Bod Pod' : set.bodyRef?.method === 'other' ? 'scan' : 'DEXA';
  const bfNote = now.bfSource === 'scan' ? `Calibrated to your ${scanName}` : now.bfSource === 'blend' ? 'Tape and scale blended' : now.bfSource === 'tape' ? 'From your tape' : now.bfSource === 'scale' ? 'Renpho, 7-day average' : '';
  const W2 = (lb: number) => showW(lb, wu);

  const metric = (label: string, a: number | null | undefined, b: number | null | undefined, good: 'down' | 'up') => {
    if (b == null) return <div className="col" style={{ gap: 0 }}><span className="eyebrow">{label}</span><span className="mid">—</span></div>;
    const d = a != null ? b - a : null;
    const tone = d == null || Math.abs(d) < 0.05 ? 'muted' : (d < 0) === (good === 'down') ? 'up' : 'hot';
    return (
      <div className="col" style={{ gap: 0 }}>
        <span className="eyebrow">{label}</span>
        <span className="mid">{b.toFixed(1)}</span>
        {d != null && <span className={`small ${tone}`}>{sign(d)}</span>}
      </div>
    );
  };

  return (
    <main className="screen">
      <div className="between">
        <h1>You</h1>
        <div className="row">
          {!hasTape && <span className="pill">SAMPLE SHAPE</span>}
          <button className="icon-btn" aria-label="Settings" onClick={() => setSettingsOpen(true)}>{Icon.gear}</button>
        </div>
      </div>

      <section className="card col" style={{ gap: 10 }}>
        <div className="col" style={{ gap: 2 }}>
          <div className="between" style={{ alignItems: 'center', gap: 10 }}>
            <span className="eyebrow">{fmt(sel, true)}</span>
            {hasTape && ghost && (
              <div className="seg" role="group" aria-label="Layout" style={{ flexShrink: 0 }}>
                <button aria-pressed={layout === 'body'} onClick={() => setLayout('body')}>Now</button>
                <button aria-pressed={layout === 'then'} onClick={() => setLayout('then')}>Then · now</button>
              </div>
            )}
          </div>
          <span className="small" style={{ color: now.measured ? 'var(--gold)' : 'var(--muted)', fontWeight: 700 }}>{status}{statusSub && <span className="muted" style={{ fontWeight: 500 }}> · {statusSub}</span>}</span>
        </div>

        <div className="holo-stage col" style={{ gap: 6 }}>
          {layout === 'then' && ghost ? (
            <div className="row" style={{ justifyContent: 'center', alignItems: 'flex-end', gap: 6 }}>
              <div className="col" style={{ alignItems: 'center', opacity: 0.78 }}>
                <FrontAvatar m={isGoal ? now.m! : ghost} bf={isGoal ? bf : ghostBf ?? bf} height={280} id="me-t" look={set.avatar} dots={false} />
                <span className="small muted" style={{ fontWeight: 700 }}>{isGoal ? 'Now' : fmt(then!.date)}</span>
              </div>
              <button className="holo-tap col" style={{ alignItems: 'center' }} onClick={() => setScan('front')} aria-label="Open the front body scan">
                <FrontAvatar m={isGoal ? ghost : m} bf={bf} heat={heat} height={280} id="me-n" look={set.avatar} />
                <span className="small" style={{ fontWeight: 700, color: 'var(--gold)' }}>{isGoal ? 'Goal' : fmt(sel)}</span>
              </button>
            </div>
          ) : (
            <div className="row" style={{ justifyContent: 'center', alignItems: 'flex-end', gap: 18 }}>
              <button className="holo-tap col" style={{ alignItems: 'center' }} onClick={() => setScan('front')} aria-label="Open the front body scan"><FrontAvatar m={m} bf={bf} ghost={ghost} ghostBf={ghostBf} heat={heat} height={300} id="me-f" look={set.avatar} /><span className="small muted" style={{ fontWeight: 700 }}>Front</span></button>
              <button className="holo-tap col" style={{ alignItems: 'center' }} onClick={() => setScan('side')} aria-label="Open the side body scan"><SideAvatar m={m} bf={bf} ghost={ghost} ghostBf={ghostBf} heat={heat} height={300} id="me-s" look={set.avatar} /><span className="small muted" style={{ fontWeight: 700 }}>Side</span></button>
            </div>
          )}
          {heat ? <Legend then={isGoal ? 'Goal outline' : `Outline ${fmt(then!.date)}`} /> : <span className="tiny muted" style={{ textAlign: 'center' }}>Tap the hologram to open your scan</span>}
        </div>

        {model.days > 0 && (
          <div className="col" style={{ gap: 4 }}>
            <Timeline start={startN} days={model.days} value={selN} onChange={setPickDay} weightAt={model.weightAt} tape={tapeDays} compare={!isGoal && then ? cmpN : null} />
            <div className="between tiny muted">
              <span>{fmt(model.start)}</span>
              <span>Drag to move through time</span>
              {selN === endN ? <span>Today</span> : <button className="linkish tiny" onClick={() => setPickDay(null)}>Back to today</button>}
            </div>
          </div>
        )}

        {hasTape && (
          <div className="col" style={{ gap: 4 }}>
            <span className="eyebrow">Compare with</span>
            <div className="chips" role="group" aria-label="Compare with">
              {([['start', 'Start'], ['m1', '30 days ago'], ['m3', '90 days ago'], ['goal', 'Goal weight'], ['off', 'Nothing']] as [Cmp, string][]).map(([k, l]) => (
                <button key={k} aria-pressed={cmp === k} disabled={(k === 'goal' && !goalM) || ((k === 'start' || k === 'm1' || k === 'm3') && selN <= startN)} onClick={() => { setCmp(k); if (k === 'off') setLayout('body'); }}>{l}</button>
              ))}
            </div>
          </div>
        )}
        {isGoal && <span className="tiny muted">Your shape {goalLabel}, projected from how each of your measurements has followed your weight so far. A projection, not a promise.</span>}
      </section>

      {(now.weight != null || now.bf != null) && (
        <section className="card col" style={{ gap: 10 }}>
          <div className="between">
            <span className="eyebrow">Body composition{then && !isGoal ? ` · ${sinceLabel}` : ''}</span>
            <button className="linkish small" onClick={() => setScanSheet(true)}>{set.bodyRef ? 'Scan calibration' : 'Calibrate'}</button>
          </div>
          <div className="grid3">
            {metric(`Weight (${wu})`, !isGoal && then?.weight != null ? W2(then.weight) : null, now.weight != null ? W2(now.weight) : null, 'down')}
            {metric(`Fat (${wu})`, !isGoal && then?.fatLb != null ? W2(then.fatLb) : null, now.fatLb != null ? W2(now.fatLb) : null, 'down')}
            {metric(`Lean (${wu})`, !isGoal && then?.leanLb != null ? W2(then.leanLb) : null, now.leanLb != null ? W2(now.leanLb) : null, 'up')}
          </div>
          <div className="between" style={{ borderTop: '1px solid var(--line)', paddingTop: 8, alignItems: 'flex-start' }}>
            <div className="col" style={{ gap: 0 }}>
              <span className="eyebrow">Body fat</span>
              <span className="mid" style={{ color: 'var(--gold)' }}>{bfText}{!isGoal && then?.bf != null && now.bf != null && <span className={`small ${now.bf <= then.bf ? 'up' : 'hot'}`}> {sign(now.bf - then.bf)}</span>}</span>
              <span className="tiny muted">{bfNote}</span>
            </div>
            {now.ffmi != null && (
              <div className="col" style={{ gap: 0, alignItems: 'flex-end', textAlign: 'right' }}>
                <span className="eyebrow">Muscle index (FFMI)</span>
                <span className="mid">{now.ffmi.toFixed(1)}{!isGoal && then?.ffmi != null && <span className={`small ${now.ffmi >= then.ffmi ? 'up' : 'hot'}`}> {sign(now.ffmi - then.ffmi)}</span>}</span>
                <span className="tiny muted">Lean mass for your height</span>
              </div>
            )}
          </div>
          {(now.parts.navy != null || now.parts.scale != null) && (
            <span className="tiny muted">
              Inputs for this day: {[now.parts.navy != null && `Navy tape ${now.parts.navy.toFixed(1)}%`, now.parts.rfm != null && `RFM ${now.parts.rfm.toFixed(1)}%`, now.parts.scale != null && `Renpho ${now.parts.scale.toFixed(1)}%`].filter(Boolean).join(' · ')}
              {now.parts.offset != null && ` · ${scanName} shift ${sign(now.parts.offset)} pts`}
            </span>
          )}
          {!set.bodyRef && <span className="tiny muted">Have a DEXA or Bod Pod result? Add it once with Calibrate and every number here lines up with it.</span>}
        </section>
      )}

      {now.m && ghost && (
        <section className="card col" style={{ gap: 8 }}>
          <div className="between">
            <span className="eyebrow">Cross-sections · {isGoal ? `now vs ${goalLabel}` : sinceLabel}</span>
            <UnitSwitch unit={unit} />
          </div>
          <div className="grid3" style={{ rowGap: 12 }}>
            {(['chest', 'waist', 'hips', 'shoulders', 'biceps', 'thigh'] as MeasureKey[]).map((k) => (
              isGoal
                ? <Slice key={k} k={k} then={now.m![k]} now={ghost[k]} bf={bf} bfThen={bf} unit={unit} />
                : <Slice key={k} k={k} then={ghost[k]} now={now.m![k]} bf={bf} bfThen={ghostBf ?? bf} unit={unit} />
            ))}
          </div>
          <span className="tiny muted">Looking down through each tape site. Dashed is {isGoal ? 'now' : 'then'}, solid is {isGoal ? 'the goal' : 'this day'}. Each site is drawn to its own scale, so 1 cm shows as clearly on an arm as on the waist.</span>
        </section>
      )}

      {now.m && (
        <section className="card col" style={{ gap: 6 }}>
          <div className="between">
            <span className="eyebrow">Measurements{now.measured ? '' : ' · estimated'}{then && !isGoal ? ` · ${sinceLabel}` : ''}</span>
            {!ghost && <UnitSwitch unit={unit} />}
          </div>
          <div className="grid2" style={{ rowGap: 4 }}>
            {MEASURE_KEYS.map((k) => {
              const d = then?.m && !isGoal ? showLen(now.m![k], unit) - showLen(then.m[k], unit) : 0;
              return (
                <div key={k} className="between small" style={{ borderTop: '1px solid var(--line)', paddingTop: 4 }}>
                  <span className="muted">{NAME(k)}</span>
                  <span><strong>{showLen(now.m![k], unit)}</strong> {unit}{Math.abs(d) >= 0.1 ? <span className={d < 0 ? 'up' : 'hot'}> {sign(d)}</span> : null}</span>
                </div>
              );
            })}
          </div>
          <Ratios now={now.m} then={then?.m && !isGoal ? then.m : null} heightCm={set.heightCm} />
        </section>
      )}

      <section className="card col" style={{ gap: 8 }}>
        <button className="btn big-btn" onClick={() => setSheet(true)}>{hasTape ? 'Log new measurements' : 'Add your measurements'}</button>
        {hasTape && <span className="tiny muted">Last measured {fmt(s.measurements[s.measurements.length - 1].date)}. {dueIn > 0 ? `Next one due in ${dueIn} day${dueIn === 1 ? '' : 's'}.` : 'Time for a new one.'} Between tape days the shape follows your morning weigh-ins.</span>}
        {sync.email && (
          <>
            <button className="btn subtle" disabled={photoBusy} onClick={() => photo.current?.click()}>{photoBusy ? 'Reading photo…' : set.avatar ? 'Update face from a photo' : 'Set face and hair from a photo'}</button>
            <input ref={photo} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void onPhoto(f); e.target.value = ''; }} />
            <span className="tiny muted">The AI only picks skin tone, hair and facial hair for the drawing. Your photo isn't stored. Body shape always comes from your measurements.</span>
            {photoMsg && <span className="small up">{photoMsg}</span>}
          </>
        )}
        {hasTape && <HowItWorks slopes={model.slopes} tapeDays={model.tapeDays} />}
      </section>

      {scan && <AvatarFocus m={m} bf={bf} bfText={bfText} look={set.avatar} unit={unit} start={!isGoal ? then?.m ?? null : null} ghost={ghost} heat={heat} sample={!hasTape} view={scan} caption={hasTape ? `${fmt(sel, true)} · ${status}` : undefined} onClose={() => setScan(null)} />}
      {sheet && <MeasureSheet onClose={() => setSheet(false)} />}
      {scanSheet && <ScanSheet onClose={() => setScanSheet(false)} />}
      {settingsOpen && <Settings onClose={() => setSettingsOpen(false)} />}
    </main>
  );
}

/** Shape ratios that track change better than any single number. */
function Ratios({ now, then, heightCm }: { now: Girths; then: Girths | null; heightCm: number }) {
  const hIn = heightCm / 2.54;
  const rows: { label: string; v: (g: Girths) => number; good: 'up' | 'down'; note: string; mark?: number }[] = [
    { label: 'Waist ÷ height', v: (g) => g.waist / hIn, good: 'down', note: 'Health guideline: under 0.50', mark: 0.5 },
    { label: 'Shoulders ÷ waist', v: (g) => g.shoulders / g.waist, good: 'up', note: 'Your V-taper' },
    { label: 'Chest ÷ waist', v: (g) => g.chest / g.waist, good: 'up', note: 'Upper body against midsection' },
  ];
  return (
    <div className="col" style={{ gap: 4, marginTop: 8 }}>
      <span className="eyebrow">Shape</span>
      {rows.map((r) => {
        const v = r.v(now), d = then ? v - r.v(then) : 0;
        const tone = (d < 0) === (r.good === 'down') ? 'up' : 'hot';
        return (
          <div key={r.label} className="between small" style={{ borderTop: '1px solid var(--line)', paddingTop: 4 }}>
            <span className="col" style={{ gap: 0 }}><span>{r.label}</span><span className="tiny muted">{r.note}</span></span>
            <span><strong className={r.mark && v >= r.mark ? 'warn' : undefined}>{v.toFixed(2)}</strong>{then && Math.abs(d) >= 0.005 ? <span className={tone}> {sign(d, 2)}</span> : null}</span>
          </div>
        );
      })}
    </div>
  );
}

function HowItWorks({ slopes, tapeDays }: { slopes: Record<MeasureKey, number>; tapeDays: number }) {
  const order = MEASURE_KEYS.slice().sort((a, b) => slopes[b] - slopes[a]);
  return (
    <details className="how">
      <summary className="small" style={{ fontWeight: 700 }}>How the avatar is built</summary>
      <div className="col tiny muted" style={{ gap: 6, marginTop: 6 }}>
        <span>Every width on the figure comes from your tape, drawn to scale for your height. On a tape day it shows exactly what you measured.</span>
        <span>Between tape days it follows your 7-day weight average. Each measurement has its own link to weight, learned from your tape history{tapeDays < 3 ? '. With fewer than 3 tape days it leans on typical values for now' : ` (${tapeDays} tape days so far)`}. Most to least weight-driven for you: {order.map(NAME).join(', ')}.</span>
        <span>Body fat blends the US Navy tape formula, Relative Fat Mass (a waist-to-height formula checked against DEXA in US national survey data) and your Renpho. A DEXA or Bod Pod result calibrates all of them. More fat makes the waist rounder and deeper, so the side view shows it.</span>
        <span>The colours show where you changed: teal for smaller, coral for bigger, strongest at 3 cm. Small changes are hard to judge by eye, even on photos, so the map and the slices make them visible.</span>
      </div>
    </details>
  );
}
