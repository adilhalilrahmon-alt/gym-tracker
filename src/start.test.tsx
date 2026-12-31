// Every page must draw with whatever data a phone may hold: a blank screen is the worst fault this app can have.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
// @ts-expect-error plain JS sample data
import { SEEDS } from '../e2e/seed.mjs';

vi.mock('./lib/config', () => ({ SUPABASE_URL: '', SUPABASE_KEY: '', APP_URL: '' }));

const KEY = 'gym-tracker:v1';
let box: Record<string, string> = {};
let blocked = false;
const storage = {
  getItem: (k: string) => { if (blocked) throw new Error('SecurityError'); return box[k] ?? null; },
  setItem: (k: string, v: string) => { if (blocked) throw new Error('SecurityError'); box[k] = v; },
  removeItem: (k: string) => { delete box[k]; },
};
beforeEach(() => {
  box = {}; blocked = false;
  vi.resetModules();
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }), localStorage: storage, addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal('location', { hash: '', pathname: '/', search: '', protocol: 'https:' });
});

async function drawAll() {
  const [{ App }, { Today }, { Lifts }, { Body }, { Streak }, { Logger }, { Coach }, { Settings }, { LiftDetail }, store] = await Promise.all([
    import('./App'), import('./screens/Today'), import('./screens/Lifts'), import('./screens/Body'), import('./screens/Streak'), import('./screens/Logger'),
    import('./screens/Coach'), import('./screens/Settings'), import('./components/LiftDetail'), import('./lib/store'),
  ]);
  const no = () => {};
  const pages: [string, ReactElement][] = [
    ['App', <App />], ['Today', <Today onWeight={no} onGo={no} onLift={no} onLog={no} onCoach={no} onSettings={no} />], ['Lifts', <Lifts onLift={no} onLog={no} onSettings={no} />],
    ['Body', <Body onWeight={no} onSettings={no} />], ['Streak', <Streak onLift={no} onSettings={no} />], ['Logger', <Logger onClose={no} />], ['Coach', <Coach onClose={no} onSettings={no} />], ['Settings', <Settings onClose={no} />],
    ...[...new Set(['squat', 'never-logged', ...store.getState().workouts.flatMap((w) => w.exercises.map((e) => e.key))])].slice(0, 12).map((k): [string, ReactElement] => [`Lift ${k}`, <LiftDetail liftKey={k} onClose={no} onLog={no} />]),
  ];
  const bad: string[] = [];
  for (const [name, el] of pages) { try { if (renderToString(el).length < 100) bad.push(`${name}: empty`); } catch (e) { bad.push(`${name}: ${(e as Error).message}`); } }
  expect(bad).toEqual([]);
  return store;
}
const put = (s: unknown) => { box[KEY] = typeof s === 'string' ? s : JSON.stringify(s); };
const full = () => structuredClone(SEEDS['half-year']);
const day = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const TAPE = { neck: 15, shoulders: 48, chest: 40, biceps: 14, waist: 34, hips: 39, thigh: 23, calf: 15 };

