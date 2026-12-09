import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'round' | 'sponge' | 'rounds';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type ShowPreset = { n: number; tab: Mode; name?: string } | null;

const MONO = 'var(--mono)';
const AMBER = '#f59e0b';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';
const PINK = '#f472b6';

/* ───────────── Keccak-f[1600] in BigInt (FIPS 202) ───────────── */
const M64 = (1n << 64n) - 1n;
const RC: bigint[] = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n,
  0x000000000000808bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];
/** Rotation offsets ROT[x + 5y] for lane (x, y), from the Keccak team specification summary. */
const ROT = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14];

const rotl = (v: bigint, r: number): bigint => (r === 0 ? v : ((v << BigInt(r)) | (v >> BigInt(64 - r))) & M64);

type State = bigint[];

function theta(A: State): State {
  const C: bigint[] = [];
  for (let x = 0; x < 5; x++) C.push(A[x] ^ A[x + 5] ^ A[x + 10] ^ A[x + 15] ^ A[x + 20]);
  const R = A.slice();
  for (let x = 0; x < 5; x++) {
    const D = C[(x + 4) % 5] ^ rotl(C[(x + 1) % 5], 1);
    for (let y = 0; y < 5; y++) R[x + 5 * y] ^= D;
  }
  return R;
}
function rho(A: State): State {
  return A.map((v, i) => rotl(v, ROT[i]));
}
function pi(A: State): State {
  const R = A.slice();
  for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) R[y + 5 * ((2 * x + 3 * y) % 5)] = A[x + 5 * y];
  return R;
}
function chi(A: State): State {
  const R = A.slice();
  for (let y = 0; y < 5; y++)
    for (let x = 0; x < 5; x++)
      R[x + 5 * y] = A[x + 5 * y] ^ (~A[((x + 1) % 5) + 5 * y] & M64 & A[((x + 2) % 5) + 5 * y]);
  return R;
}
function iota(A: State, round: number): State {
  const R = A.slice();
  R[0] ^= RC[round];
  return R;
}
function keccakRound(A: State, round: number): State {
  return iota(chi(pi(rho(theta(A)))), round);
}
/** Keccak-p[1600, n]: the last n of the 24 rounds are used by FIPS 202; here rounds 0..n-1 for the avalanche demo. */
function permute(A: State, rounds = 24): State {
  let S = A;
  for (let i = 0; i < rounds; i++) S = keccakRound(S, i);
  return S;
}

/** Sponge with pad10*1: suffix is the domain bits already merged into the first padding byte (0x06 SHA-3, 0x1f SHAKE). */
function sponge(msg: Uint8Array, rateBytes: number, suffix: number, outBytes: number): Uint8Array {
  const padLen = rateBytes - (msg.length % rateBytes);
  const p = new Uint8Array(msg.length + padLen);
  p.set(msg);
  p[msg.length] ^= suffix;
  p[p.length - 1] ^= 0x80;
  let S: State = new Array(25).fill(0n);
  for (let off = 0; off < p.length; off += rateBytes) {
    for (let i = 0; i < rateBytes; i++) S[i >> 3] ^= BigInt(p[off + i]) << BigInt(8 * (i & 7));
    S = permute(S);
  }
  const out = new Uint8Array(outBytes);
  let got = 0;
  for (;;) {
    for (let i = 0; i < rateBytes && got < outBytes; i++, got++) out[got] = Number((S[i >> 3] >> BigInt(8 * (i & 7))) & 0xffn);
    if (got >= outBytes) break;
    S = permute(S);
  }
  return out;
}
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

/* Checked against the NIST/FIPS 202 example SHA3-256("abc") =
   3a985da74fe225b2045c172d6bd390bd855f086e3e9d525b46bfe24511431532 and against Python hashlib
   (SHA3-256 of the empty string, SHA3-512("abc"), SHAKE128 and SHAKE256 of the empty string). */
const ABC_VECTOR = '3a985da74fe225b2045c172d6bd390bd855f086e3e9d525b46bfe24511431532';

