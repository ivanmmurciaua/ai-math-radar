import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'contract' | 'alpha2' | 'asym';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type ShowPreset = { n: number; tab: Mode; name?: string } | null;

const AMBER = '#f59e0b';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';
const PINK = '#f472b6';
const GREY = '#64748b';
const PALETTE = [BLUE, AMBER, GREEN, PINK, '#a78bfa', '#f5c451', '#34d399', '#fb923c', '#38bdf8', '#e879f9'];

/* ───────────── Small graph toolkit (bitmask adjacency, n ≤ 10) ───────────── */

type Edge = [number, number];

function adjOf(n: number, edges: Edge[]): number[] {
  const a = new Array<number>(n).fill(0);
  for (const [u, v] of edges) {
    a[u] |= 1 << v;
    a[v] |= 1 << u;
  }
  return a;
}

function popcount(x: number): number {
  let c = 0;
  while (x) {
    x &= x - 1;
    c++;
  }
  return c;
}

/** Is the vertex set `mask` connected inside the graph with adjacency `adj`? */
function isConnectedSet(mask: number, adj: number[]): boolean {
  if (mask === 0) return false;
  let seen = mask & -mask;
  let frontier = seen;
  while (frontier) {
    const v = 31 - Math.clz32(frontier);
    frontier &= ~(1 << v);
    const nb = adj[v] & mask & ~seen;
    seen |= nb;
    frontier |= nb;
  }
  return seen === mask;
}

/** Largest clique of a graph given by adjacency masks. */
function cliqueNumber(adj: number[]): number {
  const k = adj.length;
  let best = 0;
  const rec = (cand: number, size: number) => {
    if (size > best) best = size;
    while (cand) {
      if (size + popcount(cand) <= best) return;
      const v = 31 - Math.clz32(cand);
      cand &= ~(1 << v);
      rec(cand & adj[v], size + 1);
    }
  };
  rec(k === 0 ? 0 : (1 << k) - 1, 0);
  return best;
}

/** Hadwiger number by brute force: over every partition of the vertices into connected parts, the largest clique of the quotient. */
function hadwigerNumber(n: number, adj: number[]): number {
  let best = n > 0 ? 1 : 0;
  const parts: number[] = [];
  const rec = (v: number) => {
    if (v === n) {
      const k = parts.length;
      if (k <= best) return;
      for (const p of parts) if (!isConnectedSet(p, adj)) return;
      const q = new Array<number>(k).fill(0);
      for (let i = 0; i < k; i++) {
        let nb = 0;
        for (let x = parts[i]; x; x &= x - 1) nb |= adj[31 - Math.clz32(x & -x)];
        for (let j = 0; j < k; j++) if (j !== i && (nb & parts[j]) !== 0) q[i] |= 1 << j;
      }
      const w = cliqueNumber(q);
      if (w > best) best = w;
      return;
    }
    for (let i = 0; i < parts.length; i++) {
      parts[i] |= 1 << v;
      rec(v + 1);
      parts[i] &= ~(1 << v);
    }
    parts.push(1 << v);
    rec(v + 1);
    parts.pop();
  };
  rec(0);
  return best;
}

/** Chromatic number by backtracking. */
function chromaticNumber(n: number, adj: number[]): number {
  if (n === 0) return 0;
  const color = new Array<number>(n).fill(-1);
  const tryK = (k: number): boolean => {
    const go = (v: number, used: number): boolean => {
      if (v === n) return true;
      for (let c = 0; c < Math.min(k, used + 1); c++) {
        let ok = true;
        for (let u = 0; u < v; u++) if (color[u] === c && (adj[v] >> u) & 1) { ok = false; break; }
        if (!ok) continue;
        color[v] = c;
        if (go(v + 1, Math.max(used, c + 1))) return true;
        color[v] = -1;
      }
      return false;
    };
    color.fill(-1);
    return go(0, 0);
  };
  for (let k = 1; k <= n; k++) if (tryK(k)) return k;
  return n;
}

