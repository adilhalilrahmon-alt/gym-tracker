import { useState } from 'react';
import { actions, useStore, type Workout } from '../lib/store';
import { durationMin, setCount } from '../lib/stats';
import { setsLabel, workoutPRs } from '../lib/insights';
import { coachNote } from '../lib/sync';
import { Icon, LineChart } from './ui';
import { HrZones } from './HrZones';
import { Orb } from './motion';
import { Prose } from '../screens/Coach';

/** One workout in full: lifts, records, heart rate and what the coach said. */
export function WorkoutView({ w, onLift, onEdit, onGone }: { w: Workout; onLift: (key: string) => void; onEdit: () => void; onGone: () => void }) {
  const s = useStore((x) => x);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sure, setSure] = useState(false);
  const note = s.insights.find((i) => i.id === `w-${w.id}`);
  const prs = workoutPRs(s.workouts, w, s.settings.customLifts);
  const ask = async () => { setBusy(true); setErr(''); try { await coachNote(w.id, !!note); } catch (e) { setErr((e as Error).message || 'Something went wrong. Try again.'); } finally { setBusy(false); } };
  return (
    <div className="col" style={{ gap: 16 }}>
      <span className="muted">{durationMin(w)} min, {setCount(w)} sets{w.rpe ? `, effort ${w.rpe} of 10` : ''}</span>
      {prs.length > 0 && <div className="card sun col" style={{ gap: 6, padding: 14 }}>{prs.map((p) => <span key={p.key}><strong>{p.name}</strong>, {p.text}</span>)}</div>}
      <div>
        {w.exercises.map((ex, i) => (
          <button key={i} className="list-item" onClick={() => onLift(ex.key)}>
            <span className="col grow" style={{ gap: 1 }}><strong>{ex.name}</strong><span className="muted">{setsLabel(ex.sets)}{ex.perHand ? ' per hand' : ''}</span></span><span className="muted">{Icon.next}</span>
          </button>
        ))}
      </div>
      {w.note && <p><span className="muted">Your note:</span> {w.note}</p>}
      {w.hr && (
        <div className="col" style={{ gap: 8 }}>
          <span className="between"><h3>Heart rate</h3><span className="muted small">average {w.hr.avg}, highest {w.hr.max}</span></span>
          <LineChart label="Heart rate during the workout" height={90} tipX={(x) => `Minute ${x + 1}`} tipY={(v) => `${Math.round(v)} bpm`} series={[{ values: w.hr.series.map((y, x) => (y == null ? null : { x, y })).filter((p): p is { x: number; y: number } => p !== null), color: '#FF7A4D' }]} />
          <HrZones series={w.hr.series} maxHr={s.settings.maxHr ?? 190} guessed={s.settings.maxHr == null} />
        </div>
      )}
      <div className="col" style={{ gap: 10 }}>
        <h3>Coach</h3>
        {note ? <Prose text={note.text} /> : <span className="muted">Your note arrives once heart rate syncs, or 45 minutes after you finish.</span>}
        <button className="btn subtle sm" style={{ alignSelf: 'flex-start' }} aria-busy={busy} disabled={busy} onClick={ask}>{busy ? <span className="row"><Orb />Writing</span> : note ? 'Write it again' : 'Get it now'}</button>
        {err && <span className="small warn" role="status">{err}</span>}
      </div>
      <div className="grid2">
        <button className="btn subtle" onClick={onEdit}>Edit</button>
        <button className="btn ghost" onClick={() => { if (sure) { actions.deleteWorkout(w.id); onGone(); } else { setSure(true); setTimeout(() => setSure(false), 3000); } }}>{sure ? 'Tap to delete' : 'Delete'}</button>
      </div>
    </div>
  );
}
