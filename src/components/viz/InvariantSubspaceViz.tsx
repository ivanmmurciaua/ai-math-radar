import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'finite' | 'block' | 'cartoon';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const MONO = 'var(--mono)';
const PINK = '#f472b6';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';

/* ───────────── Mode 1: finite dimensions always have an invariant line ───────────── */

interface Eig { re: number; im: number; vec: [number, number] | null; }

function eigen(a: number, b: number, c: number, d: number): { eigs: Eig[]; scalar: boolean } {
  const tr = a + d, det = a * d - b * c;
  const disc = (tr * tr) / 4 - det;
  const scalar = Math.abs(b) < 1e-9 && Math.abs(c) < 1e-9 && Math.abs(a - d) < 1e-9;
  if (scalar) return { eigs: [{ re: a, im: 0, vec: null }], scalar: true };
  if (disc < -1e-9) {
    const p = tr / 2, q = Math.sqrt(-disc);
    return { eigs: [{ re: p, im: q, vec: null }, { re: p, im: -q, vec: null }], scalar: false };
  }
  const s = Math.sqrt(Math.max(disc, 0));
  const lams = s < 1e-6 ? [tr / 2] : [tr / 2 + s, tr / 2 - s];
  const eigs: Eig[] = lams.map((l) => {
    let v: [number, number] = [b, l - a];
    if (Math.hypot(v[0], v[1]) < 1e-9) v = [l - d, c];
    if (Math.hypot(v[0], v[1]) < 1e-9) v = Math.abs(l - a) < 1e-9 ? [1, 0] : [0, 1];
    const n = Math.hypot(v[0], v[1]);
    return { re: l, im: 0, vec: [v[0] / n, v[1] / n] as [number, number] };
  });
  return { eigs, scalar: false };
}

const f2 = (x: number) => (Math.abs(x) < 0.005 ? '0.00' : x.toFixed(2));

