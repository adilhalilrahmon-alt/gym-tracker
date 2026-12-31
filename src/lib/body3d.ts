// A real 3D body whose tape measurements match yours.
//
// The mesh and its shape targets come from MakeHuman (CC0, see public/third-party.txt), posed at
// rest and packed into public/body/man.bin. A shape is the average man plus a mix of:
//   - build: a 3 x 3 grid of muscle (low, average, high) by weight (low, average, high)
//   - one local target per tape site, for whatever build alone can't explain
// fitShape() finds the mix whose girths, read off the mesh the way a tape would, equal the numbers
// it is given. Nothing here knows about dates or scans; lib/body.ts decides the numbers.

export const SITES = ['neck', 'shoulders', 'chest', 'biceps', 'waist', 'hips', 'thigh', 'calf'] as const;
export type Site = (typeof SITES)[number];
/** Tape numbers in inches. Biceps is the flexed number people log. */
export type TapeSet = Record<Site, number>;

/** An arm hangs relaxed on the figure; relaxed is about 7% smaller than flexed. */
export const RELAXED = 0.93;

interface Shape { name: string; ix: Uint16Array; d: Float32Array }
interface Loop { a: Uint16Array; b: Uint16Array; t: Float32Array; u: number[]; v: number[] }
export interface BodyMesh {
  /** Vertices in the stored half (first `nc` lie on the centre line), and in the whole body. */
  nh: number; nc: number; nv: number;
  base: Float32Array;
  tris: Uint16Array;
  /** Whole-body copies of the resting shape: used to place paint and lines, whatever the build. */
  rest: Float32Array;
  arm: Float32Array;
  /** How open each point is to the room, 0–1 (baked ambient light). */
  ao: Float32Array;
  shapes: Shape[];
  loops: Record<Site, Loop>;
  anchors: Record<Site, [number, number, number]>;
  floor: number; top: number;
  /** Per site: each tape point in the tape's own plane, for the average body and for every shape. */
  probe: Record<Site, { p: Float32Array; d: Float32Array[] }>;
}

/** Unpack man.bin (already gunzipped). */
export function decodeBody(buf: ArrayBuffer): BodyMesh {
  const hl = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const { nh, nc, nt, s } = head as { nh: number; nc: number; nt: number; s: number };
  let o = 4 + hl;
  const u16 = (n: number) => { const r = new Uint16Array(buf.slice(o, o + n * 2)); o += n * 2; return r; };
  const i16 = (n: number, k: number) => { const r = new Int16Array(buf.slice(o, o + n * 2)); o += n * 2; return Float32Array.from(r, (x) => x * k); };
  const u8 = (n: number) => { const r = new Uint8Array(buf, o, n); o += n; return r; };
  const base = i16(nh * 3, s), half = u16(nt * 3), armH = u8(nh), aoH = u8(nh);
  const shapes: Shape[] = (head.shapes as [string, number, number][]).map(([name, n, mx]) => ({ name, ix: u16(n), d: i16(n * 3, mx / 32767) }));
  const loops = {} as BodyMesh['loops'];
  for (const [k, l] of Object.entries(head.loops as Record<string, { n: number; u: number[]; v: number[] }>)) {
    loops[k as Site] = { a: u16(l.n), b: u16(l.n), t: Float32Array.from(u16(l.n), (x) => x / 65535), u: l.u, v: l.v };
  }
  const nv = 2 * nh - nc, off = nh - nc;
  const tris = new Uint16Array(nt * 6);
  const m = (i: number) => (i >= nc ? i + off : i);
  for (let i = 0; i < nt; i++) {
    const [a, b, c] = [half[i * 3], half[i * 3 + 1], half[i * 3 + 2]];
    tris.set([a, b, c], i * 3);
    tris.set([m(a), m(c), m(b)], (nt + i) * 3);
  }
  const both = (h: Uint8Array) => { const r = new Float32Array(nv); for (let i = 0; i < nh; i++) { r[i] = h[i] / 255; if (i >= nc) r[i + off] = r[i]; } return r; };
  const rest = mirror(base, nh, nc);
  let floor = Infinity, top = -Infinity;
  for (let i = 1; i < rest.length; i += 3) { floor = Math.min(floor, rest[i]); top = Math.max(top, rest[i]); }

  // Where every tape point sits, and how each shape moves it.
  const dense = shapes.map((sh) => { const f = new Float32Array(nh * 3); sh.ix.forEach((v, j) => { f[v * 3] = sh.d[j * 3]; f[v * 3 + 1] = sh.d[j * 3 + 1]; f[v * 3 + 2] = sh.d[j * 3 + 2]; }); return mirror(f, nh, nc); });
  const probe = {} as BodyMesh['probe'];
  for (const k of SITES) {
    const l = loops[k];
    const read = (f: Float32Array) => {
      const r = new Float32Array(l.a.length * 2);
      for (let i = 0; i < l.a.length; i++) {
        for (let q = 0; q < 3; q++) {
          const x = f[l.a[i] * 3 + q] * (1 - l.t[i]) + f[l.b[i] * 3 + q] * l.t[i];
          r[i * 2] += x * l.u[q]; r[i * 2 + 1] += x * l.v[q];
        }
      }
      return r;
    };
    probe[k] = { p: read(rest), d: dense.map(read) };
  }
  return { nh, nc, nv, base, tris, rest, arm: both(armH), ao: both(aoH), shapes, loops, anchors: head.anchors, floor, top, probe };
}

