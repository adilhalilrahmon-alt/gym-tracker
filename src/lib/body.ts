// What your body was made of on any day, and the tape numbers that go with it.
//
// The old version moved every measurement with body weight alone, so losing muscle and losing fat
// looked the same, and a second scan replaced the first. This one runs the other way round:
//
//   scans, tape and scale  ->  fat and lean mass that day  ->  each girth  ->  the 3D figure
//
// - Scans (DEXA, Bod Pod) are exact on their day and every one is kept. Between two scans the
//   split moves from one to the other; after the last one, new weight is split into fat and lean
//   with a share that starts at 75% fat and leans toward what your own scans have shown.
// - Each girth grows with fat and lean mass in its own way: the waist mostly with fat, arms and
//   shoulders mostly with lean. When a scan gives limb muscle (ALMI), limbs follow that.
// - A tape day is exact. What the masses can't explain is kept as a personal offset and blended
//   between tape days.
import { MEASURE_KEYS, type Measurement, type MeasureKey, type Scan, type Settings, type WeighIn } from './store';
import { addDays, navyBodyFat } from './stats';

export type Girths = Record<MeasureKey, number>;
export type { Scan };

/** % change in a girth for a 1% change in fat mass (f) and lean mass (l). `limb` follows limb muscle. */
export const RESPONSE: Record<MeasureKey, { f: number; l: number; limb?: boolean }> = {
  neck: { f: 0.08, l: 0.35 }, shoulders: { f: 0.08, l: 0.36 }, chest: { f: 0.14, l: 0.38 }, biceps: { f: 0.13, l: 0.42, limb: true },
  waist: { f: 0.27, l: 0.3 }, hips: { f: 0.18, l: 0.22 }, thigh: { f: 0.18, l: 0.36, limb: true }, calf: { f: 0.08, l: 0.32, limb: true },
};
/** An average man's tape in inches at REF, used until you measure yourself. */
const REF = { heightCm: 178, fatLb: 35.3, leanLb: 141.1, limbShare: 0.43 };
const REF_TAPE: Girths = { neck: 15.2, shoulders: 46.3, chest: 39.6, biceps: 13.6, waist: 34.8, hips: 38.9, thigh: 21.6, calf: 14.7 };

/** Share of a weight change that is fat, before your own scans say otherwise, and how firmly it is held (lb squared). */
const FAT_SHARE = 0.75, FAT_SHARE_HOLD = 16;
/** Smaller changes than this between two scans can be the scanner, food or water (lb). */
export const SCAN_NOISE = { fat: 2, lean: 2.5 };

const DAY = 864e5, LB = 2.2046226;
export const dayNo = (iso: string) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY);
export const isoOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
export const isoAddDays = (iso: string, n: number) => isoOf(dayNo(iso) + n);

export type FatSource = 'scan' | 'between' | 'since' | 'tape' | 'scale';
export interface BodyDay {
  date: string;
  /** Tape numbers in inches: yours on a tape day, worked out on any other. */
  m: Girths;
  weight: number | null;
  taped: boolean;
  /** Days to the nearest tape day; null when you have never measured. */
  fromTape: number | null;
  bf: number | null;
  /** Where the fat number comes from: on a scan day, between two, since the last, or no scan at all. */
  bfSource: FatSource | null;
  fatLb: number | null;
  leanLb: number | null;
  /** Height-adjusted fat-free mass index (Kouri 1995). */
  ffmi: number | null;
}

export interface BodyModel {
  start: string;
  end: string;
  days: number;
  tapeDays: number;
  scans: Scan[];
  /** Personal fat share of weight change, 0–1. */
  fatShare: number;
  at: (date: string) => BodyDay;
  weightAt: (date: string) => number | null;
  /** The same body at another weight, with the change split by your fat share. */
  atWeight: (from: BodyDay, toW: number) => BodyDay;
}

/** Relative Fat Mass for men (Woolcott & Bergman 2018): 64 − 20 × height / waist. */
export function rfmBodyFat(waistIn: number, heightCm: number) {
  return 64 - 20 * (heightCm / 2.54 / waistIn);
}

export function interp(points: { x: number; y: number }[], x: number): number | null {
  if (!points.length) return null;
  if (x <= points[0].x) return points[0].y;
  const last = points[points.length - 1];
  if (x >= last.x) return last.y;
  let i = 1;
  while (points[i].x < x) i++;
  const a = points[i - 1], b = points[i];
  return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
}

const okFat = (n: number | undefined): n is number => n != null && n > 2 && n < 60;

/** Every scan you have, oldest first. A single result saved by an older version counts as one. */
export function scansOf(s: Pick<Settings, 'scans' | 'bodyRef'>): Scan[] {
  const all = s.scans ?? (s.bodyRef ? [s.bodyRef] : []);
  return all.filter((x) => okFat(x.bodyFat) && /^\d{4}-\d\d-\d\d$/.test(x.date)).slice().sort((a, b) => a.date.localeCompare(b.date));
}