function FiniteView({ preset }: { preset: Preset }) {
  const [m, setM] = useState({ a: 1.5, b: 0.8, c: 0.3, d: 0.9 });
  const [t, setT] = useState(1);
  // preset from a "see it" link: a stretch with real eigen-lines, or a rotation with none (over the real numbers)
  useEffect(() => {
    if (!preset || preset.tab !== 'finite') return;
    setT(1);
    setM(preset.name === 'rotation' ? { a: 0.5, b: -0.866, c: 0.866, d: 0.5 } : { a: 1.6, b: 0, c: 0, d: 0.6 });
  }, [preset]);
  const { a, b, c, d } = m;
  const info = useMemo(() => eigen(a, b, c, d), [a, b, c, d]);

  const W = 560, H = 420, R = 3.2;
  const sx = (x: number) => W / 2 + (x / R) * (H / 2);
  const sy = (y: number) => H / 2 - (y / R) * (H / 2);
  // interpolated matrix (1 - t) I + t M
  const A = (1 - t) + t * a, B = t * b, C = t * c, D = (1 - t) + t * d;
  const ap = (x: number, y: number): [number, number] => [A * x + B * y, C * x + D * y];

  const gridLines: string[] = [];
  for (let k = -3; k <= 3; k++) {
    const h: string[] = [], v: string[] = [];
    for (let s = -3; s <= 3.001; s += 0.5) {
      const ph = ap(s, k), pv = ap(k, s);
      h.push(`${sx(ph[0]).toFixed(1)},${sy(ph[1]).toFixed(1)}`);
      v.push(`${sx(pv[0]).toFixed(1)},${sy(pv[1]).toFixed(1)}`);
    }
    gridLines.push(h.join(' '), v.join(' '));
  }
  const circ: string[] = [];
  for (let k = 0; k <= 64; k++) {
    const th = (k / 64) * 2 * Math.PI;
    const p = ap(Math.cos(th), Math.sin(th));
    circ.push(`${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`);
  }

  const realLines = info.eigs.filter((e) => e.vec);
  const set = (k: 'a' | 'b' | 'c' | 'd', v: number) => setM((o) => ({ ...o, [k]: v }));
  const presets: [string, number, number, number, number][] = [
    ['Stretch', 1.6, 0, 0, 0.6],
    ['Shear', 1, 1, 0, 1],
    ['Rotation 60°', 0.5, -0.866, 0.866, 0.5],
    ['Generic', 1.5, 0.8, 0.3, 0.9],
  ];

  return (
    <div>
      <Says
        see="A flat sheet of grid lines being stretched, turned or sheared by a machine. The coloured lines are directions the machine only stretches, never turns."
        tryThis="Pick Stretch and drag Apply the map: the coloured lines stay put. Then pick Rotation: no line survives, but a hidden complex one always does."
      />
      <div style={S.row} role="group" aria-label="Matrix presets">
        {presets.map(([n, pa, pb, pc, pd]) => (
          <button key={n} style={S.tab} onClick={() => setM({ a: pa, b: pb, c: pc, d: pd })}>{n}</button>
        ))}
      </div>
      <div style={S.row}>
        {(['a', 'b', 'c', 'd'] as const).map((k) => (
          <label key={k} style={S.lbl}>
            <span style={{ fontFamily: MONO, color: 'var(--accent)' }}>{k} = {f2(m[k])}</span>
            <input type="range" min={-2} max={2} step={0.05} value={m[k]} onChange={(e) => set(k, Number(e.target.value))} aria-label={`Matrix entry ${k}`} />
          </label>
        ))}
      </div>
      <div style={S.row}>
        <label style={S.lbl}>
          <span>Apply the map: <span style={S.num}>{Math.round(t * 100)}%</span></span>
          <input type="range" min={0} max={1} step={0.01} value={t} onChange={(e) => setT(Number(e.target.value))} aria-label="How far to apply the map, from the identity to the full matrix" />
        </label>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label="A plane grid deformed by a two by two matrix. Lines through the origin along real eigenvectors are drawn on top: each is mapped into itself."
        style={{ width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 }}>
        {gridLines.map((p, i) => <polyline key={i} points={p} fill="none" stroke="var(--line)" strokeWidth="1" />)}
        <polyline points={circ.join(' ')} fill="rgba(124,196,255,0.10)" stroke={BLUE} strokeWidth="1.5" />
        {realLines.map((e, i) => {
          const v = e.vec as [number, number];
          const x1 = -R * 1.6 * v[0], y1 = -R * 1.6 * v[1], x2 = R * 1.6 * v[0], y2 = R * 1.6 * v[1];
          const col = i === 0 ? PINK : GREEN;
          const w = ap(v[0] * 1.0, v[1] * 1.0);
          return (
            <g key={i}>
              <line x1={sx(x1)} y1={sy(y1)} x2={sx(x2)} y2={sy(y2)} stroke={col} strokeWidth="2" strokeDasharray="7 4" />
              <circle cx={sx(v[0])} cy={sy(v[1])} r="4" fill="none" stroke={col} strokeWidth="1.5" />
              <circle cx={sx(w[0])} cy={sy(w[1])} r="5" fill={col} />
            </g>
          );
        })}
        <line x1={sx(-R)} x2={sx(R)} y1={sy(0)} y2={sy(0)} stroke="var(--muted)" strokeWidth="0.7" />
        <line x1={sx(0)} x2={sx(0)} y1={sy(-R)} y2={sy(R)} stroke="var(--muted)" strokeWidth="0.7" />
        <circle cx={sx(0)} cy={sy(0)} r="3" fill="var(--text)" />
      </svg>
      <div style={S.stats} aria-live="polite">
        {info.scalar && <span>Scalar matrix: every line through the origin is invariant.</span>}
        {info.eigs.map((e, i) => (
          <span key={i}>
            eigenvalue <span style={S.num}>{f2(e.re)}{e.im ? ` ${e.im > 0 ? '+' : '−'} ${f2(Math.abs(e.im))}i` : ''}</span>
          </span>
        ))}
      </div>
      <p style={S.cap}>
        {realLines.length > 0
          ? 'The dashed line is spanned by an eigenvector v, so T maps it into itself (T v is a multiple of v). The hollow ring is v and the filled dot is T v: it stays on the line. That one-dimensional piece is a closed invariant subspace.'
          : info.scalar ? 'Every vector is an eigenvector.' : 'A real rotation has no invariant line in the real plane, but the problem is posed over the complex numbers, where the eigenvalues above exist and give a complex invariant line. Over ℂ, every matrix has an eigenvalue, because every polynomial has a root. That is exactly the argument that fails to carry over to infinite dimensions.'}
      </p>
    </div>
  );
}

