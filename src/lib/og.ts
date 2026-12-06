/** Open Graph card renderer: satori (no JSX) to SVG, resvg to a 1200x630 PNG. Font: Inter (OFL-1.1) from @fontsource/inter. */
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { STATUS, VERIFICATION, riskBand } from '../components/labels';

const require = createRequire(import.meta.url);
const dir = require.resolve('@fontsource/inter/package.json').replace(/package\.json$/, 'files/');
const fonts = [
  { name: 'Inter', data: readFileSync(dir + 'inter-latin-400-normal.woff'), weight: 400 as const, style: 'normal' as const },
  { name: 'Inter', data: readFileSync(dir + 'inter-latin-700-normal.woff'), weight: 700 as const, style: 'normal' as const },
];

// CSS variables of src/styles/global.css as hex (satori has no var()).
const C: Record<string, string> = {
  '--bg': '#0e1116', '--bg-3': '#1c2330', '--line': '#2a3342', '--text': '#e6e9ef', '--muted': '#8a94a6', '--accent': '#f5c451',
  '--solved': '#4ade80', '--open': '#94a3b8', '--claimed': '#f59e0b', '--partial': '#60a5fa', '--disproved': '#f472b6',
  '--v-peer': '#4ade80', '--v-lean': '#34d399', '--v-lean-partial': '#60a5fa', '--v-manuscript': '#f59e0b', '--v-none': '#64748b',
};
const hex = (v: string) => C[v.replace(/^var\((.*)\)$/, '$1')] ?? '#8a94a6';

const h = (type: string, style: Record<string, unknown>, children?: unknown): any => ({ type, props: { style: { display: 'flex', ...style }, children } });
const clip = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…');

export interface Card {
  kicker?: string;
  title: string;
  risk?: number; status?: keyof typeof STATUS; verification?: keyof typeof VERIFICATION;
  note?: string; date?: string;
}

async function png(tree: unknown): Promise<Uint8Array> {
  const svg = await satori(tree as any, { width: 1200, height: 630, fonts });
  return new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } }).render().asPng();
}

const frame = (children: unknown[]) =>
  h('div', { width: 1200, height: 630, background: C['--bg'], color: C['--text'], fontFamily: 'Inter', padding: '44px 64px 40px', flexDirection: 'column', position: 'relative', borderTop: `8px solid ${C['--accent']}` }, children);
const brand = h('div', { fontSize: 26, color: C['--muted'], fontWeight: 700 }, [
  h('span', { color: C['--accent'] }, 'ai-math-'), h('span', { color: C['--text'] }, 'radar'),
]);

function gauge(risk: number, big: number) {
  const b = riskBand(risk), col = hex(b.color);
  return h('div', { flexDirection: 'column', width: 1072 }, [
    h('div', { alignItems: 'baseline' }, [
      h('div', { fontSize: big, fontWeight: 700, color: col, lineHeight: 1 }, String(risk)),
      h('div', { fontSize: 38, color: col, marginLeft: 24, fontWeight: 700 }, `${b.word} · break risk`),
    ]),
    h('div', { width: 1072, height: 16, background: C['--bg-3'], borderRadius: 8, marginTop: 14 },
      h('div', { width: Math.max(8, Math.round(10.72 * risk)), height: 16, background: col, borderRadius: 8 })),
  ]);
}

export async function renderCard(c: Card): Promise<Uint8Array> {
  const st = c.status ? STATUS[c.status] : undefined;
  const ve = c.verification ? VERIFICATION[c.verification] : undefined;
  const kids: unknown[] = [brand];
  if (c.kicker) kids.push(h('div', { fontSize: 22, color: C['--muted'], marginTop: 16 }, c.kicker));
  kids.push(h('div', { fontSize: c.title.length > 48 ? 42 : 54, fontWeight: 700, lineHeight: 1.1, width: 1072, marginTop: c.kicker ? 4 : 20 }, clip(c.title, 70)));
  if (c.risk !== undefined) kids.push(h('div', { marginTop: 20 }, gauge(c.risk, 120)));
  const badges: unknown[] = [];
  if (st) badges.push(h('div', { fontSize: 26, fontWeight: 700, color: hex(st.color), marginRight: 28 }, st.label));
  if (ve) badges.push(h('div', { fontSize: 26, fontWeight: 700, color: hex(ve.color) }, ve.label));
  if (badges.length) kids.push(h('div', { marginTop: 20 }, badges));
  if (c.note) kids.push(h('div', { fontSize: 25, color: C['--text'], marginTop: 14, lineHeight: 1.35, width: 1072 }, clip(c.note, 180)));
  kids.push(h('div', { position: 'absolute', left: 64, top: 560, fontSize: 22, color: C['--muted'], justifyContent: 'space-between', width: 1072 }, [
    h('div', {}, c.date ? `Latest update ${c.date}` : 'Solved and open math problems, tracked daily'),
    h('div', {}, 'CC0'),
  ]));
  return png(frame(kids));
}

