import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'multiply' | 'records' | 'hard';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const MONO = 'var(--mono)';
const AMBER = '#f59e0b';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';
const PINK = '#f472b6';
const GREY = '#64748b';

/* ───────────── Small number-theory toolkit ───────────── */

/** Small deterministic PRNG so a seed gives the same primes every time. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isPrimeSmall(n: number): boolean {
  if (n < 2) return false;
  if (n % 2 === 0) return n === 2;
  for (let d = 3; d * d <= n; d += 2) if (n % d === 0) return false;
  return true;
}

/** A random prime with exactly `bits` bits (bits is at most 26, so plain trial division is enough to test it). */
function randomPrime(bits: number, rnd: () => number): number {
  const lo = 2 ** (bits - 1);
  for (;;) {
    let c = lo + Math.floor(rnd() * lo);
    if (c % 2 === 0) c += 1;
    if (c < 2 ** bits && isPrimeSmall(c)) return c;
  }
}

/** Trial division on plain numbers (exact below 2^53). Returns the smallest factor and how many divisions it tried. */
function trialDivision(n: number): { factor: number; steps: number } {
  if (n % 2 === 0) return { factor: 2, steps: 1 };
  let steps = 1;
  for (let d = 3; d * d <= n; d += 2) {
    steps++;
    if (n % d === 0) return { factor: d, steps };
  }
  return { factor: n, steps };
}

function gcdBig(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b];
  return a < 0n ? -a : a;
}

/** Pollard’s rho with Floyd cycle finding, on BigInt. One step is one iteration of the pair (x, y). */
function pollardRho(n: bigint): { factor: bigint; steps: number } {
  if (n % 2n === 0n) return { factor: 2n, steps: 1 };
  let steps = 0;
  for (let c = 1n; c < 40n; c++) {
    let x = 2n;
    let y = 2n;
    let d = 1n;
    while (d === 1n) {
      x = (x * x + c) % n;
      y = (y * y + c) % n;
      y = (y * y + c) % n;
      d = gcdBig(x > y ? x - y : y - x, n);
      steps++;
    }
    if (d !== n) return { factor: d, steps };
  }
  return { factor: n, steps };
}

function bitLength(n: bigint): number {
  return n.toString(2).length;
}

function fmtInt(v: number): string {
  if (v >= 1e9) return v.toExponential(2).replace('e+', '×10^');
  return Math.round(v).toLocaleString('en-US');
}

/* ───────────── Shared chart constants ───────────── */
const CW = 560;
const CH = 300;
const PAD = { l: 56, r: 16, t: 14, b: 40 };

/* ───────────── Tab 1: multiply vs factor ───────────── */
interface Run {
  bitsEach: number;
  p: number;
  q: number;
  trial: { factor: number; steps: number; ms: number };
  rho: { factor: bigint; steps: number; ms: number };
}

function runFactoring(bitsEach: number, seed: number): Run {
  const rnd = mulberry32(seed * 104729 + bitsEach);
  const p = randomPrime(bitsEach, rnd);
  let q = randomPrime(bitsEach, rnd);
  while (q === p) q = randomPrime(bitsEach, rnd);
  const n = p * q;
  const t0 = performance.now();
  const trial = trialDivision(n);
  const t1 = performance.now();
  const rho = pollardRho(BigInt(n));
  const t2 = performance.now();
  return { bitsEach, p, q, trial: { ...trial, ms: t1 - t0 }, rho: { ...rho, ms: t2 - t1 } };
}

