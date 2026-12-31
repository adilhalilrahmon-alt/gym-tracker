import { useEffect, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { Seg } from './motion';
import { BANDS, FRONT_W, bandY, front, side, setHeightCm } from '../lib/avatar';
import { MEASURE_KEYS, type AvatarFeatures, type MeasureKey } from '../lib/store';
import { showLen, type BodyUnit } from '../lib/units';

type M = Record<MeasureKey, number>;

// The avatar is a warm hologram: see-through light, thin bright edges, still scan lines and a
// projector disc under the feet. Tape measurements set the shape; tapping it opens a focused scan.

const EDGE = '#FFD9B0';
const SOFT = '#FFE6CC';
const GOLD = '#FFB547';
export const SMALLER = '#36D6C3';
export const BIGGER = '#FF7A5C';

/** Change in cm per tape site; drives the change map. */
export type Heat = Partial<Record<MeasureKey, number>>;

/** Colour and strength for a change: teal for smaller, coral for bigger, full at 3 cm. */
export function heatPaint(d: number | undefined) {
  if (d == null || Math.abs(d) < 0.25) return null;
  const a = Math.min(1, Math.abs(d) / 3);
  return { fill: d < 0 ? SMALLER : BIGGER, opacity: 0.2 + 0.55 * a };
}

function Bands({ heat, keys, id, w }: { heat: Heat; keys: MeasureKey[]; id: string; w: number }) {
  return (
    <g filter={`url(#${id}-soft)`}>
      {keys.map((k) => {
        const p = heatPaint(heat[k]);
        if (!p) return null;
        const [a, b] = BANDS[k];
        return <rect key={k} x="-20" y={bandY(a)} width={w + 40} height={bandY(b) - bandY(a)} fill={p.fill} fillOpacity={p.opacity} />;
      })}
    </g>
  );
}

const DEFAULT_LOOK: AvatarFeatures = { skin: '#E7A97A', hair: '#2A1B14', eyebrows: '#2A1B14', hairStyle: 'short', facialHair: 'none', glasses: false };

export const SHORT: Record<MeasureKey, string> = { neck: 'Neck', shoulders: 'Shoulders', chest: 'Chest', biceps: 'Biceps', waist: 'Waist', hips: 'Hips', thigh: 'Thigh', calf: 'Calf' };

/** Shared gradients, glow, scan lines and the projector disc for one drawing. */
function Defs({ id, h }: { id: string; h: number }) {
  return (
    <defs>
      <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#FFE3C2" />
        <stop offset=".45" stopColor="#F59239" stopOpacity=".75" />
        <stop offset="1" stopColor="#B0300E" stopOpacity=".6" />
      </linearGradient>
      <radialGradient id={`${id}-core`} cx=".5" cy=".3" r=".55">
        <stop offset="0" stopColor="#FFE3C2" stopOpacity=".45" />
        <stop offset="1" stopColor="#FFE3C2" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${id}-disc`} cx=".5" cy=".5" r=".5">
        <stop offset="0" stopColor="#FFD9B0" stopOpacity=".55" />
        <stop offset=".6" stopColor="#F59239" stopOpacity=".18" />
        <stop offset="1" stopColor="#F59239" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${id}-beam`} x1="0" y1="1" x2="0" y2="0">
        <stop offset="0" stopColor="#FFB86B" stopOpacity=".16" />
        <stop offset=".7" stopColor="#FFB86B" stopOpacity="0" />
      </linearGradient>
      <pattern id={`${id}-scan`} width="6" height="3.2" patternUnits="userSpaceOnUse">
        <rect width="6" height=".8" fill="#FFF1E2" fillOpacity=".16" />
      </pattern>
      <filter id={`${id}-soft`} x="-10%" y="-10%" width="120%" height="120%">
        <feGaussianBlur stdDeviation="3.2" />
      </filter>
      <filter id={`${id}-glow`} x="-30%" y="-10%" width="160%" height="120%">
        <feGaussianBlur stdDeviation={h > 200 ? 7 : 5} />
      </filter>
    </defs>
  );
}

