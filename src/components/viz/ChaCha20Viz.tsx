import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'block' | 'diffusion' | 'rounds';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const MONO = 'var(--mono)';
const AMBER = '#f59e0b';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';
const PINK = '#f472b6';

/* ───────────── ChaCha20 (RFC 8439) in plain JS ─────────────
 * Checked against the official test vectors of RFC 8439:
 *  - section 2.1.1, quarter round on a = 0x11111111, b = 0x01020304, c = 0x9b8d6f43, d = 0x01234567
 *    gives a = 0xea2a92f4, b = 0xcb1cf8ce, c = 0x4581472e, d = 0x5881c4bb;
 *  - section 2.3.2, block function with key 00..1f, nonce 000000090000004a00000000, counter 1
 *    gives the final state e4e7f110 15593bd1 ... 4e3c50a2 (checked again live in the first tab).
 */
const rotl = (x: number, n: number): number => ((x << n) | (x >>> (32 - n))) >>> 0;
const hex8 = (x: number): string => (x >>> 0).toString(16).padStart(8, '0');

export interface QrStep { op: string; reg: 'a' | 'b' | 'c' | 'd'; before: number; after: number }

/** One quarter round on state s at indices a, b, c, d. Returns the 12 sub-steps for display. */
export function quarterRound(s: Uint32Array, ia: number, ib: number, ic: number, id: number): QrStep[] {
  const t: QrStep[] = [];
  let a = s[ia], b = s[ib], c = s[ic], d = s[id];
  const rec = (op: string, reg: 'a' | 'b' | 'c' | 'd', before: number, after: number) => t.push({ op, reg, before, after });
  let p: number;
  p = a; a = (a + b) >>> 0; rec('a += b', 'a', p, a);
  p = d; d = (d ^ a) >>> 0; rec('d ^= a', 'd', p, d);
  p = d; d = rotl(d, 16); rec('d <<<= 16', 'd', p, d);
  p = c; c = (c + d) >>> 0; rec('c += d', 'c', p, c);
  p = b; b = (b ^ c) >>> 0; rec('b ^= c', 'b', p, b);
  p = b; b = rotl(b, 12); rec('b <<<= 12', 'b', p, b);
  p = a; a = (a + b) >>> 0; rec('a += b', 'a', p, a);
  p = d; d = (d ^ a) >>> 0; rec('d ^= a', 'd', p, d);
  p = d; d = rotl(d, 8); rec('d <<<= 8', 'd', p, d);
  p = c; c = (c + d) >>> 0; rec('c += d', 'c', p, c);
  p = b; b = (b ^ c) >>> 0; rec('b ^= c', 'b', p, b);
  p = b; b = rotl(b, 7); rec('b <<<= 7', 'b', p, b);
  s[ia] = a; s[ib] = b; s[ic] = c; s[id] = d;
  return t;
}

/** The 8 quarter rounds of one double round, in order: column round then diagonal round. */
export const QR_INDICES: number[][] = [
  [0, 4, 8, 12], [1, 5, 9, 13], [2, 6, 10, 14], [3, 7, 11, 15],
  [0, 5, 10, 15], [1, 6, 11, 12], [2, 7, 8, 13], [3, 4, 9, 14],
];

/** Quarter round number k (0..79): rounds 0,2,4,... are column rounds, rounds 1,3,5,... are diagonal rounds. */
export function qrAt(k: number): number[] {
  const round = Math.floor(k / 4);
  return QR_INDICES[(round % 2) * 4 + (k % 4)];
}

/** Initial state from a 32-byte key, a 32-bit counter and a 12-byte nonce (RFC 8439 section 2.3). */
export function initState(key: Uint8Array, counter: number, nonce: Uint8Array): Uint32Array {
  const s = new Uint32Array(16);
  s[0] = 0x61707865; s[1] = 0x3320646e; s[2] = 0x79622d32; s[3] = 0x6b206574;
  const rd = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  for (let i = 0; i < 8; i++) s[4 + i] = rd(key, 4 * i);
  s[12] = counter >>> 0;
  for (let i = 0; i < 3; i++) s[13 + i] = rd(nonce, 4 * i);
  return s;
}

/** Run the first nQr quarter rounds (0..80) on a copy of the state. */
export function runQr(init: Uint32Array, nQr: number): Uint32Array {
  const s = Uint32Array.from(init);
  for (let k = 0; k < nQr; k++) {
    const [a, b, c, d] = qrAt(k);
    quarterRound(s, a, b, c, d);
  }
  return s;
}

