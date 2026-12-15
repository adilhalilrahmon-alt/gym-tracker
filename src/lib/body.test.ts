import { buildBodyModel, fitSlope, rfmBodyFat, PRIOR_SLOPE, dayNo, isoOf } from './body';
import type { Measurement, WeighIn } from './store';

const M = (date: string, waist: number, extra: Partial<Measurement> = {}): Measurement => ({ date, neck: 15.5, shoulders: 47, chest: 40, biceps: 14, waist, hips: 39, thigh: 23, calf: 15, ...extra });
const weighs = (from: string, n: number, start: number, perDay: number, bf?: number): WeighIn[] =>
  Array.from({ length: n }, (_, i) => ({ date: isoOf(dayNo(from) + i), weight: start + perDay * i, source: 'scale' as const, ...(bf != null ? { bodyFat: bf } : {}) }));

describe('body model', () => {
  it('computes Relative Fat Mass like the paper', () => {
    // 185 cm, 34 in waist (86.36 cm): 64 − 20 × 185/86.36
    expect(rfmBodyFat(34, 185)).toBeCloseTo(64 - 20 * (185 / 86.36), 1);
  });

  it('shrinks a slope with no spread to the prior', () => {
    expect(fitSlope([Math.log(170), Math.log(170)], [Math.log(34), Math.log(33)], 0.9)).toBeCloseTo(0.9, 5);
  });

  it('shows exactly what was measured on tape days', () => {
    const model = buildBodyModel(weighs('2026-11-01', 30, 180, -0.3), [M('2026-11-01', 36), M('2026-11-29', 34)], { heightCm: 185 }, '2026-11-30');
    expect(model.at('2026-11-01').m!.waist).toBeCloseTo(36, 6);
    expect(model.at('2026-11-29').m!.waist).toBeCloseTo(34, 6);
    expect(model.at('2026-11-01').measured).toBe(true);
    expect(model.at('2026-11-15').measured).toBe(false);
  });

  it('moves the shape with daily weight between tape days', () => {
    const ms = [M('2026-11-01', 36)];
    const model = buildBodyModel(weighs('2026-11-01', 40, 180, -0.25), ms, { heightCm: 185 }, '2026-12-10');
    const a = model.at('2026-11-01').m!, b = model.at('2026-12-10').m!;
    // Weight dropped ~5%: the waist shrinks and more than the calf does, in relative terms.
    expect(b.waist).toBeLessThan(a.waist - 1);
    expect(b.waist / a.waist).toBeLessThan(b.calf / a.calf);
    expect(model.slopes.waist).toBeCloseTo(PRIOR_SLOPE.waist, 5);
  });

  it('learns a personal slope from tape history', () => {
    // Waist barely moved while weight dropped 10 lb: the fitted slope falls below the prior.
    const ws = weighs('2026-09-01', 90, 185, -0.12);
    const ms = [M('2026-09-07', 35), M('2026-10-07', 34.9), M('2026-11-06', 34.8)];
    const model = buildBodyModel(ws, ms, { heightCm: 185 }, '2026-12-01');
    expect(model.slopes.waist).toBeLessThan(PRIOR_SLOPE.waist);
  });

  it('calibrates body fat to a reference scan', () => {
    const ws = weighs('2026-11-01', 30, 180, -0.2, 22);
    const ms = [M('2026-11-01', 36)];
    const plain = buildBodyModel(ws, ms, { heightCm: 185 }, '2026-11-30').at('2026-11-01');
    const cal = buildBodyModel(ws, ms, { heightCm: 185, bodyRef: { date: '2026-11-01', bodyFat: 27, method: 'dexa' } }, '2026-11-30');
    expect(plain.bfSource).toBe('blend');
    expect(cal.at('2026-11-01').bf).toBeCloseTo(27, 5);
    expect(cal.at('2026-11-01').bfSource).toBe('scan');
    expect(cal.at('2026-11-30').bf!).toBeLessThan(27);
    const d = cal.at('2026-11-30');
    expect(d.fatLb! + d.leanLb!).toBeCloseTo(d.weight!, 5);
  });

  it('works with weight only, and with tape only', () => {
    const w = buildBodyModel(weighs('2026-11-01', 5, 171, 0, 20), [], { heightCm: 185 }, '2026-11-05').at('2026-11-05');
    expect(w.m).toBeNull();
    expect(w.bf).toBeCloseTo(20, 5);
    const t = buildBodyModel([], [M('2026-11-01', 36), M('2026-11-11', 34)], { heightCm: 185 }, '2026-11-11').at('2026-11-06');
    expect(t.m!.waist).toBeCloseTo(35, 5);
    expect(t.weight).toBeNull();
  });
});
