import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'round' | 'diffusion' | 'brute';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const MONO = 'var(--mono)';
const AMBER = '#f59e0b';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';
const PINK = '#f472b6';

/* ───────────── AES-128 core (FIPS 197), column-major state: index = 4*col + row ───────────── */

function xtime(a: number): number {
  const b = (a << 1) & 0xff;
  return a & 0x80 ? b ^ 0x1b : b;
}
function gmul(a: number, b: number): number {
  let r = 0;
  let x = a;
  let y = b;
  while (y) {
    if (y & 1) r ^= x;
    x = xtime(x);
    y >>= 1;
  }
  return r;
}
function ginv(a: number): number {
  if (a === 0) return 0;
  for (let b = 1; b < 256; b++) if (gmul(a, b) === 1) return b;
  return 0;
}
const rotl8 = (x: number, n: number) => ((x << n) | (x >> (8 - n))) & 0xff;
const SBOX: number[] = Array.from({ length: 256 }, (_, a) => {
  const b = ginv(a);
  return b ^ rotl8(b, 1) ^ rotl8(b, 2) ^ rotl8(b, 3) ^ rotl8(b, 4) ^ 0x63;
});

function expandKey(key: number[]): number[][] {
  const w: number[][] = [];
  for (let i = 0; i < 4; i++) w.push(key.slice(4 * i, 4 * i + 4));
  let rcon = 1;
  for (let i = 4; i < 44; i++) {
    let t = w[i - 1].slice();
    if (i % 4 === 0) {
      t = [SBOX[t[1]] ^ rcon, SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]];
      rcon = xtime(rcon);
    }
    w.push(w[i - 4].map((v, j) => v ^ t[j]));
  }
  const rk: number[][] = [];
  for (let r = 0; r < 11; r++) rk.push([...w[4 * r], ...w[4 * r + 1], ...w[4 * r + 2], ...w[4 * r + 3]]);
  return rk;
}

const subBytes = (s: number[]): number[] => s.map((v) => SBOX[v]);
const shiftRows = (s: number[]): number[] => s.map((_, i) => s[4 * ((((i >> 2) + (i & 3)) % 4)) + (i & 3)]);
const mixColumns = (s: number[]): number[] => {
  const o = s.slice();
  for (let c = 0; c < 4; c++) {
    const a = s.slice(4 * c, 4 * c + 4);
    o[4 * c] = xtime(a[0]) ^ (xtime(a[1]) ^ a[1]) ^ a[2] ^ a[3];
    o[4 * c + 1] = a[0] ^ xtime(a[1]) ^ (xtime(a[2]) ^ a[2]) ^ a[3];
    o[4 * c + 2] = a[0] ^ a[1] ^ xtime(a[2]) ^ (xtime(a[3]) ^ a[3]);
    o[4 * c + 3] = (xtime(a[0]) ^ a[0]) ^ a[1] ^ a[2] ^ xtime(a[3]);
  }
  return o;
};
const addRoundKey = (s: number[], k: number[]): number[] => s.map((v, i) => v ^ k[i]);

type Op = 'ARK' | 'SUB' | 'SHIFT' | 'MIX';
interface Step { op: Op; round: number }
function stepList(): Step[] {
  const out: Step[] = [{ op: 'ARK', round: 0 }];
  for (let r = 1; r <= 10; r++) {
    out.push({ op: 'SUB', round: r }, { op: 'SHIFT', round: r });
    if (r < 10) out.push({ op: 'MIX', round: r });
    out.push({ op: 'ARK', round: r });
  }
  return out;
}
const STEPS = stepList();

/** states[0] is the plaintext; states[i + 1] is the state after STEPS[i]. */
function trace(pt: number[], key: number[]): number[][] {
  const rk = expandKey(key);
  const st: number[][] = [pt];
  STEPS.forEach((s) => {
    const cur = st[st.length - 1];
    st.push(s.op === 'SUB' ? subBytes(cur) : s.op === 'SHIFT' ? shiftRows(cur) : s.op === 'MIX' ? mixColumns(cur) : addRoundKey(cur, rk[s.round]));
  });
  return st;
}