/** Independence number by brute force over subsets. */
function independenceNumber(n: number, adj: number[]): number {
  let best = 0;
  for (let s = 0; s < 1 << n; s++) {
    const c = popcount(s);
    if (c <= best) continue;
    let ok = true;
    for (let x = s; x; x &= x - 1) {
      const v = 31 - Math.clz32(x & -x);
      if (adj[v] & s) { ok = false; break; }
    }
    if (ok) best = c;
  }
  return best;
}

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

/** Random triangle-free graph: visit the pairs in random order and add an edge when it closes no triangle (with probability dens). */
function triangleFree(n: number, dens: number, seed: number): Edge[] {
  const rnd = mulberry32(seed);
  const pairs: Edge[] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pairs.push([i, j]);
  for (let i = pairs.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [pairs[i], pairs[j]] = [pairs[j], pairs[i]];
  }
  const adj = new Array<number>(n).fill(0);
  const out: Edge[] = [];
  for (const [u, v] of pairs) {
    if (rnd() < dens && (adj[u] & adj[v]) === 0) {
      adj[u] |= 1 << v;
      adj[v] |= 1 << u;
      out.push([u, v]);
    }
  }
  return out;
}

function circle(n: number, cx: number, cy: number, r: number): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n - Math.PI / 2;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as [number, number];
  });
}

/* ───────────── Preset graphs for the contraction tab ───────────── */

interface Preset {
  id: string;
  name: string;
  n: number;
  edges: Edge[];
  pos: [number, number][];
  blurb: string;
}

const W = 460;
const H = 340;

function petersen(): Preset {
  const outer = circle(5, W / 2, H / 2, 140);
  const inner = circle(5, W / 2, H / 2, 70);
  const edges: Edge[] = [];
  for (let i = 0; i < 5; i++) {
    edges.push([i, (i + 1) % 5]);
    edges.push([i, i + 5]);
    edges.push([i + 5, ((i + 2) % 5) + 5]);
  }
  return { id: 'petersen', name: 'Petersen graph', n: 10, edges, pos: [...outer, ...inner], blurb: 'Not planar, so by Wagner’s theorem it has a K5 or K3,3 minor; it has both. Contract the five spokes to reach K5.' };
}

function grid(): Preset {
  const edges: Edge[] = [];
  const pos: [number, number][] = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      pos.push([110 + c * 120, 50 + r * 120]);
      const v = r * 3 + c;
      if (c < 2) edges.push([v, v + 1]);
      if (r < 2) edges.push([v, v + 3]);
    }
  }
  return { id: 'grid', name: '3 × 3 grid', n: 9, edges, pos, blurb: 'Planar, so no K5 minor. Hadwiger’s conjecture for t = 5 (the Four Color Theorem) says every planar graph is 4-colorable. Can you reach K4?' };
}

function k33(): Preset {
  const pos: [number, number][] = [];
  for (let i = 0; i < 3; i++) pos.push([90 + i * 140, 70]);
  for (let i = 0; i < 3; i++) pos.push([90 + i * 140, 270]);
  const edges: Edge[] = [];
  for (let i = 0; i < 3; i++) for (let j = 3; j < 6; j++) edges.push([i, j]);
  return { id: 'k33', name: 'K3,3', n: 6, edges, pos, blurb: 'Not planar, yet it has no K5 minor (only six vertices and nine edges). Its largest clique minor is K4.' };
}

const PRESETS: Preset[] = [petersen(), grid(), k33()];

/* ───────────── Tab 1: contract edges ───────────── */

