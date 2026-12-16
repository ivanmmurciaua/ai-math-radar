import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';

import { url } from '../url';
import { Says, useVizShow } from './explain';

type Mode = 'map' | 'mzv' | 'points';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type ShowPreset = { n: number; tab: Mode; name?: string } | null;

const AMBER = '#f59e0b';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';
const PINK = '#f472b6';
const GREY = '#64748b';

/* ───────────── Tab 1: map of the twelve manuscripts of 2026-12-12 ───────────── */

type Lean = 'full' | 'part' | 'none';
interface MapNode {
  id: string;
  label: string;
  x: number;
  y: number;
  family: 382 | 383 | 384;
  derived?: boolean;
  lean: Lean;
  lines: string;       // what the Lean comparator files cover, per OpenAI's scope notes
  check: string;       // independent check found
  says: string;
  page?: string;       // site page, when there is one
}

const NODES: MapNode[] = [
  { id: 'tensor', label: 'Arithmetic tensor geometry', x: 8, y: 22, family: 382, lean: 'none',
    lines: 'The general tensor bounds are not stated in the Comparator files.', check: 'None found.',
    says: 'The theory OpenAI says its transcendence papers are built on: it grew out of the Euclidean geometry of tensors used in the November 24 matrix multiplication result.' },
  { id: 'adelic', label: 'Adelic comparison (Hodge)', x: 8, y: 82, family: 382, lean: 'none',
    lines: 'The adelic comparison of Hodge filtrations is not stated in the Comparator files.', check: 'None found.',
    says: 'A comparison between tensor norms at all places of a number field and Hodge filtrations, part of the same theory.' },
  { id: 'mono', label: 'Monodromy of periods', x: 8, y: 142, family: 382, lean: 'none',
    lines: 'The monodromy theorem for period relations is not stated in the Comparator files.', check: 'None found.',
    says: 'A statement about which algebraic relations among periods are forced by monodromy.' },
  { id: 'schanuel', label: "Schanuel's conjecture", x: 200, y: 22, family: 382, lean: 'full',
    lines: 'Complex and p-adic Schanuel are stated in Schanuel.lean and PadicSchanuel.lean.', check: 'Sutherland (MIT) replayed it: no check fails, and some whole-library runs were unfinished on the copy read (stamped 2026-12-12).',
    says: 'If z1..zn are linearly independent over the rationals, at least n of the 2n numbers zi and exp(zi) are algebraically independent.', page: '/problems/schanuel' },
  { id: 'epi', label: 'e and pi independent', x: 392, y: 22, family: 382, derived: true, lean: 'full',
    lines: 'AlgebraicIndependenceEPi.lean.', check: 'Sutherland (MIT) replayed it: no check fails, and some whole-library runs were unfinished on the copy read (stamped 2026-12-12).',
    says: 'A consequence named in the Lean scope note: e and pi are algebraically independent.' },
  { id: 'four', label: 'Four exponentials', x: 584, y: 22, family: 382, derived: true, lean: 'full',
    lines: 'FourExponentials.lean (complex), ComplexFourExponentials.lean (strong), PadicLogarithms.lean (p-adic).', check: 'Sutherland (MIT) replayed it: no check fails, and some whole-library runs were unfinished on the copy read (stamped 2026-12-12).',
    says: 'A consequence named in the announcement: the complex four exponentials conjecture follows from Schanuel.', page: '/problems/schanuel' },
  { id: 'leo', label: 'Leopoldt and Gross-Kuz’min', x: 200, y: 82, family: 382, lean: 'full',
    lines: 'Leopoldt rank formula and the Gross-Kuz’min local norm statement in PadicLogarithms.lean. Gross’s leading-term formula is not stated.', check: 'Sutherland (MIT) replayed it: no check fails, and some whole-library runs were unfinished on the copy read (stamped 2026-12-12).',
    says: 'Proves the weak p-adic Schanuel conjecture (p-adic logarithms of algebraic numbers) and deduces both regulator rank formulas for every number field and prime.' },
  { id: 'padic', label: 'p-adic Schanuel', x: 392, y: 82, family: 382, lean: 'full',
    lines: 'PadicSchanuel.lean: the bound on the transcendence degree and the rank of the exponential differentials.', check: 'Sutherland (MIT) replayed it: no check fails, and some whole-library runs were unfinished on the copy read (stamped 2026-12-12).',
    says: 'The full p-adic Schanuel conjecture on the disc of convergence of the exponential. Its proof uses the weak case proved in the Leopoldt paper.' },
  { id: 'odd', label: 'Odd zeta values, Zagier', x: 200, y: 142, family: 382, lean: 'full',
    lines: 'HoffmanBasis.lean (independence, basis over Q and the algebraic numbers) and ZagierMZV.lean (dimension formula over Q).', check: 'Sutherland (MIT) replayed it: no check fails, and some whole-library runs were unfinished on the copy read (stamped 2026-12-12).',
    says: 'Pi, zeta(3), zeta(5), ... are algebraically independent, and the multiple zeta values indexed by words in 2 and 3 are a basis, which gives Zagier’s dimension formula.' },
  { id: 'mt', label: 'Mumford-Tate (abelian)', x: 200, y: 202, family: 382, lean: 'none',
    lines: 'Not stated in the Comparator files (the scope note excludes it).', check: 'None found.',
    says: 'Galois and Hodge symmetry groups agree for abelian varieties over number fields at every prime, and for 1-motives over finitely generated fields. Manuscript only.', page: '/problems/hodge' },
  { id: 'vojta', label: 'Vojta, Bombieri-Lang', x: 200, y: 282, family: 383, lean: 'part',
    lines: 'Truncated Vojta (bounded degree), effective versions, Lang’s geometric conjecture and strong Bombieri-Lang are stated. The bound for curves in terms of genus and field alone is not.', check: 'Sutherland (MIT): every check passes (2026-12-15). A second Lean proof by Alpöge was checked too.',
    says: 'An effective form of Vojta’s truncated height inequality, Lang’s geometric conjecture and strong Bombieri-Lang over finitely generated fields of characteristic zero.' },
  { id: 'abc', label: 'The abc conjecture', x: 392, y: 282, family: 383, lean: 'full',
    lines: 'ClassicalABC.lean and EffectiveABC.lean: explicit bound, computable best constant, abc over number fields.', check: 'Sutherland (MIT): every check passes (2026-12-15). He says the meaning of the statements is a separate question.',
    says: 'For every epsilon there is an explicit K with c below K rad(abc)^(1+epsilon). The Vojta paper obtains effective abc on the line with three marked points.', page: '/problems/abc' },
  { id: 'zp', label: 'Effective Zilber-Pink', x: 200, y: 342, family: 383, lean: 'part',
    lines: 'A computable bound on the degrees of optimal subvarieties and an algorithm listing them (EffectiveZilberPink.lean).', check: 'Sutherland (MIT): every finished check passes, one long run left (2026-12-15).',
    says: 'For mixed Shimura varieties, the points of a subvariety lying on special subvarieties of too-large codimension sit in a proper closed subset whose degree is bounded recursively.' },
  { id: 'erh', label: 'Extended Riemann hypothesis', x: 200, y: 402, family: 384, lean: 'full',
    lines: 'ExtendedRiemannHypothesis.lean, 1,081 modules, 5 theorems checked against the axiom list.', check: 'Sutherland (MIT): every check passes, including kernel replays by two independent checkers. He stresses the statements are not audited by this.',
    says: 'Every zero of a Dedekind zeta function in the critical strip has real part 1/2, for every number field.', page: '/problems/riemann' },
  { id: 'rh', label: 'Riemann hypothesis', x: 392, y: 402, family: 384, derived: true, lean: 'full',
    lines: 'riemannHypothesis uses Mathlib’s RiemannHypothesis statement.', check: 'Also Lean-certified by Alpöge on 2026-11-21 (see the Riemann page).',
    says: 'The case of the rationals of the extended Riemann hypothesis.', page: '/problems/riemann' },
];