function MultiplyView({ preset }: { preset: Preset }): ReactElement {
  const [bits, setBits] = useState(14);
  const [seed, setSeed] = useState(1);
  const [run, setRun] = useState<Run | null>(null);
  const [sweep, setSweep] = useState<Run[]>([]);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  const timers = useRef<number[]>([]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      timers.current.forEach((t) => clearTimeout(t));
    };
  }, []);

  // Multiplication is instant, so it is recomputed on every change.
  const product = useMemo(() => {
    const rnd = mulberry32(seed * 104729 + bits);
    const p = randomPrime(bits, rnd);
    let q = randomPrime(bits, rnd);
    while (q === p) q = randomPrime(bits, rnd);
    return { p, q, n: BigInt(p) * BigInt(q) };
  }, [bits, seed]);

  // A new choice makes any earlier factoring result stale (unless a preset just produced it).
  const keep = useRef<string | null>(null);
  useEffect(() => {
    if (keep.current === `${bits}:${seed}`) return;
    setRun(null);
  }, [bits, seed]);

  // presets from a "see it" link: a quick product, factoring a 40-bit product, or the size sweep
  useEffect(() => {
    if (!preset || preset.tab !== 'multiply') return;
    if (preset.name === 'sweep') {
      timers.current.forEach((t) => clearTimeout(t));
      doSweep();
    } else if (preset.name === 'factor') {
      keep.current = '20:1';
      setBits(20); setSeed(1);
      setRun(runFactoring(20, 1));
    } else {
      keep.current = null;
      setBits(14); setSeed(1);
    }
  }, [preset]);

  const doFactor = () => {
    setBusy(true);
    const id = window.setTimeout(() => {
      if (!alive.current) return;
      setRun(runFactoring(bits, seed));
      setBusy(false);
    }, 20);
    timers.current.push(id);
  };

  const doSweep = () => {
    setBusy(true);
    setSweep([]);
    const sizes = [6, 8, 10, 12, 14, 16, 18, 20, 22, 24];
    let i = 0;
    const next = () => {
      if (!alive.current) return;
      if (i >= sizes.length) {
        setBusy(false);
        return;
      }
      const r = runFactoring(sizes[i], 7);
      setSweep((s) => [...s, r]);
      i++;
      timers.current.push(window.setTimeout(next, 10));
    };
    timers.current.push(window.setTimeout(next, 20));
  };

  const xs = (b: number) => PAD.l + ((b * 2 - 12) / (48 - 12)) * (CW - PAD.l - PAD.r);
  const ymaxLog = 7.5;
  const ys = (v: number) => PAD.t + (1 - Math.log10(Math.max(1, v)) / ymaxLog) * (CH - PAD.t - PAD.b);
  const pathOf = (key: 'trial' | 'rho') => sweep.map((r, i) => `${i ? 'L' : 'M'}${xs(r.bitsEach).toFixed(1)},${ys(r[key].steps).toFixed(1)}`).join(' ');

  return (
    <div>
      <Says
        see="Two secret prime numbers and the big number you get by multiplying them. Multiplying shows up instantly. Pulling the two primes back out is the slow part."
        tryThis="Drag the slider to bigger primes, press 'Now factor the product', then run the size sweep. Notice the work explodes while multiplying stays instant."
      />
      <div style={S.row} role="group" aria-label="Choose the size of the two primes">
        <label style={S.lbl}>
          Each prime has <span style={S.num}>{bits}</span> bits
          <input type="range" min={6} max={24} step={1} value={bits} aria-label="Bits per prime" onChange={(e) => setBits(Number(e.target.value))} />
        </label>
        <button style={S.btn} onClick={() => setSeed((s) => s + 1)}>Pick other primes</button>
      </div>
      <div style={S.stats} aria-live="polite" role="status">
        <span>p = <span style={S.num}>{product.p.toLocaleString('en-US')}</span></span>
        <span>q = <span style={S.num}>{product.q.toLocaleString('en-US')}</span></span>
        <span>
          p × q = <span style={S.num}>{product.n.toString()}</span> ({bitLength(product.n)} bits), computed in a blink
        </span>
      </div>
      <div style={S.row}>
        <button style={S.btn} onClick={doFactor} disabled={busy}>{busy ? 'Working…' : 'Now factor the product'}</button>
        <button style={S.btn} onClick={doSweep} disabled={busy}>Run the size sweep (6 to 24 bits per prime)</button>
      </div>
      {run && (
        <div style={S.cards} aria-live="polite">
          <div style={{ ...S.card, borderColor: AMBER }}>
            <div style={S.cardH}>Trial division</div>
            <div style={S.cardV}>{fmtInt(run.trial.steps)}</div>
            <div style={S.cardS}>divisions tried, {run.trial.ms.toFixed(1)} ms, found {run.trial.factor.toLocaleString('en-US')}</div>
          </div>
          <div style={{ ...S.card, borderColor: BLUE }}>
            <div style={S.cardH}>Pollard’s rho</div>
            <div style={S.cardV}>{fmtInt(run.rho.steps)}</div>
            <div style={S.cardS}>iterations, {run.rho.ms.toFixed(1)} ms, found {run.rho.factor.toString()}</div>
          </div>
        </div>
      )}
      <svg
        viewBox={`0 0 ${CW} ${CH}`} role="img"
        aria-label="Chart on a logarithmic scale of steps against the size of the number being factored, from 12 to 48 bits. Trial division grows roughly like the square root of the number, Pollard rho like its fourth root. Both lines are straight on a log scale, which means exponential growth in the number of bits. Run the size sweep to draw them."
        style={S.svg}
      >
        {[0, 1, 2, 3, 4, 5, 6, 7].map((e) => (
          <g key={e}>
            <line x1={PAD.l} x2={CW - PAD.r} y1={ys(10 ** e)} y2={ys(10 ** e)} stroke="var(--line)" strokeWidth="1" />
            <text x={PAD.l - 6} y={ys(10 ** e) + 4} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{`1e${e}`}</text>
          </g>
        ))}
        {[12, 20, 28, 36, 44].map((k) => (
          <text key={k} x={PAD.l + ((k - 12) / 36) * (CW - PAD.l - PAD.r)} y={CH - 22} textAnchor="middle" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{k}</text>
        ))}
        <text x={(PAD.l + CW - PAD.r) / 2} y={CH - 6} textAnchor="middle" fontSize="12" fill="var(--muted)">bits of the number N = p × q</text>
        {sweep.length === 0 && (
          <text x={(PAD.l + CW - PAD.r) / 2} y={CH / 2} textAnchor="middle" fontSize="13" fill="var(--muted)">Press “Run the size sweep” to measure both methods</text>
        )}
        {sweep.length > 1 && <path d={pathOf('trial')} fill="none" stroke={AMBER} strokeWidth="2.5" />}
        {sweep.length > 1 && <path d={pathOf('rho')} fill="none" stroke={BLUE} strokeWidth="2.5" />}
        {sweep.map((r) => (
          <g key={r.bitsEach}>
            <circle cx={xs(r.bitsEach)} cy={ys(r.trial.steps)} r="4" fill={AMBER} />
            <circle cx={xs(r.bitsEach)} cy={ys(r.rho.steps)} r="4" fill={BLUE} />
          </g>
        ))}
        {sweep.length > 0 && (
          <g fontSize="12" fontFamily={MONO}>
            <text x={PAD.l + 8} y={PAD.t + 14} fill={AMBER}>trial division</text>
            <text x={PAD.l + 8} y={PAD.t + 30} fill={BLUE}>Pollard’s rho</text>
          </g>
        )}
      </svg>
      <p style={S.cap}>
        Multiplying the two primes is a single operation. Undoing it means searching. Trial division tries divisors up to the square root of N, so every 2 extra bits of N multiply its work by about 2 (steps grow like 2^(bits/2)). Pollard’s rho needs about N^(1/4) iterations, which is 2^(bits/4), much better, and still exponential in the number of bits. Both run live in your browser on random semiprimes (a prime pair is picked from a fixed seed, so the same settings give the same numbers). The step counts are exact and repeatable. The milliseconds depend on your machine. The best known classical method, the number field sieve, is far subtler and only pays off above roughly 100 digits (see the other tabs). A real RSA modulus has 2,048 bits, which is 1,024 bits per prime, a size at which trial division and rho are both hopeless.
      </p>
    </div>
  );
}

