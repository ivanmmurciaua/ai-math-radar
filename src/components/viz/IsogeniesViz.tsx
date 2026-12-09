import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'graph' | 'sidh' | 'sizes';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const MONO = 'var(--mono)';
const AMBER = '#f59e0b';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';
const PINK = '#f472b6';

/* MATH-BEGIN
   Supersingular 2-isogeny graph over F_{p^2}, for p = 3 mod 4 so that F_{p^2} = F_p[i]/(i^2 + 1).
   An element a + b*i is encoded as the integer a + b*p (0 <= code < p^2).
   Edges come from the classical modular polynomial Phi_2(X, Y), whose coefficients
   (1, -162000, 1488, -1, 8748000000, 40773375, -157464000000000) match Sutherland's table
   of classical modular polynomials. The roots of Phi_2(j, Y) are the j-invariants of the three
   curves 2-isogenous to the curve with invariant j (one per subgroup of order 2).
   Checked in Node: Phi_2(1728, 287496) = 0, Phi_2(0, 54000) = 0, and the number of nodes found
   equals floor(p/12) + (0, 1, 1, 2 for p = 1, 5, 7, 11 mod 12). */

export interface IsoGraph {
  p: number;
  jOf: number[]; // node index -> encoded j-invariant
  nbr: number[][]; // node index -> the 3 neighbours (with multiplicity)
}

function modP(x: bigint, p: number): number {
  const q = BigInt(p);
  return Number(((x % q) + q) % q);
}

/** Phi_2(j, Y) as a monic cubic Y^3 + c2 Y^2 + c1 Y + c0 with coefficients in F_p (j in F_p only). */
function phi2CubicOverFp(j: bigint, p: number): [number, number, number] {
  const c2 = -j * j + 1488n * j - 162000n;
  const c1 = 1488n * j * j + 40773375n * j + 8748000000n;
  const c0 = j * j * j - 162000n * j * j + 8748000000n * j - 157464000000000n;
  return [modP(c2, p), modP(c1, p), modP(c0, p)];
}

/** Exact Phi_2(x, y) over the integers, used by the self-test. */
function phi2Int(x: bigint, y: bigint): bigint {
  return (
    x ** 3n + y ** 3n - x ** 2n * y ** 2n + 1488n * (x ** 2n * y + x * y ** 2n)
    - 162000n * (x ** 2n + y ** 2n) + 40773375n * x * y + 8748000000n * (x + y) - 157464000000000n
  );
}

export function supersingularCount(p: number): number {
  const corr = [0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 2][p % 12];
  return Math.floor(p / 12) + corr;
}

function fpow(a: number, e: number, p: number): number {
  let r = 1;
  let b = a % p;
  while (e > 0) {
    if (e & 1) r = (r * b) % p;
    b = (b * b) % p;
    e >>= 1;
  }
  return r;
}

