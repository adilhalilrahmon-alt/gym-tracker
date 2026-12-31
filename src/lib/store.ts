// Local-first data store. Everything lives on the phone in localStorage;
// cloud sync (Supabase) plugs in later behind the same API.
import { useSyncExternalStore } from 'react';
import type { ParsedExercise } from './parser';
import { cleanName, liftInfo, matchLift, type CustomLift, type Group } from './lifts';

export interface Workout {
  id: string;
  startedAt: string; // ISO
  endedAt: string; // ISO
  label: string | null;
  rawText: string;
  exercises: ParsedExercise[];
  /** Heart rate from Google Health, filled in by the server after the watch syncs. */
  hr?: { avg: number; max: number; series: (number | null)[]; samples: number };
  /** Free-text note ("shoulder felt off"). */
  note?: string;
  /** How hard the session felt, 1–10. */
  rpe?: number;
  updatedAt?: string;
}

export interface WeighIn {
  date: string; // YYYY-MM-DD
  weight: number; // lb
  bodyFat?: number;
  source: 'manual' | 'scale';
  updatedAt?: string;
}

export const MEASURE_KEYS = ['neck', 'shoulders', 'chest', 'biceps', 'waist', 'hips', 'thigh', 'calf'] as const;
export type MeasureKey = (typeof MEASURE_KEYS)[number];
export type Measurement = { date: string; updatedAt?: string } & Record<MeasureKey, number>;

export type SyncTable = 'workouts' | 'weigh_ins' | 'measurements';
export interface Tombstone {
  table: SyncTable;
  key: string; // workout id or date
  at: string;
}

export interface AvatarFeatures {
  skin: string;
  hair: string;
  eyebrows: string;
  hairStyle: 'bald' | 'buzz' | 'short' | 'medium' | 'long' | 'curly';
  facialHair: 'none' | 'stubble' | 'moustache' | 'beard';
  glasses: boolean;
}

/** One result from a better method (DEXA, Bod Pod). Every scan is kept, so change between them shows. */
export interface Scan {
  date: string;
  bodyFat: number;
  method: 'dexa' | 'bodpod' | 'other';
  /** Weight on the report, lb. */
  weight?: number;
  /** Limb muscle index on the report (appendicular lean mass / height squared), kg/m2. */
  almi?: number;
}

export type NotifyKind = 'weighIn' | 'coach' | 'weekly' | 'measure';

export interface Settings {
  goalWeight: number;
  weeklyTarget: number;
  heightCm: number;
  pinned: string[]; // exercise keys
  reminderTime: string;
  maxHr?: number;
  age?: number;
  /** How body measurements and height are shown and typed. Stored values don't change. */
  bodyUnit?: 'in' | 'cm';
  /** How body weight is shown and typed. Stored values stay in lb. */
  weightUnit?: 'lb' | 'kg';
  /** Spellings the user confirmed: cleaned text → lift id. */
  liftAliases?: Record<string, string>;
  /** Lifts the user added that aren't in the library. */
  customLifts?: Record<string, CustomLift>;
  /** Week-start dates (Mondays) that don't count for or against the streak. */
  frozenWeeks?: string[];
  restTimer?: boolean;
  tz?: string;
  notify?: Partial<Record<NotifyKind, boolean>>;
  avatar?: AvatarFeatures;
  /** Older versions kept one scan here. The newest scan is still copied to it. */
  bodyRef?: Scan;
  scans?: Scan[];
}

export interface Insight {
  id: string;
  kind: 'workout' | 'weekly' | 'ask' | 'recovery';
  ref: string | null;
  text: string;
  created_at: string;
}

export interface ActiveWorkout {
  startedAt: string;
  text: string;
  /** Set when logging a past workout: minutes it lasted. */
  pastMinutes?: number;
  note?: string;
  rpe?: number;
}

export interface State {
  version: 1;
  workouts: Workout[];
  weighIns: WeighIn[];
  measurements: Measurement[];
  settings: Settings;
  settingsUpdatedAt?: string;
  active: ActiveWorkout | null;
  tombstones: Tombstone[];
  /** Coach notes written by the server (read-only here). */
  insights: Insight[];
}

const KEY = (import.meta.env.VITE_KEY as string | undefined) ?? 'gym-tracker:v1';

export const DEFAULT_SETTINGS: Settings = {
  goalWeight: 160,
  weeklyTarget: 4,
  heightCm: 185,
  pinned: ['squat', 'bench-press'],
  reminderTime: '07:30',
};

