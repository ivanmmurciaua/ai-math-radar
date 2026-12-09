import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'hamming' | 'mceliece' | 'sizes';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const MONO = 'var(--mono)';
const AMBER = '#f59e0b';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';
const PINK = '#f472b6';

/* ───────────── GF(2) helpers ───────────── */
type Vec = number[];
type Mat = number[][];

const xor = (a: Vec, b: Vec): Vec => a.map((x, i) => x ^ b[i]);
/** Row vector times matrix over GF(2). */
function vecMat(v: Vec, M: Mat): Vec {
  const out = new Array(M[0].length).fill(0);
  v.forEach((bit, i) => {
    if (bit) for (let j = 0; j < out.length; j++) out[j] ^= M[i][j];
  });
  return out;
}
function matMul(A: Mat, B: Mat): Mat {
  return A.map((row) => vecMat(row, B));
}
/** Inverse over GF(2) by Gauss-Jordan; null if singular. */
function invert(M: Mat): Mat | null {
  const n = M.length;
  const A = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    while (p < n && !A[p][c]) p++;
    if (p === n) return null;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < n; r++) if (r !== c && A[r][c]) A[r] = xor(A[r], A[c]);
  }
  return A.map((r) => r.slice(n));
}
/** Small deterministic PRNG (mulberry32) so a "seed" button gives reproducible toy keys. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ───────────── The Hamming [7,4] code ─────────────
   Systematic form: codeword = (m1 m2 m3 m4 | p1 p2 p3), p = m·P.
   G = [I | P], H = [P^T | I]. A single flipped bit at position j gives syndrome = column j of H.
   Checked by exhaustive test (all 16 codewords have syndrome 0; every single-bit error in every
   codeword is corrected; the toy McEliece round trip works for 300 random keys and all messages). */
const P: Mat = [
  [1, 1, 0],
  [1, 0, 1],
  [0, 1, 1],
  [1, 1, 1],
];
const G: Mat = P.map((row, i) => [...[0, 1, 2, 3].map((j) => (i === j ? 1 : 0)), ...row]);
const H: Mat = [0, 1, 2].map((r) => [...P.map((row) => row[r]), ...[0, 1, 2].map((j) => (r === j ? 1 : 0))]);

const syndrome = (word: Vec): Vec => H.map((row) => row.reduce((s, h, j) => s ^ (h & word[j]), 0));
/** Correct at most one flipped bit; returns the corrected word and the position (or -1). */
function hammingDecode(word: Vec): { fixed: Vec; pos: number; s: Vec } {
  const s = syndrome(word);
  if (!s.some(Boolean)) return { fixed: word, pos: -1, s };
  for (let j = 0; j < 7; j++) {
    if (H.every((row, r) => row[j] === s[r])) {
      const fixed = [...word];
      fixed[j] ^= 1;
      return { fixed, pos: j, s };
    }
  }
  return { fixed: word, pos: -1, s };
}

const bits = (v: Vec): string => v.join('');

function MatrixView({ M, label, hi }: { M: Mat; label: string; hi?: string }): ReactElement {
  return (
    <div style={{ fontFamily: MONO, fontSize: 13, lineHeight: 1.35 }}>
      <div style={{ color: 'var(--muted)', fontSize: 12, marginBottom: 2 }}>{label}</div>
      <div style={{ borderLeftWidth: 2, borderRightWidth: 2, borderTopWidth: 0, borderBottomWidth: 0, borderStyle: 'solid', borderColor: hi ?? 'var(--line)', padding: '0 6px', display: 'inline-block' }}>
        {M.map((r, i) => (
          <div key={i}>{r.join(' ')}</div>
        ))}
      </div>
    </div>
  );
}

function BitButton({ value, on, onClick, color, title }: { value: number; on?: boolean; onClick?: () => void; color?: string; title?: string }): ReactElement {
  return (
    <button
      onClick={onClick}
      disabled={!onClick}
      title={title}
      aria-label={title}
      style={{
        width: 34,
        height: 34,
        fontFamily: MONO,
        fontSize: 16,
        borderRadius: 6,
        borderWidth: 2,
        borderStyle: 'solid',
        borderColor: on ? PINK : color ?? 'var(--line)',
        background: value ? 'var(--bg-3)' : 'var(--bg)',
        color: on ? PINK : 'var(--text)',
        cursor: onClick ? 'pointer' : 'default',
      }}
    >
      {value}
    </button>
  );
}

