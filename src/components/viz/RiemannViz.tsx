import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'strip' | 'hardy' | 'primes';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

/** Imaginary parts of the first ten nontrivial zeros (rho = 1/2 + i*gamma). */
const ZEROS = [14.134725, 21.02204, 25.010858, 30.424876, 32.935062, 37.586178, 40.918719, 43.327073, 48.005151, 49.773832];

const MONO = 'var(--mono)';

/* ───────────── Mode 1: critical strip ───────────── */
function StripView({ preset }: { preset: Preset }) {
  const [showClassic, setShowClassic] = useState(true);
  const [show78, setShow78] = useState(true);
  const [showRH, setShowRH] = useState(true);
  const [hover, setHover] = useState<number | null>(null);

  // preset from a "see it" link: 'zeros' shows only the line and the zeros, 'rh' adds the pink half-plane with no zeros in it
  useEffect(() => {
    if (!preset || preset.tab !== 'strip') return;
    if (preset.name === 'zeros') { setShowRH(false); setShow78(false); setShowClassic(false); setHover(0); }
    else if (preset.name === 'rh') { setShowRH(true); setShow78(false); setShowClassic(false); setHover(null); }
  }, [preset]);

  const W = 720, H = 560, pl = 52, pr = 24, pt = 20, pb = 36;
  const TMAX = 52;
  const sx = (s: number) => pl + s * (W - pl - pr);
  const sy = (t: number) => H - pb - (t / TMAX) * (H - pt - pb);

  // Illustrative classical region: sigma > 1 - c / log t (c is NOT the true constant).
  const C = 0.25;
  const classic = useMemo(() => {
    const pts: string[] = [];
    for (let t = 3; t <= TMAX; t += 1) pts.push(`${sx(1 - C / Math.log(t)).toFixed(1)},${sy(t).toFixed(1)}`);
    pts.push(`${sx(1)},${sy(TMAX)}`, `${sx(1)},${sy(3)}`);
    return pts.join(' ');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tick = [0, 10, 20, 30, 40, 50];
  return (
    <div>
      <Says
        see="A map of numbers. The dotted vertical line is the line where the special zeros of the zeta function all sit. The ten dots are the first zeros."
        tryThis="Hover a dot to read its value. Then switch on the pink region: the claim is that no zero sits there, only on the dotted line."
      />
      <div style={S.row} role="group" aria-label="Regions to show">
        <label style={S.lbl}><input type="checkbox" checked={showRH} onChange={(e) => setShowRH(e.target.checked)} /> <span style={{ color: '#f472b6' }}>What RH says (proved 2026)</span> (every zero on the line, none to its right)</label>
        <label style={S.lbl}><input type="checkbox" checked={show78} onChange={(e) => setShow78(e.target.checked)} /> <span style={{ color: '#f59e0b' }}>Re s &gt; 7/8</span> (OpenAI 2026, earlier partial result, now superseded)</label>
        <label style={S.lbl}><input type="checkbox" checked={showClassic} onChange={(e) => setShowClassic(e.target.checked)} /> <span style={{ color: '#60a5fa' }}>Classical zero-free region</span> (illustrative constant)</label>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="The critical strip 0 < Re s < 1 with the critical line Re s = 1/2 and the first ten nontrivial zeros of the zeta function on it"
        style={{ width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 }}
      >
        {/* strip */}
        <rect x={sx(0)} y={sy(TMAX)} width={sx(1) - sx(0)} height={sy(0) - sy(TMAX)} fill="var(--bg-3)" />
        {showRH && <rect x={sx(0.5)} y={sy(TMAX)} width={sx(1) - sx(0.5)} height={sy(0) - sy(TMAX)} fill="#f472b6" opacity="0.16" />}
        {show78 && <rect x={sx(0.875)} y={sy(TMAX)} width={sx(1) - sx(0.875)} height={sy(0) - sy(TMAX)} fill="#f59e0b" opacity="0.32" />}
        {showClassic && <polygon points={classic} fill="#60a5fa" opacity="0.5" />}
        {/* axes */}
        {tick.map((t) => (
          <g key={t}>
            <line x1={pl} x2={W - pr} y1={sy(t)} y2={sy(t)} stroke="var(--line)" strokeWidth="1" />
            <text x={pl - 8} y={sy(t) + 4} textAnchor="end" fontSize="12" fill="var(--muted)" fontFamily={MONO}>{t}</text>
          </g>
        ))}
        {[0, 0.5, 1].map((s) => (
          <text key={s} x={sx(s)} y={H - 14} textAnchor="middle" fontSize="12" fill="var(--muted)" fontFamily={MONO}>{s}</text>
        ))}
        <text x={14} y={pt + 4} fontSize="12" fill="var(--muted)" fontFamily={MONO}>Im s</text>
        <text x={W - pr} y={H - 2} textAnchor="end" fontSize="12" fill="var(--muted)" fontFamily={MONO}>Re s</text>
        <line x1={sx(0)} x2={sx(0)} y1={sy(0)} y2={sy(TMAX)} stroke="var(--muted)" />
        <line x1={sx(1)} x2={sx(1)} y1={sy(0)} y2={sy(TMAX)} stroke="var(--muted)" />
        {/* critical line */}
        <line x1={sx(0.5)} x2={sx(0.5)} y1={sy(0)} y2={sy(TMAX)} stroke="var(--accent)" strokeWidth="2" strokeDasharray="6 4" />
        <text x={sx(0.5) + 8} y={pt + 12} fontSize="12" fill="var(--accent)" fontFamily={MONO}>critical line Re s = 1/2</text>
        {/* zeros */}
        {ZEROS.map((g, i) => (
          <g key={g}>
            <circle
              cx={sx(0.5)} cy={sy(g)} r={hover === i ? 8 : 5.5}
              fill="var(--accent-2)" stroke="var(--bg)" strokeWidth="1.5"
              tabIndex={0} role="img"
              aria-label={`Zero ${i + 1}: 1/2 + ${g}i`}
              style={{ cursor: 'pointer', outline: 'none' }}
              onPointerEnter={() => setHover(i)}
              onPointerLeave={() => setHover((h) => (h === i ? null : h))}
              onFocus={() => setHover(i)}
              onBlur={() => setHover((h) => (h === i ? null : h))}
            />
          </g>
        ))}
        {hover !== null && (
          <text x={sx(0.5) + 16} y={sy(ZEROS[hover]) + 4} fontSize="13" fill="var(--text)" fontFamily={MONO}>
            ρ{hover + 1} = 1/2 + {ZEROS[hover].toFixed(6)}i
          </text>
        )}
        {/* the blue region has no label inside: its width is far below one pixel column of text */}
      </svg>
      <div style={S.stats} aria-live="polite">
        {hover !== null
          ? <span>Zero number <b style={S.num}>{hover + 1}</b>: <b style={S.num}>1/2 + {ZEROS[hover].toFixed(6)}i</b></span>
          : <span>Hover or focus a blue dot to read the value of a zero.</span>}
      </div>
      <p style={S.cap}>
        Every nontrivial zero lies in the strip 0 &lt; Re s &lt; 1, and the first ten are plotted. Every one of them lies on the line, as RH (proved in 2026) says all of them do. The blue sliver is the classical zero-free region
        σ &gt; 1 − c/log t, drawn with an illustrative c, not the true constant. The orange band is the earlier 2026 partial result Re s &gt; 7/8 (OpenAI manuscript with a Lean comparator statement), now superseded. The pink half-plane is what RH says, and what the 2026 Lean-verified proof establishes: no zeros anywhere off the line, so the zero-free region reaches all the way to Re s &gt; 1/2.
      </p>
    </div>
  );
}

/* ───────────── Mode 2: Hardy Z function ───────────── */
const theta = (t: number) => (t / 2) * Math.log(t / (2 * Math.PI)) - t / 2 - Math.PI / 8 + 1 / (48 * t);

/** Hardy Z(t) via the Riemann–Siegel formula: main sum plus the first correction term. */
function hardyZ(t: number): number {
  const a = Math.sqrt(t / (2 * Math.PI));
  const N = Math.floor(a);
  const p = a - N;
  const th = theta(t);
  let s = 0;
  for (let n = 1; n <= N; n++) s += Math.cos(th - t * Math.log(n)) / Math.sqrt(n);
  const c0 = Math.cos(2 * Math.PI * (p * p - p - 1 / 16)) / Math.cos(2 * Math.PI * p);
  return 2 * s + (N % 2 === 0 ? -1 : 1) * Math.pow((2 * Math.PI) / t, 0.25) * c0;
}

function HardyView({ preset }: { preset: Preset }) {
  const T0 = 10, T1 = 60, STEP = 0.02;
  const { pts, roots, ymax } = useMemo(() => {
    const pts: [number, number][] = [];
    for (let t = T0; t <= T1 + 1e-9; t += STEP) pts.push([t, hardyZ(t)]);
    const roots: number[] = [];
    for (let i = 1; i < pts.length; i++) {
      if (pts[i - 1][1] * pts[i][1] < 0) {
        let lo = pts[i - 1][0], hi = pts[i][0];
        for (let k = 0; k < 40; k++) {
          const m = (lo + hi) / 2;
          if (hardyZ(lo) * hardyZ(m) <= 0) hi = m; else lo = m;
        }
        roots.push((lo + hi) / 2);
      }
    }
    const ymax = Math.ceil(Math.max(...pts.map((p) => Math.abs(p[1]))));
    return { pts, roots, ymax };
  }, []);
  const [hover, setHover] = useState<number | null>(null);

  // preset from a "see it" link: point the cursor at the first sign change (first zero, t about 14.13)
  useEffect(() => {
    if (preset && preset.tab === 'hardy' && preset.name === 'first-zero') setHover(Math.round((14.134725 - T0) / STEP));
  }, [preset]);

  const W = 900, H = 340, pl = 44, pr = 14, pt = 14, pb = 30;
  const x = (t: number) => pl + ((t - T0) / (T1 - T0)) * (W - pl - pr);
  const y = (v: number) => pt + (1 - (v + ymax) / (2 * ymax)) * (H - pt - pb);
  const path = pts.map(([t, v]) => `${x(t).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const hi = hover !== null ? Math.min(pts.length - 1, Math.max(0, hover)) : null;

  return (
    <div>
      <Says
        see="A wavy line that crosses the flat middle line again and again. Each dot where it crosses marks one of the special zeros."
        tryThis="Slide your pointer along the wave and count the crossings. Every crossing is a zero that sits exactly on the dotted line of the previous tab."
      />
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Hardy Z function for t from ${T0} to ${T1}; each sign change marks a zero of zeta on the critical line`}
        style={{ width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8, touchAction: 'none' }}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * W;
          setHover(Math.round(((px - pl) / (W - pl - pr)) * (pts.length - 1)));
        }}
        onPointerLeave={() => setHover(null)}
      >
        {[-ymax, 0, ymax].map((v) => (
          <g key={v}>
            <line x1={pl} x2={W - pr} y1={y(v)} y2={y(v)} stroke={v === 0 ? 'var(--muted)' : 'var(--line)'} />
            <text x={pl - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{v}</text>
          </g>
        ))}
        {[10, 20, 30, 40, 50, 60].map((t) => (
          <text key={t} x={x(t)} y={H - 10} textAnchor="middle" fontSize="11" fill="var(--muted)" fontFamily={MONO}>t={t}</text>
        ))}
        <polyline points={path} fill="none" stroke="var(--accent)" strokeWidth="1.6" strokeLinejoin="round" />
        {roots.map((r) => (
          <circle key={r} cx={x(r)} cy={y(0)} r="4.5" fill="var(--accent-2)" stroke="var(--bg)" strokeWidth="1.2" />
        ))}
        {hi !== null && (
          <g>
            <line x1={x(pts[hi][0])} x2={x(pts[hi][0])} y1={pt} y2={H - pb} stroke="var(--accent-2)" strokeDasharray="3 3" />
            <circle cx={x(pts[hi][0])} cy={y(pts[hi][1])} r="4" fill="var(--accent-2)" />
            <text x={Math.min(x(pts[hi][0]) + 8, W - 190)} y={pt + 14} fontSize="12" fill="var(--text)" fontFamily={MONO}>
              Z({pts[hi][0].toFixed(2)}) = {pts[hi][1].toFixed(3)}
            </text>
          </g>
        )}
      </svg>
      <div style={S.stats} aria-live="polite">
        <span><b style={S.num}>{roots.length}</b> sign changes found on [{T0}, {T1}]</span>
        <span>first ten: <span style={{ fontFamily: MONO }}>{roots.slice(0, 10).map((r) => r.toFixed(2)).join(', ')}</span></span>
      </div>
      <p style={S.cap}>
        Z(t) = e<sup>iθ(t)</sup> ζ(1/2 + it) is a real function, and |Z(t)| = |ζ(1/2 + it)|. So every sign change is a zero of ζ exactly on the critical line.
        It is computed here with the Riemann–Siegel formula (main sum plus its first correction term). The asymptotic formula is poor for small t, so the plot starts at t = 10.
        In a numeric check, the sign changes land within 0.01 of the ten known zeros listed in the first tab. Three more zeros appear after t = 50.
      </p>
    </div>
  );
}

