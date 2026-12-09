import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'lip' | 'cost' | 'timeline';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const MONO = 'var(--mono)';
const AMBER = '#f59e0b';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';
const PINK = '#f472b6';

/* ───────────── Pure math (tested in Node, see the page report) ───────────── */
export type Vec = [number, number];
export type Basis = [Vec, Vec]; // two column vectors of an integer 2x2 matrix U with det = +-1

export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1];
export const det = (B: Basis): number => B[0][0] * B[1][1] - B[0][1] * B[1][0];
/** Gram matrix Q = U^T U as [[a.a, a.b],[a.b, b.b]]. */
export const gram = (B: Basis): [[number, number], [number, number]] => {
  const ab = dot(B[0], B[1]);
  return [[dot(B[0], B[0]), ab], [ab, dot(B[1], B[1])]];
};

/** One random unimodular move: shear (add m times one column to the other), swap, or sign flip. */
function randomMove(B: Basis, rng: () => number): Basis {
  const r = rng();
  if (r < 0.7) {
    const m = (rng() < 0.5 ? -1 : 1) * (1 + Math.floor(rng() * 2));
    return rng() < 0.5
      ? [B[0], [B[1][0] + m * B[0][0], B[1][1] + m * B[0][1]]]
      : [[B[0][0] + m * B[1][0], B[0][1] + m * B[1][1]], B[1]];
  }
  if (r < 0.85) return [B[1], B[0]];
  return [B[0], [-B[1][0], -B[1][1]]];
}

/** Scramble the identity basis with random unimodular moves until the entries are visibly large but fit the picture. */
export function scramble(rng: () => number, minMax = 4, maxMax = 9): Basis {
  for (let tries = 0; tries < 1000; tries++) {
    let B: Basis = [[1, 0], [0, 1]];
    for (let i = 0; i < 40; i++) {
      B = randomMove(B, rng);
      const mx = Math.max(Math.abs(B[0][0]), Math.abs(B[0][1]), Math.abs(B[1][0]), Math.abs(B[1][1]));
      if (mx > maxMax) break;
      if (mx >= minMax && i >= 4) return B;
    }
  }
  return [[3, 5], [2, 3]]; // det = 9 - 10 = -1, a fixed fallback
}

const same = (x: Basis, y: Basis): boolean => x[0][0] === y[0][0] && x[0][1] === y[0][1] && x[1][0] === y[1][0] && x[1][1] === y[1][1];

/** Full Lagrange-Gauss reduction, with the list of intermediate bases (first element is the input, last is reduced). */
export function gaussReduce(B: Basis): Basis[] {
  const path: Basis[] = [B];
  let [a, b] = B;
  for (let i = 0; i < 1000; i++) {
    if (dot(a, a) > dot(b, b)) [a, b] = [b, a]; // keep a the shorter vector
    const m = Math.round(dot(a, b) / dot(a, a)); // nearest integer multiple of a to subtract from b
    if (m === 0) {
      if (!same(path[path.length - 1], [a, b])) path.push([a, b]);
      return path;
    }
    b = [b[0] - m * a[0], b[1] - m * a[1]];
    path.push([a, b]);
  }
  return path;
}

/* ───────────── Tab 1: Lattice Isomorphism Problem in 2D ───────────── */
const fmt = (n: number): string => (n < 0 ? `−${-n}` : `${n}`);

function Mat({ rows }: { rows: [number, number][] }): ReactElement {
  return (
    <span style={{ display: 'inline-grid', gridTemplateColumns: 'auto auto', columnGap: 12, rowGap: 2, fontFamily: MONO, padding: '2px 8px', borderLeft: '2px solid var(--muted)', borderRight: '2px solid var(--muted)', textAlign: 'right' }}>
      {rows.map((r, i) => (
        <span key={i} style={{ display: 'contents' }}>
          <span>{fmt(r[0])}</span><span>{fmt(r[1])}</span>
        </span>
      ))}
    </span>
  );
}

