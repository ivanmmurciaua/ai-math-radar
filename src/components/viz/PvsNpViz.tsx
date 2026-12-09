import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';
import { url } from '../url';

type Mode = 'check' | 'reduce' | 'map';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const MONO = 'var(--mono)';
const AMBER = '#f59e0b';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';
const PINK = '#f472b6';
const GREY = '#64748b';

/* BEGIN LOGIC (extracted and tested in Node, see the page report) */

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

/** Subset-sum instance: n numbers in [1e6, 1e9), a target that is the sum of a hidden random subset (or that sum plus one: no solution). */
function makeSubsetSum(n: number, seed: number, solvable: boolean): { nums: number[]; target: number; hidden: number } {
  const rnd = mulberry32(seed * 104729 + n);
  const nums: number[] = [];
  for (let i = 0; i < n; i++) nums.push(1e6 + Math.floor(rnd() * (1e9 - 1e6)));
  let hidden = 0;
  while (hidden === 0) {
    for (let i = 0; i < n; i++) if (rnd() < 0.5) hidden |= 1 << i;
  }
  let target = 0;
  for (let i = 0; i < n; i++) if (hidden & (1 << i)) target += nums[i];
  // The "no solution" target is sum + 1; with 7 to 9 digit numbers another subset hitting it is very unlikely, and the search below reports what it finds.
  return { nums, target: solvable ? target : target + 1, hidden };
}

/** Checking a certificate: n additions and one comparison. */
function checkCertificate(nums: number[], mask: number, target: number): { sum: number; ok: boolean } {
  let s = 0;
  for (let i = 0; i < nums.length; i++) if (mask & (1 << i)) s += nums[i];
  return { sum: s, ok: s === target };
}

/** Brute force: try masks 0,1,2,... and stop at the first one that hits the target. Returns the number of masks tried. */
function bruteForceSubsetSum(nums: number[], target: number): { found: number; tried: number } {
  const n = nums.length;
  const total = 2 ** n;
  const sums = new Float64Array(total);
  for (let mask = 1; mask < total; mask++) {
    const low = mask & -mask;
    const idx = 31 - Math.clz32(low);
    sums[mask] = sums[mask ^ low] + nums[idx];
  }
  for (let mask = 0; mask < total; mask++) {
    if (sums[mask] === target) return { found: mask, tried: mask + 1 };
  }
  return { found: -1, tried: total };
}

/** A literal is +v or -v for variable v in 1..nv. A clause is a list of 2 or 3 literals. */
type Formula = number[][];

function litTrue(l: number, assign: boolean[]): boolean {
  return l > 0 ? assign[l - 1] : !assign[-l - 1];
}

function satisfiable(f: Formula, nv: number): boolean[] | null {
  for (let a = 0; a < 2 ** nv; a++) {
    const assign: boolean[] = [];
    for (let v = 0; v < nv; v++) assign.push(((a >> v) & 1) === 1);
    if (f.every((c) => c.some((l) => litTrue(l, assign)))) return assign;
  }
  return null;
}

interface GVertex { id: number; clause: number; lit: number }
interface Graph { vs: GVertex[]; edges: [number, number][] }

/** The classic reduction 3-SAT to Independent Set: one vertex per literal occurrence, a clique inside each clause,
 *  and an edge between every x and every not-x in different clauses. The formula is satisfiable iff the graph has an independent set of size m. */
function toIndependentSet(f: Formula): Graph {
  const vs: GVertex[] = [];
  f.forEach((c, ci) => c.forEach((l) => vs.push({ id: vs.length, clause: ci, lit: l })));
  const edges: [number, number][] = [];
  for (let i = 0; i < vs.length; i++) {
    for (let j = i + 1; j < vs.length; j++) {
      if (vs[i].clause === vs[j].clause) edges.push([i, j]);
      else if (vs[i].lit === -vs[j].lit) edges.push([i, j]);
    }
  }
  return { vs, edges };
}