/** Your fat share of weight change: consecutive scans pull the starting value toward what they showed. */
export function fatShareOf(comp: { w: number; fat: number }[]): number {
  let xy = FAT_SHARE_HOLD * FAT_SHARE, xx = FAT_SHARE_HOLD;
  for (let i = 1; i < comp.length; i++) { const dw = comp[i].w - comp[i - 1].w; xy += dw * (comp[i].fat - comp[i - 1].fat); xx += dw * dw; }
  return Math.max(0, Math.min(1, xy / xx));
}

export function buildBodyModel(weighIns: WeighIn[], measurements: Measurement[], settings: Pick<Settings, 'heightCm' | 'scans' | 'bodyRef'>, today: string): BodyModel {
  const h = settings.heightCm, hm = h / 100;
  const scans = scansOf(settings);

  // ---- weight: the 7-day average, with a scan's own weight where no weigh-in is near it ----
  const ws = weighIns.filter((w) => w.weight > 50 && w.weight < 600).map((w) => ({ date: w.date, weight: w.weight, bodyFat: w.bodyFat }));
  for (const s of scans) if (s.weight && !ws.some((w) => Math.abs(dayNo(w.date) - dayNo(s.date)) <= 3)) ws.push({ date: s.date, weight: s.weight, bodyFat: undefined });
  ws.sort((a, b) => a.date.localeCompare(b.date));
  const wPts = ws.map((w) => {
    const from = addDays(w.date, -6);
    const win = ws.filter((x) => x.date >= from && x.date <= w.date);
    return { x: dayNo(w.date), y: win.reduce((s, x) => s + x.weight, 0) / win.length };
  });
  const weightAt = (date: string) => interp(wPts, dayNo(date));

  // ---- body fat anchors: scans if there are any, otherwise tape days, otherwise the scale ----
  const ms = measurements.slice().sort((a, b) => a.date.localeCompare(b.date));
  const scaleBf = ws.filter((w) => okFat(w.bodyFat));
  const scaleAt = (date: string) => {
    const latest = scaleBf.filter((w) => w.date <= date).pop();
    if (!latest || latest.date < addDays(date, -14)) return null;
    const win = scaleBf.filter((w) => w.date > addDays(latest.date, -7) && w.date <= latest.date);
    return win.reduce((a, w) => a + w.bodyFat!, 0) / win.length;
  };
  const tapeBf = (m: Pick<Measurement, 'waist' | 'neck'>) => Math.max(3, (navyBodyFat(m, h) + rfmBodyFat(m.waist, h)) / 2);
  const useScans = scans.length > 0, useTape = !useScans && ms.length > 0;
  const anchors = (useScans ? scans.map((s) => ({ x: dayNo(s.date), y: s.bodyFat }))
    : useTape ? ms.map((m) => { const s = scaleAt(m.date); return { x: dayNo(m.date), y: s == null ? tapeBf(m) : (tapeBf(m) + s) / 2 }; })
      : [...new Set(scaleBf.map((w) => w.date))].map((d) => ({ x: dayNo(d), y: scaleAt(d)! })));
  const anchorW = anchors.map((a) => ({ x: a.x, y: interp(wPts, a.x) ?? 0 }));
  const share = useScans ? fatShareOf(anchors.map((a, i) => ({ w: anchorW[i].y, fat: (anchorW[i].y * a.y) / 100 }))) : FAT_SHARE;
  const fatAt = (x: number, w: number): number | null => {
    if (!anchors.length) return null;
    const w0 = interp(anchorW, x)!, bf0 = interp(anchors, x)!;
    return Math.max(w * 0.03, Math.min(w * 0.6, (w0 * bf0) / 100 + share * (w - w0)));
  };
  const firstA = anchors[0]?.x, lastA = anchors[anchors.length - 1]?.x;

  // ---- limb muscle as a share of lean mass, from scans that report ALMI ----
  const limbPts = scans.filter((s) => s.almi && s.almi > 3 && s.almi < 14).map((s) => {
    const w = interp(wPts, dayNo(s.date));
    return { x: dayNo(s.date), y: w ? (s.almi! * hm * hm * LB) / (w * (1 - s.bodyFat / 100)) : 0 };
  }).filter((p) => p.y > 0.25 && p.y < 0.6);
  const limbAt = (x: number) => interp(limbPts, x) ?? REF.limbShare;

  // ---- girths ----
  type Comp = { fat: number; lean: number; limb: number };
  const compAt = (x: number): Comp | null => { const w = interp(wPts, x); if (w == null) return null; const fat = fatAt(x, w) ?? w * 0.2; return { fat, lean: w - fat, limb: limbAt(x) }; };
  const drive = (k: MeasureKey, c: Comp) => {
    const r = RESPONSE[k], part = r.limb ? c.limb / REF.limbShare : (1 - c.limb) / (1 - REF.limbShare);
    return r.f * Math.log(c.fat / REF.fatLb) + r.l * Math.log((c.lean * part) / REF.leanLb);
  };
  const tall = 0.5 * Math.log(REF.heightCm / h);
  const own = {} as Record<MeasureKey, { x: number; y: number }[]>;
  for (const k of MEASURE_KEYS) own[k] = ms.map((m) => { const x = dayNo(m.date), c = compAt(x); return { x, y: Math.log(m[k] / REF_TAPE[k]) - (c ? drive(k, c) : 0) }; });
  const girths = (x: number, c: Comp | null): Girths => Object.fromEntries(MEASURE_KEYS.map((k) => [k, REF_TAPE[k] * Math.exp((interp(own[k], x) ?? tall) + (c ? drive(k, c) : 0))])) as Girths;

  const starts = [ws[0]?.date, ms[0]?.date, scans[0]?.date].filter(Boolean) as string[];
  const start = starts.length ? starts.sort()[0] : today;
  const end = today > start ? today : start;

  const describe = (date: string, x: number, w: number | null, c: Comp | null): BodyDay => {
    const fromTape = ms.length ? Math.min(...ms.map((t) => Math.abs(dayNo(t.date) - x))) : null;
    const known = c != null && w != null && anchors.length > 0;
    const leanLb = known ? c.lean : null;
    return {
      date, m: girths(x, c), weight: w, taped: fromTape === 0, fromTape,
      bf: known ? (c.fat / w) * 100 : null,
      bfSource: !known ? null : useScans ? (anchors.some((a) => a.x === x) ? 'scan' : x > lastA ? 'since' : x < firstA ? 'since' : 'between') : useTape ? 'tape' : 'scale',
      fatLb: known ? c.fat : null, leanLb,
      ffmi: leanLb != null ? leanLb / LB / (hm * hm) + 6.1 * (1.8 - hm) : null,
    };
  };
  const at = (date: string) => { const x = dayNo(date); return describe(date, x, interp(wPts, x), compAt(x)); };
  const atWeight = (from: BodyDay, toW: number): BodyDay => {
    const x = dayNo(from.date), c = compAt(x);
    if (!c || from.weight == null) return from;
    const fat = Math.max(toW * 0.05, c.fat + share * (toW - from.weight));
    return { ...describe(from.date, x, toW, { fat, lean: toW - fat, limb: c.limb }), taped: false };
  };
  return { start, end, days: dayNo(end) - dayNo(start), tapeDays: ms.length, scans, fatShare: share, at, weightAt, atWeight };
}

