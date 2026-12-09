import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'real' | 'field' | 'cost';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const MONO = 'var(--mono)';
const AMBER = '#f59e0b';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';
const PINK = '#f472b6';
const GREY = '#64748b';

/* ───────────── Tab 1: the curve over the reals ───────────── */

const XMIN = -3;
const XMAX = 5;
const YMAX = 3;
const RW = 640;
const RH = 480;
const SX = RW / (XMAX - XMIN);
const SY = RH / (2 * YMAX);
const px = (x: number): number => (x - XMIN) * SX;
const py = (y: number): number => (YMAX - y) * SY;

function fx(a: number, b: number, x: number): number {
  return x * x * x + a * x + b;
}

/** Path data for the real curve y^2 = x^3 + a x + b inside the viewport. */
function curvePaths(a: number, b: number): string[] {
  const step = 0.005;
  const out: string[] = [];
  let up: string[] = [];
  let lo: string[] = [];
  const flush = (closed: boolean) => {
    if (up.length > 1) {
      const lower = [...lo].reverse();
      out.push(`M${up.join('L')}${closed ? 'L' : 'M'}${lower.join('L')}${closed ? 'Z' : ''}`);
    }
    up = [];
    lo = [];
  };
  let prevOk = false;
  for (let x = XMIN; x <= XMAX + 1e-9; x += step) {
    const f = fx(a, b, x);
    if (f >= 0) {
      const y = Math.sqrt(f);
      up.push(`${px(x).toFixed(1)},${py(y).toFixed(1)}`);
      lo.push(`${px(x).toFixed(1)},${py(-y).toFixed(1)}`);
      prevOk = true;
    } else if (prevOk) {
      flush(true);
      prevOk = false;
    }
  }
  flush(false);
  return out;
}

interface Pt {
  x: number;
  y: number;
}
type Res = { kind: 'inf' } | { kind: 'pt'; p: Pt; third: Pt; lambda: number };

function addReal(a: number, P: Pt, Q: Pt): Res {
  const same = Math.abs(P.x - Q.x) < 1e-9;
  if (same && (Math.abs(P.y + Q.y) < 1e-9 || Math.abs(P.y) < 1e-9)) return { kind: 'inf' };
  const lambda = same ? (3 * P.x * P.x + a) / (2 * P.y) : (Q.y - P.y) / (Q.x - P.x);
  const x3 = lambda * lambda - P.x - Q.x;
  const y3 = lambda * (P.x - x3) - P.y;
  return { kind: 'pt', p: { x: x3, y: y3 }, third: { x: x3, y: -y3 }, lambda };
}