/* ───────────── Tab 1: Hamming code, syndrome decoding ───────────── */
function HammingView({ preset }: { preset: Preset }): ReactElement {
  const [msg, setMsg] = useState<Vec>([1, 0, 1, 1]);
  const [err, setErr] = useState<Vec>([0, 0, 0, 0, 0, 0, 0]);
  // presets from a "see it" link: one flipped bit that gets repaired, or two flips that are too many
  useEffect(() => {
    if (!preset || preset.tab !== 'hamming') return;
    setMsg([1, 0, 1, 1]);
    setErr(preset.name === 'two-flips' ? [0, 0, 1, 0, 0, 1, 0] : [0, 0, 1, 0, 0, 0, 0]);
  }, [preset]);
  const code = useMemo(() => vecMat(msg, G), [msg]);
  const received = useMemo(() => xor(code, err), [code, err]);
  const dec = useMemo(() => hammingDecode(received), [received]);
  const weight = err.reduce((a, b) => a + b, 0);
  const recovered = dec.fixed.slice(0, 4);
  const ok = bits(recovered) === bits(msg);
  return (
    <div>
      <Says
        see="A short message of four bits, padded with three extra check bits. A flipped bit (the red one) sneaks in on the way, and a repair step tries to fix it."
        tryThis="Click one error bit and watch the repair put it right. Then click a second error bit and notice the repair now gets it wrong."
      />
      <div style={S.row}>
        <span style={S.tag}>message m</span>
        {msg.map((b, i) => (
          <BitButton key={i} value={b} onClick={() => setMsg(msg.map((x, k) => (k === i ? x ^ 1 : x)))} title={`Flip message bit ${i + 1}`} color={BLUE} />
        ))}
        <span style={S.small}>click a bit to flip it</span>
      </div>
      <div style={S.row}>
        <span style={S.tag}>codeword mG</span>
        {code.map((b, i) => (
          <BitButton key={i} value={b} color={i < 4 ? BLUE : AMBER} />
        ))}
        <span style={S.small}>4 message bits, then 3 parity bits</span>
      </div>
      <div style={S.row}>
        <span style={S.tag}>error e</span>
        {err.map((b, i) => (
          <BitButton key={i} value={b} on={!!b} onClick={() => setErr(err.map((x, k) => (k === i ? x ^ 1 : x)))} title={`Toggle error on bit ${i + 1}`} />
        ))}
        <span style={S.small}>click to add errors (weight {weight})</span>
        <button style={S.btn} onClick={() => setErr([0, 0, 0, 0, 0, 0, 0])}>clear</button>
      </div>
      <div style={S.row}>
        <span style={S.tag}>received</span>
        {received.map((b, i) => (
          <BitButton key={i} value={b} on={!!err[i]} />
        ))}
      </div>
      <div style={S.row}>
        <span style={S.tag}>syndrome Hr</span>
        <span style={{ ...S.num, fontSize: 18 }}>{bits(dec.s)}</span>
        <span style={S.small}>
          {dec.s.some(Boolean)
            ? dec.pos >= 0
              ? `matches column ${dec.pos + 1} of H, so the decoder flips bit ${dec.pos + 1}`
              : 'matches no column'
            : 'zero: the word looks like a codeword'}
        </span>
      </div>
      <div style={S.row}>
        <span style={S.tag}>decoded</span>
        {dec.fixed.map((b, i) => (
          <BitButton key={i} value={b} color={GREEN} />
        ))}
        <span style={{ ...S.small, color: ok ? GREEN : PINK }}>
          {ok ? 'message recovered' : weight > 1 ? 'wrong: this code corrects only one error, so two errors fool it' : 'wrong'}
        </span>
      </div>
      <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap', margin: '12px 0' }}>
        <MatrixView M={G} label="G (4 x 7), generator" hi={BLUE} />
        <MatrixView M={H} label="H (3 x 7), parity check" hi={AMBER} />
      </div>
      <p style={S.cap}>
        The Hamming [7,4] code has 16 codewords out of 128 possible words, and any two codewords differ in at least 3 places, so one flipped bit can always be undone. Because H is public and every column is different, the syndrome points straight at the flipped bit. Real codes are far bigger and the decoder is far more involved, but the idea is the same: the syndrome of the received word depends only on the error, not on the message. Getting that syndrome to reveal the error when you do not know the code&apos;s structure is syndrome decoding, which is NP-hard in the worst case (Berlekamp, McEliece and van Tilborg, 1978).
      </p>
    </div>
  );
}

