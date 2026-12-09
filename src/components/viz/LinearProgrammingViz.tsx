import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, prefersReducedMotion, useVizShow } from './explain';

type Mode = 'simplex' | 'km' | 'bits';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type ShowPreset = { n: number; tab: Mode; name?: string } | null;

const MONO = 'var(--mono)';
const AMBER = '#f59e0b';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';
const PINK = '#f472b6';

/* ───────────── Tab 1: simplex on a 2D polygon ───────────── */

type Ineq = [number, number, number]; // a·x + b·y ≤ c

interface Preset {
  id: string;
  name: string;
  rows: Ineq[];
}

const PRESETS: Preset[] = [
  { id: 'classic', name: 'Five corners', rows: [[1, 0, 8], [0, 1, 6], [1, 1, 11], [2, 1, 16], [1, 2, 13]] },
  { id: 'factory', name: 'Small factory', rows: [[1, 2, 14], [3, 1, 21], [1, 1, 9]] },
  { id: 'many', name: 'Rounded (ten corners)', rows: [[0.92, 0.38, 8.24], [0.71, 0.71, 8.35], [0.38, 0.92, 7.7], [-0.38, 0.92, 4.64], [-0.71, 0.71, 2.69], [-0.92, 0.38, 0.85], [1, 0, 7.4], [0, 1, 6.4]] },
];

type Pt = [number, number];

/** All vertices of {x ≥ 0, y ≥ 0, rows}, sorted counter-clockwise. */
function polygon(rows: Ineq[]): Pt[] {
  const all: Ineq[] = [[-1, 0, 0], [0, -1, 0], ...rows];
  const pts: Pt[] = [];
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const [a1, b1, c1] = all[i];
      const [a2, b2, c2] = all[j];
      const det = a1 * b2 - a2 * b1;
      if (Math.abs(det) < 1e-9) continue;
      const x = (c1 * b2 - c2 * b1) / det;
      const y = (a1 * c2 - a2 * c1) / det;
      if (all.every(([a, b, c]) => a * x + b * y <= c + 1e-9) && !pts.some((p) => Math.hypot(p[0] - x, p[1] - y) < 1e-7)) pts.push([x, y]);
    }
  }
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return pts.sort((p, q) => Math.atan2(p[1] - cy, p[0] - cx) - Math.atan2(q[1] - cy, q[0] - cx));
}

/** Simplex as a walk: from a vertex go to the better of its two neighbours, stop when neither is better. */
function simplexPath(poly: Pt[], c: Pt): number[] {
  const n = poly.length;
  let cur = poly.findIndex((p) => Math.abs(p[0]) < 1e-9 && Math.abs(p[1]) < 1e-9);
  if (cur < 0) cur = 0;
  const val = (i: number) => c[0] * poly[i][0] + c[1] * poly[i][1];
  const path = [cur];
  for (let guard = 0; guard < n + 2; guard++) {
    const l = (cur + n - 1) % n;
    const r = (cur + 1) % n;
    const best = val(l) > val(r) ? l : r;
    if (val(best) <= val(cur) + 1e-9) break;
    cur = best;
    path.push(cur);
  }
  return path;
}

const W1 = 560;
const H1 = 400;
const SC = 48;
const OX = 40;
const OY = H1 - 36;
const sx = (x: number) => OX + x * SC;
const sy = (y: number) => OY - y * SC;

