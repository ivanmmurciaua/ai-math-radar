import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'count' | 'points' | 'known';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const MONO = 'var(--mono)';

/* A curve in long Weierstrass form y^2 + a1 xy + a3 y = x^3 + a2 x^2 + a4 x + a6.
   Preset data (equation, rank, conductor, generators, a_p) read from the LMFDB:
   32.a3 (Cremona 32a), 37.a1 (37a), 389.a1 (389a), 5077.a1 (5077a). */
type Coef = [number, number, number, number, number];
interface Preset {
  id: string;
  label: string;
  eq: string;
  c: Coef;
  rank: number;
  cond: number;
  gens: [number, number][]; // affine integer generators (x, y)
  note: string;
}

const PRESETS: Preset[] = [
  { id: '32a', label: 'Rank 0: 32a', eq: 'y² = x³ − x', c: [0, 0, 0, -1, 0], rank: 0, cond: 32, gens: [[0, 0], [1, 0]], note: 'Mordell–Weil group Z/2 × Z/2: only the three points of order 2 and the point at infinity. No point of infinite order.' },
  { id: '37a', label: 'Rank 1: 37a', eq: 'y² + y = x³ − x', c: [0, 0, 1, -1, 0], rank: 1, cond: 37, gens: [[0, 0]], note: 'Rank 1, trivial torsion: every rational point is a multiple of P = (0, 0).' },
  { id: '389a', label: 'Rank 2: 389a', eq: 'y² + y = x³ + x² − 2x', c: [0, 1, 1, -2, 0], rank: 2, cond: 389, gens: [[0, 0], [1, 0]], note: 'Rank 2, the smallest conductor with rank 2. Generators P = (0, 0) and Q = (1, 0).' },
  { id: '5077a', label: 'Rank 3: 5077a', eq: 'y² + y = x³ − 7x + 6', c: [0, 0, 1, -7, 6], rank: 3, cond: 5077, gens: [[1, 0], [2, 0], [0, 2]], note: 'Rank 3, the smallest conductor with rank 3. Three independent generators.' },
];

/* ───────────── point counting ───────────── */

function discOf(c: Coef): number {
  const [a1, a2, a3, a4, a6] = c;
  const b2 = a1 * a1 + 4 * a2, b4 = 2 * a4 + a1 * a3, b6 = a3 * a3 + 4 * a6;
  const b8 = a1 * a1 * a6 + 4 * a2 * a6 - a1 * a3 * a4 + a2 * a3 * a3 - a4 * a4;
  return -b2 * b2 * b8 - 8 * b4 ** 3 - 27 * b6 * b6 + 9 * b2 * b4 * b6;
}

function primesUpTo(n: number): number[] {
  const s = new Uint8Array(n + 1);
  const r: number[] = [];
  for (let i = 2; i <= n; i++) {
    if (!s[i]) {
      r.push(i);
      for (let j = i * i; j <= n; j += i) s[j] = 1;
    }
  }
  return r;
}

/* #E(F_p), the point at infinity included. For odd p, complete the square:
   (2y + a1 x + a3)^2 = 4 f(x) + (a1 x + a3)^2, so each x gives 1 + chi(D) points.
   Checked against the LMFDB q-expansions: a_p = p + 1 - #E(F_p) gives
   37a: -2 -3 -2 -1 -5 -2 and 389a: -2 -2 -3 -5 -4 -3 and 5077a: -2 -3 -4 -4 -6 -4
   for p = 2, 3, 5, 7, 11, 13; 32a: a5 = -2, a13 = 6, a3 = a7 = a11 = 0. */
function countPoints(c: Coef, p: number): number {
  const [a1, a2, a3, a4, a6] = c;
  const md = (v: number) => ((v % p) + p) % p;
  let n = 1;
  if (p === 2) {
    for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) if (md(y * y + a1 * x * y + a3 * y - (x * x * x + a2 * x * x + a4 * x + a6)) === 0) n++;
    return n;
  }
  const chi = new Int8Array(p).fill(-1);
  chi[0] = 0;
  for (let y = 1; y < p; y++) chi[(y * y) % p] = 1;
  for (let x = 0; x < p; x++) {
    const f = md(((x * x) % p) * x + a2 * x * x + a4 * x + a6);
    const t = md(a1 * x + a3);
    n += 1 + chi[md(4 * f + t * t)];
  }
  return n;
}