/* ───────────── Tab 2: record ladder ───────────── */
interface Rec {
  id: string;
  bits: number;
  year: number; // fractional year of the factoring date
  date: string;
  who: string;
  cost: string;
  record: boolean; // false: not a new bit-length record
}

// Dates and sizes from Wikipedia “RSA numbers” (raw wikitext). RSA-768 is dated 2009-12-12, RSA-240 2019-11, RSA-250 2020-02-28.
const RECS: Rec[] = [
  { id: 'RSA-129', bits: 426, year: 1994.25, date: '1994-04', who: 'Atkins, Graff, Lenstra, Leyland and volunteers', cost: 'about 1,600 computers over the Internet (quadratic sieve)', record: true },
  { id: 'RSA-155', bits: 512, year: 1999.64, date: '1999-08-22', who: 'te Riele and team', cost: 'six months, number field sieve', record: true },
  { id: 'RSA-768', bits: 768, year: 2009.95, date: '2009-12-12', who: 'Kleinjung, Aoki, Franke, Lenstra, Thomé and others', cost: 'about two years of computation', record: true },
  { id: 'RSA-240', bits: 795, year: 2019.88, date: '2019-11', who: 'Boudot, Gaudry, Guillevic, Heninger, Thomé, Zimmermann', cost: 'about 900 core-years (2.1 GHz Xeon Gold 6130)', record: true },
  { id: 'RSA-250', bits: 829, year: 2020.16, date: '2020-02-28', who: 'Boudot, Gaudry, Guillevic, Heninger, Thomé, Zimmermann', cost: 'about 2,700 core-years (same reference CPU)', record: true },
  { id: 'RSA-260', bits: 862, year: 2026.67, date: '2026-09-03', who: 'Eric Lu with Devin agents (Cognition)', cost: 'about 4,900 GPU-days, about $400k (author’s estimate)', record: true },
  { id: 'RSA-896', bits: 896, year: 2026.72, date: '2026-09-19', who: 'Stephen A. Weis with Claude', cost: 'about 30 GPU-years over 10 days (author’s account)', record: true },
  { id: 'RSA-270', bits: 895, year: 2026.86, date: '2026-11-12', who: 'Eric Lu (Cognition)', cost: 'not stated in the sources I read', record: false },
];

