import { useEffect, useMemo, useRef, useState } from 'react';
import { actions, getState, todayISO, useStore } from '../lib/store';
import { addJumpFlags, composeWorkout, formatSet, mergeSameLift, parseWorkout, type ParsedExercise, type ParsedSet } from '../lib/parser';
import { addDays, lastSessionTop, parseDate, weekCount, weekStart, workoutDay } from '../lib/stats';
import { goalPace, setsLabel, suggestNext, workoutPRs, type PR } from '../lib/insights';
import { liftInfo, stepFor } from '../lib/lifts';
import { Icon, Sheet } from '../components/ui';
import { LiftPicker } from '../components/LiftPicker';
import { Check } from '../components/motion';
import { LoadArt, WeekTrail, lightSky, platesText } from '../components/scenes';
import { liftsOf, rotation } from './Today';

function fmtTimer(ms: number) {
  const t = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return (h ? `${h}:${String(m).padStart(2, '0')}` : `${m}`) + `:${String(s).padStart(2, '0')}`;
}
const short = (iso: string) => parseDate(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
const pad = (n: number) => String(n).padStart(2, '0');
const same = (a: ParsedSet, b: ParsedSet) => a.weight === b.weight && a.reps === b.reps && a.secs === b.secs && !!a.addedWeight === !!b.addedWeight;

function Nudge({ label, value, onStep }: { label: string; value: string; onStep: (d: 1 | -1) => void }) {
  return (
    <div className="nudge">
      <button type="button" aria-label={`Less ${label}`} onClick={() => onStep(-1)}>−</button>
      <span><b>{value}</b>{label}</span>
      <button type="button" aria-label={`More ${label}`} onClick={() => onStep(1)}>+</button>
    </div>
  );
}

/** Wrap up: how hard it was, a note, and when it happened. */
function FinishSheet({ label, line, onSave, onClose }: { label: string; line: string; onSave: () => void; onClose: () => void }) {
  const active = useStore((s) => s.active);
  const start = active ? new Date(active.startedAt) : new Date();
  const [when, setWhen] = useState(!!active?.pastMinutes);
  const [date, setDate] = useState(todayISO(start));
  const [time, setTime] = useState(`${pad(start.getHours())}:${pad(start.getMinutes())}`);
  const [mins, setMins] = useState(String(active?.pastMinutes ?? 60));
  const m = parseInt(mins, 10), at = new Date(`${date}T${time}`);
  const ok = !when || (m >= 5 && m <= 300 && !Number.isNaN(+at) && +at <= Date.now());
  return (
    <Sheet title={`Finish ${label}`} onClose={onClose}>
      <span className="muted">{line}</span>
      <div className="col" style={{ gap: 8 }}>
        <span className="between"><strong>How hard was it?</strong><span className="small muted">10 is all-out</span></span>
        <div className="row" style={{ gap: 6 }}>{[5, 6, 7, 8, 9, 10].map((n) => <button key={n} className={`btn ${active?.rpe === n ? '' : 'subtle'}`} style={{ flex: 1, padding: 0 }} aria-pressed={active?.rpe === n} onClick={() => actions.patchActive({ rpe: active?.rpe === n ? undefined : n })}>{n}</button>)}</div>
      </div>
      <input className="input" aria-label="Note" placeholder="Note for later (shoulder felt off)" value={active?.note ?? ''} onChange={(e) => actions.patchActive({ note: e.target.value })} />
      {!when ? <button className="link" style={{ alignSelf: 'flex-start' }} onClick={() => setWhen(true)}>This wasn't just now</button> : (
        <div className="grid2">
          <div className="field"><label htmlFor="p-date">Date</label><input id="p-date" className="input" type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="field"><label htmlFor="p-time">Started at</label><input id="p-time" className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></div>
          <div className="field"><label htmlFor="p-min">Minutes it took</label><input id="p-min" className="input" inputMode="numeric" value={mins} onChange={(e) => setMins(e.target.value)} /></div>
        </div>
      )}
      <button className="btn big-btn" disabled={!ok} onClick={() => { if (when) actions.patchActive({ startedAt: at.toISOString(), pastMinutes: m }); onSave(); }}>Save workout</button>
    </Sheet>
  );
}

/**
 * One job: get a set down in a second, mid-workout. Tap the target to log it, nudge it if it was
 * different, or type the way you would in Notes. Buttons and typing edit the same text.
 */