function ContractView({ preset: show }: { preset: ShowPreset }): ReactElement {
  const [pid, setPid] = useState('petersen');
  const preset = PRESETS.find((p) => p.id === pid) ?? PRESETS[0];
  const [group, setGroup] = useState<number[]>(() => PRESETS[0].pos.map((_, i) => i));
  const [sel, setSel] = useState<number | null>(null);
  const [history, setHistory] = useState<number[][]>([]);

  const adj = useMemo(() => adjOf(preset.n, preset.edges), [preset]);
  const hMax = useMemo(() => hadwigerNumber(preset.n, adj), [preset, adj]);

  const choose = (id: string) => {
    const p = PRESETS.find((x) => x.id === id) ?? PRESETS[0];
    setPid(id);
    setGroup(p.pos.map((_, i) => i));
    setSel(null);
    setHistory([]);
  };

  // quotient graph of the current grouping
  const ids = Array.from(new Set(group));
  const idx = new Map(ids.map((g, i) => [g, i]));
  const k = ids.length;
  const q = new Array<number>(k).fill(0);
  for (const [u, v] of preset.edges) {
    const a = idx.get(group[u]) as number;
    const b = idx.get(group[v]) as number;
    if (a !== b) {
      q[a] |= 1 << b;
      q[b] |= 1 << a;
    }
  }
  const omega = cliqueNumber(q);
  const complete = k > 1 && q.every((m, i) => popcount(m) === k - 1 && ((m >> i) & 1) === 0);

  // preset from a "see it" link: a fresh example graph (petersen, grid or k33), ready to contract
  useEffect(() => {
    if (!show || show.tab !== 'contract') return;
    choose(PRESETS.some((p) => p.id === show.name) ? (show.name as string) : 'petersen');
  }, [show]); // eslint-disable-line react-hooks/exhaustive-deps

  const onVertex = (v: number) => {
    if (sel === null) {
      setSel(v);
      return;
    }
    if (sel === v || group[sel] === group[v]) {
      setSel(null);
      return;
    }
    const touching = preset.edges.some(([a, b]) => (group[a] === group[sel] && group[b] === group[v]) || (group[b] === group[sel] && group[a] === group[v]));
    if (!touching) {
      setSel(v);
      return;
    }
    setHistory((h) => [...h, group]);
    const from = group[v];
    const to = group[sel];
    setGroup(group.map((g) => (g === from ? to : g)));
    setSel(null);
  };

  const undo = () => {
    if (history.length === 0) return;
    setGroup(history[history.length - 1]);
    setHistory(history.slice(0, -1));
    setSel(null);
  };

  return (
    <div>
      <Says
        see="A network of dots and lines. Click a dot, then a neighbour, to glue them into one bigger dot. The aim is a network where every dot touches every other."
        tryThis="Glue a few neighbouring pairs and watch the dot count drop. Can you reach a fully connected network? Undo and try a different order."
      />
      <div style={S.row}>
        {PRESETS.map((p) => (
          <button key={p.id} style={{ ...S.btn, ...(pid === p.id ? S.btnOn : null) }} aria-pressed={pid === p.id} onClick={() => choose(p.id)}>
            {p.name}
          </button>
        ))}
        <button style={S.btn} onClick={undo} disabled={history.length === 0}>Undo</button>
        <button style={S.btn} onClick={() => choose(pid)}>Reset</button>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={S.svg} role="group" aria-label={`${preset.name}. Select a vertex, then an adjacent vertex of another group, to contract the edge between them.`}>
        {preset.edges.map(([a, b], i) => {
          const same = group[a] === group[b];
          return (
            <line key={i} x1={preset.pos[a][0]} y1={preset.pos[a][1]} x2={preset.pos[b][0]} y2={preset.pos[b][1]} stroke={same ? PALETTE[ids.indexOf(group[a]) % PALETTE.length] : GREY} strokeWidth={same ? 6 : 1.5} strokeLinecap="round" opacity={same ? 0.9 : 0.8} />
          );
        })}
        {preset.pos.map(([x, y], v) => {
          const col = PALETTE[ids.indexOf(group[v]) % PALETTE.length];
          const size = group.filter((g) => g === group[v]).length;
          return (
            <g
              key={v}
              role="button"
              tabIndex={0}
              aria-label={`Vertex ${v + 1}, branch set of size ${size}${sel === v ? ', selected' : ''}`}
              style={{ cursor: 'pointer' }}
              onClick={() => onVertex(v)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onVertex(v);
                }
              }}
            >
              <circle cx={x} cy={y} r={sel === v ? 17 : 14} fill="var(--bg-3)" stroke={col} strokeWidth={sel === v ? 4 : 3} />
              <text x={x} y={y + 4} textAnchor="middle" fontSize="12" fill="var(--text)" style={{ pointerEvents: 'none', fontFamily: 'var(--mono)' }}>{v + 1}</text>
            </g>
          );
        })}
      </svg>
      <div style={S.cards}>
        <div style={S.card}>
          <div style={S.cardH}>Branch sets now</div>
          <div style={S.cardV}>{k}</div>
          <div style={S.cardS}>vertices of the contracted graph</div>
        </div>
        <div style={S.card}>
          <div style={S.cardH}>Largest clique in it</div>
          <div style={{ ...S.cardV, color: complete ? GREEN : 'var(--text)' }}>K{omega}</div>
          <div style={S.cardS}>{complete ? `the whole graph is K${k}: a K${k} minor` : `a K${omega} minor of the original graph`}</div>
        </div>
        <div style={S.card}>
          <div style={S.cardH}>Hadwiger number h(G)</div>
          <div style={S.cardV}>{hMax}</div>
          <div style={S.cardS}>brute force over all partitions into connected parts</div>
        </div>
      </div>
      <p style={S.cap} aria-live="polite">
        {sel === null ? 'Click a vertex, then an adjacent vertex of another colour: the two colour groups merge (the edge is contracted).' : `Vertex ${sel + 1} selected. Now click a vertex next to its group.`}{' '}
        {omega === hMax ? `You have reached the maximum: h(G) = ${hMax}.` : ''}
      </p>
      <p style={S.cap}>{preset.blurb} Each colour group is a connected set of vertices: a branch set. A K<sub>t</sub> minor is t disjoint connected branch sets that are pairwise joined by an edge. Deleting vertices is also allowed, and the brute force accounts for it.</p>
    </div>
  );
}