function Base({ id, cx, rx, top }: { id: string; cx: number; rx: number; top: number }) {
  return (
    <g>
      <path d={`M${cx - rx * 0.62} 366 L${cx - rx * 0.95} ${top} L${cx + rx * 0.95} ${top} L${cx + rx * 0.62} 366 Z`} fill={`url(#${id}-beam)`} />
      <ellipse cx={cx} cy="366" rx={rx} ry="9" fill={`url(#${id}-disc)`} />
      <ellipse cx={cx} cy="366" rx={rx * 0.8} ry="6" fill="none" stroke={EDGE} strokeOpacity=".45" strokeWidth=".9" />
      <ellipse cx={cx} cy="366" rx={rx * 1.04} ry="10" fill="none" stroke={EDGE} strokeOpacity=".18" strokeWidth=".8" strokeDasharray="2 4" />
    </g>
  );
}

/** Hair, beard and glasses as faint light, so the photo look still shows in the hologram. */
function HoloHead({ look, cx }: { look: AvatarFeatures; cx: number }) {
  const hair = { fill: SOFT, fillOpacity: 0.28, stroke: EDGE, strokeOpacity: 0.55, strokeWidth: 0.8 };
  let hairPath: JSX.Element | null = null;
  switch (look.hairStyle) {
    case 'bald': break;
    case 'buzz': hairPath = <path d="M86 19 C86 9 93 4 100 4 C108 4 114 9 114 19 C110 14 105 12 100 12 C95 12 90 14 86 19 Z" {...hair} />; break;
    case 'curly': hairPath = <g {...hair}>{[[87, 15, 5], [92, 9, 5.5], [99, 6, 6], [106, 8, 5.5], [112, 14, 5]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} />)}</g>; break;
    case 'medium': hairPath = <path d="M84 25 C82 8 92 1 101 1 C112 1 118 9 116 26 C114 20 112 17 109 15 C104 12 96 12 91 15 C88 17 86 20 84 25 Z" {...hair} />; break;
    case 'long': hairPath = <path d="M83 22 C82 6 92 0 100 0 C110 0 118 6 117 22 L118 48 C114 50 111 46 111 42 L111 20 C108 14 104 12 100 12 C95 12 90 14 89 20 L89 42 C89 46 86 50 82 48 Z" {...hair} />; break;
    default: hairPath = <path d="M85 22 C84 8 92 2 101 2 C111 2 117 9 115 22 C111 14 104 12 98 13 C92 14 88 17 85 22 Z" {...hair} />;
  }
  return (
    <g transform={`translate(${cx - 100} 0)`}>
      {hairPath}
      {(look.facialHair === 'beard' || look.facialHair === 'stubble') && <path d="M87 28 C88 43 95 48 100 48 C105 48 112 43 113 28 C109 39 103 36 100 36 C97 36 91 39 87 28 Z" fill={SOFT} fillOpacity={look.facialHair === 'beard' ? 0.22 : 0.1} />}
      {(look.facialHair === 'moustache' || look.facialHair === 'beard') && <path d="M95 33 C97 31 103 31 105 33 C103 34.6 97 34.6 95 33 Z" fill={SOFT} fillOpacity=".3" />}
      <path d="M92 26 L97 26 M103 26 L108 26" stroke={SOFT} strokeOpacity=".7" strokeWidth="1.2" strokeLinecap="round" />
      {look.glasses && <g fill="none" stroke={EDGE} strokeOpacity=".7" strokeWidth=".9"><circle cx="94" cy="26" r="4.4" /><circle cx="106" cy="26" r="4.4" /><path d="M98.4 26 L101.6 26" /></g>}
    </g>
  );
}