const PMAX = 30000;
const ALL_PRIMES = primesUpTo(PMAX);

interface Series { p: number[]; logProd: number[]; ap: number[]; bad: number[] }

function buildSeries(c: Coef): Series {
  const D = discOf(c);
  const out: Series = { p: [], logProd: [], ap: [], bad: [] };
  let acc = 0;
  for (const p of ALL_PRIMES) {
    if (D !== 0 && D % p === 0) { out.bad.push(p); continue; }
    const n = countPoints(c, p);
    acc += Math.log(n / p);
    out.p.push(p);
    out.logProd.push(acc);
    out.ap.push(p + 1 - n);
  }
  return out;
}

function CountView({ preset: req }: { preset: Preset }) {
  const [pid, setPid] = useState('37a');
  const [custom, setCustom] = useState(false);
  const [ca, setCa] = useState(-1);
  const [cb, setCb] = useState(0);
  const [logX, setLogX] = useState(3.7); // X = 10^logX
  const X = Math.round(Math.pow(10, logX));

  // preset from a "see it" link: a rank 3 curve or a rank 0 curve, with many primes
  useEffect(() => {
    if (!req || req.tab !== 'count') return;
    if (req.name === 'rank3') { setPid('5077a'); setCustom(false); setLogX(4.3); }
    if (req.name === 'rank0') { setPid('32a'); setCustom(false); setLogX(4.3); }
  }, [req]);

  const preset = PRESETS.find((q) => q.id === pid)!;
  const coef: Coef = custom ? [0, 0, 0, ca, cb] : preset.c;
  const disc = discOf(coef);
  const valid = disc !== 0;
  const series = useMemo(() => (valid ? buildSeries(coef) : null), [coef.join(','), valid]);

  const W = 720, H = 300, L = 54, R = 14, T = 14, B = 40;
  let content: ReactElement | null = null;
  let slopeTxt = '';
  let showAp: { p: number; a: number }[] = [];
  if (series) {
    let k = series.p.length;
    while (k > 0 && series.p[k - 1] > X) k--;
    const xs = series.p.slice(0, k);
    const ys = series.logProd.slice(0, k);
    showAp = xs.slice(0, 8).map((p, i) => ({ p, a: series.ap[i] }));
    // x axis: log log p from p = 100; y axis: log of the product. BSD (with GRH): product ~ C (log X)^r.
    const i0 = xs.findIndex((p) => p >= 100);
    if (i0 >= 0 && k - i0 > 5) {
      const u = xs.slice(i0).map((p) => Math.log(Math.log(p)));
      const v = ys.slice(i0);
      const n = u.length;
      const mu = u.reduce((s, z) => s + z, 0) / n, mv = v.reduce((s, z) => s + z, 0) / n;
      let num = 0, den = 0;
      for (let i = 0; i < n; i++) { num += (u[i] - mu) * (v[i] - mv); den += (u[i] - mu) ** 2; }
      const slope = num / den;
      slopeTxt = slope.toFixed(2);
      const umin = Math.log(Math.log(100)), umax = Math.log(Math.log(Math.max(X, 200)));
      const vmin = Math.min(...v, 0), vmax = Math.max(...v, 1);
      const sx = (z: number) => L + ((z - umin) / (umax - umin)) * (W - L - R);
      const sy = (z: number) => H - B - ((z - vmin) / (vmax - vmin + 1e-9)) * (H - B - T);
      const step = Math.max(1, Math.floor(n / 600));
      let d = '';
      for (let i = 0; i < n; i += step) d += `${d ? 'L' : 'M'}${sx(u[i]).toFixed(1)} ${sy(v[i]).toFixed(1)}`;
      const ticks = [100, 300, 1000, 3000, 10000, 30000].filter((t) => t <= Math.max(X, 200));
      const fitY0 = mv + slope * (umin - mu), fitY1 = mv + slope * (umax - mu);
      content = (
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', background: 'var(--bg)', borderRadius: 8 }} role="img" aria-label="Logarithm of the product of N_p over p against log log X">
          <line x1={L} y1={H - B} x2={W - R} y2={H - B} stroke="var(--line)" />
          <line x1={L} y1={T} x2={L} y2={H - B} stroke="var(--line)" />
          {ticks.map((t) => (
            <g key={t}>
              <line x1={sx(Math.log(Math.log(t)))} y1={H - B} x2={sx(Math.log(Math.log(t)))} y2={H - B + 4} stroke="var(--muted)" />
              <text x={sx(Math.log(Math.log(t)))} y={H - B + 17} fill="var(--muted)" fontSize={11} textAnchor="middle" fontFamily={MONO}>{t >= 1000 ? `${t / 1000}k` : t}</text>
            </g>
          ))}
          {[0, 1, 2, 3, 4, 5, 6, 7, 8].filter((t) => t >= vmin && t <= vmax).map((t) => (
            <g key={t}>
              <line x1={L - 4} y1={sy(t)} x2={L} y2={sy(t)} stroke="var(--muted)" />
              <text x={L - 8} y={sy(t) + 4} fill="var(--muted)" fontSize={11} textAnchor="end" fontFamily={MONO}>{t}</text>
            </g>
          ))}
          <line x1={sx(umin)} y1={sy(fitY0)} x2={sx(umax)} y2={sy(fitY1)} stroke="var(--accent-2)" strokeDasharray="5 4" />
          <path d={d} fill="none" stroke="var(--accent)" strokeWidth={1.6} />
          <text x={(L + W - R) / 2} y={H - 6} fill="var(--muted)" fontSize={12} textAnchor="middle">X (log log scale)</text>
          <text x={14} y={(T + H - B) / 2} fill="var(--muted)" fontSize={12} textAnchor="middle" transform={`rotate(-90 14 ${(T + H - B) / 2})`}>log of the product</text>
        </svg>
      );
    }
  }

  return (
    <div>
      <Says
        see="A running score for one curve: for each small prime we count its points in a tiny number world, and the line shows how fast the multiplied counts grow."
        tryThis="Pick the rank 0 curve, then the rank 3 curve, and compare the lines. The steeper the line, the more rational points the curve has."
      />
      <div style={S.row}>
        {PRESETS.map((q) => (
          <button key={q.id} onClick={() => { setPid(q.id); setCustom(false); }} style={{ ...S.tab, ...(!custom && pid === q.id ? S.tabOn : null) }}>{q.label}</button>
        ))}
        <button onClick={() => setCustom(true)} style={{ ...S.tab, ...(custom ? S.tabOn : null) }}>Your own curve</button>
      </div>
      {custom ? (
        <div style={S.row}>
          <span style={{ fontFamily: MONO }}>y² = x³ + a x + b</span>
          <label style={S.lbl}>a<input type="range" min={-30} max={30} value={ca} onChange={(e) => setCa(Number(e.target.value))} aria-label="a" /><span style={S.num}>{ca}</span></label>
          <label style={S.lbl}>b<input type="range" min={-30} max={30} value={cb} onChange={(e) => setCb(Number(e.target.value))} aria-label="b" /><span style={S.num}>{cb}</span></label>
          {!valid && <span style={{ color: 'var(--open)' }}>4a³ + 27b² = 0: singular, not an elliptic curve.</span>}
        </div>
      ) : (
        <div style={S.stats}>
          <span>Curve <span style={S.num}>{preset.eq}</span></span>
          <span>conductor <span style={S.num}>{preset.cond}</span></span>
          <span>rank (LMFDB) <span style={S.num}>{preset.rank}</span></span>
        </div>
      )}
      <div style={S.row}>
        <label style={S.lbl}>
          Primes up to X
          <input type="range" min={2.2} max={4.4} step={0.02} value={logX} onChange={(e) => setLogX(Number(e.target.value))} aria-label="X" />
          <span style={S.num}>{X}</span>
        </label>
        {series && <span style={S.stats}>bad primes skipped: <span style={S.num}>{series.bad.slice(0, 6).join(', ') || 'none'}</span></span>}
      </div>
      {content}
      {series && (
        <div style={S.stats}>
          <span>fitted slope (X ≥ 100): <span style={S.num}>{slopeTxt}</span></span>
          {!custom && <span>rank: <span style={S.num}>{preset.rank}</span></span>}
          <span>first a_p: <span style={S.num}>{showAp.map((q) => `a${q.p}=${q.a}`).join(' ')}</span></span>
        </div>
      )}
      <p style={S.cap}>
        For each good prime p the code counts the points of the curve over the field with p elements, N_p = p + 1 − a_p, and multiplies the ratios N_p / p. Birch and Swinnerton-Dyer ran this experiment on an early computer in the early 1960s and saw the product grow like (log X)^r, where r is the rank. On this chart that is a straight line against log log X, and its slope should be about the rank. The agreement is rough, because convergence is slow (and the precise growth law is itself conditional). The a_p values were checked against the LMFDB for p up to 13. Custom curves have unknown rank: read it off the slope, and treat it as a hint, not a proof.
      </p>
    </div>
  );
}

