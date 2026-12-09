import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'holes' | 'diamond' | 'cases';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const MONO = 'var(--mono)';

function binom(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}

/* ───────────── Mode 1: holes in a surface ───────────── */
function HolesView({ preset }: { preset: Preset }) {
  const [g, setG] = useState(2);
  const [showLoops, setShowLoops] = useState(true);
  const [sel, setSel] = useState<number | null>(null);

  // preset from a "see it" link: a donut (one hole) or a pretzel (three holes), loops shown
  useEffect(() => {
    if (!preset || preset.tab !== 'holes') return;
    if (preset.name === 'donut') { setG(1); setShowLoops(true); setSel(null); }
    else if (preset.name === 'pretzel') { setG(3); setShowLoops(true); setSel(null); }
  }, [preset]);

  const W = 720, H = 300;
  const cell = 150;
  const bodyW = Math.max(190, g * cell + 40);
  const x0 = (W - bodyW) / 2;
  const cy = H / 2;
  const holeX = (i: number) => x0 + 20 + cell / 2 + i * cell;
  const bodyH = 150;

  // outline: a rounded blob; holes cut with evenodd.
  let d = `M ${x0 + 60} ${cy - bodyH / 2} H ${x0 + bodyW - 60} A 60 ${bodyH / 2} 0 0 1 ${x0 + bodyW - 60} ${cy + bodyH / 2} H ${x0 + 60} A 60 ${bodyH / 2} 0 0 1 ${x0 + 60} ${cy - bodyH / 2} Z`;
  for (let i = 0; i < g; i++) {
    const hx = holeX(i);
    d += ` M ${hx - 38} ${cy} a 38 22 0 1 0 76 0 a 38 22 0 1 0 -76 0 Z`;
  }
  const betti = [1, 2 * g, 1];
  const loops: { id: number; label: string; color: string; el: ReactElement }[] = [];
  for (let i = 0; i < g; i++) {
    const hx = holeX(i);
    loops.push({
      id: 2 * i,
      label: `Loop a${i + 1}: goes around hole ${i + 1}`,
      color: '#7cc4ff',
      el: <ellipse cx={hx} cy={cy} rx={52} ry={34} fill="none" />,
    });
    loops.push({
      id: 2 * i + 1,
      label: `Loop b${i + 1}: goes through the handle of hole ${i + 1}, across the band`,
      color: '#f472b6',
      el: <ellipse cx={hx} cy={cy + 49} rx={8} ry={26} fill="none" />,
    });
  }

  return (
    <div>
      <Says
        see="A thick shape with holes, like a doughnut or a pretzel. The coloured rings are the different ways to walk on it that you cannot shrink away."
        tryThis="Slide the number of holes up and down and count the rings. Each hole adds two: one around it and one through it."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          Number of holes g
          <input type="range" min={0} max={4} value={g} onChange={(e) => { setG(Number(e.target.value)); setSel(null); }} aria-label="Number of holes g" />
          <span style={S.num}>{g}</span>
        </label>
        <label style={S.lbl}>
          <input type="checkbox" checked={showLoops} onChange={(e) => setShowLoops(e.target.checked)} /> show independent loops
        </label>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`A closed surface with ${g} holes and ${2 * g} independent loops. Betti numbers b0 = 1, b1 = ${2 * g}, b2 = 1.`}
        style={{ width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 }}
      >
        <path d={d} fillRule="evenodd" fill="var(--bg-3)" stroke="var(--muted)" strokeWidth="2" />
        {showLoops && loops.map((l) => (
          <g
            key={l.id}
            stroke={l.color}
            strokeWidth={sel === l.id ? 5 : 3}
            strokeDasharray={l.id % 2 ? '0' : '7 4'}
            opacity={sel === null || sel === l.id ? 1 : 0.35}
            tabIndex={0}
            role="img"
            aria-label={l.label}
            style={{ cursor: 'pointer', outline: 'none' }}
            onPointerEnter={() => setSel(l.id)}
            onPointerLeave={() => setSel((s) => (s === l.id ? null : s))}
            onFocus={() => setSel(l.id)}
            onBlur={() => setSel((s) => (s === l.id ? null : s))}
          >
            {l.el}
          </g>
        ))}
        <text x={14} y={22} fontSize="13" fill="var(--muted)" fontFamily={MONO}>
          {g === 0 ? 'sphere' : g === 1 ? 'torus' : `surface with ${g} holes`} (schematic)
        </text>
      </svg>
      <div style={S.stats}>
        <span>b<sub>0</sub> = <span style={S.num}>{betti[0]}</span> (one piece)</span>
        <span>b<sub>1</sub> = <span style={S.num}>{betti[1]}</span> (independent loops)</span>
        <span>b<sub>2</sub> = <span style={S.num}>{betti[2]}</span> (one closed surface)</span>
        <span>Euler characteristic = <span style={S.num}>{2 - 2 * g}</span></span>
      </div>
      <p style={S.cap}>
        Betti numbers count holes by dimension. A surface with g holes has 2g independent loops: for each hole, one loop around it and one loop through its handle. Seen as a complex curve (a Riemann surface), those 2g loops split into g “holomorphic” directions and g “conjugate” ones, which is exactly the pair h<sup>1,0</sup> = h<sup>0,1</sup> = g in the next tab. Hover or focus a loop to highlight it. The drawing is schematic, not an exact embedding.
      </p>
    </div>
  );
}