/** The front hologram in its 230 x 372 box. Used on its own and inside the focused scan. */
function FrontBody({ m, bf, ghost, ghostBf, id, look, h, dots, active, heat }: { m: M; bf: number; ghost?: M | null; ghostBf?: number; id: string; look: AvatarFeatures; h: number; dots?: boolean; active?: MeasureKey | null; heat?: Heat | null }) {
  const fr = front(m, bf);
  const gf = ghost ? front(ghost, ghostBf ?? bf) : null;
  const c = fr.c;
  const head = `M${c} 3 C${c + 9} 3 ${c + 15} 11 ${c + 15} 25 C${c + 15} 39 ${c + 8} 47 ${c} 47 C${c - 8} 47 ${c - 15} 39 ${c - 15} 25 C${c - 15} 11 ${c - 9} 3 ${c} 3 Z`;
  const shape = [fr.torso, ...fr.legs, ...fr.upper, ...fr.fore, ...fr.hand, head];
  return (
    <g>
      <Base id={id} cx={c} rx={62} top={60} />
      <clipPath id={`${id}-clip`}>{shape.map((d, i) => <path key={i} d={d} />)}</clipPath>
      <g filter={`url(#${id}-glow)`} opacity=".35">{shape.map((d, i) => <path key={i} d={d} fill="#F59239" />)}</g>
      <g opacity=".4">{shape.map((d, i) => <path key={'f' + i} d={d} fill={`url(#${id}-fill)`} />)}</g>
      <g clipPath={`url(#${id}-clip)`}>
        <rect x="0" y="0" width={FRONT_W} height="372" fill={`url(#${id}-core)`} />
        <rect x="0" y="0" width={FRONT_W} height="372" fill={`url(#${id}-scan)`} />
      </g>
      {heat && (
        <g>
          <clipPath id={`${id}-tclip`}><path d={fr.torso} /></clipPath>
          <clipPath id={`${id}-lclip`}>{fr.legs.map((d, i) => <path key={i} d={d} />)}</clipPath>
          <g clipPath={`url(#${id}-tclip)`}><Bands heat={heat} keys={['neck', 'chest', 'waist', 'hips']} id={id} w={FRONT_W} /></g>
          <g clipPath={`url(#${id}-lclip)`}><Bands heat={heat} keys={['thigh', 'calf']} id={id} w={FRONT_W} /></g>
          {(() => { const p = heatPaint(heat.biceps); return p && fr.upper.map((d, i) => <path key={'hb' + i} d={d} fill={p.fill} fillOpacity={p.opacity} />); })()}
          {(() => { const p = heatPaint(heat.shoulders); return p && fr.muscles.delt.map((d, i) => <path key={'hs' + i} d={d} fill={p.fill} fillOpacity={p.opacity} />); })()}
        </g>
      )}
      <g fill="none" stroke={SOFT} strokeWidth=".8" strokeLinejoin="round" strokeLinecap="round">
        {[...fr.muscles.pec, ...fr.muscles.delt, ...fr.muscles.biceps].map((d, i) => <path key={'m' + i} d={d} strokeOpacity={fr.majorO * 0.45} />)}
        {fr.abs.map((d, i) => <path key={'a' + i} d={d} strokeOpacity={fr.absO * 0.45} />)}
        <path d={`${fr.lines.major} ${fr.lines.legs}`} strokeOpacity={fr.majorO * 0.4} />
        <path d={fr.lines.fine} strokeOpacity={fr.fineO * 0.35} />
      </g>
      <g fill="none" stroke={EDGE} strokeWidth="1" strokeOpacity=".8" strokeLinejoin="round">
        {shape.map((d, i) => <path key={'e' + i} d={d} />)}
      </g>
      <HoloHead look={look} cx={c} />
      <g fill="none">
        {fr.rings.map((r, i) => {
          const on = active === r.key;
          return <ellipse key={'r' + i} cx={r.cx} cy={r.cy} rx={r.rx} ry={Math.max(1.6, r.rx * 0.14)} transform={r.rot ? `rotate(${r.rot} ${r.cx} ${r.cy})` : undefined} stroke={on ? GOLD : SOFT} strokeOpacity={on ? 0.95 : 0.3} strokeWidth={on ? 1.4 : 0.8} strokeDasharray={on ? undefined : '2 2.5'} />;
        })}
      </g>
      {dots && MEASURE_KEYS.map((k) => {
        const [x, y] = fr.pts[k];
        return <g key={k}><circle cx={x} cy={y} r="4.4" fill="none" stroke={SOFT} strokeOpacity=".55" strokeWidth=".8" /><circle cx={x} cy={y} r="1.9" fill={SOFT} /></g>;
      })}
      {gf && (
        <g fill="none" stroke="#FFFFFF" strokeWidth="1.2" strokeDasharray="3 3" opacity=".75">
          <path d={gf.torso} />{[...gf.legs, ...gf.upper, ...gf.fore].map((d, i) => <path key={i} d={d} />)}
        </g>
      )}
    </g>
  );
}

