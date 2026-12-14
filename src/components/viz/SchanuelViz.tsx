import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'ladder' | 'fourexp' | 'tarski';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const GREEN = '#4ade80';
const AMBER = '#fbbf24';
const PINK = '#f472b6';
const BLUE = '#7cc4ff';

/* ───────────── Tab 1: how transcendental is it? ───────────── */

type Known = 'algebraic' | 'transcendental' | 'open';

interface Entry {
  id: string;
  label: string;
  value: number;
  before: Known;
  beforeText: string;
  claim: string;
  lean: string;
}

const ENTRIES: Entry[] = [
  { id: 'sqrt2', label: '√2', value: Math.SQRT2, before: 'algebraic', beforeText: 'Algebraic: a root of x² − 2.', claim: 'Nothing to add.', lean: 'Not a Schanuel question.' },
  { id: 'e', label: 'e', value: Math.E, before: 'transcendental', beforeText: 'Transcendental (Hermite, 1873).', claim: 'Nothing new alone. The claim adds that e and π are algebraically independent.', lean: 'Not the headline.' },
  { id: 'pi', label: 'π', value: Math.PI, before: 'transcendental', beforeText: 'Transcendental (Lindemann, 1882).', claim: 'Nothing new alone. See the pair (e, π).', lean: 'Not the headline.' },
  { id: 'epi', label: 'e^π', value: Math.exp(Math.PI), before: 'transcendental', beforeText: 'Transcendental by Gelfond–Schneider, since e^π = (−1)^(−i). Nesterenko (1996): π and e^π are algebraically independent.', claim: 'Nothing new for e^π alone. The claim gives e^β and π independent for every nonzero algebraic β.', lean: 'A comparator statement covers e^β and π for algebraic β ≠ 0.' },
  { id: 'esum', label: 'e + π', value: Math.E + Math.PI, before: 'open', beforeText: 'Not known to be irrational. Only this is known: e + π and eπ cannot both be algebraic, because e and π would then be roots of one quadratic.', claim: 'Transcendental, as a consequence of e and π being algebraically independent.', lean: 'Lean statement: e + π and eπ are algebraically independent (over the algebraic numbers).' },
  { id: 'eprod', label: 'eπ', value: Math.E * Math.PI, before: 'open', beforeText: 'Not known to be irrational (see e + π).', claim: 'Transcendental, same consequence.', lean: 'Same Lean statement as e + π.' },
  { id: 'ee', label: 'e^e', value: Math.exp(Math.E), before: 'open', beforeText: 'Not known to be irrational; listed as open in DeepMind formal-conjectures.', claim: 'Transcendental: e and e^e are algebraically independent (take the arguments 1 and e).', lean: 'A comparator statement covers the transcendence of e^e.' },
  { id: 'pie', label: 'π^e', value: Math.pow(Math.PI, Math.E), before: 'open', beforeText: 'Not known to be irrational; listed as open in DeepMind formal-conjectures.', claim: 'Transcendental: e, π, log π, e^π, π^e are algebraically independent (Corollary 1.2 of the paper).', lean: 'The scope note does not list π^e on its own; it follows from the general theorem.' },
  { id: 'lnpi', label: 'log π', value: Math.log(Math.PI), before: 'open', beforeText: 'Not known to be irrational; listed as open in DeepMind formal-conjectures.', claim: 'Transcendental, and independent of e and π.', lean: 'It follows from the general Lean theorem; no separate statement is listed.' },
  { id: 'two_e', label: '2^e', value: Math.pow(2, Math.E), before: 'open', beforeText: 'Gelfond–Schneider needs an algebraic exponent, and e is not.', claim: 'Transcendental.', lean: 'A comparator statement covers the transcendence of 2^e.' },
  { id: 'gamma', label: 'Euler γ', value: 0.5772156649015329, before: 'open', beforeText: 'Not known to be irrational.', claim: 'Not a consequence: γ is not built from exponentials, so the claim does not touch it.', lean: 'Not covered. This is the honest limit of the claim.' },
];

