import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'lattice' | 'gap' | 'proved';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const MONO = 'var(--mono)';

/* BEGIN CORE
 * Two-dimensional lattice gauge theory with free boundary, so the plaquettes are independent and the
 * model is exactly solvable. Checked in a Node test (not part of the site): with weight exp(beta cos p)
 * for U(1) and exp(beta sigma) for Z2, the Metropolis average plaquette agrees with the exact values
 * I1(beta)/I0(beta) and tanh(beta), and the R x T Wilson loop with the exact value (plaquette)^(R*T). */
type Group = 'u1' | 'z2';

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

// Modified Bessel function of the first kind, integer order n, by its power series.
function besselI(n: number, x: number): number {
  const h = x / 2;
  let term = Math.pow(h, n);
  for (let k = 2; k <= n; k++) term /= k;
  let s = term;
  for (let k = 1; k < 200; k++) {
    term *= (h * h) / (k * (k + n));
    s += term;
    if (term < 1e-18 * s) break;
  }
  return s;
}

function exactPlaquette(group: Group, beta: number): number {
  return group === 'u1' ? besselI(1, beta) / besselI(0, beta) : Math.tanh(beta);
}

interface Sim {
  plaq: number;
  plaqErr: number;
  loops: Record<string, number>;
  cosField: number[];
}

// L x L plaquettes, free boundary. Links hx(i,j) and hy(i,j) carry angles (0 or pi for Z2).
function simulate(group: Group, beta: number, L: number, seed: number, burn: number, meas: number, maxLoop: number): Sim {
  const rnd = mulberry32(seed);
  const nx = L, ny = L + 1;
  const hx = new Float64Array(nx * ny); // hx(i,j) at [j*L + i], i<L, j<=L
  const hy = new Float64Array((L + 1) * L); // hy(i,j) at [j*(L+1) + i], i<=L, j<L
  const IX = (i: number, j: number) => j * L + i;
  const IY = (i: number, j: number) => j * (L + 1) + i;
  const plaq = (i: number, j: number) => hx[IX(i, j)] + hy[IY(i + 1, j)] - hx[IX(i, j + 1)] - hy[IY(i, j)];
  const delta = group === 'u1' ? Math.min(Math.PI, 2.2 / Math.sqrt(beta + 0.5)) : Math.PI;

  const tryLink = (arr: Float64Array, idx: number, p1: [number, number, number] | null, p2: [number, number, number] | null) => {
    // p = [i, j, sign]: the plaquette contains this link with that sign
    const d = group === 'u1' ? (rnd() * 2 - 1) * delta : Math.PI;
    let dS = 0;
    for (const p of [p1, p2]) {
      if (!p) continue;
      const a = plaq(p[0], p[1]);
      dS -= beta * (Math.cos(a + p[2] * d) - Math.cos(a));
    }
    if (dS <= 0 || rnd() < Math.exp(-dS)) arr[idx] += d;
  };

  const sweep = () => {
    for (let j = 0; j <= L; j++) {
      for (let i = 0; i < L; i++) {
        tryLink(hx, IX(i, j), j < L ? [i, j, 1] : null, j > 0 ? [i, j - 1, -1] : null);
      }
    }
    for (let j = 0; j < L; j++) {
      for (let i = 0; i <= L; i++) {
        tryLink(hy, IY(i, j), i > 0 ? [i - 1, j, 1] : null, i < L ? [i, j, -1] : null);
      }
    }
  };

  for (let s = 0; s < burn; s++) sweep();

  const sizes: [number, number][] = [];
  for (let R = 1; R <= maxLoop; R++) for (let T = R; T <= maxLoop; T++) sizes.push([R, T]);
  const loopSum: Record<string, number> = {};
  for (const [R, T] of sizes) loopSum[R + 'x' + T] = 0;
  let plaqSum = 0, plaqSq = 0;
  for (let s = 0; s < meas; s++) {
    sweep();
    let c = 0;
    for (let j = 0; j < L; j++) for (let i = 0; i < L; i++) c += Math.cos(plaq(i, j));
    c /= L * L;
    plaqSum += c;
    plaqSq += c * c;
    for (const [R, T] of sizes) {
      let acc = 0, cnt = 0;
      for (let j = 0; j + T <= L; j++) {
        for (let i = 0; i + R <= L; i++) {
          let th = 0;
          for (let a = 0; a < R; a++) th += hx[IX(i + a, j)] - hx[IX(i + a, j + T)];
          for (let b = 0; b < T; b++) th += hy[IY(i + R, j + b)] - hy[IY(i, j + b)];
          acc += Math.cos(th);
          cnt++;
        }
      }
      loopSum[R + 'x' + T] += acc / cnt;
    }
  }
  const mean = plaqSum / meas;
  const variance = Math.max(0, plaqSq / meas - mean * mean);
  const loops: Record<string, number> = {};
  for (const k of Object.keys(loopSum)) loops[k] = loopSum[k] / meas;
  const cosField: number[] = [];
  for (let j = 0; j < L; j++) for (let i = 0; i < L; i++) cosField.push(Math.cos(plaq(i, j)));
  return { plaq: mean, plaqErr: Math.sqrt(variance / meas), loops, cosField };
}
/* END CORE */