const hex2 = (v: number): string => v.toString(16).padStart(2, '0');
const toHex = (a: number[]): string => a.map(hex2).join('');
function parseHex(s: string): number[] | null {
  const t = s.replace(/\s+/g, '').toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(t)) return null;
  return (t.match(/../g) as string[]).map((x) => parseInt(x, 16));
}
const DEFAULT_KEY = '2b7e151628aed2a6abf7158809cf4f3c';
const DEFAULT_PT = '3243f6a8885a308d313198a2e0370734';
const FIPS_CT = '3925841d02dc09fbdc118597196a0b32'; // FIPS 197, Appendix B

const OP_NAME: Record<Op, string> = { ARK: 'AddRoundKey', SUB: 'SubBytes', SHIFT: 'ShiftRows', MIX: 'MixColumns' };
const OP_NOTE: Record<Op, string> = {
  ARK: 'Each byte is XORed with the matching byte of the round key. This is the only step that uses the secret key.',
  SUB: 'Each byte is replaced by its inverse in GF(2^8), then an affine map is applied (a fixed lookup table, the S-box). This is the only nonlinear step.',
  SHIFT: 'Row r is rotated left by r positions. It moves the bytes of each column into four different columns.',
  MIX: 'Each column is multiplied by a fixed 4×4 matrix over GF(2^8). Every output byte depends on all four bytes of the column.',
};
const OP_COL: Record<Op, string> = { ARK: AMBER, SUB: BLUE, SHIFT: GREEN, MIX: PINK };

/* ───────────── Tab 1: one round, step by step ───────────── */

function Grid({ s, prev, color, label }: { s: number[]; prev?: number[]; color: string; label: string }): ReactElement {
  return (
    <div role="img" aria-label={label} style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4, width: '100%', maxWidth: 280 }}>
      {/* rows are printed as rows: cell (row r, column c) is s[4*c + r] */}
      {[0, 1, 2, 3].flatMap((r) =>
        [0, 1, 2, 3].map((c) => {
          const v = s[4 * c + r];
          const changed = prev ? prev[4 * c + r] !== v : false;
          return (
            <div
              key={`${r}-${c}`}
              style={{
                fontFamily: MONO,
                fontSize: 17,
                textAlign: 'center',
                padding: '10px 0',
                borderRadius: 6,
                borderWidth: 1,
                borderStyle: 'solid',
                borderColor: changed ? color : 'var(--line)',
                background: changed ? 'var(--bg-3)' : 'var(--bg)',
                color: changed ? color : 'var(--text)',
                transition: 'background 0.4s, color 0.4s, border-color 0.4s',
              }}
            >
              {hex2(v)}
            </div>
          );
        }),
      )}
    </div>
  );
}