/* ───────────── exact rational points ───────────── */

interface Fr { n: bigint; d: bigint }
const gcd = (a: bigint, b: bigint): bigint => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) { [a, b] = [b, a % b]; } return a; };
function fr(n: bigint, d: bigint = 1n): Fr {
  if (d < 0n) { n = -n; d = -d; }
  const g = gcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}
const fadd = (a: Fr, b: Fr) => fr(a.n * b.d + b.n * a.d, a.d * b.d);
const fsub = (a: Fr, b: Fr) => fr(a.n * b.d - b.n * a.d, a.d * b.d);
const fmul = (a: Fr, b: Fr) => fr(a.n * b.n, a.d * b.d);
const fdiv = (a: Fr, b: Fr) => fr(a.n * b.d, a.d * b.n);
const feq = (a: Fr, b: Fr) => a.n === b.n && a.d === b.d;
const fint = (n: number) => fr(BigInt(n));
const fnum = (a: Fr) => Number(a.n) / Number(a.d);
type Pt = { x: Fr; y: Fr } | null;

function negPt(c: Coef, P: Pt): Pt {
  if (!P) return null;
  return { x: P.x, y: fsub(fsub(fint(0), P.y), fadd(fmul(fint(c[0]), P.x), fint(c[2]))) };
}

