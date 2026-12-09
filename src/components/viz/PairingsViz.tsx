import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'toy' | 'bls' | 'sec';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const MONO = 'var(--mono)';
const AMBER = '#f59e0b';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';
const PINK = '#f472b6';
const GREY = '#64748b';

/*
 * The pairing below is a real reduced Tate pairing, computed with Miller's algorithm in F_{p^2} with BigInt.
 * Checked in Node before publishing (p = 12107, r = 1009): e(P,Q) has order r and is not 1; 300 random pairs (a, b)
 * satisfied e(aP, bQ) = e(P,Q)^(ab); additivity e(A+B, Q) = e(A,Q) e(B,Q) held on 100 trials; and the MOV identity
 * e(P, aP) = e(P,P)^a held. There is no external test vector for this toy curve, so those algebraic identities are the test.
 */
/* ───────────── Toy pairing: Tate pairing on y^2 = x^3 + x over F_p, p = 3 mod 4 ───────────── */

type Fp2 = [bigint, bigint]; // a + b i, with i^2 = -1
type Pt = { x: bigint; y: bigint } | null; // null is the point at infinity

const mod = (a: bigint, p: bigint): bigint => ((a % p) + p) % p;
function powBig(b: bigint, e: bigint, p: bigint): bigint {
  let r = 1n;
  let x = mod(b, p);
  let k = e;
  while (k > 0n) {
    if (k & 1n) r = (r * x) % p;
    x = (x * x) % p;
    k >>= 1n;
  }
  return r;
}
const invp = (a: bigint, p: bigint): bigint => powBig(a, p - 2n, p);

const f2mul = (u: Fp2, v: Fp2, p: bigint): Fp2 => [mod(u[0] * v[0] - u[1] * v[1], p), mod(u[0] * v[1] + u[1] * v[0], p)];
const f2sub = (u: Fp2, v: Fp2, p: bigint): Fp2 => [mod(u[0] - v[0], p), mod(u[1] - v[1], p)];
function f2pow(u: Fp2, e: bigint, p: bigint): Fp2 {
  let r: Fp2 = [1n, 0n];
  let x = u;
  let k = e;
  while (k > 0n) {
    if (k & 1n) r = f2mul(r, x, p);
    x = f2mul(x, x, p);
    k >>= 1n;
  }
  return r;
}
const f2eq = (u: Fp2, v: Fp2): boolean => u[0] === v[0] && u[1] === v[1];
const f2one = (u: Fp2): boolean => u[0] === 1n && u[1] === 0n;

/** Chord-and-tangent addition on y^2 = x^3 + x (a = 1). */
function ecAdd(P: Pt, Q: Pt, p: bigint): Pt {
  if (!P) return Q;
  if (!Q) return P;
  if (P.x === Q.x && mod(P.y + Q.y, p) === 0n) return null;
  const lam = P.x === Q.x ? mod((3n * P.x * P.x + 1n) * invp(2n * P.y, p), p) : mod((Q.y - P.y) * invp(Q.x - P.x, p), p);
  const x3 = mod(lam * lam - P.x - Q.x, p);
  return { x: x3, y: mod(lam * (P.x - x3) - P.y, p) };
}
function ecMul(k: bigint, P: Pt, p: bigint): Pt {
  let R: Pt = null;
  let A = P;
  let e = k;
  while (e > 0n) {
    if (e & 1n) R = ecAdd(R, A, p);
    A = ecAdd(A, A, p);
    e >>= 1n;
  }
  return R;
}

/** Line through T and S (tangent if T = S) evaluated at the distorted point (-xq, i*yq), as an element of F_{p^2}. */
function lineAt(T: { x: bigint; y: bigint }, S: { x: bigint; y: bigint }, Q: { x: bigint; y: bigint }, p: bigint): Fp2 {
  const lam = T.x === S.x && T.y === S.y ? mod((3n * T.x * T.x + 1n) * invp(2n * T.y, p), p) : mod((S.y - T.y) * invp(S.x - T.x, p), p);
  // l = (Y - T.y) - lam (X - T.x) with X = -xq (in F_p) and Y = i yq
  const re = mod(-T.y - lam * (mod(-Q.x, p) - T.x), p);
  return [re, Q.y];
}