function RoundView({ preset }: { preset: Preset }): ReactElement {
  const [keyTxt, setKeyTxt] = useState(DEFAULT_KEY);
  const [ptTxt, setPtTxt] = useState(DEFAULT_PT);
  const [idx, setIdx] = useState(0); // number of steps already applied, 0..40
  const [playing, setPlaying] = useState(false);
  const key = parseHex(keyTxt);
  const pt = parseHex(ptTxt);
  const tr = useMemo(() => (key && pt ? trace(pt, key) : null), [keyTxt, ptTxt]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  // preset from a "see it" link: the FIPS example, stopped after the first SubBytes or the first MixColumns
  useEffect(() => {
    if (!preset || preset.tab !== 'round') return;
    setKeyTxt(DEFAULT_KEY); setPtTxt(DEFAULT_PT); setPlaying(false);
    if (preset.name === 'sub') setIdx(2);
    else if (preset.name === 'mix') setIdx(4);
    else if (preset.name === 'play') { setIdx(0); setPlaying(true); }
  }, [preset]);

  useEffect(() => {
    if (!playing) return;
    timer.current = setInterval(() => {
      setIdx((i) => {
        if (i >= STEPS.length) {
          setPlaying(false);
          return i;
        }
        return i + 1;
      });
    }, 650);
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [playing]);

  const step = idx > 0 ? STEPS[idx - 1] : null;
  const cur = tr ? tr[idx] : null;
  const prev = tr && idx > 0 ? tr[idx - 1] : undefined;
  const jump = (op: Op) => {
    setPlaying(false);
    for (let i = idx; i < STEPS.length; i++) {
      if (STEPS[i].op === op) {
        setIdx(i + 1);
        return;
      }
    }
  };
  const isDefault = keyTxt.toLowerCase() === DEFAULT_KEY && ptTxt.toLowerCase() === DEFAULT_PT;
  const done = tr && idx === STEPS.length;
  const ct = tr ? toHex(tr[STEPS.length]) : '';

  return (
    <div>
      <Says
        see="A grid of 16 bytes, shown as two-digit codes, being scrambled one small step at a time. Bright cells are the ones the last step changed."
        tryThis="Press Next step a few times and watch which cells light up. Each step is simple alone. Ten rounds together turn the message into noise."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          Key (128 bits, hex)
          <input value={keyTxt} onChange={(e) => { setKeyTxt(e.target.value); setIdx(0); setPlaying(false); }} style={{ ...S.inp, borderColor: key ? 'var(--line)' : PINK }} spellCheck={false} aria-invalid={!key} />
        </label>
        <label style={S.lbl}>
          Plaintext (hex)
          <input value={ptTxt} onChange={(e) => { setPtTxt(e.target.value); setIdx(0); setPlaying(false); }} style={{ ...S.inp, borderColor: pt ? 'var(--line)' : PINK }} spellCheck={false} aria-invalid={!pt} />
        </label>
        <button style={S.btn} onClick={() => { setKeyTxt(DEFAULT_KEY); setPtTxt(DEFAULT_PT); setIdx(0); setPlaying(false); }}>FIPS-197 example</button>
      </div>
      {!tr && <p style={{ ...S.cap, color: PINK }}>Enter exactly 32 hex digits in each field (16 bytes).</p>}
      {tr && cur && (
        <>
          <div style={S.row}>
            <button style={S.btn} onClick={() => { setPlaying(false); setIdx((i) => Math.max(0, i - 1)); }} disabled={idx === 0}>Back</button>
            <button style={S.btn} onClick={() => { setPlaying(false); setIdx((i) => Math.min(STEPS.length, i + 1)); }} disabled={idx === STEPS.length}>Next step</button>
            <button style={S.btn} onClick={() => { if (idx >= STEPS.length) setIdx(0); setPlaying((p) => !p); }}>{playing ? 'Pause' : 'Play'}</button>
            <button style={S.btn} onClick={() => { setPlaying(false); setIdx(0); }}>Reset</button>
          </div>
          <div style={S.row} role="group" aria-label="Jump to the next step of a kind">
            {(['SUB', 'SHIFT', 'MIX', 'ARK'] as Op[]).map((op) => (
              <button key={op} style={{ ...S.btn, borderColor: OP_COL[op], color: OP_COL[op] }} onClick={() => jump(op)}>
                {OP_NAME[op]}
              </button>
            ))}
          </div>
          <div style={S.stats}>
            <span>Step <span style={S.num}>{idx}</span> of {STEPS.length}</span>
            <span>{step ? `Round ${step.round}${step.round === 10 ? ' (last: no MixColumns)' : ''}` : 'Plaintext loaded into the state'}</span>
          </div>
          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <Grid s={cur} prev={prev} color={step ? OP_COL[step.op] : AMBER} label={`State after step ${idx}: ${toHex(cur)}`} />
            <div style={{ flex: '1 1 260px', ...S.detail }} aria-live="polite" role="status">
              <div style={{ fontWeight: 600, color: step ? OP_COL[step.op] : 'var(--text)' }}>{step ? `${OP_NAME[step.op]}, round ${step.round}` : 'Start'}</div>
              <div style={{ margin: '4px 0' }}>{step ? OP_NOTE[step.op] : 'The 16 bytes of the plaintext fill a 4×4 grid column by column. Press Next step.'}</div>
              <div style={{ color: 'var(--muted)', fontFamily: MONO, fontSize: 12.5, wordBreak: 'break-all' }}>state: {toHex(cur)}</div>
              {step && step.op === 'ARK' && <div style={{ color: 'var(--muted)', fontFamily: MONO, fontSize: 12.5, wordBreak: 'break-all' }}>round key {step.round}: {toHex(expandKey(key as number[])[step.round])}</div>}
              {done && (
                <div style={{ marginTop: 6, color: isDefault ? (ct === FIPS_CT ? GREEN : PINK) : 'var(--muted)' }}>
                  Ciphertext {ct}{isDefault ? (ct === FIPS_CT ? ' (matches FIPS 197, Appendix B)' : ' (does NOT match FIPS 197)') : ''}
                </div>
              )}
            </div>
          </div>
        </>
      )}
      <p style={S.cap}>
        Bright cells changed in the last step. Ten rounds of this on a 16-byte block, with 11 round keys derived from the 128-bit key. This is a teaching implementation written for this page and checked against the FIPS 197 Appendix B test vector. Never use JavaScript like this to protect real data: it is not constant time.
      </p>
    </div>
  );
}

/* ───────────── Tab 2: diffusion ───────────── */

function DiffusionView({ preset }: { preset: Preset }): ReactElement {
  const [bit, setBit] = useState(0);
  // preset from a "see it" link: flip one bit of the message
  useEffect(() => {
    if (!preset || preset.tab !== 'diffusion') return;
    setBit(preset.name === 'last' ? 127 : 0);
  }, [preset]);
  const key = parseHex(DEFAULT_KEY) as number[];
  const pt = parseHex(DEFAULT_PT) as number[];
  const data = useMemo(() => {
    const pt2 = pt.slice();
    pt2[bit >> 3] ^= 1 << (bit & 7);
    const a = trace(pt, key);
    const b = trace(pt2, key);
    const rounds: { r: number; diff: number[] }[] = [];
    STEPS.forEach((s, i) => {
      if (s.op === 'ARK') rounds.push({ r: s.round, diff: a[i + 1].map((v, j) => v ^ b[i + 1][j]) });
    });
    return rounds;
  }, [bit]);
  const bitsOf = (d: number[]) => d.reduce((t, v) => t + v.toString(2).replace(/0/g, '').length, 0);
  return (
    <div>
      <Says
        see="Two copies of the same message, one with a single tiny change. Orange squares mark where the two scrambled copies now differ, round after round."
        tryThis="Move the slider to change a different bit. Notice that after only two rounds every square is orange: one small change touches everything."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          Flip plaintext bit number
          <input type="range" min={0} max={127} value={bit} onChange={(e) => setBit(Number(e.target.value))} aria-label="Plaintext bit to flip" />
          <span style={S.num}>{bit}</span>
          <span style={{ color: 'var(--muted)' }}>(byte {bit >> 3}, bit {bit & 7})</span>
        </label>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 10 }}>
        {data.map(({ r, diff }) => {
          const n = diff.filter((v) => v !== 0).length;
          return (
            <div key={r} style={S.card}>
              <div style={S.cardH}>{r === 0 ? 'Input' : `After round ${r}`}</div>
              <div role="img" aria-label={`${n} of 16 bytes differ after round ${r}`} style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 2, margin: '6px 0' }}>
                {[0, 1, 2, 3].flatMap((row) =>
                  [0, 1, 2, 3].map((c) => (
                    <div key={`${row}-${c}`} style={{ height: 16, borderRadius: 3, background: diff[4 * c + row] ? AMBER : 'var(--bg)', border: '1px solid var(--line)' }} />
                  )),
                )}
              </div>
              <div style={S.cardS}>{n}/16 bytes, {bitsOf(diff)}/128 bits</div>
            </div>
          );
        })}
      </div>
      <p style={S.cap}>
        Orange cells differ between the encryption of the plaintext and of the same plaintext with one bit flipped (same key). One byte spreads to a full column after round 1 and to all 16 bytes after round 2; from then on about half of the 128 output bits differ, as for random data. This is the avalanche effect that the wide trail design builds in. It is a property of the full-round cipher on this one key and these inputs, not a proof of security.
      </p>
    </div>
  );
}

