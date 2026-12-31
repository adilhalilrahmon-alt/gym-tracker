/*!
 * "Working" thinking orb, adapted from thinking-orbs in Libraries.dev
 * (https://github.com/Jakubantalik/Libraries.dev), MIT, © 2026 Jakub Antalik.
 * Cut down to the one state this app uses, at one small size.
 */
const hash = (a: number, b: number) => { const h = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return h - Math.floor(h); };

// The library's own tuning for this state at 20 px.
export const ORB_SPEED = 3.9;
const ORBITS = 3, GHOSTS = 10, PARTICLES = 3, GHOST_R = 2.16, PART_R = 2.88, PART_DEPTH = 3.84;

/** Draw one instant into a 2D context. `ink` is an "r,g,b" string. */
export function drawOrb(ctx: CanvasRenderingContext2D, size: number, t: number, ink: string) {
  const c = size / 2, R = c * 0.82, rs = (size / 300) ** 0.6, yaw = t * 0.12, tilt = 0.3;
  const st = Math.sin(tilt), ct = Math.cos(tilt), sy = Math.sin(yaw), cy = Math.cos(yaw);
  const dots: { x: number; y: number; z: number; r: number; a: number }[] = [];
  for (let o = 0; o < ORBITS; o++) {
    const h1 = hash(o, 1.7), h2 = hash(o, 5.2), h3 = hash(o, 8.9);
    const ro = R * (0.45 + 0.52 * h1), th = h1 * 2 * Math.PI, phi = Math.acos(2 * h2 - 1);
    const nx = Math.sin(phi) * Math.cos(th), ny = Math.cos(phi), nz = Math.sin(phi) * Math.sin(th);
    const ul = Math.max(1e-6, Math.hypot(nx, ny)), ux = -ny / ul, uy = nx / ul;
    const vx = -nz * uy, vy = nz * ux, vz = nx * uy - ny * ux;
    const speed = (0.25 + 0.55 * h3) * (h3 > 0.5 ? 1 : -1);
    const at = (a: number, r: (depth: number) => number, alpha: (depth: number) => number) => {
      const ca = Math.cos(a), sa = Math.sin(a);
      const x = (ux * ca + vx * sa) * ro, y = (uy * ca + vy * sa) * ro, z = vz * sa * ro;
      const x1 = x * cy + z * sy, z1 = -x * sy + z * cy, y1 = y * ct - z1 * st, z2 = y * st + z1 * ct, depth = (z2 / ro + 1) / 2;
      dots.push({ x: c + x1, y: c - y1, z: z2, r: Math.max(0.3, r(depth) * rs), a: alpha(depth) });
    };
    for (let k = 0; k < GHOSTS; k++) at((k / GHOSTS) * 2 * Math.PI, () => GHOST_R, (d) => 0.16 * (0.4 + 0.6 * d));
    for (let m = 0; m < PARTICLES; m++) at(t * speed + (m / PARTICLES) * 2 * Math.PI + h2 * 6, (d) => PART_R + PART_DEPTH * d, (d) => 0.7 + 0.3 * d);
  }
  dots.sort((a, b) => a.z - b.z);
  ctx.clearRect(0, 0, size, size);
  for (const d of dots) { ctx.fillStyle = `rgba(${ink},${d.a})`; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill(); }
}