function initial(): State {
  return {
    version: 1,
    workouts: [],
    weighIns: [{ date: '2026-11-11', weight: 171.2, source: 'manual' }],
    measurements: [],
    settings: { ...DEFAULT_SETTINGS },
    active: null,
    tombstones: [],
    insights: [],
  };
}

/**
 * Point every logged exercise at its library lift. Runs on load and after sync, so old
 * entries ("Bench", "Barbell Bench Press") land under one lift. Only touches what changed.
 */
export function rematch(s: State): State {
  const ctx = { aliases: s.settings.liftAliases, custom: s.settings.customLifts };
  const stamp = new Date().toISOString();
  let changed = false;
  const fix = (key: string, name: string) => {
    const m = matchLift(name, ctx);
    if (m.how === 'ask' || m.how === 'new') return null;
    return m.id !== key || m.name !== name ? m : null;
  };
  const workouts = s.workouts.map((w) => {
    let touched = false;
    const exercises = w.exercises.map((ex) => {
      const m = fix(ex.key, ex.name);
      if (!m) return ex;
      touched = true;
      const info = liftInfo(m.id, ctx.custom);
      return { ...ex, key: m.id, name: m.name, perHand: ex.perHand || info.equip === 'dumbbell', bodyweight: ex.bodyweight || info.equip === 'bodyweight' };
    });
    if (!touched) return w;
    changed = true;
    return { ...w, exercises, updatedAt: stamp };
  });
  if (!changed) return s;
  // Pinned lifts follow their history to the new id.
  const moved = new Map<string, string>();
  s.workouts.forEach((w, i) => w.exercises.forEach((ex, j) => { const k = workouts[i].exercises[j].key; if (k !== ex.key) moved.set(ex.key, k); }));
  const pinned = [...new Set(s.settings.pinned.map((k) => moved.get(k) ?? k))];
  const pinChanged = pinned.join() !== s.settings.pinned.join();
  return { ...s, workouts, settings: pinChanged ? { ...s.settings, pinned } : s.settings, settingsUpdatedAt: pinChanged ? stamp : s.settingsUpdatedAt };
}

function list<T>(x: unknown): T[] { return Array.isArray(x) ? x.filter((v) => v != null) : []; }
function words(x: unknown): string[] { return list<unknown>(x).filter((v): v is string => typeof v === 'string'); }
function isDate(x: unknown): x is string { return typeof x === 'string' && !Number.isNaN(Date.parse(x)); }

/**
 * Fill in whatever older versions, imports or the cloud left out, so every page can count on the
 * same shape. Entries with no usable date can't be placed anywhere and are skipped.
 */
export function tidy(s: Partial<State>): State {
  const base = initial(), got = (s.settings ?? {}) as Partial<Settings>;
  const settings = { ...DEFAULT_SETTINGS, ...Object.fromEntries(Object.entries(got).filter(([, v]) => v != null)) } as Settings;
  for (const k of ['goalWeight', 'weeklyTarget', 'heightCm'] as const) if (!(Number(settings[k]) > 0)) settings[k] = DEFAULT_SETTINGS[k]; else settings[k] = Number(settings[k]);
  settings.pinned = words(settings.pinned);
  if (settings.frozenWeeks) settings.frozenWeeks = words(settings.frozenWeeks);
  if (settings.scans) settings.scans = list<Scan>(settings.scans).filter((x) => isDate(x.date) && Number.isFinite(x.bodyFat));
  if (settings.bodyRef && !(isDate(settings.bodyRef.date) && Number.isFinite(settings.bodyRef.bodyFat))) delete settings.bodyRef;
  return {
    ...base,
    ...s,
    version: 1,
    settings,
    workouts: list<Workout>(s.workouts).filter((w) => isDate(w.startedAt)).map((w) => {
      const ok = isDate(w.endedAt) && Array.isArray(w.exercises) && w.exercises.every((e) => e && typeof e.name === 'string' && typeof e.key === 'string' && Array.isArray(e.sets) && Array.isArray(e.flags));
      return ok ? w : { ...w, label: w.label ?? null, rawText: w.rawText ?? '', endedAt: isDate(w.endedAt) ? w.endedAt : w.startedAt, exercises: list<ParsedExercise>(w.exercises).filter((e) => e.name || e.key).map((e) => ({ ...e, name: String(e.name ?? e.key), key: String(e.key ?? cleanName(String(e.name))), sets: list(e.sets), flags: list(e.flags) })) };
    }),
    weighIns: s.weighIns ? list<WeighIn>(s.weighIns).filter((w) => isDate(w.date) && Number(w.weight) > 0).map((w) => (typeof w.weight === 'number' ? w : { ...w, weight: Number(w.weight) })) : base.weighIns,
    measurements: list<Measurement>(s.measurements).filter((m) => isDate(m.date) && MEASURE_KEYS.every((k) => Number(m[k]) > 0)),
    active: s.active && isDate(s.active.startedAt) ? { ...s.active, text: String(s.active.text ?? '') } : null,
    tombstones: list(s.tombstones),
    insights: list<Insight>(s.insights).filter((i) => typeof i.text === 'string' && isDate(i.created_at)),
  };
}

