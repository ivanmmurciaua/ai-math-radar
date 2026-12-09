import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'same' | 'growth' | 'circuit';

const MONO = 'var(--mono)';
const PINK = '#f472b6';
const AMBER = '#f59e0b';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';

/* ───────────── exact arithmetic helpers ───────────── */

/** All permutations of 0..n-1 with their sign (inversion parity). */
function permutations(n: number): { p: number[]; sign: 1 | -1 }[] {
  const out: { p: number[]; sign: 1 | -1 }[] = [];
  const used = new Array<boolean>(n).fill(false);
  const cur: number[] = [];
  const rec = () => {
    if (cur.length === n) {
      let inv = 0;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (cur[i] > cur[j]) inv++;
      out.push({ p: cur.slice(), sign: inv % 2 === 0 ? 1 : -1 });
      return;
    }
    for (let v = 0; v < n; v++) {
      if (used[v]) continue;
      used[v] = true;
      cur.push(v);
      rec();
      cur.pop();
      used[v] = false;
    }
  };
  rec();
  return out;
}

/** Determinant by fraction-free Gaussian elimination (Bareiss), exact with BigInt. */
function detBareiss(m: number[][]): bigint {
  const n = m.length;
  const a = m.map((r) => r.map((x) => BigInt(x)));
  let sign = 1n;
  let prev = 1n;
  for (let k = 0; k < n - 1; k++) {
    if (a[k][k] === 0n) {
      let s = -1;
      for (let i = k + 1; i < n; i++) if (a[i][k] !== 0n) { s = i; break; }
      if (s < 0) return 0n;
      [a[k], a[s]] = [a[s], a[k]];
      sign = -sign;
    }
    for (let i = k + 1; i < n; i++) {
      for (let j = k + 1; j < n; j++) {
        a[i][j] = (a[i][j] * a[k][k] - a[i][k] * a[k][j]) / prev;
      }
    }
    prev = a[k][k];
  }
  return sign * a[n - 1][n - 1];
}

/** Permanent by Ryser inclusion-exclusion (O(2^n n^2) as written; Gray-code order gives O(2^n n)). */
function permRyser(m: number[][]): number {
  const n = m.length;
  let total = 0;
  for (let mask = 1; mask < 1 << n; mask++) {
    let bits = 0;
    let prod = 1;
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = 0; j < n; j++) if (mask & (1 << j)) s += m[i][j];
      prod *= s;
    }
    for (let j = 0; j < n; j++) if (mask & (1 << j)) bits++;
    total += ((n - bits) % 2 === 0 ? 1 : -1) * prod;
  }
  return total;
}

/** Permanent by the definition, for cross-checking small cases. */
function permNaive(m: number[][]): number {
  const n = m.length;
  let total = 0;
  for (const { p } of permutations(n)) {
    let t = 1;
    for (let i = 0; i < n; i++) t *= m[i][p[i]];
    total += t;
  }
  return total;
}

