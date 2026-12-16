import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'explore' | 'anatomy' | 'proved';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

/* ───────────── Core number theory (checked in a Node test against Python:
   3 + 125 = 128 has rad 30 and q = 1.4266; 2 + 3^10*109 = 23^5 has rad 15042 and q = 1.6299;
   121 triples with q > 1 and c <= 10^4, three of them above 1.4) ───────────── */

const MAX_INPUT = 4e12; // a, b up to this keep c below 2^53 and trial division fast

function gcd(x: number, y: number): number {
  while (y) [x, y] = [y, x % y];
  return x;
}

/** Prime factorization by trial division, [prime, exponent] pairs in increasing order. */
function factor(n: number): [number, number][] {
  const out: [number, number][] = [];
  let m = n;
  for (let p = 2; p * p <= m; p += p === 2 ? 1 : 2) {
    if (m % p === 0) {
      let k = 0;
      while (m % p === 0) { m /= p; k++; }
      out.push([p, k]);
    }
  }
  if (m > 1) out.push([m, 1]);
  return out;
}

const radOf = (f: [number, number][]) => f.reduce((r, [p]) => r * p, 1);

function fmtFactors(f: [number, number][]): string {
  if (f.length === 0) return '1';
  return f.map(([p, k]) => (k > 1 ? `${p}^${k}` : `${p}`)).join(' · ');
}

const fmtInt = (n: number) => n.toLocaleString('en-US');

/** Triples with q > 1 (rad(abc) < c) with a < b, c <= N. Index = discovery order. */
type Found = { N: number; a: number[]; b: number[]; c: number[]; q: number[] };

function scanChunk(
  rad: Float64Array, c0: number, c1: number, out: { a: number[]; b: number[]; c: number[] },
) {
  for (let c = c0; c <= c1; c++) {
    const rc = rad[c];
    for (let a = 1; 2 * a < c; a++) {
      const b = c - a;
      if (rad[a] * rad[b] * rc < c && gcd(a, c) === 1) { out.a.push(a); out.b.push(b); out.c.push(c); }
    }
  }
}

function radTable(N: number): Float64Array {
  const spf = new Int32Array(N + 1);
  for (let i = 2; i <= N; i++) if (!spf[i]) for (let j = i; j <= N; j += i) if (!spf[j]) spf[j] = i;
  const rad = new Float64Array(N + 1);
  rad[1] = 1;
  for (let n = 2; n <= N; n++) {
    const p = spf[n];
    const m = n / p;
    rad[n] = m % p === 0 ? rad[m] : rad[m] * p;
  }
  return rad;
}

/** Runs the search in slices so the page stays responsive; returns a cancel function. */
function runScan(N: number, onProgress: (f: number) => void, onDone: (r: Found) => void): () => void {
  let dead = false;
  const rad = radTable(N);
  const out = { a: [] as number[], b: [] as number[], c: [] as number[] };
  let c = 3;
  const step = () => {
    if (dead) return;
    const t0 = performance.now();
    while (c <= N && performance.now() - t0 < 25) {
      // one slice: a handful of values of c (the work per c grows with c)
      const hi = Math.min(N, c + Math.max(1, Math.floor(2e6 / (c * c / 2 + 1))));
      scanChunk(rad, c, hi, out);
      c = hi + 1;
    }
    onProgress(Math.min(1, c / N));
    if (c <= N) { setTimeout(step, 0); return; }
    const q = out.c.map((cc, i) => Math.log(cc) / Math.log(rad[out.a[i]] * rad[out.b[i]] * rad[cc]));
    onDone({ N, a: out.a, b: out.b, c: out.c, q });
  };
  setTimeout(step, 0);
  return () => { dead = true; };
}

/** Shared search state: one scan at a time, re-run when N changes. */
function useScan(N: number) {
  const [found, setFound] = useState<Found | null>(null);
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    setFound(null);
    setProgress(0);
    return runScan(N, setProgress, setFound);
  }, [N]);
  return { found, progress };
}

const sortedByQuality = (f: Found) => f.q.map((_, i) => i).sort((i, j) => f.q[j] - f.q[i]);

/* ───────────── Explorer ───────────── */

type ExploreProps = { preset: Preset; N: number; setN: (n: number) => void; found: Found | null; progress: number };