function RecordView({ preset }: { preset: Preset }): ReactElement {
  const [sel, setSel] = useState('RSA-896');
  // presets from a "see it" link: the 1994 start, or the 2026 records
  useEffect(() => {
    if (!preset || preset.tab !== 'records') return;
    setSel(preset.name === 'first' ? 'RSA-129' : preset.name === 'ai-2026' ? 'RSA-260' : 'RSA-896');
  }, [preset]);
  const item = RECS.find((r) => r.id === sel) ?? RECS[0];
  const x0 = 1990;
  const x1 = 2030;
  const yMin = 400;
  const yMax = 2200;
  const x = (yr: number) => PAD.l + ((yr - x0) / (x1 - x0)) * (CW - PAD.l - PAD.r);
  const y = (b: number) => PAD.t + (1 - (b - yMin) / (yMax - yMin)) * (CH - PAD.t - PAD.b);
  const pathD = RECS.filter((r) => r.record).map((r, i) => `${i ? 'L' : 'M'}${x(r.year).toFixed(1)},${y(r.bits).toFixed(1)}`).join(' ');
  return (
    <div>
      <Says
        see="A timeline of the biggest locks people have ever picked open, one dot per record. The pink line at the top is the size real websites use today."
        tryThis="Click the dots one by one, from the oldest to the newest. Notice how the 2026 dots jumped up fast, yet all of them still sit far below the pink line."
      />
      <svg
        viewBox={`0 0 ${CW} ${CH}`} role="img"
        aria-label="Chart of public RSA Factoring Challenge records, in bits, against year from 1990 to 2030. The record rises from 426 bits in 1994 to 512 in 1999, 768 in 2009, 795 in 2019, 829 in 2020 and 896 in 2026. The line for 2048 bits sits far above all of them."
        style={S.svg}
      >
        {[512, 768, 1024, 1536, 2048].map((b) => (
          <g key={b}>
            <line x1={PAD.l} x2={CW - PAD.r} y1={y(b)} y2={y(b)} stroke="var(--line)" strokeWidth="1" strokeDasharray={b === 2048 ? '0' : '3 4'} />
            <text x={PAD.l - 6} y={y(b) + 4} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{b}</text>
          </g>
        ))}
        {[1990, 2000, 2010, 2020, 2030].map((k) => (
          <text key={k} x={x(k)} y={CH - 22} textAnchor="middle" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{k}</text>
        ))}
        <text x={(PAD.l + CW - PAD.r) / 2} y={CH - 6} textAnchor="middle" fontSize="12" fill="var(--muted)">year of the factorization</text>
        <line x1={PAD.l} x2={CW - PAD.r} y1={y(2048)} y2={y(2048)} stroke={PINK} strokeWidth="2" />
        <text x={CW - PAD.r - 4} y={y(2048) - 6} textAnchor="end" fontSize="12" fill={PINK} fontFamily={MONO}>RSA-2048: deployed key size</text>
        <text x={CW - PAD.r - 4} y={y(1024) - 6} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily={MONO}>1024: deprecated since 2013 (per Cognition)</text>
        <path d={pathD} fill="none" stroke={BLUE} strokeWidth="2" />
        {RECS.map((r) => (
          <circle
            key={r.id}
            cx={x(r.year)} cy={y(r.bits)} r={sel === r.id ? 7 : 5}
            fill={r.record ? (r.year > 2025 ? AMBER : BLUE) : 'none'}
            stroke={r.record ? 'none' : AMBER} strokeWidth="2"
          />
        ))}
        <text x={x(1994.25) + 8} y={y(426) + 14} fontSize="11" fill="var(--muted)" fontFamily={MONO}>RSA-129</text>
        <text x={x(2009.95) - 6} y={y(768) - 10} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily={MONO}>RSA-768</text>
        <text x={x(2026.7) - 10} y={y(896) - 12} textAnchor="end" fontSize="11" fill={AMBER} fontFamily={MONO}>2026: 862, 895, 896</text>
      </svg>
      <ul style={S.chips} aria-label="Pick a record">
        {RECS.map((r) => (
          <li key={r.id} style={{ listStyle: 'none' }}>
            <button
              onClick={() => setSel(r.id)}
              aria-pressed={sel === r.id}
              style={{ ...S.btn, borderColor: sel === r.id ? 'var(--accent)' : 'var(--line)', color: r.year > 2025 ? AMBER : 'var(--text)', fontFamily: MONO, fontSize: 13 }}
            >
              {r.id}
            </button>
          </li>
        ))}
      </ul>
      <div style={S.detail} aria-live="polite" role="status">
        <div style={{ fontWeight: 600 }}>{item.id}: {item.bits} bits, {item.date}</div>
        <div style={{ color: 'var(--muted)', margin: '4px 0' }}>Factored by {item.who}.</div>
        <div>Effort: {item.cost}.{!item.record ? ' Not a new record: RSA-896 (896 bits) had already been factored on 2026-09-19. Wikipedia lists it as filling a gap between the earlier records.' : ''}</div>
      </div>
      <p style={S.cap}>
        Only public RSA Factoring Challenge numbers that I could check in the Wikipedia table of RSA numbers (sizes and dates) are plotted, and only the points that set a new bit-length record are joined by the line. Intermediate records are left out (RSA-140, RSA-160, RSA-576, RSA-640, RSA-704 and others). The costs are in different units (core-years on a CPU, GPU-days on a GPU) and come from the teams themselves, so they cannot be compared one to one. What the chart shows: after RSA-250 in 2020 the record stood still for six years, then moved by 33 bits in a few weeks of 2026, using GPUs and AI coding agents for the engineering. Even so, 896 bits is less than half of 2048, and the distance is not a small step: see the next tab.
      </p>
    </div>
  );
}