function mirror(h: Float32Array, nh: number, nc: number): Float32Array {
  const r = new Float32Array((2 * nh - nc) * 3);
  r.set(h);
  for (let i = nc, o = nh * 3; i < nh; i++, o += 3) { r[o] = -h[i * 3]; r[o + 1] = h[i * 3 + 1]; r[o + 2] = h[i * 3 + 2]; }
  return r;
}

/** Mix: muscle and weight from −1 (low) to 1 (high), then one number per tape site. */
export type Mix = Float64Array;
const GRID: [string, number, number][] = [['LL', -1, -1], ['LA', -1, 0], ['LH', -1, 1], ['AL', 0, -1], ['AH', 0, 1], ['HL', 1, -1], ['HA', 1, 0], ['HH', 1, 1]];

/** How much of each stored shape a mix asks for. */
export function shapeAmounts(b: BodyMesh, mix: Mix): Float64Array {
  const part = (x: number, at: number) => (at === 0 ? 1 - Math.abs(x) : Math.max(0, x * at));
  const grid = new Map(GRID.map(([n, m, w]) => [n, part(mix[0], m) * part(mix[1], w)]));
  return Float64Array.from(b.shapes, (s) => grid.get(s.name) ?? mix[2 + SITES.indexOf(s.name as Site)]);
}

/** Length of a snug tape around a cloud of points: their convex hull. */
export function hullLength(p: Float64Array): number {
  const n = p.length / 2;
  const ix = Array.from({ length: n }, (_, i) => i).sort((a, c) => p[a * 2] - p[c * 2] || p[a * 2 + 1] - p[c * 2 + 1]);
  const half = (order: number[]) => {
    const o: number[] = [];
    for (const i of order) {
      while (o.length > 1) {
        const a = o[o.length - 2], c = o[o.length - 1];
        if ((p[c * 2] - p[a * 2]) * (p[i * 2 + 1] - p[a * 2 + 1]) - (p[c * 2 + 1] - p[a * 2 + 1]) * (p[i * 2] - p[a * 2]) > 0) break;
        o.pop();
      }
      o.push(i);
    }
    return o.slice(0, -1);
  };
  const h = [...half(ix), ...half(ix.reverse())];
  let s = 0;
  for (let i = 0; i < h.length; i++) { const a = h[i], c = h[(i + 1) % h.length]; s += Math.hypot(p[a * 2] - p[c * 2], p[a * 2 + 1] - p[c * 2 + 1]); }
  return s;
}

/** cm per mesh unit for a person this tall. */
export const scaleFor = (b: BodyMesh, heightCm: number) => heightCm / (b.top - b.floor);

/** What a tape reads on the mesh, in cm. */
export function meshGirths(b: BodyMesh, amounts: Float64Array, cm: number): Record<Site, number> {
  const out = {} as Record<Site, number>;
  for (const k of SITES) {
    const { p, d } = b.probe[k];
    const q = Float64Array.from(p);
    for (let s = 0; s < d.length; s++) { const a = amounts[s]; if (a) { const e = d[s]; for (let i = 0; i < q.length; i++) q[i] += a * e[i]; } }
    out[k] = hullLength(q) * cm;
  }
  return out;
}

