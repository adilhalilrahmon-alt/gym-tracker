import { useMemo, useRef, useState } from 'react';
import { todayISO, useStore } from '../lib/store';
import { goalPace, groupSummary, liftInsight, setsLabel, strengthVsWeight, suggestNext } from '../lib/insights';
import type { Group } from '../lib/lifts';
import { Icon, LineChart, Spark, dayLabel } from '../components/ui';
import { LoadArt, platesText } from '../components/scenes';

/** One question: am I getting stronger, and what's the next step for each lift? */
export function Lifts({ onLift, onLog, onSettings }: { onLift: (key: string) => void; onLog: () => void; onSettings: () => void }) {
  const s = useStore((x) => x);
  const today = todayISO(), custom = s.settings.customLifts;
  const [only, setOnly] = useState<Group | null>(null);
  const [at, setAt] = useState(0);
  const reel = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => groupSummary(s.workouts, custom, today), [s.workouts, custom, today]);
  const info = useMemo(() => new Map(groups.flatMap((g) => g.lifts).map((k) => [k, liftInsight(s.workouts, k, s.weighIns, custom, today)])), [groups, s.workouts, s.weighIns, custom, today]);
  const hold = useMemo(() => !!goalPace(s.weighIns, s.settings.goalWeight, today)?.tooFast, [s.weighIns, s.settings.goalWeight, today]);
  const compounds = useMemo(() => [...info].filter(([, i]) => i.metric === 'e1rm').map(([k]) => k), [info]);
  const svw = useMemo(() => strengthVsWeight(s.workouts, s.weighIns, compounds, custom, today), [s.workouts, s.weighIns, compounds, custom, today]);

  // The picture: pinned lifts first, then the ones trained most.
  const show = useMemo(() => {
    const often = [...info].sort((a, b) => b[1].all.length - a[1].all.length).map(([k]) => k);
    return [...new Set([...s.settings.pinned.filter((k) => info.has(k)), ...often])].slice(0, 5).map((k) => ({ k, i: info.get(k)!, sug: suggestNext(s.workouts, k, custom, { hold }) }));
  }, [info, s.settings.pinned, s.workouts, custom, hold]);

  const last = (p: { y: number }[]) => (p.length ? p[p.length - 1].y : 0);
  const str = last(svw.strength), wt = last(svw.weight);
  const both = svw.weight.length > 1 && svw.strength.length > 1;
  const headline = str >= 1 && wt < -0.5 ? 'Stronger at a lighter weight' : str >= 1 ? 'Getting stronger' : str > -2 ? (wt < -0.5 ? 'Holding strength as you cut' : 'Holding steady') : wt < -0.5 ? 'Strength is slipping with weight' : 'Strength is down';
  const pct = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`;
  const maxSets = Math.max(6, ...groups.map((g) => Math.max(g.sets, g.usual)));

  if (!groups.length) return (
    <main className="screen">
      <div className="scene" style={{ background: 'var(--coral)' }}>
        <div style={{ height: 'calc(90px + var(--safe-t))' }} />
        <LoadArt info={{ id: 'x', name: '', group: 'legs', muscle: '', equip: 'barbell', compound: true }} weight={135} reps={5} label="A loaded barbell" />
        <div style={{ height: 30 }} />
        <div className="scene-top"><h1 style={{ color: '#2B0F05' }}>Lifts</h1><button className="round" aria-label="Settings" onClick={onSettings}>{Icon.gear}</button></div>
      </div>
      <h2>Your lifts will live here</h2>
      <p className="muted">Log a workout and each lift gets its own page: how strong you are now, how fast it's moving, and what to try next time.</p>
      <button className="btn big-btn" onClick={onLog}>Log a workout</button>
    </main>
  );

  return (
    <main className="screen">
      <div className="scene" style={{ background: 'var(--coral)', color: '#2B0F05' }}>
        <div className="between" style={{ padding: 'calc(16px + var(--safe-t)) 16px 6px 20px', alignItems: 'flex-start' }}>
          <h1 style={{ color: 'inherit' }}>Lifts</h1><button className="round" aria-label="Settings" onClick={onSettings}>{Icon.gear}</button>
        </div>
        <div className="reel" ref={reel} onScroll={(e) => { const n = Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth); if (n !== at) setAt(n); }}>
          {show.map(({ k, i, sug }) => {
            const set = (sug?.next ?? sug?.last ?? [])[0], w = set?.weight ?? null;
            return (
              <button key={k} onClick={() => onLift(k)} aria-label={`${i.info.name}: open`}>
                <div style={{ margin: '0 -20px' }}><LoadArt info={i.info} weight={w} reps={set?.reps ?? 0} label={set ? `Next target ${setsLabel([set])}` : i.info.name} /></div>
                <span className="between" style={{ alignItems: 'flex-end', paddingTop: 10 }}>
                  <span className="col" style={{ gap: 2 }}>
                    <span style={{ fontWeight: 700 }}>{i.info.name}, next time</span>
                    <span className="big" style={{ fontSize: 44 }}>{set ? setsLabel([set]) : i.headline}</span>
                    <span className="small">{w != null && i.info.equip === 'barbell' ? platesText(w) : i.info.equip === 'dumbbell' ? 'Per hand' : sug?.reason ?? ''}</span>
                  </span>
                  <span className="col end" style={{ gap: 0, flexShrink: 0 }}><span className="mid">{i.headline}</span><span className="small">{i.metric === 'e1rm' ? 'max now' : i.unit}</span></span>
                </span>
              </button>
            );
          })}
        </div>
        {show.length > 1 && <div className="dots" aria-hidden="true">{show.map((x, i) => <i key={x.k} className={i === at ? 'on' : ''} />)}</div>}
      </div>

      {both && (
        <section className="sect">
          <h2>{headline}</h2>
          <span className="muted small">Since 90 days ago: main lifts <strong style={{ color: 'var(--sun)' }}>{pct(str)}</strong>, body weight <strong style={{ color: 'var(--sky)' }}>{pct(wt)}</strong>.</span>
          <LineChart label="Percent change in strength and body weight" height={130} xLabel={dayLabel} zero yFmt={(v) => `${v > 0 ? '+' : ''}${v.toFixed(0)}%`} tipY={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`}
            series={[{ values: svw.weight, color: '#8CCBEA', name: 'Weight' }, { values: svw.strength, color: '#FFC53D', name: 'Strength' }]} />
        </section>
      )}

      <section className="sect">
        <div className="between"><h2>Sets this week</h2>{only && <button className="link" onClick={() => setOnly(null)}>Show all lifts</button>}</div>
        <span className="muted small">The white mark is your usual week. Tap a muscle to see only its lifts.</span>
        <div className="col" style={{ gap: 2 }}>
          {groups.map((g) => (
            <button key={g.group} className="sets-row" aria-pressed={only ? only === g.group : undefined} onClick={() => setOnly(only === g.group ? null : g.group)}>
              <span style={{ fontWeight: 700 }}>{g.label}</span>
              <span className="track"><span className="fill" style={{ width: `${(g.sets / maxSets) * 100}%` }} />{g.usual >= 0.5 && <span className="tick" style={{ left: `calc(${(g.usual / maxSets) * 100}% - 1.5px)` }} />}</span>
              <span className="num" style={{ textAlign: 'right', fontSize: 18 }}>{g.sets}</span>
            </button>
          ))}
        </div>
      </section>

      {groups.filter((g) => !only || g.group === only).map((g) => (
        <section key={g.group} className="sect">
          <h2>{g.label}</h2>
          {g.group === 'other' && <span className="small muted">Lifts I couldn't place. Open one to choose its muscle or merge it.</span>}
          <div className="rows">
            {g.lifts.map((k) => {
              const i = info.get(k)!;
              return (
                <button key={k} className="list-item" onClick={() => onLift(k)}>
                  <span className="col grow" style={{ gap: 1 }}><strong>{i.info.name}</strong>
                    {i.stalled ? <span className="small warn">Stalled</span> : i.change4w ? <span className={`small ${i.change4w > 0 ? 'up' : 'warn'}`}>{i.change4w > 0 ? 'Up' : 'Down'} {Math.abs(i.change4w)} in 4 weeks</span> : <span className="small muted">{i.all.length} session{i.all.length === 1 ? '' : 's'}</span>}
                  </span>
                  <Spark values={i.sessions.map((x) => (i.metric === 'e1rm' || i.metric === 'set' ? x.e1rm : x.score))} color={i.stalled ? '#FFA27F' : '#62DBC0'} />
                  <span className="num" style={{ fontSize: 21, minWidth: 62, textAlign: 'right' }}>{i.headline}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </main>
  );
}
