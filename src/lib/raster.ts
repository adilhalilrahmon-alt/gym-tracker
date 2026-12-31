// Draws the body mesh into a plain pixel buffer. No WebGL: it looks the same on every device,
// never loses its context when the phone sleeps, and can be tested without a screen.
import { normalsOf, type BodyMesh, type Site } from './body3d';
import type { AvatarFeatures } from './store';

export interface Frame { w: number; h: number; px: Uint32Array; z: Float32Array; box: [number, number, number, number] }
export type RGB = [number, number, number];
/** One figure: vertex positions (cm), normals, and [shade, arm, skin move in cm] for each vertex. */
export interface Figure { pos: Float32Array; nor: Float32Array; ext: Float32Array }
export interface Paint { skin: RGB; hair: RGB; brow: RGB; wear: RGB; hairy: boolean; beard: number; /** Paint the change map, with this many cm at full colour. */ change: number }
/** Turned by cos/sin of yaw and pitch, seen from `dist` cm, `f` pixels tall per unit of slope. */
export interface Cam { cx: number; sx: number; cp: number; sp: number; tx: number; ty: number; dist: number; f: number; midX: number; midY: number }

const step = (a: number, b: number, x: number) => { let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const L1 = unit(-0.5, 0.62, 0.6), L2 = unit(0.75, 0.05, 0.35), L3 = unit(-0.25, 0.3, 0.92);
function unit(x: number, y: number, z: number) { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; }

const STILL: RGB = [0.82, 0.81, 0.75], MORE: RGB = [1, 0.44, 0.26], LESS: RGB = [0.1, 0.7, 0.63];
const c: RGB = [0, 0, 0];
const set = (a: RGB) => { c[0] = a[0]; c[1] = a[1]; c[2] = a[2]; };
const blend = (a: RGB, b: RGB, t: number) => { for (let i = 0; i < 3; i++) c[i] = a[i] + (b[i] - a[i]) * t; };

/** Bare colour at a point of the resting body. Also returns which part it is, so plain areas can skip this per pixel. */
function albedo(P: Paint, x: number, y: number, z: number, arm: number, move: number): number {
  let part = 0;
  const ex = Math.abs(x);
  if (P.change) {
    const t = Math.max(-1, Math.min(1, move / P.change));
    blend(STILL, t > 0 ? MORE : LESS, Math.abs(t));
    const band = y - 0.12 * z;
    if (y > -0.88 && band < 1.68 && arm < 0.5) { const k = band > 1.5 || y < -0.72 ? 0.72 : 0.88; c[0] *= k; c[1] *= k; c[2] *= k; part = k > 0.8 ? 1 : 2; }
  } else {
    set(P.skin);
    const band = y - 0.12 * z;
    if (y > -0.88 && band < 1.68 && arm < 0.5) { set(P.wear); part = 1; if (band > 1.5) { c[0] *= 0.82; c[1] *= 0.82; c[2] *= 0.82; part = 2; } }
    else if (y > 7) {
      if (z > 1.02 && ex > 0.17 && ex < 0.5 && Math.abs(y - (8.07 - 0.12 * Math.abs(ex - 0.36))) < 0.026) blend(P.skin, P.brow, 0.85);
      if (z > 1.02 && ((ex - 0.31) / 0.105) ** 2 + ((y - 7.925) / 0.04) ** 2 < 1) { set(P.skin); c[0] *= 0.45; c[1] *= 0.45; c[2] *= 0.45; }
      if (P.beard && z > 0.25 && y < 7.62 + 0.32 * step(0.45, 0.75, ex) && y > 7.05 && !(y > 7.5 && ex < 0.2 && y < 7.6)) blend(P.skin, P.hair, P.beard);
    }
  }
  if (y > 7.2 && P.hairy) {
    const t = step(0.75, 0.2, z), line = (1 - t) * (8.62 - (0.1 * x * x) / 0.49 - (1.35 - Math.min(z, 1.35)) * 0.6) + t * (7.55 + 0.45 * step(-0.7, 0.35, z));
    if (y - line > 0.02) { set(P.hair); part = 3; }
  }
  return part;
}

let S = { n: 0, sx: new Float32Array(0), sy: new Float32Array(0), sz: new Float32Array(0), li: new Float32Array(0), ad: new Float32Array(0), co: new Float32Array(0), id: new Uint8Array(0) };
const room = (n: number) => { if (S.n < n) S = { n, sx: new Float32Array(n), sy: new Float32Array(n), sz: new Float32Array(n), li: new Float32Array(n * 3), ad: new Float32Array(n * 3), co: new Float32Array(n * 3), id: new Uint8Array(n) }; return S; };

export function clearFrame(f: Frame) { f.px.fill(0); f.z.fill(-1e9); f.box = [f.w, f.h, 0, 0]; }

/** Draw one figure, kept between columns x0 and x1. */
export function drawFigure(F: Frame, b: BodyMesh, g: Figure, P: Paint, K: Cam, x0: number, x1: number) {
  const { sx, sy, sz, li, ad, co, id } = room(b.nv), { pos, nor, ext } = g, R = b.rest;
  const { cx, sx: sn, cp, sp, tx, ty, dist, f, midX, midY } = K;
  for (let i = 0; i < b.nv; i++) {
    const j = i * 3;
    const X = cx * pos[j] + sn * pos[j + 2], q = -sn * pos[j] + cx * pos[j + 2], Y = cp * pos[j + 1] - sp * q, Z = sp * pos[j + 1] + cp * q, k = f / (dist - Z);
    sx[i] = midX + (X - tx) * k; sy[i] = midY - (Y - ty) * k; sz[i] = Z;
    const nx = cx * nor[j] + sn * nor[j + 2], nq = -sn * nor[j] + cx * nor[j + 2], ny = cp * nor[j + 1] - sp * nq, nz = sp * nor[j + 1] + cp * nq;
    const d = Math.max(0, Math.min(1, (nx * L1[0] + ny * L1[1] + nz * L1[2]) * 0.85 + 0.15)), fill = Math.max(0, nx * L2[0] + ny * L2[1] + nz * L2[2]);
    const o = 0.35 + 0.65 * Math.pow(Math.max(0, Math.min(1, ext[j])), 0.8), up = 0.5 + 0.5 * ny, sun = d * (0.5 + 0.5 * o) * 0.82;
    let rim = Math.max(0, Math.min(1, 1 - nz)); rim = rim * rim * rim * o;
    const h = Math.max(0, nx * L3[0] + ny * L3[1] + nz * L3[2]), shine = Math.pow(h, 28) * 0.06;
    li[j] = (0.15 + up * 0.28) * o + sun * 0.98 + fill * 0.1; li[j + 1] = (0.21 + up * 0.27) * o + sun * 0.88 + fill * 0.22; li[j + 2] = (0.235 + up * 0.25) * o + sun * 0.76 + fill * 0.24;
    ad[j] = rim * 0.16 + shine; ad[j + 1] = rim * 0.26 + shine; ad[j + 2] = rim * 0.27 + shine;
    id[i] = albedo(P, R[j], R[j + 1], R[j + 2], ext[j + 1], ext[j + 2]);
    if (R[j + 1] > 7 && R[j + 2] > 0.2 && !P.change) id[i] = 9;
    for (let a = 0; a < 3; a++) co[j + a] = (c[a] * li[j + a] + ad[j + a]) * 255;
  }
  const T = b.tris, { w, h: H, px, z } = F, lo = Math.max(0, Math.floor(x0)), hi = Math.min(w, Math.ceil(x1)) - 1, box = F.box;
  for (let t = 0; t < T.length; t += 3) {
    const A = T[t], B = T[t + 1], C = T[t + 2], ax = sx[A], ay = sy[A], bx = sx[B], by = sy[B], ex = sx[C], ey = sy[C];
    const area = (bx - ax) * (ey - ay) - (by - ay) * (ex - ax);
    if (area >= 0) continue; // facing away (y runs down)
    const l = Math.max(lo, Math.ceil(Math.min(ax, bx, ex) - 0.5)), r = Math.min(hi, Math.floor(Math.max(ax, bx, ex) - 0.5));
    const u = Math.max(0, Math.ceil(Math.min(ay, by, ey) - 0.5)), v = Math.min(H - 1, Math.floor(Math.max(ay, by, ey) - 0.5));
    if (l > r || u > v) continue;
    if (l < box[0]) box[0] = l; if (u < box[1]) box[1] = u; if (r > box[2]) box[2] = r; if (v > box[3]) box[3] = v;
    const k = 1 / area;
    const plain = id[A] === id[B] && id[B] === id[C] && id[A] !== 9, a3 = A * 3, b3 = B * 3, c3 = C * 3;
    for (let y = u; y <= v; y++) {
      const py = y + 0.5 - ay;
      let row = y * w + l;
      for (let x = l; x <= r; x++, row++) {
        const pX = x + 0.5 - ax;
        // Shares of B and C at this pixel.
        const wb = (pX * (ey - ay) - py * (ex - ax)) * k, wc = (py * (bx - ax) - pX * (by - ay)) * k, wa = 1 - wb - wc;
        if (wa < -1e-4 || wb < -1e-4 || wc < -1e-4) continue;
        const depth = wa * sz[A] + wb * sz[B] + wc * sz[C];
        if (depth <= z[row]) continue;
        z[row] = depth;
        let cr: number, cg: number, cb: number;
        if (plain) {
          cr = wa * co[a3] + wb * co[b3] + wc * co[c3]; cg = wa * co[a3 + 1] + wb * co[b3 + 1] + wc * co[c3 + 1]; cb = wa * co[a3 + 2] + wb * co[b3 + 2] + wc * co[c3 + 2];
        } else {
          albedo(P, wa * R[a3] + wb * R[b3] + wc * R[c3], wa * R[a3 + 1] + wb * R[b3 + 1] + wc * R[c3 + 1], wa * R[a3 + 2] + wb * R[b3 + 2] + wc * R[c3 + 2], wa * ext[a3 + 1] + wb * ext[b3 + 1] + wc * ext[c3 + 1], wa * ext[a3 + 2] + wb * ext[b3 + 2] + wc * ext[c3 + 2]);
          cr = (c[0] * (wa * li[a3] + wb * li[b3] + wc * li[c3]) + wa * ad[a3] + wb * ad[b3] + wc * ad[c3]) * 255;
          cg = (c[1] * (wa * li[a3 + 1] + wb * li[b3 + 1] + wc * li[c3 + 1]) + wa * ad[a3 + 1] + wb * ad[b3 + 1] + wc * ad[c3 + 1]) * 255;
          cb = (c[2] * (wa * li[a3 + 2] + wb * li[b3 + 2] + wc * li[c3 + 2]) + wa * ad[a3 + 2] + wb * ad[b3 + 2] + wc * ad[c3 + 2]) * 255;
        }
        px[row] = 0xff000000 | ((cb > 255 ? 255 : cb) << 16) | ((cg > 255 ? 255 : cg) << 8) | (cr > 255 ? 255 : cr);
      }
    }
  }
}

/** A flat-coloured strip (the tape around a measurement), hidden where the body is in front of it. */
export function drawStrip(F: Frame, pts: Float32Array, color: RGB, K: Cam, x0: number, x1: number) {
  const n = pts.length / 3, X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n), col = (0xff000000 | ((color[2] * 255) << 16) | ((color[1] * 255) << 8) | (color[0] * 255)) >>> 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i * 3], b = pts[i * 3 + 1], d = pts[i * 3 + 2], q = -K.sx * a + K.cx * d, zz = K.sp * b + K.cp * q, k = K.f / (K.dist - zz);
    X[i] = K.midX + (K.cx * a + K.sx * d - K.tx) * k; Y[i] = K.midY - (K.cp * b - K.sp * q - K.ty) * k; Z[i] = zz;
  }
  const lo = Math.max(0, Math.floor(x0)), hi = Math.min(F.w, Math.ceil(x1)) - 1;
  for (let i = 0; i + 2 < n; i++) {
    const A = i, B = i + 1, C = i + 2, area = (X[B] - X[A]) * (Y[C] - Y[A]) - (Y[B] - Y[A]) * (X[C] - X[A]);
    if (!area) continue;
    const l = Math.max(lo, Math.ceil(Math.min(X[A], X[B], X[C]) - 0.5)), r = Math.min(hi, Math.floor(Math.max(X[A], X[B], X[C]) - 0.5)), u = Math.max(0, Math.ceil(Math.min(Y[A], Y[B], Y[C]) - 0.5)), v = Math.min(F.h - 1, Math.floor(Math.max(Y[A], Y[B], Y[C]) - 0.5));
    if (l <= r && u <= v) F.box = [Math.min(F.box[0], l), Math.min(F.box[1], u), Math.max(F.box[2], r), Math.max(F.box[3], v)];
    for (let y = u; y <= v; y++) for (let x = l; x <= r; x++) {
      const p = x + 0.5 - X[A], q = y + 0.5 - Y[A], wb = (p * (Y[C] - Y[A]) - q * (X[C] - X[A])) / area, wc = (q * (X[B] - X[A]) - p * (Y[B] - Y[A])) / area;
      if (wb < 0 || wc < 0 || wb + wc > 1) continue;
      const d = (1 - wb - wc) * Z[A] + wb * Z[B] + wc * Z[C], at = y * F.w + x;
      if (d > F.z[at]) { F.z[at] = d; F.px[at] = col; }
    }
  }
}

