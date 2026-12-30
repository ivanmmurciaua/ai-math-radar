import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'pairs' | 'comet' | 'alpha';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

/* Core number theory (checked in a Node test: r(100) = 6 unordered pairs,
   r(10^6) = 5402, and the Hardy-Littlewood prediction within a few percent). */

const C2 = 0.6601618158468696; // Hardy-Littlewood twin prime constant, 0.66016181584686957...
const SIEVE_MAX = 1_000_000;

let cache: { comp: Uint8Array; spf: Int32Array } | null = null;
/** comp[i] = 1 when i is not prime (0 and 1 count as not prime); spf = smallest prime factor. */
function sieve() {
  if (cache) return cache;
  const comp = new Uint8Array(SIEVE_MAX + 1);
  const spf = new Int32Array(SIEVE_MAX + 1);
  comp[0] = comp[1] = 1;
  for (let i = 2; i <= SIEVE_MAX; i++) {
    if (spf[i] === 0) {
      for (let j = i; j <= SIEVE_MAX; j += i) if (spf[j] === 0) spf[j] = i;
    }
  }
  for (let i = 2; i <= SIEVE_MAX; i++) comp[i] = spf[i] === i ? 0 : 1;
  cache = { comp, spf };
  return cache;
}

/** Unordered Goldbach pairs p <= q, p + q = n. */
function goldbachPairs(n: number): [number, number][] {
  const { comp } = sieve();
  const out: [number, number][] = [];
  for (let p = 2; p <= n / 2; p++) if (!comp[p] && !comp[n - p]) out.push([p, n - p]);
  return out;
}

/** r(n) for every n up to N (index n), counting unordered pairs p <= q. */
function goldbachCounts(N: number): Int32Array {
  const { comp } = sieve();
  const primes: number[] = [];
  for (let i = 2; i <= N; i++) if (!comp[i]) primes.push(i);
  const r = new Int32Array(N + 1);
  for (let i = 0; i < primes.length; i++) {
    const p = primes[i];
    for (let j = i; j < primes.length; j++) {
      const s = p + primes[j];
      if (s > N) break;
      r[s]++;
    }
  }
  return r;
}

/** Simpson integral of 1/(ln t ln(n-t)) over [2, n-2]: the refined Hardy-Littlewood main term. */
function hlIntegral(n: number): number {
  const a = 2, b = n - 2, m = 400;
  const f = (t: number) => 1 / (Math.log(t) * Math.log(n - t));
  const h = (b - a) / m;
  let s = f(a) + f(b);
  for (let k = 1; k < m; k++) s += f(a + k * h) * (k % 2 ? 4 : 2);
  return (s * h) / 3;
}

/** Hardy-Littlewood prediction for the unordered count: C2 * prod_{p | n, p odd} (p-1)/(p-2) * integral. */
function hlPredict(n: number): number {
  let m = n, prod = 1;
  while (m % 2 === 0) m /= 2;
  for (let p = 3; p * p <= m; p += 2) {
    if (m % p === 0) {
      prod *= (p - 1) / (p - 2);
      while (m % p === 0) m /= p;
    }
  }
  if (m > 1) prod *= (m - 1) / (m - 2);
  return C2 * prod * hlIntegral(n);
}

/** 1+alpha representations: N = p + r q, q prime, r = 1 or prime, r <= q^(alpha-1). Counts the primes p < N that work. */
function alphaCount(n: number, alpha: number) {
  const { comp, spf } = sieve();
  let primes = 0, ok = 0, exact = 0;
  const examples: string[] = [];
  for (let p = 2; p < n; p++) {
    if (comp[p]) continue;
    primes++;
    const m = n - p;
    if (m < 2) continue;
    if (!comp[m]) { ok++; exact++; if (examples.length < 6) examples.push(`${p} + ${m}`); continue; }
    const r = spf[m], q = m / r;
    if (!comp[q] && q >= r && r <= Math.pow(q, alpha - 1)) {
      ok++;
      if (examples.length < 6) examples.push(`${p} + ${r}·${q}`);
    }
  }
  return { primes, ok, exact, examples };
}

const fmtInt = (v: number) => String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

function useCanvas(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, deps: unknown[]) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const render = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = c.clientWidth, h = c.clientHeight;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      draw(ctx, w, h);
    };
    render();
    const ro = new ResizeObserver(render);
    ro.observe(c);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