/* ───────────── Tab 3: brute force in perspective ───────────── */

const AGE_UNIVERSE_S = 13.8e9 * 365.25 * 86400; // about 4.35e17 s
const SEC_PER_YEAR = 365.25 * 86400;
const PRESETS: { name: string; log: number; note: string }[] = [
  { name: 'One CPU core', log: 7, note: 'about 10^7 keys per second (rough order of magnitude)' },
  { name: 'A laptop', log: 8.5, note: 'a few hundred million keys per second, rough' },
  { name: 'A GPU farm', log: 12, note: 'a thousand GPUs at a few 10^9 each, rough' },
  { name: 'Everything at 10^21', log: 21, note: 'the scale of the Bitcoin network’s hash rate: a different operation, shown only as an order of magnitude' },
  { name: 'Absurd', log: 30, note: 'a made-up machine, a billion times faster than that' },
];
const POINTS = [
  { name: 'AES-128 biclique, 2^126.1', bits: 126.1, color: PINK },
  { name: 'AES-128 brute force, 2^128', bits: 128, color: AMBER },
  { name: 'AES-256 brute force, 2^256', bits: 256, color: BLUE },
];

function fmtTime(log10s: number): string {
  const ly = log10s - Math.log10(SEC_PER_YEAR);
  if (log10s < 0) return 'under a second';
  if (ly < 0) return `${Math.pow(10, log10s).toPrecision(2)} s`;
  if (ly < 3) return `${Math.pow(10, ly).toPrecision(2)} years`;
  return `10^${ly.toFixed(1)} years`;
}