/* Chord and tangent on the long Weierstrass form (Silverman III.2.3). */
function addPt(c: Coef, P: Pt, Q: Pt): Pt {
  if (!P) return Q;
  if (!Q) return P;
  const [a1, a2, a3, a4] = c;
  let lam: Fr;
  if (feq(P.x, Q.x)) {
    const nq = negPt(c, Q)!;
    if (feq(P.y, nq.y)) return null;
    const num = fsub(fadd(fadd(fmul(fint(3), fmul(P.x, P.x)), fmul(fint(2 * a2), P.x)), fint(a4)), fmul(fint(a1), P.y));
    const den = fadd(fadd(fmul(fint(2), P.y), fmul(fint(a1), P.x)), fint(a3));
    lam = fdiv(num, den);
  } else {
    lam = fdiv(fsub(Q.y, P.y), fsub(Q.x, P.x));
  }
  const nu = fsub(P.y, fmul(lam, P.x));
  const x3 = fsub(fsub(fsub(fadd(fmul(lam, lam), fmul(fint(a1), lam)), fint(a2)), P.x), Q.x);
  const y3 = fsub(fsub(fsub(fint(0), fmul(fadd(lam, fint(a1)), x3)), nu), fint(a3));
  return { x: x3, y: y3 };
}

function mulPt(c: Coef, k: number, P: Pt): Pt {
  if (k < 0) return mulPt(c, -k, negPt(c, P));
  let R: Pt = null, A: Pt = P;
  while (k > 0) {
    if (k & 1) R = addPt(c, R, A);
    A = addPt(c, A, A);
    k >>= 1;
  }
  return R;
}

function onCurve(c: Coef, P: Pt): boolean {
  if (!P) return true;
  const [a1, a2, a3, a4, a6] = c;
  const { x, y } = P;
  const lhs = fadd(fadd(fmul(y, y), fmul(fmul(fint(a1), x), y)), fmul(fint(a3), y));
  const x2 = fmul(x, x);
  const rhs = fadd(fadd(fadd(fmul(x2, x), fmul(fint(a2), x2)), fmul(fint(a4), x)), fint(a6));
  return feq(lhs, rhs);
}

function isqrt(n: bigint): bigint {
  if (n < 2n) return n;
  let x = BigInt(Math.floor(Math.sqrt(Number(n))));
  while (x * x > n) x--;
  while ((x + 1n) * (x + 1n) <= n) x++;
  return x;
}