function SimplexView({ preset: show }: { preset: ShowPreset }): ReactElement {
  const [presetId, setPresetId] = useState('classic');
  const [angle, setAngle] = useState(35);
  const [step, setStep] = useState(0);
  // preset from a "see it" link: the five-corner polygon one pivot in, or the rounded one (ten corners) from the start
  useEffect(() => {
    if (!show || show.tab !== 'simplex') return;
    setAngle(35);
    if (show.name === 'many') { setPresetId('many'); setStep(0); }
    else { setPresetId('classic'); setStep(1); }
  }, [show]);
  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];
  const poly = useMemo(() => polygon(preset.rows), [preset]);
  const c: Pt = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
  const path = useMemo(() => simplexPath(poly, c), [poly, angle]); // eslint-disable-line react-hooks/exhaustive-deps
  const last = path.length - 1;
  const k = Math.min(step, last);
  const cur = poly[path[k]];
  const val = (p: Pt) => c[0] * p[0] + c[1] * p[1];
  const done = k === last;
  const d = (p: Pt) => `${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`;
  const levelDir: Pt = [-c[1], c[0]];
  const bestVal = Math.max(...poly.map(val));

  const choosePreset = (id: string) => {
    setPresetId(id);
    setStep(0);
  };

  return (
    <div>
      <Says
        see="A gemstone with flat sides, drawn flat. The dot starts at one corner and slides along edges to a neighbouring corner that earns more profit."
        tryThis="Press Pivot a few times and watch the dot hop corner to corner until no neighbour is better. Then try the rounded gemstone with more corners."
      />
      <div style={S.row}>
        <span style={S.lbl}>Problem:</span>
        {PRESETS.map((p) => (
          <button key={p.id} onClick={() => choosePreset(p.id)} aria-pressed={presetId === p.id} style={{ ...S.btn, ...(presetId === p.id ? S.btnOn : null) }}>
            {p.name}
          </button>
        ))}
      </div>
      <div style={S.row}>
        <label style={S.lbl}>
          Objective direction: <span style={S.num}>{angle}°</span>
          <input
            type="range" min={0} max={90} step={5} value={angle}
            aria-label="Direction of the objective, in degrees from the x axis"
            onChange={(e) => {
              setAngle(Number(e.target.value));
              setStep(0);
            }}
          />
        </label>
        <button style={S.btn} onClick={() => setStep((s) => Math.min(s + 1, last))} disabled={done}>Pivot (one step)</button>
        <button style={S.btn} onClick={() => setStep(last)} disabled={done}>Run to the end</button>
        <button style={S.btn} onClick={() => setStep(0)} disabled={k === 0}>Reset</button>
      </div>
      <svg
        viewBox={`0 0 ${W1} ${H1}`} role="img"
        aria-label={`Feasible polygon with ${poly.length} vertices for the problem ${preset.name}. The simplex method starts at the origin and walks along edges to the vertex with the best objective. It has made ${k} of ${last} moves and is at the point (${cur[0].toFixed(1)}, ${cur[1].toFixed(1)}) with objective ${val(cur).toFixed(2)}.`}
        style={S.svg}
      >
        <line x1={sx(0)} y1={sy(0)} x2={W1 - 8} y2={sy(0)} stroke="var(--line)" />
        <line x1={sx(0)} y1={sy(0)} x2={sx(0)} y2={8} stroke="var(--line)" />
        {preset.rows.map(([a, b, cc], i) => {
          // draw each constraint line a x + b y = cc across the view
          const pts: Pt[] = [];
          if (Math.abs(b) > 1e-9) {
            pts.push([-1, (cc + a) / b], [12, (cc - 12 * a) / b]);
          } else {
            pts.push([cc / a, -1], [cc / a, 9]);
          }
          return <line key={i} x1={sx(pts[0][0])} y1={sy(pts[0][1])} x2={sx(pts[1][0])} y2={sy(pts[1][1])} stroke="var(--muted)" strokeWidth="1" strokeDasharray="5 4" opacity="0.7" />;
        })}
        <polygon points={poly.map(d).join(' ')} fill={BLUE} fillOpacity="0.14" stroke={BLUE} strokeWidth="2" />
        {/* level line of the objective through the current vertex */}
        <line
          x1={sx(cur[0] - 12 * levelDir[0])} y1={sy(cur[1] - 12 * levelDir[1])}
          x2={sx(cur[0] + 12 * levelDir[0])} y2={sy(cur[1] + 12 * levelDir[1])}
          stroke={AMBER} strokeWidth="1.5" strokeDasharray="2 4"
        />
        <polyline points={path.slice(0, k + 1).map((i) => d(poly[i])).join(' ')} fill="none" stroke={GREEN} strokeWidth="4" strokeLinejoin="round" />
        {poly.map((p, i) => (
          <circle key={i} cx={sx(p[0])} cy={sy(p[1])} r="4.5" fill="var(--bg)" stroke={BLUE} strokeWidth="2" />
        ))}
        {path.slice(0, k + 1).map((i, j) => (
          <text key={j} x={sx(poly[i][0]) + 8} y={sy(poly[i][1]) - 8} fontSize="12" fill={GREEN} fontFamily={MONO}>{j}</text>
        ))}
        <circle cx={sx(cur[0])} cy={sy(cur[1])} r="7.5" fill={GREEN} />
        {/* objective arrow in the corner */}
        <g transform={`translate(${W1 - 90},50)`}>
          <line x1="0" y1="0" x2={c[0] * 44} y2={-c[1] * 44} stroke={AMBER} strokeWidth="3" />
          <circle cx={c[0] * 44} cy={-c[1] * 44} r="4" fill={AMBER} />
          <text x="-30" y="22" fontSize="12" fill={AMBER}>maximize c·x</text>
        </g>
        <text x={W1 - 12} y={sy(0) - 6} textAnchor="end" fontSize="12" fill="var(--muted)">x</text>
        <text x={sx(0) + 6} y={16} fontSize="12" fill="var(--muted)">y</text>
      </svg>
      <div style={S.stats} aria-live="polite">
        <span>move <span style={S.num}>{k}</span> of <span style={S.num}>{last}</span></span>
        <span>vertex <span style={S.num}>({cur[0].toFixed(2)}, {cur[1].toFixed(2)})</span></span>
        <span>objective <span style={S.num}>{val(cur).toFixed(2)}</span></span>
        <span style={{ color: done ? GREEN : 'var(--muted)' }}>{done ? (Math.abs(val(cur) - bestVal) < 1e-6 ? 'optimal: no neighbour is better' : 'stopped') : 'a neighbour is better, keep going'}</span>
      </div>
      <p style={S.cap}>
        The shaded polygon is every point that obeys all the constraints (dashed lines, plus x ≥ 0 and y ≥ 0). The amber dotted line joins the points that have the same objective as the green dot. The simplex method starts at the origin, looks at the two vertices next to it along the edges, jumps to the better one, and stops when neither neighbour improves the objective. In two dimensions that takes a handful of moves, and this picture is why the method feels so natural. The trouble is in many dimensions, where a polytope can have an astronomical number of vertices.
      </p>
    </div>
  );
}

