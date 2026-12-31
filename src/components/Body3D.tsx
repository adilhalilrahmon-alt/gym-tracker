// The figure on the Body page: a lit, solid 3D body built to your tape numbers. Drawn only when
// something changes, so it costs nothing while it stands still.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SITES, buildVerts, decodeBody, fitShape, normalsOf, skinShift, tapeRing, type BodyMesh, type FitTarget, type Mix, type Site } from '../lib/body3d';
import { camera, clearFrame, dress, drawFigure, drawStrip, project, spotAt, type Figure, type Frame, type RGB } from '../lib/raster';
import type { AvatarFeatures } from '../lib/store';
import { calm } from './motion';

let mesh: BodyMesh | null = null;
let loading: Promise<BodyMesh> | null = null;
function loadMesh(): Promise<BodyMesh> {
  loading ??= (async () => {
    const res = await fetch('./body/man.bin');
    if (!res.ok || !res.body) throw new Error('Could not load the body');
    const buf = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return (mesh = decodeBody(buf));
  })();
  loading.catch(() => { loading = null; });
  return loading;
}
export function useBodyMesh(): { mesh: BodyMesh | null; error: boolean; retry: () => void } {
  const [m, setM] = useState(mesh);
  const [error, setError] = useState(false);
  const [n, setN] = useState(0);
  useEffect(() => { if (m) return; let on = true; setError(false); loadMesh().then((x) => on && setM(x), () => on && setError(true)); return () => { on = false; }; }, [m, n]);
  return { mesh: m, error, retry: () => setN(n + 1) };
}

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as RGB;
const LOOK: AvatarFeatures = { skin: '#D79A70', hair: '#2A1B14', eyebrows: '#2A1B14', hairStyle: 'short', facialHair: 'none', glasses: false };

export interface Body3DProps {
  mesh: BodyMesh;
  shape: FitTarget;
  /** The body to compare with. */
  then?: FitTarget | null;
  /** 'look' is you; 'change' paints where the skin moved between `then` and `shape`. */
  mode: 'look' | 'change';
  /** Show both bodies side by side, `then` on the left. */
  pair?: boolean;
  /** 3 draws the difference three times larger than life. */
  boost?: number;
  look?: AvatarFeatures;
  focus: Site | null;
  onPick: (s: Site | null) => void;
  /** Largest move of the skin shown at full colour, in cm. */
  onLimit?: (cm: number) => void;
  label: string;
}

