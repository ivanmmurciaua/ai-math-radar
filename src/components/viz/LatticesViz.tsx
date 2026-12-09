import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'cvp' | 'lwe' | 'galactic';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const PINK = '#f472b6';
const AMBER = '#f59e0b';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';

type V2 = [number, number];

/* ───────────── Mode 1: lattice and the closest vector ───────────── */
const W = 560;
const H = 400;
const SC = 64; // pixels per unit
const CX = W / 2;
const CY = H / 2;
const toPx = (p: V2): V2 => [CX + p[0] * SC, CY - p[1] * SC];
const fromPx = (x: number, y: number): V2 => [(x - CX) / SC, (CY - y) / SC];

interface Shape { theta: number; l1: number; l2: number; ang: number }

function goodBasis(s: Shape): [V2, V2] {
  const b1: V2 = [s.l1 * Math.cos(s.theta), s.l1 * Math.sin(s.theta)];
  const b2: V2 = [s.l2 * Math.cos(s.theta + s.ang), s.l2 * Math.sin(s.theta + s.ang)];
  return [b1, b2];
}

/** Babai rounding: write t in the basis, round each coefficient, map back. */
function babai(b1: V2, b2: V2, t: V2): { pt: V2; coef: [number, number] } {
  const det = b1[0] * b2[1] - b1[1] * b2[0];
  const c1 = (t[0] * b2[1] - t[1] * b2[0]) / det;
  const c2 = (b1[0] * t[1] - b1[1] * t[0]) / det;
  const r1 = Math.round(c1);
  const r2 = Math.round(c2);
  return { pt: [r1 * b1[0] + r2 * b2[0], r1 * b1[1] + r2 * b2[1]], coef: [r1, r2] };
}

const dist = (a: V2, b: V2) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Exact closest lattice point by searching around the Babai point in the good basis. */
function closest(b1: V2, b2: V2, t: V2): V2 {
  const base = babai(b1, b2, t).coef;
  let best: V2 = [0, 0];
  let bd = Infinity;
  for (let i = -4; i <= 4; i++) {
    for (let j = -4; j <= 4; j++) {
      const a = base[0] + i;
      const c = base[1] + j;
      const p: V2 = [a * b1[0] + c * b2[0], a * b1[1] + c * b2[1]];
      const d = dist(p, t);
      if (d < bd) { bd = d; best = p; }
    }
  }
  return best;
}

function Arrow({ from, to, color, dashed, label }: { from: V2; to: V2; color: string; dashed?: boolean; label: string }) {
  const a = toPx(from);
  const b = toPx(to);
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const hx = 9;
  const p1: V2 = [b[0] - hx * Math.cos(ang - 0.4), b[1] - hx * Math.sin(ang - 0.4)];
  const p2: V2 = [b[0] - hx * Math.cos(ang + 0.4), b[1] - hx * Math.sin(ang + 0.4)];
  return (
    <g stroke={color} fill={color} strokeWidth={2.2}>
      <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} strokeDasharray={dashed ? '6 4' : undefined} />
      <polygon points={`${b[0]},${b[1]} ${p1[0]},${p1[1]} ${p2[0]},${p2[1]}`} stroke="none" />
      <text x={b[0] + 6} y={b[1] - 6} fontSize="12" stroke="none" fontFamily="var(--mono)">{label}</text>
    </g>
  );
}