/* ───────────── Mode 2: Hodge diamond ───────────── */
type Ex = 'curve' | 'torus' | 'k3' | 'p2';

function hodgeNumbers(ex: Ex, n: number): { dim: number; h: (p: number, q: number) => number; name: string; note: string } {
  switch (ex) {
    case 'curve':
      return {
        dim: 1, name: `Curve of genus ${n}`,
        h: (p, q) => (p === q ? 1 : p + q === 1 ? n : 0),
        note: 'Every Hodge class here is a multiple of the class of a point (degree 2) or of the whole curve (degree 0): the conjecture is trivial. The interesting entries h(1,0) = h(0,1) = g are off the middle.',
      };
    case 'torus':
      return {
        dim: n, name: `Complex torus / abelian variety of dimension ${n}`,
        h: (p, q) => binom(n, p) * binom(n, q),
        note: 'For a complex torus h(p,q) = C(n,p) · C(n,q). For n = 1 this is an elliptic curve. These are the examples where the conjecture is hardest to decide in general, and where complex multiplication gives a handle.',
      };
    case 'k3':
      return {
        dim: 2, name: 'K3 surface',
        h: (p, q) => {
          const t: Record<string, number> = { '0,0': 1, '2,0': 1, '0,2': 1, '1,1': 20, '2,2': 1 };
          return t[`${p},${q}`] ?? 0;
        },
        note: 'h(1,1) = 20, so H² has dimension 22. The Hodge classes in degree 2 are the rational combinations of divisors, by the Lefschetz (1,1) theorem. Their number (the Picard rank) is at most 20.',
      };
    case 'p2':
      return {
        dim: 2, name: 'Projective plane',
        h: (p, q) => (p === q && p <= 2 ? 1 : 0),
        note: 'Only the middle entries are nonzero: every class is generated by powers of a line, so everything is algebraic.',
      };
  }
}