export interface FitTarget { tape: TapeSet; heightCm: number; /** Body fat %, and fat-free mass index. They set the look where no tape goes. */ bf: number; ffmi: number }

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/**
 * The mix whose girths match the tape. Build does as much as it can; the local targets take the
 * rest. Damped least squares, a few milliseconds.
 */
export function fitShape(b: BodyMesh, t: FitTarget, from?: Mix): Mix {
  const cm = scaleFor(b, t.heightCm);
  const want = SITES.map((k) => t.tape[k] * 2.54 * (k === 'biceps' ? RELAXED : 1));
  const m0 = clamp((t.ffmi - 20) / 9, -0.8, 0.95), w0 = clamp((t.bf - 17) / 26, -0.7, 0.95);
  const N = 10;
  const resid = (x: Mix) => {
    const g = meshGirths(b, shapeAmounts(b, x), cm);
    const r = new Float64Array(SITES.length + N);
    SITES.forEach((k, i) => { r[i] = Math.log(g[k] / want[i]) * 100; });
    r[8] = (x[0] - m0) * 2.2; r[9] = (x[1] - w0) * 2.2;
    for (let i = 0; i < 8; i++) r[10 + i] = x[2 + i] * 0.45;
    return r;
  };
  let x = from ? Float64Array.from(from) : Float64Array.from([m0, w0, 0, 0, 0, 0, 0, 0, 0, 0]);
  for (let it = 0; it < 7; it++) {
    const r = resid(x), J: Float64Array[] = [];
    for (let j = 0; j < N; j++) { const y = Float64Array.from(x); const h = x[j] > 0.9 ? -0.01 : 0.01; y[j] += h; J.push(resid(y).map((v, i) => (v - r[i]) / h)); }
    const A = Array.from({ length: N }, (_, i) => Array.from({ length: N + 1 }, (_, j) => (j < N ? dot(J[i], J[j]) + (i === j ? 1e-6 : 0) : -dot(J[i], r))));
    const step = solve(A);
    let big = 0;
    for (let j = 0; j < N; j++) { x[j] = j < 2 ? clamp(x[j] + step[j], -0.98, 0.98) : clamp(x[j] + step[j], -2.5, 2.5); big = Math.max(big, Math.abs(step[j])); }
    if (big < 0.002) break;
  }
  return x;
}
const dot = (a: Float64Array, c: Float64Array) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * c[i]; return s; };
function solve(A: number[][]): number[] {
  const n = A.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; }
  }
  return A.map((row, i) => row[n] / row[i]);
}

/** Vertex positions in cm, feet on the floor. */
export function buildVerts(b: BodyMesh, mix: Mix, heightCm: number): Float32Array {
  const h = Float32Array.from(b.base), am = shapeAmounts(b, mix), cm = scaleFor(b, heightCm);
  b.shapes.forEach((s, si) => {
    const a = am[si];
    if (!a) return;
    for (let j = 0; j < s.ix.length; j++) { const v = s.ix[j] * 3; h[v] += a * s.d[j * 3]; h[v + 1] += a * s.d[j * 3 + 1]; h[v + 2] += a * s.d[j * 3 + 2]; }
  });
  const full = mirror(h, b.nh, b.nc);
  for (let i = 0; i < full.length; i += 3) { full[i] *= cm; full[i + 1] = (full[i + 1] - b.floor) * cm; full[i + 2] *= cm; }
  return full;
}

export function normalsOf(b: BodyMesh, v: Float32Array): Float32Array {
  const n = new Float32Array(v.length), t = b.tris;
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i] * 3, c = t[i + 1] * 3, d = t[i + 2] * 3;
    const ux = v[c] - v[a], uy = v[c + 1] - v[a + 1], uz = v[c + 2] - v[a + 2], wx = v[d] - v[a], wy = v[d + 1] - v[a + 1], wz = v[d + 2] - v[a + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx;
    for (const q of [a, c, d]) { n[q] += x; n[q + 1] += y; n[q + 2] += z; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}

/** Litres inside the skin. Times density this should land near the scale, which makes it an honest check. */
export function volumeL(b: BodyMesh, v: Float32Array): number {
  let s = 0;
  const t = b.tris;
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i] * 3, c = t[i + 1] * 3, d = t[i + 2] * 3;
    s += v[a] * (v[c + 1] * v[d + 2] - v[c + 2] * v[d + 1]) + v[a + 1] * (v[c + 2] * v[d] - v[c] * v[d + 2]) + v[a + 2] * (v[c] * v[d + 1] - v[c + 1] * v[d]);
  }
  return s / 6000;
}

