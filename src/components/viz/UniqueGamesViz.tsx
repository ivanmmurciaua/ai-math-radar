import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'game' | 'cut' | 'claim';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const MONO = 'var(--mono)';
const AMBER = '#f59e0b';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';
const PINK = '#f472b6';
const GREY = '#64748b';
const LABEL_COLORS = ['#7cc4ff', '#f5c451', '#4ade80', '#f472b6', '#a78bfa'];

/** Small deterministic PRNG so a seed gives the same instance every time. */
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

function shuffle<T>(arr: T[], rnd: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const W = 560;
const H = 340;
const CX = W / 2;
const CY = H / 2;
const R = 122;
function pos(i: number, n: number): { x: number; y: number } {
  const ang = (2 * Math.PI * i) / n - Math.PI / 2;
  return { x: CX + R * Math.cos(ang), y: CY + R * Math.sin(ang) };
}

/* ───────────── Tab 1: a small Unique Games instance ───────────── */
const UG_N = 8;
interface UGEdge {
  u: number;
  v: number;
  perm: number[]; // label a at u forces label perm[a] at v
}

function ugEdgesTopology(): [number, number][] {
  const e: [number, number][] = [];
  for (let i = 0; i < UG_N; i++) e.push([i, (i + 1) % UG_N]);
  e.push([0, 4], [2, 6], [1, 5], [3, 7]);
  return e;
}

function genUG(k: number, noisePct: number, seed: number): { edges: UGEdge[]; planted: number[] } {
  const rnd = mulberry32(seed * 104729 + k * 31 + noisePct);
  const planted = Array.from({ length: UG_N }, () => Math.floor(rnd() * k));
  const topo = ugEdgesTopology();
  const nBad = Math.round((noisePct / 100) * topo.length);
  const bad = new Set(shuffle(topo.map((_, i) => i), rnd).slice(0, nBad));
  const edges = topo.map(([u, v], idx) => {
    const perm = shuffle(Array.from({ length: k }, (_, i) => i), rnd);
    const j = perm.indexOf(planted[v]);
    if (bad.has(idx)) {
      // make the planted labeling violate this edge
      if (perm[planted[u]] === planted[v]) {
        const o = (planted[u] + 1) % k;
        [perm[planted[u]], perm[o]] = [perm[o], perm[planted[u]]];
      }
    } else if (perm[planted[u]] !== planted[v]) {
      [perm[planted[u]], perm[j]] = [perm[j], perm[planted[u]]];
    }
    return { u, v, perm };
  });
  return { edges, planted };
}

function ugSatisfied(edges: UGEdge[], labels: number[]): number {
  let s = 0;
  for (const e of edges) if (e.perm[labels[e.u]] === labels[e.v]) s++;
  return s;
}

function ugOptimum(edges: UGEdge[], k: number): { best: number; labels: number[] } {
  const labels = new Array(UG_N).fill(0);
  let best = -1;
  let arg = labels.slice();
  const total = k ** UG_N;
  for (let c = 0; c < total; c++) {
    let x = c;
    for (let i = 0; i < UG_N; i++) {
      labels[i] = x % k;
      x = Math.floor(x / k);
    }
    const s = ugSatisfied(edges, labels);
    if (s > best) {
      best = s;
      arg = labels.slice();
    }
  }
  return { best, labels: arg };
}

/** Propagation: fix a label for vertex 0, spread along a spanning tree, keep the best of the k starts. */
function ugPropagate(edges: UGEdge[], k: number): number[] {
  let bestLabels: number[] = new Array(UG_N).fill(0);
  let best = -1;
  for (let s = 0; s < k; s++) {
    const labels: number[] = new Array(UG_N).fill(-1);
    labels[0] = s;
    const queue = [0];
    while (queue.length) {
      const x = queue.shift() as number;
      for (const e of edges) {
        if (e.u === x && labels[e.v] === -1) {
          labels[e.v] = e.perm[labels[x]];
          queue.push(e.v);
        } else if (e.v === x && labels[e.u] === -1) {
          labels[e.u] = e.perm.indexOf(labels[x]);
          queue.push(e.u);
        }
      }
    }
    const sat = ugSatisfied(edges, labels);
    if (sat > best) {
      best = sat;
      bestLabels = labels;
    }
  }
  return bestLabels;
}

function GameView({ preset }: { preset: Preset }): ReactElement {
  const [k, setK] = useState(3);
  const [noise, setNoise] = useState(10);
  const [seed, setSeed] = useState(1);
  const inst = useMemo(() => genUG(k, noise, seed), [k, noise, seed]);
  const opt = useMemo(() => ugOptimum(inst.edges, k), [inst, k]);
  const [labels, setLabels] = useState<number[]>(() => new Array(UG_N).fill(0));
  const [sel, setSel] = useState<number | null>(null);
  const [note, setNote] = useState('Click a vertex to change its label.');
  useEffect(() => {
    setLabels(new Array(UG_N).fill(0));
    setSel(null);
    setNote('New instance. Click a vertex to change its label.');
  }, [k, noise, seed]);

  const m = inst.edges.length;
  const sat = ugSatisfied(inst.edges, labels);
  const cycle = (i: number) => setLabels((l) => l.map((x, j) => (j === i ? (x + 1) % k : x)));
  const randomAssign = () => {
    const rnd = mulberry32(Date.now() & 0xffffff);
    const l = Array.from({ length: UG_N }, () => Math.floor(rnd() * k));
    setLabels(l);
    setNote(`One random assignment satisfies ${ugSatisfied(inst.edges, l)} of ${m} constraints. On average a random assignment satisfies a fraction 1/${k} of them.`);
  };
  const propagate = () => {
    const l = ugPropagate(inst.edges, k);
    setLabels(l);
    setNote('Propagation: fix vertex 0, let each constraint force its neighbour, keep the best of the starting labels. Errors travel along the tree, so it is only good when the instance is nearly perfect.');
  };
  const showBest = () => {
    setLabels(opt.labels);
    setNote(`Exhaustive search over all ${k ** UG_N} labelings: the best possible is ${opt.best} of ${m}.`);
  };
  const selEdge = sel === null ? null : inst.edges[sel];

  // preset from a "see it" link: a clean instance or a messy one, then let propagation try to solve it
  const [act, setAct] = useState<number | null>(null);
  useEffect(() => {
    if (!preset || preset.tab !== 'game') return;
    if (preset.name === 'perfect') { setK(3); setNoise(0); setAct(preset.n); }
    if (preset.name === 'messy') { setK(3); setNoise(30); setAct(preset.n); }
  }, [preset]);
  useEffect(() => {
    if (act !== null) propagate();
  }, [act]);

  return (
    <div>
      <Says
        see="Dots joined by lines. Each dot gets a label, and each line is a rule that says which label one end must have if you know the other end."
        tryThis="Click Propagate on a perfect instance and it solves everything. Add broken rules, press Propagate again, then Show the best: the quick method falls short of the best."
      />
      <div style={S.row} role="group" aria-label="Unique Games instance settings">
        <label style={S.lbl}>
          Labels k = <span style={S.num}>{k}</span>
          <input type="range" min={2} max={5} step={1} value={k} aria-label="Number of labels" onChange={(e) => setK(Number(e.target.value))} />
        </label>
        <label style={S.lbl}>
          Broken constraints = <span style={S.num}>{noise}%</span>
          <input type="range" min={0} max={40} step={10} value={noise} aria-label="Percentage of constraints the hidden solution breaks" onChange={(e) => setNoise(Number(e.target.value))} />
        </label>
        <button style={S.btn} onClick={() => setSeed((s) => s + 1)}>New instance</button>
      </div>
      <div style={S.row}>
        <button style={S.btn} onClick={randomAssign}>Random assignment</button>
        <button style={S.btn} onClick={propagate}>Propagate</button>
        <button style={S.btn} onClick={showBest}>Show the best</button>
        <button style={S.btn} onClick={() => { setLabels(new Array(UG_N).fill(0)); setNote('All labels reset to 0.'); }}>Reset</button>
      </div>
      <div style={S.stats} aria-live="polite" role="status">
        <span>Satisfied: <span style={S.num}>{sat}/{m}</span> = <span style={S.num}>{((100 * sat) / m).toFixed(0)}%</span></span>
        <span>Random baseline 1/k = <span style={S.num}>{(100 / k).toFixed(0)}%</span></span>
        <span>Best possible: <span style={S.num}>{((100 * opt.best) / m).toFixed(0)}%</span></span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`} role="group"
        aria-label={`Unique Games instance with ${UG_N} vertices and ${m} constraints, ${k} labels. ${sat} of ${m} constraints are satisfied. Each vertex is a button that changes its label.`}
        style={S.svg}
      >
        {inst.edges.map((e, i) => {
          const a = pos(e.u, UG_N);
          const b = pos(e.v, UG_N);
          const ok = e.perm[labels[e.u]] === labels[e.v];
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          return (
            <g key={i}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={ok ? GREEN : PINK} strokeWidth={sel === i ? 5 : 2.5} strokeDasharray={ok ? undefined : '6 4'} opacity={0.9} />
              <line
                x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth="14" style={{ cursor: 'pointer' }}
                role="button" tabIndex={0}
                aria-label={`Constraint from vertex ${e.u} to vertex ${e.v}, ${ok ? 'satisfied' : 'violated'}. Press to show its permutation.`}
                onClick={() => setSel(i)}
                onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); setSel(i); } }}
              />
              <circle cx={mx} cy={my} r="3" fill={ok ? GREEN : PINK} />
            </g>
          );
        })}
        {labels.map((l, i) => {
          const p = pos(i, UG_N);
          return (
            <g
              key={i} role="button" tabIndex={0} style={{ cursor: 'pointer' }}
              aria-label={`Vertex ${i}, label ${l}. Press to change.`}
              onClick={() => cycle(i)}
              onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); cycle(i); } }}
            >
              <circle cx={p.x} cy={p.y} r="19" fill={LABEL_COLORS[l]} stroke="var(--bg)" strokeWidth="3" />
              <text x={p.x} y={p.y + 5} textAnchor="middle" fontSize="15" fontWeight="700" fill="#0e1116" fontFamily={MONO}>{l}</text>
              <text x={p.x + (p.x - CX) * 0.2} y={p.y + (p.y - CY) * 0.2 + 4} textAnchor="middle" fontSize="10" fill="var(--muted)" fontFamily={MONO}>v{i}</text>
            </g>
          );
        })}
      </svg>
      <p style={S.note} aria-live="polite">
        {selEdge
          ? <>Constraint v{selEdge.u} → v{selEdge.v}: label at v{selEdge.u} forces label at v{selEdge.v} as {selEdge.perm.map((b, a) => `${a}→${b}`).join(', ')}. Exactly one reply for each label: that is the “unique” in Unique Games. </>
          : null}
        {note}
      </p>
      <p style={S.cap}>
        Every edge carries a permutation of the k labels. It is satisfied (green) when the label at the head is the one the permutation assigns to the label at the tail, and violated (pink, dashed) otherwise. Click an edge to read its permutation. A hidden solution was planted, then the chosen percentage of constraints was made to disagree with it. The Unique Games Conjecture says: for every small ε and δ there is a number of labels k such that, on big instances, telling “some labeling satisfies at least 1 − ε of the constraints” from “no labeling satisfies more than δ” is NP-hard. Here there are only {UG_N} vertices, so exhaustive search is instant and propagation is easy. The conjecture is about huge instances, which no widget can show.
      </p>
    </div>
  );
}

/* ───────────── Tab 2: Max-Cut ───────────── */
const MC_N = 12;
const GW = 0.87856;

function genGraph(seed: number): [number, number][] {
  const rnd = mulberry32(seed * 7919 + 13);
  const e: [number, number][] = [];
  for (let i = 0; i < MC_N; i++) for (let j = i + 1; j < MC_N; j++) if (rnd() < 0.36) e.push([i, j]);
  return e;
}
function cutSize(edges: [number, number][], side: boolean[]): number {
  let c = 0;
  for (const [u, v] of edges) if (side[u] !== side[v]) c++;
  return c;
}
function maxCut(edges: [number, number][]): number {
  let best = 0;
  const side: boolean[] = new Array(MC_N).fill(false);
  // vertex 0 is fixed on one side, because swapping all sides keeps the cut
  for (let mask = 0; mask < 1 << (MC_N - 1); mask++) {
    for (let i = 1; i < MC_N; i++) side[i] = ((mask >> (i - 1)) & 1) === 1;
    const c = cutSize(edges, side);
    if (c > best) best = c;
  }
  return best;
}
/** Index of a vertex whose flip strictly increases the cut, or -1. */
function improving(edges: [number, number][], side: boolean[]): number {
  for (let i = 0; i < MC_N; i++) {
    let same = 0;
    let diff = 0;
    for (const [u, v] of edges) {
      if (u !== i && v !== i) continue;
      const o = u === i ? v : u;
      if (side[o] === side[i]) same++;
      else diff++;
    }
    if (same > diff) return i;
  }
  return -1;
}

function CutView({ preset }: { preset: Preset }): ReactElement {
  const [seed, setSeed] = useState(1);
  const edges = useMemo(() => genGraph(seed), [seed]);
  const opt = useMemo(() => maxCut(edges), [edges]);
  const [side, setSide] = useState<boolean[]>(() => new Array(MC_N).fill(false));
  const [running, setRunning] = useState(false);
  const m = edges.length;

  useEffect(() => {
    setSide(new Array(MC_N).fill(false));
    setRunning(false);
  }, [seed]);

  // preset from a "see it" link: start from the empty cut and let the local search run
  useEffect(() => {
    if (!preset || preset.tab !== 'cut' || preset.name !== 'search') return;
    setSide(new Array(MC_N).fill(false));
    setRunning(true);
  }, [preset]);

  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => {
      setSide((s) => {
        const i = improving(edges, s);
        if (i < 0) {
          setRunning(false);
          return s;
        }
        return s.map((x, j) => (j === i ? !x : x));
      });
    }, 450);
    return () => clearInterval(id);
  }, [running, edges]);

  const cut = cutSize(edges, side);
  const stuck = improving(edges, side) < 0;
  const randomCut = () => {
    setRunning(false);
    const rnd = mulberry32(Date.now() & 0xffffff);
    setSide(Array.from({ length: MC_N }, () => rnd() < 0.5));
  };
  const toggle = (i: number) => {
    setRunning(false);
    setSide((s) => s.map((x, j) => (j === i ? !x : x)));
  };
  const frac = opt > 0 ? cut / opt : 0;
  const barX = (f: number) => 20 + f * (W - 40);

  return (
    <div>
      <Says
        see="A network of dots. Colouring each dot one of two colours cuts every line whose ends differ. The score is how many lines you cut compared with the best possible."
        tryThis="Press Run local search and watch single dots flip until no flip helps. It stops short of the best, and nobody knows a quick way to do much better."
      />
      <div style={S.row}>
        <button style={S.btn} onClick={() => setSeed((s) => s + 1)}>New graph</button>
        <button style={S.btn} onClick={randomCut}>Random cut</button>
        <button style={S.btn} onClick={() => setRunning((r) => !r)} aria-pressed={running}>{running ? 'Stop local search' : 'Run local search'}</button>
        <button style={S.btn} onClick={() => { setRunning(false); setSide(new Array(MC_N).fill(false)); }}>Reset</button>
      </div>
      <div style={S.stats} aria-live="polite" role="status">
        <span>Cut edges: <span style={S.num}>{cut}/{m}</span></span>
        <span>Best possible: <span style={S.num}>{opt}</span></span>
        <span>Your cut / best: <span style={S.num}>{(100 * frac).toFixed(0)}%</span></span>
        <span>{stuck && cut > 0 ? 'Local search is stuck: no single flip helps.' : ''}</span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`} role="group"
        aria-label={`Max-Cut on a random graph with ${MC_N} vertices and ${m} edges. ${cut} edges are cut. The best cut has ${opt}. Each vertex is a button that moves it to the other side.`}
        style={S.svg}
      >
        {edges.map(([u, v], i) => {
          const a = pos(u, MC_N);
          const b = pos(v, MC_N);
          const cutEdge = side[u] !== side[v];
          return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={cutEdge ? AMBER : GREY} strokeWidth={cutEdge ? 2.6 : 1.2} opacity={cutEdge ? 0.95 : 0.55} />;
        })}
        {side.map((s, i) => {
          const p = pos(i, MC_N);
          return (
            <g
              key={i} role="button" tabIndex={0} style={{ cursor: 'pointer' }}
              aria-label={`Vertex ${i} on side ${s ? 'B' : 'A'}. Press to move it.`}
              onClick={() => toggle(i)}
              onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(i); } }}
            >
              <circle cx={p.x} cy={p.y} r="15" fill={s ? BLUE : '#f5c451'} stroke="var(--bg)" strokeWidth="3" />
              <text x={p.x} y={p.y + 4} textAnchor="middle" fontSize="12" fontWeight="700" fill="#0e1116" fontFamily={MONO}>{s ? 'B' : 'A'}</text>
            </g>
          );
        })}
      </svg>
      <svg
        viewBox={`0 0 ${W} 74`} role="img" style={{ ...S.svg, marginTop: 10 }}
        aria-label={`Your cut is ${(100 * frac).toFixed(0)} percent of the best cut. Marks at 50 percent, which a random cut reaches on average, and at 87.856 percent, the Goemans and Williamson guarantee.`}
      >
        <rect x={barX(0)} y="26" width={barX(1) - barX(0)} height="14" rx="4" fill="var(--bg-3)" />
        <rect x={barX(0)} y="26" width={Math.max(0, barX(Math.min(frac, 1)) - barX(0))} height="14" rx="4" fill={frac >= GW ? GREEN : AMBER} />
        <line x1={barX(0.5)} x2={barX(0.5)} y1="18" y2="48" stroke={GREY} strokeWidth="2" />
        <text x={barX(0.5)} y="14" textAnchor="middle" fontSize="11" fill="var(--muted)" fontFamily={MONO}>0.50 random</text>
        <line x1={barX(GW)} x2={barX(GW)} y1="18" y2="48" stroke={BLUE} strokeWidth="2" />
        <text x={barX(GW)} y="14" textAnchor="middle" fontSize="11" fill={BLUE} fontFamily={MONO}>0.878 GW</text>
        <text x={barX(0)} y="66" fontSize="11" fill="var(--muted)" fontFamily={MONO}>0</text>
        <text x={barX(1)} y="66" textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily={MONO}>best cut = 1</text>
      </svg>
      <p style={S.cap}>
        Max-Cut: split the vertices into two sides A and B so that as many edges as possible cross (amber). A uniformly random split cuts half of the edges on average, which is already at least half of the best cut. Local search flips any vertex that has more neighbours on its own side than on the other, and stops when none exists. Goemans and Williamson (1995) showed a polynomial algorithm that always gets, on average, at least 0.878 of the best cut. On a graph this small you can match the optimum by hand, so the line only matters for huge graphs. The Unique Games Conjecture is what would make 0.878 the end of the road: Khot, Kindler, Mossel and O’Donnell (2007) proved that if the conjecture holds, no polynomial algorithm guarantees any ratio above 0.878 unless P = NP. OpenAI’s 2026 manuscript claims a direct NP-hardness proof of the same threshold, which has not been peer reviewed (see the next tab).
      </p>
    </div>
  );
}

