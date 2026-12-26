import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'avalanche' | 'birthday' | 'rounds';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const MONO = 'var(--mono)';
const AMBER = '#f59e0b';
const BLUE = '#7cc4ff';
const GREEN = '#4ade80';
const PINK = '#f472b6';

/* ───────────── SHA-256 in plain JS (FIPS 180-4) ───────────── */
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** Plain SHA-256 (FIPS 180-4) of a byte array. Synchronous, so the birthday search can run millions of hashes. */
function sha256(msg: Uint8Array): Uint8Array {
  const len = msg.length;
  const padded = new Uint8Array(((len + 9 + 63) >> 6) << 6);
  padded.set(msg);
  padded[len] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padded.length - 8, Math.floor((len * 8) / 4294967296));
  dv.setUint32(padded.length - 4, (len * 8) >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + 4 * i);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15];
      const b = w[i - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K[i] + w[i]) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  const out = new Uint8Array(32);
  const odv = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) odv.setUint32(4 * i, h[i]);
  return out;
}

function toHex(b: Uint8Array): string {
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

/** SHA-256 through the browser Web Crypto API, falling back to the JS version above. */
async function digest(msg: Uint8Array): Promise<Uint8Array> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      return new Uint8Array(await crypto.subtle.digest('SHA-256', msg));
    }
  } catch {
    /* insecure context: use the JS version */
  }
  return sha256(msg);
}

function bitOf(h: Uint8Array, i: number): number {
  return (h[i >> 3] >> (7 - (i & 7))) & 1;
}

/* ───────────── Tab 1: avalanche ───────────── */
function AvalancheView({ preset }: { preset: Preset }): ReactElement {
  const [text, setText] = useState('hello world');
  const [flip, setFlip] = useState(0);
  const [res, setRes] = useState<{ a: Uint8Array; b: Uint8Array } | null>(null);
  // preset from a "see it" link: the example text with its first bit, or a later bit, flipped
  useEffect(() => {
    if (!preset || preset.tab !== 'avalanche') return;
    setText('hello world');
    setFlip(preset.name === 'late' ? 60 : 0);
  }, [preset]);
  const bytes = new TextEncoder().encode(text);
  const nbits = Math.max(bytes.length * 8, 1);
  const bit = Math.min(flip, nbits - 1);

  useEffect(() => {
    let alive = true;
    const m1 = new TextEncoder().encode(text);
    const m2 = m1.slice();
    if (m2.length > 0) m2[bit >> 3] ^= 0x80 >> (bit & 7);
    Promise.all([digest(m1), digest(m2)]).then(([a, b]) => {
      if (alive) setRes({ a, b });
    });
    return () => {
      alive = false;
    };
  }, [text, bit]);

  let diff = 0;
  const cells: number[] = [];
  if (res) {
    for (let i = 0; i < 256; i++) {
      const d = bitOf(res.a, i) ^ bitOf(res.b, i);
      cells.push(d);
      diff += d;
    }
  }
  const hexDiff = (a: string, b: string) =>
    a.split('').map((ch, i) => (
      <span key={i} style={{ color: ch === b[i] ? 'var(--muted)' : AMBER }}>{ch}</span>
    ));
  const ha = res ? toHex(res.a) : '';
  const hb = res ? toHex(res.b) : '';

  return (
    <div>
      <Says
        see="Two fingerprints of the same sentence, one with a single tiny change. Orange squares are the places where the two fingerprints now differ."
        tryThis="Slide the flipped bit along the message, or edit a letter. Notice that about half the squares turn orange every time, never just a few."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          Message
          <input
            type="text"
            value={text}
            maxLength={200}
            onChange={(e) => setText(e.target.value)}
            style={S.input}
            aria-label="Message to hash"
          />
        </label>
      </div>
      <div style={S.row}>
        <label style={S.lbl}>
          Flip bit {bytes.length ? bit : '-'} of {bytes.length * 8}
          <input
            type="range"
            min={0}
            max={nbits - 1}
            value={bit}
            disabled={bytes.length === 0}
            onChange={(e) => setFlip(Number(e.target.value))}
            aria-label="Which bit of the message to flip"
          />
        </label>
      </div>
      {bytes.length === 0 ? (
        <p style={S.cap}>Type something: there is nothing to flip in an empty message.</p>
      ) : (
        <>
          <div style={S.hashBox}>
            <div style={S.hashLine}><span style={S.tag}>original</span> <span style={{ fontFamily: MONO, wordBreak: 'break-all' }}>{ha}</span></div>
            <div style={S.hashLine}><span style={S.tag}>1 bit flipped</span> <span style={{ fontFamily: MONO, wordBreak: 'break-all' }}>{hexDiff(hb, ha)}</span></div>
          </div>
          <div style={S.stats} aria-live="polite">
            <span>Output bits that changed: <span style={S.num}>{diff}</span> of 256 ({((diff / 256) * 100).toFixed(1)}%)</span>
            <span>A fair coin per bit would give 128 on average.</span>
          </div>
          <div
            role="img"
            aria-label={`Grid of the 256 output bits. ${diff} of them differ between the two hashes.`}
            style={{ display: 'grid', gridTemplateColumns: 'repeat(32, 1fr)', gap: 2, maxWidth: 520 }}
          >
            {cells.map((d, i) => (
              <div key={i} style={{ aspectRatio: '1 / 1', borderRadius: 2, background: d ? AMBER : 'var(--bg-3)' }} />
            ))}
          </div>
        </>
      )}
      <p style={S.cap}>
        The first line is the SHA-256 of your text, computed with the browser Web Crypto API. The second line is the hash of the same text with a single bit changed; hex digits that differ from the original are highlighted. Each orange square in the grid is an output bit that changed. Roughly half of them do, whichever bit you flip: this is the avalanche effect, and it is why you cannot learn anything about the input by looking at a hash that is close to another hash.
      </p>
    </div>
  );
}