/**
 * How far the skin moved between two shapes, in cm along the surface: + is outward.
 * A slimmer trunk also carries the arms and legs inward. That isn't their own change, so along each
 * limb the slice's average move is taken out first.
 */
export function skinShift(b: BodyMesh, now: Float32Array, then: Float32Array, normals: Float32Array): Float32Array {
  const r = new Float32Array(b.nv), N = 48, lo = b.floor, span = b.top - b.floor;
  const ramp = (from: number, to: number, y: number) => { const t = Math.max(0, Math.min(1, (y - from) / (to - from))); return t * t * (3 - 2 * t); };
  // 0 on the trunk, 1 well down an arm or a leg.
  const limb = (i: number) => { const y = b.rest[i * 3 + 1]; return b.arm[i] > 0.5 ? ramp(5.7, 4.3, y) : ramp(-0.9, -2.2, y); };
  const part = (i: number) => (b.arm[i] > 0.5 ? 0 : 2) + (b.rest[i * 3] > 0 ? 1 : 0);
  const sum = new Float64Array(4 * N * 4);
  for (let i = 0; i < b.nv; i++) {
    if (!limb(i)) continue;
    const at = (part(i) * N + Math.min(N - 1, Math.floor(((b.rest[i * 3 + 1] - lo) / span) * N))) * 4;
    for (let k = 0; k < 3; k++) sum[at + k] += now[i * 3 + k] - then[i * 3 + k];
    sum[at + 3]++;
  }
  for (let i = 0; i < b.nv; i++) {
    const j = i * 3, w = limb(i), d = [0, 1, 2].map((k) => now[j + k] - then[j + k]);
    if (w) {
      // Blend between neighbouring slices so no edges show.
      const y = ((b.rest[j + 1] - lo) / span) * N - 0.5, n0 = Math.floor(y), f = y - n0, base = part(i) * N;
      let c = 0; const m = [0, 0, 0];
      for (const [n, g] of [[n0, 1 - f], [n0 + 1, f]]) { const at = (base + n) * 4; if (n < 0 || n >= N || !sum[at + 3]) continue; c += g; for (let k = 0; k < 3; k++) m[k] += (g * sum[at + k]) / sum[at + 3]; }
      if (c) for (let k = 0; k < 3; k++) d[k] -= (w * m[k]) / c;
    }
    r[i] = d[0] * normals[j] + d[1] * normals[j + 1] + d[2] * normals[j + 2];
  }
  return r;
}

/** The measuring tape at one site, as points around the body in cm, with the direction it faces. */
export function tapeRing(b: BodyMesh, verts: Float32Array, site: Site): { pts: number[][]; axis: number[] } {
  const l = b.loops[site], P: number[][] = [];
  for (let i = 0; i < l.a.length; i++) { const p = l.a[i] * 3, q = l.b[i] * 3, t = l.t[i]; P.push([0, 1, 2].map((k) => verts[p + k] * (1 - t) + verts[q + k] * t)); }
  const flat = P.map((p) => [p[0] * l.u[0] + p[1] * l.u[1] + p[2] * l.u[2], p[0] * l.v[0] + p[1] * l.v[1] + p[2] * l.v[2]]);
  const ix = P.map((_, i) => i).sort((a, c) => flat[a][0] - flat[c][0] || flat[a][1] - flat[c][1]);
  const half = (order: number[]) => {
    const o: number[] = [];
    for (const i of order) {
      while (o.length > 1) { const a = flat[o[o.length - 2]], c = flat[o[o.length - 1]]; if ((c[0] - a[0]) * (flat[i][1] - a[1]) - (c[1] - a[1]) * (flat[i][0] - a[0]) > 0) break; o.pop(); }
      o.push(i);
    }
    return o.slice(0, -1);
  };
  const u = l.u, v = l.v;
  return { pts: [...half(ix), ...half([...ix].reverse())].map((i) => P[i]), axis: [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] };
}
