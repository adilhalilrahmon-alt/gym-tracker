// The figure on the Body page: a lit, solid 3D body built to your tape numbers. Drawn with plain
// WebGL (no 3D library), and only when something changes, so it costs nothing while it stands still.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SITES, buildVerts, decodeBody, fitShape, normalsOf, skinShift, tapeRing, type BodyMesh, type FitTarget, type Mix, type Site } from '../lib/body3d';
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

const VERT = `
attribute vec3 p; attribute vec3 n; attribute vec3 r; attribute vec3 e;
uniform mat4 m; uniform vec4 rot;
varying vec3 vn; varying vec3 vr; varying vec3 ve;
vec3 turn(vec3 a){ vec3 b=vec3(rot.x*a.x+rot.y*a.z,a.y,-rot.y*a.x+rot.x*a.z); return vec3(b.x,rot.z*b.y-rot.w*b.z,rot.w*b.y+rot.z*b.z); }
void main(){ vn=turn(n); vr=r; ve=e; gl_Position=m*vec4(turn(p),1.); }`;
const FRAG = `
precision highp float;
varying vec3 vn; varying vec3 vr; varying vec3 ve;
uniform vec3 skin,hair,brow,wear; uniform float change,lim,hairy,beard,flat_;
float hairline(vec3 r){ float x=abs(r.x); float t=smoothstep(.75,.2,r.z); return r.y-((1.-t)*(8.62-.1*x*x/.49-(1.35-min(r.z,1.35))*.6)+t*(7.55+.45*smoothstep(-.7,.35,r.z))); }
void main(){
  if(flat_>.5){ gl_FragColor=vec4(wear,1.); return; }
  vec3 n=normalize(vn); float ao=ve.x, arm=ve.y;
  bool head=vr.y>7.2; bool scalp=head&&hairy>.5&&hairline(vr)>.02;
  vec3 c=skin; float ex=abs(vr.x);
  if(change<.5){
    float band=vr.y-.12*vr.z;
    if(vr.y>-.88&&band<1.68&&arm<.5) c=band>1.5?wear*.82:wear;
    if(vr.z>1.02&&ex>.17&&ex<.5&&abs(vr.y-(8.07-.12*abs(ex-.36)))<.026) c=mix(skin,brow,.85);
    if(vr.z>1.02&&pow((ex-.31)/.105,2.)+pow((vr.y-7.925)/.04,2.)<1.) c=skin*.45;
    if(beard>0.&&vr.z>.25&&vr.y<7.62+.32*smoothstep(.45,.75,ex)&&vr.y>7.05&&!(vr.y>7.5&&ex<.2&&vr.y<7.6)) c=mix(c,hair,beard);
  } else {
    float t=clamp(ve.z/lim,-1.,1.); vec3 calm=vec3(.82,.81,.75);
    c=t>0.?mix(calm,vec3(1.,.44,.26),t):mix(calm,vec3(.10,.70,.63),-t);
  }
  if(scalp) c=hair;
  float d=clamp(dot(n,normalize(vec3(-.5,.62,.6)))*.85+.15,0.,1.);
  float f=clamp(dot(n,normalize(vec3(.75,.05,.35))),0.,1.);
  float o=.35+.65*pow(clamp(ao,0.,1.),.8);
  float rim=pow(clamp(1.-n.z,0.,1.),3.);
  vec3 light=(vec3(.15,.21,.235)+(.5+.5*n.y)*vec3(.28,.27,.25))*o+d*vec3(.98,.88,.76)*(.5+.5*o)*.82+f*vec3(.10,.22,.24);
  c=c*light+rim*vec3(.16,.26,.27)*o+pow(clamp(dot(n,normalize(vec3(-.25,.3,.92))),0.,1.),28.)*.06;
  gl_FragColor=vec4(c,1.);
}`;

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
const HAIR_CM: Record<AvatarFeatures['hairStyle'], number> = { bald: 0, buzz: 0.3, short: 1, curly: 2, medium: 1.8, long: 2 };
const LOOK: AvatarFeatures = { skin: '#D79A70', hair: '#2A1B14', eyebrows: '#2A1B14', hairStyle: 'short', facialHair: 'none', glasses: false };
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