function LipView({ preset }: { preset: Preset }): ReactElement {
  const [path, setPath] = useState<Basis[]>(() => gaussReduce([[3, 5], [2, 3]]));
  const [idx, setIdx] = useState(0);
  // presets from a "see it" link: the tilted rulers, or the neat square ones after reduction
  useEffect(() => {
    if (!preset || preset.tab !== 'lip') return;
    const fresh = gaussReduce([[3, 5], [2, 3]]);
    setPath(fresh);
    setIdx(preset.name === 'solved' ? fresh.length - 1 : 0);
  }, [preset]);
  const B = path[idx];
  const Q = gram(B);
  const done = idx === path.length - 1;
  const S = 17; // pixels per unit
  const C = 180;
  const px = (x: number) => C + x * S;
  const py = (y: number) => C - y * S;
  const pts: ReactElement[] = [];
  for (let x = -10; x <= 10; x++) for (let y = -10; y <= 10; y++) pts.push(<circle key={`${x},${y}`} cx={px(x)} cy={py(y)} r={1.8} fill="var(--muted)" opacity={0.55} />);
  const [a, b] = B;
  const poly = `${px(0)},${py(0)} ${px(a[0])},${py(a[1])} ${px(a[0] + b[0])},${py(a[1] + b[1])} ${px(b[0])},${py(b[1])}`;
  const arrow = (v: Vec, color: string, name: string): ReactElement => {
    const tx = px(v[0]);
    const ty = py(v[1]);
    const ang = Math.atan2(ty - py(0), tx - px(0));
    const h = 8;
    const p1 = `${tx - h * Math.cos(ang - 0.4)},${ty - h * Math.sin(ang - 0.4)}`;
    const p2 = `${tx - h * Math.cos(ang + 0.4)},${ty - h * Math.sin(ang + 0.4)}`;
    return (
      <g>
        <line x1={px(0)} y1={py(0)} x2={tx} y2={ty} stroke={color} strokeWidth={2.5} />
        <polygon points={`${tx},${ty} ${p1} ${p2}`} fill={color} />
        <text x={Math.min(Math.max(tx + 6, 6), 330)} y={Math.min(Math.max(ty - 6, 14), 354)} fill={color} fontSize={13} fontFamily={MONO}>{name}</text>
      </g>
    );
  };
  const scrambleNow = () => { setPath(gaussReduce(scramble(Math.random))); setIdx(0); };
  const lenSq = `|u1|² = ${Q[0][0]}, |u2|² = ${Q[1][1]}`;
  return (
    <div>
      <Says
        see="A grid of dots with two arrows from the middle. The arrows are 'rulers' that measure the grid. Tilted rulers look messy, neat square ones look simple, and both describe the same grid."
        tryThis="Press 'Reduce one step' again and again and watch the tilted rulers straighten into neat square ones. Then press 'Scramble' and try again."
      />
      <div style={S_.row}>
        <button style={S_.btn} onClick={scrambleNow}>Scramble the secret basis</button>
        <button style={S_.btn} onClick={() => setIdx(Math.min(idx + 1, path.length - 1))}>Reduce one step</button>
        <button style={S_.btn} onClick={() => setIdx(path.length - 1)}>Reduce all the way</button>
        <button style={S_.btn} onClick={() => setIdx(0)}>Back to the scrambled basis</button>
      </div>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <svg viewBox="0 0 360 360" style={{ flex: '1 1 320px', maxWidth: 380, background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 }} role="img" aria-label="The square lattice Z squared with two basis vectors drawn from the origin">
          {pts}
          <polygon points={poly} fill={AMBER} opacity={0.12} />
          {arrow(a, AMBER, 'u1')}
          {arrow(b, BLUE, 'u2')}
        </svg>
        <div style={{ flex: '1 1 280px', fontSize: 14, lineHeight: 1.55 }}>
          <div style={S_.hashBox}>
            <div>Secret key (columns u1, u2): <Mat rows={[[a[0], b[0]], [a[1], b[1]]]} /></div>
            <div>Public key Q = U<sup>T</sup>U: <Mat rows={[[Q[0][0], Q[0][1]], [Q[1][0], Q[1][1]]]} /></div>
            <div style={{ color: 'var(--muted)' }}>{lenSq}, det U = {fmt(det(B))}</div>
            <div style={{ color: done ? GREEN : AMBER }}>
              {done ? `Reduced after ${path.length - 1} steps: Q is the identity, the basis is orthonormal.` : `Step ${idx} of ${path.length - 1}: the basis is long and slanted.`}
            </div>
          </div>
          <p style={S_.cap}>
            The gray dots are the same square lattice in every picture. Only the basis changes, and scrambling just swaps u1, u2 for other integer combinations that still generate all the dots. An attacker never sees the arrows, only the four numbers of Q. Lagrange-Gauss reduction recovers an orthonormal basis (a secret key) from Q in a few steps because the dimension is 2. HAWK has the same structure in dimension 1024 or 2048 (rank 2n for n = 512 or 1024), where no such shortcut is known: that is the hard part.
          </p>
        </div>
      </div>
    </div>
  );
}