function DiamondView({ preset }: { preset: Preset }) {
  const [ex, setEx] = useState<Ex>('torus');
  const [g, setGv] = useState(2);
  const [n, setN] = useState(2);
  const [pick, setPick] = useState<number | null>(null);

  // preset from a "see it" link: the complex torus of dimension 2, or the K3 surface
  useEffect(() => {
    if (!preset || preset.tab !== 'diamond') return;
    if (preset.name === 'torus') { setEx('torus'); setN(2); setPick(null); }
    else if (preset.name === 'k3') { setEx('k3'); setPick(null); }
  }, [preset]);
  const param = ex === 'curve' ? g : n;
  const model = useMemo(() => hodgeNumbers(ex, param), [ex, param]);
  const dim = model.dim;

  const W = 720;
  const dx = Math.min(84, 640 / (2 * dim + 1)) ;
  const dy = Math.min(62, 400 / (2 * dim + 1));
  const H = 2 * dim * dy + 100; // room below the last cell for the legend
  const cx = W / 2;
  const cell = { w: Math.min(70, dx - 8), h: Math.min(40, dy - 10) };

  const cells: { p: number; q: number; v: number }[] = [];
  for (let k = 0; k <= 2 * dim; k++) {
    for (let p = Math.max(0, k - dim); p <= Math.min(k, dim); p++) cells.push({ p, q: k - p, v: model.h(p, k - p) });
  }
  const betti = Array.from({ length: 2 * dim + 1 }, (_, k) => cells.filter((c) => c.p + c.q === k).reduce((a, c) => a + c.v, 0));
  const chosen = pick !== null ? pick : null;

  const exs: [Ex, string][] = [['curve', 'Curve'], ['torus', 'Complex torus'], ['k3', 'K3 surface'], ['p2', 'Projective plane']];

  return (
    <div>
      <Says
        see="A diamond of numbers that sorts the holes of a shape into kinds. The yellow middle column holds the special regular pattern the question is about."
        tryThis="Pick a different shape with the buttons and watch the numbers change. Click a yellow box to see how many special patterns that shape has room for."
      />
      <div style={S.row} role="group" aria-label="Choose an example">
        {exs.map(([e, l]) => (
          <button key={e} onClick={() => { setEx(e); setPick(null); }} aria-pressed={ex === e} style={{ ...S.tab, ...(ex === e ? S.tabOn : null) }}>{l}</button>
        ))}
        {ex === 'curve' && (
          <label style={S.lbl}>genus g
            <input type="range" min={0} max={5} value={g} onChange={(e) => setGv(Number(e.target.value))} aria-label="Genus" />
            <span style={S.num}>{g}</span>
          </label>
        )}
        {ex === 'torus' && (
          <label style={S.lbl}>dimension n
            <input type="range" min={1} max={3} value={n} onChange={(e) => { setN(Number(e.target.value)); setPick(null); }} aria-label="Dimension" />
            <span style={S.num}>{n}</span>
          </label>
        )}
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="group"
        aria-label={`Hodge diamond of: ${model.name}. Middle entries h(p,p) are highlighted.`}
        style={{ width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 }}
      >
        {cells.map((c, i) => {
          const k = c.p + c.q;
          const x = cx + (c.p - c.q) * dx;
          const y = 36 + k * dy;
          const mid = c.p === c.q;
          const on = chosen === i;
          return (
            <g
              key={i}
              tabIndex={mid ? 0 : -1}
              role="img"
              aria-label={`h(${c.p},${c.q}) = ${c.v}${mid ? ', a middle entry where the Hodge conjecture lives' : ''}`}
              style={{ cursor: mid ? 'pointer' : 'default', outline: 'none' }}
              onClick={() => mid && setPick(i)}
              onFocus={() => mid && setPick(i)}
            >
              <rect
                x={x - cell.w / 2} y={y - cell.h / 2} width={cell.w} height={cell.h} rx={8}
                fill={mid ? (on ? 'var(--accent)' : 'rgba(245,196,81,0.18)') : 'var(--bg-3)'}
                stroke={mid ? 'var(--accent)' : 'var(--line)'} strokeWidth={mid ? 1.5 : 1}
                opacity={c.v === 0 ? 0.45 : 1}
              />
              <text x={x} y={y + 5} textAnchor="middle" fontSize="15" fontFamily={MONO} fill={on ? '#0e1116' : mid ? 'var(--accent)' : 'var(--text)'}>
                {c.v}
              </text>
              <text x={x} y={y - cell.h / 2 - 3} textAnchor="middle" fontSize="9.5" fontFamily={MONO} fill="var(--muted)">
                {c.p},{c.q}
              </text>
            </g>
          );
        })}
        <text x={14} y={H - 12} fontSize="12" fill="var(--muted)" fontFamily={MONO}>row k = p + q is cohomology degree k; yellow = the middle column p = q</text>
      </svg>
      <div style={S.stats}>
        <span>{model.name}</span>
        <span>Betti numbers b<sub>0..{2 * dim}</sub> = <span style={S.num}>{betti.join(', ')}</span></span>
        {chosen !== null && (
          <span>
            selected: <span style={S.num}>h({cells[chosen].p},{cells[chosen].p}) = {cells[chosen].v}</span>, in degree {2 * cells[chosen].p}
          </span>
        )}
      </div>
      <p style={S.cap}>
        {model.note} The entry h(p,q) is the complex dimension of the piece H<sup>p,q</sup> of the cohomology. The conjecture asks about rational classes inside the yellow pieces H<sup>p,p</sup>. These are only a part of the middle entry: the complex space H<sup>p,p</sup> has dimension h(p,p), but a rational class must also come from H<sup>2p</sup>(X, ℚ), so the space of Hodge classes can be much smaller. Click or focus a yellow entry.
      </p>
    </div>
  );
}

