import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'smooth' | 'handles' | 'ladder';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const PINK = '#f472b6';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';
const AMBER = '#fbbf24';

/* ───────────── Tab 1a: homeomorphic is not the same as diffeomorphic (1D toy) ───────────── */

// The map f(x) = x^3 is a homeomorphism of the line, and smooth, but its inverse
// g(t) = cbrt(t) has slope h^(-2/3) in the symmetric difference quotient at 0 (exact:
// (cbrt(h) - cbrt(-h)) / (2h) = h^(1/3) / h = h^(-2/3)), so f is not a diffeomorphism.
const cbrt = (x: number) => Math.sign(x) * Math.pow(Math.abs(x), 1 / 3);

function LineToy({ preset }: { preset: Preset }) {
  const [logh, setLogh] = useState(-1); // h = 10^logh

  // preset from a "see it" link: shrink the window around 0 until the slope is huge
  useEffect(() => {
    if (preset && preset.tab === 'smooth' && preset.name === 'cube-root') setLogh(-7);
  }, [preset]);
  const h = Math.pow(10, logh);
  const slope = (cbrt(h) - cbrt(-h)) / (2 * h);

  const W = 560, H = 260, R = 1.4;
  const sx = (x: number) => 40 + ((x + R) / (2 * R)) * (W - 80);
  const sy = (y: number) => H - 30 - ((y + R) / (2 * R)) * (H - 60);
  const pts = (fn: (x: number) => number) => {
    const out: string[] = [];
    for (let i = 0; i <= 200; i++) {
      const x = -R + (2 * R * i) / 200;
      const y = fn(x);
      if (Math.abs(y) <= R) out.push(`${sx(x).toFixed(1)},${sy(y).toFixed(1)}`);
    }
    return out.join(' ');
  };
  const secant = [-h, h].map((t) => ({ x: t, y: cbrt(t) }));

  return (
    <div>
      <p style={S.cap}>
        Two copies of the line, glued by f(x) = x³. It is a homeomorphism (continuous, with a continuous inverse). It is also smooth.
        But its inverse, the cube root, is not smooth at 0: its slope blows up. So f is not a diffeomorphism. This is the same
        gap as in the real problem, in miniature: a continuous deformation does not have to preserve smoothness.
      </p>
      <div style={S.row}>
        <label style={S.lbl}>
          <span>Window around 0: h = <span style={S.num}>{h.toExponential(1)}</span></span>
          <input type="range" min={-8} max={0} step={0.1} value={logh} onChange={(e) => setLogh(Number(e.target.value))} aria-label="Half-width h of the window around zero, on a log scale" />
        </label>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label="Graph of x cubed in blue and of its inverse, the cube root, in pink. The cube root has a vertical tangent at the origin."
        style={S.svg}>
        <line x1={sx(-R)} x2={sx(R)} y1={sy(0)} y2={sy(0)} stroke="var(--muted)" strokeWidth="0.7" />
        <line x1={sx(0)} x2={sx(0)} y1={sy(-R)} y2={sy(R)} stroke="var(--muted)" strokeWidth="0.7" />
        <polyline points={pts((x) => x * x * x)} fill="none" stroke={BLUE} strokeWidth="2" />
        <polyline points={pts(cbrt)} fill="none" stroke={PINK} strokeWidth="2" />
        <line x1={sx(-R)} y1={sy(-R)} x2={sx(R)} y2={sy(R)} stroke="var(--line)" strokeDasharray="4 4" />
        {secant.map((p, i) => (
          <circle key={i} cx={sx(p.x)} cy={sy(p.y)} r="4" fill={PINK} />
        ))}
        <text x={sx(R) - 4} y={sy(0) - 6} textAnchor="end" fill={BLUE} fontSize="12">f(x) = x³ (smooth)</text>
        <text x={sx(0) + 8} y={sy(R) + 12} fill={PINK} fontSize="12">f⁻¹(t) = cube root (vertical tangent at 0)</text>
      </svg>
      <div style={S.stats} aria-live="polite">
        <span>slope of f⁻¹ over [−h, h]: <span style={S.num}>{slope.toPrecision(3)}</span></span>
        <span>exact value h^(−2/3): <span style={S.num}>{Math.pow(h, -2 / 3).toPrecision(3)}</span></span>
      </div>
      <p style={S.cap}>
        Shrink h and the slope grows without bound, so the cube root has no derivative at 0. (Honest caveat: on the line this
        particular gap is harmless. The atlas built from the chart x³ and the usual atlas give diffeomorphic smooth structures,
        through another map. The real question is whether, for a homotopy 4-sphere, any diffeomorphism to the standard sphere
        exists at all.)
      </p>
    </div>
  );
}