export async function renderHome(value: number): Promise<Uint8Array> {
  return png(frame([
    brand,
    h('div', { fontSize: 62, fontWeight: 700, lineHeight: 1.1, marginTop: 40, width: 1000 }, 'Which big math problems are close to breaking?'),
    h('div', { fontSize: 28, color: C['--muted'], marginTop: 18 }, 'Radar temperature, weighted by what breaks if each falls'),
    h('div', { marginTop: 36 }, gauge(value, 140)),
    h('div', { position: 'absolute', left: 64, top: 560, fontSize: 22, color: C['--muted'] }, 'Explained at four levels, tracked daily'),
  ]));
}

export const pngResponse = (data: Uint8Array) => new Response(data, { headers: { 'Content-Type': 'image/png' } });

export interface TempCard { value: number; delta: number; days: number; series: { value: number }[]; movers: { name: string; before: number; after: number }[] }

/** Thermometer card: big temperature, 7-day change, a small line chart and the biggest movers. */
export async function renderTemperature(t: TempCard): Promise<Uint8Array> {
  const b = riskBand(t.value), col = hex(b.color);
  const W = 460, H = 200, pad = 14;
  const vals = t.series.map((s) => s.value);
  const lo = Math.max(0, Math.min(...vals) - 8), hi = Math.min(100, Math.max(...vals) + 8);
  const top = Math.max(hi, lo + 20), bottom = lo;
  const xy = vals.map((v, i) => [
    pad + (vals.length > 1 ? (i / (vals.length - 1)) * (W - 2 * pad) : (W - 2 * pad) / 2),
    H - pad - ((v - bottom) / (top - bottom)) * (H - 2 * pad),
  ]);
  const seg = xy.slice(1).map(([x, y], i) => ({ type: 'line', props: { x1: xy[i][0], y1: xy[i][1], x2: x, y2: y, stroke: hex(riskBand(vals[i + 1]).color), strokeWidth: 5, strokeLinecap: 'round' } }));
  const dots = xy.map(([x, y], i) => ({ type: 'circle', props: { cx: x, cy: y, r: i === xy.length - 1 ? 9 : 5, fill: i === xy.length - 1 ? col : C['--bg'], stroke: hex(riskBand(vals[i]).color), strokeWidth: 3 } }));
  const guides = [35, 70].filter((g) => g > bottom && g < top).map((g) => {
    const y = H - pad - ((g - bottom) / (top - bottom)) * (H - 2 * pad);
    return { type: 'line', props: { x1: 0, y1: y, x2: W, y2: y, stroke: C['--line'], strokeWidth: 2, strokeDasharray: '6 6' } };
  });
  const chart = { type: 'svg', props: { width: W, height: H, viewBox: `0 0 ${W} ${H}`, children: [...guides, ...seg, ...dots] } };
  const change = t.delta === 0 ? 'unchanged' : `${t.delta > 0 ? '+' : ''}${t.delta}°`;
  const changeCol = t.delta > 0 ? C['--claimed'] : t.delta < 0 ? C['--partial'] : C['--muted'];
  return png(frame([
    brand,
    h('div', { fontSize: 30, color: C['--muted'], marginTop: 14 }, 'Radar temperature'),
    h('div', { marginTop: 10, justifyContent: 'space-between', alignItems: 'center', width: 1072 }, [
      h('div', { flexDirection: 'column' }, [
        h('div', { alignItems: 'baseline' }, [
          h('div', { fontSize: 160, fontWeight: 700, color: col, lineHeight: 1 }, `${t.value}°`),
          h('div', { fontSize: 44, fontWeight: 700, color: col, marginLeft: 20 }, b.word),
        ]),
        h('div', { fontSize: 34, fontWeight: 700, color: changeCol, marginTop: 8 }, `${change} over ${t.days > 0 ? `${t.days} days` : 'the last 7 days'}`),
      ]),
      h('div', { width: W, height: H }, chart),
    ]),
    t.movers.length
      ? h('div', { flexDirection: 'column', marginTop: 16 }, [
          h('div', { fontSize: 21, color: C['--muted'], marginBottom: 2 }, 'Biggest moves'),
          ...t.movers.map((m) => h('div', { fontSize: 28, fontWeight: 700, marginTop: 2 }, [
            h('span', {}, m.name), h('span', { color: C['--muted'], marginLeft: 16, fontWeight: 400 }, `${m.before} to `),
            h('span', { color: hex(riskBand(m.after).color), marginLeft: 8 }, String(m.after)),
          ])),
        ])
      : h('div', {}, ''),
    h('div', { position: 'absolute', left: 64, top: 560, fontSize: 22, color: C['--muted'], justifyContent: 'space-between', width: 1072 }, [
      h('div', {}, 'Weighted by what breaks if each problem falls'), h('div', {}, 'CC0'),
    ]),
  ]));
}