/* ───────────── Mode 2: nilpotent block with a cyclic vector ───────────── */

function BlockView({ preset }: { preset: Preset }) {
  const [n, setN] = useState(6);
  const [tail, setTail] = useState(2);
  const [v, setV] = useState<boolean[]>([false, false, true, false, false, false, false, false]);
  // preset from a "see it" link: start from the first vector (it builds everything), or from a later one (it builds only a tail)
  useEffect(() => {
    if (!preset || preset.tab !== 'block') return;
    setN(6); setTail(2);
    setV(preset.name === 'tail' ? [false, false, true, false, false, false, false, false] : [true, false, false, false, false, false, false, false]);
  }, [preset]);
  const nn = n;
  const first = v.slice(0, nn).findIndex(Boolean); // index of the first nonzero coordinate, or -1
  const gen = first === -1 ? nn : first; // orbit of v spans the tail starting at index `gen`
  const tl = Math.min(tail, nn);

  const W = 600, H = 150, pad = 40, step = (W - 2 * pad) / Math.max(nn - 1, 1);
  const x = (i: number) => pad + i * step;
  return (
    <div>
      <Says
        see="A chain of boxes where each one is pushed into the next, and the last falls off the end. Highlighted boxes are what a chosen starting vector can reach."
        tryThis="Start from the first box: it reaches the whole chain. Start from a later box: it reaches only the tail. Rooms exist here. The big question is about infinite chains."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          <span>Block size n = <span style={S.num}>{n}</span></span>
          <input type="range" min={3} max={8} step={1} value={n} onChange={(e) => setN(Number(e.target.value))} aria-label="Size of the nilpotent block" />
        </label>
      </div>
      <p style={S.cap}>The operator T sends e<sub>1</sub> → e<sub>2</sub> → … → e<sub>n</sub> → 0. It is nilpotent (T<sup>n</sup> = 0) and e<sub>1</sub> is a cyclic vector: e<sub>1</sub>, Te<sub>1</sub>, T<sup>2</sup>e<sub>1</sub>, … are all the basis vectors.</p>
      <svg viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label={`The chain of basis vectors e1 to e${nn}, each mapped to the next, the last mapped to zero. The tail from e${tl + 1} onward is highlighted as an invariant subspace.`}
        style={{ width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 }}>
        <defs>
          <marker id="isp-arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="var(--muted)" />
          </marker>
        </defs>
        {Array.from({ length: nn }, (_, i) => {
          const inTail = i >= tl;
          const inOrbit = i >= gen;
          return (
            <g key={i}>
              {i < nn - 1 && <line x1={x(i) + 20} x2={x(i + 1) - 22} y1={75} y2={75} stroke="var(--muted)" strokeWidth="1.5" markerEnd="url(#isp-arr)" />}
              <circle cx={x(i)} cy={75} r="19" fill={inTail ? 'rgba(244,114,182,0.25)' : 'var(--bg-3)'} stroke={inTail ? PINK : 'var(--line)'} strokeWidth={inOrbit ? 3.5 : 1.5} />
              <text x={x(i)} y={80} textAnchor="middle" fontSize="14" fill="var(--text)" fontFamily={MONO}>e{i + 1}</text>
            </g>
          );
        })}
        <line x1={x(nn - 1) + 20} x2={x(nn - 1) + 34} y1={75} y2={75} stroke="var(--muted)" strokeWidth="1.5" markerEnd="url(#isp-arr)" />
        <text x={x(nn - 1) + 18} y={60} fontSize="12" fill="var(--muted)" fontFamily={MONO}>0</text>
      </svg>
      <div style={S.row} role="group" aria-label="Choose a tail subspace">
        <span style={{ fontSize: 14, color: 'var(--muted)' }}>Tail (pink) starting at:</span>
        {Array.from({ length: nn + 1 }, (_, j) => (
          <button key={j} aria-pressed={tl === j} onClick={() => setTail(j)} style={{ ...S.tab, ...(tl === j ? S.tabOn : null) }}>
            {j === nn ? '{0}' : `e${j + 1}`}
          </button>
        ))}
      </div>
      <p style={S.cap}>
        {tl === 0 ? 'The whole space: trivially invariant.' : tl === nn ? 'The zero subspace: trivially invariant.'
          : `The tail span{e${tl + 1}, …, e${nn}} is invariant: T moves each basis vector one step further along, so it never leaves the tail. This block has exactly ${nn + 1} invariant subspaces, all of this form, ${nn - 1} of them nontrivial.`}
      </p>
      <div style={S.row} role="group" aria-label="Pick a vector by choosing which coordinates are nonzero">
        <span style={{ fontSize: 14, color: 'var(--muted)' }}>Vector v with nonzero coordinates at:</span>
        {Array.from({ length: nn }, (_, i) => (
          <label key={i} style={S.lbl}>
            <input type="checkbox" checked={!!v[i]} onChange={(e) => setV((o) => o.map((z, k) => (k === i ? e.target.checked : z)))} /> e{i + 1}
          </label>
        ))}
      </div>
      <p style={S.cap}>
        {first === -1 ? 'Pick at least one coordinate: v = 0 generates only {0}.'
          : `The orbit v, Tv, T²v, … of such a vector spans exactly the tail span{e${gen + 1}, …, e${nn}} (thick outline above): its first nonzero coordinate is e${gen + 1}, and each application of T pushes it one step along the chain. So every nonzero vector is "almost cyclic", and the invariant subspaces are exactly the tails.`}
      </p>
    </div>
  );
}

