import { useEffect, useRef, useState } from 'react';
import { googleRedirectResult, syncAllNow } from './lib/sync';
import { actions, useStore } from './lib/store';
import { setHeightCm } from './lib/avatar';
import { Home } from './screens/Home';
import { Logger } from './screens/Logger';
import { Progress } from './screens/Progress';
import { Streak } from './screens/Streak';
import { Me } from './screens/Me';
import { WeightSheet } from './components/WeightSheet';
import { LiftDetail } from './components/LiftDetail';
import { Icon, Sheet } from './components/ui';
import { usePill } from './components/motion';

type Tab = 'home' | 'progress' | 'streak' | 'me';
const TABS: { id: Tab; label: string; icon: JSX.Element }[] = [
  { id: 'home', label: 'Home', icon: Icon.home },
  { id: 'progress', label: 'Progress', icon: Icon.progress },
  { id: 'streak', label: 'Streak', icon: Icon.streak },
  { id: 'me', label: 'Me', icon: Icon.me },
];

export function App() {
  const [tab, setTabNow] = useState<Tab>('home');
  // Which way the next page slides in: tabs to the left come from the left.
  const back = useRef(false);
  const setTab = (t: Tab) => { if (t === tab) return; back.current = TABS.findIndex((x) => x.id === t) < TABS.findIndex((x) => x.id === tab); setTabNow(t); };
  const nav = useRef<HTMLElement>(null);
  const pill = usePill(nav, '[aria-current="page"]');
  // The tab bar hides while scrolling down and comes back on any scroll up (like YouTube).
  const [navHidden, setNavHidden] = useState(false);
  useEffect(() => {
    const last = new WeakMap<EventTarget, number>();
    const onScroll = (e: Event) => {
      const el = e.target as HTMLElement;
      if (!(el instanceof HTMLElement) || !el.classList.contains('screen') || el.closest('.overlay')) return;
      const y = el.scrollTop, prev = last.get(el) ?? 0;
      last.set(el, y);
      const atBottom = el.scrollHeight - el.clientHeight - y < 4;
      if (y < 40) setNavHidden(false);
      else if (y - prev > 6 && !atBottom) setNavHidden(true);
      else if (prev - y > 6) setNavHidden(false);
    };
    document.addEventListener('scroll', onScroll, true);
    return () => document.removeEventListener('scroll', onScroll, true);
  }, []);
  useEffect(() => setNavHidden(false), [tab]);
  const [logging, setLogging] = useState(false);
  const [weight, setWeight] = useState(false);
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
    setTab('me');
    const msgs: Record<string, string> = {
      connected: 'Google Health is connected. Your recent weigh-ins are being pulled in now.',
      cancelled: 'Google connection was cancelled. Nothing changed.',
      expired: 'That connection attempt expired. Tap Connect Google Health again.',
      failed: 'Google sign-in went through, but saving the connection failed. Try again in a minute.',
    };
    setNotice(msgs[r] ?? 'Google connection finished.');
    if (r === 'connected') void syncAllNow();
  }, []);
  setHeightCm(useStore((s) => s.settings.heightCm));

  return (
    <div className={`app${back.current ? ' back' : ''}`}>
      {tab === 'home' && <Home onWeight={() => setWeight(true)} onGo={setTab} onLift={setLift} />}
      {tab === 'progress' && <Progress onWeight={() => setWeight(true)} onLift={setLift} />}
      {tab === 'streak' && <Streak />}
      {tab === 'me' && <Me />}

      {/* Settings don't need the log button, and it covered text there. */}
      {(tab !== 'me' || active) && <button className={`fab ${active ? 'live' : ''} ${navHidden ? 'low' : ''}`} aria-label={active ? 'Resume workout' : 'Log a workout'} onClick={() => setLogging(true)}>{Icon.plus}</button>}

      <nav ref={nav} className={`nav ${navHidden ? 'hidden' : ''}`} aria-label="Main" {...(lift || logging ? { inert: '' as unknown as boolean } : {})}>
        <span ref={pill} className="t-pill" aria-hidden="true" />
        {TABS.map((t) => (
          <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>{t.icon}{t.label}</button>
        ))}
      </nav>

      {lift && <LiftDetail liftKey={lift} onClose={() => setLift(null)} />}
      {logging && <Logger onClose={() => setLogging(false)} />}
      {weight && <WeightSheet onClose={() => setWeight(false)} />}
      {notice && (
        <Sheet title="Google Health" onClose={() => setNotice(null)}>
          <p style={{ margin: 0 }}>{notice}</p>
          <button className="btn big-btn" onClick={() => setNotice(null)}>OK</button>
        </Sheet>
      )}
    </div>
  );
}