/**
 * Reduced Tate pairing e(P, Q) = f_{r,P}(phi(Q))^((p^2 - 1) / r), where phi(x, y) = (-x, i y) is the distortion map.
 * Both P and Q have order r, r | p + 1. Vertical lines lie in F_p and are killed by the final exponentiation (p - 1 divides the exponent),
 * so Miller's loop only multiplies the non-vertical lines.
 */
function pairing(P: Pt, Q: Pt, r: bigint, p: bigint): Fp2 {
  if (!P || !Q) return [1n, 0n];
  let f: Fp2 = [1n, 0n];
  let T: Pt = P;
  const bits = r.toString(2);
  for (let i = 1; i < bits.length; i++) {
    f = f2mul(f2mul(f, f, p), lineAt(T as { x: bigint; y: bigint }, T as { x: bigint; y: bigint }, Q, p), p);
    T = ecAdd(T, T, p);
    if (bits[i] === '1') {
      if (T && !(T.x === P.x)) f = f2mul(f, lineAt(T, P, Q, p), p);
      T = ecAdd(T, P, p);
    }
  }
  return f2pow(f, (p * p - 1n) / r, p);
}

/* ───────────── Toy parameters ───────────── */

const R = 1009n; // prime order of the subgroup
const P_FIELD = 12107n; // 4 * 1009 * 3 - 1, prime, = 3 mod 4, so y^2 = x^3 + x is supersingular with p + 1 points
const COFACTOR = (P_FIELD + 1n) / R;
const NUM_BASE = 6;

/** A few points of order r, found by clearing the cofactor of random curve points. */
const BASE_POINTS: { x: bigint; y: bigint }[] = (() => {
  const out: { x: bigint; y: bigint }[] = [];
  for (let x = 1n; out.length < NUM_BASE; x++) {
    const rhs = mod(x * x * x + x, P_FIELD);
    if (powBig(rhs, (P_FIELD - 1n) / 2n, P_FIELD) !== 1n) continue;
    const y = powBig(rhs, (P_FIELD + 1n) / 4n, P_FIELD);
    const pt = ecMul(COFACTOR, { x, y }, P_FIELD);
    if (pt) out.push(pt);
  }
  return out;
})();

const fmt2 = (u: Fp2): string => `${u[0]} + ${u[1]}i`;
const fmtPt = (P: Pt): string => (P ? `(${P.x}, ${P.y})` : 'O');
const pair = (P: Pt, Q: Pt): Fp2 => pairing(P, Q, R, P_FIELD);
const mulPt = (k: bigint, P: Pt): Pt => ecMul(k, P, P_FIELD);

/* ───────────── Tab 1: bilinearity live ───────────── */