export function finalState(init: Uint32Array, after: Uint32Array): Uint32Array {
  return Uint32Array.from(after, (w, i) => (w + init[i]) >>> 0);
}

export function keystreamBytes(fin: Uint32Array): number[] {
  const out: number[] = [];
  for (const w of fin) out.push(w & 255, (w >>> 8) & 255, (w >>> 16) & 255, (w >>> 24) & 255);
  return out;
}

const popcount = (x: number): number => {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
};

/* RFC 8439 section 2.3.2 test vector */
const KEY = Uint8Array.from({ length: 32 }, (_, i) => i);
const NONCE = Uint8Array.from([0, 0, 0, 9, 0, 0, 0, 0x4a, 0, 0, 0, 0]);
const COUNTER = 1;
const EXPECTED_FINAL = [
  0xe4e7f110, 0x15593bd1, 0x1fdd0f50, 0xc47120a3,
  0xc7f4d1c7, 0x0368c033, 0x9aaa2204, 0x4e6cd4c3,
  0x466482d2, 0x09aa9f07, 0x05d7c214, 0xa2028bd9,
  0xd19c12b5, 0xb94e16de, 0xe883d0cb, 0x4e3c50a2,
];
const EXPECTED_AFTER20 = [
  0x837778ab, 0xe238d763, 0xa67ae21e, 0x5950bb2f,
  0xc4f2d0c7, 0xfc62bb2f, 0x8fa018fc, 0x3f5ec7b7,
  0x335271c2, 0xf29489f3, 0xeabda8fc, 0x82e46ebd,
  0xd19c12b4, 0xb04e16de, 0x9e83d0cb, 0x4e3c50a2,
];

const ROLE = ['const', 'const', 'const', 'const', 'key', 'key', 'key', 'key', 'key', 'key', 'key', 'key', 'counter', 'nonce', 'nonce', 'nonce'];
const ROLE_COLOR: Record<string, string> = { const: '#94a3b8', key: BLUE, counter: GREEN, nonce: PINK };