/* All rational points with x = n / d^2, |n| <= N, d <= Dmax (x in lowest terms). With y = m / d^3,
   the equation times d^6 reads m^2 + B m = C and is a quadratic in m. */
function searchPoints(c: Coef, N: number, Dmax: number): Pt[] {
  const [a1, a2, a3, a4, a6] = c.map(BigInt) as bigint[];
  const found: Pt[] = [];
  for (let d = 1n; d <= BigInt(Dmax); d++) {
    for (let n = -BigInt(N); n <= BigInt(N); n++) {
      if (gcd(n, d) !== 1n) continue;
      const d2 = d * d, d3 = d2 * d, d4 = d2 * d2, d6 = d3 * d3;
      const B = a1 * n * d + a3 * d3;
      const C = n * n * n + a2 * n * n * d2 + a4 * n * d4 + a6 * d6;
      const disc = B * B + 4n * C;
      if (disc < 0n) continue;
      const s = isqrt(disc);
      if (s * s !== disc) continue;
      for (const sg of s === 0n ? [1n] : [1n, -1n]) {
        const num = -B + sg * s;
        if (num % 2n !== 0n) continue;
        found.push({ x: fr(n, d2), y: fr(num / 2n, d3) });
      }
    }
  }
  return found;
}

function showFr(a: Fr): string {
  const t = (z: bigint) => { const s = z.toString(); return s.length > 26 ? `${s.slice(0, 14)}…${s.slice(-6)} (${s.replace('-', '').length} digits)` : s; };
  return a.d === 1n ? t(a.n) : `${t(a.n)} / ${t(a.d)}`;
}
const digits = (a: Fr) => a.n.toString().replace('-', '').length + a.d.toString().length;

