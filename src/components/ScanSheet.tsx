import { useMemo, useState } from 'react';
import { actions, todayISO, useStore, type Scan } from '../lib/store';
import { parseDate } from '../lib/stats';
import { parseScans } from '../lib/scantext';
import { showW, toLb } from '../lib/units';
import { Sheet } from './ui';
import { Seg } from './motion';

const fmt = (iso: string) => parseDate(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' });

/** Add one scan by hand, or paste several at once. */
export function ScanSheet({ onClose }: { onClose: () => void }) {
  const u = useStore((s) => s.settings.weightUnit ?? 'lb');
  const [way, setWay] = useState<'type' | 'paste'>('type');
  const [method, setMethod] = useState<Scan['method']>('dexa');
  const [date, setDate] = useState(todayISO());
  const [bf, setBf] = useState('');
  const [w, setW] = useState('');
  const [almi, setAlmi] = useState('');
  const [text, setText] = useState('');
  const found = useMemo(() => parseScans(text, todayISO()), [text]);
  const nBf = parseFloat(bf), nW = toLb(parseFloat(w), u), nA = parseFloat(almi);
  const ok = way === 'paste' ? found.length > 0 : nBf > 3 && nBf < 60 && !!date && nW > 70 && nW < 600;
  const save = () => {
    actions.saveScans(way === 'paste' ? found : [{ date, bodyFat: Math.round(nBf * 10) / 10, method, weight: Math.round(nW * 10) / 10, ...(nA > 3 && nA < 14 ? { almi: nA } : {}) }]);
    onClose();
  };
  return (
    <Sheet title="Add a scan" onClose={onClose}>
      <Seg role="group" aria-label="How to add it" style={{ alignSelf: 'flex-start' }}><button aria-pressed={way === 'type'} onClick={() => setWay('type')}>Type it</button><button aria-pressed={way === 'paste'} onClick={() => setWay('paste')}>Paste several</button></Seg>
      {way === 'type' ? (
        <>
          <div className="grid2">
            <div className="field"><label htmlFor="r-date">Scan date</label><input id="r-date" className="input" type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} /></div>
            <div className="field"><label htmlFor="r-kind">Type</label><select id="r-kind" className="input" value={method} onChange={(e) => setMethod(e.target.value as Scan['method'])}><option value="dexa">DEXA</option><option value="bodpod">Bod Pod</option><option value="other">Other</option></select></div>
            <div className="field"><label htmlFor="r-bf">Body fat, %</label><input id="r-bf" className="input" inputMode="decimal" value={bf} onChange={(e) => setBf(e.target.value)} /></div>
            <div className="field"><label htmlFor="r-w">Weight on the report, {u}</label><input id="r-w" className="input" inputMode="decimal" value={w} onChange={(e) => setW(e.target.value)} /></div>
            <div className="field"><label htmlFor="r-almi">ALMI, if it has one</label><input id="r-almi" className="input" inputMode="decimal" value={almi} onChange={(e) => setAlmi(e.target.value)} /></div>
          </div>
          <span className="small muted">ALMI is the muscle in your arms and legs for your height. With it, your limbs change with their own muscle.</span>
        </>
      ) : (
        <>
          <textarea className="input" rows={4} aria-label="Scan results" placeholder={'2026-03-01  190 lb  24% fat  ALMI 8.1'} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="col" style={{ gap: 6, minHeight: 48 }}>{found.length ? found.map((x) => <span key={x.date}><strong>{fmt(x.date)}</strong><span className="muted">, {x.bodyFat}% fat{x.weight ? `, ${showW(x.weight, u)} ${u}` : ''}{x.almi ? `, ALMI ${x.almi}` : ''}</span></span>) : <span className="muted small">One scan per line. Each needs a date and a body-fat %.</span>}</div>
        </>
      )}
      <button className="btn big-btn" disabled={!ok} onClick={save}>{way === 'paste' && found.length > 1 ? `Save ${found.length} scans` : 'Save'}</button>
    </Sheet>
  );
}