function ToyView({ preset }: { preset: Preset }): ReactElement {
  const [a, setA] = useState(37);
  const [b, setB] = useState(412);
  const [bi, setBi] = useState(0);
  const P0 = BASE_POINTS[bi % NUM_BASE];
  const Q0 = BASE_POINTS[(bi + 1) % NUM_BASE];
  const A = BigInt(a);
  const B = BigInt(b);

  // presets from a "see it" link: the starting numbers, or very different ones on other base points
  useEffect(() => {
    if (!preset || preset.tab !== 'toy') return;
    if (preset.name === 'other-numbers') { setA(999); setB(3); setBi(2); } else { setA(37); setB(412); setBi(0); }
  }, [preset]);

  const res = useMemo(() => {
    const aP = mulPt(A, P0);
    const bQ = mulPt(B, Q0);
    const base = pair(P0, Q0);
    const lhs = pair(aP, bQ);
    const rhs = f2pow(base, (A * B) % R, P_FIELD);
    const mov = pair(P0, aP);
    const movRhs = f2pow(pair(P0, P0), A, P_FIELD);
    return { aP, bQ, base, lhs, rhs, ok: f2eq(lhs, rhs), mov, movOk: f2eq(mov, movRhs), nondeg: !f2one(base) };
  }, [A, B, P0, Q0]);

  return (
    <div>
      <Says
        see="Two secret numbers, a and b, hidden inside two points. A magic box compares the hidden points and gives one answer. Two lines of numbers below must match."
        tryThis="Move the a and b sliders to anything you like, then press 'Next base points'. Notice the two answers always match, even though the box never sees a or b."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          a = <span style={S.num}>{a}</span>
          <input type="range" min={1} max={1008} step={1} value={a} aria-label="Scalar a" onChange={(e) => setA(Number(e.target.value))} />
        </label>
        <label style={S.lbl}>
          b = <span style={S.num}>{b}</span>
          <input type="range" min={1} max={1008} step={1} value={b} aria-label="Scalar b" onChange={(e) => setB(Number(e.target.value))} />
        </label>
        <button style={S.btn} onClick={() => setBi(bi + 1)}>Next base points P, Q</button>
      </div>
      <div style={S.cards}>
        <div style={S.card}><div style={S.cardH}>Curve and field</div><div style={{ ...S.cardV, fontSize: 15 }}>y² = x³ + x over F_{String(P_FIELD)}</div><div style={S.cardS}>p = {String(P_FIELD)} ≡ 3 mod 4, so p + 1 = {String(P_FIELD + 1n)} points; subgroup order r = {String(R)}; embedding degree k = 2</div></div>
        <div style={S.card}><div style={S.cardH}>P and Q (order r)</div><div style={{ ...S.cardV, fontSize: 15 }}>P = {fmtPt(P0)}</div><div style={{ ...S.cardV, fontSize: 15 }}>Q = {fmtPt(Q0)}</div></div>
        <div style={S.card}><div style={S.cardH}>aP and bQ</div><div style={{ ...S.cardV, fontSize: 15 }}>{fmtPt(res.aP)}</div><div style={{ ...S.cardV, fontSize: 15 }}>{fmtPt(res.bQ)}</div></div>
      </div>
      <div style={S.detail} aria-live="polite" role="status">
        <div>e(P, Q) = <span style={S.num}>{fmt2(res.base)}</span> in F_p², a number of order r (not 1: {res.nondeg ? 'non-degenerate' : 'degenerate!'}).</div>
        <div style={{ marginTop: 6 }}>Left side, pairing the multiples: e(aP, bQ) = <span style={S.num}>{fmt2(res.lhs)}</span></div>
        <div>Right side, powering the base value: e(P, Q)^(ab mod r) = <span style={S.num}>{fmt2(res.rhs)}</span></div>
        <div style={{ marginTop: 6, color: res.ok ? GREEN : PINK }}>{res.ok ? 'Equal: e(aP, bQ) = e(P, Q)^(ab). The exponents moved out of the curve and multiplied.' : 'Not equal (this should never happen).'}</div>
        <div style={{ marginTop: 10 }}>
          The MOV idea on this toy: Q' = aP is a public point whose log a is secret. Pair it with P: e(P, aP) = <span style={S.num}>{fmt2(res.mov)}</span>, which equals e(P, P)^a ({res.movOk ? 'checked' : 'mismatch'}). Finding a from that is a discrete log in F_p², which is a different, easier problem for small k. That is how pairings broke discrete logs on supersingular curves in 1993.
        </div>
      </div>
      <p style={S.cap}>
        This is a real reduced Tate pairing, computed by Miller's algorithm in F_p² with BigInt, using the distortion map (x, y) → (−x, i·y) so that P and Q can be taken from the same subgroup. It is a toy: p has 14 bits and r = 1009, so anyone can take the discrete log of aP by trying 1,009 values. Real pairing groups (BLS12-381, BN254) have 255-bit prime-order subgroups and are not supersingular curves of embedding degree 2.
      </p>
    </div>
  );
}

/* ───────────── Tab 2: BLS aggregation ───────────── */

const G = BASE_POINTS[0];

/** Toy hash of a message to a nonzero scalar below r (FNV-1a). Real BLS hashes to a curve point with no known discrete log. */
function hashScalar(s: string): bigint {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return BigInt(h % Number(R - 1n)) + 1n;
}

function fmtBytes(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)} MB`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)} KB`;
  return `${n} bytes`;
}