function load(): State {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { /* storage unavailable: run in memory */ }
  if (!raw) return initial();
  // Before anything can write over data this version had to repair or couldn't read, keep it as it was.
  const keep = () => { try { if (!localStorage.getItem(`${KEY}:rescue`)) localStorage.setItem(`${KEY}:rescue`, raw!); } catch { /* full or blocked */ } };
  let s: State;
  try {
    const was = JSON.parse(raw) as State;
    s = tidy(was);
    if (s.workouts.length !== was.workouts?.length || s.weighIns.length !== was.weighIns?.length || s.measurements.length !== was.measurements?.length) keep();
  } catch {
    keep();
    return initial();
  }
  try { return rematch(s); } catch { return s; }
}

let state: State = load();
const listeners = new Set<() => void>();
const changeHooks = new Set<() => void>();

/** Called after every local change (not after applying remote data). Used by sync. */
export function onLocalChange(fn: () => void) {
  changeHooks.add(fn);
  return () => changeHooks.delete(fn);
}

const now = () => new Date().toISOString();

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

export function setState(update: (s: State) => State, opts: { remote?: boolean } = {}) {
  state = update(state);
  save();
  listeners.forEach((l) => l());
  if (!opts.remote) changeHooks.forEach((h) => h());
}

export function getState() {
  return state;
}