/* ───────────── Tab 2: block size to cost ───────────── */
interface ParamRow { name: string; n: number; betaSpec: number; betaAtk: number; coreSpec: number; coreAtk: number; gateSpec: number; gateAtk: number; totalSpec?: number; totalAtk?: number }
// Source: Straznickas and Weis, HAWK-n Key Recovery Reduces to SVP in Dimension n/2 + 1, Table 1 and Section 6.1.
// Core-SVP exponents there are 0.292*beta rounded to the nearest integer (checked below in coreBits).
const ROWS: ParamRow[] = [
  { name: 'HAWK-256 (challenge set)', n: 256, betaSpec: 211, betaAtk: 129, coreSpec: 62, coreAtk: 38, gateSpec: 74, gateAtk: 52 },
  { name: 'HAWK-512', n: 512, betaSpec: 452, betaAtk: 257, coreSpec: 132, coreAtk: 75, gateSpec: 141, gateAtk: 86, totalSpec: 150, totalAtk: 108 },
  { name: 'HAWK-1024', n: 1024, betaSpec: 940, betaAtk: 513, coreSpec: 274, coreAtk: 150, gateSpec: 278, gateAtk: 158, totalSpec: 288, totalAtk: 182 },
];
/** Core-SVP rule used in the paper: classical cost 2^(0.292 beta) (Becker, Ducas, Gama, Laarhoven 2016). */
export const coreBits = (beta: number): number => 0.292 * beta;