function CvpView({ preset }: { preset: Preset }) {
  const [shape, setShape] = useState<Shape>({ theta: 0.3, l1: 1.0, l2: 0.9, ang: 1.5 });
  const [skew, setSkew] = useState(3);
  const [t, setT] = useState<V2>([1.35, 0.7]);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragging = useRef(false);

  // presets from a "see it" link: the good ruler (no skew), or a badly tilted one, on the starting lattice
  useEffect(() => {
    if (!preset || preset.tab !== 'cvp') return;
    setShape({ theta: 0.3, l1: 1.0, l2: 0.9, ang: 1.5 });
    setT([1.35, 0.7]);
    setSkew(preset.name === 'good' ? 0 : 5);
  }, [preset]);

  const [g1, g2] = useMemo(() => goodBasis(shape), [shape]);
  const v1: V2 = [g1[0] + skew * g2[0], g1[1] + skew * g2[1]];
  const v2: V2 = g2;

  const rg = babai(g1, g2, t).pt;
  const rb = babai(v1, v2, t).pt;
  const best = closest(g1, g2, t);
  const dG = dist(rg, t);
  const dB = dist(rb, t);
  const dO = dist(best, t);
  const eps = 1e-6;
  const goodOk = dist(rg, best) < eps;
  const badOk = dist(rb, best) < eps;

  const pts = useMemo(() => {
    const out: V2[] = [];
    for (let i = -14; i <= 14; i++) {
      for (let j = -14; j <= 14; j++) {
        const p: V2 = [i * g1[0] + j * g2[0], i * g1[1] + j * g2[1]];
        if (Math.abs(p[0]) < W / 2 / SC + 0.2 && Math.abs(p[1]) < H / 2 / SC + 0.2) out.push(p);
      }
    }
    return out;
  }, [g1, g2]);

  const moveTo = (e: ReactPointerEvent<SVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const y = ((e.clientY - r.top) / r.height) * H;
    const p = fromPx(x, y);
    setT([Math.max(-4, Math.min(4, p[0])), Math.max(-2.8, Math.min(2.8, p[1]))]);
  };
  const onKey = (e: ReactKeyboardEvent<SVGGElement>) => {
    const d = 0.1;
    const m: Record<string, V2> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] };
    const mv = m[e.key];
    if (!mv) return;
    e.preventDefault();
    setT((p) => [Math.max(-4, Math.min(4, p[0] + mv[0])), Math.max(-2.8, Math.min(2.8, p[1] + mv[1]))]);
  };

  const randomize = () => {
    setShape({
      theta: Math.random() * Math.PI,
      l1: 0.9 + Math.random() * 0.3,
      l2: 0.8 + Math.random() * 0.3,
      ang: (75 + Math.random() * 30) * (Math.PI / 180),
    });
    setT([(Math.random() - 0.5) * 6, (Math.random() - 0.5) * 4]);
  };

  const tp = toPx(t);
  const gp = toPx(rg);
  const bp = toPx(rb);
  const op = toPx(best);
  const o = toPx([0, 0]);
  const pa = toPx(v1);
  const pb = toPx(v2);
  const pc = toPx([v1[0] + v2[0], v1[1] + v2[1]]);

  return (
    <div>
      <Says
        see="A grid of dots with a target spot between them. The good ruler (short, straight arrows) and the bad ruler (long, tilted arrows) both try to find the dot nearest the target."
        tryThis="Drag the skew slider from 0 up to 5 and watch whether the bad ruler still picks the right dot. Notice the good ruler never misses."
      />
      <div style={S.row} role="group" aria-label="Lattice settings">
        <label style={S.lbl}>
          Bad basis skew m = <span style={S.num}>{skew}</span>
          <input type="range" min={0} max={5} step={1} value={skew} aria-label="Skew of the bad basis" onChange={(e) => setSkew(Number(e.target.value))} />
        </label>
        <button style={S.btn} onClick={randomize}>Random lattice and target</button>
        <button style={S.btn} onClick={() => { setShape({ theta: 0.3, l1: 1.0, l2: 0.9, ang: 1.5 }); setSkew(3); setT([1.35, 0.7]); }}>Reset</button>
      </div>
      <svg
        ref={svgRef} viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label="A two-dimensional lattice of points, a target point you can drag, and the points that Babai rounding returns using a good basis and using a bad basis."
        style={{ width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8, touchAction: 'none' }}
        onPointerMove={(e) => { if (dragging.current) moveTo(e); }}
        onPointerUp={() => { dragging.current = false; }}
        onPointerLeave={() => { dragging.current = false; }}
      >
        {/* bad-basis parallelepiped */}
        <polygon points={`${o[0]},${o[1]} ${pa[0]},${pa[1]} ${pc[0]},${pc[1]} ${pb[0]},${pb[1]}`} fill={PINK} opacity="0.1" stroke={PINK} strokeDasharray="4 4" strokeWidth={1} />
        {pts.map((p, i) => {
          const q = toPx(p);
          return <circle key={i} cx={q[0]} cy={q[1]} r={3.2} fill="var(--muted)" />;
        })}
        <Arrow from={[0, 0]} to={g1} color={BLUE} label="b1" />
        <Arrow from={[0, 0]} to={g2} color={BLUE} label="b2" />
        {skew > 0 && <Arrow from={[0, 0]} to={v1} color={PINK} dashed label="v1" />}
        <line x1={tp[0]} y1={tp[1]} x2={op[0]} y2={op[1]} stroke="var(--text)" strokeWidth={1} opacity="0.5" />
        <circle cx={op[0]} cy={op[1]} r={9} fill="none" stroke="var(--accent)" strokeWidth={2} />
        <circle cx={gp[0]} cy={gp[1]} r={6} fill="none" stroke={GREEN} strokeWidth={2.5} />
        <circle cx={bp[0]} cy={bp[1]} r={13} fill="none" stroke={PINK} strokeWidth={2.5} strokeDasharray="3 3" />
        <g
          tabIndex={0} role="slider" aria-label="Target point. Drag it or use the arrow keys."
          aria-valuetext={`x ${t[0].toFixed(2)}, y ${t[1].toFixed(2)}`}
          onKeyDown={onKey}
          onPointerDown={(e) => { dragging.current = true; (e.currentTarget as SVGGElement).setPointerCapture?.(e.pointerId); moveTo(e); }}
          style={{ cursor: 'grab', outline: 'none' }}
        >
          <circle cx={tp[0]} cy={tp[1]} r={18} fill="transparent" />
          <circle cx={tp[0]} cy={tp[1]} r={6} fill={AMBER} stroke="var(--bg)" strokeWidth={2} />
          <text x={tp[0] + 10} y={tp[1] + 16} fontSize="12" fill={AMBER} fontFamily="var(--mono)">target</text>
        </g>
        <g fontSize="12" fontFamily="var(--mono)">
          <circle cx={16} cy={18} r={5} fill="none" stroke={GREEN} strokeWidth={2} /><text x={28} y={22} fill="var(--text)">Babai, good basis (b1, b2)</text>
          <circle cx={16} cy={38} r={6} fill="none" stroke={PINK} strokeWidth={2} strokeDasharray="3 3" /><text x={28} y={42} fill="var(--text)">Babai, bad basis (v1, b2)</text>
          <circle cx={16} cy={58} r={6} fill="none" stroke="var(--accent)" strokeWidth={2} /><text x={28} y={62} fill="var(--text)">true closest lattice point</text>
        </g>
      </svg>
      <div style={S.stats} aria-live="polite" role="status">
        <span>Distance to target: closest <span style={S.num}>{dO.toFixed(2)}</span></span>
        <span style={{ color: goodOk ? GREEN : AMBER }}>good basis {dG.toFixed(2)} ({goodOk ? 'finds it' : 'misses it'})</span>
        <span style={{ color: badOk ? GREEN : PINK }}>bad basis {dB.toFixed(2)} ({badOk ? 'finds it' : 'misses it'})</span>
      </div>
      <p style={S.cap}>
        The grey dots are one lattice. The blue vectors b1, b2 are a good basis: short and nearly perpendicular. The pink vectors are another basis of exactly the same lattice, v1 = b1 + m·b2 and b2: long and nearly parallel. Babai rounding writes the target in the basis, rounds each coordinate to a whole number and returns that lattice point. With the good basis the rounding cell is a compact box around each point, so it usually lands on the closest one. With the bad basis the cell (the pink dashed parallelogram) is a long thin sliver, and the answer can be far off. Drag the target or press the arrow keys. This is the intuition behind lattice cryptography: the public key is a bad basis, which does not help to solve the closest vector problem, and the secret key is a good one. Real instances live in hundreds of dimensions, not two, and in higher dimensions even a good basis only gives an approximation.
      </p>
    </div>
  );
}

