import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'strassen' | 'timeline' | 'cost';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const MONO = 'var(--mono)';
const AMBER = '#f59e0b';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';
const PINK = '#f472b6';
const GREY = '#64748b';

const CW = 560;
const CH = 300;
const PAD = { l: 52, r: 16, t: 14, b: 40 };

/* ───────────── Tab 1: Strassen's trick ───────────── */
type M2 = [number, number, number, number]; // a11, a12, a21, a22

function toInt(s: string): number {
  const v = Math.trunc(Number(s));
  if (!Number.isFinite(v)) return 0;
  return Math.max(-99, Math.min(99, v));
}

function naive(A: M2, B: M2): M2 {
  return [
    A[0] * B[0] + A[1] * B[2],
    A[0] * B[1] + A[1] * B[3],
    A[2] * B[0] + A[3] * B[2],
    A[2] * B[1] + A[3] * B[3],
  ];
}

const M_NAMES: { name: string; formula: string }[] = [
  { name: 'M1', formula: '(A11 + A22)(B11 + B22)' },
  { name: 'M2', formula: '(A21 + A22) B11' },
  { name: 'M3', formula: 'A11 (B12 − B22)' },
  { name: 'M4', formula: 'A22 (B21 − B11)' },
  { name: 'M5', formula: '(A11 + A12) B22' },
  { name: 'M6', formula: '(A21 − A11)(B11 + B12)' },
  { name: 'M7', formula: '(A12 − A22)(B21 + B22)' },
];

function strassen(A: M2, B: M2): { m: number[]; c: M2 } {
  const [a11, a12, a21, a22] = A;
  const [b11, b12, b21, b22] = B;
  const m = [
    (a11 + a22) * (b11 + b22),
    (a21 + a22) * b11,
    a11 * (b12 - b22),
    a22 * (b21 - b11),
    (a11 + a12) * b22,
    (a21 - a11) * (b11 + b12),
    (a12 - a22) * (b21 + b22),
  ];
  const c: M2 = [m[0] + m[3] - m[4] + m[6], m[2] + m[4], m[1] + m[3], m[0] - m[1] + m[2] + m[5]];
  return { m, c };
}

const COMBOS = ['C11 = M1 + M4 − M5 + M7', 'C12 = M3 + M5', 'C21 = M2 + M4', 'C22 = M1 − M2 + M3 + M6'];
const CELLS = ['11', '12', '21', '22'];