/* ───────────── Tab 2: birthday collisions ───────────── */
interface Trial { tries: number }
const SECONDS_PER_YEAR = 365.25 * 24 * 3600;

function fmtBig(x: number): string {
  if (!isFinite(x)) return 'infinite';
  if (x < 1e6) return Math.round(x).toLocaleString('en-US');
  const e = Math.floor(Math.log10(x));
  return `${(x / 10 ** e).toFixed(1)} × 10^${e}`;
}

function BirthdayView({ preset }: { preset: Preset }): ReactElement {
  const [t, setT] = useState(24);
  const [trials, setTrials] = useState<Trial[]>([]);
  const [running, setRunning] = useState(false);
  // preset from a "see it" link: a short 24-bit fingerprint, so collisions turn up fast
  useEffect(() => {
    if (!preset || preset.tab !== 'birthday' || running) return;
    setT(24); setTrials([]);
  }, [preset]);
  const [rate, setRate] = useState(0); // hashes per second measured in this browser
  const stop = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => {
    stop.current = true;
    if (timer.current !== undefined) window.clearTimeout(timer.current);
  }, []);

  const expected = 1.2533 * 2 ** (t / 2); // sqrt(pi/2) * 2^(t/2)

  const run = () => {
    if (running) return;
    stop.current = false;
    setRunning(true);
    setTrials([]);
    const want = 20;
    const bits = t;
    const done: Trial[] = [];
    let totalHashes = 0;
    let totalMs = 0;
    let seen = new Set<number>();
    let counter = 0;
    let salt = (Math.random() * 4294967296) >>> 0;
    const msg = new Uint8Array(8);
    const dv = new DataView(msg.buffer);
    const step = () => {
      if (stop.current) return;
      const t0 = performance.now();
      while (performance.now() - t0 < 12) {
        dv.setUint32(0, salt);
        dv.setUint32(4, counter++);
        const h = sha256(msg);
        const key = ((h[0] << 24) | (h[1] << 16) | (h[2] << 8) | h[3]) >>> (32 - bits);
        totalHashes++;
        if (seen.has(key)) {
          done.push({ tries: counter });
          seen = new Set();
          counter = 0;
          salt = (Math.random() * 4294967296) >>> 0;
          if (done.length >= want) break;
        } else {
          seen.add(key);
        }
      }
      totalMs += performance.now() - t0;
      setTrials(done.slice());
      if (totalMs > 0) setRate((totalHashes / totalMs) * 1000);
      if (done.length >= want) {
        setRunning(false);
      } else {
        timer.current = window.setTimeout(step, 0);
      }
    };
    timer.current = window.setTimeout(step, 0);
  };

  const mean = trials.length ? trials.reduce((s, x) => s + x.tries, 0) / trials.length : 0;
  const maxTries = trials.reduce((m, x) => Math.max(m, x.tries), 1);
  const fullTries = 1.2533 * 2 ** 128; // expected hashes for a 256-bit output
  const rateUse = rate > 0 ? rate : 1e6;
  const yearsHere = fullTries / rateUse / SECONDS_PER_YEAR;
  const yearsFast = fullTries / 1e18 / SECONDS_PER_YEAR;

  return (
    <div>
      <Says
        see="A search for two different messages that get the same short fingerprint. Each bar is how many tries one search needed before it hit a match."
        tryThis="Press Find 20 collisions on a short fingerprint and see how few tries it takes. Then read the box below: the full-size fingerprint is hopeless."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          Truncated hash length t = <span style={S.num}>{t}</span> bits
          <input
            type="range" min={8} max={32} value={t}
            onChange={(e) => { setT(Number(e.target.value)); setTrials([]); }}
            disabled={running}
            aria-label="Number of leading hash bits kept"
          />
        </label>
        <button style={S.btn} onClick={run} disabled={running}>{running ? 'Searching…' : 'Find 20 collisions'}</button>
      </div>
      <div style={S.cards}>
        <div style={S.card}><div style={S.cardH}>Birthday estimate</div><div style={S.cardV}>{Math.round(expected).toLocaleString('en-US')}</div><div style={S.cardS}>about 1.25 × 2^{t / 2} hashes</div></div>
        <div style={S.card}><div style={S.cardH}>Measured average</div><div style={S.cardV}>{trials.length ? Math.round(mean).toLocaleString('en-US') : '–'}</div><div style={S.cardS}>{trials.length} of 20 trials done</div></div>
        <div style={S.card}><div style={S.cardH}>This browser</div><div style={S.cardV}>{rate ? `${(rate / 1e6).toFixed(2)} M/s` : '–'}</div><div style={S.cardS}>SHA-256 hashes per second, JS, one thread</div></div>
      </div>
      <div aria-label="Hashes needed in each trial" role="img" style={{ display: 'grid', gap: 3 }}>
        {trials.map((tr, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontFamily: MONO }}>
            <span style={{ width: 22, color: 'var(--muted)', textAlign: 'right' }}>{i + 1}</span>
            <div style={{ height: 10, borderRadius: 2, background: BLUE, width: `${(tr.tries / Math.max(maxTries, expected * 2)) * 100}%` }} />
            <span style={{ color: 'var(--muted)' }}>{tr.tries.toLocaleString('en-US')}</span>
          </div>
        ))}
      </div>
      <div style={S.detail}>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>Now stretch it to the real thing</div>
        <div>
          Full SHA-256 keeps t = 256 bits, so a generic collision search needs about 1.25 × 2^128 ≈ <span style={S.num}>{fmtBig(fullTries)}</span> hashes. At this browser’s speed that is about <span style={S.num}>{fmtBig(yearsHere)}</span> years. Even with a made-up machine doing 10^18 hashes per second (a deliberately absurd round number, not a real device) it is about <span style={S.num}>{fmtBig(yearsFast)}</span> years, several hundred times the age of the universe. Memory is the other wall: this method stores every hash it has seen.
        </div>
      </div>
      <p style={S.cap}>
        The search hashes an 8-byte message (a random 4-byte salt plus a counter), keeps only the first t bits and stops when two messages share them. That is a collision on a truncated hash, not on SHA-256. The result follows the birthday law: with 2^t possible outputs the first repeat shows up after about 1.25 × 2^(t/2) tries, so each 2 extra bits double the work and each 64 extra bits multiply it by 2^32. The averages of only 20 trials are noisy.
      </p>
    </div>
  );
}

