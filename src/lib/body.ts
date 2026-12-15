// Daily body model. Tape measurements are taken every couple of weeks, the scale every
// morning. This fills the gaps so the avatar can be shown for any day:
//
//   girth(day) = exp( residual(day) + slope * ln(weight(day)) )
//
// - slope: how strongly this girth follows body weight. Starts from a population prior
//   (waist follows weight most, calves and shoulders least) and is fitted to your own tape
//   history as it grows, so the model learns where you actually lose or gain.
// - residual: what weight can't explain (muscle gained, fat moved). Exact on tape days and
//   blended linearly between them, so a measured day always shows exactly what you measured.
//
// Body fat combines the US Navy tape formula, Relative Fat Mass (Woolcott & Bergman 2018,
// validated against DXA) and the scale, and can be calibrated to one reference scan.
import { MEASURE_KEYS, type BodyRef, type Measurement, type MeasureKey, type Settings, type WeighIn } from './store';
import { addDays, navyBodyFat } from './stats';

export type Girths = Record<MeasureKey, number>;

/**
 * Prior exponent of each girth on body weight (girth ∝ weight^e). Cross-sectional data put the
 * waist near 0.66 on weight/height; during a cut the waist moves faster than that (about 1 cm
 * per kg lost), limbs and frame much less.
 */
export const PRIOR_SLOPE: Record<MeasureKey, number> = { neck: 0.3, shoulders: 0.2, chest: 0.45, biceps: 0.35, waist: 0.95, hips: 0.6, thigh: 0.5, calf: 0.25 };
/** How hard the prior pulls on the personal fit (in units of (ln weight)², ~ a few points ±1%). */
const PRIOR_WEIGHT = 0.0004;

const DAY = 864e5;
export const dayNo = (iso: string) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY);
export const isoOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);

export type { BodyRef };

export interface FatParts {
  navy: number | null;
  rfm: number | null;
  scale: number | null;
  /** Shift applied from the reference scan, in % points. */
  offset: number | null;
}

export interface BodyDay {
  date: string;
  m: Girths | null;
  weight: number | null;
  /** True on a day you actually measured. */
  measured: boolean;
  /** Days to the nearest tape day (0 when measured). */
  fromTape: number;
  bf: number | null;
  bfSource: 'scan' | 'blend' | 'tape' | 'scale' | null;
  parts: FatParts;
  fatLb: number | null;
  leanLb: number | null;
  /** Normalised fat-free mass index (Kouri 1995), from lean mass and height. */
  ffmi: number | null;
}

export interface BodyModel {
  start: string;
  end: string;
  days: number;
  slopes: Record<MeasureKey, number>;
  /** How many tape days the personal slopes rest on. */
  tapeDays: number;
  at: (date: string) => BodyDay;
  weightAt: (date: string) => number | null;
  /** Shape at a target weight, scaled with your own slopes from a given day. */
  atWeight: (from: Girths, fromW: number, toW: number) => Girths;
}

/** Relative Fat Mass for men: 64 − 20 × height / waist (same units). */
export function rfmBodyFat(waistIn: number, heightCm: number) {
  return 64 - 20 * (heightCm / 2.54 / waistIn);
}

function interp(points: { x: number; y: number }[], x: number): number | null {
  if (!points.length) return null;
  if (x <= points[0].x) return points[0].y;
  const last = points[points.length - 1];
  if (x >= last.x) return last.y;
  let i = 1;
  while (points[i].x < x) i++;
  const a = points[i - 1], b = points[i];
  return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
}

/** Personal slope of ln(girth) on ln(weight), shrunk toward the prior. */
export function fitSlope(xs: number[], ys: number[], prior: number, lambda = PRIOR_WEIGHT) {
  const n = xs.length;
  if (n < 2) return prior;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); }
  return Math.max(-1, Math.min(2.5, (sxy + lambda * prior) / (sxx + lambda)));
}

