import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'search' | 'powerful' | 'ladder';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const PINK = '#f472b6';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';
const AMBER = '#fbbf24';

/* ───────────── shared number helpers ───────────── */

const gcd = (a: number, b: number): number => {
  while (b) [a, b] = [b, a % b];
  return a;
};

function smallestPrime(n: number): number {
  if (n % 2 === 0) return 2;
  for (let p = 3; p * p <= n; p += 2) if (n % p === 0) return p;
  return n;
}

/** Prime factorization of a small positive integer, as [prime, exponent] pairs. */
function factor(n: number): [number, number][] {
  const out: [number, number][] = [];
  let m = n;
  for (let p = 2; p * p <= m; p++) {
    if (m % p !== 0) continue;
    let e = 0;
    while (m % p === 0) { m /= p; e++; }
    out.push([p, e]);
  }
  if (m > 1) out.push([m, 1]);
  return out;
}

const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
const sup = (n: number) => String(n).split('').map((c) => SUP[c] ?? c).join('');
const factorText = (n: number) => (n === 1 ? '1' : factor(n).map(([p, e]) => (e === 1 ? `${p}` : `${p}${sup(e)}`)).join('·'));

/* ───────────── Tab 1: search for x^i + y^j = z^k ───────────── */

// A perfect power b^e. Base 1 is stored once with e = 0, meaning "1 to any power":
// 1^n is the same number for every n, so it counts as an exponent as large as needed.
interface Pow { b: number; e: number; v: bigint }
interface Sol { A: Pow; B: Pow; C: Pow; g: number }

function powers(N: number, E: number, minE: number): Pow[] {
  const out: Pow[] = [{ b: 1, e: 0, v: BigInt(1) }];
  for (let b = 2; b <= N; b++) {
    const bb = BigInt(b);
    for (let e = minE; e <= E; e++) out.push({ b, e, v: bb ** BigInt(e) });
  }
  return out;
}

/** Exponent rule. Beal mode: every exponent at least 3. Exponent-2 mode: exponents at least 2,
 * exactly one of them equal to 2, and 1/i + 1/j + 1/k < 1 (the Fermat–Catalan range). */
function allowed(es: number[], allow2: boolean): boolean {
  if (!allow2) return es.every((e) => e === 0 || e >= 3);
  if (es.filter((e) => e === 2).length !== 1) return false;
  const s = es.reduce((acc, e) => acc + (e === 0 ? 0 : 1 / e), 0);
  return s < 1;
}

function searchSums(N: number, E: number, allow2: boolean): Sol[] {
  const pw = powers(N, E, allow2 ? 2 : 3);
  const byValue = new Map<string, Pow[]>();
  for (const p of pw) {
    if (p.b === 1) continue; // the right-hand side is at least 2
    const k = p.v.toString();
    const list = byValue.get(k);
    if (list) list.push(p); else byValue.set(k, [p]);
  }
  const sols: Sol[] = [];
  for (let i = 0; i < pw.length; i++) {
    for (let j = i; j < pw.length; j++) {
      const hits = byValue.get((pw[i].v + pw[j].v).toString());
      if (!hits) continue;
      for (const c of hits) {
        if (!allowed([pw[i].e, pw[j].e, c.e], allow2)) continue;
        sols.push({ A: pw[i], B: pw[j], C: c, g: gcd(gcd(pw[i].b, pw[j].b), c.b) });
      }
    }
  }
  sols.sort((s, t) => (s.g === 1 ? 0 : 1) - (t.g === 1 ? 0 : 1) || (s.C.v < t.C.v ? -1 : s.C.v > t.C.v ? 1 : 0));
  return sols;
}

function PowText({ p }: { p: Pow }) {
  return (
    <span>
      {p.b}
      <sup>{p.e === 0 ? 'n' : p.e}</sup>
    </span>
  );
}

const MAX_ROWS = 60;