/* ───────────── Mode 2: learning with errors ───────────── */
const NN = 4;
const MM = 6;
const Q = 97;
const mod = (a: number) => ((a % Q) + Q) % Q;
const centered = (a: number) => { const r = mod(a); return r > Q / 2 ? r - Q : r; };

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function modInv(a: number): number {
  let r = 1;
  let b = mod(a);
  let e = Q - 2; // Q is prime
  while (e > 0) {
    if (e & 1) r = (r * b) % Q;
    b = (b * b) % Q;
    e >>= 1;
  }
  return r;
}

/** Solve A x = b mod Q for a square system by Gaussian elimination. Null if singular. */
function solveMod(A: number[][], b: number[]): number[] | null {
  const n = A.length;
  const M = A.map((row, i) => [...row.map(mod), mod(b[i])]);
  for (let c = 0; c < n; c++) {
    let p = -1;
    for (let r = c; r < n; r++) if (M[r][c] !== 0) { p = r; break; }
    if (p < 0) return null;
    [M[c], M[p]] = [M[p], M[c]];
    const inv = modInv(M[c][c]);
    M[c] = M[c].map((v) => (v * inv) % Q);
    for (let r = 0; r < n; r++) {
      if (r === c || M[r][c] === 0) continue;
      const f = M[r][c];
      M[r] = M[r].map((v, k) => mod(v - f * M[c][k]));
    }
  }
  return M.map((row) => row[n]);
}