/* ───────────── Mode 1: 2D lattice gauge theory ───────────── */
function LatticeView({ preset }: { preset: Preset }) {
  const [group, setGroup] = useState<Group>('u1');
  const [beta, setBeta] = useState(1.0);
  const [L, setL] = useState(12);
  const [seed, setSeed] = useState(1);
  const MAXL = 4;

  // preset from a "see it" link: a cold lattice or a nearly frozen one, with a fresh random run
  useEffect(() => {
    if (!preset || preset.tab !== 'lattice') return;
    if (preset.name === 'hot') { setGroup('u1'); setBeta(0.3); setL(12); setSeed((x) => x + 1); }
    if (preset.name === 'frozen') { setGroup('u1'); setBeta(3.5); setL(12); setSeed((x) => x + 1); }
  }, [preset]);

  const sim = useMemo(() => simulate(group, beta, L, seed * 7919 + 13, 150, 300, MAXL), [group, beta, L, seed]);
  const exact = exactPlaquette(group, beta);
  const sigma = -Math.log(exact); // string tension in lattice units: W(R x T) = exp(-sigma R T)

  // lattice picture
  const GW = 300;
  const cell = GW / L;

  // chart: ln-scale W against area
  const CW = 420, CH = 300, ml = 52, mr = 14, mt = 14, mb = 40;
  const yMin = -4; // log10 W from 0 to -4
  const xA = (a: number) => ml + (a / (MAXL * MAXL)) * (CW - ml - mr);
  const yW = (w: number) => mt + (Math.log10(Math.max(w, 1e-12)) / yMin) * (CH - mt - mb);
  const pts = Object.keys(sim.loops).map((k) => {
    const [R, T] = k.split('x').map(Number);
    return { k, R, T, A: R * T, w: sim.loops[k] };
  });
  const exactLine: string[] = [];
  for (let a = 0; a <= MAXL * MAXL && Math.pow(exact, a) >= 1e-4; a += 0.5) exactLine.push(`${xA(a).toFixed(1)},${yW(Math.pow(exact, a)).toFixed(1)}`);

  const colour = (c: number) => {
    // cos(plaquette angle): 1 = flat (blue), -1 = frustrated (pink)
    const t = (1 - c) / 2;
    const r = Math.round(60 + 190 * t), g = Math.round(150 - 60 * t), b = Math.round(230 - 120 * t);
    return `rgb(${r},${g},${b})`;
  };

  return (
    <div>
      <Says
        see="A grid of squares standing in for space. Blue squares are calm, pink ones are twisted. The dots show how fast the chance of a big loop dies out as the loop grows."
        tryThis="Slide the coupling from low to high and watch the grid go from a messy pink mix to calm blue. The dots always fall in a straight line: strong pull between far-apart charges."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          Gauge group
          <select value={group} onChange={(e) => setGroup(e.target.value as Group)} aria-label="Gauge group" style={S.sel}>
            <option value="u1">U(1) (angles)</option>
            <option value="z2">Z2 (signs)</option>
          </select>
        </label>
        <label style={S.lbl}>
          Coupling β
          <input type="range" min={0.1} max={4} step={0.1} value={beta} onChange={(e) => setBeta(Number(e.target.value))} aria-label="Coupling beta" />
          <span style={S.num}>{beta.toFixed(1)}</span>
        </label>
        <label style={S.lbl}>
          Lattice L
          <select value={L} onChange={(e) => setL(Number(e.target.value))} aria-label="Lattice size" style={S.sel}>
            {[8, 12, 16].map((v) => <option key={v} value={v}>{v} × {v}</option>)}
          </select>
        </label>
        <button style={S.btn} onClick={() => setSeed((s) => s + 1)}>New random run</button>
      </div>

      <div style={S.stats}>
        <span>average plaquette (simulation): <b style={S.num}>{sim.plaq.toFixed(3)}</b> ± {sim.plaqErr.toFixed(3)}</span>
        <span>exact: <b style={S.num}>{exact.toFixed(3)}</b> ({group === 'u1' ? 'I₁(β)/I₀(β)' : 'tanh β'})</span>
        <span>string tension σ = −ln(plaquette): <b style={S.num}>{sigma.toFixed(3)}</b></span>
      </div>

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div>
          <svg viewBox={`0 0 ${GW} ${GW}`} width={GW} height={GW} role="img" aria-label="Plaquette values on the lattice at the end of the run" style={{ maxWidth: '100%', height: 'auto' }}>
            {sim.cosField.map((c, idx) => (
              <rect key={idx} x={(idx % L) * cell} y={GW - (Math.floor(idx / L) + 1) * cell} width={cell - 0.6} height={cell - 0.6} fill={colour(c)} />
            ))}
          </svg>
          <p style={{ ...S.cap, width: GW, maxWidth: '100%' }}>
            Each square is one plaquette at the end of the run. Blue: the field is almost flat there. Pink: the plaquette is frustrated. Small β is a hot, disordered lattice; large β freezes it.
          </p>
        </div>
        <div>
          <svg viewBox={`0 0 ${CW} ${CH}`} width={CW} height={CH} role="img" aria-label="Wilson loop average against enclosed area, log scale" style={{ maxWidth: '100%', height: 'auto' }}>
            {[0, -1, -2, -3, -4].map((e) => (
              <g key={e}>
                <line x1={ml} x2={CW - mr} y1={yW(Math.pow(10, e))} y2={yW(Math.pow(10, e))} stroke="var(--line)" strokeWidth={1} />
                <text x={ml - 6} y={yW(Math.pow(10, e)) + 4} textAnchor="end" fill="var(--muted)" fontSize={11} fontFamily={MONO}>{e === 0 ? '1' : `1e${e}`}</text>
              </g>
            ))}
            {[0, 4, 8, 12, 16].map((a) => (
              <g key={a}>
                <text x={xA(a)} y={CH - mb + 16} textAnchor="middle" fill="var(--muted)" fontSize={11} fontFamily={MONO}>{a}</text>
              </g>
            ))}
            <text x={(ml + CW - mr) / 2} y={CH - 6} textAnchor="middle" fill="var(--muted)" fontSize={12}>area R·T of the loop (plaquettes)</text>
            <text x={14} y={mt + 10} fill="var(--muted)" fontSize={12}>W(R×T)</text>
            <polyline points={exactLine.join(' ')} fill="none" stroke="var(--accent-2)" strokeWidth={1.6} strokeDasharray="5 4" />
            {pts.filter((p) => p.w > 1e-4).map((p) => (
              <circle key={p.k} cx={xA(p.A)} cy={yW(p.w)} r={4.5} fill="var(--accent)" fillOpacity={0.85}>
                <title>{`${p.R}×${p.T} loop: W = ${p.w.toFixed(4)}, exact ${Math.pow(exact, p.A).toFixed(4)}`}</title>
              </circle>
            ))}
          </svg>
          <p style={{ ...S.cap, width: CW, maxWidth: '100%' }}>
            Dots: measured Wilson loops from the simulation (those below 1e-4 are lost in the noise and not drawn). Dashed line: exact value exp(−σ·area). On a log scale it is a straight line, which is the area law.
          </p>
        </div>
      </div>

      <p style={S.cap}>
        In two dimensions with free boundary the plaquettes are independent, so the model is exactly solvable and a Wilson loop is just (plaquette)^area. That means the area law holds at every β here: there is always confinement, and no real 2D test of the hard question. In four dimensions the loops of U(1) at weak coupling follow a perimeter law instead (free photons), while for SU(3) the simulations and the confinement picture say area law at all couplings; no one has proved it. The Metropolis code is checked against the exact I₁(β)/I₀(β) and tanh β in a Node test.
      </p>
    </div>
  );
}