const KNOWN_COLOR: Record<Known, string> = { algebraic: BLUE, transcendental: GREEN, open: AMBER };
const KNOWN_LABEL: Record<Known, string> = { algebraic: 'algebraic', transcendental: 'transcendental', open: 'status open before 2026' };

function Ladder({ preset }: { preset: Preset }) {
  const [sel, setSel] = useState('esum');
  const [after, setAfter] = useState(false);
  useEffect(() => {
    if (!preset || preset.tab !== 'ladder') return;
    if (preset.name === 'open') { setSel('esum'); setAfter(false); }
    else if (preset.name === 'claim') { setSel('esum'); setAfter(true); }
  }, [preset]);
  const cur = ENTRIES.find((e) => e.id === sel) ?? ENTRIES[0];
  return (
    <div>
      <Says
        see="A ladder of numbers. Blue ones are algebraic, green ones were already known to be transcendental, amber ones had no known answer before 2026. The switch shows the same ladder if the 2026 claim holds."
        tryThis="Click e + π, then flip the switch. Click Euler γ to see a number the claim does not reach."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          <input type="checkbox" checked={after} onChange={(e) => setAfter(e.target.checked)} />
          Assume the 2026 claim (OpenAI, family 382) is correct
        </label>
      </div>
      <div style={S.chips}>
        {ENTRIES.map((e) => {
          const known: Known = after && e.id !== 'gamma' && e.before === 'open' ? 'transcendental' : e.before;
          const on = e.id === sel;
          return (
            <button key={e.id} onClick={() => setSel(e.id)} aria-pressed={on}
              style={{ ...S.chip, borderColor: KNOWN_COLOR[known], ...(on ? { background: 'var(--bg-3)', boxShadow: `0 0 0 2px ${KNOWN_COLOR[known]}` } : null) }}>
              <span style={{ fontFamily: 'var(--mono)' }}>{e.label}</span>
              <span style={{ fontSize: 12, color: KNOWN_COLOR[known] }}> {KNOWN_LABEL[known]}</span>
            </button>
          );
        })}
      </div>
      <div style={S.card}>
        <p style={S.p}><b style={{ color: 'var(--accent)' }}>{cur.label}</b> ≈ <span style={S.num}>{cur.value.toPrecision(12)}</span></p>
        <p style={S.p}><b style={S.b}>Known before 2026:</b> {cur.beforeText}</p>
        <p style={S.p}><b style={S.b}>If the claim holds:</b> {cur.claim}</p>
        <p style={S.p}><b style={S.b}>Lean scope:</b> {cur.lean}</p>
      </div>
      <p style={S.cap}>
        The decimals above do not show transcendence: no list of digits can. That is why such questions need proofs about the numbers, not about their digits.
      </p>
    </div>
  );
}

/* ───────────── Tab 2: four vs six exponentials ───────────── */

interface TChoice { id: string; label: string; t: number; irrational: boolean; quadratic: boolean; note: string }

const TCHOICES: TChoice[] = [
  { id: 'sqrt2', label: 't = √2', t: Math.SQRT2, irrational: true, quadratic: true, note: 'Algebraic irrational exponent: Gelfond–Schneider already shows that 2^t and 3^t are both transcendental. The four and six exponentials statements add nothing here.' },
  { id: 'log23', label: 't = log₂3', t: Math.log2(3), irrational: true, quadratic: false, note: 'Here 2^t = 3 is algebraic, so the claim says 3^t must be transcendental. The exponent is transcendental, so Gelfond–Schneider does not apply.' },
  { id: 'e', label: 't = e', t: Math.E, irrational: true, quadratic: false, note: 'Transcendental exponent. Six exponentials gives only a weaker statement (see below); the claim gives 2^t or 3^t.' },
  { id: 'pi', label: 't = π', t: Math.PI, irrational: true, quadratic: false, note: 'Transcendental exponent, same situation as e.' },
  { id: 'half', label: 't = 3/2', t: 1.5, irrational: false, quadratic: false, note: 'Rational exponent: 2^t and 3^t are algebraic (2^(3/2) = 2√2). The statement needs t irrational, and here it correctly does not apply.' },
];