interface Inst { A: number[][]; s: number[]; z: number[] }

function makeInstance(seed: number): Inst {
  const rnd = mulberry32(seed);
  for (let tries = 0; tries < 200; tries++) {
    const A = Array.from({ length: MM }, () => Array.from({ length: NN }, () => Math.floor(rnd() * Q)));
    const s = Array.from({ length: NN }, () => Math.floor(rnd() * Q));
    if (!solveMod(A.slice(0, NN), [0, 0, 0, 1])) continue;
    const z = Array.from({ length: MM }, () => {
      const u = Math.max(rnd(), 1e-9);
      const v = rnd();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    });
    return { A, s, z };
  }
  // fallback, never reached in practice
  return { A: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1], [1, 1, 0, 0], [0, 1, 1, 0]], s: [1, 2, 3, 4], z: [0, 0, 0, 0, 0, 0] };
}

function LweView({ preset }: { preset: Preset }) {
  const [seed, setSeed] = useState(2005);
  const [sigma, setSigma] = useState(1.2);
  // presets from a "see it" link: no noise at all, or the starting amount of noise
  useEffect(() => {
    if (!preset || preset.tab !== 'lwe') return;
    setSeed(2005);
    setSigma(preset.name === 'noiseless' ? 0 : 1.2);
  }, [preset]);
  const inst = useMemo(() => makeInstance(seed), [seed]);

  const e = inst.z.map((z) => Math.round(sigma * z));
  const b = inst.A.map((row, i) => mod(row.reduce((acc, a, k) => acc + a * inst.s[k], 0) + e[i]));
  const sHat = solveMod(inst.A.slice(0, NN), b.slice(0, NN));
  const recovered = sHat !== null && sHat.every((v, k) => v === inst.s[k]);
  const resid = sHat ? inst.A.slice(NN).map((row, i) => centered(b[NN + i] - row.reduce((acc, a, k) => acc + a * (sHat[k] ?? 0), 0))) : [];
  const diff = sHat ? sHat.map((v, k) => centered(v - inst.s[k])) : [];
  const noiseless = e.every((v) => v === 0);

  return (
    <div>
      <Says
        see="A table of equations whose answers were nudged by tiny random errors. A solver tries to work out the hidden secret numbers from them."
        tryThis="Set the noise to 0 and see the secret recovered at once. Then raise it a little and notice the solver no longer finds the secret."
      />
      <div style={S.row} role="group" aria-label="LWE settings">
        <label style={S.lbl}>
          Noise level σ = <span style={S.num}>{sigma.toFixed(1)}</span>
          <input type="range" min={0} max={3} step={0.1} value={sigma} aria-label="Noise level sigma" onChange={(ev) => setSigma(Number(ev.target.value))} />
        </label>
        <button style={S.btn} onClick={() => setSeed((x) => x + 1)}>New instance</button>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={S.table} aria-label="Learning with errors instance with 6 equations modulo 97">
          <thead>
            <tr>
              <th style={S.th} scope="col">equation</th>
              <th style={S.th} scope="col" colSpan={NN}>row of A (public)</th>
              <th style={S.th} scope="col">b = A·s + e mod 97 (public)</th>
              <th style={S.th} scope="col">error e (hidden)</th>
            </tr>
          </thead>
          <tbody>
            {inst.A.map((row, i) => (
              <tr key={i}>
                <td style={S.td}>{i + 1}</td>
                {row.map((a, k) => <td key={k} style={S.td}>{a}</td>)}
                <td style={{ ...S.td, color: 'var(--accent)' }}>{b[i]}</td>
                <td style={{ ...S.td, color: e[i] === 0 ? 'var(--muted)' : PINK }}>{e[i] > 0 ? `+${e[i]}` : e[i]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ ...S.stats, flexDirection: 'column', gap: 6 }} aria-live="polite" role="status">
        <span>Secret s (what the attacker wants): <span style={S.num}>({inst.s.join(', ')})</span></span>
        <span>
          Gaussian elimination on equations 1 to 4 gives s′ = <span style={{ color: recovered ? GREEN : PINK, fontFamily: 'var(--mono)' }}>({sHat ? sHat.join(', ') : 'singular'})</span>
          {recovered ? (noiseless ? ': exactly s. With no noise the system is just linear algebra, and it is solved at once.' : ': equals s, because the noise on those four equations happened to be zero.') : ': not s.'}
        </span>
        {!recovered && sHat && (
          <span>
            The errors were multiplied by the inverse of A, so s′ − s = ({diff.join(', ')}) mod 97 looks random. Check on equations 5 and 6: b − A·s′ = ({resid.join(', ')}), which is far from small, so the attacker can see that s′ is wrong, but not how to fix it.
          </span>
        )}
      </div>
      <p style={S.cap}>
        A tiny instance: n = 4 unknowns, q = 97, six equations. Without the error column this is a linear system modulo 97 and Gaussian elimination solves it. With even small errors, elimination mixes them with the rows of A and the answer is garbage. To find s the attacker must find the error vector too, which is a closest vector problem in the lattice generated by the rows of A and the multiples of q. Here a brute-force search over 97⁴ ≈ 88 million secrets is feasible; the real ML-KEM has secret dimension 256·k with k = 2, 3 or 4 (so 512, 768 or 1024 unknowns) and modulus q = 3329, and the errors are small. Move the slider to 0 to see the noiseless case, and note that when σ is small the rounded errors are often all zero.
      </p>
    </div>
  );
}

/* ───────────── Mode 3: how galactic is galactic? ───────────── */
const LOG_N = 8; // n = 256
const RANKS = [2, 3, 4];
const X0 = 70;
const X1 = 540;
const MAXE = 8; // axis spans 10^0 to 10^8 bits

function fmtBits(x: number): string {
  if (x < 10000) return `2^${x < 10 ? x.toFixed(1) : Math.round(x)}`;
  const e = Math.floor(Math.log10(x));
  const m = x / Math.pow(10, e);
  return `2^(${m.toFixed(1)}·10^${e})`;
}

function GalacticView({ preset }: { preset: Preset }) {
  const [logc, setLogc] = useState(0); // c = 10^logc
  // presets from a "see it" link: the plain constant, or a very generous tiny one
  useEffect(() => {
    if (!preset || preset.tab !== 'galactic') return;
    setLogc(preset.name === 'tiny-constant' ? -4 : 0);
  }, [preset]);
  const c = Math.pow(10, logc);
  const rows = RANKS.map((k) => {
    const bits = c * Math.pow(k, 8) * LOG_N * LOG_N;
    return { k, bits, ratio: Math.pow(k, 8) };
  });
  const xOf = (bits: number) => X0 + (Math.log10(Math.max(bits, 1)) / MAXE) * (X1 - X0);
  const ticks = [0, 2, 4, 6, 8];

  return (
    <div>
      <Says
        see="Bars showing how many steps the 2026 quantum recipe would need for different sizes of lock. The numbers are written in bits, so each extra bit doubles the count."
        tryThis="Slide the constant down to its smallest value and read the bars again. Notice that even then the recipe stays far too big to run on any real machine."
      />
      <div style={S.row} role="group" aria-label="Constant c">
        <label style={S.lbl}>
          Illustrative constant c = <span style={S.num}>{c < 0.01 ? c.toExponential(1) : c.toFixed(c < 1 ? 3 : 1)}</span>
          <input type="range" min={-4} max={1} step={0.05} value={logc} aria-label="Illustrative value of the constant c, on a log scale" onChange={(ev) => setLogc(Number(ev.target.value))} />
        </label>
        <span style={{ color: 'var(--muted)', fontSize: 13 }}>n = 256, so (log₂ n)² = 64</span>
      </div>
      <svg
        viewBox="0 0 560 270" role="img"
        aria-label="Horizontal bars showing log base 2 of the running time 2 to the power c times k to the 8 times (log2 n) squared for ranks 2, 3 and 4, on a log axis, next to a band marking 128 to 256 bits of classical security."
        style={{ width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 }}
      >
        <rect x={xOf(128)} y={20} width={xOf(256) - xOf(128)} height={190} fill={GREEN} opacity="0.2" />
        <text x={xOf(256) + 6} y={22} fontSize="11" fill={GREEN} fontFamily="var(--mono)" textAnchor="start">← security targets: 128 to 256 bits</text>
        {ticks.map((t) => {
          const x = X0 + (t / MAXE) * (X1 - X0);
          return (
            <g key={t}>
              <line x1={x} y1={20} x2={x} y2={210} stroke="var(--line)" />
              <text x={x} y={228} fontSize="11" textAnchor="middle" fill="var(--muted)" fontFamily="var(--mono)">{t === 0 ? '1' : `10^${t}`}</text>
            </g>
          );
        })}
        <text x={(X0 + X1) / 2} y={252} fontSize="12" textAnchor="middle" fill="var(--muted)" fontFamily="var(--mono)">exponent of the running time: log₂(time) in bits, log scale</text>
        {rows.map((r, i) => {
          const y = 36 + i * 60;
          const w = Math.max(2, xOf(r.bits) - X0);
          const col = r.bits < 128 ? AMBER : r.bits < 256 ? BLUE : PINK;
          return (
            <g key={r.k}>
              <text x={X0 - 8} y={y + 20} fontSize="13" textAnchor="end" fill="var(--text)" fontFamily="var(--mono)">k = {r.k}</text>
              <rect x={X0} y={y} width={w} height={28} rx={4} fill={col} opacity="0.85" />
              {w > 200
                ? <text x={X0 + w - 8} y={y + 19} fontSize="12" textAnchor="end" fill="#0e1116" fontFamily="var(--mono)">time {fmtBits(r.bits)}</text>
                : <text x={X0 + w + 6} y={y + 19} fontSize="12" fill="var(--text)" fontFamily="var(--mono)">time {fmtBits(r.bits)}</text>}
            </g>
          );
        })}
      </svg>
      <div style={{ ...S.stats, flexDirection: 'column', gap: 4 }} aria-live="polite" role="status">
        {rows.map((r) => (
          <span key={r.k}>
            k = {r.k}: running time <span style={S.num}>{fmtBits(r.bits)}</span>, an exponent of {Math.round(r.bits).toLocaleString('en-US')} bits, which is {r.bits < 128 ? 'below the 128-bit level (it would matter, if the asymptotic bound held at n = 256)' : r.bits < 256 ? 'inside the 128 to 256-bit range' : 'beyond 256 bits: slower than the generic attacks the standards are designed against'}.
          </span>
        ))}
        <span>The factor k⁸ is 256 for k = 2, 6561 for k = 3 and 65536 for k = 4: going from rank 2 to rank 4 multiplies the exponent by 256, not by 2.</span>
      </div>
      <p style={S.cap}>
        Illustrative only. The Lean statement says that some natural-number constant c exists; the README does not give its value, and this slider is a free parameter, not a measurement. The bound 2^(c·k⁸·(log₂ n)²) is quasi-polynomial in n for fixed rank k, but the rank sits in the exponent to the eighth power, so rank 4 is 256 times worse in the exponent than rank 2. Even with a c as small as 10⁻⁴, rank 4 at n = 256 gives an exponent of about 420 bits, beyond every security target; and the theorem is asymptotic: it holds for large powers of two n and for the moduli and rank ranges stated there, not for a specific pair (n = 256, k). Plugging in n = 256 here extrapolates the formula. The point of the plot is the shape: this kind of bound says something about the asymptotic structure of the problem, not about the cost of attacking ML-KEM-512, 768 or 1024.
      </p>
    </div>
  );
}

/* ───────────── Container ───────────── */
export default function LatticesViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('cvp');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['cvp', 'lwe', 'galactic'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['cvp', 'Lattice and the closest vector'], ['lwe', 'Learning with errors'], ['galactic', 'How galactic is galactic?']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of lattice cryptography">
      <div role="tablist" style={S.tabs}>
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'cvp' && <CvpView preset={preset} />}
        {mode === 'lwe' && <LweView preset={preset} />}
        {mode === 'galactic' && <GalacticView preset={preset} />}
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
  table: { borderCollapse: 'collapse', fontFamily: 'var(--mono)', fontSize: 13, width: '100%', maxWidth: 560 },
  th: { textAlign: 'center', color: 'var(--muted)', fontWeight: 400, padding: '4px 8px', borderBottom: '1px solid var(--line)', fontSize: 12 },
  td: { textAlign: 'center', padding: '3px 8px', borderBottom: '1px solid var(--line)' },
};