/** Size of a maximum independent set, by simple branching on bitmasks (graphs here have at most 20 vertices). */
function maxIndependentSet(nVerts: number, edges: [number, number][]): { size: number; set: number[] } {
  const adj: number[] = new Array(nVerts).fill(0);
  for (const [a, b] of edges) {
    adj[a] |= 1 << b;
    adj[b] |= 1 << a;
  }
  let best = 0;
  let bestSet = 0;
  const rec = (cand: number, size: number, chosen: number) => {
    if (cand === 0) {
      if (size > best) {
        best = size;
        bestSet = chosen;
      }
      return;
    }
    let pop = 0;
    for (let c = cand; c; c &= c - 1) pop++;
    if (size + pop <= best) return;
    const v = 31 - Math.clz32(cand & -cand);
    rec(cand & ~(1 << v) & ~adj[v], size + 1, chosen | (1 << v));
    rec(cand & ~(1 << v), size, chosen);
  };
  rec((1 << nVerts) - 1, 0, 0);
  const set: number[] = [];
  for (let i = 0; i < nVerts; i++) if (bestSet & (1 << i)) set.push(i);
  return { size: best, set };
}

/** From an assignment, pick one true literal in each clause: that is an independent set of size m (when the assignment satisfies the formula). */
function setFromAssignment(f: Formula, g: Graph, assign: boolean[]): number[] {
  const out: number[] = [];
  f.forEach((c, ci) => {
    const v = g.vs.find((x) => x.clause === ci && litTrue(x.lit, assign));
    if (v) out.push(v.id);
  });
  return out;
}

/** END LOGIC */

/* ───────────── Shared bits ───────────── */

function fmtBig(v: number): string {
  if (v < 1e6) return Math.round(v).toLocaleString('en-US');
  const e = Math.floor(Math.log10(v));
  return `${(v / 10 ** e).toFixed(1)}×10^${e}`;
}

function fmtTime(seconds: number): string {
  if (seconds < 1e-3) return `${(seconds * 1e6).toFixed(1)} microseconds`;
  if (seconds < 1) return `${(seconds * 1e3).toFixed(1)} milliseconds`;
  if (seconds < 60) return `${seconds.toFixed(1)} seconds`;
  if (seconds < 3600) return `${(seconds / 60).toFixed(1)} minutes`;
  if (seconds < 86400) return `${(seconds / 3600).toFixed(1)} hours`;
  if (seconds < 3.156e7) return `${(seconds / 86400).toFixed(1)} days`;
  const y = seconds / 3.156e7;
  if (y < 1.38e10) return `${fmtBig(y)} years`;
  return `${fmtBig(y / 1.38e10)} times the age of the universe`;
}