function PointsView({ preset: req }: { preset: Preset }) {
  const [pid, setPid] = useState('389a');
  const [N, setN] = useState(60);
  const [Dm, setDm] = useState(6);
  const [co, setCo] = useState<number[]>([1, 1, 1]);
  const preset = PRESETS.find((q) => q.id === pid)!;

  // preset from a "see it" link: add two points of the rank 2 curve, or show that rank 0 has nothing new
  useEffect(() => {
    if (!req || req.tab !== 'points') return;
    if (req.name === 'add') { setPid('389a'); setCo([2, 1, 1]); setN(60); setDm(6); }
    if (req.name === 'rank0') { setPid('32a'); setCo([1, 1, 1]); setN(400); setDm(12); }
  }, [req]);
  const c = preset.c;
  const gens: Pt[] = preset.gens.map(([x, y]) => ({ x: fint(x), y: fint(y) }));
  const pts = useMemo(() => searchPoints(c, N, Dm), [pid, N, Dm]);
  const combo = useMemo(() => {
    let R: Pt = null;
    gens.forEach((g, i) => { R = addPt(c, R, mulPt(c, co[i] ?? 0, g)); });
    return R as Pt;
  }, [pid, co.join(',')]);

  // real picture
  const W = 720, H = 300, x0 = -3, x1 = 5, y0 = -6, y1 = 6;
  const sx = (x: number) => ((x - x0) / (x1 - x0)) * W;
  const sy = (y: number) => H - ((y - y0) / (y1 - y0)) * H;
  const paths = useMemo(() => {
    const up: string[] = [], lo: string[] = [];
    let u = '', l = '';
    for (let x = x0; x <= x1; x += 0.01) {
      const t = c[0] * x + c[2];
      const f = x * x * x + c[1] * x * x + c[3] * x + c[4];
      const D = t * t + 4 * f;
      if (D < 0) { if (u) up.push(u); if (l) lo.push(l); u = ''; l = ''; continue; }
      const s = Math.sqrt(D);
      u += `${u ? 'L' : 'M'}${sx(x).toFixed(1)} ${sy((-t + s) / 2).toFixed(1)}`;
      l += `${l ? 'L' : 'M'}${sx(x).toFixed(1)} ${sy((-t - s) / 2).toFixed(1)}`;
    }
    if (u) up.push(u); if (l) lo.push(l);
    return [...up, ...lo];
  }, [pid]);

  const pcheck = pts.every((q) => onCurve(c, q));
  const result = combo;
  const comboLabel = gens.map((_, i) => `${co[i] ?? 0}·${['P', 'Q', 'R'][i]}`).join(' + ');
  const gname = ['P', 'Q', 'R'];

  return (
    <div>
      <Says
        see="The curve drawn as a line, with a dot on every point whose coordinates are fractions. Adding two dots by a chord rule gives a third dot."
        tryThis="Open the rank 2 curve and turn the multiplier sliders: new dots keep appearing with huge fractions. Then open the rank 0 curve and see that nothing new ever shows up."
      />
      <div style={S.row}>
        {PRESETS.map((q) => (
          <button key={q.id} onClick={() => { setPid(q.id); setCo([1, 1, 1]); }} style={{ ...S.tab, ...(pid === q.id ? S.tabOn : null) }}>{q.label}</button>
        ))}
      </div>
      <div style={S.stats}><span>Curve <span style={S.num}>{preset.eq}</span></span><span>rank <span style={S.num}>{preset.rank}</span></span></div>
      <div style={S.row}>
        <label style={S.lbl}>Search |numerator| ≤<input type="range" min={5} max={400} value={N} onChange={(e) => setN(Number(e.target.value))} aria-label="numerator bound" /><span style={S.num}>{N}</span></label>
        <label style={S.lbl}>denominator d ≤<input type="range" min={1} max={12} value={Dm} onChange={(e) => setDm(Number(e.target.value))} aria-label="denominator bound" /><span style={S.num}>{Dm}</span></label>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', background: 'var(--bg)', borderRadius: 8 }} role="img" aria-label="Real picture of the curve with its rational points">
        <line x1={0} y1={sy(0)} x2={W} y2={sy(0)} stroke="var(--line)" />
        <line x1={sx(0)} y1={0} x2={sx(0)} y2={H} stroke="var(--line)" />
        {paths.map((d, i) => <path key={i} d={d} fill="none" stroke="var(--muted)" strokeWidth={1.4} />)}
        {pts.map((q, i) => {
          const px = fnum(q!.x), py = fnum(q!.y);
          if (px < x0 || px > x1 || py < y0 || py > y1) return null;
          return <circle key={i} cx={sx(px)} cy={sy(py)} r={3.4} fill="var(--accent)" />;
        })}
        {result && fnum(result.x) >= x0 && fnum(result.x) <= x1 && fnum(result.y) >= y0 && fnum(result.y) <= y1 && (
          <circle cx={sx(fnum(result.x))} cy={sy(fnum(result.y))} r={6} fill="none" stroke="var(--accent-2)" strokeWidth={2} />
        )}
      </svg>
      <div style={S.stats}>
        <span>rational points found (excluding infinity): <span style={S.num}>{pts.length}</span></span>
        <span>all on the curve (exact check): <span style={S.num}>{pcheck ? 'yes' : 'NO'}</span></span>
      </div>
      <p style={S.cap}>{preset.note} The search only tries x = n/d² with small n and d, so large points are missed, which is the whole difficulty of finding generators. {preset.rank === 0 && 'Moving the sliders will never find a new point: that is what rank 0 means.'}</p>
      <h4 style={{ margin: '14px 0 6px', fontSize: 15 }}>Chord and tangent from the generators</h4>
      <div style={S.row}>
        {gens.map((g, i) => (
          <label key={i} style={S.lbl}>
            {gname[i]} = ({preset.gens[i][0]}, {preset.gens[i][1]}) times
            <input type="range" min={-8} max={8} value={co[i] ?? 0} onChange={(e) => { const nc = co.slice(); nc[i] = Number(e.target.value); setCo(nc); }} aria-label={`coefficient of ${gname[i]}`} />
            <span style={S.num}>{co[i] ?? 0}</span>
          </label>
        ))}
      </div>
      <div style={{ fontFamily: MONO, fontSize: 13, color: 'var(--text)', wordBreak: 'break-all' }}>
        {comboLabel} = {result ? <>(<span style={S.num}>{showFr(result.x)}</span>, <span style={S.num}>{showFr(result.y)}</span>)</> : <span style={S.num}>O (the point at infinity)</span>}
      </div>
      <div style={S.stats}>
        {result && <span>size of x: <span style={S.num}>{digits(result.x)} digits</span></span>}
        <span>on the curve (exact check): <span style={S.num}>{onCurve(c, result) ? 'yes' : 'NO'}</span></span>
      </div>
      <p style={S.cap}>Every point here comes from adding the generators with the chord-and-tangent rule, in exact fractions. The coordinates grow fast (the number of digits grows roughly with the square of the coefficients), so a rational point of rank r is cheap to describe by its coefficients but expensive to write out. On the rank 0 curve everything collapses to O or to one of the three points of order 2.</p>
    </div>
  );
}