/* ───────────── Mode 3: primes from zeros ───────────── */
const XMAX = 100;

function isPrime(n: number) {
  if (n < 2) return false;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
  return true;
}

/** Jumps of Chebyshev psi: log p at every prime power p^k. */
const JUMPS: { x: number; w: number }[] = (() => {
  const out: { x: number; w: number }[] = [];
  for (let n = 2; n <= XMAX; n++) {
    for (let p = 2; p <= n; p++) {
      if (!isPrime(p)) continue;
      let q = p;
      while (q < n) q *= p;
      if (q === n) out.push({ x: n, w: Math.log(p) });
    }
  }
  return out;
})();
const PRIMES = Array.from({ length: XMAX - 1 }, (_, i) => i + 2).filter(isPrime);

/** li(x) = gamma + ln ln x + sum (ln x)^k / (k k!) */
function li(x: number) {
  const L = Math.log(x);
  let s = 0.5772156649 + Math.log(L), term = 1;
  for (let k = 1; k < 60; k++) { term *= L / k; s += term / k; }
  return s;
}

/** Explicit formula: psi(x) = x - sum_rho x^rho/rho - log 2pi - 1/2 log(1 - x^-2), using the first K conjugate pairs. */
function psiApprox(x: number, K: number) {
  let s = 0;
  for (let k = 0; k < K; k++) {
    const g = ZEROS[k];
    const m = Math.sqrt(x), ph = g * Math.log(x);
    // 2 Re( x^(1/2+ig) / (1/2+ig) )
    s += (2 * m * (0.5 * Math.cos(ph) + g * Math.sin(ph))) / (0.25 + g * g);
  }
  return x - s - Math.log(2 * Math.PI) - 0.5 * Math.log(1 - 1 / (x * x));
}