function StrassenView({ preset }: { preset: Preset }): ReactElement {
  const [a, setA] = useState<string[]>(['1', '2', '3', '4']);
  const [b, setB] = useState<string[]>(['5', '6', '7', '8']);

  // preset from a "see it" link: the default example, or an example with negative numbers
  useEffect(() => {
    if (!preset || preset.tab !== 'strassen') return;
    if (preset.name === 'default') { setA(['1', '2', '3', '4']); setB(['5', '6', '7', '8']); }
    if (preset.name === 'negatives') { setA(['1', '-2', '3', '-4']); setB(['5', '6', '-7', '8']); }
  }, [preset]);
  const A = a.map(toInt) as M2;
  const B = b.map(toInt) as M2;
  const { m, c } = useMemo(() => strassen(A, B), [a, b]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = naive(A, B);
  const ok = c.every((v, i) => v === n[i]);
  const set = (arr: string[], setter: (v: string[]) => void, i: number, v: string) => {
    const next = arr.slice();
    next[i] = v;
    setter(next);
  };
  const grid = (name: string, arr: string[], setter: (v: string[]) => void) => (
    <fieldset style={S.fs}>
      <legend style={S.legendTxt}>Matrix {name}</legend>
      <div style={S.mat}>
        {CELLS.map((cell, i) => (
          <label key={cell} style={S.cellLbl}>
            <span style={S.cellName}>{name}{cell}</span>
            <input
              type="number" min={-99} max={99} step={1} value={arr[i]}
              aria-label={`Entry ${name}${cell}`}
              style={S.inp}
              onChange={(e) => set(arr, setter, i, e.target.value)}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
  return (
    <div>
      <Says
        see="Two small grids of numbers you can edit, and the two ways to multiply them. The schoolbook way needs 8 multiplications, and Strassen's trick gets the same answer with 7."
        tryThis="Change any number and check that both ways still agree. Saving one multiplication on a tiny grid adds up to big savings when the trick is repeated on huge grids."
      />
      <div style={S.row}>
        {grid('A', a, setA)}
        {grid('B', b, setB)}
        <button style={S.btn} onClick={() => { setA(['1', '2', '3', '4']); setB(['5', '6', '7', '8']); }}>Reset</button>
      </div>
      <div style={S.cards}>
        <div style={{ ...S.card, borderColor: AMBER }}>
          <div style={S.cardH}>Schoolbook</div>
          <div style={S.cardV}>8 products</div>
          <div style={S.cardS}>plus 4 additions, one product per term of C</div>
        </div>
        <div style={{ ...S.card, borderColor: BLUE }}>
          <div style={S.cardH}>Strassen (1969)</div>
          <div style={S.cardV}>7 products</div>
          <div style={S.cardS}>18 additions and subtractions in total</div>
        </div>
      </div>
      <div style={S.two}>
        <div>
          <div style={S.h}>The seven products</div>
          <ul style={S.list} aria-label="The seven Strassen products">
            {M_NAMES.map((mm, i) => (
              <li key={mm.name} style={S.li}>
                <span style={{ color: BLUE, fontFamily: MONO }}>{mm.name}</span> = <span style={{ fontFamily: MONO }}>{mm.formula}</span>
                {' '}= <span style={S.num}>{m[i]}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <div style={S.h}>Recombine, then compare</div>
          <ul style={S.list} aria-label="Strassen result entries against the schoolbook result">
            {COMBOS.map((f, i) => (
              <li key={f} style={S.li}>
                <span style={{ fontFamily: MONO }}>{f}</span> = <span style={S.num}>{c[i]}</span>
                <span style={{ color: 'var(--muted)' }}> (schoolbook: {n[i]})</span>
              </li>
            ))}
          </ul>
          <div role="status" aria-live="polite" style={{ ...S.verdict, color: ok ? GREEN : PINK, borderColor: ok ? GREEN : PINK }}>
            {ok ? 'Both methods give the same matrix.' : 'The results differ, which would be a bug.'}
          </div>
        </div>
      </div>
      <p style={S.cap}>
        The entries here are plain numbers, but the identity works unchanged when A11, …, B22 are themselves n/2 × n/2 blocks (the products are then block products and the order of factors matters, which is why the formulas keep it fixed). So multiplying two n × n matrices costs 7 multiplications of half-size matrices plus a number of additions that grows only like n², and the recurrence T(n) = 7 T(n/2) + O(n²) solves to O(n^(log₂ 7)) = O(n^2.807). Schoolbook gets 8 T(n/2) and so n³. Saving one product out of eight is what made the exponent drop below 3 for the first time. Every later record is a far more elaborate way of finding many products that can be shared at once.
      </p>
    </div>
  );
}

/* ───────────── Tab 2: exponent timeline ───────────── */
interface Pt {
  year: number;
  w: number;
  who: string;
  src: string;
}
const HIST: Pt[] = [
  { year: 1969, w: Math.log2(7), who: 'Strassen', src: 'log₂ 7, Numerische Mathematik 13' },
  { year: 1978, w: 2.796, who: 'Pan', src: 'FOCS 1978' },
  { year: 1979, w: 2.7799, who: 'Bini, Capovani, Romani, Lotti', src: 'Inf. Process. Lett. 8' },
  { year: 1981, w: 2.522, who: 'Schönhage', src: 'SIAM J. Comput. 10' },
  { year: 1986, w: 2.479, who: 'Strassen', src: 'FOCS 1986' },
  { year: 1990, w: 2.3755, who: 'Coppersmith, Winograd', src: 'J. Symb. Comput. 9' },
  { year: 2010, w: 2.3737, who: 'Stothers', src: 'PhD thesis, Edinburgh' },
  { year: 2012, w: 2.3729, who: 'Vassilevska Williams', src: 'STOC 2012' },
  { year: 2014, w: 2.3728639, who: 'Le Gall', src: 'ISSAC 2014' },
  { year: 2020, w: 2.3728596, who: 'Alman, Vassilevska Williams', src: 'arXiv 2010.05846' },
  { year: 2022, w: 2.371866, who: 'Duan, Wu, Zhou', src: 'arXiv 2210.10173' },
  { year: 2023, w: 2.371552, who: 'Vassilevska Williams, Xu, Xu, Zhou', src: 'arXiv 2307.07970' },
  { year: 2024, w: 2.371339, who: 'Alman, Duan, Vassilevska Williams, Xu, Xu, Zhou', src: 'arXiv 2404.16349 (first version)' },
  { year: 2026, w: 2.371177, who: 'Alman et al. with Dupont et al. optimization', src: 'arXiv 2404.16349 (current abstract), 2608.16884' },
];
const CLAIM_YEAR = 2026.75;
const CLAIM_W = 2.25;

function TimelineView({ preset }: { preset: Preset }): ReactElement {
  const [zoom, setZoom] = useState(false);

  // preset from a "see it" link: the whole history, or a close-up on the recent records
  useEffect(() => {
    if (!preset || preset.tab !== 'timeline') return;
    if (preset.name === 'history') setZoom(false);
    if (preset.name === 'zoom') setZoom(true);
  }, [preset]);
  const yMin = zoom ? 2.2 : 2.0;
  const yMax = zoom ? 2.4 : 2.9;
  const xMin = zoom ? 2005 : 1965;
  const xMax = 2032;
  const x = (yr: number) => PAD.l + ((yr - xMin) / (xMax - xMin)) * (CW - PAD.l - PAD.r);
  const y = (w: number) => PAD.t + (1 - (w - yMin) / (yMax - yMin)) * (CH - PAD.t - PAD.b);
  const pts = HIST.filter((p) => p.w <= yMax && p.year >= xMin);
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.year).toFixed(1)},${y(p.w).toFixed(1)}`).join(' ');
  const ticks: number[] = zoom ? [2.2, 2.25, 2.3, 2.35, 2.4] : [2.0, 2.25, 2.5, 2.75, 2.9];
  const xt: number[] = zoom ? [2005, 2010, 2015, 2020, 2025, 2030] : [1970, 1980, 1990, 2000, 2010, 2020, 2030];
  return (
    <div>
      <Says
        see="The best known speed of multiplying big grids, year by year. Lower is faster. The dashed line at 2 is the bare minimum, and the hollow amber dot is the 2026 claim."
        tryThis="Tick the zoom box to look at the last few records. Notice how small the steps got, then find the amber dot that claims we can never go lower than 2.25."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          <input type="checkbox" checked={zoom} onChange={(e) => setZoom(e.target.checked)} />
          Zoom on 2.2 to 2.4 (since 2005)
        </label>
      </div>
      <svg
        viewBox={`0 0 ${CW} ${CH}`} role="img"
        aria-label="Chart of the best proved upper bound on the matrix multiplication exponent against the year, from 2.807 in 1969 down to 2.371177 in 2026. A dashed line at 2 marks the trivial lower bound. A separate hollow amber marker at 2.25 marks the unreviewed 2026 claim that the exponent is exactly 9 over 4."
        style={S.svg}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={CW - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--line)" />
            <text x={PAD.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{t.toFixed(2)}</text>
          </g>
        ))}
        {xt.map((t) => (
          <text key={t} x={x(t)} y={CH - 22} textAnchor="middle" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{t}</text>
        ))}
        <text x={(PAD.l + CW - PAD.r) / 2} y={CH - 6} textAnchor="middle" fontSize="12" fill="var(--muted)">year</text>
        <text x={14} y={CH / 2} fontSize="12" fill="var(--muted)" transform={`rotate(-90 14 ${CH / 2})`} textAnchor="middle">upper bound on ω</text>
        {!zoom && (
          <g>
            <line x1={PAD.l} x2={CW - PAD.r} y1={y(2)} y2={y(2)} stroke={GREY} strokeWidth="2" strokeDasharray="6 4" />
            <text x={PAD.l + 6} y={y(2) - 6} fontSize="11.5" fill={GREY} fontFamily={MONO}>ω = 2, the long-standing guess (only ω ≥ 2 is proved)</text>
          </g>
        )}
        <path d={path} fill="none" stroke={BLUE} strokeWidth="2.5" />
        {pts.map((p) => (
          <circle key={p.year + p.who} cx={x(p.year)} cy={y(p.w)} r="4" fill={BLUE}>
            <title>{`${p.year}: ${p.w} (${p.who})`}</title>
          </circle>
        ))}
        <line x1={x(CLAIM_YEAR) - 40} x2={x(CLAIM_YEAR) + 5} y1={y(CLAIM_W)} y2={y(CLAIM_W)} stroke={AMBER} strokeWidth="2" strokeDasharray="4 3" />
        <circle cx={x(CLAIM_YEAR)} cy={y(CLAIM_W)} r="6" fill="none" stroke={AMBER} strokeWidth="2.5">
          <title>2026 claim: ω = 9/4 = 2.25, OpenAI, partly in Lean, not peer reviewed</title>
        </circle>
        <text x={x(CLAIM_YEAR) - 6} y={y(CLAIM_W) + 20} textAnchor="end" fontSize="11.5" fill={AMBER} fontFamily={MONO}>claimed ω = 9/4 (partly in Lean)</text>
      </svg>
      <ul style={S.legend}>
        <li><span style={{ ...S.sw, background: BLUE }} aria-hidden="true" />Blue: best published upper bound at that time. Each one is an algorithm family that works for all large n.</li>
        <li><span style={{ ...S.sw, background: 'transparent', border: `2px solid ${AMBER}` }} aria-hidden="true" />Hollow amber: the 2026 OpenAI claim. It is a different kind of statement: it says the exponent is exactly 2.25, so no algorithm can ever go below it, and the dashed line at 2 can never be reached.</li>
      </ul>
      <details style={S.details}>
        <summary style={{ cursor: 'pointer' }}>Data table ({HIST.length} points plus the claim)</summary>
        <table style={S.table}>
          <caption style={{ textAlign: 'left', color: 'var(--muted)', padding: '4px 0' }}>Upper bounds on ω and where each comes from</caption>
          <thead><tr><th scope="col" style={S.th}>Year</th><th scope="col" style={S.th}>Bound</th><th scope="col" style={S.th}>Authors</th><th scope="col" style={S.th}>Source</th></tr></thead>
          <tbody>
            {HIST.map((p) => (
              <tr key={p.year + p.who}><td style={S.td}>{p.year}</td><td style={S.td}>{p.w.toString().slice(0, 9)}</td><td style={S.td}>{p.who}</td><td style={S.td}>{p.src}</td></tr>
            ))}
            <tr style={{ color: AMBER }}><td style={S.td}>2026</td><td style={S.td}>2.25 (exact, claimed)</td><td style={S.td}>OpenAI</td><td style={S.td}>openai/math families 107 and 379, partly in Lean, not peer reviewed</td></tr>
          </tbody>
        </table>
      </details>
      <p style={S.cap}>
        The values 2.807, 2.796, 2.7799, 2.522, 2.479 and 2.3755 up to 2.3728639 come from the Wikipedia table on the complexity of matrix multiplication, which cites the original papers, and the 2020 to 2026 ones were read in the arXiv abstracts. The arXiv abstract of the 2024 paper now quotes 2.371177 (after the numerical optimization of Dupont et al.), which replaced its original 2.371339. Strassen’s 1969 value is log₂ 7 = 2.8074. Since 1986 every record has come from the laser method, and the long run of tiny improvements near 2.37 is exactly what a limit of that method looks like: Ambainis, Filmus and Le Gall showed it cannot get below 2.3078 for a wide class of variants. The 2026 claim does not come from that line of work. Its upper bound comes from a different construction (polynomial multiplication and Strassen’s asymptotic spectrum), and the part that says no algorithm can beat 9/4 is the new and unreviewed piece.
      </p>
    </div>
  );
}

/* ───────────── Tab 3: what the exponent costs ───────────── */
interface Curve {
  w: number;
  label: string;
  color: string;
  dash?: string;
  note: string;
}
const CURVES: Curve[] = [
  { w: 3, label: 'ω = 3', color: AMBER, note: 'schoolbook' },
  { w: Math.log2(7), label: 'ω = 2.807', color: GREEN, note: 'Strassen 1969 (usable in practice for big matrices)' },
  { w: 2.371177, label: 'ω = 2.371', color: BLUE, note: 'best published algorithm bound (galactic)' },
  { w: 2.25, label: 'ω = 2.25', color: PINK, note: '2026 claim, algorithm side (galactic) and also a claimed floor' },
  { w: 2, label: 'ω = 2', color: GREY, dash: '6 4', note: 'would be the best conceivable; the 2026 claim says it is unreachable' },
];

function pow10Text(d: number): string {
  if (d < 6) return Math.round(10 ** d).toLocaleString('en-US');
  const e = Math.floor(d);
  const m = 10 ** (d - e);
  return `${m.toFixed(1)}×10^${e}`;
}

function CostView({ preset }: { preset: Preset }): ReactElement {
  const [e, setE] = useState(3); // n = 10^e

  // preset from a "see it" link: a grid 1,000 wide, or the widest one on the chart
  useEffect(() => {
    if (!preset || preset.tab !== 'cost') return;
    if (preset.name === 'thousand') setE(3);
    if (preset.name === 'huge') setE(5);
  }, [preset]);
  const n = Math.round(10 ** e);
  const xmin = 1;
  const xmax = 5;
  const ymax = 15;
  const x = (v: number) => PAD.l + ((v - xmin) / (xmax - xmin)) * (CW - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - v / ymax) * (CH - PAD.t - PAD.b);
  const le = Math.log10(n);
  return (
    <div>
      <Says
        see="How many small steps it takes to multiply two grids, for different speeds. Each line is one speed; the schoolbook way is the steepest, the dream speed is the flattest."
        tryThis="Slide the grid width to the right and read the step counts. The lines drift far apart, so a better speed saves a huge number of steps on big grids."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          Matrix side n = <span style={S.num}>{n.toLocaleString('en-US')}</span>
          <input type="range" min={1} max={5} step={0.05} value={e} aria-label="Matrix side n on a log scale from 10 to 100000" onChange={(ev) => setE(Number(ev.target.value))} />
        </label>
      </div>
      <svg
        viewBox={`0 0 ${CW} ${CH}`} role="img"
        aria-label="Log-log chart of the operation count n to the power omega for n between 10 and 100000. Each exponent is a straight line. At n equal to 100000 the line for omega 3 reaches 10 to the 15, omega 2.371 about 10 to the 11.9, omega 2.25 about 10 to the 11.25, and omega 2 reaches 10 to the 10."
        style={S.svg}
      >
        {[0, 3, 6, 9, 12, 15].map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={CW - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--line)" />
            <text x={PAD.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{`1e${t}`}</text>
          </g>
        ))}
        {[1, 2, 3, 4, 5].map((t) => (
          <text key={t} x={x(t)} y={CH - 22} textAnchor="middle" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{`1e${t}`}</text>
        ))}
        <text x={(PAD.l + CW - PAD.r) / 2} y={CH - 6} textAnchor="middle" fontSize="12" fill="var(--muted)">matrix side n</text>
        <text x={14} y={CH / 2} fontSize="12" fill="var(--muted)" transform={`rotate(-90 14 ${CH / 2})`} textAnchor="middle">operations n^ω</text>
        {CURVES.map((c) => (
          <line key={c.label} x1={x(xmin)} y1={y(c.w * xmin)} x2={x(xmax)} y2={y(c.w * xmax)} stroke={c.color} strokeWidth="2.5" strokeDasharray={c.dash} />
        ))}
        <line x1={x(le)} x2={x(le)} y1={PAD.t} y2={CH - PAD.b} stroke="var(--accent)" strokeDasharray="4 4" opacity="0.7" />
        {CURVES.map((c) => (
          <circle key={c.label} cx={x(le)} cy={y(c.w * le)} r="4.5" fill={c.color} />
        ))}
      </svg>
      <table style={{ ...S.table, marginTop: 10 }} aria-live="polite">
        <caption style={{ textAlign: 'left', color: 'var(--muted)', padding: '4px 0' }}>Operation count n^ω at n = {n.toLocaleString('en-US')}, ignoring all constants</caption>
        <thead><tr><th scope="col" style={S.th}>Exponent</th><th scope="col" style={S.th}>n^ω</th><th scope="col" style={S.th}>Versus ω = 3</th><th scope="col" style={S.th}>What it is</th></tr></thead>
        <tbody>
          {CURVES.map((c) => (
            <tr key={c.label}>
              <td style={{ ...S.td, color: c.color, fontFamily: MONO }}>{c.label}</td>
              <td style={{ ...S.td, fontFamily: MONO }}>{pow10Text(c.w * le)}</td>
              <td style={{ ...S.td, fontFamily: MONO }}>{c.w === 3 ? '1×' : `${pow10Text((3 - c.w) * le)}× fewer`}</td>
              <td style={S.td}>{c.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p style={S.cap}>
        Be careful with this chart: the O(·) hides a constant, and for the laser-method algorithms it is astronomical. Those algorithms are called galactic because they beat simpler ones only on matrices far bigger than anything that fits in a computer, so nobody runs them, and the same is true of the 2.25 algorithm. Real libraries use schoolbook-style blocked code, sometimes with a few levels of Strassen. Where the exponent matters is in theory: many other problems (inverting a matrix, finding the determinant, counting triangles in a graph) cost n^ω up to constants, so ω is the exponent of a whole family. If the 2026 claim holds, then the line for ω = 2 is not just undiscovered but impossible in the formal arithmetic model, and the cost floor is at least half of n^(9/4) multiplications (for n = 100,000 that is about 10^11, against the trivial 10^10 needed just to read the input).
      </p>
    </div>
  );
}

/* ───────────── Container ───────────── */
export default function MatrixMultViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('strassen');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['strassen', 'timeline', 'cost'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['strassen', 'Strassen’s trick'], ['timeline', 'Exponent timeline'], ['cost', 'What the exponent costs']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of the matrix multiplication exponent">
      <div role="tablist" style={S.tabs} aria-label="Views">
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'strassen' && <StrassenView preset={preset} />}
        {mode === 'timeline' && <TimelineView preset={preset} />}
        {mode === 'cost' && <CostView preset={preset} />}
      </div>
    </section>
  );
}

const S: Record<string, CSSProperties> = {
  box: { width: '100%', maxWidth: 1000, margin: '1.5rem auto', padding: '1rem', background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 'var(--radius)', boxSizing: 'border-box', color: 'var(--text)' },
  tabs: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 },
  tab: { background: 'var(--bg-3)', color: 'var(--muted)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 999, padding: '6px 14px', cursor: 'pointer', fontSize: 14 },
  tabOn: { color: '#0e1116', background: 'var(--accent)', borderColor: 'var(--accent)', fontWeight: 600 },
  row: { display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 10 },
  lbl: { display: 'inline-flex', gap: 8, alignItems: 'center', fontSize: 14, color: 'var(--text)', flexWrap: 'wrap' },
  num: { color: 'var(--accent)', fontFamily: 'var(--mono)' },
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
  btn: { background: 'var(--bg-3)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer', fontSize: 14 },
  svg: { width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 },
  cards: { display: 'flex', gap: 12, flexWrap: 'wrap', margin: '0 0 10px' },
  card: { flex: '1 1 200px', background: 'var(--bg-3)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '8px 12px' },
  cardH: { fontSize: 13, color: 'var(--muted)' },
  cardV: { fontSize: 22, fontFamily: 'var(--mono)', color: 'var(--text)' },
  cardS: { fontSize: 12.5, color: 'var(--muted)' },
  legend: { listStyle: 'none', padding: 0, margin: '10px 0 0', display: 'grid', gap: 6, fontSize: 14 },
  sw: { display: 'inline-block', width: 12, height: 12, borderRadius: 6, marginRight: 8, verticalAlign: 'middle', boxSizing: 'border-box' },
  fs: { border: '1px solid var(--line)', borderRadius: 8, padding: '6px 10px', margin: 0 },
  legendTxt: { fontSize: 13, color: 'var(--muted)', padding: '0 4px' },
  mat: { display: 'grid', gridTemplateColumns: 'repeat(2, 84px)', gap: 8 },
  cellLbl: { display: 'flex', flexDirection: 'column', gap: 2, fontSize: 12, color: 'var(--muted)' },
  cellName: { fontFamily: 'var(--mono)' },
  inp: { width: '100%', boxSizing: 'border-box', background: 'var(--bg-3)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 6, padding: '4px 6px', fontFamily: 'var(--mono)', fontSize: 14 },
  two: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 },
  h: { fontSize: 14, fontWeight: 600, margin: '4px 0' },
  list: { listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 4, fontSize: 14 },
  li: { lineHeight: 1.45 },
  verdict: { marginTop: 10, borderWidth: 1, borderStyle: 'solid', borderRadius: 8, padding: '8px 12px', fontSize: 14, background: 'var(--bg)' },
  details: { marginTop: 10, fontSize: 14 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13.5 },
  th: { textAlign: 'left', padding: '4px 8px', borderBottom: '1px solid var(--line)', color: 'var(--muted)', fontWeight: 600 },
  td: { padding: '4px 8px', borderBottom: '1px solid var(--line)', verticalAlign: 'top' },
};