/* ───────────── Tab 2: Klee–Minty cube, n = 3 ───────────── */

const EPS = 0.25;
/** Bits (b1,b2,b3) → point of the deformed cube. */
function kmPoint(b: number): [number, number, number] {
  const b1 = b & 1;
  const b2 = (b >> 1) & 1;
  const b3 = (b >> 2) & 1;
  const x1 = b1;
  const x2 = b2 ? 1 - EPS * x1 : EPS * x1;
  const x3 = b3 ? 1 - EPS * x2 : EPS * x2;
  return [x1, x2, x3];
}
const label = (b: number) => `${b & 1}${(b >> 1) & 1}${(b >> 2) & 1}`;
// Order 000, 100, 110, 010, 011, 111, 101, 001 with bit 0 = b1: indices below are b1 + 2·b2 + 4·b3.
const KM_PATH = [0b000, 0b001, 0b011, 0b010, 0b110, 0b111, 0b101, 0b100];
const KM_EDGES: [number, number][] = [];
for (let a = 0; a < 8; a++) for (let bit = 0; bit < 3; bit++) if (!((a >> bit) & 1)) KM_EDGES.push([a, a | (1 << bit)]);

function KleeMintyView({ preset }: { preset: ShowPreset }): ReactElement {
  const [step, setStep] = useState(0);
  // preset from a "see it" link: restart at the first corner and walk the twisted cube by itself
  useEffect(() => {
    if (!preset || preset.tab !== 'km') return;
    setStep(0); setPlay(!prefersReducedMotion());
  }, [preset]);
  const [yaw, setYaw] = useState(35);
  const [pitch, setPitch] = useState(25);
  const [play, setPlay] = useState(false);
  const [dim, setDim] = useState(10);
  const last = KM_PATH.length - 1;

  useEffect(() => {
    if (!play) return undefined;
    if (step >= last) {
      setPlay(false);
      return undefined;
    }
    const id = window.setTimeout(() => setStep((s) => Math.min(s + 1, last)), 900);
    return () => window.clearTimeout(id);
  }, [play, step, last]);

  const proj = (p: [number, number, number]): Pt => {
    const x = p[0] - 0.5;
    const y = p[1] - 0.5;
    const z = p[2] - 0.5;
    const ya = (yaw * Math.PI) / 180;
    const pa = (pitch * Math.PI) / 180;
    const rx = x * Math.cos(ya) - y * Math.sin(ya);
    const ry = x * Math.sin(ya) + y * Math.cos(ya);
    const u = rx;
    const v = z * Math.cos(pa) + ry * Math.sin(pa);
    return [280 + u * 230, 190 - v * 230];
  };
  const P = Array.from({ length: 8 }, (_, b) => proj(kmPoint(b)));
  const onPath = new Map<string, number>();
  KM_PATH.forEach((b, i) => {
    if (i > 0) onPath.set(`${Math.min(KM_PATH[i - 1], b)}-${Math.max(KM_PATH[i - 1], b)}`, i);
  });
  const curB = KM_PATH[Math.min(step, last)];
  const pivots = 2 ** dim - 1;

  return (
    <div>
      <Says
        see="A cube squashed out of shape on purpose. The walker is forced to visit every one of its corners before it reaches the best one."
        tryThis="Press Play and count the corners it visits. Then drag the number of dimensions up: the corners to visit double each time. Walking edges can be very slow."
      />
      <div style={S.row}>
        <button style={S.btn} onClick={() => setStep((s) => Math.min(s + 1, last))} disabled={step >= last}>Pivot (one step)</button>
        <button style={S.btn} onClick={() => setPlay((p) => !p)} aria-pressed={play} disabled={step >= last && !play}>{play ? 'Pause' : 'Play'}</button>
        <button style={S.btn} onClick={() => { setStep(0); setPlay(false); }} disabled={step === 0}>Reset</button>
        <label style={S.lbl}>Turn <input type="range" min={0} max={360} step={5} value={yaw} aria-label="Rotate the cube around the vertical axis" onChange={(e) => setYaw(Number(e.target.value))} /></label>
        <label style={S.lbl}>Tilt <input type="range" min={-60} max={80} step={5} value={pitch} aria-label="Tilt the cube" onChange={(e) => setPitch(Number(e.target.value))} /></label>
      </div>
      <svg
        viewBox="0 0 560 400" role="img"
        aria-label={`A deformed cube with 8 vertices, the Klee-Minty cube for n equal to 3. The objective is the height x3. The simplex method with Dantzig's rule starts at the vertex with all coordinates low and visits every one of the 8 vertices, going up one edge at a time, ending at the top vertex that was adjacent to the start. It has made ${step} of ${last} pivots.`}
        style={S.svg}
      >
        {KM_EDGES.map(([a, b]) => {
          const i = onPath.get(`${a}-${b}`);
          const used = i !== undefined && i <= step;
          return (
            <line
              key={`${a}-${b}`} x1={P[a][0]} y1={P[a][1]} x2={P[b][0]} y2={P[b][1]}
              stroke={used ? GREEN : i !== undefined ? AMBER : 'var(--line)'} strokeWidth={used ? 4 : i !== undefined ? 2 : 1.5}
              strokeDasharray={i !== undefined && !used ? '4 4' : undefined}
            />
          );
        })}
        {/* the shortcut: first vertex and optimum are adjacent */}
        {KM_PATH.map((b, i) => (
          <g key={b}>
            <circle cx={P[b][0]} cy={P[b][1]} r={b === curB ? 9 : 5.5} fill={b === curB ? GREEN : i < step ? GREEN : 'var(--bg)'} stroke={i === last ? PINK : GREEN} strokeWidth="2" />
            <text x={P[b][0] + 11} y={P[b][1] - 9} fontSize="12" fill="var(--muted)" fontFamily={MONO}>
              {i <= step ? `${i}` : ''} {label(b)}
            </text>
          </g>
        ))}
        <text x="12" y="22" fontSize="12" fill="var(--muted)">labels: step, then (low or high) in x1, x2, x3; 1 means high</text>
        <text x="12" y="390" fontSize="12" fill={PINK}>pink ring: the optimum (highest x3). Dotted amber: edges Dantzig’s rule is about to use.</text>
      </svg>
      <div style={S.stats} aria-live="polite">
        <span>pivots so far <span style={S.num}>{step}</span> of <span style={S.num}>{last}</span></span>
        <span>height x3 <span style={S.num}>{kmPoint(curB)[2].toFixed(4)}</span></span>
        <span>{step >= last ? 'optimum reached after visiting all 8 vertices' : 'not optimal yet'}</span>
      </div>
      <div style={S.row}>
        <label style={S.lbl}>
          Dimension n = <span style={S.num}>{dim}</span>
          <input type="range" min={2} max={40} value={dim} aria-label="Dimension n of the Klee-Minty cube" onChange={(e) => setDim(Number(e.target.value))} />
        </label>
      </div>
      <div style={S.cards}>
        <div style={{ ...S.card, borderColor: AMBER }}>
          <div style={S.cardH}>Pivots of Dantzig’s rule</div>
          <div style={S.cardV}>2^{dim} − 1 = {pivots.toLocaleString('en-US')}</div>
          <div style={S.cardS}>every vertex of the cube</div>
        </div>
        <div style={{ ...S.card, borderColor: GREEN }}>
          <div style={S.cardH}>Size of the problem</div>
          <div style={S.cardV}>{dim} variables, {2 * dim} constraints</div>
          <div style={S.cardS}>the input grows linearly</div>
        </div>
      </div>
      <p style={S.cap}>
        Klee and Minty (1972) squeezed an n-dimensional cube so that, with the textbook pivot rule of choosing the most promising direction, the simplex method crawls through all 2^n vertices before it reaches the optimum, although the optimum is a single edge away from the start. Here ε = 1/4 and the drawn order was checked to raise the objective x3 at every edge. The pivot rule is the culprit, not the polytope: other rules, and random ones, avoid this cube. But the polynomial Hirsch conjecture, now claimed false, was the hope that every polytope has short routes between its vertices, so that some clever rule could stay polynomial. The second 2026 manuscript says no: some polytopes have vertices that are superpolynomially far apart even along every walk on edges.
      </p>
    </div>
  );
}