function RealView({ preset }: { preset: Preset }): ReactElement {
  const [a, setA] = useState(-2);
  const [b, setB] = useState(1);
  const [xp, setXp] = useState(-1.4);
  const [xq, setXq] = useState(1.8);
  const [sp, setSp] = useState(1);
  const [sq, setSq] = useState(-1);
  const [next, setNext] = useState<'P' | 'Q'>('P');
  const [msg, setMsg] = useState('');
  const svgRef = useRef<SVGSVGElement | null>(null);

  // presets from a "see it" link: a chord through two points, or the tangent at one point
  useEffect(() => {
    if (!preset || preset.tab !== 'real') return;
    setA(-2); setB(1); setMsg(''); setNext('P');
    setXp(-1.4); setSp(1);
    if (preset.name === 'tangent') { setXq(-1.4); setSq(1); } else { setXq(1.8); setSq(-1); }
  }, [preset]);

  const disc = 4 * a * a * a + 27 * b * b;
  const singular = Math.abs(disc) < 0.05;
  const paths = useMemo(() => (singular ? [] : curvePaths(a, b)), [a, b, singular]);

  const pointAt = (x: number, s: number): Pt | null => {
    const f = fx(a, b, x);
    return f >= 0 ? { x, y: s * Math.sqrt(f) } : null;
  };
  const P = pointAt(xp, sp);
  const Q = pointAt(xq, sq);
  const res: Res | null = !singular && P && Q ? addReal(a, P, Q) : null;
  const tangent = !!P && !!Q && Math.abs(xp - xq) < 1e-9 && sp === sq;

  const onClick = (e: MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg || singular) return;
    const r = svg.getBoundingClientRect();
    const x = XMIN + ((e.clientX - r.left) / r.width) * (XMAX - XMIN);
    const y = YMAX - ((e.clientY - r.top) / r.height) * 2 * YMAX;
    if (fx(a, b, x) < 0) {
      setMsg('No curve point above that x. Click closer to the curve.');
      return;
    }
    setMsg('');
    const s = y >= 0 ? 1 : -1;
    if (next === 'P') {
      setXp(Math.round(x * 100) / 100);
      setSp(s);
      setNext('Q');
    } else {
      setXq(Math.round(x * 100) / 100);
      setSq(s);
      setNext('P');
    }
  };

  // Line through P and Q (or tangent) clipped to the viewport.
  let lineEl: ReactElement | null = null;
  if (res && P && Q) {
    if (res.kind === 'inf') {
      lineEl = <line x1={px(P.x)} x2={px(P.x)} y1={0} y2={RH} stroke={BLUE} strokeWidth="1.5" strokeDasharray="6 4" />;
    } else {
      const m = res.lambda;
      const yAt = (x: number) => P.y + m * (x - P.x);
      lineEl = <line x1={px(XMIN)} y1={py(yAt(XMIN))} x2={px(XMAX)} y2={py(yAt(XMAX))} stroke={BLUE} strokeWidth="1.5" strokeDasharray="6 4" />;
    }
  }
  const f2 = (v: number) => v.toFixed(3);

  return (
    <div>
      <Says
        see="A smooth curve with two coloured dots, P and Q, and a dashed line through them. The line hits the curve a third time, and the green dot is where the 'adding' ends up."
        tryThis="Drag the x(P) slider and watch the green dot move. Then press 'Q = P (tangent)' to see what happens when both dots sit on the same spot."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          a = <span style={S.num}>{a.toFixed(1)}</span>
          <input type="range" min={-4} max={2} step={0.1} value={a} aria-label="Curve coefficient a" onChange={(e) => setA(Number(e.target.value))} />
        </label>
        <label style={S.lbl}>
          b = <span style={S.num}>{b.toFixed(1)}</span>
          <input type="range" min={-2} max={4} step={0.1} value={b} aria-label="Curve coefficient b" onChange={(e) => setB(Number(e.target.value))} />
        </label>
        <span style={{ fontSize: 13, color: singular ? PINK : 'var(--muted)', fontFamily: MONO }}>
          4a³ + 27b² = {disc.toFixed(2)} {singular ? '(about 0: singular, not a valid curve)' : ''}
        </span>
      </div>
      <div style={S.row}>
        <label style={S.lbl}>
          x(P) = <span style={S.num}>{xp.toFixed(2)}</span>
          <input type="range" min={XMIN} max={XMAX} step={0.01} value={xp} aria-label="x coordinate of P" onChange={(e) => setXp(Number(e.target.value))} />
        </label>
        <button style={S.btn} onClick={() => setSp(-sp)} aria-label="Flip the sign of y for P">P above/below</button>
        <label style={S.lbl}>
          x(Q) = <span style={S.num}>{xq.toFixed(2)}</span>
          <input type="range" min={XMIN} max={XMAX} step={0.01} value={xq} aria-label="x coordinate of Q" onChange={(e) => setXq(Number(e.target.value))} />
        </label>
        <button style={S.btn} onClick={() => setSq(-sq)} aria-label="Flip the sign of y for Q">Q above/below</button>
        <button style={S.btn} onClick={() => { setXq(xp); setSq(sp); }}>Q = P (tangent)</button>
      </div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${RW} ${RH}`}
        role="img"
        aria-label="Plot of the real elliptic curve y squared equals x cubed plus a x plus b, with points P and Q and the chord through them meeting the curve at a third point, whose reflection is P plus Q."
        style={{ ...S.svg, cursor: singular ? 'not-allowed' : 'crosshair' }}
        onClick={onClick}
      >
        <line x1={px(0)} x2={px(0)} y1={0} y2={RH} stroke="var(--line)" />
        <line x1={0} x2={RW} y1={py(0)} y2={py(0)} stroke="var(--line)" />
        {paths.map((d, i) => (
          <path key={i} d={d} fill="none" stroke={AMBER} strokeWidth="2.5" strokeLinejoin="round" />
        ))}
        {lineEl}
        {res && res.kind === 'pt' && (
          <>
            <line x1={px(res.p.x)} x2={px(res.p.x)} y1={py(res.p.y)} y2={py(res.third.y)} stroke={GREY} strokeDasharray="2 3" />
            <circle cx={px(res.third.x)} cy={py(res.third.y)} r={5} fill="none" stroke={GREY} strokeWidth="2" />
            <circle cx={px(res.p.x)} cy={py(res.p.y)} r={7} fill={GREEN} />
            <text x={px(res.p.x) + 10} y={py(res.p.y) - 8} fill={GREEN} fontSize="14" fontFamily={MONO}>P+Q</text>
          </>
        )}
        {P && !singular && (
          <>
            <circle cx={px(P.x)} cy={py(P.y)} r={6} fill={PINK} />
            <text x={px(P.x) + 9} y={py(P.y) - 8} fill={PINK} fontSize="14" fontFamily={MONO}>P</text>
          </>
        )}
        {Q && !tangent && !singular && (
          <>
            <circle cx={px(Q.x)} cy={py(Q.y)} r={6} fill={BLUE} />
            <text x={px(Q.x) + 9} y={py(Q.y) - 8} fill={BLUE} fontSize="14" fontFamily={MONO}>Q</text>
          </>
        )}
      </svg>
      <div style={S.detail} aria-live="polite" role="status">
        {singular && <div>The discriminant is about zero, so the curve has a cusp or a node and is not an elliptic curve. Move a or b.</div>}
        {!singular && (!P || !Q) && <div>One of the points has no curve above its x. Move the x slider to a place where the curve exists.</div>}
        {res && res.kind === 'inf' && (
          <div>P and Q are on the same vertical line, so the chord never meets the curve again. The sum is the point at infinity O, the zero of the group: Q = −P.</div>
        )}
        {res && res.kind === 'pt' && P && Q && (
          <div>
            {tangent ? 'Tangent at P' : 'Chord through P and Q'} has slope <span style={S.num}>{f2(res.lambda)}</span> and meets the curve at a third point (hollow grey) <span style={S.num}>({f2(res.third.x)}, {f2(res.third.y)})</span>.
            Reflect it in the x-axis to get <span style={S.num}>P + Q = ({f2(res.p.x)}, {f2(res.p.y)})</span> (green).
          </div>
        )}
        {msg && <div style={{ color: PINK }}>{msg}</div>}
      </div>
      <p style={S.cap}>
        Click the plot to place {next === 'P' ? 'P' : 'Q'} next (clicks alternate between P and Q), or use the sliders. The rule: draw the line through P and Q, find the third place it meets the curve, and reflect that point in the x-axis. If P = Q, the line is the tangent. This picture is only the intuition: cryptography uses the same formulas with coordinates in a finite field, where there is no smooth curve to see (next tab).
      </p>
    </div>
  );
}

/* ───────────── Tab 2: the curve over a small field ───────────── */

type FP = { x: number; y: number } | null; // null is the point at infinity O

const PRIMES = [31, 97, 211, 523];

function powmod(base: number, e: number, p: number): number {
  let r = 1;
  let b = ((base % p) + p) % p;
  let k = e;
  while (k > 0) {
    if (k & 1) r = (r * b) % p;
    b = (b * b) % p;
    k >>= 1;
  }
  return r;
}
const inv = (v: number, p: number): number => powmod(v, p - 2, p);
const md = (v: number, p: number): number => ((v % p) + p) % p;

function addFp(P: FP, Q: FP, p: number): FP {
  if (!P) return Q;
  if (!Q) return P;
  if (P.x === Q.x && md(P.y + Q.y, p) === 0) return null;
  let lam: number;
  if (P.x === Q.x) lam = md(3 * P.x * P.x * inv(2 * P.y, p), p);
  else lam = md((Q.y - P.y) * inv(Q.x - P.x, p), p);
  const x3 = md(lam * lam - P.x - Q.x, p);
  const y3 = md(lam * (P.x - x3) - P.y, p);
  return { x: x3, y: y3 };
}
const negFp = (P: FP, p: number): FP => (P ? { x: P.x, y: md(-P.y, p) } : null);
const keyOf = (P: FP): string => (P ? `${P.x},${P.y}` : 'O');

/** All affine points of y^2 = x^3 + 7 over F_p. */
function curvePoints(p: number): { x: number; y: number }[] {
  const sq = new Map<number, number[]>();
  for (let y = 0; y < p; y++) {
    const s = (y * y) % p;
    const arr = sq.get(s);
    if (arr) arr.push(y);
    else sq.set(s, [y]);
  }
  const pts: { x: number; y: number }[] = [];
  for (let x = 0; x < p; x++) {
    const rhs = (x * x * x + 7) % p;
    for (const y of sq.get(rhs) ?? []) pts.push({ x, y });
  }
  return pts;
}

/** Multiples G, 2G, ..., nG = O, where n is the order of G. */
function multiples(G: { x: number; y: number }, p: number): FP[] {
  const out: FP[] = [G];
  let cur: FP = G;
  for (let i = 0; i < 2000; i++) {
    cur = addFp(cur, G, p);
    out.push(cur);
    if (cur === null) break;
  }
  return out;
}

interface Bsgs {
  m: number;
  baby: number;
  giant: number;
  k: number | null;
}
function bsgs(Q: FP, G: { x: number; y: number }, n: number, p: number): Bsgs {
  const m = Math.ceil(Math.sqrt(n));
  const table = new Map<string, number>();
  let cur: FP = null;
  for (let j = 0; j < m; j++) {
    if (!table.has(keyOf(cur))) table.set(keyOf(cur), j);
    cur = addFp(cur, G, p);
  }
  const mG = cur; // m * G
  const step = negFp(mG, p);
  let r: FP = Q;
  for (let i = 0; i <= m; i++) {
    const j = table.get(keyOf(r));
    if (j !== undefined) {
      const k = (i * m + j) % n;
      return { m, baby: m, giant: i + 1, k };
    }
    r = addFp(r, step, p);
  }
  return { m, baby: m, giant: m + 1, k: null };
}

const FW = 520;

function FieldView({ preset }: { preset: Preset }): ReactElement {
  const [p, setP] = useState(97);
  const [gi, setGi] = useState(0);
  const [kSel, setKSel] = useState(23);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [playTick, setPlayTick] = useState(0);

  const pts = useMemo(() => curvePoints(p), [p]);
  // Prefer base points of large order, so that the subgroup is as big as possible.
  const choices = useMemo(() => {
    const scored = pts.map((pt, i) => ({ i, ord: multiples(pt, p).length }));
    const best = Math.max(...scored.map((s) => s.ord));
    return scored.filter((s) => s.ord === best).map((s) => s.i);
  }, [pts, p]);
  const gIndex = choices[gi % choices.length];
  const G = pts[gIndex];
  const mult = useMemo(() => multiples(G, p), [G, p]);
  const n = mult.length; // order of G, since the last entry is O
  const k = Math.min(Math.max(kSel, 1), n - 1);
  const Q = mult[k - 1];
  const bs = useMemo(() => bsgs(Q, G, n, p), [Q, G, n, p]);

  useEffect(() => {
    setT(0);
    setPlaying(false);
  }, [p, gIndex, k]);

  // presets from a "see it" link: a tiny field with a search running, or a bigger field that looks like noise
  useEffect(() => {
    if (!preset || preset.tab !== 'field') return;
    setGi(0);
    if (preset.name === 'big-field') { setP(523); setKSel(300); }
    else { setP(211); setKSel(60); setPlayTick((v) => v + 1); }
  }, [preset]);
  useEffect(() => {
    if (!playTick) return;
    setT(0);
    setPlaying(true);
  }, [playTick]);

  useEffect(() => {
    if (!playing) return undefined;
    const id = window.setInterval(() => {
      setT((v) => {
        if (v >= k) {
          setPlaying(false);
          return v;
        }
        return v + 1;
      });
    }, 140);
    return () => window.clearInterval(id);
  }, [playing, k]);

  const sc = (FW - 40) / p;
  const cx = (x: number) => 30 + x * sc;
  const cy = (y: number) => FW - 30 - y * sc;
  const dotR = Math.max(1.6, Math.min(4, sc * 0.45));

  const onClick = (e: MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const mx = ((e.clientX - r.left) / r.width) * FW;
    const my = ((e.clientY - r.top) / r.height) * FW;
    let bestI = -1;
    let bestD = Infinity;
    for (const c of choices) {
      const d = (cx(pts[c].x) - mx) ** 2 + (cy(pts[c].y) - my) ** 2;
      if (d < bestD) {
        bestD = d;
        bestI = c;
      }
    }
    const pos = choices.indexOf(bestI);
    if (pos >= 0) setGi(pos);
  };

  const found = t >= k;
  const cur: FP = t >= 1 ? mult[t - 1] : null;
  const trailStart = Math.max(1, t - 12);
  const trail: { x: number; y: number }[] = [];
  for (let j = trailStart; j <= t; j++) {
    const q = mult[j - 1];
    if (q) trail.push(q);
  }
  const kMax = n - 1;
  const secretBits = Math.log2(n);

  return (
    <div>
      <Says
        see="The same kind of curve on a tiny clock-style number system. The dots now look like random sprinkles, and the amber dots hop from place to place."
        tryThis="Press 'Brute-force search (play)' and watch the hops. Then pick a bigger field size and notice how the search needs many more hops to land on the pink ring."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          Field size p
          <select value={p} onChange={(e) => { setP(Number(e.target.value)); setGi(0); }} aria-label="Prime p of the field" style={S.btn}>
            {PRIMES.map((q) => <option key={q} value={q}>{q}</option>)}
          </select>
        </label>
        <button style={S.btn} onClick={() => setGi(gi + 1)}>Next base point G</button>
        <label style={S.lbl}>
          Secret k = <span style={S.num}>{k}</span>
          <input type="range" min={1} max={kMax} step={1} value={k} aria-label="Secret multiplier k" onChange={(e) => setKSel(Number(e.target.value))} />
        </label>
      </div>
      <div style={S.cards}>
        <div style={S.card}><div style={S.cardH}>Curve</div><div style={{ ...S.cardV, fontSize: 16 }}>y² = x³ + 7 mod {p}</div><div style={S.cardS}>{pts.length} affine points</div></div>
        <div style={S.card}><div style={S.cardH}>Base point G</div><div style={{ ...S.cardV, fontSize: 18 }}>({G.x}, {G.y})</div><div style={S.cardS}>order n = {n}, about {secretBits.toFixed(1)} bits</div></div>
        <div style={S.card}><div style={S.cardH}>Public point Q = kG</div><div style={{ ...S.cardV, fontSize: 18 }}>({Q ? Q.x : 'O'}, {Q ? Q.y : ''})</div><div style={S.cardS}>easy: about log₂ k = {Math.ceil(Math.log2(k + 1))} doublings and adds</div></div>
      </div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${FW} ${FW}`}
        role="img"
        aria-label={`Scatter plot of the ${pts.length} points of the curve y squared equals x cubed plus 7 over the integers mod ${p}. The points look random, with no visible curve. The multiples of the base point G hop from place to place.`}
        style={{ ...S.svg, maxWidth: 560, margin: '0 auto', cursor: 'pointer' }}
        onClick={onClick}
      >
        <rect x={30} y={30} width={FW - 60} height={FW - 60} fill="none" stroke="var(--line)" />
        {pts.map((pt, i) => (
          <circle key={i} cx={cx(pt.x)} cy={cy(pt.y)} r={dotR} fill={choices.includes(i) ? BLUE : GREY} opacity={choices.includes(i) ? 0.85 : 0.5} />
        ))}
        {trail.length > 1 && (
          <polyline points={trail.map((q) => `${cx(q.x)},${cy(q.y)}`).join(' ')} fill="none" stroke={AMBER} strokeWidth="1.2" opacity="0.7" />
        )}
        {trail.map((q, i) => (
          <circle key={i} cx={cx(q.x)} cy={cy(q.y)} r={dotR + 1.2} fill={AMBER} opacity={0.35 + (0.6 * i) / Math.max(1, trail.length)} />
        ))}
        <circle cx={cx(G.x)} cy={cy(G.y)} r={dotR + 4} fill="none" stroke={GREEN} strokeWidth="2" />
        {Q && <circle cx={cx(Q.x)} cy={cy(Q.y)} r={dotR + 4} fill="none" stroke={PINK} strokeWidth="2" />}
        {cur && <circle cx={cx(cur.x)} cy={cy(cur.y)} r={dotR + 2.5} fill={found ? PINK : AMBER} />}
        <text x={30} y={20} fill="var(--muted)" fontSize="12" fontFamily={MONO}>x from 0 to {p - 1}, y from 0 to {p - 1}</text>
        <text x={FW - 32} y={20} fill={GREEN} fontSize="12" fontFamily={MONO} textAnchor="end">G</text>
        <text x={FW - 12} y={20} fill={PINK} fontSize="12" fontFamily={MONO} textAnchor="end">Q</text>
      </svg>
      <div style={{ ...S.row, justifyContent: 'center', marginTop: 10 }}>
        <button style={S.btn} onClick={() => setT((v) => Math.min(k, v + 1))} disabled={found}>Hop: add G once</button>
        <button style={S.btn} onClick={() => setPlaying((v) => !v)} disabled={found}>{playing ? 'Pause' : 'Brute-force search (play)'}</button>
        <button style={S.btn} onClick={() => { setT(0); setPlaying(false); }}>Reset</button>
      </div>
      <div style={S.detail} aria-live="polite" role="status">
        <div>
          Brute force: <span style={S.num}>{t}</span> hops so far{cur ? <> (now at <span style={S.num}>{t}G = ({cur.x}, {cur.y})</span>)</> : null}.
          {found ? <> Found it: Q = {k}G, so the secret is <span style={S.num}>k = {k}</span> after {k} hops.</> : <> The attacker does not know k, so this runs until a hop lands on Q (pink ring).</>}
        </div>
        <div style={{ marginTop: 6 }}>
          Baby-step giant-step: <span style={S.num}>{bs.baby}</span> baby steps (table of jG for j &lt; {bs.m}) plus <span style={S.num}>{bs.giant}</span> giant steps (Q − i·{bs.m}G) = <span style={S.num}>{bs.baby + bs.giant}</span> group operations, recovers <span style={S.num}>k = {bs.k ?? '?'}</span>. Worst case about 2√n = {Math.round(2 * Math.sqrt(n))}, at the price of storing {bs.m} points.
        </div>
      </div>
      <p style={S.cap}>
        Click a blue dot to choose the base point G (the blue dots are the points of the largest order on this curve). Over a small field the points look like noise, and nothing about the position of kG hints at k. That is the one-way feeling: computing kG takes about log k steps, finding k from Q takes about √n steps at best with the generic methods used here. With n = {n} that is only about {Math.round(Math.sqrt(n))} steps, so it is trivial; a real curve has n near 2^256, and √n is near 2^128. Pollard’s rho (not drawn) gets the same √n time with almost no memory, which is what real attacks use. The curve here has the shape of secp256k1 but a toy size.
      </p>
    </div>
  );
}