const HAIR_CM: Record<AvatarFeatures['hairStyle'], number> = { bald: 0, buzz: 0.3, short: 1, curly: 2, medium: 1.8, long: 2 };

/** Vertices of a built body, with hair and shorts given a little thickness. */
export function dress(b: BodyMesh, x: Float32Array, hairStyle: AvatarFeatures['hairStyle'], shorts: boolean, shift: Float32Array | null): Figure {
  const nor = normalsOf(b, x), pos = Float32Array.from(x), ext = new Float32Array(x.length), hair = HAIR_CM[hairStyle] ?? 1;
  for (let i = 0; i < b.nv; i++) {
    const j = i * 3, rx = b.rest[j], ry = b.rest[j + 1], rz = b.rest[j + 2];
    let out = 0;
    if (ry > 7.2 && hair) {
      const k = step(0.75, 0.2, rz), ax = Math.abs(rx);
      out = step(0, 0.35, ry - ((1 - k) * (8.62 - (0.1 * ax * ax) / 0.49 - (1.35 - Math.min(rz, 1.35)) * 0.6) + k * (7.55 + 0.45 * step(-0.7, 0.35, rz)))) * hair;
    } else if (shorts && b.arm[i] < 0.5) out = step(-0.95, -0.8, ry) * step(1.75, 1.62, ry - 0.12 * rz) * 0.5;
    if (out) { pos[j] += nor[j] * out; pos[j + 1] += nor[j + 1] * out; pos[j + 2] += nor[j + 2] * out; }
    ext[j] = b.ao[i]; ext[j + 1] = b.arm[i]; ext[j + 2] = shift ? shift[i] : 0;
  }
  return { pos, nor, ext };
}

