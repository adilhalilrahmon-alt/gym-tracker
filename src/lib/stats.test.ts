import { e1rm, weeklySets, streakWeeks, weekStart, liftSummary, heatmap, monthGrid, navyBodyFat, sevenDayAvg, stallSentence, dayNumber, bodyFatOn } from './stats';
import { parseWorkout } from './parser';
import type { Workout } from './store';

function wk(date: string, text: string, mins = 60): Workout {
  const start = new Date(date + 'T19:00:00');
  return {
    id: date,
    startedAt: start.toISOString(),
    endedAt: new Date(+start + mins * 60000).toISOString(),
    label: null,
    rawText: text,
    exercises: parseWorkout(text).exercises,
  };
}

describe('stats', () => {
  it('estimates 1RM with Epley', () => {
    expect(Math.round(e1rm(225, 5))).toBe(263);
    expect(e1rm(300, 1)).toBe(300);
  });

  it('weeks start on Monday', () => {
    expect(weekStart(new Date('2026-11-11T12:00:00'))).toBe('2026-11-09');
    expect(weekStart(new Date('2026-11-15T12:00:00'))).toBe('2026-11-09');
  });

  it('counts week streaks against the target', () => {
    const days = ['2026-10-26', '2026-10-27', '2026-10-29', '2026-10-30', '2026-11-02', '2026-11-03', '2026-11-05', '2026-11-06', '2026-11-09'];
    const ws = days.map((d) => wk(d, 'squat 225x5'));
    expect(streakWeeks(ws, 4, '2026-11-11')).toBe(2); // this week not hit yet, 2 prior weeks hit
  });

  it('adds up sets per week, keeping empty weeks in between', () => {
    const ws = [wk('2026-10-27', 'squat 225x5, 225x5'), wk('2026-11-09', 'bench 185x6'), wk('2026-11-11', 'bench 185x6, 185x6')];
    expect(weeklySets(ws, '2026-11-11')).toEqual([
      { week: '2026-10-26', sets: 2, sessions: 1 },
      { week: '2026-11-02', sets: 0, sessions: 0 },
      { week: '2026-11-09', sets: 3, sessions: 2 },
    ]);
    expect(weeklySets([], '2026-11-11')).toEqual([]);
  });

  it('turns dates into chart day numbers without a time-zone shift', () => {
    expect(dayNumber('1970-01-02')).toBe(1);
    expect(new Date(dayNumber('2026-11-11') * 864e5).toISOString().slice(0, 10)).toBe('2026-11-11');
  });

  it('flags a stalled lift', () => {
    const ws = ['2026-10-01', '2026-10-08', '2026-10-15', '2026-10-22'].map((d, i) => wk(d, `bench ${i === 0 ? 190 : 185}x6`));
    const l = liftSummary(ws, 'bench-press', '2026-10-23');
    expect(l.stalled).toBe(true);
    expect(l.best).toBeGreaterThan(l.current!);
    expect(l.bestDate).toBe('2026-10-01');
    expect(stallSentence(l)).toMatch(/latest est\. 1RM is \d+ lb.*best of \d+ lb/);
  });

  it('builds heat map and month grid', () => {
    const ws = [wk('2026-11-10', 'squat 225x5', 75)];
    const h = heatmap(ws, '2026-11-11');
    expect(h).toHaveLength(182);
    expect(h.find((c) => c.date === '2026-11-10')?.level).toBe(2);
    expect(h[h.length - 1].level).toBe(-1);
    const g = monthGrid(ws, 2026, 10, '2026-11-11');
    expect(g[0]?.day).toBe(1); // Nov 1, 2026 is a Sunday
    expect(g.find((d) => d?.day === 10)?.trained).toBe(true);
  });

  it('computes body fat and weight averages', () => {
    expect(navyBodyFat({ waist: 34, neck: 15.5 }, 185).toFixed(1)).toBe('15.3');
    const a = sevenDayAvg([
      { date: '2026-11-10', weight: 172, source: 'manual' },
      { date: '2026-11-11', weight: 171.2, source: 'manual' },
    ]);
    expect(a[1].avg).toBeCloseTo(171.6);
  });

  it('uses the 7-day scale average for body fat, tape when the scale is stale', () => {
    const m = { waist: 33.5, neck: 14.6 };
    const w = (date: string, bodyFat?: number) => ({ date, weight: 171, bodyFat, source: 'scale' as const });
    const ins = [w('2026-11-01', 25), w('2026-11-10', 22), w('2026-11-12', 21), w('2026-11-15', 23), w('2026-11-16')];
    const r = bodyFatOn(ins, m, 185, '2026-11-16')!;
    expect(r.source).toBe('scale');
    expect(r.value).toBeCloseTo(22, 5);
    expect(r.tape).toBeCloseTo(16.1, 1);
    expect(bodyFatOn([w('2026-10-01', 22)], m, 185, '2026-11-16')!.source).toBe('tape');
    expect(bodyFatOn([], null, 185, '2026-11-16')).toBeNull();
  });
});