export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => select(state),
    () => select(state)
  );
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export function todayISO(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// ---- actions ----
export const actions = {
  startWorkout() {
    setState((s) => (s.active ? s : { ...s, active: { startedAt: new Date().toISOString(), text: '' } }));
  },
  setActiveText(text: string) {
    setState((s) => (s.active ? { ...s, active: { ...s.active, text } } : s));
  },
  cancelWorkout() {
    setState((s) => ({ ...s, active: null }));
  },
  /** Change the running workout: start time, past-workout length, note, effort. */
  patchActive(p: Partial<ActiveWorkout>) {
    setState((s) => (s.active ? { ...s, active: { ...s.active, ...p } } : s));
  },
  /** Saves the running workout and returns its id. */
  finishWorkout(label: string | null, exercises: ParsedExercise[]): string {
    const id = uid();
    setState((s) => {
      if (!s.active) return s;
      const a = s.active;
      const w: Workout = {
        id,
        startedAt: a.startedAt,
        endedAt: a.pastMinutes ? new Date(+new Date(a.startedAt) + a.pastMinutes * 60000).toISOString() : new Date().toISOString(),
        label,
        rawText: a.text,
        exercises,
        ...(a.note?.trim() ? { note: a.note.trim() } : {}),
        ...(a.rpe ? { rpe: a.rpe } : {}),
        updatedAt: now(),
      };
      return { ...s, active: null, workouts: [...s.workouts, w].sort((a, b) => a.startedAt.localeCompare(b.startedAt)) };
    });
    return id;
  },
  editWorkout(id: string, rawText: string, label: string | null, exercises: ParsedExercise[], extra: { note?: string; rpe?: number; startedAt?: string; endedAt?: string } = {}) {
    setState((s) => ({
      ...s,
      workouts: s.workouts.map((w) => (w.id === id ? { ...w, rawText, label, exercises, ...extra, ...(extra.startedAt ? { hr: undefined } : {}), updatedAt: now() } : w)).sort((a, b) => a.startedAt.localeCompare(b.startedAt)),
    }));
  },
  /** Remember that a typed name means a lift, and move any history logged under that name. */
  learnAlias(typed: string, id: string) {
    setState((s) => rematch({ ...s, settings: { ...s.settings, liftAliases: { ...s.settings.liftAliases, [cleanName(typed)]: id } }, settingsUpdatedAt: now() }));
  },
  /** Keep a lift that isn't in the library, filed under a muscle group. */
  addCustomLift(id: string, name: string, group: Group) {
    setState((s) => ({ ...s, settings: { ...s.settings, customLifts: { ...s.settings.customLifts, [id]: { name, group } } }, settingsUpdatedAt: now() }));
  },
  /** Fold one lift's history into another (for near-duplicates that slipped through). */
  mergeLift(from: string, to: string) {
    setState((s) => {
      const t = now();
      const info = liftInfo(to, s.settings.customLifts);
      const names = new Set<string>();
      const workouts = s.workouts.map((w) => {
        if (!w.exercises.some((e) => e.key === from)) return w;
        return { ...w, updatedAt: t, exercises: w.exercises.map((e) => { if (e.key !== from) return e; names.add(cleanName(e.name)); return { ...e, key: to, name: info.name }; }) };
      });
      const liftAliases = { ...s.settings.liftAliases };
      names.forEach((n) => { if (n) liftAliases[n] = to; });
      liftAliases[cleanName(from.replace(/-/g, ' '))] = to;
      const customLifts = { ...s.settings.customLifts };
      delete customLifts[from];
      const pinned = [...new Set(s.settings.pinned.map((k) => (k === from ? to : k)))];
      return { ...s, workouts, settings: { ...s.settings, liftAliases, customLifts, pinned }, settingsUpdatedAt: t };
    });
  },
  setInsights(insights: Insight[]) {
    setState((s) => ({ ...s, insights }), { remote: true });
  },
  deleteWorkout(id: string) {
    setState((s) => ({
      ...s,
      workouts: s.workouts.filter((w) => w.id !== id),
      tombstones: [...s.tombstones, { table: 'workouts' as const, key: id, at: now() }],
    }));
  },
  logWeight(weight: number, date = todayISO()) {
    setState((s) => ({
      ...s,
      weighIns: [...s.weighIns.filter((w) => w.date !== date), { date, weight, source: 'manual' as const, updatedAt: now() }].sort((a, b) =>
        a.date.localeCompare(b.date)
      ),
    }));
  },
  logMeasurement(m: Measurement) {
    setState((s) => ({
      ...s,
      measurements: [...s.measurements.filter((x) => x.date !== m.date), { ...m, updatedAt: now() }].sort((a, b) => a.date.localeCompare(b.date)),
    }));
  },
  updateSettings(p: Partial<Settings>) {
    setState((s) => ({ ...s, settings: { ...s.settings, ...p }, settingsUpdatedAt: now() }));
  },
  saveScans(add: Scan[]) {
    setState((s) => {
      const had = s.settings.scans ?? (s.settings.bodyRef ? [s.settings.bodyRef] : []);
      const days = new Set(add.map((x) => x.date));
      const scans = [...had.filter((x) => !days.has(x.date)), ...add].sort((a, b) => a.date.localeCompare(b.date));
      return { ...s, settings: { ...s.settings, scans, bodyRef: scans[scans.length - 1] }, settingsUpdatedAt: now() };
    });
  },
  removeScan(date: string) {
    setState((s) => {
      const scans = (s.settings.scans ?? (s.settings.bodyRef ? [s.settings.bodyRef] : [])).filter((x) => x.date !== date);
      return { ...s, settings: { ...s.settings, scans, bodyRef: scans[scans.length - 1] }, settingsUpdatedAt: now() };
    });
  },
  importData(json: string) {
    const s = JSON.parse(json) as State;
    if (!s || s.version !== 1 || !Array.isArray(s.workouts)) throw new Error('Not a Gym Tracker export');
    const t = now();
    setState(() => rematch({
      ...initial(),
      ...s,
      settings: { ...DEFAULT_SETTINGS, ...s.settings },
      settingsUpdatedAt: t,
      tombstones: s.tombstones ?? [],
      insights: s.insights ?? [],
      workouts: s.workouts.map((w) => ({ ...w, updatedAt: w.updatedAt ?? t })),
      weighIns: s.weighIns.map((w) => ({ ...w, updatedAt: w.updatedAt ?? t })),
      measurements: s.measurements.map((m) => ({ ...m, updatedAt: m.updatedAt ?? t })),
    }));
  },
};