// B uses A: arrow from A to B. Only relations stated in the papers or the scope notes.
const EDGES: [string, string][] = [
  ['schanuel', 'epi'],
  ['schanuel', 'four'],
  ['leo', 'padic'],
  ['vojta', 'abc'],
  ['erh', 'rh'],
];

const W = 150;
const H = 36;
const LEAN_COLOR: Record<Lean, string> = { full: GREEN, part: AMBER, none: PINK };
const LEAN_LABEL: Record<Lean, string> = { full: 'Lean states the headline', part: 'Lean states part', none: 'No Lean statement' };

function MapView({ preset }: { preset: ShowPreset }) {
  const [sel, setSel] = useState('vojta');
  useEffect(() => {
    if (preset && preset.tab === 'map' && preset.name && NODES.some((n) => n.id === preset.name)) setSel(preset.name);
  }, [preset]);
  const node = NODES.find((n) => n.id === sel) ?? NODES[0];
  const byId = (id: string) => NODES.find((n) => n.id === id) as MapNode;
  return (
    <div>
      <Says
        see="The twelve manuscripts OpenAI posted on 2026-12-12 (rectangles) and a few results that follow from them (rounded). Colour is how much of the headline OpenAI's Lean files state. Arrows mean that the second result uses or follows from the first."
        tryThis="Click a result. Pink ones have no Lean statement at all. The others were replayed at MIT with no failure, though some long runs were unfinished."
      />
      <svg viewBox="0 0 760 450" style={S.svg} role="img" aria-label="Map of the twelve manuscripts of 2026-12-12 with their Lean coverage">
        <defs>
          <marker id="a26-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill={GREY} />
          </marker>
        </defs>
        <text x="8" y="14" fill="var(--muted)" fontSize="11">Family 382, tensor theory</text>
        <text x="200" y="14" fill="var(--muted)" fontSize="11">Family 382, transcendence</text>
        <text x="200" y="274" fill="var(--muted)" fontSize="11">Family 383, Diophantine</text>
        <text x="200" y="394" fill="var(--muted)" fontSize="11">Family 384</text>
        {EDGES.map(([a, b]) => {
          const A = byId(a);
          const B = byId(b);
          return <line key={a + b} x1={A.x + W} y1={A.y + H / 2} x2={B.x - 2} y2={B.y + H / 2} stroke={GREY} strokeWidth="1.5" markerEnd="url(#a26-arrow)" />;
        })}
        {NODES.map((n) => {
          const on = n.id === sel;
          return (
            <g key={n.id} onClick={() => setSel(n.id)} style={{ cursor: 'pointer' }} role="button" tabIndex={0}
               onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(n.id); } }}
               aria-label={n.label + ', ' + LEAN_LABEL[n.lean]}>
              <rect x={n.x} y={n.y} width={W} height={H} rx={n.derived ? 18 : 5} fill="var(--bg-3)"
                    stroke={LEAN_COLOR[n.lean]} strokeWidth={on ? 3.5 : 1.5} strokeDasharray={n.derived ? '4 3' : undefined} />
              <text x={n.x + W / 2} y={n.y + H / 2 + 4} textAnchor="middle" fill="var(--text)" fontSize={n.label.length > 24 ? 9.5 : 11}>{n.label}</text>
            </g>
          );
        })}
        <g transform="translate(560,150)">
          <text x="0" y="0" fill="var(--muted)" fontSize="11">Lean coverage of the headline</text>
          {(['full', 'part', 'none'] as Lean[]).map((l, i) => (
            <g key={l} transform={`translate(0,${14 + i * 18})`}>
              <rect width="14" height="10" rx="2" fill="none" stroke={LEAN_COLOR[l]} strokeWidth="2" />
              <text x="20" y="9" fill="var(--text)" fontSize="11">{LEAN_LABEL[l]}</text>
            </g>
          ))}
          <text x="0" y="82" fill="var(--muted)" fontSize="10">Dashed: a consequence, not a manuscript</text>
        </g>
      </svg>
      <div style={S.card}>
        <div style={{ fontSize: 15, fontWeight: 600 }}>{node.label} <span style={{ color: LEAN_COLOR[node.lean], fontSize: 13 }}>({LEAN_LABEL[node.lean]})</span></div>
        <p style={S.p}>{node.says}</p>
        <p style={S.p}><b style={S.b}>Lean:</b> {node.lines}</p>
        <p style={S.p}><b style={S.b}>Independent check:</b> {node.check}</p>
        {node.page && <p style={S.p}><a href={url(node.page)} style={{ color: 'var(--accent)' }}>Open the page on this site</a></p>}
      </div>
      <p style={S.cap}>
        Lean coverage is read from the scope notes lean/docs/382.md and 383.md and from the Comparator file list in openai/math; the statements were not audited here. Only relations stated in the papers or the scope notes are drawn as arrows. The tensor-theory column is described by OpenAI as the common foundation, but its exact use in each paper was not traced.
      </p>
    </div>
  );
}

