import { useEffect, useRef, useState } from 'react';
import { googleRedirectResult, syncAllNow } from './lib/sync';
import { actions, useStore } from './lib/store';
import { Today } from './screens/Today';
import { Lifts } from './screens/Lifts';
import { Body } from './screens/Body';
import { Streak } from './screens/Streak';
import { Logger } from './screens/Logger';
import { Coach } from './screens/Coach';
import { Settings } from './screens/Settings';
import { WeightSheet } from './components/WeightSheet';
import { LiftDetail } from './components/LiftDetail';
import { Icon, Sheet } from './components/ui';
import { usePill } from './components/motion';
import { Guard } from './components/Guard';

type Tab = 'today' | 'lifts' | 'body' | 'streak';
const TABS: { id: Tab; label: string; icon: JSX.Element }[] = [
  { id: 'today', label: 'Today', icon: Icon.today },
  { id: 'lifts', label: 'Lifts', icon: Icon.lifts },
  { id: 'body', label: 'Body', icon: Icon.body },
  { id: 'streak', label: 'Streak', icon: Icon.streak },
];

export function App() {
  const [tab, setTabNow] = useState<Tab>('today');
  // Which way the next page slides in: tabs to the left come from the left.
  const back = useRef(false);
  const setTab = (t: Tab) => { if (t === tab) { document.querySelector('.app > .screen')?.scrollTo({ top: 0, behavior: 'smooth' }); return; } back.current = TABS.findIndex((x) => x.id === t) < TABS.findIndex((x) => x.id === tab); setTabNow(t); };
  const nav = useRef<HTMLElement>(null);
  const pill = usePill(nav, '[aria-current="page"]');
  // The tab bar hides while scrolling down and comes back on any scroll up. The + stays.
  const [navHidden, setNavHidden] = useState(false);
  useEffect(() => {
    // `turn` is where the finger last changed direction. Counting from there, a slow scroll adds up:
    // a 120 Hz screen reports it a point or two at a time.
    const last = new WeakMap<EventTarget, { y: number; turn: number; down: boolean }>();
    const onScroll = (e: Event) => {
      const el = e.target as HTMLElement;
      if (!(el instanceof HTMLElement) || !el.classList.contains('screen') || el.closest('.overlay')) return;
      const y = el.scrollTop, was = last.get(el) ?? { y: 0, turn: 0, down: true };
      if (y === was.y) return;
      const down = y > was.y, turn = down === was.down ? was.turn : was.y;
      last.set(el, { y, turn, down });
      // The end of the page has room for the bar, so it comes back there too.
      const atEnd = el.scrollHeight - el.clientHeight - y < 8;
      if (y < 40 || atEnd) setNavHidden(false);
      else if (down ? y - turn > 10 : turn - y > 10) setNavHidden(down);
    };
    document.addEventListener('scroll', onScroll, true);
    return () => document.removeEventListener('scroll', onScroll, true);
  }, []);
  useEffect(() => setNavHidden(false), [tab]);
  const [logging, setLogging] = useState(false);
  const [weight, setWeight] = useState(false);
  const [coach, setCoach] = useState(false);
  const [settings, setSettings] = useState(false);
  const [lift, setLift] = useState<string | null>(null);
  const active = useStore((s) => s.active);
  const [notice, setNotice] = useState<string | null>(null);
  const tz = useStore((s) => s.settings.tz);
  useEffect(() => {
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (here && here !== tz) actions.updateSettings({ tz: here });
  }, [tz]);
  useEffect(() => {
    const r = googleRedirectResult();
    if (!r) return;
    setSettings(true);
    const msgs: Record<string, string> = {
      connected: 'Google Health is connected. Your recent weigh-ins are being pulled in now.',
      cancelled: 'Google connection was cancelled. Nothing changed.',
      expired: 'That connection attempt expired. Tap Connect Google Health again.',
      failed: 'Google sign-in went through, but saving the connection failed. Try again in a minute.',
    };
    setNotice(msgs[r] ?? 'Google connection finished.');
    if (r === 'connected') void syncAllNow();
  }, []);

  /** Open the logger, adding these lifts to a running workout or starting one with them. */
  const log = (text?: string) => {
    if (text) {
      if (!active) actions.startWorkout();
      const had = (active?.text ?? '').trim();
      actions.setActiveText(had ? `${had}\n${text.replace(/^[^\n]*:\n/, '')}` : text);
    }
    setLift(null);
    setLogging(true);
  };
  const gear = () => setSettings(true);

  return (
    <div className={`app${back.current ? ' back' : ''}`}>
      <Guard key={tab}>
      {tab === 'today' && <Today onWeight={() => setWeight(true)} onGo={setTab} onLift={setLift} onLog={log} onCoach={() => setCoach(true)} onSettings={gear} />}
      {tab === 'lifts' && <Lifts onLift={setLift} onLog={() => log()} onSettings={gear} />}
      {tab === 'body' && <Body onWeight={() => setWeight(true)} onSettings={gear} />}
      {tab === 'streak' && <Streak onLift={setLift} onSettings={gear} />}
      </Guard>

      <div className="dock" {...(lift || logging || coach || settings ? { inert: '' as unknown as boolean } : {})}>
        <nav ref={nav} className={`nav ${navHidden ? 'hidden' : ''}`} aria-label="Main">
          <span ref={pill} className="t-pill" aria-hidden="true" />
          {TABS.map((t) => <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>{t.icon}{t.label}</button>)}
        </nav>
        <button className={`fab ${active ? 'live' : ''}`} aria-label={active ? 'Resume workout' : 'Log a workout'} onClick={() => log()}>{Icon.plus}</button>
      </div>

      {coach && <Coach onClose={() => setCoach(false)} onSettings={() => { setCoach(false); gear(); }} />}
      {lift && <LiftDetail liftKey={lift} onClose={() => setLift(null)} onLog={log} />}
      {logging && <Logger onClose={() => setLogging(false)} />}
      {settings && <Settings onClose={() => setSettings(false)} />}
      {weight && <WeightSheet onClose={() => setWeight(false)} />}
      {notice && (
        <Sheet title="Google Health" onClose={() => setNotice(null)}>
          <p>{notice}</p>
          <button className="btn big-btn" onClick={() => setNotice(null)}>OK</button>
        </Sheet>
      )}
    </div>
  );
}