export function Body3D(props: Body3DProps) {
  const { mesh: b, shape, then, mode, boost = 1, focus, onPick, label } = props;
  const look = props.look ?? LOOK;
  const canvas = useRef<HTMLCanvasElement>(null);
  const dots = useRef<HTMLDivElement>(null);
  const view = useRef({ yaw: 0.35, vel: 0, zoom: 0, site: null as Site | null, raf: 0 });
  const mixes = useRef<{ now?: Mix; then?: Mix }>({});
  const parts = useRef<{ now: Figure; then: Figure | null; ring: { now: Float32Array; then: Float32Array | null } | null; lim: number } | null>(null);
  const api = useRef<{ draw: () => void } | null>(null);
  const pr = useRef(props); pr.current = props;

  // ---- shapes ----
  const key = JSON.stringify([shape, then, mode, boost, look.hairStyle, focus]);
  useLayoutEffect(() => {
    const mNow = fitShape(b, shape, mixes.current.now); mixes.current.now = mNow;
    let v = buildVerts(b, mNow, shape.heightCm), t: Float32Array | null = null;
    if (then) {
      const mThen = fitShape(b, then, mixes.current.then); mixes.current.then = mThen;
      t = buildVerts(b, mThen, then.heightCm);
      if (boost !== 1) { const far = new Float32Array(v.length); for (let i = 0; i < v.length; i++) far[i] = t[i] + (v[i] - t[i]) * boost; v = far; }
    }
    let shift: Float32Array | null = null, lim = 0.3;
    if (t) {
      shift = skinShift(b, v, t, normalsOf(b, v));
      const s = Array.from(shift, Math.abs).sort((x, y) => x - y);
      lim = Math.max(0.15, Math.ceil(s[Math.floor(s.length * 0.985)] * 20) / 20);
    }
    const ringOf = (x: Float32Array) => {
      if (!focus) return null;
      const { pts, axis } = tapeRing(b, x, focus), c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length, a[2] + p[2] / pts.length], [0, 0, 0]);
      const out: number[] = [], w = 0.75;
      for (let i = 0; i <= pts.length; i++) {
        const p = pts[i % pts.length], d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]], l = Math.hypot(...(d as [number, number, number])) || 1;
        for (const s of [-w, w]) out.push(...[0, 1, 2].map((q) => p[q] + (d[q] / l) * 0.55 + axis[q] * s));
      }
      return Float32Array.from(out);
    };
    parts.current = { now: dress(b, v, look.hairStyle, true, shift), then: t ? dress(b, t, look.hairStyle, true, null) : null, ring: focus ? { now: ringOf(v)!, then: t ? ringOf(t) : null } : null, lim };
    pr.current.onLimit?.(lim / boost);
    api.current?.draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b, key]);

  // ---- drawing ----
  useEffect(() => {
    const cv = canvas.current!, ctx = cv.getContext('2d')!;
    // One buffer for each sharpness, so going between them costs no new memory.
    const frames: Record<number, Frame & { img: ImageData }> = {};
    let rest = 0;
    const paint = (fine: boolean) => {
      const s = parts.current, P = pr.current, w = cv.clientWidth, h = cv.clientHeight;
      if (!s || !w || !h) return;
      // Two pixels a point while moving, four once it settles: the extra ones smooth the edges.
      const q = fine ? 4 : 2, W = Math.round(w * q), H = Math.round(h * q);
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      let F = frames[q];
      if (!F || F.w !== W || F.h !== H) { const img = ctx.createImageData(W, H); F = frames[q] = { w: W, h: H, img, px: new Uint32Array(img.data.buffer), z: new Float32Array(W * H), box: [0, 0, 0, 0] }; }
      clearFrame(F);
      const l = P.look ?? LOOK, two = !!P.pair && !!s.then, V = view.current, tall = P.shape.heightCm;
      const paintOf = (change: number) => ({ skin: rgb(l.skin), hair: rgb(l.hair), brow: rgb(l.eyebrows), wear: rgb('#F0B429'), hairy: l.hairStyle !== 'bald', beard: l.facialHair === 'beard' ? 0.75 : l.facialHair === 'stubble' ? 0.25 : 0, change });
      const body = (which: 'now' | 'then', x0: number, vw: number) => {
        const K = camera(b, tall, V.yaw, V.zoom, V.site, x0 * q, vw * q, H, 46 * q, (two ? 94 : 68) * q), fig = s[which] ?? s.now, ring = s.ring?.[which];
        drawFigure(F, b, fig, paintOf(P.mode === 'change' && which === 'now' && s.then ? s.lim : 0), K, x0 * q, (x0 + vw) * q);
        if (ring && V.zoom > 0.02) drawStrip(F, ring, rgb('#FFC53D'), K, x0 * q, (x0 + vw) * q);
        return K;
      };
      if (two) body('then', 0, w / 2);
      const K = two ? body('now', w / 2, w / 2) : body('now', 0, w);
      ctx.putImageData(F.img, 0, 0);
      // The marks follow the body.
      const el = dots.current;
      if (el) SITES.forEach((k, i) => {
        const c = el.children[i] as HTMLElement, p = project(K, spotAt(b, k, tall, k === 'biceps' || k === 'thigh' || k === 'calf')).map((n) => n / q);
        c.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px)`;
        c.style.opacity = String((1 - V.zoom) * (P.mode === 'look' ? 1 : 0.6));
        spots.current[i] = p;
      });
    };
    const draw = () => { paint(false); clearTimeout(rest); rest = window.setTimeout(() => paint(true), 120); };
    api.current = { draw };
    draw();
    const ro = new ResizeObserver(draw); ro.observe(cv);
    return () => { cancelAnimationFrame(view.current.raf); clearTimeout(rest); ro.disconnect(); api.current = null; };
  }, [b]);

  useEffect(() => api.current?.draw());

  // ---- zoom to a measurement and back ----
  useEffect(() => {
    const V = view.current, from = V.zoom, to = focus ? 1 : 0;
    if (focus) V.site = focus;
    cancelAnimationFrame(V.raf); V.vel = 0;
    if (calm() || (from === to && !focus)) { V.zoom = to; api.current?.draw(); return; }
    const t0 = performance.now();
    const go = (t: number) => { const k = Math.min(1, (t - t0) / 420), e = 1 - (1 - k) ** 3; V.zoom = from + (to - from) * e; api.current?.draw(); if (k < 1) V.raf = requestAnimationFrame(go); };
    V.raf = requestAnimationFrame(go);
  }, [focus]);

  // ---- turning ----
  const spots = useRef<number[][]>([]);
  const drag = useRef<{ x: number; y: number; t: number; moved: boolean } | null>(null);
  const spin = () => { const V = view.current; cancelAnimationFrame(V.raf); if (calm()) return; const go = () => { V.yaw += V.vel; V.vel *= 0.93; api.current?.draw(); if (Math.abs(V.vel) > 0.0008) V.raf = requestAnimationFrame(go); }; V.raf = requestAnimationFrame(go); };
  const still = useRef(false);
  const tap = (x: number, y: number) => {
    const r = canvas.current!.getBoundingClientRect();
    let best = -1, near = 46;
    spots.current.forEach((p, i) => { const d = Math.hypot(p[0] - (x - r.left), p[1] - (y - r.top)); if (d < near) { near = d; best = i; } });
    if (best >= 0) onPick(SITES[best]);
  };
  return (
    <>
      <canvas ref={canvas} role="img" aria-label={label} tabIndex={0}
        onKeyDown={(e) => { const d = e.key === 'ArrowLeft' ? -0.2 : e.key === 'ArrowRight' ? 0.2 : 0; if (d) { view.current.yaw += d; api.current?.draw(); e.preventDefault(); } }}
        onPointerDown={(e) => { if (view.current.zoom === 0 || view.current.zoom === 1) cancelAnimationFrame(view.current.raf); view.current.vel = 0; still.current = false; drag.current = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false }; e.currentTarget.setPointerCapture?.(e.pointerId); }}
        onPointerMove={(e) => {
          const d = drag.current; if (!d) return;
          const dx = e.clientX - d.x;
          if (!d.moved && Math.abs(dx) < 5) return;
          const now = performance.now(), step = dx * 0.0105;
          view.current.yaw += step; view.current.vel = step * Math.min(1, 16 / Math.max(1, now - d.t));
          drag.current = { x: e.clientX, y: e.clientY, t: now, moved: true };
          api.current?.draw();
        }}
        onPointerUp={(e) => { const d = drag.current; drag.current = null; if (!d) return; if (!d.moved) { still.current = Math.abs(e.clientY - d.y) < 10; return; } if (performance.now() - d.t > 60) view.current.vel = 0; spin(); }}
        onPointerCancel={() => { drag.current = null; still.current = false; }}
        // A click, not the finger lifting: iOS sends none when the touch only stopped a scroll.
        onClick={(e) => { if (!still.current) return; still.current = false; if (focus) onPick(null); else tap(e.clientX, e.clientY); }} />
      {/* Marks only: the canvas takes the taps, so a turn can start anywhere on the body. */}
      <div ref={dots} aria-hidden="true">{SITES.map((k) => <span key={k} className="spot"><i /></span>)}</div>
    </>
  );
}