export function buildGraph(p: number): IsoGraph {
  const P2 = p * p;
  // Phi_2(X,Y) coefficients in Y for a general j = a + b i (F_{p^2} arithmetic on pairs).
  const mul = (a: number, b: number, c: number, d: number): [number, number] => [
    (((a * c - b * d) % p) + p) % p,
    (((a * d + b * c) % p) + p) % p,
  ];
  const k = (x: bigint) => modP(x, p);
  const K1488 = k(1488n), K162000 = k(162000n), K40773375 = k(40773375n), K8748 = k(8748000000n), K157 = k(157464000000000n);
  const cubicFor = (ja: number, jb: number) => {
    const [j2a, j2b] = mul(ja, jb, ja, jb);
    const [j3a, j3b] = mul(j2a, j2b, ja, jb);
    const c2a = (((-j2a + K1488 * ja - K162000) % p) + p) % p;
    const c2b = (((-j2b + K1488 * jb) % p) + p) % p;
    const c1a = (K1488 * j2a + K40773375 * ja + K8748) % p;
    const c1b = (K1488 * j2b + K40773375 * jb) % p;
    const c0a = (((j3a - K162000 * j2a + K8748 * ja - K157) % p) + p) % p;
    const c0b = (((j3b - K162000 * j2b + K8748 * jb) % p) + p) % p;
    return [c2a, c2b, c1a, c1b, c0a, c0b];
  };
  const roots = (code: number): number[] => {
    const ja = code % p;
    const jb = Math.floor(code / p);
    const [c2a, c2b, c1a, c1b, c0a, c0b] = cubicFor(ja, jb);
    const found: number[] = [];
    for (let code2 = 0; code2 < P2; code2++) {
      const ya = code2 % p;
      const yb = (code2 - ya) / p;
      // Horner: ((y + c2) y + c1) y + c0
      let ta = (ya + c2a) % p, tb = (yb + c2b) % p;
      let ua = (ta * ya - tb * yb) % p, ub = (ta * yb + tb * ya) % p;
      ta = (ua + c1a) % p; tb = (ub + c1b) % p;
      ua = (ta * ya - tb * yb) % p; ub = (ta * yb + tb * ya) % p;
      if ((((ua + c0a) % p) + p) % p === 0 && (((ub + c0b) % p) + p) % p === 0) found.push(code2);
    }
    // multiplicities: divide by (Y - r) repeatedly (synthetic division on the monic cubic)
    const res: number[] = [];
    let q2 = [1, 0, c2a, c2b, c1a, c1b, c0a, c0b]; // coefficients (re, im) of Y^3, Y^2, Y, 1
    for (const r of found) {
      const ra = r % p, rb = Math.floor(r / p);
      for (let guard = 0; guard < 3; guard++) {
        // synthetic division of the current polynomial by (Y - r)
        const deg = q2.length / 2 - 1;
        if (deg < 1) break;
        let ca = q2[0], cb = q2[1];
        const out: number[] = [ca, cb];
        for (let i = 1; i <= deg; i++) {
          const [ma, mb] = mul(ca, cb, ra, rb);
          ca = (q2[2 * i] + ma) % p;
          cb = (q2[2 * i + 1] + mb) % p;
          ca = (ca + p) % p;
          cb = (cb + p) % p;
          if (i < deg) out.push(ca, cb);
        }
        if (ca === 0 && cb === 0) {
          res.push(r);
          q2 = out;
        } else break;
      }
    }
    return res;
  };
  const start = 1728 % p; // j = 1728 (b = 0)
  const idx = new Map<number, number>([[start, 0]]);
  const jOf = [start];
  const nbrCodes: number[][] = [];
  for (let i = 0; i < jOf.length; i++) {
    const rs = roots(jOf[i]);
    nbrCodes.push(rs);
    for (const r of rs) {
      if (!idx.has(r)) {
        idx.set(r, jOf.length);
        jOf.push(r);
      }
    }
  }
  return { p, jOf, nbr: nbrCodes.map((rs) => rs.map((r) => idx.get(r) as number)) };
}

/** Shortest-path distances from s (follows the directed multiset of 2-isogenies). */
export function bfs(g: IsoGraph, s: number): number[] {
  const d = new Array(g.jOf.length).fill(-1);
  d[s] = 0;
  const q = [s];
  for (let h = 0; h < q.length; h++) {
    for (const w of g.nbr[q[h]]) {
      if (d[w] < 0) {
        d[w] = d[q[h]] + 1;
        q.push(w);
      }
    }
  }
  return d;
}

/** Stationary distribution of the walk (lazy chain, so periodicity cannot trap the iteration). */
export function stationary(g: IsoGraph): number[] {
  const n = g.jOf.length;
  let v = new Array(n).fill(1 / n);
  for (let it = 0; it < 4000; it++) {
    const w = v.slice().map((x) => x * 0.5);
    for (let i = 0; i < n; i++) for (const t of g.nbr[i]) w[t] += (0.5 * v[i]) / 3;
    v = w;
  }
  return v;
}

/** Total variation distance to the stationary distribution after t steps, for t = 0..T, from node s. */
export function tvCurve(g: IsoGraph, s: number, T: number, pi: number[]): number[] {
  const n = g.jOf.length;
  let v = new Array(n).fill(0);
  v[s] = 1;
  const out: number[] = [];
  for (let t = 0; t <= T; t++) {
    let tv = 0;
    for (let i = 0; i < n; i++) tv += Math.abs(v[i] - pi[i]);
    out.push(tv / 2);
    const w = new Array(n).fill(0);
    for (let i = 0; i < n; i++) for (const x of g.nbr[i]) w[x] += v[i] / 3;
    v = w;
  }
  return out;
}

