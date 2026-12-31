// Small moving parts. Each one moves only in answer to a tap, or while something is loading,
// and all of them stand still when the phone asks for reduced motion.
// Sources and licences: public/third-party.txt.
import { useEffect, useLayoutEffect, useRef, type HTMLAttributes, type RefObject } from 'react';
import { ORB_SPEED, drawOrb } from '../vendor/thinkingOrb';

export const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Keeps a pill under the active child of a bar and slides it when the choice changes (Transitions.dev, "Tabs sliding"). */
export function usePill(bar: RefObject<HTMLElement>, active: string) {
  const pill = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);
  const place = (slide: boolean) => {
    const p = pill.current, on = bar.current?.querySelector<HTMLElement>(active);
    if (!p) return;
    if (!on || !on.offsetWidth) { p.style.opacity = '0'; placed.current = false; return; }
    if (!slide) p.style.transition = 'none';
    p.style.opacity = '1';
    p.style.width = `${on.offsetWidth}px`;
    p.style.height = `${on.offsetHeight}px`;
    p.style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`;
    if (!slide) { void p.offsetWidth; p.style.transition = ''; }
    placed.current = true;
  };
  useLayoutEffect(() => place(placed.current));
  useEffect(() => {
    if (!bar.current || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => place(false)); // web font arriving, rotation
    ro.observe(bar.current);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return pill;
}

/** Segmented control. Children are buttons with aria-pressed. */
export function Seg({ children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  const bar = useRef<HTMLDivElement>(null);
  const pill = usePill(bar, '[aria-pressed="true"]');
  return <div ref={bar} className="seg" {...rest}><span ref={pill} className="t-pill" aria-hidden="true" />{children}</div>;
}

/** Tick that draws itself in once (Transitions.dev, "Success check"). */
export function Check({ size = 24 }: { size?: number }) {
  return (
    <span className="t-check" aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
    </span>
  );
}

/** Shown only while the coach is writing (Libraries.dev, "Thinking orbs"). */
export function Orb({ ink = '255,197,61' }: { ink?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current, ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    c.width = c.height = 20 * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (calm()) { drawOrb(ctx, 20, 0.6, ink); return; }
    let raf = 0;
    const loop = () => { drawOrb(ctx, 20, (performance.now() / 1000) * ORB_SPEED, ink); raf = requestAnimationFrame(loop); };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [ink]);
  return <canvas ref={ref} aria-hidden="true" style={{ width: 20, height: 20, display: 'block', flexShrink: 0 }} />;
}

type Roll = { pos: number; from: number; to: number };
const mod10 = (n: number) => ((n % 10) + 10) % 10;
const place = (el: HTMLElement, pos: number) => { el.style.transform = `translateY(${(-mod10(pos) / 11) * 100}%)`; };

/**
 * A number whose digits roll to a new value, up when it grows and down when it shrinks.
 * Still on first view. Adapted from affectUI's Number Ticker (MIT, © 2026 Florian Höller).
 */
export function Rolling({ text }: { text: string }) {
  const chars = [...text];
  let d = 0;
  // Keyed from the right, so the ones column stays the ones column when the number grows.
  const parts = chars.map((c, i) => ({ c, i })).reverse().map(({ c, i }) => (/\d/.test(c) ? { key: `d${d++}`, digit: +c } : { key: `s${chars.length - i}`, char: c })).reverse();
  const stacks = useRef(new Map<string, HTMLElement>());
  const rolls = useRef(new Map<string, Roll>());
  const prev = useRef<string | null>(null);

  useLayoutEffect(() => {
    const first = prev.current === null, up = parseFloat(text) >= parseFloat(prev.current ?? text);
    if (prev.current === text) return;
    prev.current = text;
    const live = new Set<string>();
    for (const p of parts) {
      if (!('digit' in p) || p.digit === undefined) continue;
      live.add(p.key);
      const r = rolls.current.get(p.key) ?? { pos: p.digit, from: p.digit, to: p.digit };
      r.from = r.pos;
      r.to = r.pos + (up ? mod10(p.digit - r.pos) : -mod10(r.pos - p.digit));
      if (first || calm()) r.pos = r.from = r.to = p.digit;
      rolls.current.set(p.key, r);
    }
    for (const k of [...rolls.current.keys()]) if (!live.has(k)) rolls.current.delete(k);
    const apply = () => rolls.current.forEach((r, k) => { const el = stacks.current.get(k); if (el) place(el, r.pos); });
    apply();
    if (first || calm()) return;
    // Behind a sheet nobody would see it, so wait until the sheet has gone.
    const t0 = performance.now() + (document.querySelector('.sheet-bg') ? 900 : 0);
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - t0) / 900)), e = 1 - (1 - t) ** 4;
      rolls.current.forEach((r) => { r.pos = r.from + (r.to - r.from) * e; });
      apply();
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); rolls.current.forEach((r) => { r.pos = r.to; }); apply(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  return (
    <span className="roll">
      <span className="sr">{text}</span>
      <span className="roll-track" aria-hidden="true">
        {parts.map((p) => 'digit' in p && p.digit !== undefined
          ? <span key={p.key} className="roll-col"><span className="roll-stack" ref={(el) => { if (el) { stacks.current.set(p.key, el); place(el, rolls.current.get(p.key)?.pos ?? p.digit!); } else stacks.current.delete(p.key); }}>{[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n, i) => <span key={i}>{n}</span>)}</span></span>
          : <span key={p.key}>{'char' in p ? p.char : ''}</span>)}
      </span>
    </span>
  );
}