/* ───────────── Mode 2: what a mass gap means ───────────── */
function GapView({ preset }: { preset: Preset }) {
  const [gap, setGap] = useState(0.8);
  const [logY, setLogY] = useState(true);

  // preset from a "see it" link: a big floor (fast fade) or almost none (slow fade)
  useEffect(() => {
    if (!preset || preset.tab !== 'gap') return;
    if (preset.name === 'big') { setGap(2.5); setLogY(true); }
    if (preset.name === 'tiny') { setGap(0.2); setLogY(true); }
  }, [preset]);
  const W = 640, H = 300, ml = 52, mr = 16, mt = 14, mb = 40;
  const tMax = 10;
  const xT = (t: number) => ml + (t / tMax) * (W - ml - mr);
  const yC = (c: number) => {
    if (logY) return mt + (Math.log10(Math.max(c, 1e-6)) / -4) * (H - mt - mb);
    return mt + (1 - c) * (H - mt - mb);
  };
  const expo: string[] = [], power: string[] = [];
  for (let t = 0; t <= tMax + 1e-9; t += 0.1) {
    const e = Math.exp(-gap * t);
    const p = 1 / ((1 + t) * (1 + t));
    expo.push(`${xT(t).toFixed(1)},${yC(e).toFixed(1)}`);
    power.push(`${xT(t).toFixed(1)},${yC(p).toFixed(1)}`);
  }
  const t99 = Math.log(100) / gap;
  const ticksLog = [0, -1, -2, -3, -4];
  const ticksLin = [0, 0.25, 0.5, 0.75, 1];
  return (
    <div>
      <Says
        see="How much two measurements far apart still feel each other. The yellow line has an energy floor and fades fast. The pink line has no floor and fades very slowly."
        tryThis="Drag the floor from small to large: the yellow line dives faster. With a tiny floor it hardly drops. The prize asks us to prove a real floor exists."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          Mass gap Δ (in units of 1/a)
          <input type="range" min={0.2} max={3} step={0.1} value={gap} onChange={(e) => setGap(Number(e.target.value))} aria-label="Mass gap" />
          <span style={S.num}>{gap.toFixed(1)}</span>
        </label>
        <label style={S.lbl}>
          <input type="checkbox" checked={logY} onChange={(e) => setLogY(e.target.checked)} /> log scale
        </label>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Correlation between two points at time separation t, with and without a mass gap" style={{ maxHeight: 340 }}>
        {(logY ? ticksLog : ticksLin).map((v) => {
          const val = logY ? Math.pow(10, v) : v;
          return (
            <g key={v}>
              <line x1={ml} x2={W - mr} y1={yC(val)} y2={yC(val)} stroke="var(--line)" strokeWidth={1} />
              <text x={ml - 6} y={yC(val) + 4} textAnchor="end" fill="var(--muted)" fontSize={11} fontFamily={MONO}>{logY ? (v === 0 ? '1' : `1e${v}`) : v}</text>
            </g>
          );
        })}
        {[0, 2, 4, 6, 8, 10].map((t) => (
          <text key={t} x={xT(t)} y={H - mb + 16} textAnchor="middle" fill="var(--muted)" fontSize={11} fontFamily={MONO}>{t}</text>
        ))}
        <text x={(ml + W - mr) / 2} y={H - 6} textAnchor="middle" fill="var(--muted)" fontSize={12}>separation t between the two measurements</text>
        <text x={14} y={mt + 10} fill="var(--muted)" fontSize={12}>correlation</text>
        <polyline points={power.join(' ')} fill="none" stroke="#f472b6" strokeWidth={2} />
        <polyline points={expo.join(' ')} fill="none" stroke="var(--accent)" strokeWidth={2.4} />
        <line x1={xT(Math.min(t99, tMax))} x2={xT(Math.min(t99, tMax))} y1={mt} y2={H - mb} stroke="var(--accent)" strokeDasharray="3 4" strokeOpacity={0.6} />
        <text x={W - mr - 6} y={mt + 14} textAnchor="end" fill="var(--accent)" fontSize={12}>with gap: e^(−Δ t)</text>
        <text x={W - mr - 6} y={mt + 30} textAnchor="end" fill="#f472b6" fontSize={12}>massless: power law, here 1/(1+t)²</text>
      </svg>
      <div style={S.stats}>
        <span>correlation length ξ = 1/Δ: <b style={S.num}>{(1 / gap).toFixed(2)}</b></span>
        <span>drops below 1% after t ≈ <b style={S.num}>{t99.toFixed(1)}</b> (dashed line)</span>
      </div>
      <p style={S.cap}>
        A mass gap Δ means every excitation of the vacuum costs at least energy Δ, and then correlations between distant measurements fall like e^(−Δ·distance), up to constants. A massless particle gives only a power law, which is far slower, and the classical Yang–Mills waves are massless. Clay asks for a theory in which this exponential decay holds in four dimensions. The power law drawn is a schematic shape, not a computed Yang–Mills correlator.
      </p>
    </div>
  );
}