function PrimesView({ preset }: { preset: Preset }) {
  const [K, setK] = useState(4);

  // preset from a "see it" link: no zeros, or all ten zeros
  useEffect(() => {
    if (!preset || preset.tab !== 'primes') return;
    if (preset.name === 'none') setK(0);
    else if (preset.name === 'all') setK(10);
  }, [preset]);
  const W = 900, pl = 44, pr = 14, pt = 12, pb = 26;
  const x = (v: number) => pl + ((v - 2) / (XMAX - 2)) * (W - pl - pr);

  const psiTrue = useMemo(() => {
    const pts: [number, number][] = [[2 - 1e-9, 0]];
    let acc = 0;
    for (const j of JUMPS) {
      pts.push([j.x, acc]);
      acc += j.w;
      pts.push([j.x, acc]);
    }
    pts.push([XMAX, acc]);
    return pts;
  }, []);
  const approx = useMemo(() => {
    const out: [number, number][] = [];
    for (let v = 2; v <= XMAX + 1e-9; v += 0.25) out.push([v, psiApprox(v, K)]);
    return out;
  }, [K]);

  const H1 = 300, Y1 = 105;
  const y1 = (v: number) => pt + (1 - v / Y1) * (H1 - pt - pb);
  const piPts = useMemo(() => {
    const pts: [number, number][] = [[2, 0]];
    let c = 0;
    for (const p of PRIMES) { pts.push([p, c]); c++; pts.push([p, c]); }
    pts.push([XMAX, c]);
    return pts;
  }, []);
  const liPts = useMemo(() => {
    const out: [number, number][] = [];
    for (let v = 2; v <= XMAX + 1e-9; v += 0.5) out.push([v, li(v) - li(2)]);
    return out;
  }, []);
  const H2 = 220, Y2 = 32;
  const y2 = (v: number) => pt + (1 - v / Y2) * (H2 - pt - pb);

  const poly = (a: [number, number][], f: (v: number) => number) => a.map(([u, v]) => `${x(u).toFixed(1)},${f(v).toFixed(1)}`).join(' ');
  const ticksX = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

  return (
    <div>
      <Says
        see="A staircase that jumps at every prime, and a smooth wavy line trying to copy it. Each zero adds one wave to the smooth line."
        tryThis="Move the slider from no zeros to ten. The wavy line gets closer to the staircase corners, as if the primes were music made of the zeros."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          zeros used K = <b style={S.num}>{K}</b> (pairs ρ, ρ̄)
          <input type="range" min={0} max={10} value={K} onChange={(e) => setK(+e.target.value)} aria-label="Number of zeta zeros used in the explicit formula" />
        </label>
      </div>
      <svg viewBox={`0 0 ${W} ${H1}`} role="img" aria-label={`Chebyshev function psi of x up to 100 as a staircase, and its approximation by the explicit formula with ${K} zeros`}
        style={{ width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 }}>
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line x1={pl} x2={W - pr} y1={y1(v)} y2={y1(v)} stroke="var(--line)" />
            <text x={pl - 6} y={y1(v) + 4} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{v}</text>
          </g>
        ))}
        {ticksX.map((t) => (
          <text key={t} x={x(t)} y={H1 - 8} textAnchor="middle" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{t}</text>
        ))}
        <polyline points={poly(psiTrue, y1)} fill="none" stroke="var(--accent)" strokeWidth="1.6" />
        <polyline points={poly(approx, y1)} fill="none" stroke="var(--accent-2)" strokeWidth="1.8" strokeLinejoin="round" />
        <text x={pl + 8} y={pt + 14} fontSize="12" fill="var(--accent)" fontFamily={MONO}>ψ(x) (true, Chebyshev)</text>
        <text x={pl + 8} y={pt + 30} fontSize="12" fill="var(--accent-2)" fontFamily={MONO}>explicit formula, K = {K}</text>
      </svg>
      <svg viewBox={`0 0 ${W} ${H2}`} role="img" aria-label="Prime counting function pi of x up to 100 as a staircase, with the smooth curve li(x) minus li(2)"
        style={{ width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8, marginTop: 10 }}>
        {[0, 10, 20, 30].map((v) => (
          <g key={v}>
            <line x1={pl} x2={W - pr} y1={y2(v)} y2={y2(v)} stroke="var(--line)" />
            <text x={pl - 6} y={y2(v) + 4} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{v}</text>
          </g>
        ))}
        {ticksX.map((t) => (
          <text key={t} x={x(t)} y={H2 - 8} textAnchor="middle" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{t}</text>
        ))}
        <polyline points={poly(piPts, y2)} fill="none" stroke="var(--accent)" strokeWidth="1.6" />
        <polyline points={poly(liPts, y2)} fill="none" stroke="#f472b6" strokeWidth="1.6" strokeDasharray="5 3" />
        <text x={pl + 8} y={pt + 14} fontSize="12" fill="var(--accent)" fontFamily={MONO}>π(x): number of primes ≤ x</text>
        <text x={pl + 8} y={pt + 30} fontSize="12" fill="#f472b6" fontFamily={MONO}>li(x) − li(2): smooth guess</text>
      </svg>
      <p style={S.cap}>
        Top: Chebyshev&rsquo;s ψ(x) counts each prime power p<sup>k</sup> ≤ x with weight log p. It is plotted instead of π(x) because the explicit formula
        ψ(x) = x − Σ<sub>ρ</sub> x<sup>ρ</sup>/ρ − log 2π − ½ log(1 − x<sup>−2</sup>) is exact and simpler for ψ. Each pair of zeros adds one wave whose frequency is the
        height γ of the zero. With K = 0 you only see the smooth part; with more zeros the waves start to build the corners of the staircase. With ten zeros the approximation
        is already close, but it never turns into a perfect staircase until all of the infinitely many zeros are used. Bottom: π(x) against the smooth curve li(x) − li(2). RH is equivalent to the statement
        that the gap between them stays of size about √x log x, and RH was proved in 2026.
      </p>
    </div>
  );
}

/* ───────────── Container ───────────── */
export default function RiemannViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('strip');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['strip', 'hardy', 'primes'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['strip', 'Critical strip'], ['hardy', 'Hardy Z on the line'], ['primes', 'Primes from zeros']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of the Riemann Hypothesis">
      <div role="tablist" style={S.tabs}>
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'strip' && <StripView preset={preset} />}
        {mode === 'hardy' && <HardyView preset={preset} />}
        {mode === 'primes' && <PrimesView preset={preset} />}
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