/* ───────────── Tab 2: independence number at most 2 ───────────── */

function AlphaView({ preset }: { preset: ShowPreset }): ReactElement {
  const [n, setN] = useState(9);
  const [dens, setDens] = useState(0.8);
  const [seed, setSeed] = useState(7);
  // preset from a "see it" link: a small network (7 dots), or the default one (9 dots)
  useEffect(() => {
    if (!preset || preset.tab !== 'alpha2') return;
    setN(preset.name === 'small' ? 7 : 9); setDens(0.8); setSeed(7);
  }, [preset]);

  const res = useMemo(() => {
    const tf = triangleFree(n, dens, seed);
    const tfAdj = adjOf(n, tf);
    const gEdges: Edge[] = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (!((tfAdj[i] >> j) & 1)) gEdges.push([i, j]);
    const adj = adjOf(n, gEdges);
    return {
      gEdges,
      alpha: independenceNumber(n, adj),
      chi: chromaticNumber(n, adj),
      h: hadwigerNumber(n, adj),
    };
  }, [n, dens, seed]);

  const pos = circle(n, 180, 170, 140);
  const half = Math.ceil(n / 2);
  const holds = res.chi <= res.h;

  return (
    <div>
      <Says
        see="A random network where no three dots are all unconnected, with the number of colours it needs next to the biggest knot you can squeeze out of it."
        tryThis="Change the number of dots or pick a new random network. The colours needed never beat the knot size here: the guess holds for these little ones."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          vertices n = <span style={S.num}>{n}</span>
          <input type="range" min={5} max={10} value={n} onChange={(e) => setN(+e.target.value)} aria-label="Number of vertices" />
        </label>
        <label style={S.lbl}>
          complement density <span style={S.num}>{dens.toFixed(2)}</span>
          <input type="range" min={0.3} max={1} step={0.05} value={dens} onChange={(e) => setDens(+e.target.value)} aria-label="Density of the triangle-free complement" />
        </label>
        <button style={S.btn} onClick={() => setSeed((s) => s + 1)}>New random graph</button>
      </div>
      <svg viewBox="0 0 360 340" style={{ ...S.svg, maxWidth: 420, margin: '0 auto' }} role="img" aria-label={`A random graph on ${n} vertices with independence number ${res.alpha}, chromatic number ${res.chi} and Hadwiger number ${res.h}`}>
        {res.gEdges.map(([a, b], i) => (
          <line key={i} x1={pos[a][0]} y1={pos[a][1]} x2={pos[b][0]} y2={pos[b][1]} stroke={GREY} strokeWidth={1.2} opacity={0.75} />
        ))}
        {pos.map(([x, y], v) => (
          <circle key={v} cx={x} cy={y} r={7} fill={BLUE} stroke="var(--bg)" strokeWidth={2} />
        ))}
      </svg>
      <div style={S.cards}>
        <div style={S.card}>
          <div style={S.cardH}>Independence number α(G)</div>
          <div style={{ ...S.cardV, color: res.alpha <= 2 ? GREEN : PINK }}>{res.alpha}</div>
          <div style={S.cardS}>no three vertices are pairwise non-adjacent</div>
        </div>
        <div style={S.card}>
          <div style={S.cardH}>Chromatic number χ(G)</div>
          <div style={S.cardV}>{res.chi}</div>
          <div style={S.cardS}>forced to be at least n/2, so at least {half}</div>
        </div>
        <div style={S.card}>
          <div style={S.cardH}>Hadwiger number h(G)</div>
          <div style={S.cardV}>{res.h}</div>
          <div style={{ ...S.cardS, color: holds ? GREEN : PINK }}>{holds ? 'χ(G) ≤ h(G): the conjecture holds here' : 'χ(G) > h(G): a counterexample'}</div>
        </div>
      </div>
      <p style={S.cap}>
        The graph is the complement of a random triangle-free graph, so any three vertices contain an edge: α(G) ≤ 2. Every colour class is an independent set, hence has at most 2 vertices, so at least n/2 colours are needed. Hadwiger’s conjecture needs a clique minor of that size. On graphs this small it always has one. The 2026 counterexamples are specially built, with the number of vertices m growing without bound (the Lean statement gives h(G) &lt; 26m/75 + 2/3 &lt; m/2 ≤ χ(G), and nothing here suggests such graphs are small enough to enumerate). These ten-vertex graphs do not show the counterexample. They show the regime where it lives.
      </p>
    </div>
  );
}