/* ───────────── Tab 2: Zagier's numbers and words in 2 and 3 ───────────── */

/** d_0 = 1, d_1 = 0, d_2 = 1, d_k = d_(k-2) + d_(k-3). */
function zagier(maxW: number): number[] {
  const d: number[] = [];
  for (let k = 0; k <= maxW; k++) {
    if (k === 0) d.push(1);
    else if (k === 1) d.push(0);
    else if (k === 2) d.push(1);
    else d.push(d[k - 2] + d[k - 3]);
  }
  return d;
}

/** All words in {2,3} with letter sum w (compositions of w into 2s and 3s). */
function words23(w: number): string[] {
  const out: string[] = [];
  const rec = (rest: number, acc: string) => {
    if (rest === 0) { out.push(acc); return; }
    if (rest >= 2) rec(rest - 2, acc + '2');
    if (rest >= 3) rec(rest - 3, acc + '3');
  };
  rec(w, '');
  return out;
}

const MAXW = 24;

function MzvView({ preset }: { preset: ShowPreset }) {
  const [w, setW] = useState(12);
  useEffect(() => {
    if (preset && preset.tab === 'mzv' && preset.name) {
      const m = /^w(\d+)$/.exec(preset.name);
      if (m) setW(Math.min(MAXW, Number(m[1])));
    }
  }, [preset]);
  const d = useMemo(() => zagier(MAXW), []);
  const counts = useMemo(() => Array.from({ length: MAXW + 1 }, (_, k) => words23(k).length), []);
  const words = useMemo(() => words23(w), [w]);
  const same = d.every((v, k) => v === counts[k]);
  const admissible = w >= 2 ? 2 ** (w - 2) : 0;
  const maxBar = d[MAXW];
  return (
    <div>
      <Says
        see="Zagier's numbers d_k, the conjectured dimension of the space spanned by all multiple zeta values of weight k, built by d_k = d_(k-2) + d_(k-3). Next to them, the count of words made of the letters 2 and 3 whose letters add up to k."
        tryThis="Slide the weight to 12: twelve words, while there are 1024 admissible indices of that weight. The two rows agree for every weight."
      />
      <div style={S.row}>
        <label style={S.lbl}>Weight k <input type="range" min={0} max={MAXW} value={w} onChange={(e) => setW(Number(e.target.value))} aria-label="Weight" /> <span style={S.num}>{w}</span></label>
      </div>
      <div style={S.cards}>
        <div style={S.card}><div style={S.cardH}>d_k by the recurrence</div><div style={S.cardV}>{d[w]}</div><div style={S.cardS}>d_{w} = {w >= 3 ? `d_${w - 2} + d_${w - 3} = ${d[w - 2]} + ${d[w - 3]}` : 'a starting value'}</div></div>
        <div style={S.card}><div style={S.cardH}>words in 2 and 3 of weight k</div><div style={S.cardV}>{counts[w]}</div><div style={S.cardS}>{same ? 'equal to d_k for every k up to ' + MAXW : 'MISMATCH'}</div></div>
        <div style={S.card}><div style={S.cardH}>admissible indices of weight k</div><div style={S.cardV}>{admissible}</div><div style={S.cardS}>2^(k-2): the many values the basis must span</div></div>
      </div>
      <svg viewBox="0 0 760 150" style={S.svg} role="img" aria-label="Bar chart of Zagier's numbers by weight">
        {d.map((v, k) => {
          const bw = 760 / (MAXW + 1);
          const h = Math.max(2, Math.sqrt(v / maxBar) * 110);
          return (
            <g key={k} onClick={() => setW(k)} style={{ cursor: 'pointer' }}>
              <rect x={k * bw + 3} y={125 - h} width={bw - 6} height={h} rx={2} fill={k === w ? AMBER : BLUE} opacity={k === w ? 1 : 0.7} />
              <text x={k * bw + bw / 2} y={140} textAnchor="middle" fill="var(--muted)" fontSize="9">{k}</text>
              {(k === w || v >= 100) && <text x={k * bw + bw / 2} y={125 - h - 3} textAnchor="middle" fill="var(--text)" fontSize="9">{v}</text>}
            </g>
          );
        })}
        <text x="6" y="12" fill="var(--muted)" fontSize="10">bar height is the square root of d_k, so small weights stay visible</text>
      </svg>
      <div style={S.card}>
        <div style={S.cardH}>The basis in weight {w}: words in 2 and 3 (each word u stands for the value zeta(u))</div>
        <div style={{ fontFamily: 'var(--mono)', fontSize: 13, lineHeight: 1.7, wordBreak: 'break-all' }}>
          {w === 0 ? 'the empty word, value 1' : words.length === 0 ? 'none: there is no word of weight 1' : words.slice(0, 40).join('  ')}
          {words.length > 40 ? `  ... and ${words.length - 40} more` : ''}
        </div>
      </div>
      <p style={S.cap}>
        Recurrence and the count of 12 words in weight 12 follow the paper "Algebraic independence of odd zeta values" (OpenAI, 2026-12-09); the numbers 1, 0, 1, 1, 1, 2, 2, 3, 4, 5, 7, 9, 12 are the ones listed in DeepMind's formal-conjectures (ZagierMZV.lean), where Zagier's conjecture was still marked open at the time of writing. Terasoma and Goncharov proved that d_k is an upper bound. The claim is that the lower bound holds too.
      </p>
    </div>
  );
}