/* ───────────── Tab 3: classical vs quantum cost ───────────── */

const CW = 640;
const CH = 360;
const PAD = { l: 52, r: 16, t: 14, b: 40 };
const BMIN = 32;
const BMAX = 512;
const YM = 270;

/** Illustrative quantum curve: anchored at the 2026 whitepaper’s <90 million Toffoli gates for 256 bits, scaled as bits^3. */
const quantumLog2 = (bits: number): number => Math.log2(90e6) + 3 * Math.log2(bits / 256);
const classicalLog2 = (bits: number): number => bits / 2;

function CostView({ preset }: { preset: Preset }): ReactElement {
  const [bits, setBits] = useState(256);
  // presets from a "see it" link: today's curve size, or a much bigger one
  useEffect(() => {
    if (!preset || preset.tab !== 'cost') return;
    setBits(preset.name === 'bigger' ? 512 : 256);
  }, [preset]);
  const x = (v: number) => PAD.l + ((v - BMIN) / (BMAX - BMIN)) * (CW - PAD.l - PAD.r);
  const y = (v: number) => CH - PAD.b - (Math.min(v, YM) / YM) * (CH - PAD.t - PAD.b);
  const xs: number[] = [];
  for (let b = BMIN; b <= BMAX; b += 8) xs.push(b);
  const line = (f: (b: number) => number) => xs.map((b, i) => `${i ? 'L' : 'M'}${x(b).toFixed(1)},${y(f(b)).toFixed(1)}`).join('');
  const cl = classicalLog2(bits);
  const qu = quantumLog2(bits);
  const marks: [number, string, string][] = [[117, '117.35-bit record (2016)', GREEN], [256, 'secp256k1, P-256, Curve25519 (about 256 bits)', PINK]];

  return (
    <div>
      <Says
        see="Two lines showing how much work it takes to break a curve of each size. The orange line climbs steeply for an ordinary computer. The blue line, for a quantum computer, stays low."
        tryThis="Slide the curve size up to 512 and compare the dots. Notice the orange one shoots far up while the blue one barely moves."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          Curve size = <span style={S.num}>{bits}</span> bits
          <input type="range" min={BMIN} max={BMAX} step={1} value={bits} aria-label="Size of the curve group in bits" onChange={(e) => setBits(Number(e.target.value))} />
        </label>
      </div>
      <svg
        viewBox={`0 0 ${CW} ${CH}`}
        role="img"
        aria-label="Plot of the base-2 logarithm of the work needed against curve size in bits. Classical Pollard rho is a straight line of slope one half, reaching 128 at 256 bits. The illustrative quantum curve grows slowly and stays near 26 at 256 bits."
        style={S.svg}
      >
        {[0, 64, 128, 192, 256].map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={CW - PAD.r} y1={y(v)} y2={y(v)} stroke="var(--line)" />
            <text x={PAD.l - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily={MONO}>2^{v}</text>
          </g>
        ))}
        {[64, 128, 192, 256, 320, 384, 448, 512].map((v) => (
          <text key={v} x={x(v)} y={CH - 22} textAnchor="middle" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{v}</text>
        ))}
        <text x={(PAD.l + CW - PAD.r) / 2} y={CH - 6} textAnchor="middle" fontSize="12" fill="var(--muted)">curve size in bits (group order about 2^bits)</text>
        {marks.map(([v, label, col]) => (
          <g key={v}>
            <line x1={x(v)} x2={x(v)} y1={PAD.t} y2={CH - PAD.b} stroke={col} strokeDasharray="3 4" opacity="0.7" />
            <text x={x(v) + (v > 300 ? -4 : 4)} y={PAD.t + 12 + (v > 200 ? 14 : 0)} fill={col} fontSize="10.5" textAnchor={v > 300 ? 'end' : 'start'}>{label}</text>
          </g>
        ))}
        <path d={line(classicalLog2)} fill="none" stroke={AMBER} strokeWidth="2.5" />
        <path d={line(quantumLog2)} fill="none" stroke={BLUE} strokeWidth="2.5" />
        <line x1={x(bits)} x2={x(bits)} y1={PAD.t} y2={CH - PAD.b} stroke="var(--accent)" strokeDasharray="4 4" opacity="0.8" />
        <circle cx={x(bits)} cy={y(cl)} r={5} fill={AMBER} />
        <circle cx={x(bits)} cy={y(qu)} r={5} fill={BLUE} />
      </svg>
      <ul style={S.legend} aria-live="polite">
        <li><span style={{ display: 'inline-block', width: 12, height: 12, background: AMBER, borderRadius: 2, marginRight: 8 }} aria-hidden="true" />Classical, Pollard’s rho: about <span style={S.num}>2^{cl.toFixed(0)}</span> group operations (about √n, constants ignored)</li>
        <li><span style={{ display: 'inline-block', width: 12, height: 12, background: BLUE, borderRadius: 2, marginRight: 8 }} aria-hidden="true" />Shor, illustrative: about <span style={S.num}>2^{qu.toFixed(1)}</span> Toffoli gates (anchored at 256 bits, scaled as bits³)</li>
      </ul>
      <div style={S.cards}>
        <div style={S.card}><div style={S.cardH}>Google Quantum AI, 256-bit, option 1</div><div style={{ ...S.cardV, fontSize: 16 }}>&lt; 1200 logical qubits</div><div style={S.cardS}>&lt; 90 million Toffoli gates</div></div>
        <div style={S.card}><div style={S.cardH}>Google Quantum AI, 256-bit, option 2</div><div style={{ ...S.cardV, fontSize: 16 }}>&lt; 1450 logical qubits</div><div style={S.cardS}>&lt; 70 million Toffoli gates</div></div>
        <div style={S.card}><div style={S.cardH}>Superconducting, 10⁻³ error, planar</div><div style={{ ...S.cardV, fontSize: 16 }}>&lt; 500,000 physical qubits</div><div style={S.cardS}>runs in minutes (paper’s claim)</div></div>
      </div>
      <p style={S.cap}>
        The amber line is the textbook cost of the best generic classical attack: about √n = 2^(bits/2) group operations. The blue line is a teaching sketch, not a published formula: it only uses the fact that Shor’s algorithm is polynomial in the key size, takes the &lt; 90 million Toffoli figure from arXiv:2603.28846 at 256 bits, and assumes cubic growth elsewhere. The two lines count different things (classical group operations versus quantum gates on fault-tolerant logical qubits), so do not compare their heights as seconds. The point is the shape: doubling the key size doubles the classical exponent but multiplies the quantum cost by a small constant. The cards quote the paper’s abstract and are resource estimates; no machine today has anything close to 1,200 error-corrected logical qubits running tens of millions of gates.
      </p>
    </div>
  );
}