function FourExp({ preset }: { preset: Preset }) {
  const [id, setId] = useState('log23');
  const [custom, setCustom] = useState(1.8);
  const [useCustom, setUseCustom] = useState(false);
  useEffect(() => {
    if (!preset || preset.tab !== 'fourexp') return;
    setUseCustom(false);
    setId(preset.name === 'sqrt2' ? 'sqrt2' : preset.name === 'e' ? 'e' : 'log23');
  }, [preset]);
  const ch = TCHOICES.find((c) => c.id === id) ?? TCHOICES[1];
  const t = useCustom ? custom : ch.t;
  const a2 = Math.pow(2, t), a3 = Math.pow(3, t);
  const fmt = (x: number) => (Math.abs(x) >= 1e6 ? x.toExponential(6) : x.toPrecision(10));
  return (
    <div>
      <Says
        see="Take t irrational and look at the four numbers 2, 3, 2^t, 3^t. The claim says that at least one of them is transcendental. 2 and 3 are algebraic, so the transcendental one must be 2^t or 3^t."
        tryThis="Pick t = log₂3. Then 2^t is exactly 3, so 3^t is the one forced to be transcendental. Then pick √2, where the old Gelfond–Schneider theorem already settles it."
      />
      <div style={S.chips}>
        {TCHOICES.map((c) => (
          <button key={c.id} onClick={() => { setId(c.id); setUseCustom(false); }} aria-pressed={!useCustom && c.id === id}
            style={{ ...S.tab, ...(!useCustom && c.id === id ? S.tabOn : null) }}>{c.label}</button>
        ))}
        <button onClick={() => setUseCustom(true)} aria-pressed={useCustom} style={{ ...S.tab, ...(useCustom ? S.tabOn : null) }}>your own t</button>
      </div>
      {useCustom && (
        <div style={S.row}>
          <label style={S.lbl}>t = <span style={S.num}>{custom.toFixed(2)}</span>
            <input type="range" min={0.5} max={4} step={0.01} value={custom} onChange={(e) => setCustom(parseFloat(e.target.value))} />
          </label>
        </div>
      )}
      <div style={S.grid}>
        <div style={S.cell}><span style={S.mut}>2</span><br /><span style={{ color: BLUE }}>algebraic</span></div>
        <div style={S.cell}><span style={S.mut}>3</span><br /><span style={{ color: BLUE }}>algebraic</span></div>
        <div style={S.cell}><span style={S.mut}>2^t</span> = <span style={S.num}>{fmt(a2)}</span><br />
          <span style={{ color: useCustom ? AMBER : id === 'log23' ? BLUE : AMBER }}>{useCustom ? 'unknown which' : id === 'log23' ? 'exactly 3 (algebraic)' : id === 'sqrt2' ? 'transcendental (G–S)' : id === 'half' ? 'algebraic' : 'claimed: one of the two'}</span></div>
        <div style={S.cell}><span style={S.mut}>3^t</span> = <span style={S.num}>{fmt(a3)}</span><br />
          <span style={{ color: useCustom ? AMBER : id === 'log23' ? GREEN : AMBER }}>{useCustom ? 'unknown which' : id === 'log23' ? 'claimed transcendental' : id === 'sqrt2' ? 'transcendental (G–S)' : id === 'half' ? 'algebraic' : 'claimed: one of the two'}</span></div>
      </div>
      <p style={S.cap}>{useCustom ? 'For a rational t the numbers are algebraic and the statement does not apply; for an irrational t it says that 2^t or 3^t is transcendental. A slider cannot tell you which, nor whether t is irrational.' : ch.note}</p>
      <div style={S.card}>
        <p style={S.p}><b style={S.b}>Why four, and why six was the best known.</b> Write x = (1, t) and y = (ln 2, ln 3). The four products x_i·y_j are ln 2, ln 3, t·ln 2, t·ln 3, and their exponentials are 2, 3, 2^t, 3^t. The four exponentials conjecture says: if x has two rationally independent entries and so does y, one of the four numbers e^(x_i·y_j) is transcendental.</p>
        <p style={S.p}>The six exponentials theorem (Siegel, Lang and Ramachandra, 1960s) is weaker: it needs three rationally independent x values against two y values and then gives one transcendental among six numbers. With x = (1, t, t²) that means 2^t, 3^t, 2^(t²), 3^(t²): one of these four is transcendental, but it may be one of the t² ones. It also needs 1, t, t² to be rationally independent, so it says nothing for a quadratic irrational such as √2. Going from three x values to two is exactly the gap between the six and the four exponentials statements.</p>
      </div>
    </div>
  );
}