/* ───────────── Mode 3: Lefschetz vs open cases ───────────── */
function CasesView({ preset }: { preset: Preset }) {
  const [n, setN] = useState(5);
  const [cm, setCm] = useState(false);

  // preset from a "see it" link: 'open' shows dimension 4, where the first hard case appears; 'cm' switches on the 2026 claim
  useEffect(() => {
    if (!preset || preset.tab !== 'cases') return;
    if (preset.name === 'open') { setN(4); setCm(false); }
    else if (preset.name === 'cm') setCm(true);
  }, [preset]);
  const rows = Array.from({ length: n + 1 }, (_, p) => {
    let st: 'known' | 'open';
    let why: string;
    if (p === 0) { st = 'known'; why = 'the class of the whole variety'; }
    else if (p === 1) { st = 'known'; why = 'Lefschetz (1,1) theorem, 1924'; }
    else if (p === n) { st = 'known'; why = 'the class of a point'; }
    else if (p === n - 1) { st = 'known'; why = 'follows from p = 1 by hard Lefschetz'; }
    else { st = 'open'; why = 'open for general varieties'; }
    return { p, st, why };
  });
  const firstOpen = rows.find((r) => r.st === 'open');
  const C = { known: '#4ade80', open: '#f472b6' };
  const W = 720, rh = 34, H = rows.length * rh + 20;

  return (
    <div>
      <Says
        see="A list of rows, one for each size of building block. Green rows are known to work. Pink dashed rows are still open, for shapes in general."
        tryThis="Slide the dimension up and see the pink rows appear in the middle. Then tick the 2026 box: the claim covers one special family, not every shape."
      />
      <div style={S.row}>
        <label style={S.lbl}>Dimension n of X
          <input type="range" min={1} max={8} value={n} onChange={(e) => setN(Number(e.target.value))} aria-label="Dimension of X" />
          <span style={S.num}>{n}</span>
        </label>
        <label style={S.lbl}>
          <input type="checkbox" checked={cm} onChange={(e) => setCm(e.target.checked)} /> X is a complex CM abelian variety (2026 claim, unchecked)
        </label>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`For each codimension p from 0 to ${n}, whether the Hodge conjecture is known for a general smooth projective complex variety of dimension ${n}`}
        style={{ width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 }}
      >
        {rows.map((r, i) => {
          const y = 10 + i * rh;
          const color = cm ? '#60a5fa' : C[r.st];
          const label = cm ? 'claimed for all p (manuscript + Lean, unchecked)' : r.why;
          return (
            <g key={r.p}>
              <rect x={20} y={y} width={60} height={rh - 6} rx={6} fill="var(--bg-3)" stroke="var(--line)" />
              <text x={50} y={y + 19} textAnchor="middle" fontSize="13" fontFamily={MONO} fill="var(--text)">p = {r.p}</text>
              <rect x={92} y={y} width={cm || r.st === 'known' ? 560 : 560} height={rh - 6} rx={6} fill={color} opacity={cm || r.st === 'known' ? 0.28 : 0.14} stroke={color} strokeDasharray={!cm && r.st === 'open' ? '5 4' : '0'} />
              <text x={104} y={y + 19} fontSize="13" fill="var(--text)">{label}</text>
            </g>
          );
        })}
      </svg>
      <div style={S.stats}>
        {cm ? (
          <span>With CM, the 2026 claim covers every degree 2p for these varieties. It does not change the general conjecture.</span>
        ) : firstOpen ? (
          <span>First open degree for dimension <span style={S.num}>{n}</span>: <span style={S.num}>p = {firstOpen.p}</span> (H<sup>{2 * firstOpen.p}</sup>)</span>
        ) : (
          <span>For dimension <span style={S.num}>{n}</span> (at most 3) every case is known.</span>
        )}
      </div>
      <p style={S.cap}>
        Codimension p asks about rational classes of type (p,p) in degree 2p. The ends are easy or classical, and the first genuinely open case needs a variety of dimension 4 and p = 2. Besides the general case, the conjecture is known for further special families, such as the abelian fourfolds mentioned in the OpenAI introduction (attributed there to Markman). The integral version, with ℤ in place of ℚ, is false (Atiyah and Hirzebruch, 1962). This chart is a simplified summary for a general variety, not a list of every known case.
      </p>
    </div>
  );
}

/* ───────────── shell ───────────── */
export default function HodgeViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('holes');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['holes', 'diamond', 'cases'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['holes', 'Holes in a surface'], ['diamond', 'The Hodge diamond'], ['cases', 'Known vs open cases']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of the Hodge conjecture">
      <div role="tablist" style={S.tabs}>
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'holes' && <HolesView preset={preset} />}
        {mode === 'diamond' && <DiamondView preset={preset} />}
        {mode === 'cases' && <CasesView preset={preset} />}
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