export function Logger({ onClose }: { onClose: () => void }) {
  const active = useStore((s) => s.active);
  const workouts = useStore((s) => s.workouts);
  const settings = useStore((s) => s.settings);
  const weighIns = useStore((s) => s.weighIns);
  const [now, setNow] = useState(Date.now());
  const [kept, setKept] = useState<Set<string>>(new Set());
  const [discard, setDiscard] = useState(false);
  const [saved, setSaved] = useState<{ line: string; prs: PR[]; label: string } | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [picking, setPicking] = useState<ParsedExercise | null>(null);
  // null: the last lift with sets, or the first one. -1: the one just added at the end.
  const [open, setOpen] = useState<number | null>(null);
  const [edit, setEdit] = useState<{ i: number; j: number } | null>(null);
  const [tweak, setTweak] = useState<{ i: number; n: number; set: ParsedSet } | null>(null);
  const [draft, setDraft] = useState('');
  const [raw, setRaw] = useState(false);
  const [lastSetAt, setLastSetAt] = useState<number | null>(null);
  const count = useRef(-1);
  const box = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!active && !saved) actions.startWorkout();
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const custom = settings.customLifts;
  const ctx = useMemo(() => ({ aliases: settings.liftAliases, custom }), [settings.liftAliases, custom]);
  const text = active?.text ?? '';
  const parsed = useMemo(() => {
    const p = parseWorkout(text, ctx);
    p.items.forEach((ex) => addJumpFlags(ex, ex.sets[0]?.weight != null ? lastSessionTop(workouts, ex.key) : undefined));
    return p;
  }, [text, workouts, ctx]);
  const items = parsed.items;
  const hold = useMemo(() => !!goalPace(weighIns, settings.goalWeight)?.tooFast, [weighIns, settings.goalWeight]);
  const flagKey = (ex: ParsedExercise, j: number) => `${ex.key}:${j}:${ex.sets[j]?.weight}`;
  const flagged = items.flatMap((ex) => ex.flags.filter((f) => f.kind === 'jump' && !kept.has(flagKey(ex, f.setIndex))).map((f) => flagKey(ex, f.setIndex)));
  const total = parsed.exercises.reduce((n, e) => n + e.sets.length, 0);
  const started = items.reduce((at, e, i) => (e.sets.length ? i : at), 0);
  const cur = open === -1 ? items.length - 1 : Math.min(open ?? started, items.length - 1);

  // Rest clock: restarts each time a set is added.
  useEffect(() => {
    if (count.current >= 0 && total > count.current) setLastSetAt(Date.now());
    count.current = total;
  }, [total]);

  const write = (fn: (it: ParsedExercise[]) => ParsedExercise[], label = parsed.label) => actions.setActiveText(composeWorkout(label, fn(items.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s })) })))));
  const addSet = (i: number, set: ParsedSet) => { write((it) => { it[i].sets.push({ ...set }); return it; }); setTweak(null); setEdit(null); };
  const changeSet = (i: number, j: number, set: ParsedSet | null) => write((it) => { if (set) it[i].sets[j] = set; else it[i].sets.splice(j, 1); return it; });

  /** What was typed: a whole workout, a lift with sets, or just sets for the lift that's open. */
  const submit = () => {
    const t = draft.trim();
    if (!t) return;
    const startsWithSet = /^(\+?\d|bw\b|x\s*\d)/i.test(t);
    if (startsWithSet && cur >= 0) {
      const got = parseWorkout(`${items[cur].match?.raw ?? items[cur].name} ${t}`, ctx).items[0]?.sets ?? [];
      if (got.length) write((it) => { it[cur].sets.push(...got); return it; });
    } else {
      actions.setActiveText(`${text.replace(/\s+$/, '')}${text.trim() ? '\n' : ''}${t}\n`);
      setOpen(-1);
    }
    setDraft(''); setEdit(null); setTweak(null);
    requestAnimationFrame(() => end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }));
  };

  // Lifts from the last workout like this one that haven't been added yet.
  const nextUp = useMemo(() => {
    const like = [...workouts].reverse().find((w) => parsed.label ? w.label === parsed.label : items.length > 0 && w.exercises.some((e) => e.key === items[0].key));
    const have = new Set(items.map((e) => e.key));
    return like ? [...new Map(like.exercises.map((e) => [e.key, e.name])).entries()].filter(([k]) => !have.has(k)).slice(0, 8) : [];
  }, [workouts, parsed.label, items]);
  const starts = useMemo(() => rotation(workouts, todayISO()).slice(0, 4), [workouts]);

  const save = () => {
    const id = actions.finishWorkout(parsed.label, mergeSameLift(parsed.exercises));
    const all = getState().workouts, mine = all.find((w) => w.id === id);
    const lifts = new Set(parsed.exercises.map((e) => e.key)).size;
    setFinishing(false);
    setSaved({ label: parsed.label ?? 'Workout', line: `${lifts} lift${lifts === 1 ? '' : 's'}, ${total} set${total === 1 ? '' : 's'}`, prs: mine ? workoutPRs(all, mine, custom) : [] });
  };

  if (saved) {
    const today = todayISO(), mon = weekStart(new Date()), trained = new Set(workouts.map(workoutDay)), hour = new Date().getHours();
    const done = weekCount(workouts, mon), target = settings.weeklyTarget;
    const stops = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((label, i) => { const d = addDays(mon, i); return { label, done: trained.has(d), today: d === today, future: d > today }; });
    return (
      <div className="overlay">
        <main className="screen" style={{ paddingTop: 0 }}>
          <div className={`scene${lightSky(hour) ? ' lightsky' : ''}`}>
            <WeekTrail hour={hour} stops={stops} label={`${done} of ${target} workouts this week`} />
            <div className="scene-top"><div className="col" style={{ gap: 2 }}><h1>{saved.label} done</h1><span className="on" style={{ fontWeight: 600 }}>{saved.line}</span></div><span className="on"><Check size={40} /></span></div>
          </div>
          <h2>{done >= target ? `That's your ${target} for the week` : `${done} of ${target} this week`}</h2>
          {saved.prs.length > 0 && (
            <div className="card sun col" style={{ gap: 12 }}>
              <h2>{saved.prs.length === 1 ? 'New record' : `${saved.prs.length} new records`}</h2>
              {saved.prs.map((p) => <span key={p.key} className="row" style={{ alignItems: 'flex-start' }}>{Icon.star}<span><strong>{p.name}</strong>, {p.text}</span></span>)}
            </div>
          )}
          <p className="muted">Heart rate is added when your Fitbit syncs, and your coach note follows.</p>
          <button className="btn big-btn" onClick={onClose}>Done</button>
        </main>
      </div>
    );
  }

  const isPast = !!active?.pastMinutes;
  const resting = settings.restTimer !== false && !isPast && lastSetAt != null ? now - lastSetAt : null;
  const bump = (ex: ParsedExercise, s: ParsedSet, what: 'weight' | 'reps', d: 1 | -1): ParsedSet => {
    if (s.secs) return { ...s, secs: Math.max(5, s.secs + d * 5) };
    if (what === 'reps') return { ...s, reps: Math.max(1, s.reps + d) };
    const step = stepFor(liftInfo(ex.key, custom), s.weight ?? 0);
    return { ...s, weight: Math.max(0, Math.round(((s.weight ?? 0) + d * step) * 10) / 10) };
  };
  const nudges = (ex: ParsedExercise, s: ParsedSet, on: (s: ParsedSet) => void) => (
    <div className={s.weight == null ? 'col' : 'grid2'} style={{ gap: 8 }}>
      {s.weight != null && <Nudge label={liftInfo(ex.key, custom).equip === 'dumbbell' ? 'lb per hand' : 'lb'} value={String(s.weight)} onStep={(d) => on(bump(ex, s, 'weight', d))} />}
      <Nudge label={s.secs ? 'seconds' : 'reps'} value={String(s.secs ?? s.reps)} onStep={(d) => on(bump(ex, s, 'reps', d))} />
    </div>
  );

  const liftCard = (ex: ParsedExercise, i: number) => {
    const info = liftInfo(ex.key, custom), m = ex.match, on = i === cur;
    if (!on) return (
      <button key={i} className="card between" style={{ padding: '14px 18px' }} onClick={() => { setOpen(i); setEdit(null); setTweak(null); }}>
        <span className="col grow" style={{ gap: 1 }}><strong>{ex.name}</strong><span className="small muted">{ex.sets.length ? setsLabel(ex.sets) : 'No sets yet'}</span></span>
        <span className="muted">{Icon.down}</span>
      </button>
    );
    const a = suggestNext(workouts, ex.key, custom, { hold });
    const plan = a ? a.next ?? a.last : [];
    const n = ex.sets.length;
    // A set that looks like a typo doesn't steer the next one.
    const last = ex.sets.filter((_, j) => !ex.flags.some((f) => f.kind === 'jump' && f.setIndex === j && !kept.has(flagKey(ex, j)))).pop();
    // The next set to do: today's own weight wins once it differs from the plan.
    const base = plan[n] && (!last || !plan[n - 1] || same(last, plan[n - 1]) || last.weight === plan[n - 1].weight) ? plan[n] : last ?? plan[plan.length - 1] ?? null;
    const aim = tweak && tweak.i === i && tweak.n === n ? tweak.set : base;
    const more = Math.max(0, plan.length - n);
    return (
      <section key={i} className="card col" style={{ gap: 10, paddingBottom: 14 }}>
        <div className="between" style={{ alignItems: 'flex-start' }}>
          <div className="col" style={{ gap: 2 }}><h2>{ex.name}</h2><span className="small muted">{a ? `Last time, ${short(a.lastDate)}: ${setsLabel(a.last)}` : 'First time logging this'}</span></div>
          <button className="icon-btn" aria-label={`Remove ${ex.name}`} onClick={() => { write((it) => it.filter((_, k) => k !== i)); setOpen(null); }}>{Icon.close}</button>
        </div>
        {m?.how === 'fuzzy' && <span className="small muted">Read "{m.raw}" as {ex.name}. <button className="link" style={{ padding: 0 }} onClick={() => setPicking(ex)}>Not right?</button></span>}
        {(m?.how === 'ask' || m?.how === 'new') && (
          <div className="col" style={{ gap: 10, background: 'var(--warn-bg)', color: 'var(--warn-text)', borderRadius: 16, padding: 14 }}>
            <span>{m.how === 'ask' ? `Which lift is "${m.raw}"? I'll remember.` : `"${m.raw}" is new to me.`}</span>
            <div className="row wrap" style={{ gap: 8 }}>
              {m.options.map((o) => <button key={o.id} className="btn sm" onClick={() => actions.learnAlias(m.typed, o.id)}>{o.name}</button>)}
              <button className="btn ghost sm" onClick={() => setPicking(ex)}>{m.how === 'ask' ? 'Another lift' : 'Choose or add it'}</button>
            </div>
          </div>
        )}

        {aim && !edit && aim.weight != null && aim.weight <= 800 && info.equip === 'barbell' && (
          <div style={{ background: 'var(--deep)', borderRadius: 16, padding: '12px 0 10px', overflow: 'hidden' }}>
            <LoadArt info={info} weight={aim.weight} reps={aim.reps} label={platesText(aim.weight)} />
            <div className="small muted" style={{ textAlign: 'center', paddingTop: 6 }}>{platesText(aim.weight)}</div>
          </div>
        )}

        <div className="col" style={{ gap: 2 }}>
          {ex.sets.map((s, j) => {
            const f = ex.flags.find((x) => x.setIndex === j), bad = f?.kind === 'jump' && !kept.has(flagKey(ex, j)), here = edit?.i === i && edit.j === j;
            return (
              <div key={j} className="col" style={{ gap: 8 }}>
                <div className="setline">
                  <span className="n">{j + 1}</span>
                  <button className="v" aria-expanded={here} onClick={() => { setEdit(here ? null : { i, j }); setTweak(null); }}>{formatSet(s)}</button>
                  <span className="tickbtn is" aria-hidden="true">{Icon.check}</span>
                </div>
                {bad && (
                  <div className="row wrap" style={{ gap: 8, background: 'var(--warn-bg)', color: 'var(--warn-text)', borderRadius: 16, padding: 12 }}>
                    <span className="small" style={{ flexBasis: '100%' }}>{f!.message}</span>
                    <button className="btn sm" onClick={() => changeSet(i, j, { ...s, weight: f!.suggestion ?? s.weight })}>Make it {f!.suggestion}</button>
                    <button className="btn ghost sm" onClick={() => setKept(new Set([...kept, flagKey(ex, j)]))}>Keep {s.weight}</button>
                  </div>
                )}
                {here && <div className="col" style={{ gap: 8, paddingBottom: 8 }}>{nudges(ex, s, (x) => changeSet(i, j, x))}<div className="grid2" style={{ gap: 8 }}><button className="btn ghost sm" onClick={() => { changeSet(i, j, null); setEdit(null); }}>Delete set</button><button className="btn subtle sm" onClick={() => setEdit(null)}>Done</button></div></div>}
              </div>
            );
          })}
          {aim && !edit && (
            <div className="col" style={{ gap: 10, paddingTop: n ? 4 : 0 }}>
              <div className="setline ghost">
                <span className="n">{n + 1}</span>
                <span className="col" style={{ gap: 0 }}><span className="v" style={{ color: 'var(--ink)' }}>{formatSet(aim)}</span></span>
                <button className="tickbtn" aria-label={`Log ${formatSet(aim)}`} onClick={() => addSet(i, aim)}>{Icon.check}</button>
              </div>
              {nudges(ex, aim, (x) => setTweak({ i, n, set: x }))}
              <span className="small muted">{n === 0 && a ? a.reason : more > 1 ? `${more} sets to match last time.` : more === 1 ? 'One more matches last time.' : n > 0 && plan.length ? 'That\'s as many sets as last time.' : ''}</span>
            </div>
          )}
          {!aim && <span className="muted">Type the first set below, like 135x8.</span>}
          {n > 0 && more === 0 && !edit && items[i + 1] && <button className="btn subtle" style={{ marginTop: 6 }} onClick={() => { setOpen(i + 1); setTweak(null); }}>Next, {items[i + 1].name}</button>}
        </div>
      </section>
    );
  };

  return (
    <div className="overlay">
      <div className="log-head">
        <button className="icon-btn" aria-label="Minimise. The workout keeps running" onClick={onClose}>{Icon.down}</button>
        <div className="col" style={{ gap: 0 }}>
          <span className="display" style={{ fontWeight: 700, fontSize: 20, lineHeight: 1.1 }}>{parsed.label ?? 'Workout'}</span>
          <span className="small muted" style={{ fontVariantNumeric: 'tabular-nums' }}>{isPast ? `${short(todayISO(new Date(active!.startedAt)))}, ${active!.pastMinutes} min` : resting != null ? <>Resting <strong style={{ color: 'var(--sun)' }}>{fmtTimer(resting)}</strong></> : active ? fmtTimer(now - +new Date(active.startedAt)) : '0:00'}</span>
        </div>
        <button className="btn sm" disabled={total === 0 || flagged.length > 0} onClick={() => setFinishing(true)}>Finish</button>
      </div>

      <div className="log-body">
        {items.length === 0 && !raw && (
          <>
            <div className="col" style={{ gap: 6, padding: '10px 2px 4px' }}><h1>What are you training?</h1><span className="muted">{starts.length ? 'Pick one you\'ve done and its lifts are ready to tap. Or type a lift below.' : 'Type a lift and its sets below, like "squat 185x5, 185x5".'}</span></div>
            {starts.map(({ w, ago }) => (
              <button key={w.id} className="card between" onClick={() => { actions.setActiveText(liftsOf(w)); setOpen(0); }}>
                <span className="col grow" style={{ gap: 3 }}><h2>{w.label}</h2><span className="small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[...new Set(w.exercises.map((e) => e.name))].join(', ')}</span></span>
                <span className="col end" style={{ gap: 0, flexShrink: 0 }}><span className="num" style={{ fontSize: 22 }}>{ago}</span><span className="tiny muted">day{ago === 1 ? '' : 's'} ago</span></span>
              </button>
            ))}
          </>
        )}
        {raw ? <textarea className="input" rows={14} aria-label="Workout as text" value={text} onChange={(e) => actions.setActiveText(e.target.value)} /> : items.map(liftCard)}
        <div className="between">
          {(text.trim() || raw) ? <button className="link" onClick={() => setRaw(!raw)}>{raw ? 'Back to buttons' : 'Edit as text'}</button> : <span />}
          <button className="link" style={{ color: 'var(--muted)' }} onClick={() => { if (!discard && text.trim()) { setDiscard(true); setTimeout(() => setDiscard(false), 3000); return; } actions.cancelWorkout(); onClose(); }}>{discard ? 'Tap again to discard' : text.trim() ? 'Discard workout' : 'Cancel'}</button>
        </div>
        <div ref={end} />
      </div>

      {!raw && (
        <form className="composer" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          {nextUp.length > 0 && !draft && <div className="chips">{nextUp.map(([k, name]) => <button key={k} type="button" onClick={() => { write((it) => it.concat(parseWorkout(name, ctx).items)); setOpen(-1); setEdit(null); setTweak(null); }}>+ {name}</button>)}</div>}
          <div className="row">
            <textarea ref={box} className="input" rows={Math.min(5, draft.split('\n').length)} aria-label="Type a lift or sets" placeholder={items.length ? 'Next lift, or sets like 185x6' : 'Leg day: squat 225x5, 185x6'} value={draft}
              enterKeyHint="done" autoCapitalize="none" autoCorrect="off"
              onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }} />
            <button className="btn" type="submit" disabled={!draft.trim()}>Add</button>
          </div>
        </form>
      )}

      {finishing && <FinishSheet label={parsed.label ?? 'workout'} line={`${new Set(parsed.exercises.map((e) => e.key)).size} lifts, ${total} sets`} onSave={save} onClose={() => setFinishing(false)} />}
      {picking?.match && (
        <LiftPicker title={`What is "${picking.match.raw}"?`} hint="Pick the lift it belongs to. I'll remember it for next time." suggested={picking.match.options} newName={picking.match.raw}
          onPick={(id) => { actions.learnAlias(picking.match!.typed, id); setPicking(null); }} onClose={() => setPicking(null)} />
      )}
    </div>
  );
}