/* ───────────── Tab 2: toy McEliece ───────────── */
/** Random invertible S (4x4) and permutation matrix Pm (7x7), from a seed. */
function makeKey(seed: number): { S: Mat; Sinv: Mat; perm: number[]; Pm: Mat; pub: Mat } {
  const r = rng(seed);
  let S: Mat;
  let Sinv: Mat | null;
  do {
    S = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => (r() < 0.5 ? 1 : 0)));
    Sinv = invert(S);
  } while (!Sinv);
  const perm = [0, 1, 2, 3, 4, 5, 6];
  for (let i = 6; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  // Pm[i][perm[i]] = 1: row vector v times Pm moves position i to position perm[i].
  const Pm: Mat = perm.map((p) => Array.from({ length: 7 }, (_, j) => (j === p ? 1 : 0)));
  const pub = matMul(matMul(S, G), Pm);
  return { S, Sinv: Sinv!, perm, Pm, pub };
}

function McElieceView({ preset }: { preset: Preset }): ReactElement {
  const [seed, setSeed] = useState(7);
  const [msg, setMsg] = useState<Vec>([1, 0, 1, 1]);
  const [errPos, setErrPos] = useState(2);
  // presets from a "see it" link: the starting key, or a freshly shaken one with the error somewhere else
  useEffect(() => {
    if (!preset || preset.tab !== 'mceliece') return;
    setMsg([1, 0, 1, 1]);
    if (preset.name === 'new-key') { setSeed(12); setErrPos(5); } else { setSeed(7); setErrPos(2); }
  }, [preset]);
  const key = useMemo(() => makeKey(seed), [seed]);
  const e: Vec = Array.from({ length: 7 }, (_, i) => (i === errPos ? 1 : 0));
  const ct = xor(vecMat(msg, key.pub), e);
  // Decrypt: undo P, Hamming-decode, undo S.
  const PmInv = key.Pm.map((_, i) => Array.from({ length: 7 }, (__, j) => (key.Pm[j][i] ? 1 : 0))); // transpose = inverse
  const unperm = vecMat(ct, PmInv);
  const dec = hammingDecode(unperm);
  const mS = dec.fixed.slice(0, 4);
  const back = vecMat(mS, key.Sinv);
  const ok = bits(back) === bits(msg);
  return (
    <div>
      <Says
        see="The secret pattern (left) is shaken by two secret scramblers into a public matrix (right) that looks random. Below, a message is locked with it and then unlocked."
        tryThis="Press 'new random key' a few times and watch the public matrix change while the message still unlocks. Notice only the owner, who knows the scramblers, can do it."
      />
      <div style={S.row}>
        <button style={S.btn} onClick={() => setSeed((s) => s + 1)}>new random key (S, P)</button>
        <span style={S.small}>key #{seed}</span>
        <span style={S.tag}>message m</span>
        {msg.map((b, i) => (
          <BitButton key={i} value={b} onClick={() => setMsg(msg.map((x, k) => (k === i ? x ^ 1 : x)))} title={`Flip message bit ${i + 1}`} color={BLUE} />
        ))}
        <label style={S.lbl}>
          error position
          <select value={errPos} onChange={(ev) => setErrPos(Number(ev.target.value))} style={S.input}>
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              <option key={i} value={i}>
                {i + 1}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', margin: '8px 0 12px' }}>
        <MatrixView M={G} label="G: secret structure (systematic)" hi={AMBER} />
        <MatrixView M={key.S} label="S: secret, invertible 4x4" hi={AMBER} />
        <MatrixView M={key.Pm} label="P: secret, permutation 7x7" hi={AMBER} />
        <MatrixView M={key.pub} label="public key G' = S G P" hi={BLUE} />
      </div>
      <div style={S.hashBox}>
        <div style={S.hashLine}><span style={S.tag}>encrypt</span><span style={{ fontFamily: MONO }}>c = m G&apos; + e = {bits(vecMat(msg, key.pub))} + {bits(e)} = <span style={S.num}>{bits(ct)}</span></span></div>
        <div style={S.hashLine}><span style={S.tag}>1. undo P</span><span style={{ fontFamily: MONO }}>c P^-1 = {bits(unperm)}</span><span style={S.small}>= (mS)G plus one error, still weight 1</span></div>
        <div style={S.hashLine}><span style={S.tag}>2. decode</span><span style={{ fontFamily: MONO }}>syndrome {bits(dec.s)}, fixed {bits(dec.fixed)}, so mS = {bits(mS)}</span></div>
        <div style={S.hashLine}><span style={S.tag}>3. undo S</span><span style={{ fontFamily: MONO }}>m = mS S^-1 = <span style={{ color: ok ? GREEN : PINK }}>{bits(back)}</span></span><span style={{ ...S.small, color: ok ? GREEN : PINK }}>{ok ? 'matches the message' : 'does not match'}</span></div>
      </div>
      <p style={S.cap}>
        This is a toy, and it is not secure. The idea is real: the public key G&apos; looks like an arbitrary 4 x 7 matrix, and only the owner knows the factorisation S G P that makes decoding easy. But the secret code here is Hamming [7,4], one of the best-known codes there is, so the public code is only a reordering of a code the attacker already knows. Real McEliece uses a random binary Goppa code of length 3,488 or more with 64 or more errors, so the public key is a huge matrix (261,120 bytes for mceliece348864) and the number of structures to hide among is astronomical. The 2026 attack on Classic McEliece distinguishes exactly this kind of public matrix from a random one: it says the scrambling hides less than hoped, not that anybody can undo it at real sizes.
      </p>
    </div>
  );
}