/* ───────────── Container ───────────── */
export default function EcdlpViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('real');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['real', 'field', 'cost'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['real', 'The curve over the reals'], ['field', 'A small finite field'], ['cost', 'Classical vs quantum cost']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of the elliptic-curve discrete logarithm problem">
      <div role="tablist" style={S.tabs} aria-label="Views">
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'real' && <RealView preset={preset} />}
        {mode === 'field' && <FieldView preset={preset} />}
        {mode === 'cost' && <CostView preset={preset} />}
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
  num: { color: 'var(--accent)', fontFamily: 'var(--mono)' },
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
  btn: { background: 'var(--bg-3)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer', fontSize: 14 },
  svg: { width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 },
  cards: { display: 'flex', gap: 12, flexWrap: 'wrap', margin: '10px 0' },
  card: { flex: '1 1 200px', background: 'var(--bg-3)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '8px 12px' },
  cardH: { fontSize: 13, color: 'var(--muted)' },
  cardV: { fontSize: 24, fontFamily: 'var(--mono)', color: 'var(--text)' },
  cardS: { fontSize: 12.5, color: 'var(--muted)' },
  legend: { listStyle: 'none', padding: 0, margin: '10px 0 0', display: 'grid', gap: 4, fontSize: 14 },
  detail: { background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8, padding: '10px 14px', fontSize: 14, lineHeight: 1.5, marginTop: 10 },
};