/* ───────────── Mode 3: cartoon of one construction step ───────────── */

function CartoonView({ preset }: { preset: Preset }) {
  const [eps, setEps] = useState(0);
  const [d, setD] = useState(4);
  // preset from a "see it" link: copies kept apart (coupling 0), or linked by a clear coupling
  useEffect(() => {
    if (!preset || preset.tab !== 'cartoon') return;
    setD(4); setEps(preset.name === 'apart' ? 0 : 0.8);
  }, [preset]);
  const copies = 3;
  const W = 620, rowH = 70, H = copies * rowH + 40, pad = 50, step = (W - 2 * pad) / Math.max(d - 1, 1);
  const x = (i: number) => pad + i * step;
  const y = (r: number) => 40 + r * rowH;
  const linked = eps > 0.02;
  const coordSubspaces = Math.pow(d + 1, copies);
  const strength = Math.min(1, eps);

  return (
    <div>
      <Says
        see="Three copies of the same chain of boxes. A faint set of arrows, tied to the coupling slider, can link the end of one copy to the start of the next."
        tryThis="Raise the coupling from zero. The separate rooms each copy had get tied together, which is the idea for building an operator with no room at all."
      />
      <p style={S.cap}>
        Cartoon, not the real construction. The real step (Lemma 3.2 in the paper) uses carefully chosen multipliers and proves estimates that this picture does not show. It illustrates only the idea: take several copies of a block, then add a small coupling between the copies so that the new operator is again one single block with a cyclic vector, a tiny distance from the old one.
      </p>
      <div style={S.row}>
        <label style={S.lbl}>
          <span>Coupling ε = <span style={S.num}>{eps.toFixed(2)}</span></span>
          <input type="range" min={0} max={1} step={0.01} value={eps} onChange={(e) => setEps(Number(e.target.value))} aria-label="Strength of the small perturbation coupling the copies" />
        </label>
        <label style={S.lbl}>
          <span>Block size d = <span style={S.num}>{d}</span></span>
          <input type="range" min={3} max={6} step={1} value={d} onChange={(e) => setD(Number(e.target.value))} aria-label="Size of each copy of the block" />
        </label>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label={`Three copies of a chain of ${d} basis vectors. With coupling zero they are separate chains. With positive coupling, faint arrows link the end of each copy to the start of the next.`}
        style={{ width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 }}>
        <defs>
          <marker id="isp-arr2" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="var(--muted)" />
          </marker>
          <marker id="isp-arr3" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill={PINK} />
          </marker>
        </defs>
        {Array.from({ length: copies }, (_, r) => (
          <g key={r}>
            <text x={6} y={y(r) + 4} fontSize="12" fill="var(--muted)" fontFamily={MONO}>copy {r + 1}</text>
            {Array.from({ length: d }, (_, i) => (
              <g key={i}>
                {i < d - 1 && <line x1={x(i) + 12} x2={x(i + 1) - 14} y1={y(r)} y2={y(r)} stroke="var(--muted)" strokeWidth="1.5" markerEnd="url(#isp-arr2)" />}
                <circle cx={x(i)} cy={y(r)} r="10" fill="var(--bg-3)" stroke={linked ? BLUE : 'var(--line)'} strokeWidth="1.5" />
              </g>
            ))}
          </g>
        ))}
        {linked && Array.from({ length: copies - 1 }, (_, r) => (
          <path key={r}
            d={`M ${x(d - 1) + 8} ${y(r) + 8} C ${x(d - 1) + 40} ${y(r) + 30}, ${x(0) - 40} ${y(r + 1) - 30}, ${x(0) - 6} ${y(r + 1) - 9}`}
            fill="none" stroke={PINK} strokeWidth={1 + 3 * strength} opacity={0.35 + 0.6 * strength} markerEnd="url(#isp-arr3)" />
        ))}
      </svg>
      <div style={S.stats} aria-live="polite">
        <span>Dimension: <span style={S.num}>{copies * d}</span></span>
        <span>Invariant subspaces of the coordinate-tail type: <span style={S.num}>{linked ? copies * d + 1 : `at least ${coordSubspaces}`}</span></span>
      </div>
      <p style={S.cap}>
        {linked
          ? `With the coupling on, the ${copies} copies are linked into one chain of length ${copies * d}, so the new operator is again a nilpotent block with a cyclic vector. In the cartoon only the ${copies * d + 1} tails of that long chain survive. The real construction repeats this at every level with ever smaller perturbations, and the norm limit is an operator on the infinite space that has no invariant subspace left.`
          : `With no coupling, the copies do not talk to each other, so any choice of tail in each copy gives an invariant subspace (at least ${coordSubspaces} of them), plus mixtures. Slide ε up to link them.`}
      </p>
    </div>
  );
}

/* ───────────── Container ───────────── */
export default function InvariantSubspaceViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('finite');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['finite', 'block', 'cartoon'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['finite', 'Finite dimensions: always one'], ['block', 'A nilpotent block'], ['cartoon', 'Cartoon: coupling copies']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of the invariant subspace problem">
      <div role="tablist" style={S.tabs}>
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'finite' && <FiniteView preset={preset} />}
        {mode === 'block' && <BlockView preset={preset} />}
        {mode === 'cartoon' && <CartoonView preset={preset} />}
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