function SearchView({ preset }: { preset: Preset }) {
  const [N, setN] = useState(100);
  const [E, setE] = useState(8);
  const [allow2, setAllow2] = useState(false);

  // preset from a "see it" link: a small Beal search, or the exponent-2 (Fermat–Catalan) search
  useEffect(() => {
    if (!preset || preset.tab !== 'search') return;
    if (preset.name === 'classic') { setN(50); setE(6); setAllow2(false); }
    else if (preset.name === 'fermat-catalan') { setN(130); setE(9); setAllow2(true); }
    else if (preset.name === 'default') { setN(100); setE(8); setAllow2(false); }
  }, [preset]);

  const sols = useMemo(() => searchSums(N, E, allow2), [N, E, allow2]);
  const coprime = sols.filter((s) => s.g === 1).length;

  return (
    <div>
      <Says
        see="A computer hunt for sums of two perfect powers that land on a third power. Each line is one sum found. The last column shows a prime that divides all three bases, or flags the sum in pink if there is none."
        tryThis="Raise the bases and exponents: every sum still shares a prime. Then switch on exponent 2: pink lines with no common prime appear at once."
      />
      <p style={S.cap}>
        All sums A<sup>x</sup> + B<sup>y</sup> = C<sup>z</sup> with bases up to the limit and exponents from {allow2 ? 2 : 3} to the
        limit, in exact integer arithmetic (BigInt). The base 1 is shown as 1<sup>n</sup>, since 1 to any power is 1.
        {allow2 ? ' Exponent-2 mode keeps sums with exactly one exponent equal to 2 and 1/x + 1/y + 1/z < 1, the range of the Fermat–Catalan conjecture.' : ''}
      </p>
      <div style={S.row}>
        <label style={S.lbl}>
          <span>bases up to <span style={S.num}>{N}</span></span>
          <input type="range" min={10} max={150} step={10} value={N} onChange={(e) => setN(Number(e.target.value))} aria-label="Largest base" />
        </label>
        <label style={S.lbl}>
          <span>exponents up to <span style={S.num}>{E}</span></span>
          <input type="range" min={3} max={10} step={1} value={E} onChange={(e) => setE(Number(e.target.value))} aria-label="Largest exponent" />
        </label>
        <label style={S.lbl}>
          <input type="checkbox" checked={allow2} onChange={(e) => setAllow2(e.target.checked)} />
          <span>allow one exponent 2</span>
        </label>
      </div>
      <div style={S.stats} aria-live="polite">
        <span>sums found: <span style={S.num}>{sols.length}</span></span>
        <span>with no common prime: <span style={{ ...S.num, color: coprime ? PINK : GREEN }}>{coprime}</span></span>
      </div>
      <div style={S.tableWrap}>
        <table style={S.table}>
          <thead>
            <tr>
              <th style={S.th}>sum</th>
              <th style={S.th}>value</th>
              <th style={S.th}>gcd of bases</th>
              <th style={S.th}>common prime</th>
            </tr>
          </thead>
          <tbody>
            {sols.slice(0, MAX_ROWS).map((s, i) => (
              <tr key={i} style={s.g === 1 ? { background: 'rgba(244,114,182,0.12)' } : undefined}>
                <td style={S.td}><PowText p={s.A} /> + <PowText p={s.B} /> = <PowText p={s.C} /></td>
                <td style={{ ...S.td, fontFamily: 'var(--mono)' }}>{s.C.v.toString()}</td>
                <td style={{ ...S.td, fontFamily: 'var(--mono)' }}>{s.g}</td>
                <td style={{ ...S.td, color: s.g === 1 ? PINK : GREEN }}>{s.g === 1 ? 'none: coprime' : smallestPrime(s.g)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sols.length > MAX_ROWS && <p style={S.cap}>Showing the first {MAX_ROWS} of {sols.length} (coprime sums first, then by size).</p>}
      <p style={S.cap}>
        {allow2
          ? 'Every pink line is a coprime solution with an exponent 2. Wikipedia lists ten such solutions known; the five small ones show up with bases up to 130 and exponents up to 9. Fermat–Catalan says the list is finite; Beal says none of them can have all exponents at least 3.'
          : 'With every exponent at least 3, no line is pink: each sum found has a prime dividing all three bases. That is what Beal conjectured in 1993 and what OpenAI proved in Lean in 2026. A search can only check a finite window, so this is evidence, not proof.'}
      </p>
    </div>
  );
}

/* ───────────── Tab 2: powerful numbers ───────────── */

const LIMIT = 2_000_002;

/** Powerful flags up to LIMIT (1 counts as powerful), from a smallest-prime-factor sieve. */
function sievePowerful(): Uint8Array {
  const spf = new Uint32Array(LIMIT + 1);
  for (let i = 2; i <= LIMIT; i++) {
    if (spf[i]) continue;
    for (let j = i; j <= LIMIT; j += i) if (!spf[j]) spf[j] = i;
  }
  const P = new Uint8Array(LIMIT + 1);
  P[1] = 1;
  for (let n = 2; n <= LIMIT; n++) {
    let m = n;
    let ok = true;
    while (m > 1) {
      const p = spf[m];
      let c = 0;
      while (m % p === 0) { m /= p; c++; }
      if (c < 2) { ok = false; break; }
    }
    if (ok) P[n] = 1;
  }
  return P;
}

const WINDOWS = [1_000, 10_000, 100_000, 1_000_000, 2_000_000];
const ZETA_RATIO = 2.612375348685488 / 1.202056903159594; // zeta(3/2) / zeta(3)

function PowerfulView({ preset }: { preset: Preset }) {
  const P = useMemo(() => sievePowerful(), []);
  const all = useMemo(() => {
    const list: number[] = [];
    for (let n = 1; n <= LIMIT; n++) if (P[n]) list.push(n);
    return list;
  }, [P]);
  const [w, setW] = useState(2_000_000);
  const [d, setD] = useState(1);

  // preset from a "see it" link: the consecutive pairs, or a progression step
  useEffect(() => {
    if (!preset || preset.tab !== 'powerful') return;
    if (preset.name === 'pairs') setW(2_000_000);
    else if (preset.name === 'step1') setD(1);
    else if (preset.name === 'step24') setD(24);
  }, [preset]);

  const X = w;
  const inWin = all.filter((n) => n <= X);
  const pairs = inWin.filter((n) => n + 1 <= X && P[n + 1]);
  const triples = inWin.filter((n) => n + 2 <= X && P[n + 1] && P[n + 2]).length;

  // smallest center n > d with n - d, n, n + d all powerful and n + d within the sieve
  const prog = useMemo(() => {
    for (const n of all) {
      if (n <= d || n + d > LIMIT) continue;
      if (P[n - d] && P[n + d]) return n;
    }
    return null;
  }, [all, P, d]);

  const W = 640, H = 172, L = 20, R = W - 20;
  const lx = (n: number) => L + (Math.log(n) / Math.log(X)) * (R - L);
  const ticks = [1, 10, 100, 1_000, 10_000, 100_000, 1_000_000].filter((t) => t <= X);

  return (
    <div>
      <Says
        see="A number line, stretched so that small and big numbers both fit. Each blue tick is a powerful number, one where every prime appears at least twice. Pink dots mark two powerful numbers side by side."
        tryThis="Look for three in a row: there are none. Then move the step slider: no three powerful numbers sit at equal steps of 1 or 2, and the smallest step that works below two million is 24."
      />
      <div style={S.row} role="group" aria-label="Window of the number line">
        {WINDOWS.map((x) => (
          <button key={x} style={{ ...S.tab, ...(w === x ? S.tabOn : null) }} onClick={() => setW(x)} aria-pressed={w === x}>
            up to {x.toLocaleString('en-US')}
          </button>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label={`Powerful numbers up to ${X.toLocaleString('en-US')} on a logarithmic line, with ${pairs.length} consecutive pairs marked in pink.`}
        style={S.svg}>
        <line x1={L} x2={R} y1={80} y2={80} stroke="var(--line)" />
        {inWin.map((n) => (
          <line key={n} x1={lx(n)} x2={lx(n)} y1={68} y2={92} stroke={BLUE} strokeOpacity={0.45} strokeWidth={1} />
        ))}
        {pairs.map((n, i) => (
          <g key={n}>
            <circle cx={lx(n)} cy={80} r={4.5} fill={PINK} />
            <text x={Math.min(Math.max(lx(n), L + 50), R - 50)} y={[56, 110, 38, 128][i % 4]} textAnchor="middle" fill={PINK} fontSize="11">
              {n.toLocaleString('en-US')}, {(n + 1).toLocaleString('en-US')}
            </text>
          </g>
        ))}
        {ticks.map((t) => (
          <text key={t} x={lx(t)} y={162} textAnchor="middle" fill="var(--muted)" fontSize="10">{t.toLocaleString('en-US')}</text>
        ))}
        <text x={L} y={18} fill="var(--muted)" fontSize="11">log scale</text>
      </svg>
      <div style={S.stats} aria-live="polite">
        <span>powerful numbers up to {X.toLocaleString('en-US')}: <span style={S.num}>{inWin.length}</span></span>
        <span>Erdős–Szekeres estimate ζ(3/2)/ζ(3)·√X: <span style={S.num}>{Math.round(ZETA_RATIO * Math.sqrt(X))}</span></span>
        <span>consecutive pairs: <span style={S.num}>{pairs.length}</span></span>
        <span>three in a row: <span style={{ ...S.num, color: GREEN }}>{triples}</span></span>
      </div>
      <div style={S.tableWrap}>
        <table style={S.table}>
          <thead>
            <tr><th style={S.th}>n</th><th style={S.th}>n + 1</th><th style={S.th}>n + 2 (not powerful)</th></tr>
          </thead>
          <tbody>
            {pairs.map((n) => (
              <tr key={n}>
                <td style={S.td}>{n.toLocaleString('en-US')} = {factorText(n)}</td>
                <td style={S.td}>{(n + 1).toLocaleString('en-US')} = {factorText(n + 1)}</td>
                <td style={{ ...S.td, color: 'var(--muted)' }}>{(n + 2).toLocaleString('en-US')} = {factorText(n + 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <hr style={S.hr} />
      <p style={S.cap}>
        Equal steps. OpenAI&apos;s second manuscript claims that if n − d, n, n + d are all powerful with n &gt; d, then d is at least 3,
        so steps 1 and 2 never work. Pick a step and this page looks for the smallest such center up to {LIMIT.toLocaleString('en-US')}.
      </p>
      <div style={S.row}>
        <label style={S.lbl}>
          <span>step d = <span style={S.num}>{d}</span></span>
          <input type="range" min={1} max={100} step={1} value={d} onChange={(e) => setD(Number(e.target.value))} aria-label="Step of the progression" />
        </label>
      </div>
      <p style={S.cap} aria-live="polite">
        {prog === null
          ? `No progression with step ${d} up to ${LIMIT.toLocaleString('en-US')}.${d <= 2 ? ' The manuscript claims none exists at all (manuscript only, not in Lean).' : ''}`
          : `Smallest: ${(prog - d).toLocaleString('en-US')} = ${factorText(prog - d)}, ${prog.toLocaleString('en-US')} = ${factorText(prog)}, ${(prog + d).toLocaleString('en-US')} = ${factorText(prog + d)}.`}
      </p>
    </div>
  );
}

/* ───────────── Tab 3: verification ladder ───────────── */

interface Step { name: string; state: 'yes' | 'partly' | 'no'; what: string; adds: string }

const STEPS: Step[] = [
  {
    name: 'Four manuscripts',
    state: 'yes',
    what: 'Posted by OpenAI in openai/math family 385 on 2026-12-14: Beal and primes of order three (45 pages), Erdős–Mollin–Walsh (187 pages), and two technical papers on height inequalities.',
    adds: 'A complete argument that people can read. None has been refereed.',
  },
  {
    name: 'Lean statement',
    state: 'yes',
    what: 'Beal.lean is word for word the statement in google-deepmind/formal-conjectures: positive bases, exponents above 2, and the gcd of the three bases above 1. Fermat uses Mathlib’s own definition.',
    adds: 'Nobody has to wonder whether OpenAI proved a weaker statement: the target was written by others, before the proof.',
  },
  {
    name: 'Lean proof',
    state: 'yes',
    what: 'No sorry, standard axioms only. OpenAI’s scope note says it differs from the paper’s proof, and it relies on large finite computations run inside Lean’s kernel. It covers Beal and Fermat only, not Erdős–Mollin–Walsh.',
    adds: 'A machine-checked proof of the statement above. The paper’s own argument stays unchecked.',
  },
  {
    name: 'Independent replay',
    state: 'yes',
    what: 'Andrew Sutherland (MIT, 2026-12-15) rebuilt 925 modules and ran Comparator, nanoda, con-leche, con-ron, lean4lean and Lean’s paranoid kernel. Every check passes.',
    adds: 'Rules out a build, axiom or statement-swap problem on OpenAI’s side.',
  },
  {
    name: 'formal-conjectures',
    state: 'yes',
    what: 'Since 2026-12-28 Google DeepMind’s file tags beal_conjecture as research solved. It links a port of OpenAI’s own Lean proof, registered at Palomar, not a second proof.',
    adds: 'An outside curator accepting the proof and linking it, as it did for the smooth 4D Poincaré claim.',
  },
  {
    name: 'Peer review and prize',
    state: 'no',
    what: 'No refereed paper and no expert account. The Beal Prize asks for a refereed proof (per Wikipedia, the AMS holds it in trust).',
    adds: 'The usual standard for calling the conjecture a theorem.',
  },
];

function LadderView({ preset }: { preset: Preset }) {
  const [sel, setSel] = useState(2);

  // preset from a "see it" link: the Lean proof step, or the formal-conjectures step
  useEffect(() => {
    if (!preset || preset.tab !== 'ladder') return;
    if (preset.name === 'lean') setSel(2);
    else if (preset.name === 'fc') setSel(4);
    else if (preset.name === 'review') setSel(5);
  }, [preset]);
  const s = STEPS[sel];
  const col = (st: Step['state']) => (st === 'yes' ? GREEN : st === 'partly' ? AMBER : PINK);
  const label = (st: Step['state']) => (st === 'yes' ? 'done' : st === 'partly' ? 'partly' : 'not yet');
  const done = STEPS.filter((x) => x.state === 'yes').length;
  return (
    <div>
      <Says
        see="A staircase of six checks, from the papers to formal peer review. Green is done, pink is not done yet."
        tryThis="Click the Lean proof step, then formal-conjectures. The computer check is done and was repeated at MIT, and the list of open problems now says solved; peer review is still missing."
      />
      <div role="list" style={S.ladder}>
        {STEPS.map((st, i) => (
          <button key={st.name} role="listitem" onClick={() => setSel(i)} aria-pressed={sel === i}
            style={{ ...S.step, borderColor: col(st.state), outline: sel === i ? `2px solid ${col(st.state)}` : 'none' }}>
            <span style={{ color: 'var(--muted)', fontSize: 11 }}>step {i + 1}</span>
            <span style={{ fontWeight: 600 }}>{st.name}</span>
            <span style={{ color: col(st.state), fontFamily: 'var(--mono)', fontSize: 12 }}>{label(st.state)}</span>
          </button>
        ))}
      </div>
      <div style={S.detail} aria-live="polite">
        <p style={{ margin: '0 0 8px' }}><span style={{ color: col(s.state), fontWeight: 600 }}>{s.name}.</span> {s.what}</p>
        <p style={{ margin: 0, color: 'var(--muted)' }}>What this step adds: {s.adds}</p>
      </div>
      <div style={S.stats}>
        <span>Steps done: <span style={S.num}>{done} of {STEPS.length}</span></span>
      </div>
    </div>
  );
}

/* ───────────── Container ───────────── */
export default function BealViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('search');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['search', 'powerful', 'ladder'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['search', 'Hunt for a counterexample'], ['powerful', 'Powerful numbers'], ['ladder', 'How checked is the claim?']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of Beal's conjecture and powerful numbers">
      <div role="tablist" style={S.tabs}>
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'search' && <SearchView preset={preset} />}
        {mode === 'powerful' && <PowerfulView preset={preset} />}
        {mode === 'ladder' && <LadderView preset={preset} />}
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
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0' },
  svg: { width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8 },
  hr: { borderWidth: 0, borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: 'var(--line)', margin: '18px 0' },
  tableWrap: { maxHeight: 320, overflowY: 'auto', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13.5 },
  th: { textAlign: 'left', padding: '6px 10px', color: 'var(--muted)', fontWeight: 600, position: 'sticky', top: 0, background: 'var(--bg-2)' },
  td: { padding: '4px 10px', borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: 'var(--line)' },
  ladder: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8 },
  step: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 3, background: 'var(--bg)', borderWidth: 2, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '8px 10px', cursor: 'pointer', color: 'var(--text)', textAlign: 'left', fontSize: 13.5 },
  detail: { background: 'var(--bg)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '10px 12px', marginTop: 10, fontSize: 14, lineHeight: 1.5 },
};
