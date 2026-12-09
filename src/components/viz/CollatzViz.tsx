import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';

import { Says, useVizShow } from './explain';

type Mode = 'orbita' | 'arbol' | 'parada';
/** A request to apply a preset: `n` changes on every request so the same preset can be applied twice. */
type Preset = { n: number; tab: Mode; name?: string } | null;

const MAX_STEPS = 200000;

/** Orbit of n using BigInt (no overflow). Returns the values as BigInt. */
function orbitOf(n0: bigint): { vals: bigint[]; reached1: boolean } {
  const vals: bigint[] = [n0];
  let n = n0;
  while (n !== 1n && vals.length <= MAX_STEPS) {
    n = n % 2n === 0n ? n / 2n : 3n * n + 1n;
    vals.push(n);
  }
  return { vals, reached1: n === 1n };
}

function parseN(s: string): bigint | null {
  const t = s.trim();
  if (!/^\d{1,40}$/.test(t)) return null;
  const n = BigInt(t);
  return n >= 1n ? n : null;
}

const fmt = (v: bigint) => {
  const s = v.toString();
  return s.length > 18 ? `${s[0]}.${s.slice(1, 5)}e${s.length - 1}` : s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
};

/** Total stopping time using Number (small n only). */
function stopTime(n: number): number {
  let k = 0;
  while (n !== 1) {
    n = n % 2 === 0 ? n / 2 : 3 * n + 1;
    k++;
  }
  return k;
}

function useCanvas(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, deps: unknown[]) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const render = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = c.clientWidth, h = c.clientHeight;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      draw(ctx, w, h);
    };
    render();
    const ro = new ResizeObserver(render);
    ro.observe(c);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