describe('starting up', () => {
  for (const name of Object.keys(SEEDS)) it(`with the ${name} sample`, async () => { put(SEEDS[name]); await drawAll(); });
  it('with nothing saved', async () => { await drawAll(); });
  it('with storage blocked', async () => { blocked = true; await drawAll(); });
  it('with only a version', async () => { put({ version: 1 }); await drawAll(); });
  it('with null lists', async () => { put({ version: 1, workouts: null, weighIns: null, measurements: null, settings: null, active: null, tombstones: null, insights: null }); await drawAll(); });
  it('with every list empty', async () => { put({ ...full(), workouts: [], weighIns: [], measurements: [], insights: [] }); await drawAll(); });
  it('with one tape and no scans', async () => { const s = full(); delete s.settings.scans; delete s.settings.bodyRef; put({ ...s, measurements: [{ date: day(3), ...TAPE }] }); await drawAll(); });
  it('with an old single scan', async () => { const s = full(); delete s.settings.scans; s.settings.bodyRef = { date: day(20), bodyFat: 21, method: 'dexa' }; put(s); await drawAll(); });
  it('with a scan newer than every weigh-in', async () => { const s = full(); s.settings.scans = [{ date: day(0), bodyFat: 20, method: 'dexa', almi: 8 }]; put({ ...s, weighIns: [{ date: day(90), weight: 180, source: 'manual' }] }); await drawAll(); });
  it('with weigh-ins only, all on one day', async () => { put({ version: 1, workouts: [], measurements: [], weighIns: [{ date: day(0), weight: 180, source: 'scale', bodyFat: 19 }], settings: {} }); await drawAll(); });
  for (const text of ['', 'Leg day:\n', 'Leg day:\nsquat 225x5, 185x6\n???\n', 'x5', 'bench'])
    it(`with an unfinished workout: ${JSON.stringify(text)}`, async () => { put({ ...full(), active: { startedAt: new Date(Date.now() - 30 * 36e5).toISOString(), text } }); await drawAll(); });
  it('with an unfinished workout that has no text', async () => { put({ ...full(), active: { startedAt: new Date().toISOString() } }); await drawAll(); });
  it('with settings from another version', async () => { const s = full(); put({ ...s, settings: { ...s.settings, pinned: null, goalWeight: null, weeklyTarget: '4', heightCm: '180', frozenWeeks: null, customLifts: null, liftAliases: null, scans: [{ date: null, bodyFat: 20 }, null], bodyRef: {}, tz: 'nowhere', avatar: null } }); await drawAll(); });
  it('with pins that were never logged', async () => { const s = full(); s.settings.pinned = ['gone', 'also-gone']; put(s); await drawAll(); });
  it('with damaged entries', async () => {
    const s = full();
    s.workouts.push(null, {}, { id: 'a', startedAt: 'soon' }, { id: 'b', startedAt: new Date().toISOString() }, { id: 'c', startedAt: new Date().toISOString(), endedAt: null, label: null, exercises: [{ name: 'Squat' }, { key: 'bench-press', sets: null }, null] }, { id: 'd', startedAt: new Date().toISOString(), endedAt: new Date().toISOString(), label: 'Empty', rawText: '', exercises: [{ name: 'Squat', key: 'squat', perHand: false, bodyweight: false, sets: [], flags: [] }] });
    s.weighIns.push(null, { date: day(1), weight: '181.4', source: 'scale' }, { date: 'x', weight: 3 }, { weight: 180 });
    s.measurements.push({ date: day(2), waist: 34 }, null);
    s.insights = [{ id: 'x' }, null, { id: 'w-b', kind: 'workout', ref: null, text: '', created_at: new Date().toISOString() }];
    put(s);
    await drawAll();
    expect(box[`${KEY}:rescue`]).toBe(JSON.stringify(s)); // the original is kept
  });
  it('with text that is not data, which it keeps', async () => { put('{oops'); const st = await drawAll(); st.actions.startWorkout(); expect(box[`${KEY}:rescue`]).toBe('{oops'); });
  it('after data arrives from the cloud', async () => {
    put({ version: 1, workouts: [], weighIns: [], measurements: [], settings: {}, active: null });
    const { mergeRemote } = await import('./lib/merge'), st = await import('./lib/store'), s = full(), at = new Date().toISOString();
    st.setState((x) => st.rematch(st.tidy(mergeRemote(x, {
      workouts: [...s.workouts.map((w: { id: string }) => ({ id: w.id, data: w, deleted: false, updated_at: at })), { id: 'gone', data: {} as never, deleted: true, updated_at: at }],
      weigh_ins: s.weighIns.map((w: { date: string; weight: number }) => ({ date: w.date, weight: String(w.weight) as unknown as number, body_fat: null, source: 'scale', deleted: false, updated_at: at })),
      measurements: s.measurements.map((m: { date: string }) => ({ date: m.date, data: m, deleted: false, updated_at: at })),
      settings: { data: { pinned: null } as never, updated_at: at },
    }))), { remote: true });
    await drawAll();
  });
});