/* ───────────── Tab 3: what the claim would settle ───────────── */
type Scenario = 'classical' | 'ugc' | 'claim';

interface Ruler {
  name: string;
  lo: number;
  hi: number;
  /** ratio the best known algorithm guarantees */
  algo: number;
  /** best hardness threshold known from classical, peer-reviewed results */
  classical: number;
  /** hardness threshold under the UGC or the claim */
  settled: number;
  unit: string;
  higherIsBetter: boolean;
  detail: string;
}

const RULERS: Ruler[] = [
  {
    name: 'Max-Cut (fraction of the best cut)', lo: 0.5, hi: 1, algo: GW, classical: 16 / 17, settled: GW, unit: '', higherIsBetter: true,
    detail: 'Algorithm: Goemans and Williamson, about 0.878. Classical NP-hardness: nothing better than 16/17, about 0.941 (Håstad). Gap in between: 0.878 to 0.941.',
  },
  {
    name: 'Vertex Cover (factor above the smallest cover)', lo: 1, hi: 2, algo: 2, classical: Math.SQRT2, settled: 2, unit: '×', higherIsBetter: false,
    detail: 'Algorithm: take both ends of a maximal matching, factor 2. Classical NP-hardness: about 1.41 (square root of 2), which follows from the 2-to-2 theorem. Gap in between: 1.41 to 2.',
  },
];