function SideBody({ m, bf, ghost, ghostBf, id, look, heat }: { m: M; bf: number; ghost?: M | null; ghostBf?: number; id: string; look: AvatarFeatures; heat?: Heat | null }) {
  const sd = side(m, bf);
  const gs = ghost ? side(ghost, ghostBf ?? bf) : null;
  const head = 'M63 3 C75 3 82 11 82 22 L86 30 L81 31 C80 40 73 47 63 47 C52 47 44 38 44 25 C44 12 52 3 63 3 Z';
  const shape = [sd.body, sd.arm, head];
  return (
    <g>
      <Base id={id} cx={66} rx={42} top={60} />
      <clipPath id={`${id}-clip`}>{shape.map((d, i) => <path key={i} d={d} />)}</clipPath>
      <g filter={`url(#${id}-glow)`} opacity=".35">{shape.map((d, i) => <path key={i} d={d} fill="#F59239" />)}</g>
      <g opacity=".4">{shape.map((d, i) => <path key={'f' + i} d={d} fill={`url(#${id}-fill)`} />)}</g>
      <g clipPath={`url(#${id}-clip)`}>
        <rect x="0" y="0" width="140" height="372" fill={`url(#${id}-core)`} />
        <rect x="0" y="0" width="140" height="372" fill={`url(#${id}-scan)`} />
      </g>
      {heat && (
        <g>
          <clipPath id={`${id}-bclip`}><path d={sd.body} /></clipPath>
          <g clipPath={`url(#${id}-bclip)`}><Bands heat={heat} keys={['neck', 'chest', 'waist', 'hips', 'thigh', 'calf']} id={id} w={140} /></g>
          {(() => { const p = heatPaint(heat.biceps); return p && <path d={sd.arm} fill={p.fill} fillOpacity={p.opacity * 0.8} />; })()}
        </g>
      )}
      <g fill="none" stroke={SOFT} strokeWidth=".8" strokeOpacity={sd.lineO * 0.45} strokeLinecap="round">
        <path d={sd.lines} /><path d={sd.biceps} /><path d={sd.delt} />
      </g>
      <g fill="none" stroke={EDGE} strokeWidth="1" strokeOpacity=".8" strokeLinejoin="round">
        {shape.map((d, i) => <path key={'e' + i} d={d} />)}
      </g>
      {look.hairStyle !== 'bald' && <path d={look.hairStyle === 'buzz' ? 'M46 20 C46 8 55 4 64 4 C73 4 79 9 80 15 C72 12 62 13 56 18 C52 21 49 24 47 27 C46 25 46 22 46 20 Z' : 'M44 24 C44 8 54 2 64 2 C74 2 80 8 81 16 C72 12 62 14 56 20 C52 24 50 30 48 34 C45 31 44 28 44 24 Z'} fill={SOFT} fillOpacity=".28" stroke={EDGE} strokeOpacity=".55" strokeWidth=".8" />}
      <path d="M72 25 L77 25" stroke={SOFT} strokeOpacity=".7" strokeWidth="1.2" strokeLinecap="round" />
      {gs && <path d={gs.body} fill="none" stroke="#FFFFFF" strokeWidth="1.2" strokeDasharray="3 3" opacity=".7" />}
    </g>
  );
}

export function FrontAvatar({ m, bf, ghost, ghostBf, heat, height = 300, id = 'f', look = DEFAULT_LOOK, dots = true }: { m: M; bf: number; ghost?: M | null; ghostBf?: number; heat?: Heat | null; height?: number; id?: string; look?: AvatarFeatures; dots?: boolean }) {
  return (
    <svg role="img" aria-label="Hologram of your body, drawn to scale from your measurements" height={height} width={(height * FRONT_W) / 372} viewBox={`0 0 ${FRONT_W} 372`} style={{ overflow: 'visible' }}>
      <Defs id={id} h={height} />
      <FrontBody m={m} bf={bf} ghost={ghost} ghostBf={ghostBf} heat={heat} id={id} look={look} h={height} dots={dots && !heat} />
    </svg>
  );
}

