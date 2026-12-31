// Fake data the tester starts with. Each task picks one seed by name.
// It's written into the app's localStorage before the page loads, exactly as real data would be.

const day = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  d.setHours(19, 0, 0, 0);
  return d;
};
const iso = (d) => d.toISOString();
// Local calendar date (not UTC), so an evening session doesn't land on tomorrow.
const date = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function workout(offset, label, exercises, minutes = 65) {
  const start = day(offset);
  return {
    id: `seed-${offset}`,
    startedAt: iso(start),
    endedAt: iso(new Date(+start + minutes * 60000)),
    label,
    rawText: '',
    exercises,
    updatedAt: iso(start),
  };
}
const ex = (name, key, sets, perHand = false) => ({ name, key, perHand, bodyweight: false, sets: sets.map(([weight, reps]) => ({ weight, reps })), flags: [] });

const settings = { goalWeight: 160, weeklyTarget: 4, heightCm: 185, pinned: ['squat', 'bench-press'], reminderTime: '07:30', maxHr: 189 };
const base = { version: 1, measurements: [], settings, active: null, tombstones: [], insights: [] };

// Half a year of steady training with two scans, for looking at every page with plenty of history.
function halfYear() {
  const wave = (i, a) => Math.sin(i * 12.9898 + a) * 0.5; // repeatable wobble
  const lift = (from, to, t, step = 5) => Math.round((from + (to - from) * t) / step) * step;
  const DAYS = 190, workouts = [], weighIns = [];
  const plan = [
    (t) => ['Push Day', [ex('Bench Press', 'bench-press', [[lift(135, 185, t), 6], [lift(135, 185, t), 6], [lift(130, 175, t), 7]]), ex('Overhead Press', 'overhead-press', [[lift(75, 105, t), 8], [lift(75, 100, t), 8]]), ex('Lateral Raise', 'lateral-raise', [[lift(12.5, 22.5, t, 2.5), 14], [lift(12.5, 20, t, 2.5), 12]], true), ex('Tricep Pushdown', 'tricep-pushdown', [[lift(40, 60, t), 12], [lift(40, 60, t), 10]])]],
    (t) => ['Pull Day', [ex('Lat Pulldown', 'lat-pulldown', [[lift(110, 150, t), 10], [lift(110, 145, t), 9]]), ex('Barbell Row', 'barbell-row', [[lift(105, 150, t), 8], [lift(105, 150, t), 8]]), ex('Bicep Curl', 'bicep-curl', [[lift(20, 32.5, t, 2.5), 10], [lift(20, 30, t, 2.5), 10]], true)]],
    (t) => ['Leg Day', [ex('Squat', 'squat', [[lift(155, 245, t), 5], [lift(155, 235, t), 5], [lift(145, 215, t), 7]]), ex('Romanian Deadlift', 'romanian-deadlift', [[lift(135, 205, t), 8], [lift(135, 205, t), 8]]), ex('Leg Extension', 'leg-extension', [[lift(80, 125, t), 12], [lift(80, 120, t), 11]]), ex('Calf Raise', 'calf-raise', [[lift(90, 140, t), 14], [lift(90, 140, t), 12]])]],
  ];
  let n = 0;
  for (let i = -DAYS; i < 0; i++) {
    const t = 1 + i / DAYS, d = day(i), wd = d.getDay();
    if (i % 7 !== -3 && i % 11 !== -2) weighIns.push({ date: date(d), weight: Math.round((204 - 21 * t + 2.4 * wave(i, 1)) * 10) / 10, source: 'scale' });
    if ([1, 2, 4, 6].includes(wd) && !(i > -76 && i < -66) && Math.abs(wave(i, 3)) < 0.47) {
      const [label, list] = plan[n % 3](Math.min(1, t * 1.02));
      const w = workout(i, label, list, 55 + Math.round(20 * Math.abs(wave(i, 5))));
      if (n % 2) { const series = Array.from({ length: 60 }, (_, q) => Math.round(112 + 26 * Math.sin(q / 4) + 10 * wave(q, i))); w.hr = { avg: 118, max: Math.max(...series), series, samples: 3600 }; }
      workouts.push(w); n++;
    }
  }
  weighIns.push({ date: date(day(0)), weight: 183.2, source: 'scale' });
  return {
    ...base, workouts, weighIns,
    measurements: [
      { date: date(day(-170)), neck: 16.2, shoulders: 49, chest: 43, biceps: 14.2, waist: 39.5, hips: 42.5, thigh: 24.5, calf: 15.6 },
      { date: date(day(-20)), neck: 15.6, shoulders: 49.4, chest: 42, biceps: 14.5, waist: 35.6, hips: 40.2, thigh: 23.7, calf: 15.4 },
    ],
    settings: { ...settings, heightCm: 178, goalWeight: 175, age: 31, scans: [
      { date: date(day(-168)), bodyFat: 28.5, method: 'dexa', weight: 202, almi: 8.3 },
      { date: date(day(-12)), bodyFat: 20.8, method: 'dexa', weight: 184.5, almi: 8.4 },
    ] },
  };
}