/* ───────────── Tab 3: a toy for Tarski's question ───────────── */

const EULER = Math.E;

function Tarski({ preset }: { preset: Preset }) {
  const [c, setC] = useState(3);
  const [pick, setPick] = useState<'few' | 'tangent' | 'two'>('two');
  useEffect(() => {
    if (!preset || preset.tab !== 'tarski') return;
    if (preset.name === 'tangent') { setPick('tangent'); setC(EULER); }
    else if (preset.name === 'none') { setPick('few'); setC(2); }
  }, [preset]);
  const g = (x: number) => Math.exp(x) - c * x;           // sentence: there is an x with e^x = c x
  const xs: number[] = [];
  for (let k = -2; k <= 4.0001; k += 0.0005) xs.push(k);
  const TOL = 1e-12;
  // signs beyond the tolerance only: values within TOL of zero are not trusted either way
  let roots = 0;
  let last = 0;
  for (const x of xs) {
    const v = g(x);
    const sg = v > TOL ? 1 : v < -TOL ? -1 : 0;
    if (sg !== 0) { if (last !== 0 && sg !== last) roots++; last = sg; }
  }
  const xmin = c > 0 ? Math.log(c) : 0;
  const gmin = c > 0 ? g(xmin) : 1;
  let verdict: string;
  let color: string;
  if (roots > 0 || gmin < -TOL) { verdict = `TRUE: e^x − c·x is negative at x = ln c and positive far away on both sides, so it crosses zero twice. A sign change is a rigorous proof here, because exp and polynomials are continuous.`; color = GREEN; }
  else if (gmin > TOL) { verdict = `FALSE (numerically): the minimum of e^x − c·x is about ${gmin.toExponential(2)}, clearly above 0.`; color = PINK; }
  else { verdict = `UNDECIDED by numbers: the minimum is ${gmin.toExponential(2)}, indistinguishable from 0. The curve touches or nearly touches the line.`; color = AMBER; }
  const W = 560, H = 240, X0 = -2, X1 = 4, Y0 = -6, Y1 = 30;
  const sx = (x: number) => 30 + ((x - X0) / (X1 - X0)) * (W - 50);
  const sy = (y: number) => H - 20 - ((Math.max(Y0, Math.min(Y1, y)) - Y0) / (Y1 - Y0)) * (H - 40);
  const pts = (f: (x: number) => number) => xs.filter((_, i) => i % 8 === 0).map((x) => `${sx(x).toFixed(1)},${sy(f(x)).toFixed(1)}`).join(' ');
  const presets: [string, 'few' | 'tangent' | 'two', number][] = [['c = 2 (no solution)', 'few', 2], ['c = 3 (two solutions)', 'two', 3], ['c = e, exactly (tangent)', 'tangent', EULER]];
  return (
    <div>
      <Says
        see="A one-line sentence about the real numbers with exp in it: there is an x with e^x = c·x. The orange curve is e^x and the blue line is c·x. A solution exists exactly when they meet."
        tryThis="Try c = 2 and c = 3. Then c = e, where the line only touches the curve: a computer cannot tell touching from missing by the numbers alone."
      />
      <div style={S.row}>
        {presets.map(([l, k, v]) => (
          <button key={k} onClick={() => { setPick(k); setC(v); }} aria-pressed={pick === k} style={{ ...S.tab, ...(pick === k ? S.tabOn : null) }}>{l}</button>
        ))}
        <label style={S.lbl}>c = <span style={S.num}>{c.toFixed(4)}</span>
          <input type="range" min={1} max={5} step={0.0001} value={c} onChange={(e) => { setC(parseFloat(e.target.value)); setPick('two'); }} />
        </label>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: 640, background: 'var(--bg-3)', borderRadius: 8 }} role="img" aria-label="Plot of e to the x and a line c times x">
        <line x1={30} x2={W - 20} y1={sy(0)} y2={sy(0)} stroke="var(--line)" />
        <line x1={sx(0)} x2={sx(0)} y1={20} y2={H - 20} stroke="var(--line)" />
        <polyline points={pts((x) => Math.exp(x))} fill="none" stroke={AMBER} strokeWidth="2" />
        <polyline points={pts((x) => c * x)} fill="none" stroke={BLUE} strokeWidth="2" />
        <text x={W - 110} y={28} fontSize="12" fill={AMBER}>e^x</text>
        <text x={W - 110} y={44} fontSize="12" fill={BLUE}>c·x</text>
      </svg>
      <div style={S.stats} aria-live="polite">
        <span>Sign changes found: <span style={S.num}>{roots}</span></span>
        <span>min of e^x − c·x: <span style={S.num}>{gmin.toExponential(3)}</span></span>
        <span>Decimal precision: <span style={S.num}>about 16 digits</span></span>
      </div>
      <p style={{ ...S.p, color }}>{verdict}</p>
      <div style={S.card}>
        <p style={S.p}><b style={S.b}>Honest caveat: the real algorithm is not this.</b> Scanning for sign changes can prove that a solution exists, but it cannot prove that none does, and it fails exactly at the tangent case c = e, where the answer depends on whether a computed number is exactly zero. Tarski asked whether some algorithm decides every such sentence correctly. The Macintyre–Wilkie theorem (1996) gives one if the real case of Schanuel&apos;s conjecture holds, because Schanuel&apos;s conjecture tells you when an expression built from exp and polynomials is exactly zero and when it is not.</p>
        <p style={S.p}>OpenAI&apos;s manuscript derives the decidability from its Schanuel proof by citing Macintyre–Wilkie. The Lean statements do not include decidability: the scope note says so. It is the one headline consequence that rests only on the paper plus the cited 1996 theorem.</p>
      </div>
    </div>
  );
}

