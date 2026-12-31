import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { actions, getState, todayISO, useStore } from '../lib/store';
import type { AvatarFeatures } from '../lib/store';
import { avatarFromPhoto, useSyncStatus } from '../lib/sync';
import { SyncCard } from '../components/SyncCard';
import { GoogleCard } from '../components/GoogleCard';
import { NotifyCard } from '../components/NotifyCard';
import { Icon } from '../components/ui';
import { maxHrFromAge } from '../lib/zones';
import { Seg } from '../components/motion';
import { feetInches, showHeight, showW, toCm, toLb, type BodyUnit, type WeightUnit } from '../lib/units';
import { bodyCsv, download, setsCsv } from '../lib/export';

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { v: T; t: string }[]; onChange: (v: T) => void }) {
  return (
    <Seg role="group" aria-label={label}>
      {options.map((o) => <button key={o.v} type="button" aria-pressed={value === o.v} onClick={() => value !== o.v && onChange(o.v)}>{o.t}</button>)}
    </Seg>
  );
}

const SKINS = ['#F3CBA5', '#E7A97A', '#D79A70', '#B87848', '#8A5434', '#5C3722'];
const HAIRS = ['#1C1412', '#2A1B14', '#5A3A22', '#A8743C', '#D9B36A', '#8E8E8E'];
const LOOK: AvatarFeatures = { skin: '#D79A70', hair: '#2A1B14', eyebrows: '#2A1B14', hairStyle: 'short', facialHair: 'none', glasses: false };

function Stepper({ value, lo, hi, label, onChange }: { value: number; lo: number; hi: number; label: string; onChange: (n: number) => void }) {
  return <span className="row"><button className="icon-btn" aria-label={`Fewer ${label}`} disabled={value <= lo} onClick={() => onChange(value - 1)}>−</button><span className="mid" style={{ width: 28, textAlign: 'center' }}>{value}</span><button className="icon-btn" aria-label={`More ${label}`} disabled={value >= hi} onClick={() => onChange(value + 1)}>+</button></span>;
}