/* ───────────── Tab 3: the asymptotic gap ───────────── */

function AsymView({ preset }: { preset: ShowPreset }): ReactElement {
  const [m, setM] = useState(300);
  // preset from a "see it" link: a huge network (1000 dots), where the two lines are far apart
  useEffect(() => {
    if (!preset || preset.tab !== 'asym') return;
    setM(preset.name === 'small' ? 50 : 1000);
  }, [preset]);
  const hBound = (26 * m) / 75 + 2 / 3;
  const chi = m / 2;
  const maxM = 1000;
  const pw = 440;
  const ph = 260;
  const L = 44;
  const B = 28;
  const sx = (x: number) => L + (x / maxM) * (pw - L - 10);
  const sy = (y: number) => ph - B - (y / (maxM / 2)) * (ph - B - 10);
  const line = (f: (x: number) => number) => `M ${sx(0)} ${sy(f(0))} L ${sx(maxM)} ${sy(f(maxM))}`;

  return (
    <div>
      <Says
        see="Two lines as the network gets bigger: the colours it needs, and the biggest knot you can squeeze out. The 2026 claim says the first line wins."
        tryThis="Slide the number of dots up to the maximum and read the gap between the lines. The guess breaks only for huge networks, not the small ones above."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          number of vertices m = <span style={S.num}>{m}</span>
          <input type="range" min={5} max={maxM} value={m} onChange={(e) => setM(+e.target.value)} aria-label="Number of vertices m" />
        </label>
      </div>
      <svg viewBox={`0 0 ${pw} ${ph}`} style={S.svg} role="img" aria-label="Lines showing the upper bound 26m/75 + 2/3 on the Hadwiger number and the lower bound m/2 on the chromatic number, as the number of vertices m grows">
        <line x1={L} y1={sy(0)} x2={pw - 10} y2={sy(0)} stroke={GREY} />
        <line x1={L} y1={sy(0)} x2={L} y2={10} stroke={GREY} />
        <path d={line((x) => x / 2)} stroke={PINK} strokeWidth={2.5} fill="none" />
        <path d={line((x) => (26 * x) / 75 + 2 / 3)} stroke={BLUE} strokeWidth={2.5} fill="none" />
        <line x1={sx(m)} y1={sy(0)} x2={sx(m)} y2={sy(chi)} stroke={AMBER} strokeDasharray="4 4" />
        <circle cx={sx(m)} cy={sy(chi)} r={4.5} fill={PINK} />
        <circle cx={sx(m)} cy={sy(hBound)} r={4.5} fill={BLUE} />
        <text x={pw - 14} y={sy(maxM / 2) + 14} textAnchor="end" fontSize="12" fill={PINK}>χ(G) ≥ m/2</text>
        <text x={pw - 14} y={sy((26 * maxM) / 75) + 18} textAnchor="end" fontSize="12" fill={BLUE}>h(G) &lt; 26m/75 + 2/3</text>
        <text x={L} y={ph - 8} fontSize="11" fill="var(--muted)">0</text>
        <text x={pw - 12} y={ph - 8} textAnchor="end" fontSize="11" fill="var(--muted)">m = {maxM} vertices</text>
      </svg>
      <div style={S.cards}>
        <div style={S.card}>
          <div style={S.cardH}>Colours needed</div>
          <div style={{ ...S.cardV, color: PINK }}>≥ {Math.ceil(chi)}</div>
          <div style={S.cardS}>m/2 = {chi.toFixed(1)}</div>
        </div>
        <div style={S.card}>
          <div style={S.cardH}>Largest clique minor</div>
          <div style={{ ...S.cardV, color: BLUE }}>&lt; {hBound.toFixed(1)}</div>
          <div style={S.cardS}>26m/75 + 2/3</div>
        </div>
        <div style={S.card}>
          <div style={S.cardH}>Gap</div>
          <div style={S.cardV}>{(chi - hBound).toFixed(1)}</div>
          <div style={S.cardS}>fraction 26/75 ≈ 0.347 against 1/2</div>
        </div>
      </div>
      <p style={S.cap}>
        The two lines are the inequalities in the Lean statement, drawn for the sizes m it covers. The gap opens linearly because 1/2 − 26/75 = 23/150. The statement only says such graphs exist for arbitrarily large m; it does not give a small one, and the graph itself is a complicated construction that this page does not draw.
      </p>
    </div>
  );
}