interface Built { pos: Float32Array; nor: Float32Array; ext: Float32Array; bare: Float32Array }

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
  const parts = useRef<{ now: Built; then: Built | null; ring: { now: Float32Array; then: Float32Array | null } | null; lim: number } | null>(null);
  const api = useRef<{ draw: () => void; upload: () => void } | null>(null);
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
    const dress = (x: Float32Array, shift: Float32Array | null): Built => {
      const nor = normalsOf(b, x), pos = Float32Array.from(x), ext = new Float32Array(x.length), hair = HAIR_CM[look.hairStyle] ?? 1;
      for (let i = 0; i < b.nv; i++) {
        const j = i * 3, rx = b.rest[j], ry = b.rest[j + 1], rz = b.rest[j + 2];
        let out = 0;
        if (ry > 7.2 && hair) {
          const k = smooth(0.75, 0.2, rz), ax = Math.abs(rx);
          out = smooth(0, 0.35, ry - ((1 - k) * (8.62 - (0.1 * ax * ax) / 0.49 - (1.35 - Math.min(rz, 1.35)) * 0.6) + k * (7.55 + 0.45 * smooth(-0.7, 0.35, rz)))) * hair;
        } else if (mode === 'look' && b.arm[i] < 0.5) out = smooth(-0.95, -0.8, ry) * smooth(1.75, 1.62, ry - 0.12 * rz) * 0.5;
        if (out) { pos[j] += nor[j] * out; pos[j + 1] += nor[j + 1] * out; pos[j + 2] += nor[j + 2] * out; }
        ext[j] = b.ao[i]; ext[j + 1] = b.arm[i]; ext[j + 2] = shift ? shift[i] : 0;
      }
      return { pos, nor, ext, bare: x };
    };
    let shift: Float32Array | null = null, lim = 0.3;
    if (t) {
      shift = skinShift(v, t, normalsOf(b, v));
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
    parts.current = { now: dress(v, shift), then: t ? dress(t, null) : null, ring: focus ? { now: ringOf(v)!, then: t ? ringOf(t) : null } : null, lim };
    pr.current.onLimit?.(lim / boost);
    api.current?.upload();
    api.current?.draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b, key]);

  // ---- drawing ----
  useEffect(() => {
    const cv = canvas.current!;
    let gl: WebGLRenderingContext | null = null, prog: WebGLProgram, bufs: Record<string, WebGLBuffer>, U: Record<string, WebGLUniformLocation | null>;
    const start = () => {
      gl = cv.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true });
      if (!gl) return;
      const g = gl, sh = (type: number, src: string) => { const s = g.createShader(type)!; g.shaderSource(s, src); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS) && !g.isContextLost()) console.error(g.getShaderInfoLog(s)); return s; };
      prog = g.createProgram()!;
      g.attachShader(prog, sh(g.VERTEX_SHADER, VERT)); g.attachShader(prog, sh(g.FRAGMENT_SHADER, FRAG));
      ['p', 'n', 'r', 'e'].forEach((a, i) => g.bindAttribLocation(prog, i, a));
      g.linkProgram(prog); g.useProgram(prog);
      U = Object.fromEntries(['m', 'rot', 'skin', 'hair', 'brow', 'wear', 'change', 'lim', 'hairy', 'beard', 'flat_'].map((u) => [u, g.getUniformLocation(prog, u)]));
      bufs = Object.fromEntries(['ix', 'rest', 'np', 'nn', 'ne', 'tp', 'tn', 'te', 'rn', 'rt'].map((k) => [k, g.createBuffer()!]));
      g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, bufs.ix); g.bufferData(g.ELEMENT_ARRAY_BUFFER, b.tris, g.STATIC_DRAW);
      g.bindBuffer(g.ARRAY_BUFFER, bufs.rest); g.bufferData(g.ARRAY_BUFFER, b.rest, g.STATIC_DRAW);
      g.enable(g.DEPTH_TEST);
      upload();
    };
    const upload = () => {
      const g = gl, s = parts.current;
      if (!g || !s || g.isContextLost()) return;
      const put = (k: string, d: Float32Array) => { g.bindBuffer(g.ARRAY_BUFFER, bufs[k]); g.bufferData(g.ARRAY_BUFFER, d, g.DYNAMIC_DRAW); };
      put('np', s.now.pos); put('nn', s.now.nor); put('ne', s.now.ext);
      if (s.then) { put('tp', s.then.pos); put('tn', s.then.nor); put('te', s.then.ext); }
      if (s.ring) { put('rn', s.ring.now); if (s.ring.then) put('rt', s.ring.then); }
    };
    const draw = () => {
      const g = gl, s = parts.current, P = pr.current, w = cv.clientWidth, h = cv.clientHeight;
      if (!g || !s || !w || g.isContextLost()) return;
      const dpr = Math.min(3, window.devicePixelRatio || 1), W = Math.round(w * dpr), H = Math.round(h * dpr);
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      g.clearColor(0, 0, 0, 0); g.viewport(0, 0, W, H); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
      const l = P.look ?? LOOK, two = !!P.pair && !!s.then, V = view.current;
      g.uniform3fv(U.skin, rgb(l.skin)); g.uniform3fv(U.hair, rgb(l.hair)); g.uniform3fv(U.brow, rgb(l.eyebrows));
      g.uniform1f(U.lim, s.lim); g.uniform1f(U.hairy, l.hairStyle === 'bald' ? 0 : 1);
      g.uniform1f(U.beard, l.facialHair === 'beard' ? 0.75 : l.facialHair === 'stubble' ? 0.25 : 0);
      const tall = P.shape.heightCm, pitch = 0.06, cx = Math.cos(V.yaw), sx = Math.sin(V.yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      const site = V.site, z = V.zoom, cmPer = tall / (b.top - b.floor);
      const aim = site ? b.anchors[site] : null;
      const turned = (p: number[]) => { const x = cx * p[0] + sx * p[2], zz = -sx * p[0] + cx * p[2]; return [x, cp * p[1] - sp * zz, sp * p[1] + cp * zz]; };
      const target = aim ? turned([aim[0] * cmPer, (aim[1] - b.floor) * cmPer, aim[2] * cmPer]) : null;
      const body = (which: 'now' | 'then', x0: number, vw: number) => {
        g.viewport(x0 * dpr, 0, vw * dpr, H);
        // A long lens: a little depth, no distortion.
        const dist = 900, span0 = tall * 1.16, span = span0 * (1 - z) + 62 * z, midY = tall * 0.505 * cp;
        const ty = midY * (1 - z) + (target ? target[1] : midY) * z, tx = (target ? target[0] : 0) * z;
        const f = (2 * dist) / span, a = (f * H) / (vw * dpr), near = 500, far = 1400;
        g.uniformMatrix4fv(U.m, false, [a, 0, 0, 0, 0, f, 0, 0, 0, 0, -(far + near) / (far - near), -1, -a * tx, -f * ty, ((far + near) / (far - near)) * dist - (2 * far * near) / (far - near), dist]);
        g.uniform4f(U.rot, cx, sx, cp, sp);
        g.uniform1f(U.change, P.mode === 'change' && which === 'now' && s.then ? 1 : 0); g.uniform1f(U.flat_, 0);
        g.uniform3fv(U.wear, rgb('#F0B429'));
        const k = which === 'now' ? 'n' : 't';
        [[0, k + 'p'], [1, k + 'n'], [2, 'rest'], [3, k + 'e']].forEach(([i, n]) => { g.bindBuffer(g.ARRAY_BUFFER, bufs[n as string]); g.enableVertexAttribArray(i as number); g.vertexAttribPointer(i as number, 3, g.FLOAT, false, 0, 0); });
        g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, bufs.ix); g.drawElements(g.TRIANGLES, b.tris.length, g.UNSIGNED_SHORT, 0);
        const ring = which === 'now' ? s.ring?.now : s.ring?.then;
        if (ring && z > 0.02) {
          g.uniform1f(U.flat_, 1); g.uniform3fv(U.wear, rgb('#FFC53D'));
          g.bindBuffer(g.ARRAY_BUFFER, bufs[which === 'now' ? 'rn' : 'rt']); g.vertexAttribPointer(0, 3, g.FLOAT, false, 0, 0);
          [1, 2, 3].forEach((i) => { g.disableVertexAttribArray(i); g.vertexAttrib3f(i, 0, 0, 1); });
          g.drawArrays(g.TRIANGLE_STRIP, 0, ring.length / 3);
        }
        return (p: number[]) => { const q = turned(p), d = dist - q[2]; return [x0 + vw / 2 + ((q[0] - tx) * a * vw) / 2 / d, h / 2 - ((q[1] - ty) * f * h) / 2 / d, q[2]]; };
      };
      const proj = two ? (body('then', 0, w / 2), body('now', w / 2, w / 2)) : body('now', 0, w);
      // Tap targets follow the body.
      const el = dots.current;
      if (el) SITES.forEach((k, i) => {
        const c = el.children[i] as HTMLElement, a = b.anchors[k], side = k === 'biceps' || k === 'thigh' || k === 'calf' ? a[0] : 0;
        const p = proj([side * cmPer, (a[1] - b.floor) * cmPer, a[2] * cmPer]);
        c.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px)`;
        c.style.opacity = String((1 - V.zoom) * (P.mode === 'look' ? 1 : 0.6));
        spots.current[i] = [p[0], p[1]];
      });
    };
    api.current = { draw, upload };
    start(); draw();
    const lost = (e: Event) => { e.preventDefault(); gl = null; };
    const back = () => { start(); draw(); };
    cv.addEventListener('webglcontextlost', lost); cv.addEventListener('webglcontextrestored', back);
    const seen = () => { if (document.visibilityState === 'visible') draw(); };
    document.addEventListener('visibilitychange', seen);
    const ro = new ResizeObserver(draw); ro.observe(cv);
    return () => {
      cancelAnimationFrame(view.current.raf); ro.disconnect(); api.current = null;
      cv.removeEventListener('webglcontextlost', lost); cv.removeEventListener('webglcontextrestored', back);
      document.removeEventListener('visibilitychange', seen);
      Object.values(bufs ?? {}).forEach((x) => gl?.deleteBuffer(x));
    };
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
        onPointerDown={(e) => { if (view.current.zoom === 0 || view.current.zoom === 1) cancelAnimationFrame(view.current.raf); view.current.vel = 0; drag.current = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false }; e.currentTarget.setPointerCapture?.(e.pointerId); }}
        onPointerMove={(e) => {
          const d = drag.current; if (!d) return;
          const dx = e.clientX - d.x;
          if (!d.moved && Math.abs(dx) < 5) return;
          const now = performance.now(), step = dx * 0.0105;
          view.current.yaw += step; view.current.vel = step * Math.min(1, 16 / Math.max(1, now - d.t));
          drag.current = { x: e.clientX, y: e.clientY, t: now, moved: true };
          api.current?.draw();
        }}
        onPointerUp={(e) => { const d = drag.current; drag.current = null; if (!d) return; if (!d.moved) { if (focus) onPick(null); else tap(e.clientX, e.clientY); return; } if (performance.now() - d.t > 60) view.current.vel = 0; spin(); }}
        onPointerCancel={() => { drag.current = null; }} />
      {/* Marks only: the canvas takes the taps, so a turn can start anywhere on the body. */}
      <div ref={dots} aria-hidden="true">{SITES.map((k) => <span key={k} className="spot"><i /></span>)}</div>
    </>
  );
}
