import { useMemo, useState } from 'react';
import { actions, todayISO, useStore } from '../lib/store';
import { addDays, avgPerWeek, heatmap, monthGrid, parseDate, perfectWeeks, sessionsByDay, setCount, streakBar, streakWeeks, weekCount, weekStart, durationMin, workoutDay } from '../lib/stats';
import { workoutPRs } from '../lib/insights';
import { cleanName } from '../lib/lifts';
import { HEAT, HeatMap } from '../components/HeatMap';
import { Icon, Sheet } from '../components/ui';
import { Range, type Peak } from '../components/scenes';
import { WorkoutView } from '../components/WorkoutView';
import { EditWorkoutSheet } from '../components/EditWorkoutSheet';
import type { Workout } from '../lib/store';

const WEEKS = 12;
const day = (iso: string) => parseDate(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });

/** One question: am I showing up? The mountains are your weeks; everything you logged hangs off the calendar. */
export function Streak({ onLift, onSettings }: { onLift: (key: string) => void; onSettings: () => void }) {
  const s = useStore((x) => x);
  const today = todayISO(), now = new Date(), wk = weekStart(now);
  const target = s.settings.weeklyTarget, frozen = s.settings.frozenWeeks ?? [], good = streakBar(target);
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [open, setOpen] = useState<Workout[] | null>(null);
  const [editing, setEditing] = useState<Workout | null>(null);
  const [pick, setPick] = useState(WEEKS - 1);
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(6);

  const peaks: Peak[] = useMemo(() => Array.from({ length: WEEKS }, (_, i) => { const w = addDays(wk, -7 * (WEEKS - 1 - i)); return { week: w, n: weekCount(s.workouts, w), frozen: frozen.includes(w), now: i === WEEKS - 1 }; }), [s.workouts, wk, frozen]);
  const streak = streakWeeks(s.workouts, target, today, frozen), perfect = perfectWeeks(s.workouts, target, today, frozen), avg = avgPerWeek(s.workouts, today);
  const p = peaks[pick], isFrozen = frozen.includes(p.week);
  const toggle = (w: string) => actions.updateSettings({ frozenWeeks: frozen.includes(w) ? frozen.filter((x) => x !== w) : [...frozen, w].slice(-26) });
  const byDay = useMemo(() => sessionsByDay(s.workouts), [s.workouts]);
  const grid = monthGrid(s.workouts, ym.y, ym.m, today);
  const current = ym.y === now.getFullYear() && ym.m === now.getMonth();
  const shift = (d: number) => setYm(({ y, m }) => { const x = new Date(y, m + d, 1); return { y: x.getFullYear(), m: x.getMonth() }; });
  const words = cleanName(q).split(' ').filter(Boolean);
  const list = useMemo(() => [...s.workouts].reverse().filter((w) => !words.length || words.every((x) => cleanName(`${w.label ?? ''} ${w.exercises.map((e) => e.name).join(' ')} ${w.note ?? ''}`).includes(x))), [s.workouts, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const live = open?.map((w) => s.workouts.find((x) => x.id === w.id)).filter((w): w is Workout => !!w) ?? [];

  return (
    <main className="screen">
      <div className="scene">
        <Range peaks={peaks} target={target} good={good} picked={pick} onPick={setPick} label="Workouts in each of the last 12 weeks. Taller is more." />
        <div className="scene-top">
          <div className="col" style={{ gap: 0 }}><h1>{streak ? `${streak} week${streak === 1 ? '' : 's'} strong` : 'Start a streak'}</h1><span className="on" style={{ fontWeight: 600 }}>{perfect ? `${perfect} in a row at your full ${target}` : `${good} workouts keep a week alive`}</span></div>
          <button className="round" aria-label="Settings" onClick={onSettings}>{Icon.gear}</button>
        </div>
      </div>

      <div className="between" style={{ marginTop: -8 }}>
        <div className="col" style={{ gap: 2 }}>
          <h2>{p.now ? 'This week' : `Week of ${day(p.week)}`}</h2>
          <span className="muted">{isFrozen ? 'Frozen. It doesn\'t count either way.' : `${p.n} of ${target} workouts${p.n >= target ? ', full target' : p.n >= good ? ', streak kept' : p.now ? '' : ', missed'}`}</span>
        </div>
        <button className={`btn sm ${isFrozen ? '' : 'subtle'}`} aria-pressed={isFrozen} onClick={() => toggle(p.week)}>{isFrozen ? 'Unfreeze' : 'Freeze'}</button>
      </div>
      <span className="small muted">Tap a mountain to see its week. Snow means you hit {target}. Away or sick? Freeze that week and your streak skips it.{avg != null ? ` You average ${avg.toFixed(1)} a week.` : ''}</span>

      <section className="card col" style={{ gap: 14 }}>
        <div className="between">
          <button className="icon-btn" aria-label="Previous month" onClick={() => shift(-1)}>{Icon.back}</button>
          <h2>{new Date(ym.y, ym.m, 1).toLocaleDateString('en-CA', { month: 'long', year: 'numeric' })}</h2>
          <button className="icon-btn" style={{ transform: 'scaleX(-1)' }} aria-label="Next month" disabled={current} onClick={() => shift(1)}>{Icon.back}</button>
        </div>
        <div className="cal tiny muted" style={{ fontWeight: 700 }}>{['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={i}>{d}</span>)}</div>
        <div className="cal">
          {grid.map((d, i) => d ? d.trained ? <button key={i} className={`d on${d.today ? ' today' : ''}`} aria-label={`Workout on ${day(d.date)}`} onClick={() => setOpen(byDay.get(d.date) ?? null)}>{d.day}</button> : <span key={i} className={`d${d.future ? ' future' : ''}${d.today ? ' today' : ''}`}>{d.day}</span> : <span key={i} />)}
        </div>
      </section>

      <section className="sect">
        <h2>Six months</h2>
        <HeatMap cells={heatmap(s.workouts, today)} workouts={s.workouts} />
        <div className="row small muted" style={{ gap: 7 }}><span>Rest</span>{HEAT.map((c) => <span key={c} style={{ width: 13, height: 13, borderRadius: 4, background: c, boxShadow: 'inset 0 0 0 1px var(--line)' }} />)}<span>An hour or more</span></div>
      </section>

      <section className="sect">
        <h2>Workouts</h2>
        {s.workouts.length === 0 && <p className="muted">Nothing logged yet. Tap the + to start.</p>}
        {s.workouts.length > 6 && <input className="input" type="search" placeholder="Find a day, lift or note" aria-label="Search workouts" value={q} onChange={(e) => { setQ(e.target.value); setShown(6); }} />}
        {words.length > 0 && !list.length && <p className="muted">Nothing matches "{q}".</p>}
        {list.length > 0 && (
          <div className="rows">
            {list.slice(0, shown).map((w) => { const prs = workoutPRs(s.workouts, w, s.settings.customLifts).length; return (
              <button key={w.id} className="list-item" onClick={() => setOpen([w])}>
                <span className="col grow" style={{ gap: 1 }}><strong>{w.label ?? 'Workout'}</strong><span className="small muted">{parseDate(workoutDay(w)).toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric' })}, {durationMin(w)} min, {setCount(w)} sets</span></span>
                {prs > 0 && <span className="gold row" style={{ gap: 4 }} aria-label={`${prs} records`}>{Icon.star}{prs > 1 ? <span className="num">{prs}</span> : null}</span>}
                <span className="muted">{Icon.next}</span>
              </button>
            ); })}
          </div>
        )}
        {list.length > shown && <button className="btn subtle" onClick={() => setShown(shown + 20)}>Show {Math.min(20, list.length - shown)} more</button>}
      </section>

      {live.length > 0 && !editing && (
        <Sheet title={`${live[0].label ?? 'Workout'}, ${day(workoutDay(live[0]))}`} onClose={() => setOpen(null)}>
          {live.map((w, i) => <div key={w.id} className="col" style={{ gap: 12 }}>{i > 0 && <h2>{w.label ?? 'Workout'}</h2>}<WorkoutView w={w} onLift={(k) => { setOpen(null); onLift(k); }} onEdit={() => setEditing(w)} onGone={() => setOpen(null)} /></div>)}
        </Sheet>
      )}
      {editing && <EditWorkoutSheet w={editing} onClose={() => setEditing(null)} />}
    </main>
  );
}
