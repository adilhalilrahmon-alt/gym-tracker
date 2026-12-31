import { useState } from 'react';
import { useStore, type Insight } from '../lib/store';
import { parseDate } from '../lib/stats';
import { homeNote } from '../lib/insights';
import { askCoach, useSyncStatus, weeklyNow } from '../lib/sync';
import { Icon } from '../components/ui';
import { Orb } from '../components/motion';

const day = (iso: string) => parseDate(iso.slice(0, 10)).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
/** The coach writes light Markdown: headings and bold are kept, the marks are not. */
export function Prose({ text }: { text: string }) {
  return (
    <div className="col" style={{ gap: 8 }}>
      {text.split(/\n+/).filter((l) => l.trim()).map((l, i) => {
        const head = /^#+\s/.test(l) || /^\*\*[^*]+\*\*:?$/.test(l.trim()), bullet = /^\s*[-•*]\s+/.test(l);
        const body = l.replace(/^#+\s*/, '').replace(/^\s*[-•*]\s+/, '').split(/\*\*/).map((x, j) => (j % 2 ? <strong key={j}>{x}</strong> : x));
        return head ? <strong key={i} style={{ paddingTop: i ? 4 : 0 }}>{body}</strong> : bullet ? <span key={i} className="row" style={{ alignItems: 'flex-start', gap: 10 }}><span className="gold">•</span><span>{body}</span></span> : <p key={i}>{body}</p>;
      })}
    </div>
  );
}

const ASKS = ['Why is one lift stalling?', 'Am I keeping strength while I cut?', 'What changed this month?'];

/** Everything the coach has said, and a place to ask. */
export function Coach({ onClose, onSettings }: { onClose: () => void; onSettings: () => void }) {
  const s = useStore((x) => x);
  const sync = useSyncStatus();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<'ask' | 'weekly' | null>(null);
  const [err, setErr] = useState<{ at: string; text: string } | null>(null);
  const [all, setAll] = useState(false);
  const of = (k: Insight['kind']) => s.insights.filter((i) => i.kind === k);
  const weekly = of('weekly'), asks = of('ask'), notes = of('workout');
  const run = async (at: 'ask' | 'weekly', fn: () => Promise<unknown>) => {
    setBusy(at); setErr(null);
    try { await fn(); if (at === 'ask') setQ(''); } catch (e) { setErr({ at, text: (e as Error).message || 'Something went wrong. Try again.' }); } finally { setBusy(null); }
  };
  const label = (id: string | null) => { const w = s.workouts.find((x) => x.id === id); return w ? `${w.label ?? 'Workout'}, ${day(w.startedAt)}` : 'Workout'; };
  return (
    <div className="overlay">
      <main className="screen">
        <div className="between"><h1>Coach</h1><button className="icon-btn" aria-label="Close" onClick={onClose}>{Icon.close}</button></div>

        {sync.email ? (
          <form className="card col" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); if (q.trim().length > 3) void run('ask', () => askCoach(q.trim())); }}>
            <label htmlFor="ask"><h2>Ask about your training</h2></label>
            <textarea id="ask" className="input" rows={2} maxLength={300} placeholder="Why is squat up but bench flat?" value={q} onChange={(e) => setQ(e.target.value)} />
            {!q && <div className="chips">{ASKS.map((a) => <button key={a} type="button" style={{ background: 'var(--raised)', color: 'var(--ink)' }} onClick={() => setQ(a)}>{a}</button>)}</div>}
            <button className="btn" type="submit" aria-busy={busy === 'ask'} disabled={busy != null || q.trim().length < 4}>{busy === 'ask' ? <span className="row" style={{ justifyContent: 'center' }}><Orb ink="12,42,50" />Reading your log</span> : 'Ask'}</button>
            {err?.at === 'ask' && <span className="small warn" role="status">{err.text}</span>}
          </form>
        ) : (
          <button className="card between" onClick={onSettings}><span className="col"><strong>Sign in to ask questions</strong><span className="small muted">The coach reads your log from the cloud backup.</span></span>{Icon.next}</button>
        )}
        {asks.slice(0, all ? 20 : 2).map((a) => <section key={a.id} className="card col" style={{ gap: 10 }}><h3>{a.ref}</h3><Prose text={a.text} /><span className="tiny muted">{day(a.created_at)}</span></section>)}

        <div className="sect">
          <div className="between"><h2>Week in review</h2>{sync.email && <button className="btn subtle sm" aria-busy={busy === 'weekly'} disabled={busy != null} onClick={() => run('weekly', weeklyNow)}>{busy === 'weekly' ? <span className="row"><Orb />Writing</span> : weekly[0] ? 'Write again' : 'Write now'}</button>}</div>
          {err?.at === 'weekly' && <span className="small warn" role="status">{err.text}</span>}
          {weekly[0] ? <div className="card col" style={{ gap: 10 }}><Prose text={weekly[0].text} /><span className="tiny muted">Written {day(weekly[0].created_at)}</span></div>
            : <div className="card col"><p>{homeNote(s)}</p><span className="small muted">A full review arrives every Sunday at 6 pm.</span></div>}
        </div>

        {(weekly.length > 1 || notes.length > 0) && (
          <div className="sect">
            <h2>Earlier</h2>
            <div className="rows">
              {[...weekly.slice(1).map((i) => ({ i, t: `Week of ${day(i.ref ?? i.created_at)}` })), ...notes.map((i) => ({ i, t: label(i.ref) }))].sort((a, b) => b.i.created_at.localeCompare(a.i.created_at)).slice(0, all ? 60 : 6).map(({ i, t }) => (
                <details key={i.id}><summary className="list-item" style={{ borderTop: 'none' }}><strong>{t}</strong><span className="muted">{Icon.down}</span></summary><div style={{ paddingBottom: 16 }}><Prose text={i.text} /></div></details>
              ))}
            </div>
            {!all && weekly.length + notes.length > 7 && <button className="btn subtle" onClick={() => setAll(true)}>Show all</button>}
          </div>
        )}
      </main>
    </div>
  );
}
