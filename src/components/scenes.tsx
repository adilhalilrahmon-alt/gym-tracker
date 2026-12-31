// The pictures. Each one is your data: the week as a trail, a lift as a loaded bar, the last
// twelve weeks as a mountain range. Flat shapes, one light from the upper left, nothing moves.
import { useId } from 'react';
import type { Lift } from '../lib/lifts';

// ---------- Today: the week as a trail ----------
type Sky = { sky: [string, string]; sun: string; hills: [string, string, string, string]; path: string; light: boolean; moon?: boolean };
const SKIES: Record<'dawn' | 'day' | 'dusk' | 'night', Sky> = {
  dawn: { sky: ['#F7A072', '#FCD9A6'], sun: '#FFF3D6', hills: ['#E9A27C', '#B56F66', '#6B4C5E', '#0C2A32'], path: '#FCE3BD', light: true },
  day: { sky: ['#6DBBDD', '#D3ECE8'], sun: '#FFD766', hills: ['#8FC9C4', '#4E9C9A', '#266B70', '#0C2A32'], path: '#F6EBCF', light: true },
  dusk: { sky: ['#5B3E72', '#F0835A'], sun: '#FFD08A', hills: ['#B85F5E', '#7C4560', '#3E3550', '#0C2A32'], path: '#F9CFA2', light: false },
  night: { sky: ['#10203F', '#2F5A7C'], sun: '#F4EBD0', hills: ['#2A5470', '#1F4258', '#173645', '#0C2A32'], path: '#B9D3D6', light: false, moon: true },
};
export const skyAt = (hour: number) => (hour < 5 ? 'night' : hour < 11 ? 'dawn' : hour < 17 ? 'day' : hour < 21 ? 'dusk' : 'night') as keyof typeof SKIES;
export const lightSky = (hour: number) => SKIES[skyAt(hour)].light;

export interface Stop { label: string; done: boolean; today: boolean; future: boolean }