/* ───────────── Tab 3: how hard is 2048? ───────────── */
const C_GNFS = Math.cbrt(64 / 9);
/** ln of the heuristic GNFS cost, dropping the o(1) term: exp(c (ln N)^(1/3) (ln ln N)^(2/3)). */
function lnCost(bits: number): number {
  const lnN = bits * Math.LN2;
  return C_GNFS * Math.cbrt(lnN) * Math.pow(Math.log(lnN), 2 / 3);
}
const ANCHOR_BITS = 862;
const ANCHOR_GPU_DAYS = 4900; // Cognition’s own estimate for RSA-260
/** log10 of the cost relative to the anchor. */
function log10Rel(bits: number): number {
  return (lnCost(bits) - lnCost(ANCHOR_BITS)) / Math.LN10;
}

function HardView({ preset }: { preset: Preset }): ReactElement {
  const [bits, setBits] = useState(1024);
  // presets from a "see it" link: an old 1024-bit lock, or today's 2048-bit lock
  useEffect(() => {
    if (!preset || preset.tab !== 'hard') return;
    setBits(preset.name === 'rsa2048' ? 2048 : 1024);
  }, [preset]);
  const bMin = 512;
  const bMax = 3072;
  const yTop = 18; // log10 of the multiplier, top of the chart
  const x = (b: number) => PAD.l + ((b - bMin) / (bMax - bMin)) * (CW - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - Math.min(Math.max(v, 0), yTop) / yTop) * (CH - PAD.t - PAD.b);
  const pts = (f: (b: number) => number) => {
    const out: string[] = [];
    for (let i = 0; i <= 80; i++) {
      const b = bMin + ((bMax - bMin) * i) / 80;
      out.push(`${i ? 'L' : 'M'}${x(b).toFixed(1)},${y(f(b)).toFixed(1)}`);
    }
    return out.join(' ');
  };
  const doubling = (b: number) => (b - ANCHOR_BITS) * Math.log10(2);
  const gnfs = (b: number) => Math.max(0, log10Rel(b));
  const rel = log10Rel(bits);
  const mult = 10 ** rel;
  const showDays = bits <= 1100;
  const rel1024 = 10 ** log10Rel(1024);
  const ratio2048over1024 = (lnCost(2048) - lnCost(1024)) / Math.LN10;
  const marks: [number, string][] = [[862, 'RSA-260'], [1024, '1024'], [2048, '2048']];
  return (
    <div>
      <Says
        see="A chart of how much more work a bigger lock needs, compared with the biggest lock opened in 2026. The blue curve is the real best method. The dashed orange line is a common myth."
        tryThis="Slide the size from 1024 up to 2048 and watch the work figure. Notice it grows by about a billion times, far more than the 2026 records gained."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          Modulus size = <span style={S.num}>{bits}</span> bits
          <input type="range" min={bMin} max={bMax} step={2} value={bits} aria-label="Modulus size in bits" onChange={(e) => setBits(Number(e.target.value))} />
        </label>
      </div>
      <div style={S.cards} aria-live="polite">
        <div style={{ ...S.card, borderColor: BLUE }}>
          <div style={S.cardH}>GNFS work compared with RSA-260</div>
          <div style={S.cardV}>{rel < 3 ? `${mult.toFixed(mult < 10 ? 2 : 0)}×` : `10^${rel.toFixed(1)}×`}</div>
          <div style={S.cardS}>bare heuristic formula, illustrative</div>
        </div>
        <div style={{ ...S.card, borderColor: AMBER }}>
          <div style={S.cardH}>If every extra bit doubled the work</div>
          <div style={S.cardV}>{bits <= ANCHOR_BITS ? '1×' : `10^${doubling(bits).toFixed(1)}×`}</div>
          <div style={S.cardS}>the common myth; not how GNFS scales</div>
        </div>
        <div style={{ ...S.card, borderColor: GREEN }}>
          <div style={S.cardH}>Scaled from Cognition’s 4,900 GPU-days</div>
          <div style={S.cardV}>{showDays ? `${fmtInt(ANCHOR_GPU_DAYS * mult)} GPU-days` : 'not shown'}</div>
          <div style={S.cardS}>{showDays ? 'rough scaling only' : 'no 2048-bit figure is claimed here'}</div>
        </div>
      </div>
      <svg
        viewBox={`0 0 ${CW} ${CH}`} role="img"
        aria-label={`Chart of the base-10 logarithm of the relative cost of factoring against modulus size from 512 to 3072 bits, anchored at 862 bits. The straight amber line is the myth that each bit doubles the cost. The blue curve is the number field sieve heuristic, which bends: it is about 1.9 orders of magnitude above the anchor at 1024 bits and about 11 at 2048 bits. At ${bits} bits the curve reads ${rel.toFixed(1)} orders of magnitude.`}
        style={S.svg}
      >
        {[0, 3, 6, 9, 12, 15, 18].map((e) => (
          <g key={e}>
            <line x1={PAD.l} x2={CW - PAD.r} y1={y(e)} y2={y(e)} stroke="var(--line)" strokeWidth="1" />
            <text x={PAD.l - 6} y={y(e) + 4} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{`1e${e}`}</text>
          </g>
        ))}
        {[512, 1024, 1536, 2048, 2560, 3072].map((k) => (
          <text key={k} x={x(k)} y={CH - 22} textAnchor="middle" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{k}</text>
        ))}
        <text x={(PAD.l + CW - PAD.r) / 2} y={CH - 6} textAnchor="middle" fontSize="12" fill="var(--muted)">modulus size in bits (cost relative to RSA-260, log scale)</text>
        {marks.map(([b, l]) => (
          <g key={b}>
            <line x1={x(b)} x2={x(b)} y1={PAD.t} y2={CH - PAD.b} stroke={b === 2048 ? PINK : GREY} strokeDasharray="3 4" opacity="0.7" />
            <text x={b === 862 ? x(b) - 4 : x(b) + 4} y={PAD.t + 12} textAnchor={b === 862 ? 'end' : 'start'} fontSize="11" fill={b === 2048 ? PINK : 'var(--muted)'} fontFamily={MONO}>{l}</text>
          </g>
        ))}
        <path d={pts(doubling)} fill="none" stroke={AMBER} strokeWidth="2" strokeDasharray="6 4" />
        <path d={pts(gnfs)} fill="none" stroke={BLUE} strokeWidth="2.5" />
        <line x1={x(bits)} x2={x(bits)} y1={PAD.t} y2={CH - PAD.b} stroke="var(--accent)" strokeDasharray="4 4" opacity="0.8" />
        <circle cx={x(bits)} cy={y(gnfs(bits))} r="5" fill={BLUE} />
        <text x={PAD.l + 8} y={PAD.t + 30} fontSize="12" fill={BLUE} fontFamily={MONO}>GNFS heuristic</text>
        <text x={PAD.l + 8} y={PAD.t + 46} fontSize="12" fill={AMBER} fontFamily={MONO}>“doubling per bit” myth</text>
      </svg>
      <p style={S.cap}>
        The number field sieve has heuristic cost exp((c + o(1)) (ln N)^(1/3) (ln ln N)^(2/3)) with c = (64/9)^(1/3) ≈ {C_GNFS.toFixed(2)}. This chart sets the o(1) term to zero, so it is a shape, not a prediction, and it ignores memory and the linear algebra stage, which scale differently in practice. It is anchored at the one real data point from the 2026 work: Cognition’s own estimate of about 4,900 GPU-days for the 862-bit RSA-260. With the bare formula, RSA-1024 comes out about {rel1024.toFixed(0)} times more work, matching the “78 times” in Cognition’s post, which is how that post arrives at roughly $30 million per 1024-bit number at market GPU prices (their estimate, not a measurement). Going from 1024 to 2048 bits multiplies the work by about 10^{ratio2048over1024.toFixed(1)}, close to the “roughly a billion times harder” that post states. Two things follow. Each extra bit does not double the cost (that would be the dashed line, which shoots off the chart), and 2048 stays far away: a 10x cheaper siever shifts the curve down by one order of magnitude, not by the nine that separate 1024 from 2048. Neither author claims otherwise: Weis writes that the work “does not impact the security of deployed RSA-2048 keys”.
      </p>
    </div>
  );
}