/* ───────────── Tab 1: the block function, step by step ───────────── */
function BlockView({ preset }: { preset: Preset }): ReactElement {
  const init = useMemo(() => initState(KEY, COUNTER, NONCE), []);
  const [k, setK] = useState(0); // quarter rounds done, 0..80
  // preset from a "see it" link: just the first quarter round, or all 20 rounds
  useEffect(() => {
    if (!preset || preset.tab !== 'block') return;
    setK(preset.name === 'all' ? 80 : 1);
  }, [preset]);

  const state = useMemo(() => runQr(init, k), [init, k]);
  const last = useMemo(() => {
    if (k === 0) return null;
    const s = runQr(init, k - 1);
    const [a, b, c, d] = qrAt(k - 1);
    return { idx: [a, b, c, d], trace: quarterRound(s, a, b, c, d) };
  }, [init, k]);

  const done = k === 80;
  const fin = useMemo(() => finalState(init, runQr(init, 80)), [init]);
  const after20 = useMemo(() => runQr(init, 80), [init]);
  const finOk = fin.every((w, i) => w === EXPECTED_FINAL[i]);
  const a20Ok = after20.every((w, i) => w === EXPECTED_AFTER20[i]);
  const qrTest = useMemo(() => {
    const s = Uint32Array.from([0x11111111, 0x01020304, 0x9b8d6f43, 0x01234567]);
    quarterRound(s, 0, 1, 2, 3);
    return s[0] === 0xea2a92f4 && s[1] === 0xcb1cf8ce && s[2] === 0x4581472e && s[3] === 0x5881c4bb;
  }, []);

  const next = k < 80 ? qrAt(k) : null;
  const round = k === 0 ? 0 : Math.ceil(k / 4);
  const nextKind = k < 80 ? (Math.floor(k / 4) % 2 === 0 ? 'column' : 'diagonal') : '';
  const bytes = useMemo(() => keystreamBytes(fin), [fin]);
  const shown = done ? fin : state;

  return (
    <div>
      <Says
        see="A 4 by 4 board of numbers. Each step takes four of them, adds, spins and mixes them, and the cells that changed light up."
        tryThis="Press Next quarter round a few times and watch which cells change. Then press Run all 20 rounds: the neat starting numbers become random-looking noise."
      />
      <div style={S.row}>
        <button style={S.btn} onClick={() => setK(Math.min(80, k + 1))} disabled={k >= 80}>Next quarter round</button>
        <button style={S.btn} onClick={() => setK(Math.min(80, (Math.floor(k / 4) + 1) * 4))} disabled={k >= 80}>Next round (4 quarter rounds)</button>
        <button style={S.btn} onClick={() => setK(80)} disabled={k >= 80}>Run all 20 rounds</button>
        <button style={S.btn} onClick={() => setK(0)} disabled={k === 0}>Reset</button>
      </div>
      <div style={S.stats} aria-live="polite">
        <span>Quarter rounds done: <span style={S.num}>{k}</span> of 80</span>
        <span>Rounds complete: <span style={S.num}>{Math.floor(k / 4)}</span> of 20</span>
        {next && <span>Next: quarter round on words <span style={S.num}>{next.join(', ')}</span> ({nextKind} round {Math.floor(k / 4) + 1})</span>}
        {done && <span>Feed-forward added: the grid below is the final state, the keystream block.</span>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6, maxWidth: 560 }} role="img"
        aria-label="The 4 by 4 ChaCha state of sixteen 32-bit words in hexadecimal">
        {Array.from(shown).map((w, i) => {
          const hot = !done && last !== null && last.idx.includes(i);
          const nxt = !done && next !== null && next.includes(i);
          return (
            <div key={i} style={{
              background: hot ? 'rgba(245,158,11,0.18)' : 'var(--bg)',
              borderWidth: 2, borderStyle: nxt ? 'dashed' : 'solid',
              borderColor: hot ? AMBER : nxt ? 'var(--accent)' : 'var(--line)',
              borderRadius: 6, padding: '6px 4px', textAlign: 'center', fontFamily: MONO, fontSize: 14,
            }}>
              <div style={{ fontSize: 10.5, color: ROLE_COLOR[ROLE[i]] }}>{i}: {ROLE[i]}</div>
              <div>{hex8(w)}</div>
            </div>
          );
        })}
      </div>
      <p style={S.cap}>
        Row 0 holds the constants (the ASCII of "expand 32-byte k"), rows 1 and 2 the 256-bit key, row 3 the block counter and the 96-bit nonce. Orange cells were updated by the last quarter round, dashed cells are the ones the next quarter round will touch. Rounds alternate: a column round works down the four columns, a diagonal round works along the four diagonals, which is how every word ends up mixed with every other.
      </p>
      {last && !done && (
        <div style={S.detail}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>Last quarter round (quarter round {k} of 80), on words a, b, c, d = {last.idx.join(', ')}</div>
          <div style={{ display: 'grid', gap: 2, fontFamily: MONO, fontSize: 13 }}>
            {last.trace.map((t, i) => (
              <div key={i} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ width: 90, color: AMBER }}>{t.op}</span>
                <span style={{ color: 'var(--muted)' }}>{t.reg}: {hex8(t.before)}</span>
                <span>{'→'}</span>
                <span>{hex8(t.after)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {done && (
        <div style={S.detail}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>Keystream block (64 bytes, each word written little-endian)</div>
          <div style={{ fontFamily: MONO, fontSize: 13, wordBreak: 'break-all' }}>{bytes.map((b) => b.toString(16).padStart(2, '0')).join(' ')}</div>
          <div style={{ marginTop: 6, color: 'var(--muted)', fontSize: 13 }}>
            To encrypt, XOR these 64 bytes with 64 bytes of plaintext; for the next 64 bytes, add 1 to the counter and run the whole thing again. Decryption is the same XOR.
          </div>
        </div>
      )}
      <div style={S.detail}>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>Checked live against RFC 8439</div>
        <div>Section 2.1.1 quarter round vector: <span style={{ color: qrTest ? GREEN : PINK }}>{qrTest ? 'matches' : 'MISMATCH'}</span></div>
        <div>Section 2.3.2 state after 20 rounds: <span style={{ color: a20Ok ? GREEN : PINK }}>{a20Ok ? 'matches' : 'MISMATCH'}</span></div>
        <div>Section 2.3.2 final state (after adding the input): <span style={{ color: finOk ? GREEN : PINK }}>{finOk ? 'matches' : 'MISMATCH'}</span></div>
        <div style={{ color: 'var(--muted)', fontSize: 13, marginTop: 4 }}>
          Inputs of the vector: key bytes 00 01 02 … 1f, nonce 00 00 00 09 00 00 00 4a 00 00 00 00, block counter 1. Round counter in this view: {round}.
        </div>
      </div>
    </div>
  );
}

/* ───────────── Tab 2: diffusion ───────────── */
function DiffusionView({ preset }: { preset: Preset }): ReactElement {
  const [bit, setBit] = useState(0);
  // preset from a "see it" link: change the very first bit of the secret key
  useEffect(() => {
    if (!preset || preset.tab !== 'diffusion') return;
    setBit(0);
  }, [preset]);
  const data = useMemo(() => {
    const key2 = KEY.slice();
    key2[bit >> 3] ^= 1 << (bit & 7);
    const a0 = initState(KEY, COUNTER, NONCE);
    const b0 = initState(key2, COUNTER, NONCE);
    const out: { round: number; diff: number }[] = [];
    for (let r = 0; r <= 20; r++) {
      const a = runQr(a0, 4 * r);
      const b = runQr(b0, 4 * r);
      let d = 0;
      for (let i = 0; i < 16; i++) d += popcount((a[i] ^ b[i]) >>> 0);
      out.push({ round: r, diff: d });
    }
    // after the feed-forward
    const fa = finalState(a0, runQr(a0, 80));
    const fb = finalState(b0, runQr(b0, 80));
    let df = 0;
    for (let i = 0; i < 16; i++) df += popcount((fa[i] ^ fb[i]) >>> 0);
    return { out, df };
  }, [bit]);

  const W = 640, H = 220, L = 44, B = 30, T = 10, R = 10;
  const bw = (W - L - R) / 21;
  const y = (v: number) => T + (H - T - B) * (1 - v / 512);
  const firstHalf = data.out.find((p) => p.diff >= 230 && p.diff <= 282);

  return (
    <div>
      <Says
        see="Bars showing how different two scrambled boards are after each round, when their secret keys differ by just one tiny bit."
        tryThis="Slide to pick another key bit. Whichever you pick, the bars climb to about half the board within a few rounds: a tiny change spreads everywhere."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          Flip key bit <span style={S.num}>{bit}</span> of 256 (byte {bit >> 3}, bit {bit & 7})
          <input type="range" min={0} max={255} value={bit} onChange={(e) => setBit(Number(e.target.value))} aria-label="Which key bit to flip" />
        </label>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: 700, display: 'block' }} role="img"
        aria-label="Bar chart: how many of the 512 state bits differ after each round">
        {[0, 128, 256, 384, 512].map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth={v === 256 ? 1.5 : 0.7} strokeDasharray={v === 256 ? '4 3' : undefined} />
            <text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize={11} fill="var(--muted)">{v}</text>
          </g>
        ))}
        {data.out.map((p) => (
          <g key={p.round}>
            <rect x={L + p.round * bw + 2} y={y(p.diff)} width={bw - 4} height={Math.max(0, H - B - y(p.diff))} fill={p.round === 0 ? PINK : BLUE} rx={2} />
            <text x={L + p.round * bw + bw / 2} y={H - B + 14} textAnchor="middle" fontSize={10.5} fill="var(--muted)">{p.round}</text>
          </g>
        ))}
        <text x={(L + W - R) / 2} y={H - 2} textAnchor="middle" fontSize={11} fill="var(--muted)">rounds done (0 = the input states)</text>
      </svg>
      <div style={S.stats} aria-live="polite">
        <span>After round 1: <span style={S.num}>{data.out[1].diff}</span> of 512 bits differ</span>
        <span>After round 4: <span style={S.num}>{data.out[4].diff}</span></span>
        <span>After round 20: <span style={S.num}>{data.out[20].diff}</span></span>
        <span>After the final addition: <span style={S.num}>{data.df}</span></span>
        {firstHalf && <span>First round near 256 (half): <span style={S.num}>{firstHalf.round}</span></span>}
      </div>
      <p style={S.cap}>
        Both runs use the RFC 8439 test input; the second one has one key bit flipped. The bars count how many of the 512 state bits differ between the two runs after each round (the dashed line is 256, half). A single flipped bit starts at exactly 1 and, after a few rounds, the two states look unrelated, with about half of the bits different. Reduced-round attacks live in the first rounds, where the difference is still biased and structured; against 20 rounds the difference is, as far as anyone has shown, indistinguishable from random. This is a measurement for one key and one nonce, not a proof of anything.
      </p>
    </div>
  );
}