/* ───────────── Mode 3: what is proved ───────────── */
type Cls = 'known' | 'y2026' | 'open';
interface Cell { cls: Cls; short: string; detail: string }

const COLS = ['Lattice, strong coupling', 'Lattice, weak or intermediate', 'Continuum limit built', 'Continuum mass gap'];
const ROWS: { name: string; cells: Cell[] }[] = [
  {
    name: '2D O(3) sigma model (toy)',
    cells: [
      { cls: 'known', short: 'known', detail: "High-temperature expansion: the standard small-coupling-of-the-spins regime, with exponential decay of correlations. Textbook-level, not a 2026 result." },
      { cls: 'y2026', short: '2026 claim, Lean (finite volume)', detail: "openai/math family 215: exponential spin-correlation decay for 2D O(n), n at least 3, at every positive temperature. The Lean statement is for finite free-boundary square lattices with constants uniform in the size; the infinite-volume limit is not in Lean. Unchecked by referees." },
      { cls: 'y2026', short: '2026 claim, manuscript', detail: "OpenAI manuscript of 4 October 2026: a canonical continuum limit of the 2D O(3) model satisfying the Osterwalder–Schrader axioms, non-Gaussian. Manuscript only; not in Lean." },
      { cls: 'y2026', short: '2026 claim, manuscript', detail: "Same manuscript: unique vacuum and a positive Hamiltonian gap. A companion paper claims an isolated particle pole. Not in Lean. This is a 2D toy model, not Yang–Mills." },
    ],
  },
  {
    name: '3D Yang–Mills',
    cells: [
      { cls: 'known', short: 'known', detail: "Mass gap on the lattice at small β (strong coupling): stated in the abstract of Shen, arXiv 2611.39042, as the only regime proven in dimension 3 and higher." },
      { cls: 'y2026', short: '2026: semi-strong, anisotropic', detail: "Shen (arXiv 2611.39042, abstract read): in an anisotropic model the mass gap holds for any β12 and small β13, β23 in 3D. Beyond strong coupling, but still a lattice result with a special coupling pattern." },
      { cls: 'open', short: 'open', detail: "Balaban proved ultraviolet stability of 3D lattice pure gauge theory on a torus in 1985, a major step but not a continuum construction. A 2022 review (Chevyrev, arXiv 2202.13359) says the 3D Yang–Mills measure is still not constructed, even on T³." },
      { cls: 'open', short: 'open', detail: "Needs the continuum theory first, and a gap uniform in the volume." },
    ],
  },
  {
    name: '4D Yang–Mills (the Clay problem)',
    cells: [
      { cls: 'known', short: 'known', detail: "Same as 3D: the lattice mass gap at strong coupling is the known regime (Shen's abstract). Far from the weak coupling that the continuum limit needs." },
      { cls: 'y2026', short: '2026: R²×T² with flux, SU(2)', detail: "Misumi (arXiv 2612.00849, abstract read): glueball bound state and mass gap at weak coupling, on R²×T² with 't Hooft flux and a fixed number N of sites in the two compact directions. Not a four-dimensional lattice, and no limit in N or in the lattice spacing." },
      { cls: 'y2026', short: '2026: built, Lean (no uniqueness)', detail: "OpenAI's Lean construction (code submitted 28 October 2026, released by the Yang–Mills group chaired by David Gross with a validation on 10 November 2026): a scaling limit of 4D Wilson lattice gauge theory for any simple compact gauge group, with each pure phase satisfying the Osterwalder–Schrader axioms and, by reconstruction, a QFT satisfying the formalisation's Wightman axioms. The infinite-volume limit is only subsequential and is not proved unique. The group judges it Yang–Mills by its existence criterion, not a full solution of the Clay problem." },
      { cls: 'open', short: 'open', detail: "The mass gap Δ greater than 0, the other half of the Millennium problem. The Yang–Mills group's validation says the 2026 construction provides no evidence for or against a mass gap." },
    ],
  },
];