function BlsView({ preset }: { preset: Preset }): ReactElement {
  const [n, setN] = useState(4);
  const [seed, setSeed] = useState(1);
  const [tamper, setTamper] = useState(false);
  const [big, setBig] = useState(1000);

  // presets from a "see it" link: many signatures folded into one, or a folded signature that was tampered with
  useEffect(() => {
    if (!preset || preset.tab !== 'bls') return;
    setSeed(1);
    if (preset.name === 'tamper') { setN(4); setTamper(true); } else { setN(6); setTamper(false); setBig(1000); }
  }, [preset]);

  const sim = useMemo(() => {
    const rows = [];
    let agg: Pt = null;
    let rhs: Fp2 = [1n, 0n];
    for (let i = 0; i < n; i++) {
      const sk = BigInt(((seed * 7919 + i * 104729 + 17) % 1007) + 1);
      const pk = mulPt(sk, G);
      const H = mulPt(hashScalar(`message ${i + 1}`), G); // toy: the discrete log of H is known, so this is insecure
      const sig = mulPt(sk, H);
      rows.push({ sk, pk, H, sig });
      agg = ecAdd(agg, sig, P_FIELD);
      rhs = f2mul(rhs, pair(H, pk), P_FIELD);
    }
    if (tamper && agg) agg = ecAdd(agg, G, P_FIELD);
    const lhs = pair(agg, G);
    return { rows, agg, lhs, rhs, ok: f2eq(lhs, rhs) };
  }, [n, seed, tamper]);

  const sigs = 96 * big;
  const pks = 48 * big;

  return (
    <div>
      <Says
        see="A table of signers, each with their own signature, and below it one single combined signature. A check line says whether the combined one is accepted."
        tryThis="Add signers with the slider and see that the combined signature stays one point. Then press 'Tamper with the aggregate' and watch the check turn into a rejection."
      />
      <h3 style={S.h3}>Live toy: n signers, one aggregate signature, one equation</h3>
      <div style={S.row}>
        <label style={S.lbl}>
          Signers n = <span style={S.num}>{n}</span>
          <input type="range" min={1} max={6} step={1} value={n} aria-label="Number of signers in the toy" onChange={(e) => setN(Number(e.target.value))} />
        </label>
        <button style={S.btn} onClick={() => setSeed(seed + 1)}>New secret keys</button>
        <button style={S.btn} onClick={() => setTamper(!tamper)}>{tamper ? 'Undo tampering' : 'Tamper with the aggregate'}</button>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={S.table}>
          <thead>
            <tr><th style={S.th}>Signer</th><th style={S.th}>Message</th><th style={S.th}>Public key sk·G</th><th style={S.th}>Signature sk·H(m)</th></tr>
          </thead>
          <tbody>
            {sim.rows.map((r, i) => (
              <tr key={i}>
                <td style={S.td}>{i + 1}</td>
                <td style={S.td}>message {i + 1}</td>
                <td style={S.td}>{fmtPt(r.pk)}</td>
                <td style={S.td}>{fmtPt(r.sig)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={S.detail} aria-live="polite" role="status">
        <div>Aggregate signature (the sum of the {n} signatures, one point): <span style={S.num}>{fmtPt(sim.agg)}</span></div>
        <div style={{ marginTop: 6 }}>Check: e(aggregate, G) = <span style={S.num}>{fmt2(sim.lhs)}</span></div>
        <div>and the product of e(H(m_i), pk_i) = <span style={S.num}>{fmt2(sim.rhs)}</span></div>
        <div style={{ marginTop: 6, color: sim.ok ? GREEN : PINK }}>{sim.ok ? 'Equal: the aggregate verifies. It works because e(sk·H, G) = e(H, sk·G) by bilinearity.' : 'Different: the aggregate is rejected.'}</div>
      </div>
      <p style={S.cap}>
        The check above uses the toy pairing of the first tab. It is insecure on purpose: the message hash is computed as h·G, so its discrete log is known, and the group has only 1,009 elements. Real BLS hashes the message to a curve point with unknown discrete log.
      </p>

      <h3 style={{ ...S.h3, marginTop: 22 }}>The real sizes, BLS12-381</h3>
      <div style={S.row}>
        <label style={S.lbl}>
          Signers n = <span style={S.num}>{big.toLocaleString('en-US')}</span>
          <input type="range" min={1} max={100000} step={1} value={big} aria-label="Number of signers for the size comparison" onChange={(e) => setBig(Number(e.target.value))} />
        </label>
      </div>
      <div style={S.cards}>
        <div style={S.card}><div style={S.cardH}>n separate signatures (96 bytes each)</div><div style={S.cardV}>{fmtBytes(sigs)}</div><div style={S.cardS}>checking them one by one takes 2n = {(2 * big).toLocaleString('en-US')} pairings</div></div>
        <div style={S.card}><div style={S.cardH}>one aggregate signature</div><div style={{ ...S.cardV, color: GREEN }}>96 bytes</div><div style={S.cardS}>distinct messages: n + 1 = {(big + 1).toLocaleString('en-US')} pairings; same message: public keys are added first, then 2 pairings</div></div>
        <div style={S.card}><div style={S.cardH}>n public keys (48 bytes each)</div><div style={S.cardV}>{fmtBytes(pks)}</div><div style={S.cardS}>aggregation shrinks the signatures, not the list of keys</div></div>
      </div>
      <p style={S.cap}>
        Sizes are the compressed encodings for the minimal-pubkey-size variant in the IETF BLS signature draft (public keys in G1, 48 bytes; signatures in G2, 96 bytes). The pairing counts are from the same draft (n + 1 instead of 2n for n signatures) and from its verification equation for a common message. The draft is an Informational IRTF draft, not a standard.
      </p>
    </div>
  );
}

/* ───────────── Tab 3: security levels ───────────── */

interface Bar {
  label: string;
  bits: number;
  col: string;
  src: string;
}
const BARS: Bar[] = [
  { label: 'BN254 as designed', bits: 128, col: GREY, src: 'widely adopted as a 128-bit curve (IETF draft)' },
  { label: 'BN254 after exTNFS', bits: 100, col: PINK, src: 'about 100 bits (IETF draft, citing Barbulescu and Duquesne)' },
  { label: 'BN254, 2017 estimate', bits: 110, col: AMBER, src: 'near 110 bits, conservative (Zcash post, March 2017)' },
  { label: 'BLS12-381', bits: 126, col: BLUE, src: 'about 126 bits (IETF draft)' },
  { label: 'BN462', bits: 134, col: GREEN, src: '134 bits (IETF draft)' },
];

function SecView({ preset }: { preset: Preset }): ReactElement {
  const [quantum, setQuantum] = useState(false);
  // presets from a "see it" link: the classical bars, or the quantum attacker
  useEffect(() => {
    if (!preset || preset.tab !== 'sec') return;
    setQuantum(preset.name === 'quantum');
  }, [preset]);
  const W = 640;
  const barH = 30;
  const gap = 14;
  const left = 150;
  const top = 24;
  const H = top + BARS.length * (barH + gap) + 30;
  const scale = (W - left - 20) / 160;
  const x = (v: number) => left + v * scale;

  return (
    <div>
      <Says
        see="Bars showing how many 'bits of safety' each pairing curve is believed to have. Longer is safer. The green dashed line is the usual target of 128."
        tryThis="Compare the pink BN254 bar with the blue BLS12-381 bar. Then press 'Quantum attacker' and notice that all the bars fade, because none of them holds up."
      />
      <div style={S.row}>
        <button style={{ ...S.btn, ...(quantum ? null : S.btnOn) }} onClick={() => setQuantum(false)}>Classical attacker</button>
        <button style={{ ...S.btn, ...(quantum ? S.btnOn : null) }} onClick={() => setQuantum(true)}>Quantum attacker (Shor)</button>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Bar chart of estimated classical security levels in bits: BN254 as designed 128, BN254 after the exTNFS attack about 100, BN254 by a 2017 estimate about 110, BLS12-381 about 126, BN462 134, against a 128-bit target line." style={S.svg}>
        {[0, 32, 64, 96, 128, 160].map((v) => (
          <g key={v}>
            <line x1={x(v)} x2={x(v)} y1={top - 6} y2={H - 26} stroke="var(--line)" />
            <text x={x(v)} y={H - 10} textAnchor="middle" fontSize="11" fill="var(--muted)" fontFamily={MONO}>{v}</text>
          </g>
        ))}
        <line x1={x(128)} x2={x(128)} y1={top - 8} y2={H - 26} stroke={GREEN} strokeDasharray="4 4" strokeWidth="1.5" />
        <text x={x(128) + 4} y={top - 10} fontSize="11" fill={GREEN}>128-bit target</text>
        {BARS.map((b, i) => {
          const y = top + i * (barH + gap);
          return (
            <g key={b.label} opacity={quantum ? 0.25 : 1}>
              <text x={left - 8} y={y + barH / 2 + 4} textAnchor="end" fontSize="12" fill="var(--text)">{b.label}</text>
              <rect x={x(0)} y={y} width={b.bits * scale} height={barH} fill={b.col} rx="3" />
              <text x={x(b.bits) - 6} y={y + barH / 2 + 4} textAnchor="end" fontSize="12" fill="#0e1116" fontFamily={MONO}>{b.bits}</text>
            </g>
          );
        })}
        {quantum && (
          <text x={W / 2} y={H / 2} textAnchor="middle" fontSize="15" fill={PINK}>Shor: polynomial time, the bit counts stop mattering</text>
        )}
      </svg>
      <ul style={S.legend}>
        {BARS.map((b) => (
          <li key={b.label}><span style={{ display: 'inline-block', width: 12, height: 12, background: b.col, borderRadius: 2, marginRight: 8 }} aria-hidden="true" />{b.label}: <span style={S.num}>{b.bits}</span> bits, {b.src}</li>
        ))}
      </ul>
      <div style={S.detail} aria-live="polite" role="status">
        {quantum
          ? 'A large quantum computer running Shor’s algorithm computes discrete logarithms in the pairing groups in polynomial time, exactly as for ECDLP. Enlarging the curve does not help the way it does against classical attacks, and no pairing curve is post-quantum. The resource estimates for 256-bit ECDLP are on the ECDLP page of this site; I have not found a published estimate specific to BLS12-381.'
          : 'The attack of Kim and Barbulescu (2016) lowered the cost of the discrete log in the target group F_p^k when k is composite, which covers k = 12 for both BN and BLS12 curves. That is why BN254 fell from its designed 128 bits to about 100 by the IETF draft’s count, while BLS12-381 stayed near 126. Estimates differ by source and method (the 2017 post says near 110), so read these as ballparks, not as exact costs.'}
      </div>
      <p style={S.cap}>
        Bits are base-2 logarithms of an estimated work factor, so 100 bits against 128 bits is a factor of 2^28 less work, not 22 percent less. No practical break of either curve has been published; the figures describe margin, not a known attack on a real key.
      </p>
    </div>
  );
}

/* ───────────── Container ───────────── */
export default function PairingsViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('toy');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['toy', 'bls', 'sec'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['toy', 'Bilinearity, live'], ['bls', 'BLS aggregation'], ['sec', 'Security levels']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of bilinear pairings">
      <div role="tablist" style={S.tabs} aria-label="Views">
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'toy' && <ToyView preset={preset} />}
        {mode === 'bls' && <BlsView preset={preset} />}
        {mode === 'sec' && <SecView preset={preset} />}
      </div>
    </section>
  );
}

const S: Record<string, CSSProperties> = {
  box: { width: '100%', maxWidth: 1000, margin: '1.5rem auto', padding: '1rem', background: 'var(--bg-2)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 'var(--radius)', boxSizing: 'border-box', color: 'var(--text)' },
  tabs: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 },
  tab: { background: 'var(--bg-3)', color: 'var(--muted)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 999, padding: '6px 14px', cursor: 'pointer', fontSize: 14 },
  tabOn: { color: '#0e1116', background: 'var(--accent)', borderColor: 'var(--accent)', fontWeight: 600 },
  row: { display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 },
  lbl: { display: 'inline-flex', gap: 8, alignItems: 'center', fontSize: 14, color: 'var(--text)', flexWrap: 'wrap' },
  num: { color: 'var(--accent)', fontFamily: 'var(--mono)', overflowWrap: 'anywhere' },
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
  h3: { fontSize: 16, margin: '4px 0 10px' },
  btn: { background: 'var(--bg-3)', color: 'var(--text)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer', fontSize: 14 },
  btnOn: { background: 'var(--accent)', color: '#0e1116', borderColor: 'var(--accent)', fontWeight: 600 },
  svg: { width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8 },
  cards: { display: 'flex', gap: 12, flexWrap: 'wrap', margin: '10px 0' },
  card: { flex: '1 1 200px', background: 'var(--bg-3)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '8px 12px' },
  cardH: { fontSize: 13, color: 'var(--muted)' },
  cardV: { fontSize: 22, fontFamily: 'var(--mono)', color: 'var(--text)' },
  cardS: { fontSize: 12.5, color: 'var(--muted)' },
  legend: { listStyle: 'none', padding: 0, margin: '10px 0 0', display: 'grid', gap: 4, fontSize: 14 },
  detail: { background: 'var(--bg)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '10px 14px', fontSize: 14, lineHeight: 1.5, marginTop: 10, fontFamily: MONO, overflowWrap: 'anywhere' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13, fontFamily: MONO },
  th: { textAlign: 'left', padding: '4px 8px', color: 'var(--muted)', borderBottomWidth: 1, borderBottomStyle: 'solid', borderBottomColor: 'var(--line)' },
  td: { padding: '4px 8px', borderBottomWidth: 1, borderBottomStyle: 'solid', borderBottomColor: 'var(--line)' },
};