/* ───────────── Tab 3: rounds attacked ───────────── */
interface Row {
  id: string; label: string; rounds: number; color: string; kind: string; detail: string; cite: string; url: string;
}
const ROWS: Row[] = [
  {
    id: 'r65', label: 'ChaCha with a 128-bit key, 6.5 rounds', rounds: 6.5, color: AMBER, kind: 'Key recovery, about 2^123.04 time (128-bit key)',
    detail: 'Dey, Garai, Sarkar and Sharma report what they call the first attack on 6.5-round ChaCha128, with time complexity about 2^123.04. The key has only 128 bits here, so this is close to the 2^128 brute force. This is the 128-bit-key variant, not ChaCha20 with a 256-bit key.',
    cite: 'Dey, Garai, Sarkar, Sharma, Revamped Differential-Linear Cryptanalysis on Reduced Round ChaCha, EUROCRYPT 2022 (ePrint 2022/536, abstract read)', url: 'https://eprint.iacr.org/2022/536',
  },
  {
    id: 'r7', label: 'ChaCha (256-bit key), 7 rounds', rounds: 7, color: AMBER, kind: 'Key recovery, about 2^189.7 time and 2^102.63 data',
    detail: 'A differential-linear distinguisher over 4 rounds plus probabilistic neutral bits recovers the key of 7-round ChaCha in about 2^189.7 time, which the authors say improves the previous best by 2^17.1. A 2025 paper re-estimates the same attack at 2^178.12 time and 2^101.09 data. Both are far beyond practical: brute force on a 256-bit key is 2^256 but 2^178 is still unreachable.',
    cite: 'Xu, Xu, Tan, Qi, Differential-Linear Cryptanalysis of Reduced Round ChaCha, IACR Transactions on Symmetric Cryptology 2024(2) (abstract read); Sharma, Dey, Sarkar, Maitra, ePrint 2025/428', url: 'https://eprint.iacr.org/2025/428',
  },
  {
    id: 'r725', label: 'ChaCha (256-bit key), 7.25 rounds', rounds: 7.25, color: AMBER, kind: 'Key recovery, about 2^223.9 time',
    detail: 'The same TOSC 2024 paper also gives 7.25 rounds (seven rounds plus one quarter round) at about 2^223.9 time, per its abstract (one copy of the text I saw prints 2^233.9, so I trust the journal abstract). The 2025 paper of Sharma et al. adds results for 7.25 and 7.5 rounds that I did not read in detail.',
    cite: 'Xu, Xu, Tan, Qi, ToSC 2024(2), pages 166 to 189 (abstract read)', url: 'https://tosc.iacr.org/index.php/ToSC/article/view/11626',
  },
  {
    id: 'full', label: 'Full ChaCha20, 20 rounds', rounds: 0, color: GREEN, kind: 'No attack faster than brute force known',
    detail: 'Every published attack that I found works on at most about 7.5 rounds. For the full 20 rounds the best known attack is still exhaustive search over the 256-bit key (about 2^256 classically, about 2^128 sequential quantum steps with Grover, if such a machine existed). The 2025 paper states its results "do not affect the security claims of the complete algorithm with 20 rounds".',
    cite: 'Sharma, Dey, Sarkar, Maitra, On Improved Cryptanalytic Results against ChaCha for Reduced Rounds 7 and above (ePrint 2025/428, abstract read)', url: 'https://eprint.iacr.org/2025/428',
  },
];