/* ───────────── Tab 3: rational points on curves of genus 0, 1 and 2 ───────────── */

interface Curve { id: string; genus: number; name: string; eq: string; f: (a: number, b: number) => number; note: string }
const CURVES: Curve[] = [
  { id: 'g0', genus: 0, name: 'Circle', eq: 'w² = a² + b²', f: (a, b) => a * a + b * b, note: 'Genus 0: infinitely many points, all from one formula (Pythagorean triples).' },
  { id: 'g1', genus: 1, name: 'Elliptic curve', eq: 'w² = a³b − 2b⁴ (that is y² = x³ − 2)', f: (a, b) => a ** 3 * b - 2 * b ** 4, note: 'Genus 1: infinitely many points here (rank at least 1, from (3, 5)), but they thin out fast. Other curves of genus 1 have finitely many.' },
  { id: 'g2', genus: 2, name: 'Genus 2 curve', eq: 'w² = ab(a⁴ − b⁴) (that is y² = x⁵ − x)', f: (a, b) => a * b * (a ** 4 - b ** 4), note: 'Genus 2: Faltings proved the number of points is finite. The search finds the four obvious x-values and nothing else.' },
];

function gcd(a: number, b: number): number {
  a = Math.abs(a); b = Math.abs(b);
  while (b) { [a, b] = [b, a % b]; }
  return a;
}