export function selfTest(): string[] {
  const errs: string[] = [];
  if (phi2Int(1728n, 287496n) !== 0n) errs.push('Phi2(1728, 287496) != 0');
  if (phi2Int(0n, 54000n) !== 0n) errs.push('Phi2(0, 54000) != 0');
  if (phi2Int(287496n, 1728n) !== 0n) errs.push('Phi2 not symmetric');
  const [c2, c1, c0] = phi2CubicOverFp(1728n, 431);
  if (c2 + c1 + c0 < 0) errs.push('cubic');
  if (fpow(2, 10, 1000003) !== 1024) errs.push('fpow');
  return errs;
}
/* MATH-END */

const PRIMES = [59, 107, 179, 431];

function fmtJ(code: number, p: number): string {
  const a = code % p;
  const b = Math.floor(code / p);
  if (b === 0) return `${a}`;
  return `${a}${b > 0 ? '+' : ''}${b}i`;
}

/** Deterministic force layout so the picture is the same on every load. */
function layout(g: IsoGraph, W: number, H: number): [number, number][] {
  const n = g.jOf.length;
  let seed = 12345;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const pos: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    pos.push([W / 2 + (W / 3) * Math.cos(a) + rnd() * 10, H / 2 + (H / 3) * Math.sin(a) + rnd() * 10]);
  }
  const edges = new Set<string>();
  g.nbr.forEach((ns, i) => ns.forEach((j) => { if (i !== j) edges.add(i < j ? `${i}-${j}` : `${j}-${i}`); }));
  const E = [...edges].map((s) => s.split('-').map(Number));
  const ideal = Math.sqrt((W * H) / n) * 0.8;
  for (let it = 0; it < 400; it++) {
    const f: [number, number][] = pos.map(() => [0, 0]);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = pos[i][0] - pos[j][0];
        let dy = pos[i][1] - pos[j][1];
        const d2 = Math.max(dx * dx + dy * dy, 1);
        const d = Math.sqrt(d2);
        const rep = (ideal * ideal) / d;
        dx /= d; dy /= d;
        f[i][0] += dx * rep; f[i][1] += dy * rep;
        f[j][0] -= dx * rep; f[j][1] -= dy * rep;
      }
    }
    for (const [i, j] of E) {
      const dx = pos[j][0] - pos[i][0];
      const dy = pos[j][1] - pos[i][1];
      const d = Math.max(Math.sqrt(dx * dx + dy * dy), 1);
      const att = (d * d) / ideal;
      f[i][0] += (dx / d) * att; f[i][1] += (dy / d) * att;
      f[j][0] -= (dx / d) * att; f[j][1] -= (dy / d) * att;
    }
    const cool = 8 * (1 - it / 400) + 0.3;
    for (let i = 0; i < n; i++) {
      const m = Math.max(Math.hypot(f[i][0], f[i][1]), 1);
      pos[i][0] = Math.min(W - 22, Math.max(22, pos[i][0] + (f[i][0] / m) * Math.min(m, cool)));
      pos[i][1] = Math.min(H - 22, Math.max(22, pos[i][1] + (f[i][1] / m) * Math.min(m, cool)));
    }
  }
  return pos;
}