const CLS_STYLE: Record<Cls, { bg: string; fg: string; label: string }> = {
  known: { bg: 'rgba(110,200,140,0.22)', fg: '#7be0a0', label: 'known' },
  y2026: { bg: 'rgba(124,196,255,0.22)', fg: '#7cc4ff', label: '2026 (new, unchecked or partial)' },
  open: { bg: 'rgba(244,114,182,0.18)', fg: '#f472b6', label: 'open' },
};

function ProvedView({ preset }: { preset: Preset }) {
  const [sel, setSel] = useState<[number, number]>([2, 1]);

  // preset from a "see it" link: select one cell of the table
  useEffect(() => {
    if (!preset || preset.tab !== 'proved') return;
    if (preset.name === 'toy') setSel([0, 3]);
    if (preset.name === 'four-d') setSel([2, 3]);
    if (preset.name === 'lattice-gap') setSel([2, 0]);
  }, [preset]);
  const cell = ROWS[sel[0]].cells[sel[1]];
  return (
    <div>
      <Says
        see="A table of what mathematicians have proved. Green is proved long ago, blue is new in 2026 and not fully checked, pink is still open. Rows go from a toy model to real space."
        tryThis="Click the toy model's last cell, then the bottom-right cell. The toy model has a claimed mass gap; in four dimensions the theory was built in 2026, but its mass gap is still open."
      />
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'separate', borderSpacing: 4, width: '100%', fontSize: 13 }}>
          <thead>
            <tr>
              <th style={S.th}></th>
              {COLS.map((c) => <th key={c} style={S.th}>{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r, ri) => (
              <tr key={r.name}>
                <th style={{ ...S.th, textAlign: 'left' }}>{r.name}</th>
                {r.cells.map((c, ci) => {
                  const st = CLS_STYLE[c.cls];
                  const on = sel[0] === ri && sel[1] === ci;
                  return (
                    <td key={ci} style={{ padding: 0 }}>
                      <button
                        onClick={() => setSel([ri, ci])}
                        aria-pressed={on}
                        style={{ width: '100%', minHeight: 54, background: st.bg, color: st.fg, borderWidth: 2, borderStyle: 'solid', borderColor: on ? st.fg : 'transparent', borderRadius: 8, cursor: 'pointer', padding: '6px 8px', fontSize: 12.5 }}
                      >
                        {c.short}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', margin: '8px 0', fontSize: 13 }}>
        {(Object.keys(CLS_STYLE) as Cls[]).map((k) => (
          <span key={k} style={{ color: CLS_STYLE[k].fg }}>■ {CLS_STYLE[k].label}</span>
        ))}
      </div>
      <p style={{ ...S.cap, color: 'var(--text)' }}>
        <b>{ROWS[sel[0]].name}, {COLS[sel[1]].toLowerCase()}.</b> {cell.detail}
      </p>
      <p style={S.cap}>
        Everything in blue is a 2026 item. The one continuum four-dimensional result is OpenAI's Lean construction of the theory (existence, with a non-unique infinite-volume limit and no mass gap). For the O(3) toy model only the finite-volume decay statement is machine-checked.
      </p>
    </div>
  );
}

/* ───────────── shell ───────────── */
export default function YangMillsViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('lattice');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['lattice', 'gap', 'proved'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['lattice', '2D lattice gauge theory'], ['gap', 'What a mass gap means'], ['proved', 'What is proved']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of Yang–Mills theory and the mass gap">
      <div role="tablist" style={S.tabs}>
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'lattice' && <LatticeView preset={preset} />}
        {mode === 'gap' && <GapView preset={preset} />}
        {mode === 'proved' && <ProvedView preset={preset} />}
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
  sel: { background: 'var(--bg-3)', color: 'var(--text)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 6, padding: '3px 6px' },
  btn: { background: 'var(--bg-3)', color: 'var(--text)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 6, padding: '5px 12px', cursor: 'pointer', fontSize: 13 },
  stats: { display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 14, color: 'var(--muted)', margin: '8px 0' },
  num: { color: 'var(--accent)', fontFamily: 'var(--mono)' },
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
  th: { color: 'var(--muted)', fontSize: 12.5, fontWeight: 600, padding: '4px 6px', textAlign: 'center' },
};