/* ───────────── Tab 3: rounds broken so far ───────────── */
interface Row {
  id: string;
  label: string;
  steps: number;
  total: number;
  color: string;
  kind: string;
  detail: string;
  cite: string;
  url: string;
}
const ROWS: Row[] = [
  {
    id: 'sfs', label: 'Semi-free-start collision (practical)', steps: 45, total: 64, color: AMBER, kind: 'SHA-256, 45 of 64 steps',
    detail: 'Yuan, Lu, Liu and Yu (ePrint 2026/3586, December 2026, preliminary version) report a practical semi-free-start collision for 45-step SHA-256, past the 43 steps of Zhao, Wang, Hu, Zhang and Wang (ePrint 2026/3415, the same month) and Li, Liu and Wang\'s 39 steps (2024). Semi-free-start means the attacker may pick the starting chaining value, which a real hash call never allows.',
    cite: 'Yuan, Lu, Liu, Yu, Practical Semi-Free-Start Collisions on Step-Reduced SHA-2 (ePrint 2026/3586, preliminary version)', url: 'https://eprint.iacr.org/2026/3586',
  },
  {
    id: 'pre', label: 'Preimage attack (not practical)', steps: 42, total: 64, color: BLUE, kind: 'SHA-256, 42 of 64 steps',
    detail: 'A meet-in-the-middle preimage attack on 42-step SHA-256 with time 2^251.7 and memory about 2^12. The generic cost is 2^256, so the saving is a factor of about 2^4.3 and the attack is far beyond any computer.',
    cite: 'Aoki, Guo, Matusiewicz, Sasaki, Wang, Preimages for Step-Reduced SHA-2, ASIACRYPT 2009 (ePrint 2009/477)', url: 'https://eprint.iacr.org/2009/477',
  },
  {
    id: 'full', label: 'Full SHA-256, any attack faster than generic', steps: 0, total: 64, color: GREEN, kind: 'SHA-256, all 64 steps',
    detail: 'No attack on the full 64 steps is known that beats the generic bounds: 2^128 for collisions and 2^256 for preimages. This page found none in the papers it checked or in the IACR ePrint feed of the last weeks, and states that as a limit of the search, not as a proof.',
    cite: 'NIST FIPS 180-4 defines the algorithm', url: 'https://doi.org/10.6028/NIST.FIPS.180-4',
  },
  {
    id: 'sha1', label: 'Contrast: SHA-1 free-start collision (practical)', steps: 80, total: 80, color: PINK, kind: 'SHA-1, 80 of 80 steps',
    detail: 'For SHA-1 the walls fell: a practical free-start collision on all 80 steps (2015, about 10 days on a 64-GPU cluster), then a practical collision on the full hash in 2017 and a practical chosen-prefix collision in 2020. Which is why SHA-1 is retired and why people watch SHA-256 for the same pattern.',
    cite: 'Stevens, Karpman, Peyrin, Freestart collision for full SHA-1 (ePrint 2015/967); Leurent and Peyrin, SHA-1 is a Shambles (ePrint 2020/014)', url: 'https://eprint.iacr.org/2020/014',
  },
];