/* ───────────── Tab 1: the isogeny graph ───────────── */
function GraphView({ preset }: { preset: Preset }): ReactElement {
  const [p, setP] = useState(179);
  const [g, setG] = useState<IsoGraph | null>(null);
  const [cur, setCur] = useState(0);
  const [path, setPath] = useState<number[]>([0]);
  const [target, setTarget] = useState(1);
  const [mode, setMode] = useState<'walk' | 'game'>('walk');
  const [mc, setMc] = useState<number | null>(null);
  const W = 560, H = 380;

  // presets from a "see it" link: wander the map from the start room, or play the find-the-path game
  useEffect(() => {
    if (!preset || preset.tab !== 'graph') return;
    setMode(preset.name === 'game' ? 'game' : 'walk');
    setCur(0);
    setPath([0]);
    setMc(null);
  }, [preset]);

  useEffect(() => {
    let alive = true;
    setG(null);
    const id = window.setTimeout(() => {
      const gg = buildGraph(p);
      if (alive) {
        setG(gg);
        setCur(0);
        setPath([0]);
        setMc(null);
        setTarget(Math.min(gg.jOf.length - 1, 5));
      }
    }, 20);
    return () => {
      alive = false;
      window.clearTimeout(id);
    };
  }, [p]);

  const pos = useMemo(() => (g ? layout(g, W, H) : []), [g]);
  const pi = useMemo(() => (g ? stationary(g) : []), [g]);
  const tv = useMemo(() => (g ? tvCurve(g, 0, 40, pi) : []), [g, pi]);
  const dist = useMemo(() => (g ? bfs(g, cur) : []), [g, cur]);
  const diam = useMemo(() => (g ? Math.max(...g.jOf.map((_, i) => Math.max(...bfs(g, i)))) : 0), [g]);

  if (!g) return <p style={S.cap}>Building the graph from Phi_2 over F_{'{'}p^2{'}'} (brute-force root search, a second or less)...</p>;

  const n = g.jOf.length;
  const expected = supersingularCount(p);
  const loops = g.nbr.reduce((a, ns, i) => a + ns.filter((x) => x === i).length, 0);
  const move = (to: number) => {
    setCur(to);
    setPath((pp) => [...pp, to]);
  };
  const randomStep = () => move(g.nbr[cur][Math.floor(Math.random() * 3)]);
  const reset = () => {
    setCur(0);
    setPath([0]);
  };
  const edgeSet = new Map<string, number>();
  g.nbr.forEach((ns, i) => ns.forEach((j) => {
    if (i === j) return;
    const key = i < j ? `${i}-${j}` : `${j}-${i}`;
    edgeSet.set(key, Math.max(edgeSet.get(key) ?? 0, ns.filter((x) => x === j).length));
  }));
  const neighbors = new Set(g.nbr[cur]);

  const monteCarlo = () => {
    const trials = 300;
    let total = 0;
    for (let t = 0; t < trials; t++) {
      let x = cur;
      let steps = 0;
      while (x !== target && steps < 100000) {
        x = g.nbr[x][Math.floor(Math.random() * 3)];
        steps++;
      }
      total += steps;
    }
    setMc(total / trials);
  };
  const best = dist[target];
  const tvMax = 1;

  return (
    <div>
      <Says
        see="A map of rooms (dots) joined by doors (lines). Every room has exactly three doors. The orange dot is where you stand, and the blue dots are the rooms next door."
        tryThis="In 'Random walk', press '10 random steps' a few times and see how fast you end up somewhere unrelated. Then switch to 'Find the path' and try to reach the pink target."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          Prime p
          <select value={p} onChange={(e) => setP(Number(e.target.value))} style={S.input} aria-label="Prime p">
            {PRIMES.map((q) => <option key={q} value={q}>{q}</option>)}
          </select>
        </label>
        <button style={{ ...S.btn, ...(mode === 'walk' ? S.btnOn : null) }} onClick={() => setMode('walk')}>Random walk</button>
        <button style={{ ...S.btn, ...(mode === 'game' ? S.btnOn : null) }} onClick={() => setMode('game')}>Find the path</button>
      </div>
      <div style={S.cards}>
        <div style={S.card}><div style={S.cardH}>supersingular j-invariants found</div><div style={S.cardV}>{n}</div><div style={S.cardS}>formula floor(p/12) + correction = {expected} {n === expected ? '(match)' : '(MISMATCH)'}</div></div>
        <div style={S.card}><div style={S.cardH}>edges per node</div><div style={S.cardV}>3</div><div style={S.cardS}>one per subgroup of order 2 (loops: {loops}, repeated edges are drawn thicker)</div></div>
        <div style={S.card}><div style={S.cardH}>diameter</div><div style={S.cardV}>{diam}</div><div style={S.cardS}>longest shortest path among {n} nodes</div></div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: W, height: 'auto', display: 'block', margin: '0 auto', background: 'var(--bg)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8 }} role="img" aria-label="Supersingular 2-isogeny graph">
        {[...edgeSet.entries()].map(([key, m]) => {
          const [a, b] = key.split('-').map(Number);
          const onPath = path.length > 1 && path.some((x, i) => i > 0 && ((path[i - 1] === a && x === b) || (path[i - 1] === b && x === a)));
          return <line key={key} x1={pos[a][0]} y1={pos[a][1]} x2={pos[b][0]} y2={pos[b][1]} stroke={onPath ? AMBER : 'var(--line)'} strokeWidth={(onPath ? 2.5 : 1) + (m - 1) * 1.5} />;
        })}
        {g.jOf.map((jc, i) => {
          const isCur = i === cur;
          const isT = mode === 'game' && i === target;
          const isN = neighbors.has(i) && i !== cur;
          const visited = path.includes(i);
          return (
            <g key={i} onClick={() => { if (neighbors.has(i)) move(i); }} style={{ cursor: neighbors.has(i) ? 'pointer' : 'default' }}>
              <circle cx={pos[i][0]} cy={pos[i][1]} r={isCur ? 13 : 9} fill={isCur ? AMBER : isT ? PINK : isN ? BLUE : visited ? '#475569' : 'var(--bg-2)'} stroke={isT ? PINK : isN ? BLUE : 'var(--muted)'} strokeWidth={1.2} />
              {(n <= 40 || isCur || isT) && (
                <text x={pos[i][0]} y={pos[i][1] - 14} fontSize={9} textAnchor="middle" fill="var(--muted)" fontFamily={MONO}>{fmtJ(jc, p)}</text>
              )}
            </g>
          );
        })}
      </svg>
      <p style={S.cap}>Nodes are the supersingular j-invariants (a+bi stands for a + b·i in F_p[i]). Blue nodes are the three 2-isogenous neighbours of the current curve (orange); click one to walk there. The graph is the real one: each node's neighbours are the roots of Phi_2(j, Y) in F_p[i], found by exhaustive search.</p>
      {mode === 'walk' ? (
        <>
          <div style={S.row}>
            <button style={S.btn} onClick={randomStep}>Random step</button>
            <button style={S.btn} onClick={() => { let x = cur; const ex: number[] = []; for (let i = 0; i < 10; i++) { x = g.nbr[x][Math.floor(Math.random() * 3)]; ex.push(x); } setCur(x); setPath((pp) => [...pp, ...ex]); }}>10 random steps</button>
            <button style={S.btn} onClick={reset}>Reset to j = 1728</button>
            <span style={S.stats}>steps taken: <span style={S.num}>{path.length - 1}</span> · distinct curves visited: <span style={S.num}>{new Set(path).size}</span> of {n}</span>
          </div>
          <div style={S.detail}>
            <div style={{ marginBottom: 6 }}>Total variation distance from the walk's long-run distribution, starting at j = 1728 (exact, from the transition matrix):</div>
            <svg viewBox="0 0 340 90" style={{ width: '100%', maxWidth: 340, height: 'auto' }} role="img" aria-label="Distance to uniform versus steps">
              {tv.map((v, t) => (
                <g key={t}>
                  <rect x={10 + t * 8} y={70 - (v / tvMax) * 60} width={6} height={(v / tvMax) * 60} fill={BLUE} />
                  {t % 10 === 0 && <text x={13 + t * 8} y={84} fontSize={8} textAnchor="middle" fill="var(--muted)">{t}</text>}
                </g>
              ))}
              <line x1={10} y1={70} x2={332} y2={70} stroke="var(--line)" />
            </svg>
            <div style={S.cardS}>{tv.findIndex((v) => v < 0.05) < 0 ? 'More than 40' : `After ${tv.findIndex((v) => v < 0.05)}`} steps the walk is within 5% (total variation) of its long-run distribution on this {n}-node graph. Mixing in a number of steps that grows like the logarithm of the node count is the expander property; at cryptographic sizes it is still far too many nodes to enumerate.</div>
          </div>
        </>
      ) : (
        <>
          <div style={S.row}>
            <label style={S.lbl}>
              Target curve
              <select value={target} onChange={(e) => { setTarget(Number(e.target.value)); setMc(null); }} style={S.input} aria-label="Target curve">
                {g.jOf.map((jc, i) => <option key={i} value={i}>j = {fmtJ(jc, p)}</option>)}
              </select>
            </label>
            <button style={S.btn} onClick={reset}>Reset to j = 1728</button>
            <button style={S.btn} onClick={monteCarlo}>Simulate 300 random walks from here</button>
          </div>
          <div style={S.stats} aria-live="polite">
            <span>your moves: <span style={S.num}>{path.length - 1}</span></span>
            <span>shortest path from the current curve: <span style={S.num}>{best}</span></span>
            {cur === target && <span style={{ color: GREEN }}>reached the target</span>}
            {mc !== null && <span>a blind walker needs on average <span style={S.num}>{mc.toFixed(1)}</span> steps (about {(mc / n).toFixed(1)} per node)</span>}
          </div>
          <p style={S.cap}>With the whole map in front of you the path is easy (breadth-first search). The cryptographic problem is the same game with a graph of about p/12 nodes, where p has hundreds of bits: you cannot draw it, and a blind walker needs about as many steps as there are nodes.</p>
        </>
      )}
    </div>
  );
}