/* ───────────── Tab 1b: Kervaire–Milnor table ───────────── */

// Order of Theta_n, the group of oriented smooth homotopy n-spheres up to oriented
// diffeomorphism (h-cobordism for n = 4), n = 1..20, as listed in Wikipedia's
// "Exotic sphere" table (from Kervaire and Milnor 1963, with the n = 19 value corrected).
// n = 4 is deliberately unknown.
const THETA: (number | null)[] = [1, 1, 1, null, 1, 1, 28, 2, 8, 6, 992, 1, 3, 2, 16256, 2, 16, 16, 523264, 24];

function noteFor(n: number): string {
  const t = THETA[n - 1];
  if (n === 4)
    return 'Dimension 4: unknown before December 2026. Whether the 4-sphere has a second smooth structure was the last open case of the smooth Poincaré conjecture. OpenAI now claims it does, and infinitely many. Claimed, not accepted.';
  if (n === 7) return 'Dimension 7: 28 smooth structures. Milnor (1956) found the first exotic sphere here, homeomorphic but not diffeomorphic to S^7.';
  if (n === 12) return 'Dimension 12: only the standard smooth structure. Mathlib lists n = 12 among the dimensions where the smooth conjecture is true, together with 1, 2, 3, 5, 6, 56 and 61.';
  if (t === 1) return `Dimension ${n}: one smooth structure. The smooth Poincaré conjecture holds here.`;
  return `Dimension ${n}: ${t} smooth structures up to oriented diffeomorphism, so exotic ${n}-spheres exist.`;
}

