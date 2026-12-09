import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'sieve' | 'ladder' | 'brun';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

// CORE-START
/* Core number theory. Checked in a Node test: pi2(10^3) = 35, pi2(10^6) = 8169,
   pi2(10^7) = 58980 (pairs (p, p+2) with p+2 <= x), and the Hardy-Littlewood
   integral within a few percent of the count. */

const C2 = 0.6601618158468696; // Hardy-Littlewood twin prime constant
const MAX = 10_000_000;
const M_MERTENS = 0.2614972128476428; // Meissel-Mertens constant: sum 1/p ~ ln ln x + M

let cache: { comp: Uint8Array; grid: number[]; twinCount: number[]; twinSum: number[]; primeSum: number[] } | null = null;

/** Log-spaced checkpoints 10^(k/20), k = 0..140, for fast slider response. */
function build() {
  if (cache) return cache;
  const comp = new Uint8Array(MAX + 3);
  comp[0] = comp[1] = 1;
  for (let i = 2; i * i <= MAX + 2; i++) if (!comp[i]) for (let j = i * i; j <= MAX + 2; j += i) comp[j] = 1;
  const grid: number[] = [];
  for (let k = 0; k <= 140; k++) grid.push(Math.round(Math.pow(10, k / 20)));
  const twinCount: number[] = [], twinSum: number[] = [], primeSum: number[] = [];
  let tc = 0, ts = 0, ps = 0, g = 0;
  for (let n = 1; n <= MAX && g < grid.length; n++) {
    if (n >= 2 && !comp[n]) ps += 1 / n;
    // pair (n-2, n) is complete when n is reached: counts as a pair with p + 2 = n <= x
    if (n >= 5 && !comp[n] && !comp[n - 2]) { tc++; ts += 1 / (n - 2) + 1 / n; }
    while (g < grid.length && grid[g] === n) { twinCount.push(tc); twinSum.push(ts); primeSum.push(ps); g++; }
  }
  while (twinCount.length < grid.length) { twinCount.push(tc); twinSum.push(ts); primeSum.push(ps); }
  cache = { comp, grid, twinCount, twinSum, primeSum };
  return cache;
}

/** Number of twin pairs (p, p+2) with p + 2 <= x, exact. */
function pi2(x: number): number {
  const { comp } = build();
  let c = 0;
  for (let n = 5; n <= x; n++) if (!comp[n] && !comp[n - 2]) c++;
  return c;
}

/** Hardy-Littlewood prediction 2 C2 * integral from 2 to x of dt / ln^2 t (Simpson on u = ln t). */
function hlPredict(x: number): number {
  if (x <= 2) return 0;
  const a = Math.log(2), b = Math.log(x), m = 600;
  const f = (u: number) => Math.exp(u) / (u * u);
  const h = (b - a) / m;
  let s = f(a) + f(b);
  for (let k = 1; k < m; k++) s += f(a + k * h) * (k % 2 ? 4 : 2);
  return 2 * C2 * ((s * h) / 3);
}
// CORE-END

const fmtInt = (v: number) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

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