function RulerView({ r, scenario }: { r: Ruler; scenario: Scenario }): ReactElement {
  const w = W - 60;
  const x = (v: number) => 30 + ((v - r.lo) / (r.hi - r.lo)) * w;
  const hard = scenario === 'classical' ? r.classical : r.settled;
  // "impossible zone": ratios beyond the hardness threshold (towards better approximation) are hard
  const hardFrom = r.higherIsBetter ? hard : r.lo;
  const hardTo = r.higherIsBetter ? r.hi : hard;
  const gapFrom = r.higherIsBetter ? r.algo : Math.min(hard, r.algo);
  const gapTo = r.higherIsBetter ? hard : Math.max(hard, r.algo);
  const open = Math.abs(hard - r.algo) > 1e-9;
  const fmt = (v: number) => (r.higherIsBetter ? v.toFixed(3) : `${v.toFixed(2)}${r.unit}`);
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 14, marginBottom: 4 }}>{r.name}</div>
      <svg
        viewBox={`0 0 ${W} 78`} role="img" style={S.svg}
        aria-label={`${r.name}. Best algorithm ${fmt(r.algo)}. Hardness threshold ${fmt(hard)} in this scenario. ${open ? 'A gap remains between them.' : 'The algorithm and the hardness meet: the threshold is settled.'}`}
      >
        <rect x={x(r.lo)} y="30" width={w} height="16" rx="4" fill="var(--bg-3)" />
        {open && <rect x={x(Math.min(gapFrom, gapTo))} y="30" width={Math.abs(x(gapTo) - x(gapFrom))} height="16" fill={AMBER} opacity="0.35" />}
        <rect x={x(Math.min(hardFrom, hardTo))} y="30" width={Math.abs(x(hardTo) - x(hardFrom))} height="16" fill={PINK} opacity="0.35" />
        <line x1={x(r.algo)} x2={x(r.algo)} y1="22" y2="54" stroke={GREEN} strokeWidth="3" />
        <text x={x(r.algo)} y="16" textAnchor="end" fontSize="11" fill={GREEN} fontFamily={MONO}>{`algorithm ${fmt(r.algo)}`}</text>
        <line x1={x(hard)} x2={x(hard)} y1="22" y2="54" stroke={PINK} strokeWidth="3" />
        <text x={x(hard)} y="68" textAnchor={r.higherIsBetter ? 'start' : 'end'} fontSize="11" fill={PINK} fontFamily={MONO}>{`hard ${r.higherIsBetter ? 'above' : 'below'} ${fmt(hard)}`}</text>
        <text x={x(r.lo)} y="68" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{r.lo}</text>
        <text x={x(r.hi)} y="68" textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{r.hi}</text>
      </svg>
      <p style={S.cap}>{r.detail}</p>
    </div>
  );
}