function ThetaTable({ preset }: { preset: Preset }) {
  const [sel, setSel] = useState(4);

  // preset from a "see it" link: select dimension 7 (Milnor's exotic spheres) or dimension 4 (the open case)
  useEffect(() => {
    if (!preset || preset.tab !== 'smooth') return;
    if (preset.name === 'exotic7') setSel(7);
    else if (preset.name === 'dim4') setSel(4);
  }, [preset]);
  return (
    <div>
      <p style={S.cap}>
        Smooth structures on the n-sphere, up to oriented diffeomorphism (the order of the Kervaire–Milnor group Θₙ). 1 means
        only the standard one. Click a cell.
      </p>
      <div style={S.grid} role="group" aria-label="Order of the group of smooth homotopy spheres by dimension">
        {THETA.map((t, i) => {
          const n = i + 1;
          const col = n === 4 ? AMBER : t === 1 ? GREEN : PINK;
          return (
            <button key={n} onClick={() => setSel(n)} aria-pressed={sel === n}
              style={{ ...S.cell, borderColor: col, outline: sel === n ? `2px solid ${col}` : 'none' }}>
              <span style={{ color: 'var(--muted)', fontSize: 11 }}>n = {n}</span>
              <span style={{ color: col, fontFamily: 'var(--mono)', fontSize: 15, fontWeight: 600 }}>{t === null ? '?' : t.toLocaleString('en-US')}</span>
            </button>
          );
        })}
      </div>
      <p style={S.cap} aria-live="polite">{noteFor(sel)}</p>
      <p style={S.cap}>
        Green: only the standard structure. Pink: exotic spheres exist. Amber: dimension 4. The value for n = 19 is the corrected
        one (the 1963 paper's table is off by a factor of 2, per Wikipedia). For n ≥ 5 these are all homotopy spheres: Smale (1961)
        shows each is homeomorphic to the sphere, so the table counts smooth structures.
      </p>
    </div>
  );
}

function SmoothView({ preset }: { preset: Preset }) {
  return (
    <div>
      <Says
        see="Top: two ways of matching a line with itself, one smooth and one with a sharp spot. Bottom: a row of boxes, one per dimension, counting the smooth versions of a sphere."
        tryThis="Shrink the window around zero and watch the slope of the pink curve explode. Then click dimension 7, and dimension 4, the one box nobody knew."
      />
      <LineToy preset={preset} />
      <hr style={S.hr} />
      <ThetaTable preset={preset} />
    </div>
  );
}

/* ───────────── Tab 2: handle counts (schematic) ───────────── */

function HandlesView({ preset }: { preset: Preset }) {
  const [h, setH] = useState({ h1: 0, h2: 0, h3: 0 });

  // preset from a "see it" link: the standard sphere, or the smallest counts compatible with the claim
  useEffect(() => {
    if (!preset || preset.tab !== 'handles') return;
    if (preset.name === 'standard') setH({ h1: 0, h2: 0, h3: 0 });
    else if (preset.name === 'claim') setH({ h1: 1, h2: 2, h3: 1 });
  }, [preset]);
  const chi = 1 - h.h1 + h.h2 - h.h3 + 1; // one 0-handle and one 4-handle
  const balanced = chi === 2; // equivalent to h2 = h1 + h3
  const gsc = h.h1 === 0; // no 1-handles: "geometrically simply connected"
  const both = h.h1 >= 1 && h.h3 >= 1;
  const set = (k: 'h1' | 'h2' | 'h3', v: number) => setH((o) => ({ ...o, [k]: v }));
  const W = 620, H = 220;
  const cols = [0, 1, 2, 3, 4];
  const counts = [1, h.h1, h.h2, h.h3, 1];
  const cx = (i: number) => 70 + i * 120;
  const colr = (i: number) => (i === 1 || i === 3 ? PINK : i === 2 ? BLUE : GREEN);

  return (
    <div>
      <Says
        see="A shape built like a toy from numbered pieces, shown only as counts of each kind of piece. The ordinary sphere needs just two big pieces."
        tryThis="Press the standard sphere, then the claim preset. The claimed strange spheres need extra pieces of two kinds that the ordinary one never needs."
      />
      <p style={S.cap}>
        A handle decomposition builds a closed 4-manifold from pieces called k-handles, k = 0 to 4. The standard S⁴ is one 0-handle
        and one 4-handle (a ball and a ball). A homotopy sphere needs the alternating count 1 − h₁ + h₂ − h₃ + 1 to equal 2
        (the Euler characteristic of S⁴), a necessary condition. The OpenAI Khovanov paper claims its spheres need at least one
        1-handle and at least one 3-handle in every decomposition, which no decomposition of the standard sphere needs.
        This is a schematic of the counts, not a picture of the manifold.
      </p>
      <div style={S.row} role="group" aria-label="Handle count presets">
        <button style={S.tab} onClick={() => setH({ h1: 0, h2: 0, h3: 0 })}>Standard S⁴</button>
        <button style={S.tab} onClick={() => setH({ h1: 1, h2: 2, h3: 1 })}>Smallest counts compatible with the claim</button>
        <button style={S.tab} onClick={() => setH({ h1: 0, h2: 2, h3: 0 })}>Not a sphere (χ = 4)</button>
      </div>
      <div style={S.row}>
        {(['h1', 'h2', 'h3'] as const).map((k) => (
          <label key={k} style={S.lbl}>
            <span>{k[0]}<sub>{k[1]}</sub> = <span style={S.num}>{h[k]}</span></span>
            <input type="range" min={0} max={6} step={1} value={h[k]} onChange={(e) => set(k, Number(e.target.value))} aria-label={`Number of ${k[1]}-handles`} />
          </label>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label="Schematic of handle counts by index. Index 0 and 4 have one handle each. The counts for 1, 2 and 3 follow the sliders."
        style={S.svg}>
        {cols.map((i) => (
          <g key={i}>
            <text x={cx(i)} y="26" textAnchor="middle" fill="var(--muted)" fontSize="13">{i}-handles</text>
            {Array.from({ length: counts[i] }, (_, j) => (
              <circle key={j} cx={cx(i) + ((j % 3) - 1) * 26} cy={70 + Math.floor(j / 3) * 30} r="11"
                fill={colr(i)} fillOpacity={0.25} stroke={colr(i)} strokeWidth="2" />
            ))}
            <text x={cx(i)} y={H - 24} textAnchor="middle" fill={colr(i)} fontSize="15" fontFamily="var(--mono)">{counts[i]}</text>
          </g>
        ))}
        <line x1={cx(0) + 40} x2={cx(4) - 40} y1={H - 44} y2={H - 44} stroke="var(--line)" />
      </svg>
      <div style={S.stats} aria-live="polite">
        <span>χ = <span style={S.num}>{chi}</span> {balanced ? '(matches a homotopy 4-sphere)' : '(cannot be a homotopy 4-sphere)'}</span>
        <span>1-handles: <span style={S.num}>{gsc ? 'none' : h.h1}</span></span>
        <span>3-handles: <span style={S.num}>{h.h3 === 0 ? 'none' : h.h3}</span></span>
      </div>
      <p style={S.cap}>
        {!balanced
          ? 'The Euler characteristic must be 2, which forces h₂ = h₁ + h₃. Adjust the sliders.'
          : both
            ? 'This count has both 1- and 3-handles. If the claim is right, this is the kind of decomposition every one of the constructed spheres needs. Smallest counts allowed by χ are shown; the paper gives no minimal number, so the numbers here are only the least that the Euler characteristic allows.'
            : gsc && h.h3 === 0
              ? 'No 1-handles and no 3-handles: this is the situation the paper claims is impossible for its spheres. Kirby asked in Problem 4.18 whether every simply connected closed smooth 4-manifold has such a decomposition; the paper answers no.'
              : 'Only one of the two kinds is present. By turning a decomposition upside down, 1-handles and 3-handles swap, so the paper\'s claim is about needing both kinds.'}
      </p>
    </div>
  );
}

/* ───────────── Tab 3: verification ladder ───────────── */

interface Step { name: string; state: 'yes' | 'partly' | 'no'; what: string; adds: string; }

const STEPS: Step[] = [
  {
    name: 'Six manuscripts',
    state: 'yes',
    what: 'Posted by OpenAI in openai/math family 381 on 2026-12-04: Khovanov homology route, monopole route, smooth knotting, Yamabe invariant, infinitely many spheres, connected-sum monoid. Long (the Khovanov paper has about 175 pages).',
    adds: 'A complete argument that people can read. The papers themselves have not been refereed.',
  },
  {
    name: 'Lean statement',
    state: 'yes',
    what: 'SmoothPoincare.lean states the negation of the smooth conjecture in dimension 4 with Mathlib definitions only (IsManifold, homotopy equivalence, diffeomorphism). The proof is sorry on purpose: Comparator swaps in the real proof.',
    adds: 'A short statement a topologist can read in a few minutes. If it says the right thing, a proof of it settles the question, whatever the papers say.',
  },
  {
    name: 'Lean proof',
    state: 'yes',
    what: 'OAI/Geometry/SmoothPoincare.lean has no sorry and no new axiom, and neither does anything it imports (2,545 files, found by a text scan, not by compiling). It uses the monopole route, not the Khovanov one. The pull request says Lean and Comparator were not run for it, but outside builds have run since (next step).',
    adds: 'A machine-checked proof of the statement above, with only the standard axioms. The proof differs from the papers, so the papers\' arguments stay unchecked.',
  },
  {
    name: 'Independent replay',
    state: 'yes',
    what: 'Andrew Sutherland (MIT) replayed two separate Lean proofs, OpenAI\'s and one posted by Ciprian Manolescu with Lean code by Levent Alpöge at Anthropic. Comparator accepts both (page of 2026-12-08).',
    adds: 'Someone else compiles the proof and checks it against the stated theorem, which rules out a build or axiom problem.',
  },
  {
    name: 'Expert review',
    state: 'no',
    what: 'No published review of the papers found (checked 2026-12-16). Manolescu, a topologist, posted the second Lean proof, which is not a review of OpenAI\'s manuscripts.',
    adds: 'Whether the statement says what it should, and whether the papers hold: the 2026-10-07 withdrawal of three Hodge manuscripts is the precedent for caution.',
  },
  {
    name: 'Peer review',
    state: 'no',
    what: 'None. The manuscripts are not submitted anywhere that this page found.',
    adds: 'The usual standard for accepting a result as established.',
  },
];

function LadderView({ preset }: { preset: Preset }) {
  const [sel, setSel] = useState(2);

  // preset from a "see it" link: the Lean proof step, or the expert review step
  useEffect(() => {
    if (!preset || preset.tab !== 'ladder') return;
    if (preset.name === 'lean') setSel(2);
    else if (preset.name === 'review') setSel(4);
  }, [preset]);
  const s = STEPS[sel];
  const col = (st: Step['state']) => (st === 'yes' ? GREEN : st === 'partly' ? AMBER : PINK);
  const label = (st: Step['state']) => (st === 'yes' ? 'done' : st === 'partly' ? 'partly' : 'none yet');
  const done = STEPS.filter((x) => x.state === 'yes').length;
  return (
    <div>
      <Says
        see="A staircase of six checks, from reading the papers to formal peer review. Green is done, amber is half done, pink is not done yet."
        tryThis="Click the Lean proof step, then the expert review step. The computer check is done and was repeated by someone else; a published expert reading of the papers is still missing."
      />
      <p style={S.cap}>
        What stands behind the claim today, step by step. Click a step. Green is done, amber is partial, pink is missing.
      </p>
      <div role="list" style={S.ladder}>
        {STEPS.map((st, i) => (
          <button key={st.name} role="listitem" onClick={() => setSel(i)} aria-pressed={sel === i}
            style={{ ...S.step, borderColor: col(st.state), outline: sel === i ? `2px solid ${col(st.state)}` : 'none' }}>
            <span style={{ color: 'var(--muted)', fontSize: 11 }}>step {i + 1}</span>
            <span style={{ fontWeight: 600 }}>{st.name}</span>
            <span style={{ color: col(st.state), fontFamily: 'var(--mono)', fontSize: 12 }}>{label(st.state)}</span>
          </button>
        ))}
      </div>
      <div style={S.detail} aria-live="polite">
        <p style={{ margin: '0 0 8px' }}><span style={{ color: col(s.state), fontWeight: 600 }}>{s.name}.</span> {s.what}</p>
        <p style={{ margin: 0, color: 'var(--muted)' }}>What this step adds: {s.adds}</p>
      </div>
      <div style={S.stats}>
        <span>Steps fully done: <span style={S.num}>{done} of {STEPS.length}</span></span>
      </div>
    </div>
  );
}

/* ───────────── Container ───────────── */
export default function SmoothPoincare4dViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('smooth');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['smooth', 'handles', 'ladder'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['smooth', 'Same shape, different smoothness'], ['handles', 'Handles (schematic)'], ['ladder', 'How checked is the claim?']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of the smooth four-dimensional Poincaré conjecture">
      <div role="tablist" style={S.tabs}>
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'smooth' && <SmoothView preset={preset} />}
        {mode === 'handles' && <HandlesView preset={preset} />}
        {mode === 'ladder' && <LadderView preset={preset} />}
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
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0' },
  svg: { width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8 },
  hr: { borderWidth: 0, borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: 'var(--line)', margin: '18px 0' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(86px, 1fr))', gap: 6 },
  cell: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, background: 'var(--bg)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 6, padding: '6px 4px', cursor: 'pointer', color: 'var(--text)' },
  ladder: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8 },
  step: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 3, background: 'var(--bg)', borderWidth: 2, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '8px 10px', cursor: 'pointer', color: 'var(--text)', textAlign: 'left', fontSize: 13.5 },
  detail: { background: 'var(--bg)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '10px 12px', marginTop: 10, fontSize: 14, lineHeight: 1.5 },
};