/* ───────────── Tab 3: polynomial vs strongly polynomial ───────────── */

const CW = 760;
const CH = 360;
const PAD = { l: 62, r: 20, t: 16, b: 44 };
const B_MAX = 1024;

function BitsView({ preset }: { preset: ShowPreset }): ReactElement {
  const [n, setN] = useState(20);
  const [bits, setBits] = useState(64);
  // preset from a "see it" link: very long numbers (1024 bits each) at the same size of problem
  useEffect(() => {
    if (!preset || preset.tab !== 'bits') return;
    setN(20); setBits(1024);
  }, [preset]);
  const ipm = (b: number) => n ** 3.5 * b; // illustrative: ~ n^3.5 · L
  const flat = n ** 5; // illustrative strongly polynomial bound, independent of the bits
  const lo = 0;
  const hi = Math.log10(Math.max(ipm(B_MAX), flat)) + 0.2;
  const x = (b: number) => PAD.l + (b / B_MAX) * (CW - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - (Math.log10(v) - lo) / (hi - lo)) * (CH - PAD.t - PAD.b);
  const ipmPath = `M${x(1).toFixed(1)},${y(ipm(1)).toFixed(1)} L${x(B_MAX).toFixed(1)},${y(ipm(B_MAX)).toFixed(1)}`;
  const flatPath = `M${x(1).toFixed(1)},${y(flat).toFixed(1)} L${x(B_MAX).toFixed(1)},${y(flat).toFixed(1)}`;
  const cross = flat / n ** 3.5; // = n^1.5
  const ticks: number[] = [];
  for (let e = Math.ceil(lo); e <= Math.floor(hi); e++) ticks.push(e);
  const fmt = (v: number) => (v >= 1e6 ? v.toExponential(2).replace('e+', ' × 10^') : Math.round(v).toLocaleString('en-US'));
  return (
    <div>
      <Says
        see="Two lines for how many steps a recipe takes as the prices get longer. One climbs with the number of digits. The other stays flat."
        tryThis="Slide the digits per price up to the maximum. The climbing line goes past the flat one. The flat line is the kind of recipe Smale asked for."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          Variables and constraints n = <span style={S.num}>{n}</span>
          <input type="range" min={5} max={100} value={n} aria-label="Number of variables and constraints n" onChange={(e) => setN(Number(e.target.value))} />
        </label>
        <label style={S.lbl}>
          Bits per coefficient = <span style={S.num}>{bits}</span>
          <input type="range" min={1} max={B_MAX} value={bits} aria-label="Bits used to write each coefficient" onChange={(e) => setBits(Number(e.target.value))} />
        </label>
      </div>
      <svg
        viewBox={`0 0 ${CW} ${CH}`} role="img"
        aria-label={`Illustrative chart on a logarithmic scale of step counts against the number of bits per coefficient, from 1 to ${B_MAX}, for n equal to ${n}. An interior point style count, proportional to n to the 3.5 times the bits, rises with the bits. A strongly polynomial count is a flat line. For this n they cross at about ${Math.round(cross)} bits per coefficient.`}
        style={S.svg}
      >
        {ticks.map((e) => (
          <g key={e}>
            <line x1={PAD.l} x2={CW - PAD.r} y1={y(10 ** e)} y2={y(10 ** e)} stroke="var(--line)" />
            <text x={PAD.l - 6} y={y(10 ** e) + 4} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{`1e${e}`}</text>
          </g>
        ))}
        {[0, 256, 512, 768, 1024].map((b) => (
          <text key={b} x={x(Math.max(b, 1))} y={CH - 24} textAnchor="middle" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{b}</text>
        ))}
        <text x={(PAD.l + CW - PAD.r) / 2} y={CH - 6} textAnchor="middle" fontSize="12" fill="var(--muted)">bits per coefficient (size of the numbers)</text>
        <text x={14} y={CH / 2} fontSize="12" fill="var(--muted)" transform={`rotate(-90 14 ${CH / 2})`} textAnchor="middle">steps (illustrative)</text>
        <path d={ipmPath} fill="none" stroke={AMBER} strokeWidth="2.5" />
        <path d={flatPath} fill="none" stroke={GREEN} strokeWidth="2.5" />
        <line x1={x(bits)} x2={x(bits)} y1={PAD.t} y2={CH - PAD.b} stroke="var(--accent)" strokeDasharray="4 4" opacity="0.7" />
        <circle cx={x(bits)} cy={y(ipm(bits))} r="5" fill={AMBER} />
        <circle cx={x(bits)} cy={y(flat)} r="5" fill={GREEN} />
        <text x={CW - PAD.r - 4} y={y(ipm(B_MAX)) + 18} textAnchor="end" fontSize="12" fill={AMBER} fontFamily={MONO}>polynomial in the bits</text>
        <text x={CW - PAD.r - 4} y={y(flat) - 8} textAnchor="end" fontSize="12" fill={GREEN} fontFamily={MONO}>strongly polynomial</text>
      </svg>
      <ul style={S.legend} aria-live="polite">
        <li><span style={{ ...S.sw, background: AMBER }} aria-hidden="true" />interior point style, n^3.5 · bits: about <span style={S.num}>{fmt(ipm(bits))}</span> steps</li>
        <li><span style={{ ...S.sw, background: GREEN }} aria-hidden="true" />strongly polynomial style, a fixed n^5: about <span style={S.num}>{fmt(flat)}</span> steps, whatever the bits</li>
      </ul>
      <p style={S.cap}>
        Illustrative only, with all hidden constants set to 1 and invented exponents: the curve on the left is the usual shape of an interior-point bound (about n^3.5 times the bit length), and the flat line is what any strongly polynomial bound looks like, a polynomial in n alone. The 2026 manuscript’s actual degree is not drawn here. The point is the shape. A bound that grows with the bits is called polynomial, and it is polynomial in the length of the input. A strongly polynomial algorithm does the same number of arithmetic steps for every list of numbers of the same size, so writing the coefficients with a billion digits changes nothing about the step count (the numbers themselves must still stay short enough to handle, and the Lean statement checks that too). With these toy constants the lines cross at about {Math.round(cross)} bits per coefficient, and a flat line does not have to win in practice: it only wins in the limit, and Smale’s question was whether it exists at all.
      </p>
    </div>
  );
}