function RoundsView({ preset }: { preset: Preset }): ReactElement {
  const [sel, setSel] = useState('sfs');
  // preset from a "see it" link: select the row named by the preset (sfs, pre, full or sha1)
  useEffect(() => {
    if (!preset || preset.tab !== 'rounds') return;
    setSel(ROWS.some((r) => r.id === preset.name) ? (preset.name as string) : 'sfs');
  }, [preset]);
  const row = ROWS.find((r) => r.id === sel) ?? ROWS[0];
  return (
    <div>
      <Says
        see="Bars showing how many of the 64 mixing steps experts have managed to beat in toy versions. The full version has no bar at all."
        tryThis="Click each bar, then the old SHA-1 bar. SHA-1 fell completely, SHA-256 has not. The question is whether the green gap will ever close."
      />
      <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 10px', display: 'grid', gap: 8 }} aria-label="Reduced-round attacks">
        {ROWS.map((r) => (
          <li key={r.id}>
            <button
              onClick={() => setSel(r.id)}
              aria-pressed={sel === r.id}
              style={{ ...S.rowBtn, outline: sel === r.id ? '2px solid var(--accent)' : 'none' }}
            >
              <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 600 }}>{r.label}</span>
                <span style={{ fontFamily: MONO, fontSize: 13, color: r.color }}>{r.id === 'full' ? '0 of 64 beaten' : `${r.steps} of ${r.total} steps`}</span>
              </span>
              <span style={{ display: 'block', height: 12, background: 'var(--bg)', borderRadius: 3, marginTop: 6, overflow: 'hidden' }} aria-hidden="true">
                <span style={{ display: 'block', height: '100%', width: `${(r.steps / r.total) * 100}%`, background: r.color }} />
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
        Only numbers I read in the source abstracts are shown. Step counts are for the compression function; each step is one of the 64 rounds in the SHA-256 loop. Other reduced-round records exist (for example for SHA-224, SHA-512 and for standard rather than semi-free-start collisions) and are left out because I did not verify their exact numbers. Each bar is a different kind of attack, so the bars are not directly comparable: a free-start or semi-free-start collision gives the attacker more freedom than a real hash call does.
      </p>
    </div>
  );
}

/* ───────────── Container ───────────── */
export default function Sha256Viz(): ReactElement {
  const [mode, setMode] = useState<Mode>('avalanche');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['avalanche', 'birthday', 'rounds'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['avalanche', 'Avalanche'], ['birthday', 'Birthday collisions'], ['rounds', 'Rounds broken so far']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of SHA-256">
      <div role="tablist" style={S.tabs} aria-label="Views">
        {tabs.map(([m, l]) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPreset(null); }} style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}>
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'avalanche' && <AvalancheView preset={preset} />}
        {mode === 'birthday' && <BirthdayView preset={preset} />}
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