function CostView({ preset }: { preset: Preset }): ReactElement {
  const [beta, setBeta] = useState(452);
  const [metric, setMetric] = useState<'core' | 'total'>('core');
  // presets from a "see it" link: the size the designers counted on, the half-size problem the attack needs, or the whole bill
  useEffect(() => {
    if (!preset || preset.tab !== 'cost') return;
    setMetric(preset.name === 'total' ? 'total' : 'core');
    setBeta(preset.name === 'attack' ? 257 : 452);
  }, [preset]);
  const W = 420, H = 260, L = 44, R = 12, T = 12, Bm = 34;
  const bx = (b: number) => L + ((b - 100) / (1000 - 100)) * (W - L - R);
  const by = (v: number) => H - Bm - (v / 300) * (H - T - Bm);
  const curve = `M ${bx(100)} ${by(coreBits(100))} L ${bx(1000)} ${by(coreBits(1000))}`;
  const marks: ReactElement[] = [];
  ROWS.forEach((r) => {
    marks.push(<circle key={r.name + 's'} cx={bx(r.betaSpec)} cy={by(r.coreSpec)} r={5} fill={BLUE} />);
    marks.push(<circle key={r.name + 'a'} cx={bx(r.betaAtk)} cy={by(r.coreAtk)} r={5} fill={PINK} />);
  });
  return (
    <div>
      <Says
        see="A line that shows how much work grows as the puzzle gets bigger. Blue dots mark the puzzle size the designers counted on. Pink dots mark the much smaller one the attack needs."
        tryThis="Drag the size slider from the blue dot's value down to the pink one's. Notice how much the amount of work drops, even though the size only halves."
      />
      <div style={S_.row}>
        <button style={{ ...S_.btn, ...(metric === 'core' ? S_.btnOn : null) }} onClick={() => setMetric('core')}>One SVP call (core-SVP)</button>
        <button style={{ ...S_.btn, ...(metric === 'total' ? S_.btnOn : null) }} onClick={() => setMetric('total')}>Total key recovery (gates)</button>
      </div>
      {metric === 'core' ? (
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <svg viewBox={`0 0 ${W} ${H}`} style={{ flex: '1 1 340px', maxWidth: 460, background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 }} role="img" aria-label="Cost exponent 0.292 times block size, with the designers block sizes and the attack block sizes marked">
            {[0, 50, 100, 150, 200, 250, 300].map((v) => (
              <g key={v}>
                <line x1={L} x2={W - R} y1={by(v)} y2={by(v)} stroke="var(--line)" />
                <text x={L - 6} y={by(v) + 4} fill="var(--muted)" fontSize={11} textAnchor="end" fontFamily={MONO}>{v}</text>
              </g>
            ))}
            {[100, 300, 500, 700, 900].map((b) => (
              <text key={b} x={bx(b)} y={H - 16} fill="var(--muted)" fontSize={11} textAnchor="middle" fontFamily={MONO}>{b}</text>
            ))}
            <text x={(L + W - R) / 2} y={H - 3} fill="var(--muted)" fontSize={11} textAnchor="middle">block size (SVP dimension) beta</text>
            <text x={12} y={T + 6} fill="var(--muted)" fontSize={11}>bits</text>
            <path d={curve} stroke="var(--accent)" strokeWidth={2} fill="none" />
            {marks}
            <line x1={bx(beta)} x2={bx(beta)} y1={T} y2={H - Bm} stroke={AMBER} strokeDasharray="4 3" />
            <circle cx={bx(beta)} cy={by(coreBits(beta))} r={4} fill={AMBER} />
          </svg>
          <div style={{ flex: '1 1 260px', fontSize: 14 }}>
            <label style={S_.lbl}>beta = <span style={S_.num}>{beta}</span>
              <input type="range" min={100} max={1000} value={beta} onChange={(e) => setBeta(+e.target.value)} aria-label="Block size beta" />
            </label>
            <div style={{ margin: '8px 0' }}>Core-SVP cost 2<sup>0.292 &middot; {beta}</sup> = 2<sup><span style={S_.num}>{coreBits(beta).toFixed(1)}</span></sup></div>
            <table style={S_.table}>
              <thead><tr><th style={S_.th}>Set</th><th style={S_.th}>beta spec</th><th style={S_.th}>beta attack</th><th style={S_.th}>bits spec</th><th style={S_.th}>bits attack</th></tr></thead>
              <tbody>
                {ROWS.map((r) => (
                  <tr key={r.name}>
                    <td style={S_.td}>{r.name.replace(' (challenge set)', '*')}</td>
                    <td style={{ ...S_.td, color: BLUE }}>{r.betaSpec}</td>
                    <td style={{ ...S_.td, color: PINK }}>{r.betaAtk}</td>
                    <td style={{ ...S_.td, color: BLUE }}>{r.coreSpec}</td>
                    <td style={{ ...S_.td, color: PINK }}>{r.coreAtk}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p style={S_.cap}>Blue: the designers&apos; block sizes. Pink: the oracle dimension n/2 + 1 of the new attack. The bit counts are 0.292 times beta rounded to an integer, the conversion the attack paper uses. * HAWK-256 is a challenge parameter set.</p>
          </div>
        </div>
      ) : (
        <div>
          <table style={S_.table}>
            <thead><tr><th style={S_.th}>Set</th><th style={S_.th}>Specification (log2 gates)</th><th style={S_.th}>After the attack (log2 gates)</th><th style={S_.th}>Factor</th></tr></thead>
            <tbody>
              {ROWS.filter((r) => r.totalSpec !== undefined).map((r) => (
                <tr key={r.name}>
                  <td style={S_.td}>{r.name}</td>
                  <td style={{ ...S_.td, color: BLUE }}>2<sup>{r.totalSpec}</sup></td>
                  <td style={{ ...S_.td, color: PINK }}>2<sup>{r.totalAtk}</sup> (at most)</td>
                  <td style={S_.td}>2<sup>{(r.totalSpec as number) - (r.totalAtk as number)}</sup> cheaper</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ margin: '12px 0 0' }}>
            {ROWS.filter((r) => r.totalSpec !== undefined).map((r) => (
              <div key={r.name} style={{ margin: '8px 0' }}>
                <div style={{ fontSize: 13 }}>{r.name}</div>
                <div style={{ height: 12, background: 'var(--bg)', borderRadius: 3, overflow: 'hidden' }}><div style={{ height: '100%', width: `${((r.totalSpec as number) / 300) * 100}%`, background: BLUE }} /></div>
                <div style={{ height: 12, background: 'var(--bg)', borderRadius: 3, overflow: 'hidden', marginTop: 3 }}><div style={{ height: '100%', width: `${((r.totalAtk as number) / 300) * 100}%`, background: PINK }} /></div>
              </div>
            ))}
            <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>Bar length is the exponent out of 300 bits. Blue: specification. Pink: after the attack.</div>
          </div>
          <p style={S_.cap}>
            Both numbers use the gate-count model of Albrecht, Gheorghiu, Postlethwaite and Schanck, as in the HAWK specification. Even 2<sup>108</sup> gates is far beyond any computation anyone can run, so no HAWK-512 key was recovered at this cost. The scheme is called broken because the cost fell well below what its security level was meant to guarantee, not because someone computed it. For HAWK-256, a challenge set that was never meant to be secure, the authors did recover a secret key end to end in a few hours on one server.
          </p>
        </div>
      )}
    </div>
  );
}

/* ───────────── Tab 3: timeline ───────────── */
const EVENTS: { date: string; title: string; text: string }[] = [
  { date: '2022-09-05', title: 'Hawk paper on ePrint', text: 'Ducas, Postlethwaite, Pulles and van Woerden post "Hawk: Module LIP makes Lattice Signatures Fast, Compact and Simple" (ePrint 2022/1155).' },
  { date: '2023-06-01', title: 'Submitted to NIST', text: 'Hawk is submitted to NIST call for additional post-quantum signature schemes (date from hawk-sign.info).' },
  { date: '2024-10-24', title: 'Round 2', text: 'Hawk advances to round 2, the only lattice-based scheme among 14 (hawk-sign.info).' },
  { date: '2026-05-14', title: 'Round 3', text: 'Hawk is one of 9 schemes in round 3 (hawk-sign.info). The attack paper calls it the only lattice-based candidate to advance.' },
  { date: '2026-06', title: 'Attack shared with the designers', text: 'Anthropic says it shared the attack with the HAWK authors in June, before the public post.' },
  { date: '2026-07-28', title: 'Attack published', text: 'Straznickas and Weis (Anthropic) post "HAWK-n Key Recovery Reduces to SVP in Dimension n/2 + 1" and announce it on the NIST pqc-forum: HAWK-512 from 2^150 to 2^108 gates and HAWK-1024 from 2^288 to 2^182, in the AGPS20 model, and a real key recovery for the HAWK-256 challenge set.' },
  { date: '2026-07-29', title: 'Withdrawn by its designers', text: 'The designers withdraw Hawk from the NIST process. Their site now says: "Hawk is insecure and should not be used."' },
  { date: '2026-11-30', title: 'A quantum attack on the assumption (manuscript)', text: 'Jiang, Wang and Wang (Tsinghua) post ePrint 2026/3129, a quantum algorithm in quasi-polynomial time for the search version of the Z^n lattice isomorphism problem (abstract read).' },
];

function TimelineView({ preset }: { preset: Preset }): ReactElement {
  const [sel, setSel] = useState(EVENTS.length - 2);
  // presets from a "see it" link: the day the attack was published, or the day HAWK was withdrawn
  useEffect(() => {
    if (!preset || preset.tab !== 'timeline') return;
    const date = preset.name === 'withdrawn' ? '2026-07-29' : '2026-07-28';
    const i = EVENTS.findIndex((ev) => ev.date === date);
    if (i >= 0) setSel(i);
  }, [preset]);
  const e = EVENTS[sel];
  return (
    <div>
      <Says
        see="A list of dates, from the day HAWK was proposed to the day it was given up. Click a date to read what happened. The pink dates are the most recent."
        tryThis="Click the attack date and then the day after. Notice how little time passed between the attack being published and the designers pulling HAWK."
      />
      <ol style={{ listStyle: 'none', padding: 0, margin: '0 0 10px', display: 'grid', gap: 6 }}>
        {EVENTS.map((ev, i) => (
          <li key={ev.date}>
            <button onClick={() => setSel(i)} aria-pressed={sel === i} style={{ ...S_.rowBtn, outline: sel === i ? '2px solid var(--accent)' : 'none' }}>
              <span style={{ fontFamily: MONO, color: i >= EVENTS.length - 2 ? PINK : BLUE, marginRight: 10 }}>{ev.date}</span>
              {ev.title}
            </button>
          </li>
        ))}
      </ol>
      <div style={S_.detail} aria-live="polite" role="status">
        <div style={{ fontWeight: 600 }}>{e.date}: {e.title}</div>
        <div style={{ marginTop: 4 }}>{e.text}</div>
      </div>
      <p style={S_.cap}>From submission to withdrawal took about three years, and from the attack post to the withdrawal one day.</p>
    </div>
  );
}

/* ───────────── Container ───────────── */
export default function HawkViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('lip');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['lip', 'cost', 'timeline'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['lip', 'Lattice isomorphism in 2D'], ['cost', 'Block size and cost'], ['timeline', 'Timeline']];
  return (
    <section style={{ ...S_.box, ...frameStyle }} aria-label="Interactive visualization of HAWK signatures">
      <div role="tablist" style={S_.tabs} aria-label="Views">
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S_.tab, ...(mode === m ? S_.tabOn : null) }}>{l}</button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'lip' && <LipView preset={preset} />}
        {mode === 'cost' && <CostView preset={preset} />}
        {mode === 'timeline' && <TimelineView preset={preset} />}
      </div>
    </section>
  );
}