/* ───────────── Container ───────────── */
export default function LinearProgrammingViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('simplex');
  const [preset, setPreset] = useState<ShowPreset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['simplex', 'km', 'bits'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['simplex', 'Simplex walks the polygon'], ['km', 'Klee–Minty cube'], ['bits', 'Polynomial vs strongly polynomial']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of linear programming and the simplex method">
      <div role="tablist" style={S.tabs} aria-label="Views">
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'simplex' && <SimplexView preset={preset} />}
        {mode === 'km' && <KleeMintyView preset={preset} />}
        {mode === 'bits' && <BitsView preset={preset} />}
      </div>
    </section>
  );
}

const S: Record<string, CSSProperties> = {
  box: { width: '100%', maxWidth: 1000, margin: '1.5rem auto', padding: '1rem', background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 'var(--radius)', boxSizing: 'border-box', color: 'var(--text)' },
  tabs: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 },
  tab: { background: 'var(--bg-3)', color: 'var(--muted)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 999, padding: '6px 14px', cursor: 'pointer', fontSize: 14 },
  tabOn: { color: '#0e1116', background: 'var(--accent)', borderColor: 'var(--accent)', fontWeight: 600 },
  row: { display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 },
  lbl: { display: 'inline-flex', gap: 8, alignItems: 'center', fontSize: 14, color: 'var(--text)', flexWrap: 'wrap' },
  stats: { display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 14, color: 'var(--muted)', margin: '8px 0' },
  num: { color: 'var(--accent)', fontFamily: 'var(--mono)' },
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
  btn: { background: 'var(--bg-3)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer', fontSize: 14 },
  btnOn: { borderColor: 'var(--accent)', color: 'var(--accent)' },
  svg: { width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 },
  cards: { display: 'flex', gap: 12, flexWrap: 'wrap', margin: '0 0 10px' },
  card: { flex: '1 1 200px', background: 'var(--bg-3)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '8px 12px' },
  cardH: { fontSize: 13, color: 'var(--muted)' },
  cardV: { fontSize: 20, fontFamily: 'var(--mono)', color: 'var(--text)' },
  cardS: { fontSize: 12.5, color: 'var(--muted)' },
  legend: { listStyle: 'none', padding: 0, margin: '10px 0 0', display: 'grid', gap: 4, fontSize: 14 },
  sw: { display: 'inline-block', width: 12, height: 12, borderRadius: 2, marginRight: 8 },
};