function ExploreView({ preset, N, setN, found, progress }: ExploreProps) {
  const [aTxt, setAtxt] = useState('3');
  const [bTxt, setBtxt] = useState('125');
  useEffect(() => {
    if (!preset || preset.tab !== 'explore') return;
    if (preset.name === 'example') { setAtxt('3'); setBtxt('125'); }
    else if (preset.name === 'reyssat') { setAtxt('2'); setBtxt('6436341'); }
    else if (preset.name === 'typical') { setAtxt('14'); setBtxt('15'); }
    else if (preset.name === 'search') { setN(30000); }
  }, [preset]);

  const parsed = useMemo(() => {
    const a = Number(aTxt.trim()), b = Number(bTxt.trim());
    const ok = (x: number) => Number.isInteger(x) && x >= 1 && x <= MAX_INPUT;
    if (!ok(a) || !ok(b)) return null;
    const g = gcd(a, b);
    const A = a / g, B = b / g, C = A + B;
    const fa = factor(A), fb = factor(B), fc = factor(C);
    const r = radOf(fa) * radOf(fb) * radOf(fc);
    return { a, b, g, A, B, C, fa, fb, fc, r, q: Math.log(C) / Math.log(r) };
  }, [aTxt, bTxt]);

  const order = useMemo(() => (found ? sortedByQuality(found) : []), [found]);
  const above14 = found ? found.q.filter((x) => x > 1.4).length : 0;

  const inp: CSSProperties = { ...S.sel, width: 150, fontFamily: 'var(--mono)' };
  return (
    <div>
      <Says
        see="Two whole numbers a and b, their sum c, and the radical: each prime that divides a, b or c counted once. The quality q compares the size of c with the size of that radical."
        tryThis="Press 3 + 125 (q about 1.43) and then 14 + 15 (a typical triple, q far below 1). Then run the search below and see how rare the triples with q above 1 are."
      />
      <div style={S.row}>
        <label style={S.lbl}>a <input value={aTxt} onChange={(e) => setAtxt(e.target.value)} inputMode="numeric" aria-label="a" style={inp} /></label>
        <label style={S.lbl}>b <input value={bTxt} onChange={(e) => setBtxt(e.target.value)} inputMode="numeric" aria-label="b" style={inp} /></label>
        <button style={S.btn} onClick={() => { setAtxt('3'); setBtxt('125'); }}>3 + 125</button>
        <button style={S.btn} onClick={() => { setAtxt('2'); setBtxt('6436341'); }}>2 + 3¹⁰·109</button>
        <button style={S.btn} onClick={() => { setAtxt('14'); setBtxt('15'); }}>14 + 15</button>
      </div>

      {!parsed && <p style={S.warn}>Enter two whole numbers from 1 to {fmtInt(MAX_INPUT)}.</p>}
      {parsed && (
        <>
          {parsed.g > 1 && (
            <p style={S.warn}>
              a and b share the factor {fmtInt(parsed.g)}, and the abc conjecture is about coprime triples, so the triple is divided by it:
              {' '}{fmtInt(parsed.A)} + {fmtInt(parsed.B)} = {fmtInt(parsed.C)}.
            </p>
          )}
          <table style={S.table}>
            <thead>
              <tr><th style={S.th}></th><th style={S.th}>number</th><th style={S.th}>prime factors</th><th style={S.th}>radical</th></tr>
            </thead>
            <tbody>
              {([['a', parsed.A, parsed.fa], ['b', parsed.B, parsed.fb], ['c = a + b', parsed.C, parsed.fc]] as [string, number, [number, number][]][]).map(([n, v, f]) => (
                <tr key={n}>
                  <td style={S.td}>{n}</td>
                  <td style={{ ...S.td, ...S.mono }}>{fmtInt(v)}</td>
                  <td style={{ ...S.td, ...S.mono }}>{fmtFactors(f)}</td>
                  <td style={{ ...S.td, ...S.mono }}>{fmtInt(radOf(f))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={S.stats}>
            <span>rad(abc) = <b style={S.num}>{fmtInt(parsed.r)}</b></span>
            <span>c = <b style={S.num}>{fmtInt(parsed.C)}</b></span>
            <span>quality q = log c / log rad(abc) = <b style={S.num}>{parsed.q.toFixed(4)}</b></span>
          </div>
          <p style={S.cap}>
            {parsed.r < parsed.C
              ? 'q is above 1: the radical is smaller than c, so some prime is repeated many times in a, b or c. These are the rare triples the conjecture is about. The abc conjecture says that for any fixed margin ε above 1, only finitely many triples have q above 1 + ε.'
              : 'q is below 1: the radical of abc is larger than c, the usual case. Almost every triple looks like this.'}
          </p>
        </>
      )}

      <h4 style={S.h4}>Search for triples with q above 1</h4>
      <div style={S.row}>
        <label style={S.lbl}>
          all triples with c up to
          <select value={N} onChange={(e) => setN(Number(e.target.value))} style={S.sel} aria-label="search bound">
            {[1000, 10000, 30000, 100000].map((n) => <option key={n} value={n}>{fmtInt(n)}</option>)}
          </select>
        </label>
        {!found && <span style={S.cap}>searching… {(progress * 100).toFixed(0)}%</span>}
      </div>
      {found && (
        <>
          <div style={S.stats}>
            <span>triples with q above 1: <b style={S.num}>{found.c.length}</b></span>
            <span>with q above 1.4: <b style={S.num}>{above14}</b></span>
            <span>checked: every coprime a + b = c with c ≤ {fmtInt(found.N)}</span>
          </div>
          <table style={S.table}>
            <thead><tr><th style={S.th}>a</th><th style={S.th}>b</th><th style={S.th}>c</th><th style={S.th}>q</th><th style={S.th}></th></tr></thead>
            <tbody>
              {order.slice(0, 10).map((i) => (
                <tr key={i}>
                  <td style={{ ...S.td, ...S.mono }}>{fmtInt(found.a[i])}</td>
                  <td style={{ ...S.td, ...S.mono }}>{fmtInt(found.b[i])}</td>
                  <td style={{ ...S.td, ...S.mono }}>{fmtInt(found.c[i])}</td>
                  <td style={{ ...S.td, ...S.mono }}>{found.q[i].toFixed(4)}</td>
                  <td style={S.td}><button style={S.btnSm} onClick={() => { setAtxt(String(found.a[i])); setBtxt(String(found.b[i])); }}>load</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={S.cap}>
            Even with c up to {fmtInt(found.N)} only a few hundred triples beat q = 1, and the best here is far from the record. The highest known quality, 1.6299, belongs to 2 + 3¹⁰·109 = 23⁵ (c = 6,436,343), found by Eric Reyssat; it lies beyond this search, so press its button above to check it.
          </p>
        </>
      )}
    </div>
  );
}

/* ───────────── Anatomy of a triple ───────────── */

type Ex = { label: string; a: number; b: number };
const EXAMPLES: Ex[] = [
  { label: '1 + 8 = 9', a: 1, b: 8 },
  { label: '3 + 125 = 128', a: 3, b: 125 },
  { label: '1 + 2·3⁷ = 5⁴·7', a: 1, b: 4374 },
  { label: '2 + 3¹⁰·109 = 23⁵', a: 2, b: 6436341 },
  { label: '11² + 3²·5⁶·7³ = 2²¹·23', a: 121, b: 48234375 },
];

function hue(i: number) { return `hsl(${(i * 53 + 205) % 360} 58% 58%)`; }

function Anatomy({ ex }: { ex: Ex }) {
  const rows = useMemo(() => {
    const c = ex.a + ex.b;
    const fa = factor(ex.a), fb = factor(ex.b), fc = factor(c);
    const primes = [...new Set([...fa, ...fb, ...fc].map(([p]) => p))].sort((x, y) => x - y);
    const color = new Map(primes.map((p, i) => [p, hue(i)]));
    const r = radOf(fa) * radOf(fb) * radOf(fc);
    return { c, fa, fb, fc, primes, color, r, logC: Math.log(c), logR: Math.log(r) };
  }, [ex]);
  const W = 520, X0 = 78;
  const scale = W / rows.logC;
  const bar = (label: string, f: [number, number][], y: number, once: boolean) => {
    let x = X0;
    return (
      <g key={label}>
        <text x={X0 - 8} y={y + 14} textAnchor="end" fontSize="12" fill="var(--muted)">{label}</text>
        {f.length === 0 && <text x={X0 + 4} y={y + 14} fontSize="11" fill="var(--muted)">1 (no primes)</text>}
        {f.map(([p, k]) => {
          const w = Math.log(p) * (once ? 1 : k) * scale;
          const x0 = x; x += w;
          return (
            <g key={p}>
              <rect x={x0} y={y} width={Math.max(w, 1)} height={20} fill={rows.color.get(p)} stroke="var(--bg-2)" strokeWidth="1" />
              {w > 26 && <text x={x0 + w / 2} y={y + 14} textAnchor="middle" fontSize="11" fill="#0e1116">{once || k === 1 ? p : `${p}^${k}`}</text>}
            </g>
          );
        })}
      </g>
    );
  };
  // the radical bar is drawn once per prime, over all three terms
  const radF: [number, number][] = rows.primes.map((p) => [p, 1]);
  const saved = rows.logC - rows.logR;
  return (
    <div>
      <svg viewBox="0 0 620 170" role="img" aria-label="Bars comparing the size of c with the size of the radical of abc" style={{ width: '100%', maxWidth: 640, display: 'block' }}>
        {bar('a', rows.fa, 6, false)}
        {bar('b', rows.fb, 34, false)}
        {bar('c', rows.fc, 62, false)}
        {bar('rad(abc)', radF, 104, true)}
        <line x1={X0 + rows.logC * scale} x2={X0 + rows.logC * scale} y1={56} y2={132} stroke="var(--accent)" strokeDasharray="3 3" />
        <text x={X0} y={152} fontSize="12" fill="var(--text)">
          {saved > 0 ? `the radical is shorter than c by a factor ${(Math.exp(saved)).toFixed(1)} (e^${saved.toFixed(2)})` : 'the radical is longer than c'}
        </text>
      </svg>
      <p style={S.cap}>
        Each bar has length equal to the logarithm of the number, cut into primes: a prime power p^k takes up k times the room of p. The bottom bar is the radical of abc: every prime that appears anywhere is counted once, so repeated primes shrink it. Here q = {(rows.logC / rows.logR).toFixed(4)}.
      </p>
    </div>
  );
}

type Row = { j: number; m: number; v2: number; ratio: number; bound: number };
function powerTable(): Row[] {
  const out: Row[] = [];
  for (let j = 1; j <= 5; j++) {
    const m = 2 ** j, c = 3 ** m, n = c - 1;
    let v = 0, t = n;
    while (t % 2 === 0) { t /= 2; v++; }
    const r = 3 * radOf(factor(n));
    out.push({ j, m, v2: v, ratio: c / r, bound: 2 ** (j + 1) / 3 });
  }
  return out;
}

function AnatomyView({ preset }: { preset: Preset }) {
  const [i, setI] = useState(1);
  useEffect(() => {
    if (!preset || preset.tab !== 'anatomy') return;
    if (preset.name === 'example') setI(1);
    else if (preset.name === 'record') setI(3);
    else if (preset.name === 'power') setI(1);
  }, [preset]);
  const table = useMemo(powerTable, []);
  return (
    <div>
      <Says
        see="Colored bars: how many prime factors a triple has and how big c is. The radical counts every prime once, so a triple whose numbers are made of few primes raised to high powers has a tiny radical."
        tryThis="Pick 3 + 125 = 128. The number c is 2 to the 7, a single prime seven times over, and 125 is 5 cubed. Their radical is only 2·3·5 = 30, against c = 128. Then try the record triple."
      />
      <div style={S.row}>
        {EXAMPLES.map((e, k) => (
          <button key={e.label} style={{ ...S.btn, ...(i === k ? S.btnOn : null) }} onClick={() => setI(k)}>{e.label}</button>
        ))}
      </div>
      <Anatomy ex={EXAMPLES[i]} />

      <h4 style={S.h4}>Why the conjecture needs an ε</h4>
      <p style={S.cap}>
        Exponent 1 with a fixed constant is false. Take m = 2^j: the number 3^m − 1 is divisible by 2^(j+2), so in 1 + (3^m − 1) = 3^m the radical is at most 3·(3^m − 1)/2^(j+1) and c divided by rad(abc) is at least 2^(j+1)/3, which grows without limit. The table computes the exact ratio for the first few j.
      </p>
      <table style={S.table}>
        <thead><tr><th style={S.th}>j</th><th style={S.th}>m = 2^j</th><th style={S.th}>2-adic part of 3^m − 1</th><th style={S.th}>c / rad(abc) exactly</th><th style={S.th}>lower bound 2^(j+1)/3</th></tr></thead>
        <tbody>
          {table.map((r) => (
            <tr key={r.j}>
              <td style={{ ...S.td, ...S.mono }}>{r.j}</td>
              <td style={{ ...S.td, ...S.mono }}>{r.m}</td>
              <td style={{ ...S.td, ...S.mono }}>2^{r.v2}</td>
              <td style={{ ...S.td, ...S.mono }}>{r.ratio.toFixed(2)}</td>
              <td style={{ ...S.td, ...S.mono }}>{r.bound.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p style={S.cap}>
        So c ≤ K·rad(abc) cannot hold for any constant K. The conjecture asks for the smallest possible loosening: any exponent 1 + ε, however small, with a constant that depends on ε.
      </p>
    </div>
  );
}

/* ───────────── What is proved ───────────── */

/** Growth of the proved bounds on log c in terms of r = rad(abc), with all unspecified constants set to 1. */
function curves(x: number, eps: number) {
  const r = 10 ** x; // log10 r = x
  const L = Math.log(r);
  const lg = (v: number) => Math.log10(v);
  return {
    st: 15 * x - lg(L), // log c < r^15  (Stewart, Tijdeman 1986), shown as log c / log r
    sy91: (2 / 3 + eps) * x - lg(L), // log c < r^(2/3 + eps) (Stewart, Yu 1991)
    sy01: x / 3 + 2 * lg(L), // log c < r^(1/3) (log r)^3 (Stewart, Yu 2001)
    abc: lg(1 + eps), // log c <= (1 + eps) log r + log K, the conjecture, with K = 1
  };
}

const TOW_NOTE = (N: number) => {
  const t = 1e15 * N;
  return { t, digits1: t * Math.log10(2) };
};

type ProvedProps = { found: Found | null; N: number; preset: Preset };

function ProvedView({ found, N, preset }: ProvedProps) {
  const [eps, setEps] = useState(0.25);
  const [withST, setWithST] = useState(false);
  useEffect(() => {
    if (!preset || preset.tab !== 'proved') return;
    if (preset.name === 'tower') setEps(0.25);
    else if (preset.name === 'ladder') setWithST(true);
  }, [preset]);

  const Nn = 1 + Math.ceil(1 / eps - 1e-12);
  const tow = TOW_NOTE(Nn);

  // chart
  const W = 560, H = 230, ML = 46, MB = 28, XMAX = 30;
  const xs = Array.from({ length: 59 }, (_, k) => 1 + (k * (XMAX - 1)) / 58);
  const series = [
    { key: 'sy01', label: 'Stewart–Yu 2001: r^(1/3)(log r)^3', color: '#7cc4fa' },
    { key: 'sy91', label: 'Stewart–Yu 1991: r^(2/3+ε)', color: '#b79cf5' },
    ...(withST ? [{ key: 'st', label: 'Stewart–Tijdeman 1986: r^15', color: '#f0a35a' }] : []),
    { key: 'abc', label: 'abc: (1+ε) log r + log K', color: '#5bd08a' },
  ] as { key: 'st' | 'sy91' | 'sy01' | 'abc'; label: string; color: string }[];
  const yMax = Math.max(1, ...xs.flatMap((x) => series.map((s) => curves(x, eps)[s.key]))) * 1.05;
  const px = (x: number) => ML + ((x - 1) / (XMAX - 1)) * (W - ML - 10);
  const py = (y: number) => 10 + (1 - Math.max(0, y) / yMax) * (H - MB - 10);
  const path = (k: 'st' | 'sy91' | 'sy01' | 'abc') => xs.map((x, i) => `${i ? 'L' : 'M'}${px(x).toFixed(1)} ${py(curves(x, eps)[k]).toFixed(1)}`).join(' ');

  const kTable = useMemo(() => {
    if (!found) return null;
    return [1, 0.5, 0.25, 0.1].map((e) => {
      // exact over all triples with c <= N: (1,1,2) and every q > 1 triple (any other triple has c < rad(abc), so a smaller ratio)
      let best = 2 / 2 ** (1 + e), w: [number, number, number] = [1, 1, 2];
      for (let i = 0; i < found.c.length; i++) {
        const rad = Math.exp(Math.log(found.c[i]) / found.q[i]);
        const ratio = found.c[i] / rad ** (1 + e);
        if (ratio > best) { best = ratio; w = [found.a[i], found.b[i], found.c[i]]; }
      }
      return { e, best, w };
    });
  }, [found]);

  const cell = (tone: 'done' | 'claimed' | 'open' | 'disputed'): CSSProperties => ({
    ...S.card,
    background: tone === 'done' ? 'rgba(80,200,120,0.14)' : tone === 'claimed' ? 'rgba(245,158,11,0.14)' : tone === 'disputed' ? 'rgba(244,114,182,0.12)' : 'var(--bg-3)',
    borderColor: tone === 'claimed' ? 'var(--claimed)' : undefined,
  });

  return (
    <div>
      <Says
        see="Four lines for how large c can be, written in terms of the radical r. Before 2026 the proven bounds let log c grow like a power of r; the conjecture says it should be about (1 + ε) times log r."
        tryThis="Move ε and switch on the Stewart–Tijdeman line. Then look at the tower: the constant in the 2026 claim is real but astronomically large."
      />
      <div style={S.row}>
        <label style={S.lbl}>ε <input type="range" min={0.05} max={1} step={0.05} value={eps} onChange={(e) => setEps(Number(e.target.value))} aria-label="epsilon" /> <b style={S.num}>{eps.toFixed(2)}</b></label>
        <label style={S.lbl}><input type="checkbox" checked={withST} onChange={(e) => setWithST(e.target.checked)} /> show the 1986 bound (it dominates the scale)</label>
      </div>
      <svg viewBox={`0 0 ${W} ${H + 40}`} role="img" aria-label="Growth of the proven bounds on log c compared with the abc conjecture" style={{ width: '100%', maxWidth: 640, display: 'block' }}>
        <line x1={ML} x2={W - 10} y1={H - MB} y2={H - MB} stroke="var(--line)" />
        <line x1={ML} x2={ML} y1={10} y2={H - MB} stroke="var(--line)" />
        <text x={(ML + W) / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--muted)">log10 of the radical r (from 10 to 10^30)</text>
        <text x={ML - 6} y={16} textAnchor="end" fontSize="10" fill="var(--muted)">{yMax.toFixed(0)}</text>
        <text x={ML - 6} y={H - MB} textAnchor="end" fontSize="10" fill="var(--muted)">0</text>
        <text x={6} y={(H - MB) / 2} fontSize="10" fill="var(--muted)" transform={`rotate(-90 6 ${(H - MB) / 2})`} textAnchor="middle">log10 (bound on log c / log r)</text>
        {series.map((s) => <path key={s.key} d={path(s.key)} fill="none" stroke={s.color} strokeWidth="2" />)}
        {series.map((s, k) => (
          <g key={s.key + 'l'}>
            <rect x={ML + 8} y={H + 2 + k * 9 - 6} width="10" height="3" fill={s.color} />
            <text x={ML + 24} y={H + 2 + k * 9 - 2} fontSize="9.5" fill="var(--text)">{s.label}</text>
          </g>
        ))}
      </svg>
      <p style={S.cap}>
        Shapes only: the constants in the 1986 and 1991 and 2001 bounds are unspecified or depend on ε, so they are set to 1 here and the heights of the lines are not comparable. What matters is how fast each one grows with r. Every triple known has q below 1.63, so on this chart the real data would sit close to zero, near the green line.
      </p>

      <h4 style={S.h4}>The 2026 claim, in numbers</h4>
      <p style={S.cap}>
        OpenAI’s Theorem A: for coprime positive a + b = c, c ≤ max(tow₆(10¹⁵·N), rad(abc)^(1+ε)) with N = 1 + ⌈1/ε⌉, where tow₀(t) = t and tow_(j+1)(t) = 2^tow_j(t).
        For ε = {eps.toFixed(2)} this is N = {Nn} and t = {tow.t.toExponential(2)}. Already 2^t has about {tow.digits1.toExponential(2)} digits, and each further level of the tower writes the previous number into the exponent, six levels in all. A tower that tall is a finite number, so the theorem implies finiteness, but nobody can search up to it.
      </p>

      <h4 style={S.h4}>How large the best constant K_ε is from the search</h4>
      {!kTable && <p style={S.cap}>Run the search in the first tab to fill this in.</p>}
      {kTable && (
        <>
          <table style={S.table}>
            <thead><tr><th style={S.th}>ε</th><th style={S.th}>largest c / rad(abc)^(1+ε) with c ≤ {fmtInt(N)}</th><th style={S.th}>reached by</th></tr></thead>
            <tbody>
              {kTable.map((r) => (
                <tr key={r.e}>
                  <td style={{ ...S.td, ...S.mono }}>{r.e}</td>
                  <td style={{ ...S.td, ...S.mono }}>{r.best.toFixed(4)}</td>
                  <td style={{ ...S.td, ...S.mono }}>{r.w[0]} + {r.w[1]} = {r.w[2]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={S.cap}>
            This is a lower bound for the least valid K_ε, exact within the searched range. The Lean files of OpenAI’s family 383 state that for rational ε the least K_ε exists, is attained below an explicit cutoff, and is computable by primitive recursive functions. Nobody has run that computation: the cutoff is far too large.
          </p>
        </>
      )}

      <h4 style={S.h4}>What is established</h4>
      <div style={S.grid}>
        <div style={cell('done')}><b style={S.num}>Proved, peer reviewed.</b> Polynomial analogue (Stothers 1981, Mason 1984); exponential bounds on c in terms of rad(abc) (Stewart–Tijdeman, Stewart–Yu); and the implications abc ⇒ Mordell (Elkies), Roth, asymptotic Fermat.</div>
        <div style={cell('claimed')}><b style={S.num}>Claimed, Lean, replayed.</b> abc over the integers with an explicit K_ε (OpenAI, family 383, 2026-12-12). Sutherland’s replay of the integer statements passes every check. Not peer reviewed.</div>
        <div style={cell('claimed')}><b style={S.num}>Claimed, Lean, replayed.</b> abc over every number field (OpenAI, same family): the constant depends on the field through its degree and discriminant. Not peer reviewed.</div>
        <div style={cell('disputed')}><b style={S.num}>Disputed.</b> Mochizuki’s inter-universal Teichmüller theory (2012, published 2021 in PRIMS); Scholze and Stix (2018) point to a gap in one corollary.</div>
        <div style={cell('open')}><b style={S.num}>Not in OpenAI’s Lean statements.</b> Szpiro’s conjecture, effective Roth and Mordell: claimed by Alpöge (2026-12-07). His Lean proofs, public since, pass the checks Sutherland ran (2026-12-14). Not peer reviewed.</div>
      </div>
    </div>
  );
}

/* ───────────── Container ───────────── */

export default function AbcViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('explore');
  const [N, setN] = useState(10000);
  const { found, progress } = useScan(N);
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['explore', 'anatomy', 'proved'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['explore', 'Triples explorer'], ['anatomy', 'Why the radical is small'], ['proved', 'What is proved']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of the abc conjecture">
      <div role="tablist" style={S.tabs}>
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'explore' && <ExploreView preset={preset} N={N} setN={setN} found={found} progress={progress} />}
        {mode === 'anatomy' && <AnatomyView preset={preset} />}
        {mode === 'proved' && <ProvedView found={found} N={N} preset={preset} />}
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
  mono: { fontFamily: 'var(--mono)' },
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
  warn: { color: 'var(--claimed)', fontSize: 13.5, lineHeight: 1.5, margin: '8px 0' },
  h4: { fontSize: 15, margin: '18px 0 6px', color: 'var(--text)' },
  btn: { background: 'var(--bg-3)', color: 'var(--text)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer', fontSize: 14 },
  btnOn: { borderColor: 'var(--accent)', color: 'var(--accent)' },
  btnSm: { background: 'var(--bg-3)', color: 'var(--text)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 6, padding: '1px 8px', cursor: 'pointer', fontSize: 12 },
  sel: { background: 'var(--bg-3)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 6, padding: '3px 6px', fontSize: 14 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13.5, margin: '6px 0' },
  th: { textAlign: 'left', color: 'var(--muted)', fontWeight: 500, padding: '4px 8px', borderBottom: '1px solid var(--line)' },
  td: { padding: '4px 8px', borderBottom: '1px solid var(--line)', verticalAlign: 'top', overflowWrap: 'anywhere' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 8 },
  card: { borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '8px 10px', fontSize: 13.5, lineHeight: 1.45 },
};
