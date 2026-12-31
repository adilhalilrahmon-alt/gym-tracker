import { useStore, todayISO } from '../lib/store';
import { addDays, dayNumber, durationMin, parseDate, setCount, sevenDayAvg, weekCount, weekStart, workoutDay } from '../lib/stats';
import { goalPace, homeNote, liftInsight, setsLabel, suggestNext, weekPace, workoutPRs } from '../lib/insights';
import { showW } from '../lib/units';
import { Icon, LineChart, dayLabel } from '../components/ui';
import { Rolling } from '../components/motion';
import { WeekTrail, lightSky } from '../components/scenes';
import { useSyncStatus } from '../lib/sync';
import type { Workout } from '../lib/store';

const day = (iso: string, year = false) => parseDate(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) });
const agoText = (n: number) => (n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`);

/** The latest workout of each kind, longest ago first: what's due, from your own history. */
export function rotation(workouts: Workout[], today: string): { w: Workout; ago: number }[] {
  const seen = new Set<string>();
  return [...workouts].reverse().filter((w) => { const l = w.label ?? ''; if (!l || seen.has(l) || !w.exercises.length) return false; seen.add(l); return true; })
    .map((w) => ({ w, ago: Math.round(dayNumber(today) - dayNumber(workoutDay(w))) })).filter((x) => x.ago <= 28).sort((a, b) => b.ago - a.ago);
}
/** A previous workout as a list of lifts to start from. */
export const liftsOf = (w: Workout) => `${w.label ? `${w.label}:\n` : ''}${[...new Set(w.exercises.map((e) => e.name))].join('\n')}\n`;

/** One question: what now? */
export function Today({ onWeight, onGo, onLift, onLog, onCoach, onSettings }: { onWeight: () => void; onGo: (t: 'lifts' | 'body' | 'streak') => void; onLift: (key: string) => void; onLog: (text?: string) => void; onCoach: () => void; onSettings: () => void }) {
  const s = useStore((x) => x);
  const sync = useSyncStatus();
  const today = todayISO(), now = new Date(), hour = now.getHours();
  const u = s.settings.weightUnit ?? 'lb', custom = s.settings.customLifts;
  const greet = hour < 5 ? 'Up late' : hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Evening';
  const target = s.settings.weeklyTarget;

  // ---- the week ----
  const mon = weekStart(now), trained = new Set(s.workouts.map(workoutDay));
  const stops = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((label, i) => { const d = addDays(mon, i); return { label, done: trained.has(d), today: d === today, future: d > today }; });
  const done = weekCount(s.workouts, mon);
  const lastW = s.workouts[s.workouts.length - 1];
  const doneToday = !!lastW && workoutDay(lastW) === today;
  const wp = weekPace(done, target, doneToday, today);
  const weekLine = wp.status === 'done' ? 'Weekly target hit' : wp.status === 'behind' ? `${target - 1} still keeps your streak` : wp.status === 'tight' ? 'Every day left counts' : `${wp.daysLeft} days left for ${wp.left} more`;

  // ---- weight ----
  const latest = s.weighIns[s.weighIns.length - 1];
  const weighed = latest?.date === today;
  const goal = s.settings.goalWeight;
  const avg = sevenDayAvg(s.weighIns), avg30 = avg.filter((p) => p.date >= addDays(today, -30));
  const pace = goalPace(s.weighIns, goal, today);
  const nowAvg = avg[avg.length - 1]?.avg;

  // ---- what now ----
  const due = rotation(s.workouts, today);
  const prs = doneToday ? workoutPRs(s.workouts, lastW, custom) : [];
  const next = () => {
    if (s.active) return (
      <button className="card coral between" onClick={() => onLog()}>
        <span className="col"><h2>Workout running</h2><span>{s.active.text.trim() ? 'Pick up where you left off.' : 'Nothing logged yet.'}</span></span>{Icon.next}
      </button>
    );
    if (doneToday) return (
      <button className="card mint between" onClick={() => onGo('streak')}>
        <span className="col"><h2>{lastW.label ?? 'Workout'} done</h2><span>{durationMin(lastW)} min, {setCount(lastW)} sets{prs.length ? `, ${prs.length} record${prs.length > 1 ? 's' : ''}` : ''}</span>{prs.length > 0 && <span className="small">{prs.map((p) => p.name).join(', ')}</span>}</span>{Icon.next}
      </button>
    );
    if (!s.workouts.length) return <button className="card sun between" onClick={() => onLog()}><span className="col"><h2>Log your first workout</h2><span>Type sets the way you would in Notes.</span></span>{Icon.next}</button>;
    return (
      <div className="card sun col" style={{ gap: 12 }}>
        <span className="col" style={{ gap: 2 }}><h2>{due.length ? 'Training today?' : 'Ready to train?'}</h2><span>{due.length ? 'Start from one you\'ve done. Longest ago is first.' : `Last workout was ${agoText(Math.round(dayNumber(today) - dayNumber(workoutDay(lastW))))}.`}</span></span>
        <div className="row wrap" style={{ gap: 8 }}>
          {due.slice(0, 3).map(({ w, ago }) => <button key={w.id} className="btn ink sm" onClick={() => onLog(liftsOf(w))}>{w.label} <span style={{ fontWeight: 500, opacity: .75 }}>{ago}d</span></button>)}
          <button className="btn sm" style={{ background: 'rgba(12,42,50,.14)' }} onClick={() => onLog()}>Something else</button>
        </div>
      </div>
    );
  };

  // ---- coach ----
  const recent = s.insights.find((i) => (i.kind === 'workout' || i.kind === 'weekly') && Date.now() - Date.parse(i.created_at) < 3 * 864e5);
  const note = recent ? recent.text.split('\n').filter((l) => l.trim())[0].replace(/^\W*verdict\W*:?\s*/i, '').replace(/^#+\s*|\*\*/g, '') : homeNote(s, today);

  // ---- resting heart rate (from the Fitbit, refreshed by the server) ----
  let rest: { date: string; bpm: number }[] = [];
  try { rest = JSON.parse(s.insights.find((i) => i.id === 'recovery')?.text ?? '{}').restingHr ?? []; } catch { /* ignore */ }
  const restNow = rest[rest.length - 1], before = rest.slice(-8, -1);
  const usual = rest.length >= 5 ? Math.round(before.reduce((a, x) => a + x.bpm, 0) / before.length) : null;
  const restDiff = usual == null || !restNow ? 0 : restNow.bpm - usual;
  const meas = s.measurements[s.measurements.length - 1];
  const measureDue = meas ? dayNumber(today) - dayNumber(meas.date) >= 14 : false;

  return (
    <main className="screen">
      <div className={`scene${lightSky(hour) ? ' lightsky' : ''}`}>
        <WeekTrail hour={hour} stops={stops} label={`${done} of ${target} workouts this week`} />
        <div className="scene-top">
          <div className="col" style={{ gap: 2 }}><h1>{greet}, Adil</h1><span className="on" style={{ fontWeight: 600 }}>{now.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' })}</span></div>
          <button className="round" aria-label="Settings" onClick={onSettings}>{Icon.gear}</button>
        </div>
      </div>

      <button className="between plain" style={{ marginTop: -10 }} onClick={() => onGo('streak')}>
        <span className="row" style={{ alignItems: 'baseline', gap: 8 }}><span className="mid">{done} of {target}</span><span className="muted">this week</span></span>
        <span className="small muted">{weekLine}</span>
      </button>

      {sync.email && sync.phase === 'error' && <button className="card between" onClick={onSettings}><span className="col"><strong>Not backed up</strong><span className="small muted">{sync.error}</span></span>{Icon.next}</button>}

      {next()}

      <section className="card col" style={{ gap: 12 }}>
        <div className="between" style={{ alignItems: 'flex-end' }}>
          <button className="plain col" style={{ gap: 4 }} onClick={() => onGo('body')}>
            <span className="eyebrow">{weighed ? 'Weight this morning' : latest ? `Weight on ${day(latest.date)}` : 'Weight'}</span>
            <span className="big">{latest ? <Rolling text={String(showW(latest.weight, u))} /> : '--'} <span className="small muted" style={{ letterSpacing: 0 }}>{u}</span></span>
          </button>
          <button className={`btn sm ${weighed ? 'subtle' : ''}`} onClick={onWeight}>{weighed ? 'Change' : 'Weigh in'}</button>
        </div>
        {avg30.length > 1 && <LineChart label="Weight, 7-day average, last 30 days" height={84} goalEdge tipX={dayLabel} tipY={(v) => `${v.toFixed(1)} ${u}`} yFmt={(v) => v.toFixed(1)} series={[{ values: avg30.map((p) => ({ x: dayNumber(p.date), y: showW(p.avg, u) })), color: '#FFC53D' }]} />}
        <span className="small muted">
          {pace ? <>{pace.away ? 'Moving away from' : pace.date ? 'Heading for' : 'Holding, with a goal of'} <strong style={{ color: 'var(--ink)' }}>{showW(goal, u)} {u}</strong>{pace.date && <> around {day(pace.date, pace.date.slice(0, 4) !== today.slice(0, 4))}</>}, {pace.rate > 0 ? 'up' : 'down'} {showW(Math.abs(pace.rate), u).toFixed(1)} {u} a week.{pace.tooFast && ' That\'s faster than 1% a week. Slower keeps more muscle.'}</>
            : nowAvg ? <>{showW(Math.abs(nowAvg - goal), u)} {u} from your goal of {showW(goal, u)}. A week of weigh-ins shows your pace.</> : 'Your Renpho fills this in once Google Health is connected.'}
        </span>
      </section>

      <div className="grid2">
        {s.settings.pinned.slice(0, 2).map((k) => {
          const l = liftInsight(s.workouts, k, s.weighIns, custom, today), n = l.sessions.length;
          const sug = suggestNext(s.workouts, k, custom, { hold: !!pace?.tooFast });
          return (
            <button key={k} className="card col" style={{ gap: 6, minHeight: 132 }} onClick={() => (n ? onLift(k) : onGo('lifts'))}>
              <span className="eyebrow">{l.info.name}</span>
              <span className="mid">{l.headline === '—' ? '--' : l.headline}{l.metric === 'e1rm' && n > 0 && <span className="small muted"> lb max</span>}</span>
              <span style={{ flex: 1 }} />
              {!n ? <span className="small muted">No sessions yet</span> : l.stalled ? <span className="small warn">Stalled</span> : l.change4w ? <span className={`small ${l.change4w > 0 ? 'up' : 'warn'}`}>{l.change4w > 0 ? 'Up' : 'Down'} {Math.abs(l.change4w)} in 4 weeks</span> : <span className="small muted">Steady</span>}
              {sug?.next && <span className="small muted">Try {setsLabel(sug.next.slice(0, 1))}</span>}
            </button>
          );
        })}
      </div>

      <button className="card row" style={{ alignItems: 'flex-start', gap: 14 }} onClick={onCoach}>
        <span className="gold" style={{ flexShrink: 0, paddingTop: 1 }}>{Icon.chat}</span>
        <span className="col grow"><strong>Coach</strong><span style={{ display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{note}</span><span className="gold small" style={{ fontWeight: 700, paddingTop: 2 }}>Read more or ask a question</span></span>
      </button>

      {restNow && dayNumber(today) - dayNumber(restNow.date) <= 2 && (
        <div className="card between">
          <span className="col grow"><strong>Resting heart rate</strong><span className="small muted">{usual == null ? 'From your Fitbit' : restDiff >= 4 ? 'Above your usual. Poor sleep, stress or a hard week can do that.' : restDiff <= -3 ? 'Below your usual. You look well rested.' : `Normal for you. Usually ${usual}.`}</span></span>
          <span className="mid">{restNow.bpm}</span>
        </div>
      )}
      {measureDue && <button className="card between" onClick={() => onGo('body')}><span className="col"><strong>Time to measure</strong><span className="small muted">Your last tape was {day(meas!.date)}. A new one keeps your body page exact.</span></span>{Icon.next}</button>}
    </main>
  );
}