export function WeekTrail({ hour, stops, label }: { hour: number; stops: Stop[]; label: string }) {
  const id = useId().replace(/:/g, '');
  const s = SKIES[skyAt(hour)];
  // The trail climbs through the week; a stop per day.
  const pts = stops.map((_, i) => ({ x: 34 + i * 55.7, y: 262 - 11 * i - 9 * Math.sin(i * 1.15) }));
  const line = pts.map((p, i) => { if (!i) return `M-10 ${p.y + 10} Q${p.x - 18} ${p.y + 6} ${p.x} ${p.y}`; const a = pts[i - 1], mx = (a.x + p.x) / 2; return `C${mx} ${a.y} ${mx} ${p.y} ${p.x} ${p.y}`; }).join(' ') + ` C390 ${pts[6].y} 400 ${pts[6].y - 6} 412 ${pts[6].y - 10}`;
  const t = stops.findIndex((x) => x.today);
  const up = s.moon ? 0.5 : Math.max(0, Math.min(1, (hour - 5) / 16));
  const sun = { x: 60 + up * 282, y: 158 - Math.sin(up * Math.PI) * 60 };
  return (
    <svg className="art" viewBox="0 0 402 340" role="img" aria-label={label}>
      <defs><linearGradient id={`k${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={s.sky[0]} /><stop offset="1" stopColor={s.sky[1]} /></linearGradient></defs>
      <rect width="402" height="340" fill={`url(#k${id})`} />
      {s.moon
        ? <g><circle cx="316" cy="112" r="21" fill={s.sun} /><circle cx="307" cy="106" r="18" fill="#1D3A5B" />{[[46, 120], [118, 142], [186, 112], [248, 146], [366, 74], [22, 168], [214, 160]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 3 ? 1.3 : 2} fill={s.sun} />)}</g>
        : <circle cx={sun.x} cy={sun.y} r="27" fill={s.sun} />}
      <path d="M0 206 L48 172 L84 192 L136 146 L184 186 L226 164 L290 126 L340 168 L372 152 L402 170 V340 H0Z" fill={s.hills[0]} />
      <path d="M136 146 L184 186 L160 190 L148 172Z M290 126 L340 168 L312 174 L300 150Z M48 172 L84 192 L66 196Z" fill={s.hills[1]} opacity=".45" />
      <path d="M0 238 C60 214 104 226 158 206 C222 182 262 206 318 184 C356 170 384 176 402 168 V340 H0Z" fill={s.hills[1]} />
      <path d={`${line} V340 H-10Z`} fill={s.hills[2]} />
      <path d={line} fill="none" stroke={s.path} strokeWidth="4" strokeLinecap="round" strokeDasharray="1 9" opacity=".9" />
      {stops.map((d, i) => {
        const { x, y } = pts[i];
        return (
          <g key={i}>
            {d.done ? (
              <g>
                <path d={`M${x} ${y} V${y - 34}`} stroke="#FBF4E6" strokeWidth="3" strokeLinecap="round" />
                <path d={`M${x + 1} ${y - 34} L${x + 23} ${y - 27} L${x + 1} ${y - 18}Z`} fill="#FFC53D" />
                <circle cx={x} cy={y} r="5.5" fill="#FBF4E6" />
              </g>
            ) : <circle cx={x} cy={y} r={d.today ? 9 : 5.5} fill={d.today ? '#FBF4E6' : s.hills[2]} stroke="#FBF4E6" strokeWidth={d.today ? 0 : 2.4} opacity={d.future ? 0.75 : 1} />}
            {d.today && <circle cx={x} cy={y} r="14" fill="none" stroke="#FBF4E6" strokeWidth="2.4" />}
            <text x={x} y={y + 34} textAnchor="middle" fontFamily="Gabarito, sans-serif" fontSize="15" fontWeight="700" fill="#FBF4E6" opacity={d.today ? 1 : 0.72}>{d.label}</text>
          </g>
        );
      })}
      <path d={`M0 322 C70 304 ${120 + t * 6} 316 200 310 C280 303 340 316 402 306 V340 H0Z`} fill={s.hills[3]} />
    </svg>
  );
}

// ---------- Streak: twelve weeks as a mountain range ----------
export interface Peak { week: string; n: number; frozen: boolean; now: boolean }

export function Range({ peaks, target, good, picked, onPick, label }: { peaks: Peak[]; target: number; good: number; picked: number; onPick: (i: number) => void; label: string }) {
  const W = 402, base = 300, step = W / (peaks.length + 0.5);
  const top = (n: number) => base - 26 - Math.min(1.25, n / Math.max(1, target)) * 128;
  return (
    <svg className="art" viewBox="0 0 402 340" role="group" aria-label={label}>
      <rect width="402" height="340" fill="#2E5FA0" />
      <rect y="150" width="402" height="190" fill="#4C86BC" />
      <circle cx="330" cy="112" r="30" fill="#FFD98A" />
      <path d="M0 236 L40 196 L78 222 L130 168 L178 214 L232 182 L276 208 L330 158 L402 216 V340 H0Z" fill="#6CA6CB" />
      {/* Taller peaks go behind, so a quiet week is never hidden. */}
      {peaks.map((p, i) => ({ p, i })).sort((a, b) => b.p.n - a.p.n).map(({ p, i }) => {
        const x = step * (i + 0.75), y = top(p.n), w = 26 + (base - y) * 0.3, on = i === picked, hit = p.n >= target;
        const col = p.frozen ? ['#BFE4F2', '#8FC3DC'] : p.n >= good ? ['#1F7E78', '#14595A'] : ['#456F86', '#34586E'];
        const snow = (base - y) * 0.27, sx = snow / (base - y);
        return (
          <g key={p.week} onClick={() => onPick(i)} style={{ cursor: 'pointer' }}>
            <path d={`M${x} ${y} L${x + w} ${base + 14} H${x - w}Z`} fill={col[0]} stroke={on ? '#FFC53D' : 'none'} strokeWidth="3" strokeLinejoin="round" />
            <path d={`M${x} ${y} L${x + w} ${base + 14} H${x + w * 0.12} L${x - w * 0.1} ${y + (base - y) * 0.55}Z`} fill={col[1]} />
            {hit && !p.frozen && <path d={`M${x} ${y} L${x + w * sx} ${y + snow} L${x + w * sx * 0.42} ${y + snow * 0.76} L${x} ${y + snow * 1.06} L${x - w * sx * 0.45} ${y + snow * 0.78} L${x - w * sx} ${y + snow}Z`} fill="#FBF4E6" />}
            {p.now && <g><path d={`M${x} ${y + 1} V${y - 26}`} stroke="#FBF4E6" strokeWidth="3" strokeLinecap="round" /><path d={`M${x + 1} ${y - 26} L${x + 19} ${y - 20} L${x + 1} ${y - 12}Z`} fill="#FF7A4D" /></g>}
            <rect x={x - step / 2} y="120" width={step} height="200" fill="transparent" />
          </g>
        );
      })}
      <path d="M0 304 C60 292 130 302 196 298 C270 293 340 304 402 294 V340 H0Z" fill="#0C2A32" />
    </svg>
  );
}

// ---------- Lifts: the weight itself ----------
const PLATES: [number, string, number, number][] = [[45, '#1E5FA8', 92, 15], [35, '#FFC53D', 80, 13], [25, '#2FA58E', 68, 12], [10, '#FBF4E6', 48, 9], [5, '#8CCBEA', 38, 8], [2.5, '#5B3E72', 30, 7]];
export const BAR = 45;

/** Plates for one side of the bar, heaviest first, and any weight they can't make. */
export function platesFor(total: number): { side: number[]; short: number } {
  let left = (total - BAR) / 2;
  const side: number[] = [];
  if (left < 0) return { side, short: 0 };
  for (const [p] of PLATES) while (left >= p - 1e-6 && side.length < 9) { side.push(p); left -= p; }
  return { side, short: Math.round(left * 2 * 10) / 10 };
}
export const platesText = (total: number) => {
  const { side, short } = platesFor(total);
  if (total < BAR) return 'Lighter than an empty bar';
  if (!side.length) return 'Empty bar';
  return `${side.map(String).join(' + ')} each side${short ? `, ${short} lb short` : ''}`;
};

function Barbell({ total }: { total: number }) {
  const { side } = platesFor(total);
  const cy = 62, inner = 112;
  let x = inner;
  const plates = side.map((p) => { const [, c, h, w] = PLATES.find((q) => q[0] === p)!; const at = x; x += w + 2; return { c, h, w, at, p }; });
  const half = (flip: boolean) => (
    <g transform={flip ? 'translate(402 0) scale(-1 1)' : undefined}>
      <rect x={201 + 28} y={cy - 5} width="180" height="10" fill="#C9D3D1" /><rect x={201 + 28} y={cy + 1} width="180" height="4" fill="#94A6A5" />
      <rect x={201 + inner - 10} y={cy - 13} width="9" height="26" rx="2" fill="#94A6A5" />
      {plates.map((q, i) => (
        <g key={i}>
          <rect x={201 + q.at} y={cy - q.h / 2} width={q.w} height={q.h} rx="4" fill={q.c} />
          <rect x={201 + q.at + q.w * 0.62} y={cy - q.h / 2} width={q.w * 0.38} height={q.h} rx="3" fill="#06222A" opacity=".22" />
        </g>
      ))}
      <rect x={201 + x + 2} y={cy - 9} width="11" height="18" rx="3" fill="#0C2A32" />
    </g>
  );
  return (
    <g>
      <rect x="0" y={cy - 4} width="402" height="8" fill="#DCE5E2" /><rect x="0" y={cy + 1} width="402" height="3" fill="#94A6A5" />
      <g fill="#94A6A5">{[150, 252].map((k) => <rect key={k} x={k - 24} y={cy - 4} width="48" height="8" opacity=".55" />)}</g>
      {half(true)}{half(false)}
    </g>
  );
}
function Dumbbell({ w }: { w: number }) {
  const big = Math.min(1, 0.55 + w / 160), h = 84 * big, q = 44 * big + 12, cy = 62;
  const head = (x: number) => <g><path d={`M${x} ${cy - h / 2 + 12} L${x + 12} ${cy - h / 2} H${x + q - 12} L${x + q} ${cy - h / 2 + 12} V${cy + h / 2 - 12} L${x + q - 12} ${cy + h / 2} H${x + 12} L${x} ${cy + h / 2 - 12}Z`} fill="#0C2A32" /><path d={`M${x + 12} ${cy - h / 2} H${x + q - 12} L${x + q} ${cy - h / 2 + 12} H${x}Z`} fill="#26575F" /><text x={x + q / 2} y={cy + 8} textAnchor="middle" fontFamily="Gabarito, sans-serif" fontWeight="700" fontSize="21" fill="#FBF4E6">{w}</text></g>;
  return <g><rect x="164" y={cy - 8} width="74" height="16" fill="#DCE5E2" /><rect x="164" y={cy + 2} width="74" height="6" fill="#94A6A5" />{head(166 - q)}{head(236)}</g>;
}
function Stack({ w }: { w: number }) {
  const n = 9, on = Math.max(1, Math.min(n, Math.round(w / 25)));
  return (
    <g>
      <rect x="196" y="0" width="10" height="24" fill="#94A6A5" />
      {Array.from({ length: n }, (_, i) => <g key={i}><rect x="136" y={14 + i * 11.4} width="130" height="9.6" rx="2.5" fill={i < on ? '#0C2A32' : '#C9583A'} />{i === on - 1 && <g><circle cx="201" cy={14 + i * 11.4 + 4.8} r="6.5" fill="#FFC53D" /><rect x="207" y={14 + i * 11.4 + 3} width="38" height="3.6" rx="1.8" fill="#FFC53D" /></g>}</g>)}
    </g>
  );
}
function PullBar({ reps }: { reps: number }) {
  return <g><rect x="0" y="26" width="402" height="9" fill="#DCE5E2" /><rect x="0" y="31" width="402" height="4" fill="#94A6A5" />{Array.from({ length: Math.min(reps, 14) }, (_, i) => <rect key={i} x={201 - (Math.min(reps, 14) * 17) / 2 + i * 17} y="58" width="11" height="40" rx="5.5" fill="#0C2A32" />)}</g>;
}

/** The load for a set, drawn: plates on a bar, a dumbbell, a pinned stack, or reps under a bar. */
export function LoadArt({ info, weight, reps, label }: { info: Lift; weight: number | null; reps: number; label: string }) {
  return (
    <svg viewBox="0 0 402 124" width="100%" style={{ display: 'block' }} role="img" aria-label={label}>
      {weight == null ? <PullBar reps={reps || 5} /> : info.equip === 'dumbbell' || info.equip === 'kettlebell' ? <Dumbbell w={weight} /> : info.equip === 'barbell' ? <Barbell total={weight} /> : info.equip === 'bodyweight' ? <PullBar reps={reps || 5} /> : <Stack w={weight} />}
    </svg>
  );
}