const POP = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];
function popcount(v: bigint): number {
  let n = 0;
  for (const ch of v.toString(16)) n += POP[parseInt(ch, 16)];
  return n;
}
const lanes = (b: Uint8Array): State => {
  const S: State = new Array(25).fill(0n);
  for (let i = 0; i < b.length; i++) S[i >> 3] |= BigInt(b[i]) << BigInt(8 * (i & 7));
  return S;
};
/** The 1600-bit state after absorbing one padded SHA3-256 block (rate 136 bytes), before the first permutation. */
function firstBlockState(msg: Uint8Array): State {
  const p = new Uint8Array(136);
  p.set(msg.slice(0, 135));
  const n = Math.min(msg.length, 135);
  p[n] ^= 0x06;
  p[135] ^= 0x80;
  return lanes(p);
}
const lane16 = (v: bigint) => v.toString(16).padStart(16, '0');
const STAGES = ['start', 'θ', 'ρ', 'π', 'χ', 'ι'] as const;
const STAGE_INFO = [
  'The state before this round: 25 lanes of 64 bits, lane (x, y) at position x + 5y.',
  'θ: every lane is XORed with the parity of two neighbouring columns (one of them rotated by 1 bit). It diffuses a change across a whole column and its neighbours, and it is linear.',
  'ρ: each lane is rotated by its own fixed offset (0 for lane (0,0), up to 62). It spreads bits along the 64-bit direction, and it is linear.',
  'π: the 25 lanes are moved to new positions, (x, y) goes to (y, 2x + 3y). Nothing changes inside a lane. It is linear.',
  'χ: the only nonlinear step. Inside each row, every bit is XORed with (NOT next bit) AND (bit after that). Each output bit has algebraic degree 2.',
  'ι: a round constant is XORed into lane (0,0) only. It breaks the symmetry between rounds.',
];

