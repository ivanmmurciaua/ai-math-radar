import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'lasso' | 'ricci';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;
type TorusLoop = 'small' | 'longitude' | 'meridian';
type V3 = [number, number, number];
interface Pt { x: number; y: number; vis: boolean }

const OK = '#4ade80';
const BAD = '#f87171';
const TAU = Math.PI * 2;

/* Rotation: turn about z (yaw), then tilt about x (pitch). Viewer at -y. */
function rot(p: V3, yaw: number, pitch: number): V3 {
  const [x, y, z] = p;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const x1 = x * cy - y * sy, y1 = x * sy + y * cy;
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  return [x1, y1 * cp - z * sp, y1 * sp + z * cp];
}

function project(p: V3, n: V3, yaw: number, pitch: number, cx: number, cy: number, s: number): Pt {
  const q = rot(p, yaw, pitch);
  const nn = rot(n, yaw, pitch);
  return { x: cx + q[0] * s, y: cy - q[2] * s, vis: nn[1] < 0.02 };
}

/** Splits a polyline into visible and hidden strokes. */
function split(pts: Pt[], closed: boolean): { front: string; back: string } {
  let front = '', back = '';
  const n = pts.length;
  const m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const seg = `M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
    if (a.vis && b.vis) front += seg; else back += seg;
  }
  return { front, back };
}

const R = 1, r = 0.45;
const sphereP = (th: number, ph: number): [V3, V3] => {
  const p: V3 = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
  return [p, p];
};
const torusP = (u: number, v: number): [V3, V3] => [
  [(R + r * Math.cos(v)) * Math.cos(u), (R + r * Math.cos(v)) * Math.sin(u), r * Math.sin(v)],
  [Math.cos(v) * Math.cos(u), Math.cos(v) * Math.sin(u), Math.sin(v)],
];

function wire(fn: (a: number, b: number) => [V3, V3], lines: { fixed: 'a' | 'b'; val: number }[], N: number,
  yaw: number, pitch: number, cx: number, cy: number, s: number, lo: number, hi: number) {
  let front = '', back = '';
  for (const L of lines) {
    const pts: Pt[] = [];
    for (let i = 0; i <= N; i++) {
      const t = lo + ((hi - lo) * i) / N;
      const [p, n] = L.fixed === 'a' ? fn(L.val, t) : fn(t, L.val);
      pts.push(project(p, n, yaw, pitch, cx, cy, s));
    }
    const sp = split(pts, false);
    front += sp.front; back += sp.back;
  }
  return { front, back };
}

function loopPath(fn: (t: number) => [V3, V3], yaw: number, pitch: number, cx: number, cy: number, s: number) {
  const pts: Pt[] = [];
  const N = 120;
  for (let i = 0; i < N; i++) {
    const [p, n] = fn((i / N) * TAU);
    const lift: V3 = [p[0] + n[0] * 0.025, p[1] + n[1] * 0.025, p[2] + n[2] * 0.025];
    pts.push(project(lift, n, yaw, pitch, cx, cy, s));
  }
  return split(pts, true);
}

/* ---------- Ricci flow (surface-of-revolution cartoon) ---------- */
const C = 2.2, XJ = 1.2, R0 = 0.55, SURG_T = 0.86;
function profile(x: number, t: number): number {
  const f = 1 - 0.18 * t;
  const Rb = 1.2 * f;
  const ax = Math.abs(x);
  const d = ax - C;
  const bulb = Math.abs(d) < Rb ? Math.sqrt(Rb * Rb - d * d) : 0;
  const rn = Math.sqrt(Math.max(R0 * R0 * (1 - t), 0));
  let tube = 0;
  if (ax <= XJ) {
    const dj = XJ - C;
    const b1 = Math.abs(dj) < Rb ? Math.sqrt(Rb * Rb - dj * dj) : 0;
    tube = rn + (Math.max(b1, rn) - rn) * (ax / XJ) ** 2;
  }
  return Math.max(bulb, tube);
}

function RicciPanel({ preset }: { preset: Preset }) {
  const [t, setT] = useState(0);
  const [play, setPlay] = useState(false);
  const [cut, setCut] = useState(false);
  const raf = useRef(0);

  // preset from a "see it" link: 'flow' restarts the flow, 'surgery' jumps to the thin neck and cuts it
  useEffect(() => {
    if (!preset || preset.tab !== 'ricci') return;
    if (preset.name === 'flow') { setCut(false); setT(0); setPlay(true); }
    else if (preset.name === 'surgery') { setPlay(false); setT(0.93); setCut(true); }
  }, [preset]);

  useEffect(() => {
    if (!play) return;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = (now - last) / 1000; last = now;
      setT((v) => {
        const nv = Math.min(1, v + dt * 0.12);
        if (nv >= 1) setPlay(false);
        return nv;
      });
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf.current);
  }, [play]);

  const canCut = t >= SURG_T;
  const surgered = cut && canCut;
  const W = 1000, H = 380, cx = W / 2, cy = H / 2, S = 125;

  const { d, rings, pinch } = useMemo(() => {
    const pieces: [number, number][][] = [];
    const sample = (x0: number, x1: number, n: number) => {
      const a: [number, number][] = [];
      for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n; a.push([x, profile(x, t)]); }
      return a;
    };
    if (!surgered) {
      pieces.push(sample(-3.4, 3.4, 220));
    } else {
      const xc = 0.35, gap = 0.35;
      const rc = profile(xc, t);
      const cap = (sgn: number) => {
        const out: [number, number][] = [];
        const body = sgn < 0 ? sample(-3.4, -xc, 120) : sample(xc, 3.4, 120).reverse();
        for (const [x, rr] of body) out.push([x + sgn * gap, rr]);
        return { body: out, rc };
      };
      for (const sgn of [-1, 1]) {
        const { body } = cap(sgn);
        const capPts: [number, number][] = [];
        for (let i = 0; i <= 16; i++) {
          const a = (Math.PI / 2) * (i / 16);
          capPts.push([sgn * (xc + gap) - sgn * rc * Math.sin(a), rc * Math.cos(a)]);
        }
        pieces.push(sgn < 0 ? [...body, ...capPts] : [...capPts.reverse(), ...[...body].reverse()]);
      }
    }
    let d = '';
    for (const pc of pieces) {
      const top = pc.map(([x, rr]) => `${(cx + x * S).toFixed(1)} ${(cy - rr * S).toFixed(1)}`);
      const bot = [...pc].reverse().map(([x, rr]) => `${(cx + x * S).toFixed(1)} ${(cy + rr * S).toFixed(1)}`);
      d += 'M' + top.join('L') + 'L' + bot.join('L') + 'Z';
    }
    const rings: { x: number; ry: number }[] = [];
    if (!surgered) {
      for (let x = -3.2; x <= 3.21; x += 0.25) {
        const rr = profile(x, t);
        if (rr > 0.02) rings.push({ x: cx + x * S, ry: rr * S });
      }
    }
    return { d, rings, pinch: profile(0, t) };
  }, [t, surgered]);

  const singular = !surgered && t >= 0.995;
  const neckTxt = surgered
    ? 'After surgery there are two pieces, each with a round cap. The flow can continue without a singularity.'
    : singular
      ? 'Singularity: the neck has shrunk to a point and the curvature is infinite. Without surgery the flow cannot continue.'
      : canCut
        ? 'The neck is now very thin and its curvature is huge. Time to cut and cap.'
        : 'The cylindrical neck thins faster than the balls: the most curved regions shrink first.';

  return (
    <div>
      <Says
        see="A dumbbell shape seen from the side: two balls joined by a thin neck. The picture shows the shape smoothing itself out as time passes."
        tryThis="Press Flow and watch the neck get thinner until it is nearly a point. Then press Surgery to cut it and cap both ends. That is how Perelman handled the trouble."
      />
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Profile of a dumbbell pinching off at its neck under Ricci flow, with optional surgery"
        style={{ width: '100%', height: 'auto', display: 'block' }}>
        <path d={d} fill="rgba(124,196,255,.12)" stroke="var(--accent-2)" strokeWidth="2.2" strokeLinejoin="round" />
        {rings.map((q, i) => (
          <ellipse key={i} cx={q.x} cy={cy} rx={Math.max(q.ry * 0.16, 1)} ry={q.ry} fill="none" stroke="var(--accent-2)" strokeOpacity=".28" strokeWidth="1" />
        ))}
        {!surgered && (
          <circle cx={cx} cy={cy} r={Math.max(pinch * S, 2) + 6} fill="none" stroke={singular ? BAD : canCut ? 'var(--accent)' : 'transparent'} strokeWidth="2" strokeDasharray="5 4" />
        )}
        <text x={cx} y={H - 14} textAnchor="middle" fill="var(--muted)" fontSize="14" fontFamily="var(--mono)">
          t = {(t * 100).toFixed(0)}%  ·  neck radius = {surgered ? '—' : (pinch).toFixed(2)}
        </text>
      </svg>
      <p style={{ margin: '4px 0 10px', color: singular ? BAD : canCut ? 'var(--accent)' : 'var(--text)' }} aria-live="polite">{neckTxt}</p>
      <div className="pv-row">
        <button className="pv-btn" onClick={() => { if (t >= 1) { setT(0); setCut(false); } setPlay((p) => !p); }}>{play ? 'Pause' : t >= 1 ? 'Restart' : 'Flow'}</button>
        <label className="pv-slide">
          <span>Time</span>
          <input type="range" min={0} max={1} step={0.005} value={t} onChange={(e) => { setPlay(false); setT(+e.target.value); if (+e.target.value < SURG_T) setCut(false); }} aria-label="Flow time" />
        </label>
        <button className="pv-btn pv-accent" disabled={!canCut} onClick={() => setCut((c) => !c)}>{surgered ? 'Undo surgery' : 'Surgery'}</button>
      </div>
      <p className="pv-note">
        This is a cartoon: the dumbbell is a surface of revolution and the neck follows the Ricci law of an S²×ℝ cylinder (radius² decreases linearly). The real flow acts on 3-manifolds, and its exact shape can't be drawn in 3D.
      </p>
    </div>
  );
}

/* ---------- The loop test ---------- */
function LassoPanel({ preset }: { preset: Preset }) {
  const [s, setS] = useState(0);
  const [tl, setTl] = useState<TorusLoop>('longitude');

  // preset from a "see it" link: 'sphere' tightens the loops until the sphere's loop is a point, 'donut' tightens a loop through the hole
  useEffect(() => {
    if (!preset || preset.tab !== 'lasso') return;
    if (preset.name === 'sphere') { setTl('small'); setS(1); }
    else if (preset.name === 'donut') { setTl('longitude'); setS(1); }
  }, [preset]);
  const [view, setView] = useState({ sy: 0.5, sp: 1.0, ty: 0.3, tp: 1.0 });
  const drag = useRef<{ which: 's' | 't'; x: number; y: number } | null>(null);
  const spinning = useRef(true);
  const [, tick] = useState(0);
  const raf = useRef(0);
  const yawRef = useRef({ s: 0.5, t: 0.3 });

  useEffect(() => {
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = (now - last) / 1000; last = now;
      if (spinning.current && !drag.current) {
        setView((v) => ({ ...v, sy: v.sy + dt * 0.25, ty: v.ty + dt * 0.25 }));
      }
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf.current);
  }, []);
  void tick; void yawRef;

  const W = 1000, H = 400, S = 140;
  const cxS = 250, cxT = 750, cy = 190;

  const onDown = (which: 's' | 't') => (e: RPointerEvent) => {
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag.current = { which, x: e.clientX, y: e.clientY };
  };
  const onMove = (e: RPointerEvent) => {
    const d = drag.current; if (!d) return;
    const dx = (e.clientX - d.x) * 0.012, dy = (e.clientY - d.y) * 0.012;
    d.x = e.clientX; d.y = e.clientY;
    setView((v) => d.which === 's'
      ? { ...v, sy: v.sy + dx, sp: Math.max(0.2, Math.min(1.5, v.sp + dy)) }
      : { ...v, ty: v.ty + dx, tp: Math.max(0.2, Math.min(1.5, v.tp + dy)) });
  };
  const onUp = () => { drag.current = null; };

  const sphereGrid = useMemo(() => {
    const lat = [-60, -30, 0, 30, 60].map((d) => ({ fixed: 'a' as const, val: Math.PI / 2 - (d * Math.PI) / 180 }));
    const lon = Array.from({ length: 12 }, (_, i) => ({ fixed: 'b' as const, val: (i / 12) * TAU }));
    return { lat, lon };
  }, []);
  const torusGrid = useMemo(() => {
    const us = Array.from({ length: 24 }, (_, i) => ({ fixed: 'a' as const, val: (i / 24) * TAU }));
    const vs = Array.from({ length: 10 }, (_, i) => ({ fixed: 'b' as const, val: (i / 10) * TAU }));
    return { us, vs };
  }, []);

  const sg1 = wire(sphereP, sphereGrid.lat, 90, view.sy, view.sp, cxS, cy, S, 0, TAU);
  const sg2 = wire(sphereP, sphereGrid.lon, 60, view.sy, view.sp, cxS, cy, S, 0, Math.PI);
  const sphereW = { front: sg1.front + sg2.front, back: sg1.back + sg2.back };
  const TS = 130;
  const tg1 = wire(torusP, torusGrid.us, 28, view.ty, view.tp, cxT, cy, TS, 0, TAU);
  const tg2 = wire(torusP, torusGrid.vs, 90, view.ty, view.tp, cxT, cy, TS, 0, TAU);
  const torusW = { front: tg1.front + tg2.front, back: tg1.back + tg2.back };

  // loop on the sphere: a parallel moving up toward the north pole
  const th = 2.3 * (1 - s);
  const sphereLoop = loopPath((a) => sphereP(th, a), view.sy, view.sp, cxS, cy, S);
  const sphereLen = 2 * Math.PI * Math.sin(th);
  const sphereDone = s > 0.985;

  // loop on the torus
  let torusFn: (a: number) => [V3, V3];
  let torusLen: number;
  const stuck = tl !== 'small' && s > 0.95;
  const small = tl === 'small';
  if (tl === 'longitude') {
    const v = Math.PI * s;
    torusFn = (a) => torusP(a, v);
    torusLen = 2 * Math.PI * (R + r * Math.cos(v));
  } else if (tl === 'meridian') {
    const u0 = 0.6 + Math.PI * s;
    torusFn = (a) => torusP(u0, a);
    torusLen = 2 * Math.PI * r;
  } else {
    const rho = 1.0 * (1 - s);
    torusFn = (a) => torusP(0.5 + rho * 0.55 * Math.cos(a), Math.PI / 2 + rho * Math.sin(a));
    torusLen = 2 * Math.PI * rho * 0.5;
  }
  const torusLoop = loopPath(torusFn, view.ty, view.tp, cxT, cy, TS);
  const torusDone = small && s > 0.985;
  const torusCol = stuck ? BAD : small && torusDone ? OK : 'var(--accent)';
  const sphereCol = sphereDone ? OK : 'var(--accent)';

  const lbl: CSSProperties = { fontFamily: 'var(--mono)', fontSize: 14 };
  return (
    <div>
      <Says
        see="A ball on the left and a donut on the right, each with a loop of string drawn on it. The slider pulls the string tighter."
        tryThis="Drag the slider all the way: the string on the ball shrinks to a point. Then choose the loop through the donut's hole and watch it get stuck."
      />
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Two panels: a sphere where a loop shrinks to a point, and a torus where a loop around the hole gets stuck"
        style={{ width: '100%', height: 'auto', display: 'block', touchAction: 'pan-y' }}
        onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <line x1={500} y1={20} x2={500} y2={H - 20} stroke="var(--line)" />
        <g onPointerDown={onDown('s')} style={{ cursor: 'grab' }}>
          <rect x={0} y={0} width={500} height={H} fill="transparent" />
          <path d={sphereW.back} stroke="var(--accent-2)" strokeOpacity=".14" fill="none" strokeWidth="1" />
          <path d={sphereW.front} stroke="var(--accent-2)" strokeOpacity=".5" fill="none" strokeWidth="1" />
          <path d={sphereLoop.back} stroke={sphereCol} strokeOpacity=".45" strokeDasharray="4 4" fill="none" strokeWidth="2.5" />
          <path d={sphereLoop.front} stroke={sphereCol} fill="none" strokeWidth="3.5" strokeLinecap="round" />
          <text x={cxS} y={H - 62} textAnchor="middle" fill="var(--text)" fontSize="18" fontFamily="var(--serif)">Sphere S²</text>
          <text x={cxS} y={H - 40} textAnchor="middle" fill={sphereDone ? OK : 'var(--muted)'} style={lbl}>
            loop length = {sphereLen.toFixed(2)} {sphereDone ? '· a point' : ''}
          </text>
        </g>
        <g onPointerDown={onDown('t')} style={{ cursor: 'grab' }}>
          <rect x={500} y={0} width={500} height={H} fill="transparent" />
          <path d={torusW.back} stroke="var(--accent-2)" strokeOpacity=".12" fill="none" strokeWidth="1" />
          <path d={torusW.front} stroke="var(--accent-2)" strokeOpacity=".5" fill="none" strokeWidth="1" />
          <path d={torusLoop.back} stroke={torusCol} strokeOpacity=".45" strokeDasharray="4 4" fill="none" strokeWidth="2.5" />
          <path d={torusLoop.front} stroke={torusCol} fill="none" strokeWidth="3.5" strokeLinecap="round" />
          <text x={cxT} y={H - 62} textAnchor="middle" fill="var(--text)" fontSize="18" fontFamily="var(--serif)">Torus T² (the donut)</text>
          <text x={cxT} y={H - 40} textAnchor="middle" fill={stuck ? BAD : torusDone ? OK : 'var(--muted)'} style={lbl}>
            loop length = {torusLen.toFixed(2)} {stuck ? '· stuck' : torusDone ? '· a point' : ''}
          </text>
        </g>
      </svg>

      <p style={{ margin: '4px 0 10px', minHeight: '3em', color: stuck ? BAD : sphereDone || torusDone ? OK : 'var(--text)' }} aria-live="polite">
        {stuck
          ? tl === 'longitude'
            ? 'The loop has tightened down to the inner equator and can’t shrink further: it passes through the hole and its minimum length is 2π(R − r) > 0. There is no continuous deformation to a point.'
            : 'The loop around the tube slides all around the donut, but its length never drops below 2πr: it doesn’t shrink either.'
          : sphereDone && (small ? torusDone : false)
            ? 'On the sphere every loop shrinks. On the torus, a loop that encircles nothing does too.'
            : sphereDone
              ? 'On the sphere the loop has shrunk to a point. Now try the torus.'
              : 'Drag the slider to tighten the loop. Drag each shape to rotate it.'}
      </p>
      <div className="pv-row">
        <label className="pv-slide">
          <span>Tighten the loop</span>
          <input type="range" min={0} max={1} step={0.005} value={s} onChange={(e) => setS(+e.target.value)} aria-label="Tighten the loop" />
        </label>
        <label className="pv-slide" style={{ flex: '0 1 auto' }}>
          <span>Loop on the torus</span>
          <select value={tl} onChange={(e) => setTl(e.target.value as TorusLoop)} aria-label="Type of loop on the torus">
            <option value="longitude">Around the hole</option>
            <option value="meridian">Around the tube</option>
            <option value="small">Small, encircles nothing</option>
          </select>
        </label>
        <button className="pv-btn" onClick={() => { spinning.current = !spinning.current; }}>Spin/stop</button>
      </div>
      <p className="pv-note">
        A manifold is simply connected if every loop can be shrunk to a point without leaving it. The sphere has this property and the torus doesn't. Poincaré asked whether, in dimension 3, that property is enough to make it a sphere.
      </p>
    </div>
  );
}

export default function PoincareViz() {
  const [mode, setMode] = useState<Mode>('lasso');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['lasso', 'ricci'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  return (
    <section className="pv" style={frameStyle} aria-label="Interactive visualization of the Poincaré conjecture">
      <style>{`
        .pv{background:var(--bg-2);border:1px solid var(--line);border-radius:var(--radius);padding:16px;max-width:1000px;margin:24px auto;color:var(--text)}
        .pv-tabs{display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap}
        .pv-tab{background:var(--bg-3);color:var(--muted);border:1px solid var(--line);border-radius:999px;padding:6px 14px;cursor:pointer;font:inherit}
        .pv-tab[aria-selected="true"]{color:var(--bg);background:var(--accent);border-color:var(--accent)}
        .pv-row{display:flex;gap:14px;align-items:flex-end;flex-wrap:wrap}
        .pv-slide{display:flex;flex-direction:column;gap:4px;flex:1 1 220px;font-size:.85rem;color:var(--muted)}
        .pv-slide input[type=range]{width:100%;accent-color:var(--accent)}
        .pv-slide select{background:var(--bg-3);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:6px}
        .pv-btn{background:var(--bg-3);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:7px 14px;cursor:pointer;font:inherit}
        .pv-btn:hover:not(:disabled){border-color:var(--accent)}
        .pv-btn:disabled{opacity:.4;cursor:not-allowed}
        .pv-accent{border-color:var(--accent);color:var(--accent)}
        .pv-note{font-size:.82rem;color:var(--muted);margin:12px 0 0}
        .pv svg{user-select:none}
      `}</style>
      <div className="pv-tabs" role="tablist">
        <button className="pv-tab" role="tab" aria-selected={mode === 'lasso'} onClick={() => { setMode('lasso'); setPreset(null); }}>The loop test</button>
        <button className="pv-tab" role="tab" aria-selected={mode === 'ricci'} onClick={() => { setMode('ricci'); setPreset(null); }}>Ricci flow and surgery</button>
      </div>
      {mode === 'lasso' ? <LassoPanel preset={preset} /> : <RicciPanel preset={preset} />}
    </section>
  );
}