function RoundsView({ preset }: { preset: Preset }): ReactElement {
  const [sel, setSel] = useState('r7');
  // preset from a "see it" link: select the attack row named by the preset (r65, r7, r725 or full)
  useEffect(() => {
    if (!preset || preset.tab !== 'rounds') return;
    setSel(ROWS.some((r) => r.id === preset.name) ? (preset.name as string) : 'r7');
  }, [preset]);
  const row = ROWS.find((r) => r.id === sel) ?? ROWS[1];
  return (
    <div>
      <Says
        see="Bars for the toy versions of ChaCha20 that experts have attacked. They only reach about 7 of the 20 rounds, far from the full recipe."
        tryThis="Click the 7-round bar, then the full ChaCha20 bar. The first needs a huge amount of work, and for the full recipe nothing beats plain guessing."
      />
      <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 10px', display: 'grid', gap: 8 }} aria-label="Reduced-round attacks on ChaCha">
        {ROWS.map((r) => (
          <li key={r.id}>
            <button onClick={() => setSel(r.id)} aria-pressed={sel === r.id}
              style={{ ...S.rowBtn, outline: sel === r.id ? '2px solid var(--accent)' : 'none' }}>
              <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 600 }}>{r.label}</span>
                <span style={{ fontFamily: MONO, fontSize: 13, color: r.color }}>{r.id === 'full' ? '0 of 20 beaten' : `${r.rounds} of 20 rounds`}</span>
              </span>
              <span style={{ display: 'block', height: 12, background: 'var(--bg)', borderRadius: 3, marginTop: 6, overflow: 'hidden' }} aria-hidden="true">
                <span style={{ display: 'block', height: '100%', width: `${(r.rounds / 20) * 100}%`, background: r.color }} />
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div style={S.detail} aria-live="polite" role="status">
        <div style={{ fontWeight: 600 }}>{row.kind}</div>
        <div style={{ margin: '4px 0' }}>{row.detail}</div>
        <div style={{ color: 'var(--muted)', fontSize: 13 }}>
          Source: <a href={row.url} style={{ color: 'var(--accent)' }}>{row.cite}</a>
        </div>
      </div>
      <div style={S.cards}>
        <div style={S.card}><div style={S.cardH}>Best attacked</div><div style={S.cardV}>about 7 of 20</div><div style={S.cardS}>35% of the rounds, at a cost around 2^180 to 2^190</div></div>
        <div style={S.card}><div style={S.cardH}>Margin</div><div style={S.cardV}>about 2.9×</div><div style={S.cardS}>20 rounds against 7 attacked (7.5 at the very best)</div></div>
        <div style={S.card}><div style={S.cardH}>Quantum, generic</div><div style={S.cardV}>2^128</div><div style={S.cardS}>sequential Grover steps against a 256-bit key</div></div>
      </div>
      <p style={S.cap}>
        Round counts are the rounds of the ChaCha permutation; a fraction means a number of extra quarter rounds. Costs are in operations, and none of these attacks is practical: even the cheapest ones on 7 rounds cost more than 2^170 operations. Each bar is a different key size or attack type, so compare the numbers, not the bar lengths alone. I list only what I read in abstracts. The first public attacks on 6 and 7 rounds are from Aumasson, Fischer, Khazaei, Meier and Rechberger (ePrint 2007/472, FSE 2008); I did not read their complexities, so they are not charted.
      </p>
    </div>
  );
}

/* ───────────── Container ───────────── */
export default function ChaCha20Viz(): ReactElement {
  const [mode, setMode] = useState<Mode>('block');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['block', 'diffusion', 'rounds'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['block', 'Block function'], ['diffusion', 'Diffusion'], ['rounds', 'Rounds attacked']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of ChaCha20">
      <div role="tablist" style={S.tabs} aria-label="Views">
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'block' && <BlockView preset={preset} />}
        {mode === 'diffusion' && <DiffusionView preset={preset} />}
        {mode === 'rounds' && <RoundsView preset={preset} />}
      </div>
    </section>
  );
}