/* ───────────── Tab 1: the sieve, the count and the prediction ───────────── */
function SieveView({ preset }: { preset: Preset }) {
  const [e, setE] = useState(4); // N = 10^e
  const [start, setStart] = useState(0);

  // preset from a "see it" link: 'window' shows the first numbers, 'far' counts up to ten million and looks at a far window
  useEffect(() => {
    if (!preset || preset.tab !== 'sieve') return;
    if (preset.name === 'window') { setE(4); setStart(0); }
    else if (preset.name === 'far') { setE(7); setStart(1000000); }
  }, [preset]);
  const N = Math.round(Math.pow(10, e));
  const data = useMemo(() => build(), []);
  const count = useMemo(() => pi2(N), [N]);
  const pred = useMemo(() => hlPredict(N), [N]);

  // Ratio curve pi2(x) / prediction on the log grid
  const curve = useMemo(() => {
    const pts: [number, number][] = [];
    data.grid.forEach((x, i) => { if (x >= 100 && x <= N) pts.push([x, data.twinCount[i] / hlPredict(x)]); });
    return pts;
  }, [data, N]);

  const COLS = 20, ROWS = 14, CELLS = COLS * ROWS;
  const maxStart = Math.max(0, MAX - CELLS);
  const s0 = Math.min(start, maxStart);
  const refGrid = useCanvas((ctx, w, h) => {
    const cw = w / COLS, ch = h / ROWS;
    ctx.font = `${Math.max(9, Math.min(12, cw / 3.6))}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < CELLS; i++) {
      const n = s0 + i;
      const x = (i % COLS) * cw, y = Math.floor(i / COLS) * ch;
      const prime = n >= 2 && !data.comp[n];
      const twin = prime && ((n >= 4 && !data.comp[n - 2]) || (n + 2 <= MAX + 2 && !data.comp[n + 2]));
      if (twin) { ctx.fillStyle = 'rgba(245,196,81,0.9)'; ctx.fillRect(x + 1, y + 1, cw - 2, ch - 2); ctx.fillStyle = '#0e1116'; }
      else if (prime) { ctx.fillStyle = 'rgba(124,196,255,0.28)'; ctx.fillRect(x + 1, y + 1, cw - 2, ch - 2); ctx.fillStyle = '#e6e9ef'; }
      else ctx.fillStyle = 'rgba(138,148,166,0.45)';
      ctx.fillText(String(n), x + cw / 2, y + ch / 2);
    }
  }, [s0, data]);

  const refChart = useCanvas((ctx, w, h) => {
    const pl = 44, pr = 10, pt = 10, pb = 26;
    const lo = 0.7, hi = 1.3;
    const X = (x: number) => pl + ((Math.log10(x) - 2) / (Math.max(3, Math.log10(N)) - 2)) * (w - pl - pr);
    const Y = (v: number) => pt + (1 - (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (h - pt - pb);
    ctx.font = '11px monospace';
    ctx.fillStyle = '#8a94a6';
    ctx.strokeStyle = 'rgba(138,148,166,0.25)';
    ctx.lineWidth = 1;
    ctx.textAlign = 'right';
    for (const v of [0.8, 0.9, 1, 1.1, 1.2]) {
      ctx.beginPath(); ctx.moveTo(pl, Y(v)); ctx.lineTo(w - pr, Y(v)); ctx.stroke();
      ctx.fillText(v.toFixed(1), pl - 5, Y(v) + 4);
    }
    ctx.textAlign = 'center';
    for (let k = 2; k <= Math.floor(Math.log10(N)); k++) ctx.fillText(`10^${k}`, X(Math.pow(10, k)), h - 8);
    ctx.strokeStyle = '#f5c451';
    ctx.lineWidth = 2;
    ctx.beginPath();
    curve.forEach(([x, r], i) => (i ? ctx.lineTo(X(x), Y(r)) : ctx.moveTo(X(x), Y(r))));
    ctx.stroke();
    ctx.strokeStyle = '#7cc4ff';
    ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(pl, Y(1)); ctx.lineTo(w - pr, Y(1)); ctx.stroke();
    ctx.setLineDash([]);
  }, [curve, N]);

  return (
    <div>
      <Says
        see="Top: a line showing how closely the real count of twin primes follows a famous prediction. Bottom: a block of numbers, with twin primes in gold."
        tryThis="Push the count slider to the far right and see the gold line settle near the dashed one. Then press 1,000,000 under the block and spot the gold twins."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          count up to x = 10^
          <input type="range" min={2} max={7} step={0.05} value={e} onChange={(ev) => setE(Number(ev.target.value))} aria-label="Exponent of the upper limit" />
          <b style={S.num}>{fmtInt(N)}</b>
        </label>
      </div>
      <div style={S.stats}>
        <span>twin pairs (p, p+2) with p+2 ≤ x: <b style={S.num}>{fmtInt(count)}</b></span>
        <span>Hardy–Littlewood 2·C₂·∫dt/ln²t: <b style={S.num}>{fmtInt(pred)}</b></span>
        <span>count / prediction: <b style={S.num}>{(count / pred).toFixed(4)}</b></span>
      </div>
      <canvas ref={refChart} style={{ ...S.canvas, height: 200 }} role="img" aria-label="Ratio of the true twin prime count to the Hardy-Littlewood prediction, against x" />
      <p style={S.cap}>
        Gold line: the true count divided by the prediction, for x from 100 up to your x (the vertical range is clipped to 0.7 to 1.3). Dashed blue line: ratio 1. The ratio settles near 1 from about 10^4 on. That is evidence for the Hardy–Littlewood conjecture, which is itself unproved; it is far stronger than the twin prime conjecture, because it predicts the size of the count, not just that it is unbounded.
      </p>
      <div style={{ ...S.row, marginTop: 14 }}>
        <label style={S.lbl}>
          window starts at
          <input type="range" min={0} max={maxStart} step={20} value={s0} onChange={(ev) => setStart(Number(ev.target.value))} aria-label="Start of the number window" />
          <b style={S.num}>{fmtInt(s0)}</b>
        </label>
        {[0, 1000, 100000, 1000000, 9999000].map((c) => (
          <button key={c} style={S.chip} onClick={() => setStart(c)}>{fmtInt(c)}</button>
        ))}
      </div>
      <canvas ref={refGrid} style={{ ...S.canvas, height: 300 }} role="img" aria-label="A window of 280 consecutive numbers with primes and twin primes highlighted" />
      <p style={S.cap}>
        Gold cells are twin primes (a prime whose partner at distance 2 is also prime), blue cells are primes with no twin, grey numbers are composite. Twins keep appearing as you slide the window out to ten million, but they thin out, roughly like 1/ln²x.
      </p>
    </div>
  );
}

/* ───────────── Tab 2: the ladder of bounds on H1 ───────────── */
type Rung = { id: string; v: number; who: string; when: string; level: 'peer' | 'lean' | 'ms' | 'cond' | 'open'; note: string };
const LEVEL: Record<Rung['level'], { label: string; colour: string }> = {
  peer: { label: 'peer reviewed', colour: '#4ade80' },
  lean: { label: 'partly in Lean (conditional on assumed estimates)', colour: '#60a5fa' },
  ms: { label: 'manuscript only', colour: '#f59e0b' },
  cond: { label: 'conditional on an unproved conjecture', colour: '#a78bfa' },
  open: { label: 'open', colour: '#94a3b8' },
};
const RUNGS: Rung[] = [
  { id: 'zhang', v: 70_000_000, who: 'Zhang', when: '2013', level: 'peer', note: 'First finite bound: infinitely many prime pairs with gap below 70 million (announced 17 April 2013, Annals of Mathematics 2014).' },
  { id: 'p8a', v: 4680, who: 'Polymath8a', when: '2013', level: 'peer', note: 'Collaborative refinement of Zhang’s method (Algebra & Number Theory 2014).' },
  { id: 'may', v: 600, who: 'Maynard (and Tao)', when: '2013', level: 'peer', note: 'New multidimensional Selberg sieve using only Bombieri–Vinogradov; also gives bounded gaps between m+1 consecutive primes for every m. Tao found the sieve independently (Maynard: Annals 2015).' },
  { id: 'p8b', v: 246, who: 'Polymath8b', when: '2014', level: 'peer', note: 'Combines Maynard’s sieve with the Polymath8a distribution estimates (Research in the Mathematical Sciences 2014). The best peer-reviewed unconditional bound I found.' },
  { id: 'stad', v: 240, who: 'Stadlmann', when: '2026-08', level: 'ms', note: 'Reported 31 August 2026; math argument plus a matrix computation, no proof-assistant check reported (MathWorld table).' },
  { id: 'kint', v: 236, who: 'Kintali', when: '2026-09', level: 'ms', note: 'Reported 1 September 2026, human-directed with AI systems; exact-arithmetic checks only (MathWorld table).' },
  { id: 'axiom', v: 212, who: 'Charton et al.', when: '2026-09', level: 'lean', note: 'AxiomProver. Lean certificate that assumes analytic equidistribution estimates and a separately checked variational certificate (MathWorld table).' },
  { id: 'oai', v: 186, who: 'OpenAI (GPT 6 Astra)', when: '2026-08', level: 'lean', note: 'Dated 30 August 2026. Lean proof of DHL[40,2] conditional on three explicit axioms (two Kloosterman-sum bounds and a numerical-integral bound), repository openai/PrimeGaps186. Not peer reviewed.' },
  { id: 'sy', v: 176, who: 'Song and Yue', when: '2026-12', level: 'ms', note: 'arXiv:2612.03693, 324 pages, 2 December 2026. No formal check, not peer reviewed; I only read the abstract.' },
  { id: 'geh', v: 6, who: 'Polymath8b under GEH', when: '2014', level: 'cond', note: 'Assuming the generalized Elliott–Halberstam conjecture. Not a result about the actual primes.' },
  { id: 'twin', v: 2, who: 'Twin prime conjecture', when: '1849 (de Polignac)', level: 'open', note: 'H1 = 2: infinitely many pairs of primes at distance exactly 2. Open.' },
];

function LadderView({ preset }: { preset: Preset }) {
  const [sel, setSel] = useState('oai');

  // preset from a "see it" link: Zhang's first bound, the best 2026 claim, or the goal itself
  useEffect(() => {
    if (!preset || preset.tab !== 'ladder') return;
    if (preset.name === 'zhang') setSel('zhang');
    else if (preset.name === '2026') setSel('sy');
    else if (preset.name === 'goal') setSel('twin');
  }, [preset]);
  const cur = RUNGS.find((r) => r.id === sel) ?? RUNGS[0];
  const W = 900, rowH = 30, top = 14, left = 250, right = 90;
  const H = top + RUNGS.length * rowH + 34;
  const maxLog = Math.log10(1e8);
  const X = (v: number) => left + (Math.log10(v) / maxLog) * (W - left - right);
  return (
    <div>
      <Says
        see="A ladder of bars. Each bar is how far apart two neighbouring primes are proved to stay, infinitely often. Shorter bars are better, and the goal is 2."
        tryThis="Click the top bar, Zhang's 70 million, then the 2026 claims, then the last bar. You see a huge drop, and a gap still left to reach 2."
      />
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Ladder of upper bounds for the smallest gap between consecutive primes that occurs infinitely often, on a log scale" style={{ width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', borderRadius: 8, border: '1px solid var(--line)' }}>
        {[1, 10, 100, 1000, 1e4, 1e5, 1e6, 1e7, 1e8].map((t) => (
          <g key={t}>
            <line x1={X(Math.max(t, 1.0001))} x2={X(Math.max(t, 1.0001))} y1={top - 4} y2={H - 30} stroke="var(--line)" strokeWidth="1" opacity="0.6" />
            <text x={X(Math.max(t, 1.0001))} y={H - 14} textAnchor="middle" fontSize="10" fill="var(--muted)" fontFamily="var(--mono)">{t >= 1e4 ? `10^${Math.round(Math.log10(t))}` : String(t)}</text>
          </g>
        ))}
        {RUNGS.map((r, i) => {
          const y = top + i * rowH;
          const c = LEVEL[r.level].colour;
          const on = r.id === sel;
          return (
            <g key={r.id} onClick={() => setSel(r.id)} style={{ cursor: 'pointer' }} role="button" aria-label={`${r.who}, bound ${r.v}`}>
              <rect x={4} y={y} width={W - 8} height={rowH - 4} fill={on ? 'rgba(245,196,81,0.10)' : 'transparent'} rx="4" />
              <text x={12} y={y + 17} fontSize="12" fill="var(--text)" fontFamily="var(--mono)">{r.who}</text>
              <text x={left - 10} y={y + 17} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily="var(--mono)">{r.when.length > 8 ? '1849' : r.when}</text>
              <rect x={left} y={y + 5} width={Math.max(3, X(r.v) - left)} height={13} fill={r.level === 'cond' || r.level === 'open' ? 'transparent' : c} stroke={c} strokeWidth="1.5" strokeDasharray={r.level === 'cond' ? '4 3' : undefined} opacity={r.level === 'open' ? 1 : 0.85} rx="2" />
              <text x={X(r.v) + 6} y={y + 17} fontSize="12" fill={c} fontFamily="var(--mono)">{fmtInt(r.v)}</text>
            </g>
          );
        })}
      </svg>
      <div style={{ ...S.stats, marginTop: 10 }}>
        {(['peer', 'lean', 'ms', 'cond', 'open'] as const).map((k) => (
          <span key={k}><b style={{ color: LEVEL[k].colour }}>■</b> {LEVEL[k].label}</span>
        ))}
      </div>
      <div style={{ ...S.box2 }}>
        <b style={{ color: LEVEL[cur.level].colour }}>{cur.who}: {fmtInt(cur.v)}</b>
        <span style={{ color: 'var(--muted)' }}> ({LEVEL[cur.level].label})</span>
        <div style={{ marginTop: 4 }}>{cur.note}</div>
      </div>
      <p style={S.cap}>
        Horizontal axis is logarithmic: the first step, from 70 million to 246, is almost six orders of magnitude; the whole 2026 wave (240 down to 176) is less than a third of a decade. The distance from 176 down to 2 on this scale is the same as from 176 up to 70 thousand, and nobody has a way to cross it, because of the parity barrier: sieve methods cannot tell a number with one prime factor from one with two. Click a row for its status.
      </p>
    </div>
  );
}

/* ───────────── Tab 3: Brun's sum ───────────── */
const B2 = 1.902160583104; // Brun's constant, Sebah and Demichel extrapolation (Wikipedia, Brun's theorem)

function BrunView({ preset }: { preset: Preset }) {
  const data = useMemo(() => build(), []);
  const [k, setK] = useState(100); // grid index: x = 10^(k/20)

  // preset from a "see it" link: add up a lot of twins, or only a few
  useEffect(() => {
    if (!preset || preset.tab !== 'brun') return;
    if (preset.name === 'far') setK(140);
    else if (preset.name === 'few') setK(30);
  }, [preset]);
  const idx = Math.min(k, data.grid.length - 1);
  const x = data.grid[idx];
  const ts = data.twinSum[idx], ps = data.primeSum[idx], tc = data.twinCount[idx];
  const target = 5;
  const needLog10 = Math.exp(target - M_MERTENS) / Math.LN10; // x with ln ln x + M = target, as log10 x

  const ref = useCanvas((ctx, w, h) => {
    const pl = 40, pr = 12, pt = 12, pb = 26;
    const yMax = 3.6;
    const X = (v: number) => pl + (Math.log10(v) / 7) * (w - pl - pr);
    const Y = (v: number) => pt + (1 - v / yMax) * (h - pt - pb);
    ctx.font = '11px monospace';
    ctx.fillStyle = '#8a94a6';
    ctx.strokeStyle = 'rgba(138,148,166,0.25)';
    ctx.lineWidth = 1;
    ctx.textAlign = 'right';
    for (const v of [0, 1, 2, 3]) {
      ctx.beginPath(); ctx.moveTo(pl, Y(v)); ctx.lineTo(w - pr, Y(v)); ctx.stroke();
      ctx.fillText(String(v), pl - 5, Y(v) + 4);
    }
    ctx.textAlign = 'center';
    for (let q = 0; q <= 7; q++) ctx.fillText(`10^${q}`, X(Math.pow(10, q)), h - 8);
    const line = (arr: number[], colour: string, upTo: number) => {
      ctx.strokeStyle = colour; ctx.lineWidth = 2; ctx.beginPath();
      for (let i = 0; i <= upTo; i++) { const px = X(Math.max(1, data.grid[i])), py = Y(arr[i]); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
      ctx.stroke();
    };
    line(data.primeSum, '#7cc4ff', idx);
    line(data.twinSum, '#f5c451', idx);
    // Brun's constant
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(pl, Y(B2)); ctx.lineTo(w - pr, Y(B2)); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#4ade80'; ctx.textAlign = 'left';
    ctx.fillText('Brun’s constant 1.9022 (extrapolated)', pl + 8, Y(B2) - 6);
    // cursor
    ctx.strokeStyle = 'rgba(230,233,239,0.5)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(X(x), pt); ctx.lineTo(X(x), h - pb); ctx.stroke();
  }, [idx, data, x]);

  return (
    <div>
      <Says
        see="A running total. Gold adds up one over each twin prime. Blue adds up one over every prime. The green dashed line is the limit the gold total approaches."
        tryThis="Drag the slider to the right. The gold total creeps toward the green line and stops, while the blue total keeps growing without any limit."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          add up to x = 10^
          <input type="range" min={0} max={140} step={1} value={k} onChange={(ev) => setK(Number(ev.target.value))} aria-label="Upper limit of the sum" />
          <b style={S.num}>{fmtInt(x)}</b>
        </label>
      </div>
      <div style={S.stats}>
        <span>twin pairs: <b style={S.num}>{fmtInt(tc)}</b></span>
        <span>Σ (1/p + 1/(p+2)): <b style={{ ...S.num, color: '#f5c451' }}>{ts.toFixed(4)}</b></span>
        <span>left to reach 1.9022: <b style={S.num}>{(B2 - ts).toFixed(4)}</b></span>
        <span>Σ 1/p over all primes: <b style={{ ...S.num, color: '#7cc4ff' }}>{ps.toFixed(4)}</b></span>
      </div>
      <canvas ref={ref} style={{ ...S.canvas, height: 320 }} role="img" aria-label="Partial sums of reciprocals of twin primes and of all primes against the upper limit x" />
      <p style={S.cap}>
        Gold: the sum of 1/p + 1/(p+2) over twin pairs up to x (the prime 5 is in two pairs and counts twice, the usual convention). Blue: the sum of 1/p over all primes up to x, which grows like ln ln x + 0.2615 and has no limit, though extremely slowly: to push it to 5 you would need x about 10^{needLog10.toFixed(0)}. Green: Brun&apos;s constant, about 1.902160583, the value Sebah and Demichel extrapolated from twin primes up to 10^16 (the partial sum there is 1.8305). At 10^7 the gold line is still about {(B2 - data.twinSum[140]).toFixed(2)} short, because the tail converges slowly (Brun&apos;s argument bounds it by a constant times (ln ln x)²/ln x).
      </p>
      <p style={S.cap}>
        Brun&apos;s theorem (1919) says the gold sum converges. It does not decide the twin prime conjecture: a finite sum is compatible with finitely many twin primes and with infinitely many but sparse ones. It only shows twin primes are much rarer than primes, which is why Euclid-style arguments for infinitely many primes cannot be copied.
      </p>
    </div>
  );
}

export default function TwinPrimesViz() {
  const [mode, setMode] = useState<Mode>('sieve');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['sieve', 'ladder', 'brun'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['sieve', 'Count and window'], ['ladder', 'Ladder of gap bounds'], ['brun', 'Brun’s sum']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Twin primes interactive">
      <div style={S.tabs} role="tablist">
        {tabs.map(([m, label]) => (
          <button key={m} role="tab" aria-selected={mode === m} style={{ ...S.tab, ...(mode === m ? S.tabOn : {}) }} onClick={() => { setMode(m); setPreset(null); }}>{label}</button>
        ))}
      </div>
      {mode === 'sieve' && <SieveView preset={preset} />}
      {mode === 'ladder' && <LadderView preset={preset} />}
      {mode === 'brun' && <BrunView preset={preset} />}
    </section>
  );
}

const S: Record<string, CSSProperties> = {
  box: { width: '100%', maxWidth: 1000, margin: '1.5rem auto', padding: '1rem', background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 'var(--radius)', boxSizing: 'border-box', color: 'var(--text)' },
  box2: { marginTop: 10, padding: '10px 12px', background: 'var(--bg)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, fontSize: 13.5, lineHeight: 1.5 },
  tabs: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 },
  tab: { background: 'var(--bg-3)', color: 'var(--muted)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 999, padding: '6px 14px', cursor: 'pointer', fontSize: 14 },
  tabOn: { color: '#0e1116', background: 'var(--accent)', borderColor: 'var(--accent)', fontWeight: 600 },
  row: { display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 },
  lbl: { display: 'inline-flex', gap: 8, alignItems: 'center', fontSize: 14, color: 'var(--text)' },
  chip: { background: 'var(--bg-3)', color: 'var(--accent-2)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 6, padding: '4px 10px', cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 13 },
  stats: { display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 14, color: 'var(--muted)', marginBottom: 8 },
  num: { color: 'var(--accent)', fontFamily: 'var(--mono)' },
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
  canvas: { width: '100%', display: 'block', background: 'var(--bg)', borderRadius: 8, border: '1px solid var(--line)' },
};