/* ───────────── what is proved ───────────── */

type Tone = 'known' | 'lean' | 'claimed' | 'open';
const TONE: Record<Tone, { c: string; t: string }> = {
  known: { c: '#3fb27f', t: 'Known (peer reviewed, classical)' },
  lean: { c: '#5aa9e6', t: 'Claimed 2026, Lean proof replayed (not refereed)' },
  claimed: { c: '#e0b04a', t: 'Claimed 2026 (manuscript, or Lean not replayed)' },
  open: { c: '#e5736b', t: 'Open' },
};
interface Cell { tone: Tone; head: string; text: string }
const ROWS: { label: string; cells: [Cell, Cell] }[] = [
  {
    label: 'Analytic rank 0 (L(E, 1) ≠ 0)',
    cells: [
      { tone: 'known', head: 'rank = 0', text: 'Kolyvagin (1989), with modularity of all elliptic curves over Q (Breuil et al. 2001): L(E, 1) ≠ 0 implies rank 0 and finite Ш.' },
      { tone: 'known', head: 'formula, many curves, not all', text: 'Bhargava–Shankar with Skinner–Urban: a positive proportion of curves have analytic rank 0 and satisfy BSD (abstract read). For every curve of Selmer corank 0 at some prime, the OpenAI manuscripts of October 2026 (family 2) claim the full formula; no Lean, not refereed. I did not check the exact hypotheses of the older results.' },
    ],
  },
  {
    label: 'Analytic rank 1 (simple zero at s = 1)',
    cells: [
      { tone: 'known', head: 'rank = 1', text: 'Gross–Zagier (1986) gives a point of infinite order; Kolyvagin (1989) gives rank exactly 1 and finite Ш.' },
      { tone: 'claimed', head: 'full formula', text: 'Wan–Xiang–Xu (2026-11-22, CM curves, abstract read). For all curves with Selmer corank 1, the OpenAI manuscripts of October 2026 (family 2); no Lean, not refereed.' },
    ],
  },
  {
    label: 'Rank 2 or higher',
    cells: [
      { tone: 'lean', head: 'rank = order of vanishing', text: 'OpenAI family 386 (2026-12-19) claims rank = order of vanishing for every curve over Q, with a Lean proof of exactly the formal-conjectures statement Rat.weakBSD. Andrew Sutherland (MIT, 2026-12-20) rechecked it with comparator, two comparison checks and four more kernels: 48 of 48 checks pass, standard axioms only. No referee yet; formal-conjectures still tags it research open. Before December 2026 no curve of analytic rank 2 or more was known to satisfy it.' },
      { tone: 'lean', head: 'full formula', text: 'Claimed by OpenAI on 2026-12-25 (family 387) for every curve over Q. Sutherland (MIT, 2026-12-29) replayed the Lean proof, with two author patches so that the kernel did not run out of memory: every check passes. Not refereed. Its December 19 papers had left the leading coefficient undetermined.' },
    ],
  },
  {
    label: 'Every curve over Q',
    cells: [
      { tone: 'lean', head: 'rank part (the Clay statement)', text: 'This is the Millennium problem as Wiles states it for Clay: L(E, s) = c(s − 1)^r + … with c ≠ 0 and r the rank. Claimed by OpenAI with a replayed Lean proof (family 386). Finiteness of Ш for every curve also has a replayed Lean proof (ShaFiniteness), and for every abelian variety over a number field (ShaAV, replayed).' },
      { tone: 'lean', head: 'leading coefficient (Remark 1)', text: 'Wiles lists it as a refined version in Remark 1. OpenAI’s family 387 (2026-12-25) claims it, with Lean for the formal-conjectures form (Rat.strongBSD) and for abelian varieties over number fields. Both are replayed by Sutherland (2026-12-29), with two author patches to the solution files. No referee; formal-conjectures still marks it research open.' },
    ],
  },
  {
    label: 'Function fields (the analogue)',
    cells: [
      { tone: 'lean', head: 'rank = order of vanishing', text: 'For every abelian variety over a global function field, from OpenAI’s Tate conjecture for divisors (family 386), proved in Lean and replayed. Not the Clay problem.' },
      { tone: 'lean', head: 'full formula', text: 'The leading coefficient and finite Ш as well, in Tate’s formulation, in the same Lean theorem (FunctionFieldBSD), replayed. Statement written by OpenAI; there is no formal-conjectures version to compare it with.' },
    ],
  },
];