const S: Record<string, CSSProperties> = {
  box: { width: '100%', maxWidth: 1000, margin: '1.5rem auto', padding: '1rem', background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 'var(--radius)', boxSizing: 'border-box', color: 'var(--text)' },
  tabs: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 },
  tab: { background: 'var(--bg-3)', color: 'var(--muted)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 999, padding: '6px 14px', cursor: 'pointer', fontSize: 14 },
  tabOn: { color: '#0e1116', background: 'var(--accent)', borderColor: 'var(--accent)', fontWeight: 600 },
  row: { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 },
  lbl: { display: 'inline-flex', gap: 8, alignItems: 'center', fontSize: 14, color: 'var(--text)', flexWrap: 'wrap' },
  stats: { display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 14, color: 'var(--muted)', margin: '8px 0' },
  num: { color: 'var(--accent)', fontFamily: 'var(--mono)' },
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
  btn: { background: 'var(--bg-3)', color: 'var(--text)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer', fontSize: 14 },
  cards: { display: 'flex', gap: 12, flexWrap: 'wrap', margin: '10px 0' },
  card: { flex: '1 1 200px', background: 'var(--bg-3)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '8px 12px' },
  cardH: { fontSize: 13, color: 'var(--muted)' },
  cardV: { fontSize: 22, fontFamily: 'var(--mono)', color: 'var(--text)' },
  cardS: { fontSize: 12.5, color: 'var(--muted)' },
  detail: { background: 'var(--bg)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '10px 14px', fontSize: 14, lineHeight: 1.5, marginTop: 10 },
  rowBtn: { width: '100%', textAlign: 'left', background: 'var(--bg-3)', color: 'var(--text)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '10px 12px', cursor: 'pointer', fontSize: 14, boxSizing: 'border-box' },
};