/* ───────────── Container ───────────── */

export default function HadwigerViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('contract');
  const [preset, setPreset] = useState<ShowPreset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['contract', 'alpha2', 'asym'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [
    ['contract', 'Minors by contraction'],
    ['alpha2', 'Colouring vs clique minor'],
    ['asym', 'The 2026 gap'],
  ];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of Hadwiger’s conjecture">
      <div role="tablist" style={S.tabs} aria-label="Views">
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'contract' && <ContractView preset={preset} />}
        {mode === 'alpha2' && <AlphaView preset={preset} />}
        {mode === 'asym' && <AsymView preset={preset} />}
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
  num: { color: 'var(--accent)', fontFamily: 'var(--mono)' },
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
  btn: { background: 'var(--bg-3)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer', fontSize: 14 },
  btnOn: { background: 'var(--accent)', color: '#0e1116', fontWeight: 600 },
  svg: { width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 },
  cards: { display: 'flex', gap: 12, flexWrap: 'wrap', margin: '10px 0' },
  card: { flex: '1 1 200px', background: 'var(--bg-3)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '8px 12px' },
  cardH: { fontSize: 13, color: 'var(--muted)' },
  cardV: { fontSize: 24, fontFamily: 'var(--mono)', color: 'var(--text)' },
  cardS: { fontSize: 12.5, color: 'var(--muted)' },
};
