import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'solve' | 'growth' | 'found';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const MONO = 'var(--mono)';
const AMBER = '#f59e0b';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';
const PINK = '#f472b6';
const GREY = '#64748b';

/* ───────────── Tiny SAT toolkit ───────────── */

/** Small deterministic PRNG so a seed gives the same formula every time. */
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

interface Clause {
  vars: [number, number, number];
  signs: [boolean, boolean, boolean]; // true = positive literal
  pos: number; // bitmask of variables that appear positively
  neg: number; // bitmask of variables that appear negatively
}

function genFormula(n: number, m: number, seed: number): Clause[] {
  const rnd = mulberry32(seed);
  const out: Clause[] = [];
  for (let i = 0; i < m; i++) {
    const vs: number[] = [];
    while (vs.length < 3) {
      const v = Math.floor(rnd() * n);
      if (!vs.includes(v)) vs.push(v);
    }
    const signs = vs.map(() => rnd() < 0.5);
    let pos = 0;
    let neg = 0;
    vs.forEach((v, j) => {
      if (signs[j]) pos |= 1 << v;
      else neg |= 1 << v;
    });
    out.push({ vars: [vs[0], vs[1], vs[2]], signs: [signs[0], signs[1], signs[2]], pos, neg });
  }
  return out;
}

/** Brute force: try every one of the 2^n assignments and count the ones that satisfy all clauses. */
function bruteCount(n: number, cls: Clause[]): number {
  const total = 2 ** n;
  let count = 0;
  for (let a = 0; a < total; a++) {
    let ok = true;
    for (let i = 0; i < cls.length; i++) {
      const c = cls[i];
      if (((a & c.pos) | (~a & c.neg)) === 0) {
        ok = false;
        break;
      }
    }
    if (ok) count++;
  }
  return count;
}

/** DPLL-style counting: unit propagation, branch on a variable of a shortest open clause, add 2^free when all clauses are satisfied. */
function dpllCount(n: number, cls: Clause[]): { count: number; nodes: number } {
  const val = new Int8Array(n).fill(-1);
  let nodes = 0;
  const rec = (): number => {
    nodes++;
    const trail: number[] = [];
    const undo = () => {
      for (const v of trail) val[v] = -1;
    };
    let changed = true;
    let best = -1; // clause index with fewest free literals among unsatisfied clauses
    while (changed) {
      changed = false;
      best = -1;
      let bestFree = 4;
      for (let i = 0; i < cls.length; i++) {
        const c = cls[i];
        let sat = false;
        let free = 0;
        let lastFree = -1;
        let lastSign = false;
        for (let j = 0; j < 3; j++) {
          const v = c.vars[j];
          const x = val[v];
          if (x === -1) {
            free++;
            lastFree = v;
            lastSign = c.signs[j];
          } else if ((x === 1) === c.signs[j]) {
            sat = true;
            break;
          }
        }
        if (sat) continue;
        if (free === 0) {
          undo();
          return 0;
        }
        if (free === 1) {
          val[lastFree] = lastSign ? 1 : 0;
          trail.push(lastFree);
          changed = true;
        } else if (free < bestFree) {
          bestFree = free;
          best = i;
        }
      }
    }
    let result: number;
    if (best === -1) {
      let free = 0;
      for (let v = 0; v < n; v++) if (val[v] === -1) free++;
      result = 2 ** free;
    } else {
      const c = cls[best];
      let pick = -1;
      for (let j = 0; j < 3; j++) {
        if (val[c.vars[j]] === -1) {
          pick = c.vars[j];
          break;
        }
      }
      val[pick] = 0;
      result = rec();
      val[pick] = 1;
      result += rec();
      val[pick] = -1;
    }
    undo();
    return result;
  };
  const count = rec();
  return { count, nodes };
}

/* ───────────── Shared chart helpers ───────────── */
const CW = 560;
const CH = 300;
const PAD = { l: 52, r: 16, t: 14, b: 40 };

function fmt(v: number): string {
  return v >= 1e6 ? v.toExponential(1).replace('e+', '×10^') : Math.round(v).toLocaleString('en-US');
}