export function SideAvatar({ m, bf, ghost, ghostBf, heat, height = 300, id = 's', look = DEFAULT_LOOK }: { m: M; bf: number; ghost?: M | null; ghostBf?: number; heat?: Heat | null; height?: number; id?: string; look?: AvatarFeatures }) {
  return (
    <svg role="img" aria-label="Side hologram of your body, drawn to scale from your measurements" height={height} width={(height * 140) / 372} viewBox="0 0 140 372" style={{ overflow: 'visible' }}>
      <Defs id={id} h={height} />
      <SideBody m={m} bf={bf} ghost={ghost} ghostBf={ghostBf} heat={heat} id={id} look={look} />
    </svg>
  );
}

/** Spread label rows so none overlap, keeping each as close to its point as it can. */
function spread(ys: number[], gap: number, lo: number, hi: number) {
  const out = ys.slice();
  if (out.length && out[0] < lo) out[0] = lo;
  for (let i = 1; i < out.length; i++) out[i] = Math.max(out[i], out[i - 1] + gap);
  if (out.length && out[out.length - 1] > hi) {
    out[out.length - 1] = hi;
    for (let i = out.length - 2; i >= 0; i--) out[i] = Math.min(out[i], out[i + 1] - gap);
  }
  return out;
}

const PAD = 86; // room each side of the figure for labels

/** The focused scan: a large hologram with each measurement joined to its spot on the body. */
function FocusFront({ m, bf, ghost, heat, look, unit, start, sample, active, onPick }: { m: M; bf: number; ghost?: M | null; heat?: Heat | null; look: AvatarFeatures; unit: BodyUnit; start?: M | null; sample: boolean; active: MeasureKey | null; onPick: (k: MeasureKey) => void }) {
  const fr = front(m, bf);
  const c = fr.c;
  const sides: { k: MeasureKey; p: [number, number] }[][] = [[], []];
  MEASURE_KEYS.forEach((k) => { const p = fr.pts[k]; sides[p[0] < c ? 0 : 1].push({ k, p }); });
  const pick = (k: MeasureKey) => (e: MouseEvent) => { e.stopPropagation(); onPick(k); };
  return (
    <svg className="holo-svg" role="img" aria-label="Your body scan with each measurement" viewBox={`${-PAD} -6 ${FRONT_W + PAD * 2} 384`} preserveAspectRatio="xMidYMid meet">
      <Defs id="fx" h={400} />
      <FrontBody m={m} bf={bf} ghost={ghost} heat={heat} id="fx" look={look} h={400} active={active} />
      {sides.map((list, si) => {
        list.sort((a, b) => a.p[1] - b.p[1]);
        const ys = spread(list.map((x) => x.p[1]), 50, 30, 330);
        const left = si === 0;
        const lx = left ? -PAD + 4 : FRONT_W + PAD - 4;
        const elbow = left ? -12 : FRONT_W + 12;
        return list.map(({ k, p }, i) => {
          const y = ys[i];
          const on = active === k;
          const val = showLen(m[k], unit);
          const d = start ? Math.round((showLen(m[k], unit) - showLen(start[k], unit)) * 10) / 10 : 0;
          const good = k === 'waist' ? d < 0 : d > 0;
          const col = on ? GOLD : SOFT;
          return (
            <g key={k} className="holo-point" onClick={pick(k)} role="button" aria-pressed={on} aria-label={sample ? SHORT[k] : `${SHORT[k]} ${val} ${unit}`}>
              <path d={`M${p[0]} ${p[1]} L${elbow} ${y} L${left ? lx + 60 : lx - 60} ${y}`} fill="none" stroke={col} strokeOpacity={on ? 0.9 : 0.42} strokeWidth=".8" strokeDasharray={on ? undefined : '1.5 3'} />
              <circle cx={elbow} cy={y} r="1.5" fill={col} fillOpacity=".75" />
              <circle cx={p[0]} cy={p[1]} r={on ? 6 : 5} fill="rgba(10,16,38,.35)" stroke={col} strokeOpacity=".85" strokeWidth=".9" />
              <circle cx={p[0]} cy={p[1]} r="2.2" fill={col} />
              <circle cx={p[0]} cy={p[1]} r="15" fill="transparent" />
              <rect x={left ? lx - 4 : lx - 82} y={y - 26} width="86" height="46" fill="transparent" />
              <text x={lx} y={y - 8} textAnchor={left ? 'start' : 'end'} className="holo-label" fill={on ? GOLD : '#A7AECB'}>{SHORT[k]}</text>
              <text x={lx} y={y + 12} textAnchor={left ? 'start' : 'end'} className="holo-value" fill={on ? GOLD : '#F5F3EF'}>
                {sample ? '—' : val}{!sample && <tspan className="holo-unit" fill="#A7AECB"> {unit}</tspan>}
              </text>
              {!sample && d !== 0 && <text x={lx} y={y + 25} textAnchor={left ? 'start' : 'end'} className="holo-delta" fill={good ? '#36D6C3' : '#A7AECB'}>{d > 0 ? '+' : ''}{d} since start</text>}
            </g>
          );
        });
      })}
    </svg>
  );
}