/** Points (a : b) with b >= 0, coprime, such that f(a, b) is a perfect square; each gives w and -w. */
function search(f: (a: number, b: number) => number, Hmax: number): { a: number; b: number; w: number }[] {
  const out: { a: number; b: number; w: number }[] = [];
  for (let b = 0; b <= Hmax; b++) {
    for (let a = -Hmax; a <= Hmax; a++) {
      if (gcd(a, b) !== 1) continue;
      if (b === 0 && a !== 1) continue;
      const v = f(a, b);
      if (v < 0) continue;
      const s = Math.round(Math.sqrt(v));
      if (s * s === v) out.push({ a, b, w: s });
    }
  }
  return out;
}

function PointsView({ preset }: { preset: ShowPreset }) {
  const [cid, setCid] = useState('g1');
  const [hmax, setHmax] = useState(100);
  useEffect(() => {
    if (preset && preset.tab === 'points' && preset.name && CURVES.some((c) => c.id === preset.name)) setCid(preset.name);
  }, [preset]);
  const curve = CURVES.find((c) => c.id === cid) as Curve;
  const sizes = [10, 30, 100, 300, 400];
  const found = useMemo(() => search(curve.f, hmax), [curve, hmax]);
  const total = found.reduce((s, p) => s + (p.w === 0 ? 1 : 2), 0);
  const series = useMemo(() => sizes.map((h) => {
    const r = search(curve.f, h);
    return { h, n: r.reduce((s, p) => s + (p.w === 0 ? 1 : 2), 0) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [curve]);
  const top = Math.max(...series.map((s) => s.n), 1);
  return (
    <div>
      <Says
        see="A search for rational points (a : b) on three curves, up to a height limit, where w is a whole number. A point and its mirror (w and minus w) both count."
        tryThis="Raise the height limit on each curve. The circle keeps producing points, the elliptic curve adds one now and then, and the genus 2 curve stays put."
      />
      <div style={S.row}>
        {CURVES.map((c) => (
          <button key={c.id} onClick={() => setCid(c.id)} style={{ ...S.btn, ...(cid === c.id ? S.btnOn : null) }}>Genus {c.genus}: {c.name}</button>
        ))}
        <label style={S.lbl}>Height limit <input type="range" min={5} max={400} step={5} value={hmax} onChange={(e) => setHmax(Number(e.target.value))} aria-label="Height limit" /> <span style={S.num}>{hmax}</span></label>
      </div>
      <p style={{ ...S.p, fontFamily: 'var(--mono)' }}>{curve.eq}</p>
      <div style={S.cards}>
        <div style={S.card}><div style={S.cardH}>points found, height at most {hmax}</div><div style={S.cardV}>{total}</div><div style={S.cardS}>{found.length} values of (a : b)</div></div>
        <div style={S.card}><div style={S.cardH}>what the theory says</div><div style={{ ...S.cardV, fontSize: 18 }}>{curve.genus === 2 ? 'finite (Faltings)' : 'infinite here'}</div><div style={S.cardS}>a search can never prove finiteness</div></div>
      </div>
      <svg viewBox="0 0 760 140" style={S.svg} role="img" aria-label="Points found against the height limit">
        {series.map((s, i) => {
          const bw = 760 / series.length;
          const h = (s.n / top) * 95;
          return (
            <g key={s.h}>
              <rect x={i * bw + 30} y={110 - h} width={bw - 60} height={Math.max(h, 1)} fill={s.h === hmax ? AMBER : BLUE} opacity={0.8} />
              <text x={i * bw + bw / 2} y={110 - h - 4} textAnchor="middle" fill="var(--text)" fontSize="11">{s.n}</text>
              <text x={i * bw + bw / 2} y={128} textAnchor="middle" fill="var(--muted)" fontSize="11">height {s.h}</text>
            </g>
          );
        })}
      </svg>
      <div style={S.card}>
        <div style={S.cardH}>Values of (a : b : w) found</div>
        <div style={{ fontFamily: 'var(--mono)', fontSize: 12.5, lineHeight: 1.6, wordBreak: 'break-all' }}>
          {found.slice(0, 36).map((p) => `(${p.a}:${p.b}:${p.w})`).join('  ')}{found.length > 36 ? `  ... and ${found.length - 36} more` : ''}
        </div>
      </div>
      <p style={S.cap}>
        {curve.note} Faltings proved Mordell's conjecture (finitely many points on every curve of genus 2 or more) in 1983. Dimitrov, Gao and Habegger (arXiv:2001.10276) bound the number of points by a function of the genus, the degree of the number field and the Mordell-Weil rank. OpenAI's claim, through Caporaso, Harris and Mazur, is a bound that depends on the genus and the number field alone; their Lean files do not state that bound.
      </p>
    </div>
  );
}

/* ───────────── Container ───────────── */

export default function Arithmetic2026Viz() {
  const [mode, setMode] = useState<Mode>('map');
  const [preset, setPreset] = useState<ShowPreset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['map', 'mzv', 'points'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [
    ['map', 'Map of the results'],
    ['mzv', 'Multiple zeta values'],
    ['points', 'Rational points on curves'],
  ];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of the December 2026 arithmetic claims">
      <div role="tablist" style={S.tabs} aria-label="Views">
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'map' && <MapView preset={preset} />}
        {mode === 'mzv' && <MzvView preset={preset} />}
        {mode === 'points' && <PointsView preset={preset} />}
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
  p: { margin: '4px 0', fontSize: 14, lineHeight: 1.5, color: 'var(--text)' },
  b: { color: 'var(--accent)' },
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
  btn: { background: 'var(--bg-3)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer', fontSize: 14 },
  btnOn: { background: 'var(--accent)', color: '#0e1116', fontWeight: 600 },
  svg: { width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 },
  cards: { display: 'flex', gap: 12, flexWrap: 'wrap', margin: '10px 0' },
  card: { flex: '1 1 200px', background: 'var(--bg-3)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '8px 12px', margin: '6px 0' },
  cardH: { fontSize: 13, color: 'var(--muted)' },
  cardV: { fontSize: 24, fontFamily: 'var(--mono)', color: 'var(--text)' },
  cardS: { fontSize: 12.5, color: 'var(--muted)' },
};