/* ───────────── Tab 1: brute force vs smarter ───────────── */
function SolveView({ preset }: { preset: Preset }): ReactElement {
  const [n, setN] = useState(14);
  const [ratio, setRatio] = useState(4.3);
  const [seed, setSeed] = useState(1);

  // preset from a "see it" link: the biggest lock, with many rules (hard) or few rules (easy)
  useEffect(() => {
    if (!preset || preset.tab !== 'solve') return;
    if (preset.name === 'grow') { setN(20); setRatio(4.3); }
    if (preset.name === 'smart') { setN(20); setRatio(2.5); }
  }, [preset]);
  // Debounce: heavy work runs shortly after the sliders stop moving.
  const [committed, setCommitted] = useState({ n: 14, ratio: 4.3, seed: 1 });
  useEffect(() => {
    const id = setTimeout(() => setCommitted({ n, ratio, seed }), 150);
    return () => clearTimeout(id);
  }, [n, ratio, seed]);

  const result = useMemo(() => {
    const { n: cn, ratio: cr, seed: cs } = committed;
    const m = Math.round(cr * cn);
    const cls = genFormula(cn, m, cs * 7919 + cn);
    const brute = bruteCount(cn, cls);
    const d = dpllCount(cn, cls);
    const series: { n: number; brute: number; dpll: number }[] = [];
    for (let k = 4; k <= 20; k++) {
      const mk = Math.round(cr * k);
      const dk = dpllCount(k, genFormula(k, mk, cs * 7919 + k));
      series.push({ n: k, brute: 2 ** k, dpll: dk.nodes });
    }
    return { m, brute, dpll: d, series };
  }, [committed]);

  const pending = committed.n !== n || committed.ratio !== ratio || committed.seed !== seed;
  const x = (k: number) => PAD.l + ((k - 4) / 16) * (CW - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - Math.log10(Math.max(1, v)) / 6.5) * (CH - PAD.t - PAD.b);
  const path = (key: 'brute' | 'dpll') => result.series.map((p, i) => `${i ? 'L' : 'M'}${x(p.n).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ');
  const cn = committed.n;
  const bruteSteps = 2 ** cn;
  const ratioSteps = bruteSteps / result.dpll.nodes;

  return (
    <div>
      <Says
        see="A lock with n on-off dials and a set of forbidden settings. Two solvers look for a legal setting: one tries every setting, the other gives up on bad branches early."
        tryThis="Push the dial count up: brute force doubles with every dial. The smarter search tries far fewer settings, but its count still climbs steeply."
      />
      <div style={S.row} role="group" aria-label="Random 3-CNF settings">
        <label style={S.lbl}>
          Variables n = <span style={S.num}>{n}</span>
          <input type="range" min={4} max={20} step={1} value={n} aria-label="Number of variables" onChange={(e) => setN(Number(e.target.value))} />
        </label>
        <label style={S.lbl}>
          Clauses per variable = <span style={S.num}>{ratio.toFixed(1)}</span>
          <input type="range" min={2} max={6} step={0.1} value={ratio} aria-label="Clauses per variable" onChange={(e) => setRatio(Number(e.target.value))} />
        </label>
        <button style={S.btn} onClick={() => setSeed((s) => s + 1)}>New random formula</button>
      </div>
      <div style={S.stats} aria-live="polite" role="status">
        <span>Formula: {committed.n} variables, <span style={S.num}>{result.m}</span> clauses of 3 literals{pending ? ' (updating…)' : ''}</span>
        <span>Satisfying assignments: <span style={S.num}>{result.brute.toLocaleString('en-US')}</span> {result.brute === result.dpll.count ? '(both solvers agree)' : '(solvers DISAGREE, a bug)'}</span>
      </div>
      <div style={S.cards}>
        <div style={{ ...S.card, borderColor: AMBER }}>
          <div style={S.cardH}>Brute force</div>
          <div style={S.cardV}>{fmt(bruteSteps)}</div>
          <div style={S.cardS}>assignments tried, always 2^n</div>
        </div>
        <div style={{ ...S.card, borderColor: BLUE }}>
          <div style={S.cardH}>DPLL-style search</div>
          <div style={S.cardV}>{fmt(result.dpll.nodes)}</div>
          <div style={S.cardS}>search nodes visited ({ratioSteps >= 1 ? `${ratioSteps.toFixed(1)}× fewer` : 'no gain here'})</div>
        </div>
      </div>
      <svg
        viewBox={`0 0 ${CW} ${CH}`} role="img"
        aria-label={`Chart on a logarithmic scale of steps against the number of variables from 4 to 20. Brute force doubles with every variable and reaches about one million at 20. The search visits fewer nodes but also grows exponentially. At n equal to ${cn}, brute force takes ${bruteSteps} steps and the search ${result.dpll.nodes} nodes.`}
        style={S.svg}
      >
        {[0, 1, 2, 3, 4, 5, 6].map((e) => (
          <g key={e}>
            <line x1={PAD.l} x2={CW - PAD.r} y1={y(10 ** e)} y2={y(10 ** e)} stroke="var(--line)" strokeWidth="1" />
            <text x={PAD.l - 6} y={y(10 ** e) + 4} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{`1e${e}`}</text>
          </g>
        ))}
        {[4, 8, 12, 16, 20].map((k) => (
          <text key={k} x={x(k)} y={CH - 22} textAnchor="middle" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{k}</text>
        ))}
        <text x={(PAD.l + CW - PAD.r) / 2} y={CH - 6} textAnchor="middle" fontSize="12" fill="var(--muted)">number of variables n</text>
        <line x1={x(cn)} x2={x(cn)} y1={PAD.t} y2={CH - PAD.b} stroke="var(--accent)" strokeDasharray="4 4" opacity="0.7" />
        <path d={path('brute')} fill="none" stroke={AMBER} strokeWidth="2.5" />
        <path d={path('dpll')} fill="none" stroke={BLUE} strokeWidth="2.5" />
        <circle cx={x(cn)} cy={y(bruteSteps)} r="5" fill={AMBER} />
        <circle cx={x(cn)} cy={y(result.dpll.nodes)} r="5" fill={BLUE} />
        <text x={CW - PAD.r - 4} y={y(2 ** 20) + 16} textAnchor="end" fontSize="12" fill={AMBER} fontFamily={MONO}>brute force 2^n</text>
        <text x={CW - PAD.r - 4} y={y(result.series[16].dpll) + 16} textAnchor="end" fontSize="12" fill={BLUE} fontFamily={MONO}>DPLL nodes</text>
      </svg>
      <p style={S.cap}>
        Both solvers run live in your browser on the same random formula (clauses of 3 distinct variables with random signs; around 4.3 clauses per variable is where random formulas are hardest). Brute force tries every assignment. The search assigns variables one at a time, forces the value of any clause with one free literal left, gives up on a branch as soon as a clause is false, and when every clause is satisfied it adds 2^(free variables) at once. It is much faster on these small cases, yet its curve is still a straight line on a log scale, which means exponential growth. That is the picture ETH is about: cleverness lowers the base of the exponential (Schöning’s (4/3)^n, PPSZ’s 1.308^n), not its shape. The 2026 results say the shape can change too, but only for astronomically large n, so nothing on this chart is affected.
      </p>
    </div>
  );
}

/* ───────────── Tab 2: exponential vs subexponential ───────────── */
const LOG10_2 = Math.log10(2);
const PPSZ_BASE = 1.308;
const N_MAX = 10000;
const digits = {
  brute: (n: number) => n * LOG10_2,
  ppsz: (n: number) => n * Math.log10(PPSZ_BASE),
  sub: (n: number) => (n * LOG10_2) / Math.sqrt(Math.log2(Math.max(n, 2))),
};

function GrowthView({ preset }: { preset: Preset }): ReactElement {
  const [n, setN] = useState(5000);

  // preset from a "see it" link: a huge lock, where the slow-growing trick finally wins, or a small one
  useEffect(() => {
    if (!preset || preset.tab !== 'growth') return;
    if (preset.name === 'big') setN(N_MAX);
    if (preset.name === 'small') setN(100);
  }, [preset]);
  const cross = useMemo(() => {
    for (let k = 4; k <= N_MAX; k++) if (digits.sub(k) < digits.ppsz(k)) return k;
    return null;
  }, []);
  const yMax = digits.brute(N_MAX);
  const x = (k: number) => PAD.l + (k / N_MAX) * (CW - PAD.l - PAD.r);
  const y = (d: number) => PAD.t + (1 - d / yMax) * (CH - PAD.t - PAD.b);
  const line = (f: (k: number) => number) => {
    const pts: string[] = [];
    for (let i = 0; i <= 100; i++) {
      const k = Math.max(2, (i / 100) * N_MAX);
      pts.push(`${i ? 'L' : 'M'}${x(k).toFixed(1)},${y(f(k)).toFixed(1)}`);
    }
    return pts.join(' ');
  };
  const rows: [string, string, number][] = [
    ['2^n (brute force)', AMBER, digits.brute(n)],
    ['1.308^n (PPSZ base)', BLUE, digits.ppsz(n)],
    ['2^(n/√log₂ n) (subexponential, illustrative)', GREEN, digits.sub(n)],
  ];
  return (
    <div>
      <Says
        see="How many digits long the number of steps is, as the lock grows. The steep line is trying everything. The gentler line is a smarter exponential. The curve bending below them grows more slowly than any exponential."
        tryThis="Drag the slider to the far right: the bending curve ends up well under both lines. But for small locks it is no better, so it only wins on absurdly large ones."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          n = <span style={S.num}>{n.toLocaleString('en-US')}</span>
          <input type="range" min={10} max={N_MAX} step={10} value={n} aria-label="Number of variables n" onChange={(e) => setN(Number(e.target.value))} />
        </label>
      </div>
      <svg
        viewBox={`0 0 ${CW} ${CH}`} role="img"
        aria-label="Plot of the number of digits of three running times against n from 0 to 10000. Brute force 2^n is a steep straight line, 1.308^n a gentler straight line, and the illustrative subexponential curve 2^(n over square root of log n) bends below both and keeps flattening relative to them."
        style={S.svg}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}>
            <line x1={PAD.l} x2={CW - PAD.r} y1={y(f * yMax)} y2={y(f * yMax)} stroke="var(--line)" />
            <text x={PAD.l - 6} y={y(f * yMax) + 4} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{Math.round(f * yMax)}</text>
          </g>
        ))}
        {[0, 2500, 5000, 7500, 10000].map((k) => (
          <text key={k} x={x(k)} y={CH - 22} textAnchor="middle" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{k}</text>
        ))}
        <text x={(PAD.l + CW - PAD.r) / 2} y={CH - 6} textAnchor="middle" fontSize="12" fill="var(--muted)">n (variables)</text>
        <text x={14} y={CH / 2} fontSize="12" fill="var(--muted)" transform={`rotate(-90 14 ${CH / 2})`} textAnchor="middle">decimal digits of the step count</text>
        <path d={line(digits.brute)} fill="none" stroke={AMBER} strokeWidth="2.5" />
        <path d={line(digits.ppsz)} fill="none" stroke={BLUE} strokeWidth="2.5" />
        <path d={line(digits.sub)} fill="none" stroke={GREEN} strokeWidth="2.5" />
        <line x1={x(n)} x2={x(n)} y1={PAD.t} y2={CH - PAD.b} stroke="var(--accent)" strokeDasharray="4 4" opacity="0.7" />
      </svg>
      <ul style={S.legend} aria-live="polite">
        {rows.map(([name, color, d]) => (
          <li key={name} style={{ color: 'var(--text)' }}>
            <span style={{ display: 'inline-block', width: 12, height: 12, background: color, borderRadius: 2, marginRight: 8 }} aria-hidden="true" />
            {name}: about <span style={S.num}>10^{Math.round(d)}</span> steps ({Math.round(d)} digits)
          </li>
        ))}
      </ul>
      <p style={S.cap}>
        Illustrative constants, not real running times: the third curve uses exponent n/√(log₂ n) with all hidden constants set to 1, and the 1.308^n curve is the known base of the randomized PPSZ algorithm for 3-SAT. The real 2026 bound has an unspecified constant inside the O(·), and its authors say it beats brute force 2^n only for astronomically large n. With these toy constants, the subexponential curve drops below 1.308^n at about n = {cross ?? 'beyond the plot'}, and the gap keeps widening, because n/√(log n) grows more slowly than c·n for every constant c &gt; 0. That is the exact meaning of 2^(o(n)): smaller than 2^(δn) for every δ &gt; 0, eventually. Yet at n = 10,000 it is still a number with hundreds of digits, so this is no polynomial algorithm and does not touch P versus NP.
      </p>
    </div>
  );
}

/* ───────────── Tab 3: what ETH was holding up ───────────── */
interface Item {
  id: string;
  name: string;
  claim: string;
  after: string;
  stands?: boolean;
}
const ITEMS: Item[] = [
  {
    id: 'is',
    name: 'Independent Set, Vertex Cover, Clique, Dominating Set',
    claim: 'No algorithm in time 2^(o(n)) on graphs with n vertices.',
    after: 'Not just unjustified: the 2026 paper states that these problems now have O(2^(δn)) algorithms for every δ > 0 (using earlier reductions), so the old ETH-based lower bound is false.',
  },
  {
    id: 'col',
    name: '3-Coloring',
    claim: 'No algorithm in time 2^(o(n)) on graphs with n vertices.',
    after: 'The ETH foundation is gone. The sources do not state a new algorithm. My inference, not from the sources: the standard reduction to SAT with O(n) variables plus a bound that holds for any number of clauses would give one.',
  },
  {
    id: 'planar',
    name: 'Planar versions of NP-hard problems',
    claim: 'No algorithm in time 2^(o(√n)), matching the known 2^(O(√n)) algorithms.',
    after: 'The matching lower bound no longer follows from ETH. The known 2^(O(√n)) algorithms are untouched. Whether better ones exist is not settled by the sources.',
  },
  {
    id: 'clique',
    name: 'k-Clique parameterized by k',
    claim: 'No algorithm in time f(k)·n^(o(k)).',
    after: 'The ETH foundation is gone. The sources do not say whether a faster algorithm exists.',
  },
  {
    id: 'tw',
    name: 'Treewidth-based algorithms for constraint satisfaction',
    claim: 'Optimal up to a logarithmic factor in the exponent.',
    after: 'The optimality claim loses its ETH basis. The algorithms themselves still work as before.',
  },
  {
    id: 'ov',
    name: 'Edit Distance and other Orthogonal Vectors based bounds',
    claim: 'No truly subquadratic algorithm, assuming the Orthogonal Vectors hypothesis (which SETH implies).',
    after: 'Results stated only under SETH lose their basis, because SETH is refuted too. But the Orthogonal Vectors hypothesis is not refuted by the 2026 results, so bounds proved from it keep their conditional status.',
    stands: true,
  },
];

function FoundView({ preset }: { preset: Preset }): ReactElement {
  const [ethOn, setEthOn] = useState(true);
  const [sel, setSel] = useState('is');

  // preset from a "see it" link: switch the hypothesis off (or back on) and pick a result
  useEffect(() => {
    if (!preset || preset.tab !== 'found') return;
    if (preset.name === 'refuted') { setEthOn(false); }
    if (preset.name === 'standing') { setEthOn(false); setSel('ov'); }
    if (preset.name === 'assumed') { setEthOn(true); }
  }, [preset]);
  const item = ITEMS.find((i) => i.id === sel) ?? ITEMS[0];
  return (
    <div>
      <Says
        see="A big switch on top, the Exponential Time Hypothesis, and a row of results hanging from it. Each box is something people said was impossible to speed up."
        tryThis="Click the switch to refute the hypothesis. Most boxes turn grey: they lose their foundation. That does not mean they are false, only that nobody can cite it for them."
      />
      <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}>
        <button
          onClick={() => setEthOn((v) => !v)}
          aria-pressed={!ethOn}
          style={{ ...S.root, borderColor: ethOn ? GREEN : PINK, color: ethOn ? GREEN : PINK }}
        >
          <span style={{ fontFamily: MONO, fontSize: 13 }}>Exponential Time Hypothesis</span>
          <span style={{ fontSize: 16, fontWeight: 700 }}>{ethOn ? 'assumed TRUE' : 'REFUTED (2026)'}</span>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>click to toggle</span>
        </button>
      </div>
      <div style={{ textAlign: 'center', color: 'var(--muted)', fontFamily: MONO, fontSize: 18, lineHeight: 1 }} aria-hidden="true">↓ ↓ ↓</div>
      <ul style={S.grid} aria-label="Results that were conditional on ETH">
        {ITEMS.map((it) => {
          const gone = !ethOn && !it.stands;
          const col = gone ? GREY : it.stands && !ethOn ? BLUE : GREEN;
          return (
            <li key={it.id} style={{ listStyle: 'none' }}>
              <button
                onClick={() => setSel(it.id)}
                aria-pressed={sel === it.id}
                style={{
                  ...S.node,
                  borderColor: col,
                  opacity: gone ? 0.6 : 1,
                  outline: sel === it.id ? '2px solid var(--accent)' : 'none',
                }}
              >
                <span style={{ fontWeight: 600, color: gone ? 'var(--muted)' : 'var(--text)', textDecoration: gone ? 'line-through' : 'none' }}>{it.name}</span>
                <span style={{ fontSize: 12, color: col, fontFamily: MONO }}>
                  {ethOn ? 'justified by ETH' : gone ? 'no longer justified' : 'still conditional on OV'}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div style={S.detail} aria-live="polite" role="status">
        <div style={{ fontWeight: 600 }}>{item.name}</div>
        <div style={{ color: 'var(--muted)', margin: '4px 0' }}>Usual claim: {item.claim}</div>
        <div>{ethOn ? 'With ETH assumed, the claim follows from it (or from the Orthogonal Vectors hypothesis in the last case).' : item.after}</div>
      </div>
      <p style={S.cap}>
        A sketch, not a complete map. The list holds standard examples of the lower bounds that are usually derived from ETH, and it is far from exhaustive: the 2026 Anthropic paper reports that a literature search by Claude found more than 800 papers that prove at least one result only under ETH or a hypothesis that implies it. Grey does not mean the lower bound is false, only that its foundation is gone and nobody can now cite ETH for it; only the first row is stated in the sources to be actually false.
      </p>
    </div>
  );
}

/* ───────────── Container ───────────── */
export default function EthViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('solve');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['solve', 'growth', 'found'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['solve', 'Brute force vs smarter'], ['growth', 'Exponential vs subexponential'], ['found', 'What ETH was holding up']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of the Exponential Time Hypothesis">
      <div role="tablist" style={S.tabs} aria-label="Views">
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'solve' && <SolveView preset={preset} />}
        {mode === 'growth' && <GrowthView preset={preset} />}
        {mode === 'found' && <FoundView preset={preset} />}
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
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
  btn: { background: 'var(--bg-3)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer', fontSize: 14 },
  svg: { width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 },
  cards: { display: 'flex', gap: 12, flexWrap: 'wrap', margin: '0 0 10px' },
  card: { flex: '1 1 200px', background: 'var(--bg-3)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '8px 12px' },
  cardH: { fontSize: 13, color: 'var(--muted)' },
  cardV: { fontSize: 24, fontFamily: 'var(--mono)', color: 'var(--text)' },
  cardS: { fontSize: 12.5, color: 'var(--muted)' },
  legend: { listStyle: 'none', padding: 0, margin: '10px 0 0', display: 'grid', gap: 4, fontSize: 14 },
  root: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, background: 'var(--bg-3)', borderWidth: 2, borderStyle: 'solid', borderRadius: 10, padding: '10px 22px', cursor: 'pointer' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10, padding: 0, margin: '6px 0 10px' },
  node: { width: '100%', height: '100%', textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 6, background: 'var(--bg-3)', color: 'var(--text)', borderWidth: 2, borderStyle: 'solid', borderRadius: 8, padding: '10px 12px', cursor: 'pointer', fontSize: 14, boxSizing: 'border-box' },
  detail: { background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8, padding: '10px 14px', fontSize: 14, lineHeight: 1.5 },
};