export type AvatarFocusProps = {
  m: M; bf: number; bfText: string; look?: AvatarFeatures; unit: BodyUnit;
  start?: M | null; ghost?: M | null; heat?: Heat | null; sample: boolean; view?: 'front' | 'side'; caption?: string;
  onClose: () => void; onMore?: () => void; moreLabel?: string;
};

/** Full-screen hologram. Tap anywhere outside a point, the close button or press Escape to go back. */
export function AvatarFocus({ m, bf, bfText, look = DEFAULT_LOOK, unit, start, ghost, heat, sample, view: initial = 'front', caption, onClose, onMore, moreLabel }: AvatarFocusProps) {
  const [view, setView] = useState(initial);
  const [active, setActive] = useState<MeasureKey | null>(null);
  const [leaving, setLeaving] = useState(false);
  const close = () => {
    if (leaving) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { onClose(); return; }
    setLeaving(true);
    window.setTimeout(onClose, 180);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const stop = (e: MouseEvent) => e.stopPropagation();
  // Rendered on the page body so no card's blur or the nav bar can sit over it.
  return createPortal(
    <div className={`holo-focus${leaving ? ' out' : ''}`} role="dialog" aria-modal="true" aria-label="Your body scan" onClick={close}>
      <div className="holo-head between" onClick={stop}>
        <div className="col" style={{ gap: 0 }}>
          <span className="eyebrow">Body scan</span>
          <span className="mid">{bfText} <span className="small muted">body fat</span></span>
        </div>
        <button className="icon-btn" aria-label="Close" onClick={close}>
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M4 4 L14 14 M14 4 L4 14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
        </button>
      </div>
      <div className="holo-stage-lg">
        {view === 'front'
          ? <FocusFront m={m} bf={bf} ghost={ghost} heat={heat} look={look} unit={unit} start={start} sample={sample} active={active} onPick={(k) => setActive(active === k ? null : k)} />
          : <svg className="holo-svg" role="img" aria-label="Side view of your body scan" viewBox={`${66 - (FRONT_W + PAD * 2) / 2} -6 ${FRONT_W + PAD * 2} 384`} preserveAspectRatio="xMidYMid meet"><Defs id="sx" h={400} /><SideBody m={m} bf={bf} ghost={ghost} heat={heat} id="sx" look={look} /></svg>}
      </div>
      <div className="holo-foot col" onClick={stop}>
        <Seg role="group" aria-label="View" style={{ alignSelf: 'center' }}>
          <button aria-pressed={view === 'front'} onClick={() => setView('front')}>Front</button>
          <button aria-pressed={view === 'side'} onClick={() => setView('side')}>Side</button>
        </Seg>
        {caption && <span className="tiny muted" style={{ textAlign: 'center' }}>{caption}</span>}
        {sample && <span className="tiny muted" style={{ textAlign: 'center' }}>Sample shape. Add your measurements to see yours.</span>}
        {onMore && <button className="btn subtle" onClick={onMore}>{moreLabel ?? 'Open measurements'}</button>}
        <span className="tiny muted" style={{ textAlign: 'center' }}>{view === 'front' ? 'Tap a point to highlight it. Tap anywhere else to close.' : 'Tap anywhere to close.'}</span>
      </div>
    </div>,
    document.body
  );
}

export { setHeightCm };