/* ───────────── Container ───────────── */
export default function SchanuelViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('ladder');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['ladder', 'fourexp', 'tarski'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['ladder', 'How transcendental is it?'], ['fourexp', 'Four exponentials'], ['tarski', "Tarski's question"]];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of Schanuel's conjecture">
      <div role="tablist" style={S.tabs}>
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'ladder' && <Ladder preset={preset} />}
        {mode === 'fourexp' && <FourExp preset={preset} />}
        {mode === 'tarski' && <Tarski preset={preset} />}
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
  chips: { display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 },
  chip: { background: 'var(--bg-3)', color: 'var(--text)', borderWidth: 2, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '5px 10px', cursor: 'pointer', fontSize: 14 },
  lbl: { display: 'inline-flex', gap: 8, alignItems: 'center', fontSize: 14, color: 'var(--text)' },
  stats: { display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 14, color: 'var(--muted)', margin: '8px 0' },
  num: { color: 'var(--accent)', fontFamily: 'var(--mono)' },
  mut: { color: 'var(--muted)', fontFamily: 'var(--mono)' },
  b: { color: 'var(--accent)' },
  p: { margin: '4px 0', fontSize: 14.5, lineHeight: 1.5, color: 'var(--text)' },
  card: { background: 'var(--bg-3)', borderRadius: 8, padding: '10px 14px', margin: '10px 0' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 8, margin: '10px 0' },
  cell: { background: 'var(--bg-3)', borderRadius: 8, padding: '8px 12px', fontSize: 14, lineHeight: 1.5 },
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
};