/** Settings, backup, connections and data. Opened from the sliders on any page. */
export function Settings({ onClose }: { onClose: () => void }) {
  const set = useStore((x) => x.settings);
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  const unit: BodyUnit = set.bodyUnit ?? 'in';
  const wu: WeightUnit = set.weightUnit ?? 'lb';
  // Older saves only kept max HR. If it came from the age formula, show that age back.
  const guessAge = set.maxHr ? Math.round((208 - set.maxHr) / 0.7) : undefined;
  const shownAge = set.age ?? (guessAge && maxHrFromAge(guessAge) === set.maxHr ? guessAge : undefined);
  const fi = feetInches(set.heightCm);
  const setFtIn = (ft: number, inch: number) => { const cm = (ft * 12 + inch) * 2.54; if (cm > 120 && cm < 230) actions.updateSettings({ heightCm: Math.round(cm * 10) / 10 }); };
  const exportData = () => download(`gym-tracker-${todayISO()}.json`, JSON.stringify(getState(), null, 2), 'application/json');

  const sync = useSyncStatus();
  const photo = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [photoMsg, setPhotoMsg] = useState('');
  const onPhoto = async (f: File) => {
    setBusy(true); setPhotoMsg('');
    try {
      const img = await createImageBitmap(f), k = Math.min(1, 768 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      actions.updateSettings({ avatar: await avatarFromPhoto(c.toDataURL('image/jpeg', 0.82)) });
      setPhotoMsg('Done. The photo itself was not saved.');
    } catch (e) { setPhotoMsg((e as Error).message); } finally { setBusy(false); }
  };
  const look = { ...LOOK, ...set.avatar };
  const setLook = (p: Partial<AvatarFeatures>) => actions.updateSettings({ avatar: { ...look, ...p } });

  // Drawn on <body> so it covers the tab bar.
  return createPortal(
    <div className="overlay">
      <main className="screen">
        <div className="between"><h1>Settings</h1><button className="icon-btn" aria-label="Close" onClick={onClose}>{Icon.close}</button></div>

        <section className="sect">
          <h2>Goals</h2>
          <div className="rows">
            <div className="list-item"><label htmlFor="s-goal"><strong>Goal weight</strong></label><span className="row"><input id="s-goal" className="input" style={{ width: 92, textAlign: 'right' }} inputMode="decimal" key={`g-${wu}-${set.goalWeight}`} defaultValue={showW(set.goalWeight, wu)} onBlur={(e) => { const n = toLb(parseFloat(e.target.value), wu); if (n > 60 && n < 500) actions.updateSettings({ goalWeight: Math.round(n * 10) / 10 }); }} /><span className="muted">{wu}</span></span></div>
            <div className="list-item"><span className="col" style={{ gap: 0 }}><strong>Workouts a week</strong><span className="small muted">One fewer still keeps your streak</span></span><Stepper value={set.weeklyTarget} lo={2} hi={7} label="workouts a week" onChange={(n) => actions.updateSettings({ weeklyTarget: n })} /></div>
          </div>
        </section>

        <section className="sect">
          <h2>You</h2>
          <div className="rows">
            {unit === 'cm' ? (
              <div className="list-item"><label htmlFor="s-height"><strong>Height</strong></label><span className="row"><input id="s-height" className="input" style={{ width: 92, textAlign: 'right' }} inputMode="decimal" key="h-cm" defaultValue={showHeight(set.heightCm, 'cm')} onBlur={(e) => { const n = toCm(parseFloat(e.target.value), 'cm'); if (n > 120 && n < 230) actions.updateSettings({ heightCm: Math.round(n * 10) / 10 }); }} /><span className="muted">cm</span></span></div>
            ) : (
              <div className="list-item"><strong>Height</strong><span className="row" style={{ gap: 6 }}><input className="input" style={{ width: 56, textAlign: 'center' }} inputMode="numeric" aria-label="Feet" key={`ft-${fi.ft}`} defaultValue={fi.ft} onBlur={(e) => setFtIn(parseInt(e.target.value, 10) || fi.ft, fi.inch)} /><span className="muted">ft</span><input className="input" style={{ width: 60, textAlign: 'center' }} inputMode="numeric" aria-label="Inches" key={`in-${fi.inch}`} defaultValue={fi.inch} onBlur={(e) => { const n = parseInt(e.target.value, 10); setFtIn(fi.ft, n >= 0 && n < 12 ? n : fi.inch); }} /><span className="muted">in</span></span></div>
            )}
            <div className="list-item"><label htmlFor="s-age" className="col" style={{ gap: 0 }}><strong>Age</strong><span className="small muted">Sets your heart-rate zones</span></label><input id="s-age" className="input" style={{ width: 92, textAlign: 'right' }} inputMode="numeric" key={`age-${shownAge ?? ''}`} defaultValue={shownAge ?? ''} onBlur={(e) => { const a = parseInt(e.target.value, 10); if (a > 12 && a < 90 && a !== shownAge) actions.updateSettings({ age: a, maxHr: maxHrFromAge(a) }); }} /></div>
            <div className="list-item"><label htmlFor="s-maxhr" className="col" style={{ gap: 0 }}><strong>Highest heart rate</strong><span className="small muted">Change it if you've measured yours</span></label><input id="s-maxhr" className="input" style={{ width: 92, textAlign: 'right' }} inputMode="numeric" key={set.maxHr ?? 'none'} defaultValue={set.maxHr ?? ''} onBlur={(e) => { const n = parseInt(e.target.value, 10); if (n > 120 && n < 230) actions.updateSettings({ maxHr: n }); }} /></div>
          </div>
        </section>

        <section className="sect">
          <h2>Your figure</h2>
          <div className="card col" style={{ gap: 16 }}>
            <div className="between"><strong>Skin</strong><span className="row" style={{ gap: 8 }}>{SKINS.map((c) => <button key={c} className="swatch-btn" style={{ background: c }} aria-label={`Skin tone ${c}`} aria-pressed={look.skin.toUpperCase() === c} onClick={() => setLook({ skin: c })} />)}</span></div>
            <div className="between"><strong>Hair</strong><span className="row" style={{ gap: 8 }}>{HAIRS.map((c) => <button key={c} className="swatch-btn" style={{ background: c }} aria-label={`Hair colour ${c}`} aria-pressed={look.hair.toUpperCase() === c} onClick={() => setLook({ hair: c, eyebrows: c })} />)}</span></div>
            <div className="field"><label htmlFor="s-cut">Haircut</label><select id="s-cut" className="input" value={look.hairStyle} onChange={(e) => setLook({ hairStyle: e.target.value as AvatarFeatures['hairStyle'] })}><option value="bald">Shaved</option><option value="buzz">Buzz cut</option><option value="short">Short</option><option value="medium">Medium</option><option value="curly">Curly</option><option value="long">Long</option></select></div>
            <div className="field"><label htmlFor="s-beard">Beard</label><select id="s-beard" className="input" value={look.facialHair} onChange={(e) => setLook({ facialHair: e.target.value as AvatarFeatures['facialHair'] })}><option value="none">None</option><option value="stubble">Stubble</option><option value="beard">Beard</option></select></div>
            {sync.email && <><button className="btn subtle" disabled={busy} onClick={() => photo.current?.click()}>{busy ? 'Reading the photo' : 'Match a photo of my face'}</button><input ref={photo} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void onPhoto(f); e.target.value = ''; }} /><span className="small muted">{photoMsg || 'Only colours and style are read. The photo isn\'t kept.'}</span></>}
          </div>
        </section>

        <section className="sect">
          <h2>Units and logging</h2>
          <div className="rows">
            <div className="list-item"><strong>Body weight</strong><Choice label="Body weight units" value={wu} options={[{ v: 'lb', t: 'lb' }, { v: 'kg', t: 'kg' }]} onChange={(v) => actions.updateSettings({ weightUnit: v })} /></div>
            <div className="list-item"><strong>Measurements</strong><Choice label="Measurement units" value={unit} options={[{ v: 'in', t: 'in' }, { v: 'cm', t: 'cm' }]} onChange={(v) => actions.updateSettings({ bodyUnit: v })} /></div>
            <label className="list-item"><span className="col" style={{ gap: 0 }}><strong>Rest clock</strong><span className="small muted">Counts up after each set</span></span><input type="checkbox" className="tog" checked={set.restTimer !== false} onChange={(e) => actions.updateSettings({ restTimer: e.target.checked })} /></label>
            <div className="list-item"><label htmlFor="s-rem"><strong>Weigh-in reminder</strong></label><input id="s-rem" className="input" style={{ width: 128 }} type="time" value={set.reminderTime} onChange={(e) => actions.updateSettings({ reminderTime: e.target.value })} /></div>
          </div>
        </section>

        <section className="sect"><h2>Connections</h2><SyncCard /><GoogleCard /><NotifyCard /></section>

        <section className="sect">
          <h2>Your data</h2>
          <span className="small muted">Kept on this phone, and in your cloud backup once you sign in.</span>
          <div className="grid2">
            <button className="btn subtle sm" onClick={exportData}>Save a backup</button>
            <button className="btn subtle sm" onClick={() => file.current?.click()}>Restore one</button>
            <button className="btn subtle sm" onClick={() => download(`gym-sets-${todayISO()}.csv`, setsCsv(getState()))}>Workouts, CSV</button>
            <button className="btn subtle sm" onClick={() => download(`gym-body-${todayISO()}.csv`, bodyCsv(getState()))}>Weight, CSV</button>
          </div>
          <input ref={file} type="file" accept="application/json" hidden onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try { actions.importData(await f.text()); setMsg('Backup restored.'); } catch (err) { setMsg((err as Error).message); }
          }} />
          {msg && <span className="small up" role="status">{msg}</span>}
        </section>
        <a className="small muted" href="./third-party.txt">Open-source credits</a>
      </main>
    </div>,
    document.body,
  );
}