function KnownView({ preset: req }: { preset: Preset }) {
  const [sel, setSel] = useState<string | null>(null);

  // preset from a "see it" link: open one cell of the scoreboard
  useEffect(() => {
    if (!req || req.tab !== 'known') return;
    if (req.name === 'rank1') setSel('Analytic rank 1 (simple zero at s = 1)-0');
    if (req.name === 'open') setSel('Rank 2 or higher-0');
    if (req.name === 'formula') setSel('Every curve over Q-1');
    if (req.name === 'claimed') setSel('Analytic rank 1 (simple zero at s = 1)-1');
  }, [req]);
  return (
    <div>
      <Says
        see="A scoreboard of what is known. Green cells are proved and refereed, blue cells are 2026 claims with a Lean proof that an independent replay accepted, amber cells are claims that are manuscripts only or whose Lean proof nobody outside has replayed."
        tryThis="Click the green cell for curves with one independent point, then the blue cell for two or more: that is the December 2026 claim. Then click the formula cell next to it: the exact leading coefficient, claimed on 25 December and replayed by the 29th."
      />
      <div style={S.stats}>
        {(Object.keys(TONE) as Tone[]).filter((t) => ROWS.some((r) => r.cells.some((c) => c.tone === t))).map((t) => (
          <span key={t} style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
            <span style={{ width: 12, height: 12, borderRadius: 3, background: TONE[t].c, display: 'inline-block' }} />{TONE[t].t}
          </span>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 1fr) 2fr 2fr', gap: 8, fontSize: 13.5 }}>
        <div />
        <div style={{ color: 'var(--muted)', fontWeight: 600 }}>Weak BSD: rank = order of vanishing</div>
        <div style={{ color: 'var(--muted)', fontWeight: 600 }}>Strong BSD: the leading coefficient formula</div>
        {ROWS.map((r) => (
          <div key={r.label} style={{ display: 'contents' }}>
            <div style={{ color: 'var(--text)', alignSelf: 'center' }}>{r.label}</div>
            {r.cells.map((cell, j) => {
              const key = `${r.label}-${j}`;
              const on = sel === key;
              return (
                <button key={key} onClick={() => setSel(on ? null : key)} aria-pressed={on}
                  style={{ textAlign: 'left', cursor: 'pointer', padding: 10, borderRadius: 8, color: 'var(--text)', background: 'var(--bg-3)', borderWidth: 2, borderStyle: 'solid', borderColor: TONE[cell.tone].c, opacity: on || !sel ? 1 : 0.7 }}>
                  <div style={{ fontWeight: 600, color: TONE[cell.tone].c }}>{cell.head}</div>
                  {on && <div style={{ marginTop: 6, color: 'var(--text)', lineHeight: 1.45 }}>{cell.text}</div>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <p style={S.cap}>Click a cell for details. The rows overlap on purpose: the October 2026 claim is organised by Selmer corank (0 or 1 forces rank 0 or 1), the December claims cover every curve over Q at once. Blue means a machine-checked proof of a standard statement, independently replayed, that no referee has read yet; this site keeps such claims at 90, not 100.</p>
    </div>
  );
}

export default function BsdViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('count');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['count', 'points', 'known'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['count', 'Counting points (the original experiment)'], ['points', 'Rational points'], ['known', 'What is proved']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of the Birch and Swinnerton-Dyer conjecture">
      <div role="tablist" style={S.tabs}>
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>{l}</button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'count' && <CountView preset={preset} />}
        {mode === 'points' && <PointsView preset={preset} />}
        {mode === 'known' && <KnownView preset={preset} />}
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
  lbl: { display: 'inline-flex', gap: 8, alignItems: 'center', fontSize: 14, color: 'var(--text)' },
  stats: { display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 14, color: 'var(--muted)', margin: '8px 0' },
  num: { color: 'var(--accent)', fontFamily: 'var(--mono)' },
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
};