const S_: Record<string, CSSProperties> = {
  box: { width: '100%', maxWidth: 1000, margin: '1.5rem auto', padding: '1rem', background: 'var(--bg-2)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 'var(--radius)', boxSizing: 'border-box', color: 'var(--text)' },
  tabs: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 },
  tab: { background: 'var(--bg-3)', color: 'var(--muted)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 999, padding: '6px 14px', cursor: 'pointer', fontSize: 14 },
  tabOn: { color: '#0e1116', background: 'var(--accent)', borderColor: 'var(--accent)', fontWeight: 600 },
  row: { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 },
  lbl: { display: 'inline-flex', gap: 8, alignItems: 'center', fontSize: 14, color: 'var(--text)', flexWrap: 'wrap' },
  num: { color: 'var(--accent)', fontFamily: MONO },
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
  btn: { background: 'var(--bg-3)', color: 'var(--text)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer', fontSize: 14 },
  btnOn: { borderColor: 'var(--accent)', color: 'var(--accent)' },
  detail: { background: 'var(--bg)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '10px 14px', fontSize: 14, lineHeight: 1.5, marginTop: 10 },
  hashBox: { background: 'var(--bg)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '10px 14px', fontSize: 14, display: 'grid', gap: 8 },
  rowBtn: { width: '100%', textAlign: 'left', background: 'var(--bg-3)', color: 'var(--text)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '8px 12px', cursor: 'pointer', fontSize: 14, boxSizing: 'border-box' },
  table: { borderCollapse: 'collapse', fontSize: 13.5, width: '100%', margin: '8px 0' },
  th: { textAlign: 'left', color: 'var(--muted)', fontWeight: 500, padding: '4px 8px', borderBottomWidth: 1, borderBottomStyle: 'solid', borderBottomColor: 'var(--line)' },
  td: { padding: '4px 8px', fontFamily: MONO, borderBottomWidth: 1, borderBottomStyle: 'solid', borderBottomColor: 'var(--line)' },
};