/* ───────────── Tab 1: check vs find ───────────── */
function CheckView({ preset }: { preset: Preset }): ReactElement {
  const [n, setN] = useState(16);
  const [seed, setSeed] = useState(1);
  const [solvable, setSolvable] = useState(true);
  const [mask, setMask] = useState(0);
  const [search, setSearch] = useState<{ found: number; tried: number; ms: number } | null>(null);

  const inst = useMemo(() => makeSubsetSum(n, seed, solvable), [n, seed, solvable]);
  const chk = checkCertificate(inst.nums, mask, inst.target);
  const reset = () => {
    setMask(0);
    setSearch(null);
  };
  const run = () => {
    const t0 = performance.now();
    const r = bruteForceSubsetSum(inst.nums, inst.target);
    setSearch({ ...r, ms: performance.now() - t0 });
    if (r.found >= 0) setMask(r.found);
  };
  const showHidden = () => setMask(solvable ? inst.hidden : 0);

  // preset from a "see it" link: set up an instance, then (once it exists) check the planted subset or run the search
  const [act, setAct] = useState<{ n: number; kind: string } | null>(null);
  useEffect(() => {
    if (!preset || preset.tab !== 'check') return;
    if (preset.name === 'verify') { setN(16); setSolvable(true); setSearch(null); setMask(0); setAct({ n: preset.n, kind: 'verify' }); }
    if (preset.name === 'search') { setN(22); setSolvable(true); setSearch(null); setMask(0); setAct({ n: preset.n, kind: 'search' }); }
  }, [preset]);
  useEffect(() => {
    if (!act) return;
    if (act.kind === 'verify') showHidden();
    if (act.kind === 'search') run();
  }, [act]);

  return (
    <div>
      <Says
        see="A list of numbers and a target. You pick some numbers, and the page adds them up. A second box counts how many tries it takes to find a winning pick by brute force."
        tryThis="Press Reveal the planted subset: checking takes an instant. Then drag the slider up and press Search: finding takes far longer, and doubles with every extra number."
      />
      <div style={S.row} role="group" aria-label="Subset sum settings">
        <label style={S.lbl}>
          Numbers n = <span style={S.num}>{n}</span>
          <input
            type="range"
            min={6}
            max={22}
            step={1}
            value={n}
            aria-label="How many numbers"
            onChange={(e) => {
              setN(Number(e.target.value));
              reset();
            }}
          />
        </label>
        <button style={S.btn} onClick={() => { setSeed(seed + 1); reset(); }}>New instance</button>
        <label style={S.lbl}>
          <input type="checkbox" checked={solvable} onChange={(e) => { setSolvable(e.target.checked); reset(); }} /> a solution exists
        </label>
      </div>

      <p style={S.cap}>
        Subset sum: is there a set of these numbers that adds up to exactly the target <span style={S.num}>{inst.target.toLocaleString('en-US')}</span>?
        Click numbers to build a certificate (a proposed subset).
      </p>

      <div style={S.chips} role="group" aria-label="Numbers; click to include in the proposed subset">
        {inst.nums.map((v, i) => {
          const on = (mask & (1 << i)) !== 0;
          return (
            <button
              key={i}
              aria-pressed={on}
              onClick={() => {
                setMask(mask ^ (1 << i));
                setSearch(null);
              }}
              style={{ ...S.chip, ...(on ? S.chipOn : null) }}
            >
              {v.toLocaleString('en-US')}
            </button>
          );
        })}
      </div>

      <div style={S.cards}>
        <div style={S.card}>
          <div style={S.cardH}>Checking your subset</div>
          <div style={{ ...S.cardV, color: chk.ok ? GREEN : 'var(--text)' }}>{chk.ok ? 'correct' : 'not a solution'}</div>
          <div style={S.cardS}>
            sum = {chk.sum.toLocaleString('en-US')}; cost: {n} additions and one comparison. This is the &quot;in NP&quot; part: a certificate is checked in polynomial time.
          </div>
        </div>
        <div style={S.card}>
          <div style={S.cardH}>Finding one by brute force</div>
          <div style={S.cardV}>{search ? fmtBig(search.tried) : '?'}</div>
          <div style={S.cardS}>
            {search
              ? search.found >= 0
                ? `subsets tried before the first hit (of ${fmtBig(2 ** n)} possible), ${search.ms.toFixed(0)} ms in this browser`
                : `subsets tried: all ${fmtBig(2 ** n)}, none works, so the answer is "no" (${search.ms.toFixed(0)} ms)`
              : `up to 2^${n} = ${fmtBig(2 ** n)} subsets to try`}
          </div>
        </div>
      </div>

      <div style={S.row}>
        <button style={S.btn} onClick={run}>Search all subsets in order</button>
        <button style={S.btn} onClick={showHidden} disabled={!solvable}>Reveal the planted subset</button>
        <button style={S.btn} onClick={reset}>Clear</button>
      </div>

      <h4 style={S.h4}>How the search grows</h4>
      <table style={S.table}>
        <thead>
          <tr>
            <th style={S.th}>n</th>
            <th style={S.th}>check one subset</th>
            <th style={S.th}>subsets to try (worst case)</th>
            <th style={S.th}>at 10^9 per second</th>
          </tr>
        </thead>
        <tbody>
          {[20, 40, 60, 80, 100].map((k) => (
            <tr key={k}>
              <td style={S.td}>{k}</td>
              <td style={S.td}>{k} additions</td>
              <td style={{ ...S.td, fontFamily: MONO }}>{fmtBig(2 ** k)}</td>
              <td style={S.td}>{fmtTime(2 ** k / 1e9)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p style={S.cap}>
        Honest caveats. Brute force is not the best known method: splitting the numbers in two halves (Horowitz and Sahni, 1974) needs about 2^(n/2) steps, and with small numbers a dynamic program is fast. The numbers here are 7 to 9 digits long
        so the program does not help. No method is known that is polynomial in n for all inputs, and P vs NP asks whether that is a fact of nature or a failure of imagination.
        A &quot;no solution&quot; instance has no short certificate that we know of: you must rule out every subset. That is the coNP side, and NP = coNP is also open. The slider stops at 22 so the browser stays responsive.
      </p>
    </div>
  );
}

/* ───────────── Tab 2: a reduction you can watch ───────────── */

const PRESETS: { name: string; nv: number; f: Formula }[] = [
  { name: 'Satisfiable, 3 clauses', nv: 3, f: [[1, 2, 3], [-1, -2, 3], [1, -2, -3]] },
  { name: 'Satisfiable, 4 clauses', nv: 3, f: [[1, 2, -3], [-1, 2, 3], [1, -2, 3], [-1, -2, -3]] },
  { name: 'Unsatisfiable (x and y, all four sign patterns)', nv: 2, f: [[1, 2], [1, -2], [-1, 2], [-1, -2]] },
  { name: 'Unsatisfiable, 5 clauses', nv: 3, f: [[1, 2], [-1, 2], [1, -2], [-1, -2], [1, 3]] },
];

function litName(l: number): string {
  return `${l < 0 ? '¬' : ''}x${Math.abs(l)}`;
}

function ReduceView({ preset: req }: { preset: Preset }): ReactElement {
  const [pi, setPi] = useState(0);
  const preset = PRESETS[pi];
  const [assign, setAssign] = useState<boolean[]>([true, true, true]);
  const nv = preset.nv;

  // preset from a "see it" link: a satisfiable formula with a winning assignment, or an impossible one
  useEffect(() => {
    if (!req || req.tab !== 'reduce') return;
    if (req.name === 'sat') { setPi(0); setAssign(satisfiable(PRESETS[0].f, PRESETS[0].nv) ?? [true, true, true]); }
    if (req.name === 'unsat') { setPi(2); setAssign([true, true]); }
  }, [req]);
  const a = assign.slice(0, nv);
  while (a.length < nv) a.push(false);

  const g = useMemo(() => toIndependentSet(preset.f), [preset]);
  const sat = useMemo(() => satisfiable(preset.f, nv), [preset, nv]);
  const mis = useMemo(() => maxIndependentSet(g.vs.length, g.edges), [g]);
  const m = preset.f.length;
  const chosen = new Set(setFromAssignment(preset.f, g, a));
  const clauseOk = preset.f.map((c) => c.some((l) => litTrue(l, a)));
  const allOk = clauseOk.every(Boolean);

  // Layout: one column per clause, vertices stacked; width adapts.
  const colW = Math.min(150, 620 / m);
  const W = 40 + colW * m;
  const H = 230;
  const pos = (v: GVertex): [number, number] => {
    const inClause = preset.f[v.clause].length;
    const k = g.vs.filter((x) => x.clause === v.clause).findIndex((x) => x.id === v.id);
    return [30 + colW * v.clause + colW / 2, 40 + k * (150 / Math.max(1, inClause - 1))];
  };

  return (
    <div>
      <Says
        see="A yes-or-no puzzle about true and false switches, redrawn as a drawing of dots and lines. The same puzzle in a new costume."
        tryThis="Flip the switches until every clause turns green and watch the matching dots light up. Then pick an impossible formula: no switch setting ever works."
      />
      <div style={S.row} role="group" aria-label="Formula choice">
        <label style={S.lbl}>
          Formula
          <select
            value={pi}
            aria-label="Choose a formula"
            onChange={(e) => {
              const k = Number(e.target.value);
              setPi(k);
              setAssign(new Array(PRESETS[k].nv).fill(true));
            }}
            style={S.select}
          >
            {PRESETS.map((p, i) => (
              <option key={i} value={i}>{p.name}</option>
            ))}
          </select>
        </label>
      </div>
      <p style={{ ...S.cap, fontFamily: MONO, color: 'var(--text)' }}>
        {preset.f.map((c) => `(${c.map(litName).join(' ∨ ')})`).join(' ∧ ')}
      </p>

      <div style={S.row} role="group" aria-label="Truth assignment">
        {Array.from({ length: nv }, (_, i) => (
          <label key={i} style={S.lbl}>
            <input
              type="checkbox"
              checked={a[i]}
              onChange={(e) => {
                const next = a.slice();
                next[i] = e.target.checked;
                setAssign(next);
              }}
            />
            x{i + 1} = {a[i] ? 'true' : 'false'}
          </label>
        ))}
        <span style={{ fontSize: 14, color: allOk ? GREEN : AMBER }}>
          {allOk ? 'this assignment satisfies the formula' : `this assignment fails clause ${clauseOk.findIndex((x) => !x) + 1}`}
        </span>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} style={S.svg} role="img" aria-label="Graph built from the formula: a triangle or edge per clause, red edges between a literal and its negation">
        {g.edges.map(([i, j], k) => {
          const [x1, y1] = pos(g.vs[i]);
          const [x2, y2] = pos(g.vs[j]);
          const cross = g.vs[i].clause !== g.vs[j].clause;
          return <line key={k} x1={x1} y1={y1} x2={x2} y2={y2} stroke={cross ? PINK : GREY} strokeWidth={cross ? 1 : 1.5} opacity={cross ? 0.55 : 0.9} />;
        })}
        {preset.f.map((_, ci) => (
          <text key={ci} x={30 + colW * ci + colW / 2} y={18} textAnchor="middle" fontSize="12" fill="var(--muted)">clause {ci + 1}</text>
        ))}
        {g.vs.map((v) => {
          const [x, y] = pos(v);
          const inSet = chosen.has(v.id);
          return (
            <g key={v.id}>
              <circle cx={x} cy={y} r={16} fill={inSet ? GREEN : 'var(--bg-3)'} stroke={inSet ? GREEN : BLUE} strokeWidth="2" />
              <text x={x} y={y + 4} textAnchor="middle" fontSize="12" fontFamily={MONO} fill={inSet ? '#0e1116' : 'var(--text)'}>{litName(v.lit)}</text>
            </g>
          );
        })}
      </svg>

      <ul style={S.legend}>
        <li><span style={{ color: GREY }}>Grey edges</span> join literals in the same clause: you may pick at most one per clause.</li>
        <li><span style={{ color: PINK }}>Pink edges</span> join x and ¬x in different clauses: you cannot pick both.</li>
        <li><span style={{ color: GREEN }}>Green vertices</span> are your assignment turned into a pick of one true literal per clause. They are independent (no edge between them) exactly when the assignment satisfies the formula.</li>
      </ul>

      <div style={S.cards}>
        <div style={S.card}>
          <div style={S.cardH}>Solve the formula directly</div>
          <div style={{ ...S.cardV, color: sat ? GREEN : PINK }}>{sat ? 'satisfiable' : 'unsatisfiable'}</div>
          <div style={S.cardS}>tried all 2^{nv} = {2 ** nv} assignments</div>
        </div>
        <div style={S.card}>
          <div style={S.cardH}>Solve the graph instead</div>
          <div style={{ ...S.cardV, color: mis.size >= m ? GREEN : PINK }}>largest independent set = {mis.size}</div>
          <div style={S.cardS}>
            need {m} (one per clause): {mis.size >= m ? 'reached, so the formula is satisfiable' : 'not reached, so the formula is unsatisfiable'}
            {mis.size >= m ? `; one such set: ${mis.set.map((i) => litName(g.vs[i].lit)).join(', ')}` : ''}
          </div>
        </div>
      </div>
      <p style={S.cap}>
        Both answers always agree, which is the whole point of a reduction: a fast solver for Independent Set would be a fast solver for 3-SAT, and Cook and Levin showed SAT is
        the hardest problem in NP, so it would be a fast solver for everything in NP. The graph has 3m vertices and at most (3m)^2 edges, so building it costs polynomial time.
        The gadget was checked in Node against brute force on thousands of random small formulas.
      </p>
    </div>
  );
}

/* ───────────── Tab 3: the 2026 neighbourhood ───────────── */

interface MapNode {
  id: string;
  label: string;
  sub: string;
  x: number;
  y: number;
  color: string;
  detail: string;
  page?: string;
}

const NODES: MapNode[] = [
  { id: 'seth', label: 'SETH', sub: 'refuted 2026', x: 100, y: 50, color: GREEN, page: '/problems/eth',
    detail: 'The Strong Exponential Time Hypothesis: k-SAT needs about 2^n time as k grows. Anthropic\'s counting algorithm runs in 2^o(n) for every fixed k, so SETH is false too. Lean-verified by Anthropic, not peer reviewed.' },
  { id: 'eth', label: 'ETH', sub: 'refuted 2026', x: 100, y: 130, color: GREEN, page: '/problems/eth',
    detail: 'The Exponential Time Hypothesis: 3-SAT needs 2^(δn) time for some δ > 0. Refuted in October 2026 by Anthropic (Lean-verified) and OpenAI (manuscript plus a weaker Lean statement). The new running time is about 2^(n/√log n), which is still not polynomial.' },
  { id: 'setcover', label: 'Set Cover Conjecture', sub: 'refuted 2026', x: 100, y: 230, color: GREEN,
    detail: 'Koana, Kumabe and Nederlof (arXiv 2612.05927, 3 December 2026; abstract read) give subexponential algorithms for k-Set Cover and directed Hamiltonicity, refuting the Set Cover Conjecture of Cygan et al. They say the result follows from the ETH-refuting algorithms. A manuscript, not peer reviewed.' },
  { id: 'pnp', label: 'P vs NP', sub: 'open', x: 320, y: 130, color: PINK,
    detail: 'Is every problem whose solutions are quick to check also quick to solve? Open since 1971. ETH was a stronger assumption than P ≠ NP; refuting ETH does not prove P = NP, because 2^(n/√log n) is still superpolynomial in n.' },
  { id: 'p', label: 'P ⊆ NP', sub: 'known', x: 320, y: 40, color: BLUE,
    detail: 'Every problem solvable in polynomial time can be checked in polynomial time (ignore the certificate and solve it). The only known relation between the two classes; whether the inclusion is strict is the open question.' },
  { id: 'vpvnp', label: 'VP vs VNP', sub: 'separated 2026', x: 540, y: 130, color: GREEN, page: '/problems/vp-vnp',
    detail: 'Valiant\'s algebraic analogue (1979), about arithmetic circuits. Anthropic\'s Claude proved VP ≠ VNP over every field, Lean-verified, not human-checked. It says nothing about Boolean circuits or Turing machines, and no implication to P ≠ NP is known.' },
  { id: 'crypto', label: 'One-way functions', sub: 'needs P ≠ NP', x: 320, y: 230, color: AMBER,
    detail: 'Public-key cryptography needs more than P ≠ NP: it needs problems that are hard on average, such as factoring or lattice problems. Impagliazzo (1995) describes five possible worlds. P = NP would break most of it; P ≠ NP alone would not save it.' },
];

const EDGES: { from: string; to: string; label?: string; dashed?: boolean }[] = [
  { from: 'seth', to: 'eth', label: 'implies' },
  { from: 'eth', to: 'pnp', label: 'implies' },
  { from: 'eth', to: 'setcover', label: '2026 consequence' },
  { from: 'p', to: 'pnp', label: 'P ⊆ NP' },
  { from: 'pnp', to: 'crypto', label: 'needed for', dashed: true },
  { from: 'vpvnp', to: 'pnp', label: 'no known link', dashed: true },
];

function MapView({ preset }: { preset: Preset }): ReactElement {
  const [sel, setSel] = useState('pnp');

  // preset from a "see it" link: select one box of the map
  useEffect(() => {
    if (!preset || preset.tab !== 'map') return;
    if (preset.name && NODES.some((x) => x.id === preset.name)) setSel(preset.name);
  }, [preset]);
  const node = NODES.find((n) => n.id === sel) ?? NODES[0];
  const get = (id: string) => NODES.find((n) => n.id === id) as MapNode;
  return (
    <div>
      <Says
        see="A map of the big ideas around P versus NP. Green boxes were settled by 2026 claims, pink is still open, blue is old and sure, amber is context."
        tryThis="Click the ETH box, then the P vs NP box. The new results are close neighbours, but there is no arrow from them to the answer."
      />
      <svg viewBox="0 0 660 290" style={S.svg} role="img" aria-label="Map of the 2026 neighbourhood of P vs NP">
        <defs>
          <marker id="pnp-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="var(--muted)" />
          </marker>
        </defs>
        {EDGES.map((e, i) => {
          const a = get(e.from);
          const b = get(e.to);
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len = Math.hypot(dx, dy) || 1;
          const sx = a.x + (dx / len) * (Math.abs(dx) > Math.abs(dy) ? 77 : 22);
          const sy = a.y + (dy / len) * (Math.abs(dx) > Math.abs(dy) ? 22 : 24);
          const ex = b.x - (dx / len) * (Math.abs(dx) > Math.abs(dy) ? 77 : 22);
          const ey = b.y - (dy / len) * (Math.abs(dx) > Math.abs(dy) ? 22 : 24);
          const mx = (sx + ex) / 2;
          const my = (sy + ey) / 2;
          return (
            <g key={i}>
              <line x1={sx} y1={sy} x2={ex} y2={ey} stroke="var(--muted)" strokeWidth="1.5" strokeDasharray={e.dashed ? '5 4' : undefined} markerEnd="url(#pnp-arr)" />
              {e.label && (
                <text x={mx} y={my - 5} textAnchor="middle" fontSize="10" fill="var(--muted)">{e.label}</text>
              )}
            </g>
          );
        })}
        {NODES.map((n) => (
          <g key={n.id} onClick={() => setSel(n.id)} style={{ cursor: 'pointer' }} role="button" tabIndex={0} aria-label={`${n.label}, ${n.sub}`} onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') setSel(n.id); }}>
            <rect x={n.x - 75} y={n.y - 22} width={150} height={44} rx={9} fill="var(--bg-3)" stroke={n.color} strokeWidth={sel === n.id ? 3 : 1.5} />
            <text x={n.x} y={n.y - 3} textAnchor="middle" fontSize="12.5" fontWeight="600" fill="var(--text)">{n.label}</text>
            <text x={n.x} y={n.y + 13} textAnchor="middle" fontSize="10.5" fill={n.color}>{n.sub}</text>
          </g>
        ))}
      </svg>
      <div style={S.detail} role="status">
        <strong style={{ color: node.color }}>{node.label}</strong> <span style={{ color: 'var(--muted)' }}>({node.sub})</span>
        <p style={{ margin: '6px 0 0' }}>{node.detail}</p>
        {node.page && (
          <p style={{ margin: '6px 0 0' }}>
            <a href={url(node.page)}>Open the page on this site →</a>
          </p>
        )}
      </div>
      <p style={S.cap}>
        Green: settled by a 2026 claim (each with the caveats on its own page). Pink: still open. Blue: classical fact. Amber: context. None of the 2026 results is a proof or a disproof of P vs NP, and the map shows where the pressure is, not a path to the answer.
      </p>
    </div>
  );
}

/* ───────────── Container ───────────── */
export default function PvsNpViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('check');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['check', 'reduce', 'map'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['check', 'Check vs find'], ['reduce', 'A reduction you can watch'], ['map', 'The 2026 neighbourhood']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of P versus NP">
      <div role="tablist" style={S.tabs} aria-label="Views">
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'check' && <CheckView preset={preset} />}
        {mode === 'reduce' && <ReduceView preset={preset} />}
        {mode === 'map' && <MapView preset={preset} />}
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
  btn: { background: 'var(--bg-3)', color: 'var(--text)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer', fontSize: 14 },
  select: { background: 'var(--bg-3)', color: 'var(--text)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '5px 8px', fontSize: 14 },
  svg: { width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 },
  chips: { display: 'flex', flexWrap: 'wrap', gap: 6, margin: '8px 0 12px' },
  chip: { background: 'var(--bg-3)', color: 'var(--text)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 6, padding: '4px 8px', cursor: 'pointer', fontSize: 13, fontFamily: 'var(--mono)' },
  chipOn: { background: 'var(--accent)', color: '#0e1116', borderColor: 'var(--accent)' },
  cards: { display: 'flex', gap: 12, flexWrap: 'wrap', margin: '10px 0' },
  card: { flex: '1 1 240px', background: 'var(--bg-3)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '8px 12px' },
  cardH: { fontSize: 13, color: 'var(--muted)' },
  cardV: { fontSize: 22, fontFamily: 'var(--mono)', color: 'var(--text)' },
  cardS: { fontSize: 12.5, color: 'var(--muted)' },
  legend: { listStyle: 'none', padding: 0, margin: '10px 0 0', display: 'grid', gap: 4, fontSize: 14 },
  detail: { background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8, padding: '10px 14px', fontSize: 14, lineHeight: 1.5, marginTop: 10 },
  h4: { margin: '14px 0 6px', fontSize: 15 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13.5 },
  th: { textAlign: 'left', padding: '4px 8px', color: 'var(--muted)', borderBottomWidth: 1, borderBottomStyle: 'solid', borderBottomColor: 'var(--line)', fontWeight: 500 },
  td: { padding: '4px 8px', borderBottomWidth: 1, borderBottomStyle: 'solid', borderBottomColor: 'var(--line)' },
};