function ClaimView({ preset }: { preset: Preset }): ReactElement {
  const [scenario, setScenario] = useState<Scenario>('classical');

  // preset from a "see it" link: pick the scenario
  useEffect(() => {
    if (!preset || preset.tab !== 'claim') return;
    if (preset.name === 'classical' || preset.name === 'ugc' || preset.name === 'claim') setScenario(preset.name);
  }, [preset]);
  const opts: [Scenario, string][] = [
    ['classical', 'Peer-reviewed results only'],
    ['ugc', 'Assume the UGC is true'],
    ['claim', 'Assume OpenAI’s 2026 claim'],
  ];
  const status: Record<Scenario, string> = {
    classical: 'Established: algorithms and hardness do not meet. Both thresholds below are open gaps.',
    ugc: 'Conditional: if the conjecture is true, the gaps close exactly at the algorithms (KKMO 2007 for Max-Cut, Khot and Regev 2008 for Vertex Cover). A conditional result, not a theorem about NP.',
    claim: 'Unreviewed: OpenAI claims a proof of the conjecture and direct NP-hardness proofs of the same thresholds. The Lean statement of the conjecture reduction exists (lean-partial label here), but community review is unchecked. Treat the closed gaps as a claim.',
  };
  return (
    <div>
      <Says
        see="Two rulers, one for cutting a network and one for covering it. Green marks what quick methods reach today, pink is the zone proved hard, amber is the gap nobody can close."
        tryThis="Click the three options in turn. Under the conjecture, or under OpenAI's claim, the amber gaps shrink to nothing. Under proven results only, they stay open."
      />
      <div role="radiogroup" aria-label="Scenario" style={S.row}>
        {opts.map(([s, l]) => (
          <button key={s} role="radio" aria-checked={scenario === s} onClick={() => setScenario(s)} style={{ ...S.btn, ...(scenario === s ? S.btnOn : null) }}>{l}</button>
        ))}
      </div>
      {RULERS.map((r) => <RulerView key={r.name} r={r} scenario={scenario} />)}
      <div style={{ ...S.detail, borderColor: scenario === 'classical' ? GREY : scenario === 'ugc' ? BLUE : AMBER }} role="status" aria-live="polite">
        {status[scenario]}
      </div>
      <p style={S.cap}>
        Green is what polynomial algorithms achieve today. Pink is the region proved (or assumed) hard. Amber is the gap nobody can close without more theory. The conjecture’s power is that it makes the amber gaps vanish for Max-Cut, Vertex Cover and, by Raghavendra (2008), for the whole family of constraint satisfaction problems. The 2026 claim would turn those conditional answers into plain NP-hardness, which would be among the biggest results of the decade in approximation theory. That is exactly why its label stays careful until independent experts have read it.
      </p>
    </div>
  );
}

export default function UniqueGamesViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('game');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['game', 'cut', 'claim'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['game', 'A Unique Games instance'], ['cut', 'Max-Cut and the 0.878 line'], ['claim', 'What the claim would settle']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of the Unique Games Conjecture">
      <div role="tablist" style={S.tabs} aria-label="Views">
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'game' && <GameView preset={preset} />}
        {mode === 'cut' && <CutView preset={preset} />}
        {mode === 'claim' && <ClaimView preset={preset} />}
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
  note: { fontSize: 14, lineHeight: 1.5, margin: '10px 0 0', color: 'var(--text)' },
  btn: { background: 'var(--bg-3)', color: 'var(--text)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer', fontSize: 14 },
  btnOn: { borderColor: 'var(--accent)', color: 'var(--accent)', fontWeight: 600 },
  svg: { width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 },
  detail: { background: 'var(--bg)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '10px 14px', fontSize: 14, lineHeight: 1.5 },
};
