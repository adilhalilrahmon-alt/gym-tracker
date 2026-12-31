import { buildBodyModel, dayNo, fatShareOf, isoOf, rfmBodyFat, scansOf, verdict } from './body';
import type { Measurement, Scan, WeighIn } from './store';

// Every number here is made up.
const M = (date: string, waist: number, extra: Partial<Measurement> = {}): Measurement => ({ date, neck: 15.5, shoulders: 47, chest: 40, biceps: 14, waist, hips: 39, thigh: 23, calf: 15, ...extra });
const weighs = (from: string, n: number, start: number, perDay: number, bf?: number): WeighIn[] =>
  Array.from({ length: n }, (_, i) => ({ date: isoOf(dayNo(from) + i), weight: start + perDay * i, source: 'scale' as const, ...(bf != null ? { bodyFat: bf } : {}) }));
const scan = (date: string, bodyFat: number, weight: number, almi?: number): Scan => ({ date, bodyFat, weight, almi, method: 'dexa' });
const H = { heightCm: 180 };

describe('body model', () => {
  it('computes Relative Fat Mass like the paper', () => {
    expect(rfmBodyFat(34, 185)).toBeCloseTo(64 - 20 * (185 / 86.36), 1);
  });

  it('shows exactly what was measured on tape days', () => {
    const model = buildBodyModel(weighs('2026-05-01', 30, 190, -0.3), [M('2026-05-01', 36), M('2026-05-29', 34)], H, '2026-05-30');
    expect(model.at('2026-05-01').m.waist).toBeCloseTo(36, 6);
    expect(model.at('2026-05-29').m.waist).toBeCloseTo(34, 6);
    expect(model.at('2026-05-01').taped).toBe(true);
    expect(model.at('2026-05-15').fromTape).toBe(14);
  });

  it('keeps every scan and is exact on each', () => {
    const scans = [scan('2026-03-01', 24, 200), scan('2026-06-01', 20, 190)];
    const model = buildBodyModel([], [], { ...H, scans }, '2026-06-10');
    const a = model.at('2026-03-01'), b = model.at('2026-06-01');
    expect(model.start).toBe('2026-03-01');
    expect(a.bf!).toBeCloseTo(24, 6);
    expect(b.bf!).toBeCloseTo(20, 6);
    expect(a.fatLb!).toBeCloseTo(48, 6);
    expect(b.leanLb!).toBeCloseTo(152, 6);
    expect(a.bfSource).toBe('scan');
    expect(model.at('2026-04-10').bfSource).toBe('between');
    expect(model.at('2026-06-09').bfSource).toBe('since');
  });

  it('losing fat shows at the waist first, losing lean at the arms', () => {
    const run = (bf2: number) => { const m = buildBodyModel([], [], { ...H, scans: [scan('2026-03-01', 24, 200), scan('2026-06-01', bf2, 190)] }, '2026-06-01'); return { a: m.at('2026-03-01').m, b: m.at('2026-06-01').m }; };
    const fatLoss = run(20), leanLoss = run(25.263); // same weight change: all fat, or all lean
    const pct = (r: { a: Record<string, number>; b: Record<string, number> }, k: string) => (r.b[k] / r.a[k] - 1) * 100;
    expect(pct(fatLoss, 'waist')).toBeLessThan(pct(fatLoss, 'biceps') - 1);
    expect(pct(leanLoss, 'biceps')).toBeLessThan(pct(leanLoss, 'waist') - 0.5);
  });

  it('follows limb muscle when a scan reports it', () => {
    const b = buildBodyModel([], [], { ...H, scans: [scan('2026-03-01', 20, 190, 8.6), scan('2026-06-01', 20, 190, 8)] }, '2026-06-01');
    const p = b.at('2026-03-01').m, q = b.at('2026-06-01').m;
    expect(q.thigh).toBeLessThan(p.thigh);
    expect(q.chest).toBeGreaterThan(p.chest); // same lean mass, so what left the limbs is in the trunk
  });

  it('splits weight after the last scan with a share your scans teach it', () => {
    expect(fatShareOf([{ w: 200, fat: 48 }])).toBeCloseTo(0.75, 6);
    expect(fatShareOf([{ w: 200, fat: 48 }, { w: 190, fat: 46 }])).toBeLessThan(0.5);
    const m = buildBodyModel([...weighs('2026-06-01', 7, 190, 0), ...weighs('2026-06-20', 10, 184, 0)], [], { ...H, scans: [scan('2026-06-07', 20, 190)] }, '2026-06-29');
    const a = m.at('2026-06-07'), b = m.at('2026-06-29');
    expect(a.fatLb! - b.fatLb!).toBeCloseTo(0.75 * 6, 1);
  });

  it('reads the one scan an older version saved', () => {
    expect(scansOf({ bodyRef: { date: '2026-01-02', bodyFat: 22, method: 'dexa' } })).toHaveLength(1);
    expect(scansOf({ bodyRef: { date: '2026-01-02', bodyFat: 22, method: 'dexa' }, scans: [] })).toHaveLength(0);
  });

  it('works with weight only, tape only, and nothing', () => {
    const w = buildBodyModel(weighs('2026-05-01', 5, 171, 0, 20), [], H, '2026-05-05').at('2026-05-05');
    expect(w.bf!).toBeCloseTo(20, 5);
    expect(w.fromTape).toBeNull();
    expect(w.m.waist).toBeGreaterThan(28);
    const t = buildBodyModel([], [M('2026-05-01', 36), M('2026-05-11', 34)], H, '2026-05-11').at('2026-05-06');
    expect(t.m.waist).toBeCloseTo(35, 1);
    expect(t.weight).toBeNull();
    expect(buildBodyModel([], [], H, '2026-05-01').at('2026-05-01').m.chest).toBeCloseTo(39.4, 0);
  });

  it('says plainly what a change was', () => {
    const m = (bf2: number, w2: number) => { const x = buildBodyModel([], [], { ...H, scans: [scan('2026-03-01', 24, 200), scan('2026-06-01', bf2, w2)] }, '2026-06-01'); return verdict(x.at('2026-03-01'), x.at('2026-06-01'), (n) => n.toFixed(1))!; };
    expect(m(20, 190).tone).toBe('good');
    expect(m(24.5, 193).head).toMatch(/lean/);
    expect(m(24.5, 193).tone).toBe('watch');
    expect(m(24, 200).tone).toBe('flat');
    expect(m(26, 208).head).toMatch(/fat/);
  });
});