/** Whether a change in this girth is the direction most people training want. */
export const WANT_SMALLER: Record<MeasureKey, boolean> = { neck: false, shoulders: false, chest: false, biceps: false, waist: true, hips: true, thigh: false, calf: false };

export interface Verdict { head: string; detail: string; tone: 'good' | 'flat' | 'watch' }

/** What the change between two days amounts to, in plain words and without rounding it up. */
export function verdict(a: BodyDay, b: BodyDay, fmt: (lb: number) => string): Verdict | null {
  if (a.fatLb == null || b.fatLb == null || a.leanLb == null || b.leanLb == null) return null;
  const fat = b.fatLb - a.fatLb, lean = b.leanLb - a.leanLb, w = fat + lean;
  const both = `${fat > 0 ? 'Fat up' : 'Fat down'} ${fmt(Math.abs(fat))}, lean ${lean > 0 ? 'up' : 'down'} ${fmt(Math.abs(lean))}.`;
  const smallFat = Math.abs(fat) < SCAN_NOISE.fat, smallLean = Math.abs(lean) < SCAN_NOISE.lean;
  if (smallFat && smallLean) return { head: 'About the same body', detail: `${both} Changes this small can be water, food or the scanner.`, tone: 'flat' };
  if (fat < 0 && !smallFat && (lean > 0 || smallLean)) return { head: lean > 0 && !smallLean ? 'Leaner and more muscular' : 'You lost fat and kept your muscle', detail: both, tone: 'good' };
  if (lean > 0 && !smallLean && (smallFat || fat < 0)) return { head: 'You added lean mass', detail: `${both} Lean mass includes water.`, tone: 'good' };
  if (w < 0 && lean < 0) {
    const part = Math.round((lean / w) * 100);
    if (part > 40) return { head: part >= 60 ? 'Most of what you lost was lean' : 'Close to half of what you lost was lean', detail: `${both}${smallFat ? ' The fat change is too small to be sure of.' : ''} Lean mass includes water, so one more scan will tell you more.`, tone: 'watch' };
    return { head: 'Mostly fat, with some lean', detail: both, tone: 'good' };
  }
  if (w > 0 && fat > lean) return { head: 'Most of what you gained was fat', detail: both, tone: 'watch' };
  if (w > 0) return { head: 'You gained more lean than fat', detail: `${both} Lean mass includes water.`, tone: 'good' };
  return { head: 'A mixed change', detail: both, tone: 'flat' };
}