/* ───────────── Container ───────────── */
export default function FactoringViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('multiply');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['multiply', 'records', 'hard'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['multiply', 'Multiply vs factor'], ['records', 'Record ladder'], ['hard', 'How hard is 2048?']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of integer factoring and RSA">
      <div role="tablist" style={S.tabs} aria-label="Views">
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'multiply' && <MultiplyView preset={preset} />}
        {mode === 'records' && <RecordView preset={preset} />}
        {mode === 'hard' && <HardView preset={preset} />}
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
  stats: { display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 14, color: 'var(--muted)', margin: '8px 0', wordBreak: 'break-all' },
  num: { color: 'var(--accent)', fontFamily: 'var(--mono)' },
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
  btn: { background: 'var(--bg-3)', color: 'var(--text)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer', fontSize: 14 },
  svg: { width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 },
  cards: { display: 'flex', gap: 12, flexWrap: 'wrap', margin: '0 0 10px' },
  card: { flex: '1 1 200px', background: 'var(--bg-3)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '8px 12px' },
  cardH: { fontSize: 13, color: 'var(--muted)' },
  cardV: { fontSize: 22, fontFamily: 'var(--mono)', color: 'var(--text)', wordBreak: 'break-word' },
  cardS: { fontSize: 12.5, color: 'var(--muted)' },
  chips: { display: 'flex', gap: 6, flexWrap: 'wrap', padding: 0, margin: '10px 0' },
  detail: { background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8, padding: '10px 14px', fontSize: 14, lineHeight: 1.5 },
};