/* ───────────── Mode 1: orbit ───────────── */
function OrbitView({ preset }: { preset: Preset }) {
  const [txt, setTxt] = useState('27');
  const [log, setLog] = useState(true);

  // preset from a "see it" link: the orbit of 6's cousin 27, or of the huge number 2^100 + 1
  useEffect(() => {
    if (!preset || preset.tab !== 'orbita') return;
    if (preset.name === 'n27') setTxt('27');
    else if (preset.name === 'huge') setTxt(String(2n ** 100n + 1n));
  }, [preset]);
  const [hover, setHover] = useState<number | null>(null);
  const n = parseN(txt);
  const res = useMemo(() => (n ? orbitOf(n) : null), [n]);

  const W = 900, H = 340, pl = 56, pr = 14, pt = 14, pb = 30;
  let body: ReactElement | null = null;
  let stats: ReactElement | null = null;

  if (res) {
    const { vals, reached1 } = res;
    const nums = vals.map((v) => Number(v));
    const peak = vals.reduce((a, b) => (b > a ? b : a), 0n);
    const steps = vals.length - 1;
    const f = (v: number) => (log ? Math.log10(Math.max(v, 1)) : v);
    const maxY = Math.max(...nums.map(f), 1e-9);
    const minY = log ? 0 : 0;
    const x = (i: number) => pl + (steps === 0 ? 0 : (i / steps) * (W - pl - pr));
    const y = (v: number) => pt + (1 - (f(v) - minY) / (maxY - minY || 1)) * (H - pt - pb);
    const pts = nums.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    const ticks = log
      ? Array.from({ length: Math.floor(maxY) + 1 }, (_, i) => ({ v: i, label: `10^${i}` }))
      : [0, 0.25, 0.5, 0.75, 1].map((t) => ({ v: t * maxY, label: fmt(BigInt(Math.round(t * maxY))) }));
    const hi = hover !== null ? Math.min(hover, steps) : null;
    body = (
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Collatz orbit of ${txt}: ${steps} steps, peak ${fmt(peak)}`}
        style={{ width: '100%', height: 'auto', display: 'block', touchAction: 'none' }}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * W;
          setHover(Math.max(0, Math.min(steps, Math.round(((px - pl) / (W - pl - pr)) * steps))));
        }}
        onPointerLeave={() => setHover(null)}
      >
        {ticks.map((t, i) => {
          const yy = pt + (1 - (t.v - minY) / (maxY - minY || 1)) * (H - pt - pb);
          return (
            <g key={i}>
              <line x1={pl} x2={W - pr} y1={yy} y2={yy} stroke="var(--line)" strokeWidth="1" />
              <text x={pl - 6} y={yy + 4} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily="var(--mono)">{t.label}</text>
            </g>
          );
        })}
        <text x={pl} y={H - 8} fontSize="11" fill="var(--muted)" fontFamily="var(--mono)">step 0</text>
        <text x={W - pr} y={H - 8} textAnchor="end" fontSize="11" fill="var(--muted)" fontFamily="var(--mono)">step {steps}</text>
        <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth="1.6" strokeLinejoin="round" />
        {hi !== null && (
          <g>
            <line x1={x(hi)} x2={x(hi)} y1={pt} y2={H - pb} stroke="var(--accent-2)" strokeDasharray="3 3" />
            <circle cx={x(hi)} cy={y(nums[hi])} r="4" fill="var(--accent-2)" />
            <text x={Math.min(x(hi) + 8, W - 150)} y={pt + 14} fontSize="12" fill="var(--text)" fontFamily="var(--mono)">
              step {hi}: {fmt(vals[hi])}
            </text>
          </g>
        )}
      </svg>
    );
    stats = (
      <div style={S.stats} aria-live="polite">
        <span><b style={S.num}>{steps}</b> steps to reach 1{!reached1 && ' (cut off)'}</span>
        <span>peak <b style={S.num}>{fmt(peak)}</b></span>
        <span>odd steps <b style={S.num}>{vals.slice(0, -1).filter((v) => v % 2n === 1n).length}</b></span>
      </div>
    );
  }

  return (
    <div>
      <Says
        see="A line chart of one number's journey. Each step halves it if even, or triples it and adds one if odd. The line jumps up and down, then lands on 1."
        tryThis="Press 27 and hover along the line to see it climb to 9232 before it falls. Then press 2^100+1: even a gigantic start still ends at 1."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          n =
          <input
            style={S.input}
            value={txt}
            inputMode="numeric"
            aria-label="Starting number n"
            aria-invalid={!n}
            onChange={(e) => setTxt(e.target.value)}
          />
        </label>
        {[27, 97, 871, 6171].map((p) => (
          <button key={p} style={S.chip} onClick={() => setTxt(String(p))}>{p}</button>
        ))}
        <button style={S.chip} onClick={() => setTxt(String(2n ** 100n + 1n))}>2^100+1</button>
        <label style={S.lbl}>
          <input type="checkbox" checked={log} onChange={(e) => setLog(e.target.checked)} /> log scale
        </label>
      </div>
      {!n && <p style={S.err}>Enter a positive integer of up to 40 digits.</p>}
      {stats}
      {body}
      <p style={S.cap}>
        Hover over the chart to read each value. Try 27: it climbs to 9232 before falling to 1 in 111 steps.
      </p>
    </div>
  );
}

/* ───────────── Mode 2: inverse tree ───────────── */
function TreeView({ preset }: { preset: Preset }) {
  const [depth, setDepth] = useState(24);
  const [turn, setTurn] = useState(0.12);

  // preset from a "see it" link: grow the tree to many levels
  useEffect(() => {
    if (preset && preset.tab === 'arbol' && preset.name === 'deep') { setDepth(32); setTurn(0.12); }
  }, [preset]);

  const nodes = useMemo(() => {
    // Backward BFS from 1. Each node: value, parent (index), depth, edge type (even/odd).
    type N = { v: number; p: number; d: number; odd: boolean };
    const out: N[] = [{ v: 1, p: -1, d: 0, odd: false }];
    let level = [0];
    for (let d = 1; d <= depth; d++) {
      const next: number[] = [];
      for (const i of level) {
        const m = out[i].v;
        out.push({ v: m * 2, p: i, d, odd: false });
        next.push(out.length - 1);
        if (m % 6 === 4 && m > 4) {
          out.push({ v: (m - 1) / 3, p: i, d, odd: true });
          next.push(out.length - 1);
        }
      }
      level = next;
    }
    return out;
  }, [depth]);

  const ref = useCanvas(
    (ctx, w, h) => {
      const L = Math.min(h / (depth + 2) * 1.1, 14);
      const px = new Float64Array(nodes.length), py = new Float64Array(nodes.length), an = new Float64Array(nodes.length);
      px[0] = w / 2; py[0] = h - 10; an[0] = -Math.PI / 2;
      ctx.lineCap = 'round';
      for (let i = 1; i < nodes.length; i++) {
        const nd = nodes[i], p = nd.p;
        // even inverse step (×2): gentle turn to one side; odd ((m-1)/3): turn to the other
        an[i] = an[p] + (nd.odd ? -turn * 1.6 : turn * 0.6);
        px[i] = px[p] + Math.cos(an[i]) * L;
        py[i] = py[p] + Math.sin(an[i]) * L;
        const t = nd.d / depth;
        ctx.strokeStyle = nd.odd ? `hsla(${200 - t * 30},80%,${70 - t * 20}%,.9)` : `hsla(${45 - t * 20},85%,${60 - t * 15}%,.85)`;
        ctx.lineWidth = Math.max(0.6, 2.6 - t * 2);
        ctx.beginPath();
        ctx.moveTo(px[p], py[p]);
        ctx.lineTo(px[i], py[i]);
        ctx.stroke();
      }
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(px[0], py[0], 4, 0, 7);
      ctx.fill();
    },
    [nodes, depth, turn],
  );

  return (
    <div>
      <Says
        see="A tree growing upward from 1. Every number that eventually falls to 1 sits on a branch, so walking down any branch is the game played in reverse."
        tryThis="Slide levels back to the right and watch the tree fill up with more and more numbers. The question is whether every whole number ends up on it."
      />
      <div style={S.row}>
        <label style={S.lbl}>
          levels back: <b style={S.num}>{depth}</b>
          <input type="range" min={6} max={34} value={depth} onChange={(e) => setDepth(+e.target.value)} aria-label="Tree levels" />
        </label>
        <label style={S.lbl}>
          turn: <b style={S.num}>{turn.toFixed(2)}</b>
          <input type="range" min={0.04} max={0.3} step={0.01} value={turn} onChange={(e) => setTurn(+e.target.value)} aria-label="Turn angle" />
        </label>
        <span style={S.mut}>{nodes.length.toLocaleString('en-US')} numbers</span>
      </div>
      <canvas
        ref={ref}
        role="img"
        aria-label="Inverse Collatz tree: all numbers that reach 1 in at most the chosen number of levels, drawn as branches"
        style={{ ...S.canvas, height: 460 }}
      />
      <p style={S.cap}>
        We start at 1 (bottom) and walk backwards: from m you can always go to 2m (yellow branch, gentle turn) and, if m leaves remainder 4 when divided by 6, also to (m−1)/3 (blue branch, turn to the other side). The conjecture says this tree ends up covering every positive integer.
      </p>
    </div>
  );
}

/* ───────────── Mode 3: stopping times ───────────── */
function StopView() {
  const NMAX = 10000;
  const data = useMemo(() => {
    const a = new Uint16Array(NMAX + 1);
    for (let n = 1; n <= NMAX; n++) a[n] = stopTime(n);
    return a;
  }, []);
  const maxS = useMemo(() => Math.max(...data), [data]);
  const best = useMemo(() => data.indexOf(maxS), [data, maxS]);

  const ref = useCanvas(
    (ctx, w, h) => {
      const pl = 40, pb = 22, pt = 8, pr = 8;
      ctx.font = '11px ui-monospace, monospace';
      ctx.fillStyle = '#9aa4b2';
      ctx.strokeStyle = 'rgba(150,160,180,.18)';
      for (let k = 0; k <= 4; k++) {
        const v = (maxS * k) / 4, yy = h - pb - (v / maxS) * (h - pb - pt);
        ctx.beginPath(); ctx.moveTo(pl, yy); ctx.lineTo(w - pr, yy); ctx.stroke();
        ctx.fillText(String(Math.round(v)), 4, yy + 4);
      }
      ctx.fillText('n = 1', pl, h - 6);
      ctx.textAlign = 'right';
      ctx.fillText(`n = ${NMAX}`, w - pr, h - 6);
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(245,196,81,.55)';
      for (let n = 1; n <= NMAX; n++) {
        const xx = pl + ((n - 1) / (NMAX - 1)) * (w - pl - pr);
        const yy = h - pb - (data[n] / maxS) * (h - pb - pt);
        ctx.fillRect(xx, yy, 1.6, 1.6);
      }
    },
    [data, maxS],
  );

  return (
    <div>
      <Says
        see="One dot for every number from 1 to 10,000. How high a dot sits tells how many steps that number needs to reach 1."
        tryThis="Look at the cloud: it is messy, with no pattern you could write as a formula. Find the highest dot, the number that takes the longest."
      />
      <div style={S.stats}>
        <span>n from 1 to {NMAX.toLocaleString('en-US')}</span>
        <span>maximum: n = <b style={S.num}>{best}</b> with <b style={S.num}>{maxS}</b> steps</span>
      </div>
      <canvas
        ref={ref}
        role="img"
        aria-label={`Scatter plot: steps to reach 1 for each n from 1 to ${NMAX}. The maximum is n=${best} with ${maxS} steps.`}
        style={{ ...S.canvas, height: 380 }}
      />
      <p style={S.cap}>
        Each dot is an n and the number of steps it needs to reach 1. There is no formula: the dots cluster in bands and grow slowly, roughly like log n, but with a lot of noise.
      </p>
    </div>
  );
}

/* ───────────── Container ───────────── */
export default function CollatzViz() {
  const [mode, setMode] = useState<Mode>('orbita');
  const [preset, setPreset] = useState<Preset>(null);
  const seq = useRef(0);
  const { frameStyle } = useVizShow(['orbita', 'arbol', 'parada'], (tab, name) => {
    setMode(tab as Mode);
    setPreset({ n: ++seq.current, tab: tab as Mode, name });
  });
  const tabs: [Mode, string][] = [['orbita', 'Orbit'], ['arbol', 'Inverse tree'], ['parada', 'Stopping times']];
  return (
    <section style={{ ...S.box, ...frameStyle }} aria-label="Interactive visualization of the Collatz conjecture">
      <div role="tablist" style={S.tabs}>
        {tabs.map(([m, l]) => (
          <button
            key={m}
            role="tab"
            aria-selected={mode === m}
            onClick={() => { setMode(m); setPreset(null); }}
            style={{ ...S.tab, ...(mode === m ? S.tabOn : null) }}
          >
            {l}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {mode === 'orbita' && <OrbitView preset={preset} />}
        {mode === 'arbol' && <TreeView preset={preset} />}
        {mode === 'parada' && <StopView />}
      </div>
    </section>
  );
}

const S: Record<string, CSSProperties> = {
  box: { width: '100%', maxWidth: 1000, margin: '1.5rem auto', padding: '1rem', background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 'var(--radius)', boxSizing: 'border-box', color: 'var(--text)' },
  tabs: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 },
  tab: { background: 'var(--bg-3)', color: 'var(--muted)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--line)', borderRadius: 999, padding: '6px 14px', cursor: 'pointer', fontSize: 14 },
  tabOn: { color: '#0e1116', background: 'var(--accent)', borderColor: 'var(--accent)', fontWeight: 600 },
  row: { display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 },
  lbl: { display: 'inline-flex', gap: 8, alignItems: 'center', fontSize: 14, color: 'var(--text)' },
  input: { width: '14ch', background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 6, padding: '5px 8px', fontFamily: 'var(--mono)', fontSize: 14 },
  chip: { background: 'var(--bg-3)', color: 'var(--accent-2)', border: '1px solid var(--line)', borderRadius: 6, padding: '4px 10px', cursor: 'pointer', fontFamily: 'var(--mono)', fontSize: 13 },
  stats: { display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 14, color: 'var(--muted)', marginBottom: 8 },
  num: { color: 'var(--accent)', fontFamily: 'var(--mono)' },
  mut: { color: 'var(--muted)', fontSize: 13 },
  err: { color: '#f472b6', fontSize: 14, margin: '4px 0' },
  cap: { color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.5, margin: '10px 0 0' },
  canvas: { width: '100%', display: 'block', background: 'var(--bg)', borderRadius: 8, border: '1px solid var(--line)' },
};