/** Where a spot of the resting body sits on a body this tall, in cm from the floor. */
export const spotAt = (b: BodyMesh, site: Site, tall: number, side = true): number[] => {
  const k = tall / (b.top - b.floor), a = b.anchors[site];
  // The shoulder's mark goes on one shoulder, clear of the chest's; the neck's sits below the chin.
  if (site === 'shoulders') return [-b.anchors.biceps[0] * k * 0.9, (a[1] - b.floor) * k, a[2] * k * 0.4];
  return [side ? a[0] * k : 0, (a[1] - b.floor - (site === 'neck' ? 0.22 : 0)) * k, a[2] * k];
};

/** The view: the whole body between `top` and `foot`, or `zoom` of the way in on one spot. All in pixels but `tall`. */
export function camera(b: BodyMesh, tall: number, yaw: number, zoom: number, site: Site | null, x0: number, vw: number, h: number, top = 0, foot = 0): Cam {
  const t0 = top * (1 - zoom), use = h - t0 - foot * (1 - zoom);
  const cx = Math.cos(yaw), sx = Math.sin(yaw), cp = Math.cos(0.06), sp = Math.sin(0.06), dist = 900;
  // A long lens: a little depth, no distortion.
  const span = tall * 1.07 * (1 - zoom) + 58 * zoom, mid = tall * 0.505 * cp;
  const K: Cam = { cx, sx, cp, sp, tx: 0, ty: mid, dist, f: (dist * use) / span, midX: x0 + vw / 2, midY: t0 + use / 2 };
  if (site) { const a = b.anchors[site], k = tall / (b.top - b.floor), [x, y] = turn(K, [a[0] * k, (a[1] - b.floor) * k, a[2] * k]); K.tx = x * zoom; K.ty = mid * (1 - zoom) + (y + 7) * zoom; }
  return K;
}
const turn = (K: Cam, p: number[]) => { const q = -K.sx * p[0] + K.cx * p[2]; return [K.cx * p[0] + K.sx * p[2], K.cp * p[1] - K.sp * q, K.sp * p[1] + K.cp * q]; };
/** A point of the body on the picture. */
export const project = (K: Cam, p: number[]) => { const q = turn(K, p), k = K.f / (K.dist - q[2]); return [K.midX + (q[0] - K.tx) * k, K.midY - (q[1] - K.ty) * k]; };