function fact(n: number): number {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

/* ───────────── styles ───────────── */

const S: Record<string, CSSProperties> = {
  wrap: { border: '1px solid var(--line)', borderRadius: 'var(--radius)', background: 'var(--bg-2)', padding: '1rem', margin: '1.5rem 0' },
  tabs: { display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  tab: { padding: '6px 12px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--muted)', cursor: 'pointer', fontSize: 14, fontFamily: 'var(--sans)' },
  tabOn: { padding: '6px 12px', borderRadius: 8, border: '1px solid var(--accent)', background: 'var(--bg-3)', color: 'var(--accent)', cursor: 'pointer', fontSize: 14, fontFamily: 'var(--sans)' },
  row: { display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', margin: '8px 0' },
  lbl: { display: 'inline-flex', gap: 8, alignItems: 'center', fontSize: 14, color: 'var(--text)' },
  num: { fontFamily: MONO, color: 'var(--accent-2)' },
  btn: { padding: '5px 11px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg-3)', color: 'var(--text)', cursor: 'pointer', fontSize: 13, fontFamily: 'var(--sans)' },
  cell: { width: 48, padding: '4px 2px', textAlign: 'center', fontFamily: MONO, fontSize: 15, background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 6 },
  cap: { fontSize: 13, color: 'var(--muted)', lineHeight: 1.5, margin: '8px 0 0' },
  box: { border: '1px solid var(--line)', borderRadius: 8, background: 'var(--bg)', padding: '8px 12px', fontFamily: MONO, fontSize: 14, minWidth: 130 },
  table: { borderCollapse: 'collapse', fontFamily: MONO, fontSize: 12.5, width: '100%' },
  th: { textAlign: 'left', color: 'var(--muted)', fontWeight: 400, padding: '3px 8px', borderBottom: '1px solid var(--line)' },
  td: { padding: '3px 8px', borderBottom: '1px solid var(--line)' },
};

/* ───────────── tab 1: same formula, one sign ───────────── */

const DEFAULT_M = [
  [1, 2, 0, 3, 1, 2],
  [3, 1, 4, 0, 2, 1],
  [2, 0, 1, 1, 3, 0],
  [1, 3, 2, 1, 0, 2],
  [0, 1, 2, 3, 1, 1],
  [2, 2, 0, 1, 1, 3],
];

/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

function SameTab({ preset }: { preset: Preset }) {
  const [n, setN] = useState(3);
  const [mat, setMat] = useState<number[][]>(DEFAULT_M);

  // preset from a "see it" link: a small grid with its term table, or the biggest grid
  useEffect(() => {
    if (!preset || preset.tab !== 'same') return;
    if (preset.name === 'small') { setMat(DEFAULT_M); setN(3); }
    if (preset.name === 'big') { setMat(DEFAULT_M); setN(6); }
  }, [preset]);

  const m = useMemo(() => mat.slice(0, n).map((r) => r.slice(0, n)), [mat, n]);
  const det = useMemo(() => detBareiss(m), [m]);
  const perm = useMemo(() => permRyser(m), [m]);
  const permCheck = useMemo(() => (n <= 6 ? permNaive(m) : perm), [m, n, perm]);
  const terms = useMemo(() => {
    if (n > 4) return [];
    return permutations(n).map(({ p, sign }) => {
      let prod = 1;
      for (let i = 0; i < n; i++) prod *= m[i][p[i]];
      return { p, sign, prod };
    });
  }, [m, n]);

  const setCell = (i: number, j: number, raw: string) => {
    let v = parseInt(raw, 10);
    if (Number.isNaN(v)) v = 0;
    v = Math.max(-9, Math.min(9, v));
    setMat((old) => old.map((r, ri) => (ri === i ? r.map((x, ci) => (ci === j ? v : x)) : r)));
  };
  const randomize = () =>
    setMat(Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => Math.floor(Math.random() * 7) - 2)));
  const allOnes = () => setMat(Array.from({ length: 6 }, () => new Array<number>(6).fill(1)));

  const detOps = Math.round((n * n * n) / 3);
  const ryserOps = n * 2 ** n;

  return (
    <div>
      <Says
        see="A square grid of numbers you can edit, turned into one number in two ways. Both add up the same products. The determinant flips the sign of some, the permanent flips none."
        tryThis="Keep the grid small and read the table of terms to see the sign column. Then slide the size up to 6 and compare how many steps each method needs."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          Size n = <span style={S.num}>{n}</span>
          <input type="range" min={2} max={6} step={1} value={n} onChange={(e) => setN(parseInt(e.target.value, 10))} aria-label="Matrix size n" />
        </label>
        <button style={S.btn} onClick={randomize}>Random entries</button>
        <button style={S.btn} onClick={allOnes}>All ones</button>
      </div>

      <div role="group" aria-label={'Editable ' + n + ' by ' + n + ' integer matrix'} style={{ display: 'grid', gridTemplateColumns: 'repeat(' + n + ', 48px)', gap: 4, margin: '10px 0', justifyContent: 'start' }}>
        {m.map((row, i) =>
          row.map((v, j) => (
            <input
              key={i + '-' + j}
              type="number"
              min={-9}
              max={9}
              value={v}
              style={S.cell}
              aria-label={'Entry row ' + (i + 1) + ' column ' + (j + 1)}
              onChange={(e) => setCell(i, j, e.target.value)}
            />
          )),
        )}
      </div>

      <div style={S.row} aria-live="polite">
        <div style={S.box}>
          <div style={{ color: 'var(--muted)', fontSize: 12 }}>det (signs)</div>
          <div style={{ color: BLUE, fontSize: 20 }}>{det.toString()}</div>
        </div>
        <div style={S.box}>
          <div style={{ color: 'var(--muted)', fontSize: 12 }}>perm (no signs)</div>
          <div style={{ color: PINK, fontSize: 20 }}>{perm}</div>
        </div>
        {permCheck !== perm && <span style={{ color: AMBER }}>Ryser and the definition disagree</span>}
      </div>

      <p style={S.cap}>
        Both are a sum over all {n}! = {fact(n)} permutations σ of the product of the entries m[i, σ(i)]. The determinant multiplies each term by the sign of σ (+1 or −1). The permanent does not.
      </p>

      {n <= 4 ? (
        <div style={{ overflowX: 'auto', margin: '8px 0' }}>
          <table style={S.table}>
            <caption style={{ textAlign: 'left', color: 'var(--muted)', fontSize: 12, padding: '4px 8px' }}>The {fact(n)} terms</caption>
            <thead>
              <tr>
                <th style={S.th} scope="col">σ (column used by each row)</th>
                <th style={S.th} scope="col">product</th>
                <th style={S.th} scope="col">sign</th>
                <th style={S.th} scope="col">signed term</th>
              </tr>
            </thead>
            <tbody>
              {terms.map((t) => (
                <tr key={t.p.join('')}>
                  <td style={S.td}>({t.p.map((x) => x + 1).join(', ')})</td>
                  <td style={{ ...S.td, color: PINK }}>{t.prod}</td>
                  <td style={{ ...S.td, color: t.sign > 0 ? GREEN : AMBER }}>{t.sign > 0 ? '+' : '−'}</td>
                  <td style={{ ...S.td, color: BLUE }}>{t.sign * t.prod}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p style={S.cap}>The term-by-term table is shown for n ≤ 4 only: for n = {n} there are {fact(n)} terms.</p>
      )}

      <div style={S.row}>
        <div style={S.box}>
          <div style={{ color: 'var(--muted)', fontSize: 12 }}>det by Gaussian elimination, about n³/3 steps</div>
          <div style={{ color: BLUE }}>{detOps} for n = {n}</div>
        </div>
        <div style={S.box}>
          <div style={{ color: 'var(--muted)', fontSize: 12 }}>perm by Ryser, about n·2ⁿ steps (Gray-code order)</div>
          <div style={{ color: PINK }}>{ryserOps} for n = {n}</div>
        </div>
        <div style={S.box}>
          <div style={{ color: 'var(--muted)', fontSize: 12 }}>either one by the definition, n!·n steps</div>
          <div style={{ color: AMBER }}>{fact(n) * n}</div>
        </div>
      </div>
      <p style={S.cap}>
        Step counts are rough orders of magnitude, not exact operation counts. The values above are computed exactly: the determinant with integer-preserving elimination (Bareiss), the permanent with Ryser’s inclusion–exclusion formula. Elimination needs subtraction and division to cancel terms, and that cancellation is exactly what the signs make possible. With no signs the cancellation is gone, and no polynomial-size shortcut is known. The 2026 result says that, for circuits, none exists.
      </p>
    </div>
  );
}

/* ───────────── tab 2: growth ───────────── */

const LN10 = Math.LN10;

function GrowthTab({ preset }: { preset: Preset }) {
  const [c, setC] = useState(0.5);
  const [nSel, setNSel] = useState(64);

  // preset from a "see it" link: read the curves at the far right (big grid) or at a tiny size
  useEffect(() => {
    if (!preset || preset.tab !== 'growth') return;
    if (preset.name === 'big') { setC(0.5); setNSel(128); }
    if (preset.name === 'small') { setC(0.5); setNSel(8); }
  }, [preset]);

  const W = 560;
  const H = 300;
  const L = 52;
  const R = 12;
  const T = 14;
  const B = 34;
  const XMAX = 128;
  const YMAX = 120; // log10 of the value
  const px = (x: number) => L + ((x - 2) / (XMAX - 2)) * (W - L - R);
  const py = (y: number) => T + (1 - Math.min(Math.max(y, 0), YMAX) / YMAX) * (H - T - B);

  /** log10 of each curve at n (n at least 2). */
  const logPoly = (x: number) => 3 * Math.log10(x);
  const logExp = (x: number) => (x * Math.LN2 + Math.log(x)) / LN10;
  const logFact = (x: number) => {
    let s = 0;
    for (let i = 2; i <= x; i++) s += Math.log(i);
    return s / LN10;
  };
  const logQuasi = (x: number, cc: number) => {
    const lg = Math.log2(x);
    return (cc * Math.cbrt(lg) * Math.log(x)) / LN10;
  };

  const xs = useMemo(() => {
    const a: number[] = [];
    for (let x = 2; x <= XMAX; x += 1) a.push(x);
    return a;
  }, []);

  const path = (f: (x: number) => number) =>
    xs.map((x, i) => (i === 0 ? 'M' : 'L') + px(x).toFixed(1) + ' ' + py(f(x)).toFixed(1)).join(' ');

  const curves = [
    { name: 'n³ (determinant-like, polynomial)', color: GREEN, f: logPoly },
    { name: 'm^(c·(log₂ m)^(1/3)) (illustrative c)', color: PINK, f: (x: number) => logQuasi(x, c) },
    { name: '2ⁿ·n (Ryser upper bound)', color: BLUE, f: logExp },
    { name: 'n! (the definition)', color: AMBER, f: logFact },
  ];

  const yTicks = [0, 20, 40, 60, 80, 100, 120];
  const xTicks = [2, 32, 64, 96, 128];
  const fmt = (lg: number) => (lg < 6 ? Math.round(10 ** lg).toLocaleString('en-US') : '≈ 10^' + lg.toFixed(0));

  return (
    <div>
      <Says
        see="How many steps a recipe needs as the grid grows. Green is the determinant, a gentle rise. Blue and amber are the slow ways to get the permanent. Pink is the new lower limit."
        tryThis="Slide the size to the right and read the numbers. Green stays small while every recipe for the permanent explodes. Pink is the proved minimum: no short recipe can exist."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          Illustrative c = <span style={S.num}>{c.toFixed(2)}</span>
          <input type="range" min={0.1} max={1} step={0.05} value={c} onChange={(e) => setC(parseFloat(e.target.value))} aria-label="Illustrative constant c" />
        </label>
        <label style={S.lbl}>
          Size n = <span style={S.num}>{nSel}</span>
          <input type="range" min={2} max={XMAX} step={1} value={nSel} onChange={(e) => setNSel(parseInt(e.target.value, 10))} aria-label="Size n for the readout" />
        </label>
      </div>

      <svg viewBox={'0 0 ' + W + ' ' + H} style={{ width: '100%', maxWidth: 680, display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 }} role="img" aria-label="Log-scale chart of gate counts against size. The polynomial n cubed stays lowest, the pink quasi-polynomial curve rises above it but below the exponential 2 to the n times n and the factorial n!.">
        {yTicks.map((y) => (
          <g key={y}>
            <line x1={L} x2={W - R} y1={py(y)} y2={py(y)} stroke="var(--line)" strokeWidth={0.5} />
            <text x={L - 6} y={py(y) + 4} fontSize={10} textAnchor="end" fill="var(--muted)" fontFamily="monospace">{'10^' + y}</text>
          </g>
        ))}
        {xTicks.map((x) => (
          <text key={x} x={px(x)} y={H - 14} fontSize={10} textAnchor="middle" fill="var(--muted)" fontFamily="monospace">{x}</text>
        ))}
        <text x={(L + W - R) / 2} y={H - 2} fontSize={10} textAnchor="middle" fill="var(--muted)">n (or m)</text>
        {curves.map((cv) => (
          <path key={cv.name} d={path(cv.f)} fill="none" stroke={cv.color} strokeWidth={cv.color === PINK ? 2.4 : 1.8} />
        ))}
        <line x1={px(nSel)} x2={px(nSel)} y1={T} y2={H - B} stroke="var(--accent)" strokeWidth={1} strokeDasharray="3 3" />
      </svg>

      <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0', display: 'flex', flexWrap: 'wrap', gap: '4px 16px', fontSize: 13 }}>
        {curves.map((cv) => (
          <li key={cv.name} style={{ color: cv.color }}>
            <span aria-hidden="true">■ </span>
            {cv.name}: <span style={{ fontFamily: MONO }}>{fmt(cv.f(nSel))}</span>
          </li>
        ))}
      </ul>

      <p style={S.cap}>
        Vertical axis: base-10 logarithm of the count, so a straight rising line is exponential growth and a curve that bends down relative to it is slower. The pink curve is m^(c·(log₂ m)^(1/3)) = 2^(c·(log₂ m)^(4/3)). It beats every polynomial eventually (superpolynomial) but stays far below 2^m (subexponential). Anthropic proves that circuits for the permanent need more gates than this for all large m, for some constant c &gt; 0 that the theorem does not make explicit here. The slider value is only to show the shape: it is not the proven constant, and for small m the bound says nothing useful. The best known upper bound is exponential, so there is still a large gap between pink and blue.
      </p>
    </div>
  );
}

/* ───────────── tab 3: circuits ───────────── */

type GateKind = 'var' | 'const' | 'add' | 'mul';
interface Gate { id: string; kind: GateKind; ins: string[]; x: number; y: number; name: string; expr: string }

const VARS = ['a', 'b', 'c', 'd'] as const;

function buildCircuit(which: 'det' | 'perm'): { gates: Gate[]; out: string } {
  const gs: Gate[] = [
    { id: 'a', kind: 'var', ins: [], x: 60, y: 40, name: 'a', expr: 'a' },
    { id: 'b', kind: 'var', ins: [], x: 180, y: 40, name: 'b', expr: 'b' },
    { id: 'c', kind: 'var', ins: [], x: 300, y: 40, name: 'c', expr: 'c' },
    { id: 'd', kind: 'var', ins: [], x: 420, y: 40, name: 'd', expr: 'd' },
    { id: 'ad', kind: 'mul', ins: ['a', 'd'], x: 120, y: 120, name: '×', expr: 'a·d' },
    { id: 'bc', kind: 'mul', ins: ['b', 'c'], x: 360, y: 120, name: '×', expr: 'b·c' },
  ];
  if (which === 'perm') {
    gs.push({ id: 'out', kind: 'add', ins: ['ad', 'bc'], x: 240, y: 210, name: '+', expr: 'a·d + b·c' });
    return { gates: gs, out: 'out' };
  }
  gs.push({ id: 'm1', kind: 'const', ins: [], x: 500, y: 120, name: '−1', expr: '−1' });
  gs.push({ id: 'neg', kind: 'mul', ins: ['m1', 'bc'], x: 400, y: 200, name: '×', expr: '−b·c' });
  gs.push({ id: 'out', kind: 'add', ins: ['ad', 'neg'], x: 240, y: 270, name: '+', expr: 'a·d − b·c' });
  return { gates: gs, out: 'out' };
}

function CircuitTab({ preset }: { preset: Preset }) {
  const [which, setWhich] = useState<'det' | 'perm'>('det');
  const [vals, setVals] = useState<Record<string, number>>({ a: 2, b: 3, c: 1, d: 4 });
  const [sel, setSel] = useState<string>('out');

  // preset from a "see it" link: the determinant or the permanent circuit, output gate selected
  useEffect(() => {
    if (!preset || preset.tab !== 'circuit') return;
    if (preset.name === 'det' || preset.name === 'perm') { setWhich(preset.name); setSel('out'); }
  }, [preset]);

  const { gates } = useMemo(() => buildCircuit(which), [which]);
  const byId = useMemo(() => Object.fromEntries(gates.map((g) => [g.id, g])), [gates]);

  const value = useMemo(() => {
    const memo: Record<string, number> = {};
    const ev = (id: string): number => {
      if (id in memo) return memo[id];
      const g = byId[id];
      let r = 0;
      if (g.kind === 'var') r = vals[id] ?? 0;
      else if (g.kind === 'const') r = -1;
      else if (g.kind === 'add') r = ev(g.ins[0]) + ev(g.ins[1]);
      else r = ev(g.ins[0]) * ev(g.ins[1]);
      memo[id] = r;
      return r;
    };
    const o: Record<string, number> = {};
    for (const g of gates) o[g.id] = ev(g.id);
    return o;
  }, [gates, byId, vals]);

  const count = (k: GateKind) => gates.filter((g) => g.kind === k).length;
  const ops = count('add') + count('mul');
  const total = gates.length;
  const H = which === 'det' ? 310 : 250;
  const sg = byId[sel] ?? byId['out'];
  const color = (g: Gate) => (g.kind === 'var' || g.kind === 'const' ? 'var(--muted)' : g.kind === 'add' ? GREEN : AMBER);

  const onKey = (e: KeyboardEvent, id: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setSel(id);
    }
  };

  return (
    <div>
      <Says
        see="A recipe drawn as a diagram. Each circle adds or multiplies two earlier results, and the number of circles is the length of the recipe."
        tryThis="Switch between the determinant and the permanent and count the circles: at this tiny size they are about the same. The question is how that count grows."
      />
      <div style={S.row}>
        <button style={which === 'det' ? S.tabOn : S.tab} onClick={() => { setWhich('det'); setSel('out'); }} aria-pressed={which === 'det'}>2×2 determinant</button>
        <button style={which === 'perm' ? S.tabOn : S.tab} onClick={() => { setWhich('perm'); setSel('out'); }} aria-pressed={which === 'perm'}>2×2 permanent</button>
        {VARS.map((v) => (
          <label key={v} style={S.lbl}>
            {v} =
            <input
              type="number"
              min={-9}
              max={9}
              value={vals[v]}
              style={{ ...S.cell, width: 44 }}
              aria-label={'Value of ' + v}
              onChange={(e) => {
                const x = parseInt(e.target.value, 10);
                setVals((o) => ({ ...o, [v]: Number.isNaN(x) ? 0 : Math.max(-9, Math.min(9, x)) }));
              }}
            />
          </label>
        ))}
      </div>

      <svg viewBox={'0 0 560 ' + H} style={{ width: '100%', maxWidth: 640, display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 }} role="group" aria-label={'Arithmetic circuit for the 2 by 2 ' + (which === 'det' ? 'determinant' : 'permanent') + ' with ' + total + ' gates'}>
        {gates.flatMap((g) =>
          g.ins.map((i) => {
            const s = byId[i];
            const hot = sel === g.id;
            return <line key={i + '>' + g.id} x1={s.x} y1={s.y + 16} x2={g.x} y2={g.y - 16} stroke={hot ? 'var(--accent)' : 'var(--line)'} strokeWidth={hot ? 2 : 1.2} />;
          }),
        )}
        {gates.map((g) => {
          const on = sel === g.id;
          const isOut = g.id === 'out';
          return (
            <g key={g.id} tabIndex={0} role="button" aria-label={'Gate ' + g.expr + ' has value ' + value[g.id]} aria-pressed={on} onClick={() => setSel(g.id)} onKeyDown={(e) => onKey(e, g.id)} style={{ cursor: 'pointer' }}>
              <circle cx={g.x} cy={g.y} r={17} fill="var(--bg-3)" stroke={on ? 'var(--accent)' : color(g)} strokeWidth={on ? 2.5 : 1.5} />
              <text x={g.x} y={g.y + 5} textAnchor="middle" fontSize={g.kind === 'add' || g.kind === 'mul' ? 17 : 13} fill={color(g)} fontFamily="monospace">{g.name}</text>
              <text x={g.x + 22} y={g.y - 12} fontSize={11} fill={isOut ? GREEN : 'var(--muted)'} fontFamily="monospace">{value[g.id]}</text>
            </g>
          );
        })}
      </svg>

      <div style={S.row} aria-live="polite">
        <div style={S.box}>
          <div style={{ color: 'var(--muted)', fontSize: 12 }}>selected gate computes</div>
          <div style={{ color: 'var(--accent)' }}>{sg.expr} = {value[sg.id]}</div>
        </div>
        <div style={S.box}>
          <div style={{ color: 'var(--muted)', fontSize: 12 }}>operation gates (+, ×)</div>
          <div>{ops} <span style={{ color: 'var(--muted)' }}>({count('mul')} ×, {count('add')} +)</span></div>
        </div>
        <div style={S.box}>
          <div style={{ color: 'var(--muted)', fontSize: 12 }}>size, counting variables and constants</div>
          <div>{total} <span style={{ color: 'var(--muted)' }}>({count('var')} variables, {count('const')} constants)</span></div>
        </div>
      </div>

      <p style={S.cap}>
        A circuit is a recipe of additions and multiplications; its size is the number of gates. This page counts variables and constants as gates, the same convention as Anthropic’s Lean definition of <code>Computes</code>. Over a ring with only + and ×, a minus sign needs the constant −1 and one extra multiplication, so the determinant costs two gates more than the permanent here. At 2×2 the two are the same size up to that constant. The question is how the sizes grow with m: for the m×m determinant a polynomial in m is enough, for the m×m permanent the 2026 result says no polynomial is.
      </p>
    </div>
  );
}

/* ───────────── main ───────────── */

const TABS: { id: Mode; label: string }[] = [
  { id: 'same', label: 'Same formula, one sign' },
  { id: 'growth', label: 'Growth' },
  { id: 'circuit', label: 'Circuits' },
];

export default function VpVnpViz() {
  const [mode, setMode] = useState<Mode>('same');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['same', 'growth', 'circuit'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = TABS.findIndex((t) => t.id === mode);
    if (e.key === 'ArrowRight') setMode(TABS[(i + 1) % TABS.length].id);
    else if (e.key === 'ArrowLeft') setMode(TABS[(i + TABS.length - 1) % TABS.length].id);
  };

  return (
    <section style={{ ...S.wrap, ...frameStyle }} aria-label="Interactive: permanent versus determinant">
      <div style={S.tabs} role="tablist" aria-label="Visualization" onKeyDown={onKey}>
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            id={'vpvnp-tab-' + t.id}
            aria-selected={mode === t.id}
            aria-controls={'vpvnp-panel-' + t.id}
            tabIndex={mode === t.id ? 0 : -1}
            style={mode === t.id ? S.tabOn : S.tab}
            onClick={() => { setMode(t.id); setPreset(null); }}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={'vpvnp-panel-' + mode} aria-labelledby={'vpvnp-tab-' + mode}>
        {mode === 'same' && <SameTab preset={preset} />}
        {mode === 'growth' && <GrowthTab preset={preset} />}
        {mode === 'circuit' && <CircuitTab preset={preset} />}
      </div>
    </section>
  );
}