export function buildBodyModel(weighIns: WeighIn[], measurements: Measurement[], settings: Pick<Settings, 'heightCm'> & { bodyRef?: BodyRef }, today: string): BodyModel {
  const h = settings.heightCm;
  const ws = weighIns.filter((w) => w.weight > 50 && w.weight < 600).slice().sort((a, b) => a.date.localeCompare(b.date));
  // 7-day average smooths water swings; interpolate between weigh-ins.
  const wPts = ws.map((w) => {
    const from = addDays(w.date, -6);
    const win = ws.filter((x) => x.date >= from && x.date <= w.date);
    return { x: dayNo(w.date), y: win.reduce((s, x) => s + x.weight, 0) / win.length };
  });
  const weightAt = (date: string) => interp(wPts, dayNo(date));
  const bfPts = ws.filter((w) => w.bodyFat != null && w.bodyFat > 2 && w.bodyFat < 60);
  const scaleAt = (date: string) => {
    const latest = bfPts.filter((w) => w.date <= date).pop();
    if (!latest || latest.date < addDays(date, -14)) return null;
    const win = bfPts.filter((w) => w.date > addDays(latest.date, -7) && w.date <= latest.date);
    return win.reduce((a, w) => a + w.bodyFat!, 0) / win.length;
  };

  const ms = measurements.slice().sort((a, b) => a.date.localeCompare(b.date));
  const tapeW = ms.map((m) => weightAt(m.date));
  const slopes = {} as Record<MeasureKey, number>;
  const resid = {} as Record<MeasureKey, { x: number; y: number }[]>;
  for (const k of MEASURE_KEYS) {
    const pts = ms.map((m, i) => ({ x: tapeW[i], y: m[k] })).filter((p): p is { x: number; y: number } => p.x != null && p.y > 0);
    slopes[k] = fitSlope(pts.map((p) => Math.log(p.x)), pts.map((p) => Math.log(p.y)), PRIOR_SLOPE[k]);
    resid[k] = ms.map((m, i) => ({ x: dayNo(m.date), y: Math.log(m[k]) - (tapeW[i] != null ? slopes[k] * Math.log(tapeW[i]!) : 0) }));
  }
  const noWeight = tapeW.some((w) => w == null);

  const girthsAt = (date: string): Girths | null => {
    if (!ms.length) return null;
    const w = weightAt(date);
    const x = dayNo(date);
    const g = {} as Girths;
    for (const k of MEASURE_KEYS) {
      if (noWeight || w == null) { g[k] = interp(ms.map((m) => ({ x: dayNo(m.date), y: m[k] })), x)!; continue; }
      g[k] = Math.exp(interp(resid[k], x)! + slopes[k] * Math.log(w));
    }
    return g;
  };

  const tapeFat = (g: Girths) => {
    const navy = navyBodyFat(g, h);
    const rfm = rfmBodyFat(g.waist, h);
    return { navy, rfm, mean: (navy + rfm) / 2 };
  };

  // Reference scan: shift the tape (or scale) estimate so it agrees with the scan on its day.
  const ref = settings.bodyRef && settings.bodyRef.bodyFat > 2 && settings.bodyRef.bodyFat < 60 ? settings.bodyRef : null;
  let tapeOffset: number | null = null, scaleOffset: number | null = null;
  if (ref) {
    const g = girthsAt(ref.date);
    if (g) tapeOffset = ref.bodyFat - tapeFat(g).mean;
    const s = scaleAt(ref.date);
    if (s != null) scaleOffset = ref.bodyFat - s;
  }

  const starts = [ws[0]?.date, ms[0]?.date].filter(Boolean) as string[];
  const start = starts.length ? starts.sort()[0] : today;
  const end = today > start ? today : start;

  const at = (date: string): BodyDay => {
    const m = girthsAt(date);
    const weight = weightAt(date);
    const x = dayNo(date);
    const fromTape = ms.length ? Math.min(...ms.map((t) => Math.abs(dayNo(t.date) - x))) : Infinity;
    const scale = scaleAt(date);
    const t = m ? tapeFat(m) : null;
    let bf: number | null = null;
    let bfSource: BodyDay['bfSource'] = null;
    let offset: number | null = null;
    if (t && tapeOffset != null) { offset = tapeOffset; bf = t.mean + tapeOffset; bfSource = 'scan'; }
    else if (!t && scale != null && scaleOffset != null) { offset = scaleOffset; bf = scale + scaleOffset; bfSource = 'scan'; }
    else if (t && scale != null) { bf = (t.mean + scale) / 2; bfSource = 'blend'; }
    else if (t) { bf = t.mean; bfSource = 'tape'; }
    else if (scale != null) { bf = scale; bfSource = 'scale'; }
    if (bf != null) bf = Math.max(3, Math.min(60, bf));
    const fatLb = bf != null && weight != null ? (weight * bf) / 100 : null;
    const leanLb = fatLb != null && weight != null ? weight - fatLb : null;
    const hm = h / 100;
    const ffmi = leanLb != null ? leanLb / 2.2046226 / (hm * hm) + 6.1 * (1.8 - hm) : null;
    return { date, m, weight, measured: fromTape === 0, fromTape, bf, bfSource, parts: { navy: t?.navy ?? null, rfm: t?.rfm ?? null, scale, offset }, fatLb, leanLb, ffmi };
  };

  const atWeight = (from: Girths, fromW: number, toW: number): Girths => {
    const r = toW / fromW;
    return Object.fromEntries(MEASURE_KEYS.map((k) => [k, from[k] * r ** slopes[k]])) as Girths;
  };

  return { start, end, days: dayNo(end) - dayNo(start), slopes, tapeDays: ms.length, at, weightAt, atWeight };
}

/** Change in each girth, in cm (positive = bigger). */
export function girthDelta(a: Girths, b: Girths): Record<MeasureKey, number> {
  return Object.fromEntries(MEASURE_KEYS.map((k) => [k, (b[k] - a[k]) * 2.54])) as Record<MeasureKey, number>;
}

/** Whether a change in this girth is the direction most people training want. */
export const WANT_SMALLER: Record<MeasureKey, boolean> = { neck: false, shoulders: false, chest: false, biceps: false, waist: true, hips: true, thigh: false, calf: false };

export function isoAddDays(iso: string, n: number) {
  return isoOf(dayNo(iso) + n);
}