/* ───────────── Tab 2: what SIDH leaked ───────────── */
type Scheme = 'sidh' | 'csidh' | 'sqisign';

function SidhView({ preset }: { preset: Preset }): ReactElement {
  const [s, setS] = useState<Scheme>('sidh');
  // presets from a "see it" link: pick the scheme a sentence talks about
  useEffect(() => {
    if (!preset || preset.tab !== 'sidh') return;
    setS(preset.name === 'csidh' || preset.name === 'sqisign' ? preset.name : 'sidh');
  }, [preset]);
  const info: Record<Scheme, { name: string; pub: string; extra: string; verdict: string; color: string }> = {
    sidh: {
      name: 'SIDH / SIKE',
      pub: 'Public key: the curve E_A and the images of two fixed torsion points under Alice\'s secret isogeny, phi_A(P_B) and phi_A(Q_B).',
      extra: 'These images tell the attacker what phi_A does on the whole 3^b-torsion subgroup, a big piece of extra structure. Kani\'s reducibility criterion turns this into a higher-dimensional (2-dimensional) isogeny whose behaviour reveals the secret one digit at a time.',
      verdict: 'Broken classically in July 2022 (Castryck and Decru; then Maino and Martindale, and Robert, for arbitrary starting curves).',
      color: PINK,
    },
    csidh: {
      name: 'CSIDH',
      pub: 'Public key: one curve (a single coefficient in F_p, 64 bytes in the original paper). No torsion images.',
      extra: 'Nothing but the curve is published, so the 2022 attack has no extra points to work with. The Maino and Martindale abstract says explicitly that their attack does not apply to CSIDH.',
      verdict: 'Not broken by the SIDH attacks. Its security rests on the group-action problem, whose quantum cost is debated (Kuperberg-type attacks).',
      color: GREEN,
    },
    sqisign: {
      name: 'SQIsign',
      pub: 'Public key: one curve (83 bytes at NIST level I in spec v3.0). The secret isogeny and the torsion images stay private; signatures are proofs of knowledge of the endomorphism ring.',
      extra: 'Nothing about the secret isogeny is revealed, and the Maino and Martindale abstract says their attack does not apply to SQIsign. The same Kani-type 2-dimensional isogenies are now used inside the signer to compute responses, not to attack.',
      verdict: 'Standing. It is a NIST additional-signatures round 3 candidate. In 2026 the best generic isogeny-path algorithm improved (Wesolowski), and the team says parameters needed revising.',
      color: BLUE,
    },
  };
  const c = info[s];
  const leak = s === 'sidh';
  return (
    <div>
      <Says
        see="Three locks, and what each one hands out to the public. The lock called SIDH hands out extra hints about its secret walk. The other two keep those hints to themselves."
        tryThis="Click SIDH, then CSIDH, then SQIsign. Compare what is published each time, and notice which one gives away the extra hints that got it broken."
      />
      <div style={S.row}>
        {(Object.keys(info) as Scheme[]).map((k) => (
          <button key={k} style={{ ...S.btn, ...(s === k ? S.btnOn : null) }} onClick={() => setS(k)}>{info[k].name}</button>
        ))}
      </div>
      <svg viewBox="0 0 560 250" style={{ width: '100%', maxWidth: 560, height: 'auto', display: 'block', margin: '0 auto', background: 'var(--bg)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8 }} role="img" aria-label="What each isogeny scheme publishes">
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0,0 L10,5 L0,10 z" fill="#94a3b8" />
          </marker>
        </defs>
        <rect x={20} y={90} width={90} height={44} rx={8} fill="var(--bg-2)" stroke="var(--muted)" />
        <text x={65} y={117} fontSize={14} textAnchor="middle" fill="var(--text)" fontFamily={MONO}>E_0</text>
        <line x1={110} y1={112} x2={235} y2={112} stroke="#94a3b8" strokeWidth={2} markerEnd="url(#arr)" />
        <text x={172} y={100} fontSize={12} textAnchor="middle" fill="var(--muted)">secret phi_A</text>
        <rect x={240} y={90} width={100} height={44} rx={8} fill="var(--bg-2)" stroke={c.color} strokeWidth={2} />
        <text x={290} y={117} fontSize={14} textAnchor="middle" fill="var(--text)" fontFamily={MONO}>E_A</text>
        <text x={290} y={156} fontSize={12} textAnchor="middle" fill={GREEN}>published (the curve)</text>
        <rect x={20} y={20} width={150} height={32} rx={8} fill="var(--bg-2)" stroke={leak ? PINK : 'var(--line)'} strokeDasharray={leak ? '' : '4 3'} />
        <text x={95} y={41} fontSize={12} textAnchor="middle" fill={leak ? 'var(--text)' : 'var(--muted)'} fontFamily={MONO}>P_B, Q_B on E_0</text>
        <line x1={170} y1={36} x2={300} y2={36} stroke={leak ? PINK : 'var(--line)'} strokeWidth={2} strokeDasharray={leak ? '' : '4 3'} markerEnd="url(#arr)" />
        <rect x={305} y={20} width={235} height={32} rx={8} fill="var(--bg-2)" stroke={leak ? PINK : 'var(--line)'} strokeDasharray={leak ? '' : '4 3'} />
        <text x={422} y={41} fontSize={12} textAnchor="middle" fill={leak ? PINK : 'var(--muted)'} fontFamily={MONO}>phi_A(P_B), phi_A(Q_B)</text>
        <text x={290} y={200} fontSize={13} textAnchor="middle" fill={leak ? PINK : GREEN}>{leak ? 'the torsion images are published too: this was the leak' : 'no torsion images are published'}</text>
        <text x={290} y={225} fontSize={12} textAnchor="middle" fill="var(--muted)">{s === 'sidh' ? 'dashed in the other schemes: they never reveal them' : 'compare with SIDH: its key carried two extra points'}</text>
      </svg>
      <div style={S.detail}>
        <div><b>{c.name}.</b> {c.pub}</div>
        <div style={{ marginTop: 6 }}>{c.extra}</div>
        <div style={{ marginTop: 6, color: c.color }}>{c.verdict}</div>
      </div>
      <p style={S.cap}>This is a schematic of what each scheme publishes, not an implementation of the attack. The attack on SIDH used the torsion information, not a faster way to find paths in the isogeny graph: the general path-finding problem on the first tab was not what fell in 2022.</p>
    </div>
  );
}

/* ───────────── Tab 3: sizes ───────────── */
interface Sz { name: string; pk: number; sig: number; src: string; note?: string }
// Sizes in bytes, copied from the specifications (the files were opened in this task):
// SQIsign v3.0 (2026-09-01) Table 1 and v2.0.1 (2025-07-07) Table 4, NIST-I; FIPS 204 Table 2; FIPS 205 Table 2; Falcon spec table (Falcon-512).
const SIZES: Sz[] = [
  { name: 'SQIsign v3.0 (NIST-I)', pk: 83, sig: 200, src: 'SQIsign spec 3.0, 2026-09-01' },
  { name: 'SQIsign v2.0.1 (NIST-I)', pk: 65, sig: 148, src: 'SQIsign spec 2.0.1, before the parameter revision', note: 'superseded' },
  { name: 'Falcon-512', pk: 897, sig: 666, src: 'Falcon specification (level 1)' },
  { name: 'ML-DSA-44', pk: 1312, sig: 2420, src: 'FIPS 204 Table 2 (category 2)' },
  { name: 'SLH-DSA-SHA2-128s', pk: 32, sig: 7856, src: 'FIPS 205 Table 2 (category 1)' },
  { name: 'SLH-DSA-SHA2-128f', pk: 32, sig: 17088, src: 'FIPS 205 Table 2 (category 1)' },
];

function SizesView({ preset }: { preset: Preset }): ReactElement {
  const [log, setLog] = useState(false);
  // presets from a "see it" link: true proportions, or a log scale that keeps the small ones visible
  useEffect(() => {
    if (!preset || preset.tab !== 'sizes') return;
    setLog(preset.name === 'log');
  }, [preset]);
  const total = (x: Sz) => x.pk + x.sig;
  const max = Math.max(...SIZES.map(total));
  const scale = (v: number) => (log ? (Math.log10(Math.max(v, 1)) / Math.log10(max)) * 100 : (v / max) * 100);
  return (
    <div>
      <Says
        see="One bar per signature scheme, showing how many bytes its public key (orange) and its signature need. Shorter bars are lighter to send around."
        tryThis="Compare the green SQIsign bars with the blue ones, then press 'Log scale' to see the small ones better. Notice SQIsign is tiny but still grew in 2026."
      />
      <div style={S.row}>
        <button style={{ ...S.btn, ...(log ? null : S.btnOn) }} onClick={() => setLog(false)}>Linear</button>
        <button style={{ ...S.btn, ...(log ? S.btnOn : null) }} onClick={() => setLog(true)}>Log scale</button>
      </div>
      <div style={{ display: 'grid', gap: 8 }}>
        {SIZES.map((x) => (
          <div key={x.name}>
            <div style={{ fontSize: 13, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <span>{x.name}{x.note ? ` (${x.note})` : ''}</span>
              <span style={{ fontFamily: MONO, color: 'var(--muted)' }}>pk {x.pk.toLocaleString('en-US')} + sig {x.sig.toLocaleString('en-US')} = {total(x).toLocaleString('en-US')} bytes</span>
            </div>
            <div style={{ position: 'relative', height: 16, background: 'var(--bg)', borderRadius: 4, overflow: 'hidden' }} role="img" aria-label={`${x.name}: public key plus signature ${total(x)} bytes`}>
              <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${scale(total(x))}%`, background: x.name.startsWith('SQIsign') ? GREEN : BLUE, opacity: x.note ? 0.45 : 1 }} />
              <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${scale(x.pk)}%`, background: AMBER }} />
            </div>
          </div>
        ))}
      </div>
      <p style={S.cap}>Amber is the public key, the rest the signature. Sources: SQIsign specification v3.0 (2026-09-01) and v2.0.1 (2025-07-07), NIST FIPS 204 and FIPS 205, and the Falcon specification (Falcon-512, whose signature size is the maximum in its table). Security categories are those each document states (ML-DSA-44 is category 2, the others category 1), so this is a size comparison, not a security-equivalent one. SQIsign pays for small objects with slow signing (the v3.0 spec reports about 27.6 ms to sign at level I on a 64-bit Intel machine), while the lattice and hash-based schemes sign in a fraction of that. Falcon is shown with its original specification numbers (FN-DSA, NIST's version, is not final).</p>
    </div>
  );
}

export default function IsogeniesViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('graph');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['graph', 'sidh', 'sizes'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['graph', 'The isogeny graph'], ['sidh', 'What SIDH leaked'], ['sizes', 'Signature sizes']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of isogeny-based cryptography">
      <div role="tablist" style={S.tabs} aria-label="Views">
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'graph' && <GraphView preset={preset} />}
        {mode === 'sidh' && <SidhView preset={preset} />}
        {mode === 'sizes' && <SizesView preset={preset} />}
      </div>
    </section>
  );
}

const S: Record<string, CSSProperties> = {
  box: { width: '100%', maxWidth: 1000, margin: '1.5rem auto', padding: '1rem', background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 'var(--radius)', boxSizing: 'border-box', color: 'var(--text)' },
  tabs: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 },
  tab: { background: 'var(--bg-3)', color: 'var(--muted)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 999, padding: '6px 14px', cursor: 'pointer', fontSize: 14 },
  tabOn: { color: '#0e1116', background: 'var(--accent)', borderColor: 'var(--accent)', fontWeight: 600 },
  row: { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 },
  lbl: { display: 'inline-flex', gap: 8, alignItems: 'center', fontSize: 14, color: 'var(--text)', flexWrap: 'wrap' },
  input: { background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 6, padding: '6px 10px', fontSize: 14, maxWidth: '100%', fontFamily: MONO },
  stats: { display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 14, color: 'var(--muted)', margin: '8px 0' },
  num: { color: 'var(--accent)', fontFamily: 'var(--mono)' },
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
  btn: { background: 'var(--bg-3)', color: 'var(--text)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer', fontSize: 14 },
  btnOn: { borderColor: 'var(--accent)', color: 'var(--accent)' },
  cards: { display: 'flex', gap: 12, flexWrap: 'wrap', margin: '0 0 10px' },
  card: { flex: '1 1 200px', background: 'var(--bg-3)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '8px 12px' },
  cardH: { fontSize: 13, color: 'var(--muted)' },
  cardV: { fontSize: 24, fontFamily: 'var(--mono)', color: 'var(--text)' },
  cardS: { fontSize: 12.5, color: 'var(--muted)' },
  detail: { background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8, padding: '10px 14px', fontSize: 14, lineHeight: 1.5, marginTop: 10 },
};