export const SEEDS = {
  // One very first open: nothing at all.
  none: { ...base, workouts: [], weighIns: [], settings: { ...settings } },
  'half-year': halfYear(),
  // Started weighing in last month, with one scan from long before that.
  'late-start': { ...halfYear(), weighIns: halfYear().weighIns.slice(-40).map((w) => ({ ...w, weight: Math.round((w.weight + 14) * 10) / 10 })), workouts: halfYear().workouts.slice(-14),
    measurements: halfYear().measurements.slice(-1),
    settings: { ...halfYear().settings, goalWeight: 180, scans: [
      { date: date(day(-131)), bodyFat: 25.1, method: 'dexa', weight: 214, almi: 9.4 },
      { date: date(day(-9)), bodyFat: 24.3, method: 'dexa', weight: 198.5, almi: 8.7 },
    ] } },

  // Brand-new user: one weigh-in, nothing else.
  empty: { ...base, workouts: [], weighIns: [{ date: date(day(0)), weight: 171.2, source: 'manual' }] },

  // Three weeks of training, with bench stuck at 185x6.
  'three-weeks': {
    ...base,
    measurements: [{ date: date(day(-14)), neck: 15.5, shoulders: 47, chest: 40, biceps: 14, waist: 34.5, hips: 39.5, thigh: 23, calf: 15 }],
    weighIns: Array.from({ length: 21 }, (_, i) => ({ date: date(day(-20 + i)), weight: Math.round((174.5 - i * 0.15 + (i % 3 ? 0 : 0.4)) * 10) / 10, source: 'scale' })),
    workouts: [
      workout(-20, 'Push Day', [ex('Bench Press', 'bench-press', [[180, 6], [180, 6]]), ex('Overhead Press', 'overhead-press', [[95, 8]])]),
      workout(-18, 'Leg Day', [ex('Squat', 'squat', [[205, 5], [185, 6]]), ex('Leg Extension', 'leg-extension', [[100, 12], [100, 10]])]),
      workout(-16, 'Pull Day', [ex('Lat Pulldown', 'lat-pulldown', [[130, 10], [130, 9]]), ex('Barbell Row', 'barbell-row', [[135, 8], [135, 8]]), ex('Bicep Curl', 'bicep-curl', [[25, 12], [25, 10]], true)]),
      workout(-15, 'Push Day', [ex('Bench Press', 'bench-press', [[190, 6], [185, 6]])]),
      workout(-13, 'Leg Day', [ex('Squat', 'squat', [[215, 5], [185, 6]])]),
      workout(-10, 'Push Day', [ex('Bench Press', 'bench-press', [[185, 6], [185, 5]])]),
      workout(-8, 'Leg Day', [ex('Squat', 'squat', [[220, 5], [185, 6]])]),
      workout(-5, 'Push Day', [ex('Bench Press', 'bench-press', [[185, 6], [185, 6]])]),
      workout(-3, 'Leg Day', [ex('Squat', 'squat', [[225, 5], [185, 6]]), ex('Leg Extension', 'leg-extension', [[105, 12], [105, 11]])]),
      workout(-2, 'Pull Day', [ex('Lat Pulldown', 'lat-pulldown', [[135, 10], [135, 8]]), ex('Barbell Row', 'barbell-row', [[140, 8], [135, 8]]), ex('Bench', 'bench', [[135, 10]])]),
      workout(-1, 'Push Day', [ex('Bench Press', 'bench-press', [[185, 6], [180, 6]]), ex('Lateral Raise', 'lateral-raise', [[20, 15], [20, 12]], true)]),
    ],
  },
};