/* ───────────── Tab 1: one round ───────────── */
function RoundView({ preset }: { preset: ShowPreset }): ReactElement {
  const [text, setText] = useState('abc');
  const [round, setRound] = useState(0);
  const [stage, setStage] = useState(1);
  // preset from a "see it" link: the example message at round 0, at the first step (theta) or the only nonlinear step (chi)
  useEffect(() => {
    if (!preset || preset.tab !== 'round') return;
    setText('abc'); setRound(0);
    setStage(preset.name === 'chi' ? 4 : 1);
  }, [preset]);
  const model = useMemo(() => {
    let S = firstBlockState(new TextEncoder().encode(text));
    const stages: State[][] = [];
    for (let r = 0; r < 24; r++) {
      const t = theta(S), ro = rho(t), p = pi(ro), c = chi(p), io = iota(c, r);
      stages.push([S, t, ro, p, c, io]);
      S = io;
    }
    const out = new Uint8Array(32);
    for (let i = 0; i < 32; i++) out[i] = Number((S[i >> 3] >> BigInt(8 * (i & 7))) & 0xffn);
    return { stages, digest: hex(out) };
  }, [text]);

  const cur = model.stages[round][stage];
  const prev = stage === 0 ? cur : model.stages[round][stage - 1];
  let changedBits = 0;
  let changedLanes = 0;
  for (let i = 0; i < 25; i++) {
    const d = cur[i] ^ prev[i];
    if (d !== 0n) changedLanes++;
    changedBits += popcount(d);
  }
  const step = () => {
    if (stage < 5) setStage(stage + 1);
    else if (round < 23) {
      setRound(round + 1);
      setStage(1);
    }
  };
  const ok = text === 'abc' ? model.digest === ABC_VECTOR : null;

  return (
    <div>
      <Says
        see="A 5 by 5 board of boxes, each box a row of 64 bits. One round stirs the board with five small moves, and lit boxes are the ones that just changed."
        tryThis="Step through the moves one at a time and watch the lit boxes. Most moves only shuffle. One move, chi, mixes bits together for real."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          Message (one block, up to 135 bytes)
          <input type="text" value={text} maxLength={100} onChange={(e) => setText(e.target.value)} style={S.input} aria-label="Message to hash with SHA3-256" />
        </label>
      </div>
      <div style={S.row}>
        <label style={S.lbl}>
          Round {round + 1} of 24
          <input type="range" min={0} max={23} value={round} onChange={(e) => setRound(Number(e.target.value))} aria-label="Round number" />
        </label>
        <button style={S.btn} onClick={step}>Next step</button>
        <button style={S.btn} onClick={() => { setRound(0); setStage(0); }}>Reset</button>
      </div>
      <div style={{ ...S.row, gap: 6 }} role="group" aria-label="Step inside the round">
        {STAGES.map((s, i) => (
          <button key={s} onClick={() => setStage(i)} aria-pressed={stage === i} style={{ ...S.tab, ...(stage === i ? S.tabOn : null) }}>{s}</button>
        ))}
      </div>
      <div style={{ overflowX: 'auto' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(118px, 1fr))', gap: 4, minWidth: 620 }} role="img" aria-label="The 5 by 5 grid of 64-bit lanes">
          {Array.from({ length: 25 }, (_, i) => {
            const x = i % 5;
            const y = Math.floor(i / 5);
            const changed = cur[i] !== prev[i];
            return (
              <div key={i} style={{ background: 'var(--bg)', borderWidth: 1, borderStyle: 'solid', borderColor: changed ? AMBER : 'var(--line)', borderRadius: 6, padding: '4px 6px' }}>
                <div style={{ fontSize: 10.5, color: 'var(--muted)' }}>x={x} y={y}{stage === 2 ? ` rot ${ROT[i]}` : ''}</div>
                <div style={{ fontFamily: MONO, fontSize: 11.5, color: changed ? AMBER : 'var(--text)' }}>{lane16(cur[i])}</div>
              </div>
            );
          })}
        </div>
      </div>
      <div style={S.detail} aria-live="polite" role="status">
        <div style={{ fontWeight: 600 }}>Round {round + 1}, step {STAGES[stage]}</div>
        <div style={{ margin: '4px 0' }}>{STAGE_INFO[stage]}</div>
        {stage > 0 && (
          <div style={{ color: 'var(--muted)', fontSize: 13 }}>
            This step changed <span style={S.num}>{changedLanes}</span> of 25 lanes and <span style={S.num}>{changedBits}</span> of 1600 bits (outlined in amber).
          </div>
        )}
      </div>
      <div style={{ ...S.detail, fontSize: 13 }}>
        <div><span style={S.tag}>SHA3-256</span> <span style={{ fontFamily: MONO, wordBreak: 'break-all' }}>{model.digest}</span></div>
        {ok !== null && (
          <div style={{ marginTop: 4, color: ok ? GREEN : PINK }}>
            {ok ? 'Matches the FIPS 202 / NIST example value for "abc".' : 'Does not match the reference value (bug).'}
          </div>
        )}
      </div>
      <p style={S.cap}>
        Real Keccak-f[1600] with 64-bit BigInt lanes; the digest is the first 256 bits of the state after round 24. Lanes are shown as 64-bit numbers, most significant hex digit first, although the standard stores them byte by byte from the least significant end. Only a single block is hashed here, so the sponge has absorbed the padded message once and no squeezing beyond the first block is needed.
      </p>
    </div>
  );
}

/* ───────────── Tab 2: sponge ───────────── */
interface Preset { id: string; label: string; c: number; d: number; suffix: number; }
const PRESETS: Preset[] = [
  { id: 's224', label: 'SHA3-224', c: 448, d: 224, suffix: 0x06 },
  { id: 's256', label: 'SHA3-256', c: 512, d: 256, suffix: 0x06 },
  { id: 's384', label: 'SHA3-384', c: 768, d: 384, suffix: 0x06 },
  { id: 's512', label: 'SHA3-512', c: 1024, d: 512, suffix: 0x06 },
  { id: 'k128', label: 'SHAKE128 (d = 256)', c: 256, d: 256, suffix: 0x1f },
  { id: 'k256', label: 'SHAKE256 (d = 512)', c: 512, d: 512, suffix: 0x1f },
];

function SpongeView({ preset }: { preset: ShowPreset }): ReactElement {
  const [c, setC] = useState(512);
  const [d, setD] = useState(256);
  const [suffix, setSuffix] = useState(0x06);
  const [len, setLen] = useState(1000);
  const [text, setText] = useState('abc');
  // preset from a "see it" link: SHA3-256, or a wide hidden part (capacity 1024)
  useEffect(() => {
    if (!preset || preset.tab !== 'sponge') return;
    const p = PRESETS.find((x) => x.id === (preset.name === 'hidden' ? 's512' : 's256')) as Preset;
    setC(p.c); setD(p.d); setSuffix(p.suffix);
  }, [preset]);
  const r = 1600 - c;
  const calls = Math.floor(len / (r / 8)) + 1;
  const collision = Math.min(d / 2, c / 2);
  const preimage = Math.min(d, c / 2);
  const out = useMemo(() => hex(sponge(new TextEncoder().encode(text), r / 8, suffix, Math.ceil(d / 8))), [text, r, suffix, d]);
  const standard = PRESETS.find((p) => p.c === c && p.d === d && p.suffix === suffix);
  const W = 640;
  return (
    <div>
      <Says
        see="The sponge: a bar split into an open part, where words go in and drops come out, and a hidden part nobody touches."
        tryThis="Slide the hidden part bigger. Cheating gets harder, but each stir carries fewer message bits. Click SHA3-512 to see a big hidden part."
      />
      <div style={{ ...S.row, gap: 6 }} role="group" aria-label="Standard parameter sets">
        {PRESETS.map((p) => (
          <button key={p.id} style={{ ...S.tab, ...(standard?.id === p.id ? S.tabOn : null) }} aria-pressed={standard?.id === p.id}
            onClick={() => { setC(p.c); setD(p.d); setSuffix(p.suffix); }}>{p.label}</button>
        ))}
      </div>
      <div style={S.row}>
        <label style={S.lbl}>
          Capacity c = {c} bits, rate r = {r} bits
          <input type="range" min={64} max={1536} step={64} value={c} onChange={(e) => setC(Number(e.target.value))} aria-label="Capacity in bits" />
        </label>
        <label style={S.lbl}>
          Output d = {d} bits
          <input type="range" min={64} max={1024} step={32} value={d} onChange={(e) => setD(Number(e.target.value))} aria-label="Output length in bits" />
        </label>
        <label style={S.lbl}>
          Message length {len} bytes
          <input type="range" min={0} max={4096} step={8} value={len} onChange={(e) => setLen(Number(e.target.value))} aria-label="Message length in bytes" />
        </label>
      </div>
      <svg viewBox={`0 0 ${W} 86`} style={{ width: '100%', maxWidth: W, display: 'block' }} role="img" aria-label={`State of 1600 bits split into a rate of ${r} bits and a capacity of ${c} bits`}>
        <rect x={0} y={20} width={(W * r) / 1600} height={34} fill={BLUE} opacity={0.85} />
        <rect x={(W * r) / 1600} y={20} width={(W * c) / 1600} height={34} fill={PINK} opacity={0.85} />
        <rect x={0.5} y={20.5} width={W - 1} height={33} fill="none" stroke="var(--line)" />
        <text x={4} y={14} fontSize={12} fill="var(--muted)">1600-bit state</text>
        {r >= 160 && <text x={8} y={42} fontSize={12} fill="#0e1116" fontWeight={600}>rate r = {r}: message XORed in, digest read out</text>}
        {c >= 256 && <text x={(W * r) / 1600 + 8} y={42} fontSize={12} fill="#0e1116" fontWeight={600}>capacity c = {c}</text>}
        <text x={4} y={74} fontSize={12} fill="var(--muted)">Only the blue part touches the outside world. The pink part is never XORed with input or output.</text>
      </svg>
      <div style={S.cards}>
        <div style={S.card}><div style={S.cardH}>Collision security</div><div style={S.cardV}>{collision} bits</div><div style={S.cardS}>min(d/2, c/2)</div></div>
        <div style={S.card}><div style={S.cardH}>Preimage security</div><div style={S.cardV}>{preimage} bits</div><div style={S.cardS}>min(d, c/2) for the generic attacks of FIPS 202</div></div>
        <div style={S.card}><div style={S.cardH}>Permutation calls</div><div style={S.cardV}>{calls}</div><div style={S.cardS}>to absorb {len} bytes, {r / 8} bytes per call</div></div>
        <div style={S.card}><div style={S.cardH}>Throughput</div><div style={S.cardV}>{((r / 1600) * 100).toFixed(0)}%</div><div style={S.cardS}>of each permutation call carries message</div></div>
      </div>
      <div style={S.row}>
        <label style={S.lbl}>
          Hash this message
          <input type="text" value={text} maxLength={200} onChange={(e) => setText(e.target.value)} style={S.input} aria-label="Message to hash" />
        </label>
      </div>
      <div style={{ ...S.detail, fontSize: 13 }}>
        <div><span style={S.tag}>{standard ? standard.label : `Keccak[c=${c}]`}</span> <span style={{ fontFamily: MONO, wordBreak: 'break-all' }}>{out}</span></div>
        <div style={{ marginTop: 4, color: 'var(--muted)' }}>
          {standard ? 'A standard parameter set from FIPS 202, domain bits ' + (suffix === 0x06 ? '01 (SHA-3)' : '1111 (SHAKE)') + '.' : 'Not a standardised set: a Keccak sponge with these parameters, computed for fun, with SHA-3 domain bits unless you pick SHAKE.'}
        </div>
      </div>
      <p style={S.cap}>
        The security formulas follow Table 4 of FIPS 202 (generic attacks on the sponge cost about 2^(c/2); a random function with a d-bit output cannot give more than d/2 bits against collisions or d bits against preimages). Making c bigger buys margin and costs speed, because fewer message bits fit in each of the 24-round permutation calls. The digest is computed by the real sponge code, with pad10*1 and the domain bits merged into the first padding byte.
      </p>
    </div>
  );
}

/* ───────────── Tab 3: rounds ───────────── */
interface Atk { id: string; label: string; rounds: number; color: string; kind: string; detail: string; cite: string; url: string; }
const ATTACKS: Atk[] = [
  {
    id: 'c5', label: 'Collision, SHA3-224 / SHA3-256 / SHAKE128 (practical)', rounds: 5, color: AMBER, kind: 'Real colliding messages, 5 of 24 rounds',
    detail: 'Guo, Liao, Liu, Liu, Qiao and Song found the first real collisions on 5-round SHAKE128, SHA3-224 and SHA3-256 (and on three Keccak contest instances, one of them with 6 rounds). The authors state the work is far from threatening the full 24-round family.',
    cite: 'Guo et al., Practical Collision Attacks against Round-Reduced SHA-3, J. Cryptology 2019 (ePrint 2019/147, abstract read)', url: 'https://eprint.iacr.org/2019/147',
  },
  {
    id: 'c6', label: 'Collision, SHAKE128 with 160-bit output (practical)', rounds: 6, color: GREEN, kind: 'Real collision, 6 of 24 rounds, d = 160',
    detail: 'Tu, Song, Wu, Guo, Weng and Xing report what they call the first classical practical collision on 6-round SHAKE128 with a 160-bit digest, at about 2^47.82 total complexity. They also report 6-round near-collisions on SHA3-224 (4 digest bits differ) and SHA3-256 (6 bits differ), and practical collisions on 4 and 5 rounds of SHAKE256 with the full 512-bit digest. Not a collision on 6-round SHA3-256.',
    cite: 'Tu et al., Enhancing SAT Solving to Find (Near) Collisions in 6-Round SHA-3 Variants (ePrint 2026/2107, abstract read)', url: 'https://eprint.iacr.org/2026/2107',
  },
  {
    id: 't5', label: 'Collision, SHA3-384 (theoretical)', rounds: 5, color: BLUE, kind: 'Theoretical collision attack, 5 of 24 rounds',
    detail: 'Zhang, Hou and Liu claim the best theoretical collision attacks on nine Keccak instances, including SHA3-384 raised from 4 to 5 rounds, and the first collision attacks on 4, 5 and 6 rounds of SHAKE256. These are theoretical: nobody has produced the colliding messages.',
    cite: 'Zhang, Hou, Liu, Internal Differential Collision Attacks against Round-Reduced SHA-3 (ePrint 2026/3041, abstract read; a journal submission under review according to the search summary)', url: 'https://eprint.iacr.org/2026/3041',
  },
  {
    id: 'pre', label: 'Preimage, Keccak crunchy contest record', rounds: 5, color: PINK, kind: 'Preimage of an 80-bit truncated output, 5 rounds',
    detail: 'The Keccak team lists a 5-round preimage as the best entry of its crunchy contest, by Lin, Yu, Dong, Wu and Shen, October 2025. The contest asks for a preimage of an 80-bit truncated output of a Keccak instance with capacity 160 bits, so it is a small, shortened target and not a preimage of SHA3-256.',
    cite: 'keccak.team, Keccak crunchy crypto collision and pre-image contest', url: 'https://keccak.team/crunchy_contest.html',
  },
  {
    id: 'full', label: 'Full 24 rounds, any attack faster than generic', rounds: 0, color: GREEN, kind: 'All 24 rounds: nothing known',
    detail: 'No attack on the full 24-round SHA-3 functions that beats the generic bounds is known to me. I found none in the sources I opened or in the 2026 ePrint results of my searches. That is a statement about my search, not a proof.',
    cite: 'NIST FIPS 202 defines the functions', url: 'https://doi.org/10.6028/NIST.FIPS.202',
  },
];

function RoundsView({ preset }: { preset: ShowPreset }): ReactElement {
  const [bit, setBit] = useState(0);
  const [msg, setMsg] = useState('abc');
  const [sel, setSel] = useState('c5');
  // preset from a "see it" link: flip the first bit, and select the attack row named by the preset (c5, c6, t5, pre or full)
  useEffect(() => {
    if (!preset || preset.tab !== 'rounds') return;
    setMsg('abc'); setBit(0);
    setSel(ATTACKS.some((a) => a.id === preset.name) ? (preset.name as string) : 'c5');
  }, [preset]);
  const row = ATTACKS.find((a) => a.id === sel) ?? ATTACKS[0];
  const dist = useMemo(() => {
    const m1 = new TextEncoder().encode(msg).slice(0, 135);
    const A0 = firstBlockState(m1);
    const B0 = A0.slice();
    B0[bit >> 6] ^= 1n << BigInt(bit & 63);
    const res: number[] = [];
    let A = A0, B = B0;
    for (let k = 0; k <= 24; k++) {
      let n = 0;
      for (let i = 0; i < 25; i++) n += popcount(A[i] ^ B[i]);
      res.push(n);
      if (k < 24) {
        A = keccakRound(A, k);
        B = keccakRound(B, k);
      }
    }
    return res;
  }, [msg, bit]);
  const W = 640, H = 170, bw = W / 25;
  return (
    <div>
      <Says
        see="A chart of how many bits differ after each of the 24 stirs when you change one bit at the start, and a list of the toy versions experts beat."
        tryThis="Watch the chart jump to about half the bits within a few stirs. Then click the attack rows: experts stop at 5 or 6 stirs, never 24."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          Message
          <input type="text" value={msg} maxLength={100} onChange={(e) => setMsg(e.target.value)} style={S.input} aria-label="Message" />
        </label>
        <label style={S.lbl}>
          Flip state bit {bit} (rate part, 1088 bits)
          <input type="range" min={0} max={1087} value={bit} onChange={(e) => setBit(Number(e.target.value))} aria-label="Bit of the state to flip" />
        </label>
        <button style={S.btn} onClick={() => setBit(Math.floor(Math.random() * 1088))}>Random bit</button>
      </div>
      <svg viewBox={`0 0 ${W} ${H + 24}`} style={{ width: '100%', maxWidth: W, display: 'block' }} role="img" aria-label="Number of differing state bits after each round when one input bit is flipped">
        {dist.map((v, k) => {
          const h = (v / 1600) * H;
          return (
            <g key={k}>
              <rect x={k * bw + 2} y={H - h} width={bw - 4} height={h} fill={k < 3 ? AMBER : BLUE} />
              <text x={k * bw + bw / 2} y={H + 14} fontSize={9.5} textAnchor="middle" fill="var(--muted)">{k}</text>
            </g>
          );
        })}
        <line x1={0} x2={W} y1={H / 2} y2={H / 2} stroke={GREEN} strokeDasharray="4 3" />
        <text x={W - 4} y={H / 2 - 4} fontSize={11} textAnchor="end" fill={GREEN}>800 of 1600 bits: what random looks like</text>
      </svg>
      <p style={S.cap}>
        Bars show how many of the 1600 state bits differ after k rounds when one bit of the first absorbed block is flipped (round 0 is before any round). One bit spreads over the whole state in about 3 to 4 rounds, yet colliding attacks still reach 5 and 6 rounds, because they control the difference and use the weak diffusion of the first rounds in a clever way, instead of hoping for luck. Here the value after round {dist.findIndex((v) => v >= 700)} is the first one near 800.
      </p>
      <h4 style={{ margin: '16px 0 8px', fontSize: 15 }}>Rounds attacked so far (out of 24)</h4>
      <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 10px', display: 'grid', gap: 8 }} aria-label="Reduced-round attacks">
        {ATTACKS.map((a) => (
          <li key={a.id}>
            <button onClick={() => setSel(a.id)} aria-pressed={sel === a.id} style={{ ...S.rowBtn, outline: sel === a.id ? '2px solid var(--accent)' : 'none' }}>
              <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 600 }}>{a.label}</span>
                <span style={{ fontFamily: MONO, fontSize: 13, color: a.color }}>{a.id === 'full' ? '0 of 24 beaten' : `${a.rounds} of 24 rounds`}</span>
              </span>
              <span style={{ display: 'flex', gap: 2, marginTop: 6 }} aria-hidden="true">
                {Array.from({ length: 24 }, (_, i) => (
                  <span key={i} style={{ flex: 1, height: 12, borderRadius: 2, background: i < a.rounds ? a.color : 'var(--bg)' }} />
                ))}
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
      <p style={S.cap}>
        Only numbers I read in abstracts or on the Keccak team page are shown. The bars are different kinds of attack on different instances (some with shortened digests), so they are not directly comparable. Practical and theoretical results are separated in the labels.
      </p>
    </div>
  );
}

/* ───────────── Container ───────────── */
export default function Sha3Viz(): ReactElement {
  const [mode, setMode] = useState<Mode>('round');
  const [preset, setPreset] = useState<ShowPreset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['round', 'sponge', 'rounds'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['round', 'One round of Keccak-f'], ['sponge', 'Sponge: rate and capacity'], ['rounds', 'Rounds broken so far']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of SHA-3 and Keccak">
      <div role="tablist" style={S.tabs} aria-label="Views">
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'round' && <RoundView preset={preset} />}
        {mode === 'sponge' && <SpongeView preset={preset} />}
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
  row: { display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 },
  lbl: { display: 'inline-flex', gap: 8, alignItems: 'center', fontSize: 14, color: 'var(--text)', flexWrap: 'wrap' },
  input: { background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 6, padding: '6px 10px', fontSize: 14, minWidth: 240, maxWidth: '100%', fontFamily: MONO },
  stats: { display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 14, color: 'var(--muted)', margin: '8px 0' },
  num: { color: 'var(--accent)', fontFamily: 'var(--mono)' },
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
  btn: { background: 'var(--bg-3)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer', fontSize: 14 },
  cards: { display: 'flex', gap: 12, flexWrap: 'wrap', margin: '0 0 10px' },
  card: { flex: '1 1 200px', background: 'var(--bg-3)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '8px 12px' },
  cardH: { fontSize: 13, color: 'var(--muted)' },
  cardV: { fontSize: 24, fontFamily: 'var(--mono)', color: 'var(--text)' },
  cardS: { fontSize: 12.5, color: 'var(--muted)' },
  detail: { background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8, padding: '10px 14px', fontSize: 14, lineHeight: 1.5, marginTop: 10 },
  hashBox: { background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8, padding: '10px 14px', fontSize: 13, display: 'grid', gap: 6 },
  hashLine: { display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' },
  tag: { color: 'var(--muted)', fontSize: 12, minWidth: 90, display: 'inline-block' },
  rowBtn: { width: '100%', textAlign: 'left', background: 'var(--bg-3)', color: 'var(--text)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '10px 12px', cursor: 'pointer', fontSize: 14, boxSizing: 'border-box' },
};