function BruteView({ preset }: { preset: Preset }): ReactElement {
  const [lg, setLg] = useState(12);
  // preset from a "see it" link: a farm of GPUs, or an absurdly fast made-up machine
  useEffect(() => {
    if (!preset || preset.tab !== 'brute') return;
    setLg(preset.name === 'absurd' ? 30 : 12);
  }, [preset]);
  const univ = Math.log10(AGE_UNIVERSE_S);
  const W = 640;
  const H = 190;
  const maxX = 80;
  const xs = (v: number) => 40 + (Math.max(0, Math.min(maxX, v)) / maxX) * (W - 60);
  const rows = POINTS.map((p) => ({ ...p, t: p.bits * Math.log10(2) - lg }));
  return (
    <div>
      <Says
        see="Bars showing how long it would take to try every possible secret number, next to a green line for the age of the universe."
        tryThis="Slide the guessing speed up to the absurd preset. The 128-bit bar shrinks, but the 256-bit bar stays far past the green line."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          Keys tested per second: 10^<span style={S.num}>{lg.toFixed(1)}</span>
          <input type="range" min={6} max={40} step={0.5} value={lg} onChange={(e) => setLg(Number(e.target.value))} aria-label="Base 10 logarithm of keys tested per second" style={{ minWidth: 200 }} />
        </label>
      </div>
      <div style={S.row} role="group" aria-label="Presets">
        {PRESETS.map((p) => (
          <button key={p.name} style={{ ...S.btn, ...(Math.abs(lg - p.log) < 0.01 ? { borderColor: 'var(--accent)' } : null) }} onClick={() => setLg(p.log)} title={p.note}>
            {p.name}
          </button>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={S.svg} role="img" aria-label="Time to search a key space compared with the age of the universe, on a log scale">
        <line x1={xs(univ)} x2={xs(univ)} y1={14} y2={H - 28} stroke={GREEN} strokeDasharray="4 3" />
        <text x={xs(univ) + 4} y={22} fill={GREEN} fontSize={11} fontFamily={MONO}>age of the universe</text>
        {rows.map((p, i) => {
          const y = 38 + i * 42;
          const tt = Math.max(0, p.t);
          return (
            <g key={p.name}>
              <text x={40} y={y - 4} fill="var(--text)" fontSize={12}>{p.name}: {fmtTime(p.t)}</text>
              <rect x={40} y={y} width={Math.max(2, xs(tt) - 40)} height={14} rx={3} fill={p.color} opacity={0.85} />
            </g>
          );
        })}
        <text x={40} y={H - 8} fill="var(--muted)" fontSize={11} fontFamily={MONO}>log10 of the time in seconds, from 0 to {maxX}</text>
      </svg>
      <div style={S.cards}>
        {rows.map((p) => (
          <div key={p.name} style={S.card}>
            <div style={S.cardH}>{p.name}</div>
            <div style={{ ...S.cardV, color: p.color, fontSize: 20 }}>{fmtTime(p.t)}</div>
            <div style={S.cardS}>{p.t > univ ? `${Math.pow(10, p.t - univ) > 1e6 ? '10^' + (p.t - univ).toFixed(1) : Math.pow(10, p.t - univ).toPrecision(2)} times the age of the universe` : 'less than the age of the universe'}</div>
          </div>
        ))}
      </div>
      <p style={S.cap}>
        Search time is the number of keys divided by the rate, assuming the whole key space must be searched (on average half of it). The biclique attack of Bogdanov, Khovratovich and Rechberger is a factor of about 2^1.9, near 3.7, better than brute force on AES-128, which is why it is not a practical break: it still needs about 2^126 work. At 10^21 keys per second, 2^128 keys take around 10^10 years, close to the age of the universe, and that rate is already far beyond real AES hardware. Rates in the presets are rough orders of magnitude, chosen to give a feel, not measurements. The point of the slider is that even a billion-fold improvement leaves AES-256 untouched.
      </p>
    </div>
  );
}

/* ───────────── Container ───────────── */
export default function AesViz(): ReactElement {
  const [mode, setMode] = useState<Mode>('round');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['round', 'diffusion', 'brute'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['round', 'One round, step by step'], ['diffusion', 'Diffusion'], ['brute', 'Brute force in perspective']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of AES">
      <div role="tablist" style={S.tabs} aria-label="Views">
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'round' && <RoundView preset={preset} />}
        {mode === 'diffusion' && <DiffusionView preset={preset} />}
        {mode === 'brute' && <BruteView preset={preset} />}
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
  inp: { background: 'var(--bg)', color: 'var(--text)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 6, padding: '5px 8px', fontFamily: 'var(--mono)', fontSize: 13, width: 'min(300px, 80vw)' },
  stats: { display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 14, color: 'var(--muted)', margin: '8px 0' },
  num: { color: 'var(--accent)', fontFamily: 'var(--mono)' },
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
  btn: { background: 'var(--bg-3)', color: 'var(--text)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer', fontSize: 14 },
  svg: { width: '100%', height: 'auto', display: 'block', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8 },
  cards: { display: 'flex', gap: 12, flexWrap: 'wrap', margin: '10px 0' },
  card: { flex: '1 1 150px', background: 'var(--bg-3)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 8, padding: '8px 12px' },
  cardH: { fontSize: 13, color: 'var(--muted)' },
  cardV: { fontSize: 24, fontFamily: 'var(--mono)', color: 'var(--text)' },
  cardS: { fontSize: 12.5, color: 'var(--muted)' },
  detail: { background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8, padding: '10px 14px', fontSize: 14, lineHeight: 1.5 },
};
