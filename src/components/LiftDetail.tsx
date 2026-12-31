import { useState } from 'react';
import { actions, todayISO, useStore } from '../lib/store';
import { STALL_ADVICE, parseDate, dayNumber } from '../lib/stats';
import { liftInsight, setsLabel, suggestNext, goalPace } from '../lib/insights';
import { GROUPS, isLibraryLift, type Group } from '../lib/lifts';
import { Icon, LineChart, dayLabel } from './ui';
import { BarChart } from './charts';
import { Seg } from './motion';
import { LiftPicker } from './LiftPicker';
import { LoadArt, platesText } from './scenes';

const short = (iso: string) => parseDate(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });

/** One lift: what to do next, whether it's moving, and the records behind it. */
export function LiftDetail({ liftKey, onClose, onLog }: { liftKey: string; onClose: () => void; onLog: (text: string) => void }) {
  const workouts = useStore((s) => s.workouts);
  const weighIns = useStore((s) => s.weighIns);
  const settings = useStore((s) => s.settings);
  const [merging, setMerging] = useState(false);
  const [chart, setChart] = useState<'score' | 'volume'>('score');
  const [all_, setAll] = useState(false);
  const today = todayISO();
  const i = liftInsight(workouts, liftKey, weighIns, settings.customLifts, today);
  const { info, metric, sessions: h, all, latest, best } = i;
  const pinned = settings.pinned.includes(liftKey);
  const advice = suggestNext(workouts, liftKey, settings.customLifts, { hold: !!goalPace(weighIns, settings.goalWeight)?.tooFast });
  const unit = metric === 'e1rm' ? ' lb' : metric === 'time' ? ' s' : metric === 'reps' ? ' reps' : '';
  const group = GROUPS.find((g) => g.id === info.group)?.label ?? 'Other';
  const togglePin = () => actions.updateSettings({ pinned: pinned ? settings.pinned.filter((k) => k !== liftKey) : [liftKey, ...settings.pinned].slice(0, 2) });
  const plan = advice?.next ?? advice?.last ?? null, top = plan?.[0];
  const verdict = i.stalled ? `Stalled for ${i.sinceBest} sessions` : i.change4w == null ? 'One more session shows a trend' : i.change4w > 0 ? `Up ${i.change4w}${unit || ' lb'} in 4 weeks` : i.change4w < 0 ? `Down ${-i.change4w}${unit || ' lb'} in 4 weeks` : 'Steady for 4 weeks';
  const facts: [string, string][] = [];
  if (best) facts.push([metric === 'e1rm' ? 'Best estimated max' : 'Best set', `${metric === 'e1rm' ? `${best.score} lb` : best.top}, ${short(best.date)}`]);
  if (i.perMonth != null && metric !== 'set') facts.push(['Pace over 8 weeks', `${i.perMonth > 0 ? '+' : ''}${i.perMonth.toFixed(1)}${unit} a month`]);
  if (i.relative != null) facts.push(['Against your body weight', `${i.relative.toFixed(2)}×${i.relativeStart != null && i.relativeStart !== i.relative ? `, was ${i.relativeStart.toFixed(2)}×` : ''}`]);
  if (latest && latest.volume > 0) facts.push(['Weight moved last session', `${latest.volume.toLocaleString()} lb`]);
  facts.push(['How often', `${i.perWeek.toFixed(1)} a week, ${all.length} session${all.length === 1 ? '' : 's'} in all`]);

  return (
    <div className="overlay">
      <main className="screen" style={{ paddingTop: 0 }}>
        <div className="scene" style={{ background: 'var(--coral)', color: '#2B0F05' }}>
          <div className="between" style={{ padding: 'calc(14px + var(--safe-t)) 16px 8px' }}>
            <button className="round" aria-label="Back" onClick={onClose}>{Icon.back}</button>
            <button className="round" aria-label={pinned ? 'Unpin from Today' : 'Pin to Today'} aria-pressed={pinned} onClick={togglePin}>{Icon.pin(pinned)}</button>
          </div>
          <LoadArt info={info} weight={top?.weight ?? null} reps={top?.reps ?? 0} label={top ? `Next target ${setsLabel([top])}` : info.name} />
          <div className="col" style={{ padding: '12px 20px 20px', gap: 2 }}>
            <h1 style={{ color: 'inherit' }}>{info.name}</h1>
            <span style={{ fontWeight: 600 }}>{group}{info.muscle !== info.group && info.muscle !== 'other' ? `, ${info.muscle}` : ''}</span>
          </div>
        </div>

        {advice && plan && (
          <section className="card col" style={{ gap: 10 }}>
            <span className="eyebrow">Next time</span>
            <span className="mid" style={{ lineHeight: 1.15 }}>{setsLabel(plan)}</span>
            <span className="muted">{advice.reason}{top?.weight != null && info.equip === 'barbell' ? ` ${platesText(top.weight)}.` : ''}</span>
            <span className="small muted">Last time, {short(advice.lastDate)}: {setsLabel(advice.last)}</span>
            <button className="btn" onClick={() => onLog(`${info.name}\n`)}>Log this lift</button>
          </section>
        )}

        <section className="sect">
          <div className="between" style={{ alignItems: 'flex-end' }}>
            <div className="col" style={{ gap: 2 }}><h2 className={i.stalled ? 'warn' : ''}>{verdict}</h2><span className="muted small">{chart === 'score' ? (metric === 'e1rm' ? 'Estimated one-rep max, lb' : metric === 'set' ? 'Best set, as an estimated max' : metric === 'time' ? 'Longest hold, seconds' : 'Most reps in a set') : 'Weight moved per session, lb'}</span></div>
          </div>
          {h.length > 1 ? (chart === 'volume'
            ? <BarChart color="#62DBC0" height={170} label={`${info.name} volume per session`} yFmt={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)))}
                bars={h.slice(-14).map((p, j, a) => ({ y: p.volume, title: short(p.date), value: `${Math.round(p.volume).toLocaleString()} lb`, tick: j === 0 || j === a.length - 1 ? short(p.date) : undefined }))} />
            : <LineChart label={`${info.name} by date`} height={170} xLabel={dayLabel} goal={metric !== 'set' ? best?.score : undefined} tipY={(v) => `${Math.round(v)}${unit}`}
                series={[{ values: h.map((p) => ({ x: dayNumber(p.date), y: metric === 'set' ? p.e1rm : p.score })), color: '#FFC53D', dots: true }]} />)
            : <span className="small muted">The chart starts with your second session.</span>}
          {h.length > 1 && metric !== 'time' && metric !== 'reps' && (
            <Seg role="group" aria-label="Chart" style={{ alignSelf: 'flex-start' }}>
              <button aria-pressed={chart === 'score'} onClick={() => setChart('score')}>Strength</button>
              <button aria-pressed={chart === 'volume'} onClick={() => setChart('volume')}>Weight moved</button>
            </Seg>
          )}
          {i.stalled && <p>Nothing has beaten {best ? short(best.date) : 'your best'} yet. {STALL_ADVICE}</p>}
        </section>

        {i.records.length > 0 && (
          <section className="sect">
            <h2>Rep records</h2>
            <div className="grid2" style={{ gridTemplateColumns: `repeat(${Math.min(4, i.records.length)}, minmax(0, 1fr))`, gap: 8 }}>
              {i.records.map((r) => <div key={r.reps} className="card col" style={{ padding: '14px 10px', alignItems: 'center', gap: 2 }}><span className="mid" style={{ fontSize: 25 }}>{r.weight}</span><span className="small muted">for {r.reps}</span></div>)}
            </div>
          </section>
        )}
        {h.length > 0 && <div className="rows">{facts.map(([a, b]) => <div key={a} className="list-item"><span className="muted">{a}</span><strong style={{ textAlign: 'right' }}>{b}</strong></div>)}</div>}

        {all.length > 0 && (
          <section className="sect">
            <h2>Every session</h2>
            <div className="rows">
              {[...all].reverse().slice(0, all_ ? 100 : 6).map((p, j) => (
                <div key={j} className="list-item">
                  <span className="col grow" style={{ gap: 1 }}><strong>{setsLabel(p.sets)}</strong><span className="small muted">{short(p.date)}{p.light ? ', easy day' : ''}</span></span>
                  {!p.light && best && p.score === best.score ? <span className="gold" aria-label="Your best">{Icon.star}</span> : metric === 'e1rm' && !p.light ? <span className="muted num">{p.score}</span> : null}
                </div>
              ))}
            </div>
            {all.length > 6 && !all_ && <button className="btn subtle" onClick={() => setAll(true)}>Show all {all.length}</button>}
          </section>
        )}

        <details className="sect">
          <summary className="link" style={{ display: 'inline-block' }}>Something wrong with this lift?</summary>
          <div className="card col" style={{ gap: 12, marginTop: 8 }}>
            {!isLibraryLift(liftKey) && <><span className="muted">Which muscle is it for?</span><div className="row wrap" style={{ gap: 8 }}>{GROUPS.map((g) => <button key={g.id} className={`btn sm ${info.group === g.id ? '' : 'subtle'}`} aria-pressed={info.group === g.id} onClick={() => actions.addCustomLift(liftKey, info.name, g.id as Group)}>{g.label}</button>)}</div></>}
            <span className="muted">If it's the same as another lift, merge them. Every session moves over and the name is remembered.</span>
            <button className="btn subtle" onClick={() => setMerging(true)}>Merge into another lift</button>
          </div>
        </details>
      </main>
      {merging && (
        <LiftPicker title={`Merge ${info.name}`} hint="All its sessions move to the lift you pick." exclude={liftKey}
          onPick={(id) => { actions.mergeLift(liftKey, id); setMerging(false); onClose(); }} onClose={() => setMerging(false)} />
      )}
    </div>
  );
}