/* ───────────── Mode 1: partitions of one even number ───────────── */
function PairsView({ preset }: { preset: Preset }) {
  const [txt, setTxt] = useState('100');

  // preset from a "see it" link: n = 100 (six pairs) or n = 1,000,000 (thousands of pairs)
  useEffect(() => {
    if (!preset || preset.tab !== 'pairs') return;
    if (preset.name === 'n100') setTxt('100');
    else if (preset.name === 'million') setTxt('1000000');
  }, [preset]);
  const v = parseInt(txt, 10);
  const valid = /^\d{1,7}$/.test(txt.trim()) && v >= 4 && v <= SIEVE_MAX && v % 2 === 0;
  const pairs = useMemo(() => (valid ? goldbachPairs(v) : []), [valid, v]);

  const W = 900, H = 230, pl = 24, pr = 24, base = 190;
  const x = (t: number) => pl + (t / v) * (W - pl - pr);
  const shown = pairs.length > 60 ? pairs.filter((_, i) => i % Math.ceil(pairs.length / 60) === 0) : pairs;

  return (
    <div>
      <Says
        see="Each arc joins two prime numbers that add up to the even number you picked. More arcs mean more ways to build that number."
        tryThis="Press 100 and count six arcs. Then press 1,000,000: there are thousands of ways, so a number with no way at all looks very unlikely."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          even n (4 to 1,000,000)
          <input style={S.input} value={txt} onChange={(e) => setTxt(e.target.value)} inputMode="numeric" aria-label="Even number" />
        </label>
        {[100, 1000, 10000, 123456, 1000000].map((c) => (
          <button key={c} style={S.chip} onClick={() => setTxt(String(c))}>{fmtInt(c)}</button>
        ))}
      </div>
      {!valid && <p style={S.err}>Enter an even number between 4 and 1,000,000.</p>}
      {valid && (
        <>
          <div style={S.stats}>
            <span>r(n) = <b style={S.num}>{fmtInt(pairs.length)}</b> unordered pairs p ≤ q ({fmtInt(2 * pairs.length - (pairs.some(([p, q]) => p === q) ? 1 : 0))} ordered)</span>
            <span>smallest p: <b style={S.num}>{pairs[0]?.[0]}</b></span>
          </div>
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Goldbach partitions of ${v}: ${pairs.length} pairs`} style={{ width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', borderRadius: 8, border: '1px solid var(--line)' }}>
            <line x1={pl} x2={W - pr} y1={base} y2={base} stroke="var(--line)" />
            <text x={pl} y={H - 6} fontSize="11" fill="var(--muted)" fontFamily="var(--mono)">0</text>
            <text x={W - pr} y={H - 6} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily="var(--mono)">{fmtInt(v)}</text>
            {shown.map(([p, q], i) => {
              const x1 = x(p), x2 = x(q);
              const h = Math.min(base - 12, (x2 - x1) * 0.45 + 4);
              return (
                <g key={i}>
                  <path d={`M${x1.toFixed(1)},${base} Q${((x1 + x2) / 2).toFixed(1)},${(base - 2 * h).toFixed(1)} ${x2.toFixed(1)},${base}`} fill="none" stroke="var(--accent)" strokeWidth="1.2" opacity="0.7" />
                  <circle cx={x1} cy={base} r="2.6" fill="var(--accent-2)" />
                  <circle cx={x2} cy={base} r="2.6" fill="var(--accent-2)" />
                </g>
              );
            })}
          </svg>
          <p style={S.cap}>
            Each arc joins two primes that add up to n. {pairs.length > 60 ? `Only about 60 of the ${fmtInt(pairs.length)} arcs are drawn. ` : ''}
            The conjecture says there is at least one arc for every even n ≥ 4; in practice the count keeps growing.
          </p>
          <div style={{ ...S.mono, maxHeight: 130, overflow: 'auto' }}>
            {pairs.slice(0, 200).map(([p, q]) => `${p} + ${q}`).join('   ')}{pairs.length > 200 ? '   …' : ''}
          </div>
        </>
      )}
    </div>
  );
}

/* ───────────── Mode 2: the Goldbach comet ───────────── */
function CometView({ preset }: { preset: Preset }) {
  const [N, setN] = useState(20000);
  const [curves, setCurves] = useState(true);

  // preset from a "see it" link: look at many more even numbers, with the prediction curves on
  useEffect(() => {
    if (preset && preset.tab === 'comet' && preset.name === 'wide') { setN(100000); setCurves(true); }
  }, [preset]);
  const r = useMemo(() => goldbachCounts(N), [N]);
  const maxR = useMemo(() => { let m = 0; for (let n = 4; n <= N; n += 2) if (r[n] > m) m = r[n]; return m; }, [r, N]);
  const pred = useMemo(() => {
    // Baseline: n with no odd prime factor (empty product); times 2 for 3 | n.
    const pts: [number, number][] = [];
    const step = Math.max(2, Math.round(N / 200 / 2) * 2);
    for (let n = 8; n <= N; n += step) pts.push([n, C2 * hlIntegral(n)]);
    return pts;
  }, [N]);
  // Accuracy check: mean of r(n) / prediction over even n in the top half.
  const ratio = useMemo(() => {
    let s = 0, c = 0;
    for (let n = Math.max(100, Math.floor(N / 2) - (Math.floor(N / 2) % 2)); n <= N; n += 2) { s += r[n] / hlPredict(n); c++; }
    return c ? s / c : 0;
  }, [r, N]);

  const ref = useCanvas((ctx, w, h) => {
    const pl = 46, pr = 10, pt = 10, pb = 28;
    const yMax = Math.max(maxR, ...pred.map((p) => p[1] * 2)) * 1.05;
    const X = (n: number) => pl + (n / N) * (w - pl - pr);
    const Y = (v: number) => pt + (1 - v / yMax) * (h - pt - pb);
    ctx.font = '11px monospace';
    ctx.fillStyle = '#8b949e';
    ctx.strokeStyle = 'rgba(139,148,158,0.25)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const v = (yMax * i) / 4;
      ctx.beginPath(); ctx.moveTo(pl, Y(v)); ctx.lineTo(w - pr, Y(v)); ctx.stroke();
      ctx.textAlign = 'right'; ctx.fillText(String(Math.round(v)), pl - 5, Y(v) + 4);
    }
    ctx.textAlign = 'center';
    for (let i = 0; i <= 4; i++) ctx.fillText(fmtInt(Math.round((N * i) / 4)), X((N * i) / 4), h - 8);
    const colours = ['#34d399', '#7aa2f7']; // multiples of 3 (upper band), the rest
    for (let n = 4; n <= N; n += 2) {
      const k = n % 3 === 0 ? 0 : 1;
      ctx.fillStyle = colours[k];
      ctx.globalAlpha = 0.55;
      ctx.fillRect(X(n) - 0.6, Y(r[n]) - 0.6, 1.4, 1.4);
    }
    ctx.globalAlpha = 1;
    if (curves) {
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fbbf24';
      ctx.beginPath();
      pred.forEach(([n, v], i) => (i ? ctx.lineTo(X(n), Y(v)) : ctx.moveTo(X(n), Y(v))));
      ctx.stroke();
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      pred.forEach(([n, v], i) => (i ? ctx.lineTo(X(n), Y(2 * v)) : ctx.moveTo(X(n), Y(2 * v))));
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }, [N, r, curves, pred, maxR]);

  return (
    <div>
      <Says
        see="One dot for each even number, placed higher when it has more ways to be a sum of two primes. The dots rise in bands, like a comet tail."
        tryThis="Slide the limit to the right and watch the dots keep rising. The lowest dot never touches zero, which is why people believe the guess."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          even n up to
          <input type="range" min={2000} max={100000} step={2000} value={N} onChange={(e) => setN(Number(e.target.value))} aria-label="Upper limit" />
          <b style={S.num}>{fmtInt(N)}</b>
        </label>
        <label style={S.lbl}>
          <input type="checkbox" checked={curves} onChange={(e) => setCurves(e.target.checked)} /> Hardy–Littlewood curves
        </label>
      </div>
      <div style={S.stats}>
        <span>min r(n) for n ≥ 4: <b style={S.num}>{(() => { let m = Infinity; for (let n = 4; n <= N; n += 2) if (r[n] < m) m = r[n]; return m; })()}</b> (never 0)</span>
        <span>max: <b style={S.num}>{maxR}</b></span>
        <span>mean r(n) / prediction (upper half): <b style={S.num}>{ratio.toFixed(3)}</b></span>
      </div>
      <canvas ref={ref} style={{ ...S.canvas, height: 360 }} role="img" aria-label="Goldbach comet: number of prime pairs for each even n" />
      <p style={S.cap}>
        Each dot is an even n with its count r(n) of unordered pairs. Green dots are multiples of 3, blue dots are the rest: multiples of 3 have about twice as many pairs: if 3 divides n, then p and n−p are both divisible by 3 only for p = 3, so no pair is blocked by 3, while for other n about half of the candidate p are blocked (those with p ≡ n mod 3 make n−p a multiple of 3). The solid gold line is the Hardy–Littlewood prediction for numbers with no odd prime factor, C2 · ∫ dt / (ln t · ln(n−t)) with C2 ≈ 0.6602; the dashed line is twice that, the multiple-of-3 floor (factor (3−1)/(3−2) = 2). Further stripes come from 5, 7 and so on. This is a heuristic conjecture that matches the data, not a theorem.
      </p>
    </div>
  );
}

/* ───────────── Mode 3: 1+alpha, and the ladder of results ───────────── */
const MARKS = [
  { a: 1, label: "Goldbach (r = 1)", note: 'open' },
  { a: 1.699998, label: '1.699998', note: '2026 manuscript, large N' },
  { a: 1.745928, label: '1.745928', note: '2026 manuscript, large N' },
  { a: 1.9996, label: '1.9996', note: '2026 manuscript, all even N ≥ 4' },
  { a: 2, label: 'Chen (1 + 2)', note: 'large N, 1973' },
];

function AlphaView({ preset }: { preset: Preset }) {
  const [txt, setTxt] = useState('100000');
  const [alpha, setAlpha] = useState(1.7);

  // preset from a "see it" link: alpha = 1 (Goldbach itself), 1.7 (the 2026 exponent) or 2 (Chen)
  useEffect(() => {
    if (!preset || preset.tab !== 'alpha') return;
    if (preset.name === 'goldbach') setAlpha(1);
    else if (preset.name === '2026') setAlpha(1.7);
    else if (preset.name === 'chen') setAlpha(2);
  }, [preset]);
  const v = parseInt(txt, 10);
  const valid = /^\d{1,7}$/.test(txt.trim()) && v >= 4 && v <= SIEVE_MAX && v % 2 === 0;
  const res = useMemo(() => (valid ? alphaCount(v, alpha) : null), [valid, v, alpha]);

  const W = 900, H = 120, pl = 30, pr = 30, ax = 62;
  const X = (a: number) => pl + (a - 1) * (W - pl - pr);
  return (
    <div>
      <Says
        see="A ruler from 1 to 2. At 1 sits the real guess, a sum of exactly two primes. Further right, the allowed second piece gets looser. Dots mark proven results."
        tryThis="Slide the marker to 2, the old proven case. Then slide it left toward 1 and see how few of the extra forms are allowed. The 2026 results reach 1.7."
      />
      <p style={{ ...S.cap, marginTop: 0, marginBottom: 10 }}>
        A 1+α representation of an even N is N = p + r·q with p and q prime, r equal to 1 or prime, and r ≤ q^(α−1). With α = 1 only r = 1 is allowed, which is exactly Goldbach. With α = 2 you may take r = any prime up to q: that is Chen&apos;s "a prime plus a product of two primes". Smaller α is stronger.
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Axis of the exponent alpha between 1 and 2 with known results" style={{ width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', borderRadius: 8, border: '1px solid var(--line)' }}>
        <line x1={X(1)} x2={X(2)} y1={ax} y2={ax} stroke="var(--line)" strokeWidth="3" />
        <line x1={X(1)} x2={X(1.699998)} y1={ax} y2={ax} stroke="#f472b6" strokeWidth="3" opacity="0.5" />
        <line x1={X(1.699998)} x2={X(2)} y1={ax} y2={ax} stroke="var(--accent)" strokeWidth="3" />
        {MARKS.map((m, i) => (
          <g key={i}>
            <circle cx={X(m.a)} cy={ax} r="5" fill={i === 0 ? '#f472b6' : 'var(--accent-2)'} />
            <text x={X(m.a)} y={i % 2 === 0 ? ax - 22 : ax + 28} textAnchor={i === 0 ? 'start' : i === MARKS.length - 1 ? 'end' : 'middle'} fontSize="11" fill="var(--text)" fontFamily="var(--mono)">{m.label}</text>
            <text x={X(m.a)} y={i % 2 === 0 ? ax - 9 : ax + 41} textAnchor={i === 0 ? 'start' : i === MARKS.length - 1 ? 'end' : 'middle'} fontSize="9.5" fill="var(--muted)" fontFamily="var(--mono)">{m.note}</text>
          </g>
        ))}
        <line x1={X(alpha)} x2={X(alpha)} y1={ax - 14} y2={ax + 14} stroke="#fbbf24" strokeWidth="2" />
        <text x={X(alpha)} y={14} textAnchor="middle" fontSize="11" fill="#fbbf24" fontFamily="var(--mono)">α = {alpha.toFixed(3)}</text>
      </svg>
      <div style={{ ...S.row, marginTop: 12 }}>
        <label style={S.lbl}>
          α
          <input type="range" min={1} max={2} step={0.005} value={alpha} onChange={(e) => setAlpha(Number(e.target.value))} aria-label="Exponent alpha" />
        </label>
        <label style={S.lbl}>
          even N
          <input style={S.input} value={txt} onChange={(e) => setTxt(e.target.value)} inputMode="numeric" aria-label="Even number N" />
        </label>
        {[1000, 100000, 1000000].map((c) => (
          <button key={c} style={S.chip} onClick={() => setTxt(String(c))}>{fmtInt(c)}</button>
        ))}
      </div>
      {!valid && <p style={S.err}>Enter an even number between 4 and 1,000,000.</p>}
      {res && (
        <>
          <div style={S.stats}>
            <span>primes p &lt; N: <b style={S.num}>{fmtInt(res.primes)}</b></span>
            <span>with N − p prime (r = 1): <b style={S.num}>{fmtInt(res.exact)}</b></span>
            <span>with a 1+α form (including r = 1): <b style={S.num}>{fmtInt(res.ok)}</b></span>
          </div>
          <div style={S.mono}>e.g. {res.examples.join('   ') || 'none'}</div>
        </>
      )}
      <p style={S.cap}>
        For N this small the count is a computation on one number, not a statement about all large N. The 2026 exponents are manuscripts that hold for all sufficiently large N (an explicit but astronomically large threshold for 1.699998) and are not formalised as a whole. What is drawn here at α = 1 would be a proof of Goldbach itself, and nobody has one.
      </p>
      <h4 style={{ margin: '14px 0 6px', fontSize: 14, color: 'var(--text)' }}>Ladder of what is established</h4>
      <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, lineHeight: 1.6, color: 'var(--muted)' }}>
        <li>Numerical check: every even n up to 4·10^18 (Oliveira e Silva, Herzog, Pardi, 2014; peer reviewed, computation).</li>
        <li>Almost all even numbers are a sum of two primes; exceptions at most C·N^(1−c) below N (Montgomery–Vaughan, 1975; peer reviewed).</li>
        <li>Chen (1973): every large even number is a prime plus a number with at most two prime factors (peer reviewed).</li>
        <li>Ternary Goldbach for odd numbers (Helfgott; arXiv preprints, widely accepted; a Lean proof by a different route, Glazer, December 2026).</li>
        <li>2026 Chen-type exponents 1.699998, 1.745928, 1.9996 (arXiv manuscripts, not peer reviewed).</li>
        <li>Binary Goldbach for all even n: open.</li>
      </ol>
    </div>
  );
}

export default function GoldbachViz() {
  const [mode, setMode] = useState<Mode>('pairs');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['pairs', 'comet', 'alpha'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['pairs', 'Pairs for one n'], ['comet', 'Goldbach comet'], ['alpha', '1+α and the ladder']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Goldbach conjecture interactive">
      <div style={S.tabs} role="tablist">
        {tabs.map(([m, label]) => (
          <button key={m} role="tab" aria-selected={mode === m} style={{ ...S.tab, ...(mode === m ? S.tabOn : {}) }} onClick={() => { setMode(m); setPreset(null); }}>{label}</button>
        ))}
      </div>
      {mode === 'pairs' && <PairsView preset={preset} />}
      {mode === 'comet' && <CometView preset={preset} />}
      {mode === 'alpha' && <AlphaView preset={preset} />}
    </section>
  );
}

const S: Record<string, CSSProperties> = {
  box: { width: '100%', maxWidth: 1000, margin: '1.5rem auto', padding: '1rem', background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 'var(--radius)', boxSizing: 'border-box', color: 'var(--text)' },
  tabs: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 },
  tab: { background: 'var(--bg-3)', color: 'var(--muted)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 999, padding: '6px 14px', cursor: 'pointer', fontSize: 14 },
  tabOn: { color: '#0e1116', background: 'var(--accent)', borderColor: 'var(--accent)', fontWeight: 600 },
  row: { display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 },
  lbl: { display: 'inline-flex', gap: 8, alignItems: 'center', fontSize: 14, color: 'var(--text)' },
  input: { width: '14ch', background: 'var(--bg)', color: 'var(--text)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 6, padding: '5px 8px', fontFamily: 'var(--mono)', fontSize: 14 },
  chip: { background: 'var(--bg-3)', color: 'var(--accent-2)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 6, padding: '4px 10px', cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 13 },
  stats: { display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 14, color: 'var(--muted)', marginBottom: 8 },
  num: { color: 'var(--accent)', fontFamily: 'var(--mono)' },
  mono: { fontFamily: 'var(--mono)', fontSize: 12.5, color: 'var(--muted)', marginTop: 8, lineHeight: 1.6 },
  err: { color: '#f472b6', fontSize: 14, margin: '4px 0' },
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
  canvas: { width: '100%', display: 'block', background: 'var(--bg)', borderRadius: 8, border: '1px solid var(--line)' },
};