/* ───────────── Tab 3: sizes ───────────── */
/* Bytes. Classic McEliece: NIST IR 8545 Table 8. HQC: IETF draft draft-preussmattsson-tls-hqckem-03 Table 1 and pqc-hqc.org
   (the round-4 spec behind IR 8545 had 2,249 / 4,497 for HQC-128). ML-KEM: FIPS 203 Table 3. */
const SIZES: Record<'I' | 'V', { name: string; pk: number; ct: number; note: string }[]> = {
  I: [
    { name: 'mceliece348864', pk: 261120, ct: 96, note: 'Classic McEliece, category 1' },
    { name: 'HQC-128', pk: 2241, ct: 4433, note: 'HQC, category 1' },
    { name: 'ML-KEM-512', pk: 800, ct: 768, note: 'ML-KEM, category 1' },
  ],
  V: [
    { name: 'mceliece8192128', pk: 1357824, ct: 208, note: 'Classic McEliece, category 5' },
    { name: 'HQC-256', pk: 7237, ct: 14421, note: 'HQC, category 5' },
    { name: 'ML-KEM-1024', pk: 1568, ct: 1568, note: 'ML-KEM, category 5' },
  ],
};

function SizesView({ preset }: { preset: Preset }): ReactElement {
  const [lvl, setLvl] = useState<'I' | 'V'>('I');
  // presets from a "see it" link: the lighter security level, or the heavier one
  useEffect(() => {
    if (!preset || preset.tab !== 'sizes') return;
    setLvl(preset.name === 'level5' ? 'V' : 'I');
  }, [preset]);
  const rows = SIZES[lvl];
  const W = 700;
  const left = 150;
  const maxLog = 7; // 10^7 bytes
  const x = (v: number): number => left + (Math.log10(v) / maxLog) * (W - left - 20);
  const rowH = 70;
  const H2 = rows.length * rowH + 40;
  return (
    <div>
      <Says
        see="Bars for how big each lock's public key (blue) and locked message (orange) are. The bars use a stretched scale, so a bar twice as long is many times bigger."
        tryThis="Look at the blue bar for Classic McEliece next to the others. Then switch the security level and notice the key stays huge while its locked message stays tiny."
      />
      <div style={S.row}>
        {(['I', 'V'] as const).map((l) => (
          <button key={l} style={{ ...S.btn, ...(lvl === l ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : null) }} onClick={() => setLvl(l)}>
            NIST category {l === 'I' ? '1 (about AES-128)' : '5 (about AES-256)'}
          </button>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H2}`} width="100%" role="img" aria-label="Public key and ciphertext sizes on a log scale" style={{ maxWidth: W, display: 'block' }}>
        {[1, 2, 3, 4, 5, 6, 7].map((k) => (
          <g key={k}>
            <line x1={x(10 ** k)} x2={x(10 ** k)} y1={6} y2={H2 - 24} stroke="var(--line)" strokeWidth={1} />
            <text x={x(10 ** k)} y={H2 - 8} textAnchor="middle" fontSize={11} fill="var(--muted)">
              {k === 3 ? '1 KB' : k === 6 ? '1 MB' : `10^${k}`}
            </text>
          </g>
        ))}
        {rows.map((r, i) => {
          const y = 10 + i * rowH;
          return (
            <g key={r.name}>
              <text x={4} y={y + 22} fontSize={12} fill="var(--text)" fontFamily="var(--mono)">{r.name}</text>
              <rect x={left} y={y + 6} width={Math.max(2, x(r.pk) - left)} height={18} fill={BLUE} rx={2} />
              <text x={x(r.pk) + 4} y={y + 20} fontSize={11} fill="var(--text)">
                {r.pk.toLocaleString('en-US')} B
              </text>
              <rect x={left} y={y + 30} width={Math.max(2, x(r.ct) - left)} height={18} fill={AMBER} rx={2} />
              <text x={x(r.ct) + 4} y={y + 44} fontSize={11} fill="var(--text)">{r.ct.toLocaleString('en-US')} B</text>
            </g>
          );
        })}
      </svg>
      <div style={S.stats}>
        <span><span style={{ color: BLUE }}>■</span> public key (encapsulation key)</span>
        <span><span style={{ color: AMBER }}>■</span> ciphertext</span>
        <span>log scale, bytes</span>
      </div>
      <p style={S.cap}>
        Classic McEliece is the mirror image of the others: a public key of {lvl === 'I' ? '261,120' : '1,357,824'} bytes but a ciphertext of only {lvl === 'I' ? '96' : '208'}. That suits settings where the key is sent once and reused, and is a poor fit for a TLS handshake that sends a fresh key every time. Sizes: Classic McEliece from NIST IR 8545 (Table 8); HQC from the HQC team&apos;s site and an IETF draft (the round-4 specification used 2,249 and 4,497 bytes for HQC-128, so HQC sizes changed between versions); ML-KEM from FIPS 203. The bars compare sizes only, not security: ML-KEM is lattice-based, the other two are code-based.
      </p>
    </div>
  );
}

/* ───────────── Container ───────────── */
export default function CodeBasedViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('hamming');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['hamming', 'mceliece', 'sizes'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['hamming', 'Fix errors with a syndrome'], ['mceliece', 'Toy McEliece'], ['sizes', 'Key and ciphertext sizes']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of code-based cryptography">
      <div role="tablist" style={S.tabs} aria-label="Views">
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'hamming' && <HammingView preset={preset} />}
        {mode === 'mceliece' && <McElieceView preset={preset} />}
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
  row: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 },
  lbl: { display: 'inline-flex', gap: 8, alignItems: 'center', fontSize: 14, color: 'var(--text)', flexWrap: 'wrap' },
  input: { background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 6, padding: '4px 8px', fontSize: 14, fontFamily: MONO },
  stats: { display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 14, color: 'var(--muted)', margin: '8px 0' },
  num: { color: 'var(--accent)', fontFamily: 'var(--mono)' },
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
  btn: { background: 'var(--bg-3)', color: 'var(--text)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer', fontSize: 14 },
  hashBox: { background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8, padding: '10px 14px', fontSize: 13, display: 'grid', gap: 6 },
  hashLine: { display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' },
  tag: { color: 'var(--muted)', fontSize: 12, minWidth: 90, display: 'inline-block' },
  small: { color: 'var(--muted)', fontSize: 12.5 },
};
