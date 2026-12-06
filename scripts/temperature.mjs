// Radar temperature history: one point per UTC day in src/data/temperature.json.
//   node scripts/temperature.mjs             record today's snapshot (also called at the end of track.mjs)
//   node scripts/temperature.mjs --backfill  rebuild the series from git history since 2026-12-01
// Same formula as src/components/thermometer.ts: weighted mean of the break risk of the tier-list
// problems that have a page, weights by tier. Keep TIER_WEIGHT in sync with that file.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const TIER_WEIGHT = { 1: 6, 2: 5, 3: 4, 4: 3, 5: 2, 6: 1 };
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = `${ROOT}src/data/temperature.json`;
const FROM = '2026-12-01';

const riskOf = (mdx) => {
  const fm = mdx.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
  const m = fm.match(/^breakRisk:\s*(\d+)/m);
  return m ? Number(m[1]) : null;
};

/** Snapshot from raw inputs: watch (object) and gauges ({slug: breakRisk} of the pages that exist). */
export function snapshot(watch, gauges) {
  let num = 0, den = 0;
  const used = {};
  for (const [slug, e] of Object.entries(watch)) {
    if (!e.tier || gauges[slug] === undefined) continue;
    const w = TIER_WEIGHT[e.tier];
    num += w * gauges[slug]; den += w; used[slug] = gauges[slug];
  }
  if (!den) return null;
  return { value: Math.round(num / den), gauges: Object.fromEntries(Object.entries(gauges).sort(([a], [b]) => a.localeCompare(b))) };
}

export function snapshotFromDisk() {
  const dir = `${ROOT}src/content/problems/`;
  const gauges = {};
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.mdx'))) {
    const r = riskOf(readFileSync(dir + f, 'utf8'));
    if (r !== null) gauges[f.replace(/\.mdx$/, '')] = r;
  }
  return snapshot(JSON.parse(readFileSync(`${ROOT}src/data/watch.json`, 'utf8')), gauges);
}

const load = () => (existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : []);
const save = (a) => writeFileSync(OUT, JSON.stringify(a.sort((x, y) => x.date.localeCompare(y.date)), null, 2) + '\n');
const utcDay = (d = new Date()) => d.toISOString().slice(0, 10);

/** Append or replace today's entry. */
export function recordTemperature(date = utcDay()) {
  const s = snapshotFromDisk();
  if (!s) return null;
  const all = load().filter((e) => e.date !== date);
  all.push({ date, ...s });
  save(all);
  return { date, ...s };
}

const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });

function backfill() {
  const log = git('log', `--since=${FROM}T00:00:00Z`, '--format=%H %ct', '--', 'src/content/problems', 'src/data/watch.json')
    .trim().split('\n').filter(Boolean).map((l) => l.split(' '));
  const lastOfDay = new Map(); // git log is newest first: keep the first seen per UTC day
  for (const [sha, ct] of log) {
    const day = utcDay(new Date(Number(ct) * 1000));
    if (day >= FROM && !lastOfDay.has(day)) lastOfDay.set(day, sha);
  }
  const snaps = new Map();
  for (const [day, sha] of lastOfDay) {
    const watch = JSON.parse(git('show', `${sha}:src/data/watch.json`));
    const gauges = {};
    for (const f of git('ls-tree', '--name-only', sha, 'src/content/problems/').trim().split('\n')) {
      if (!f.endsWith('.mdx')) continue;
      const r = riskOf(git('show', `${sha}:${f}`));
      if (r !== null) gauges[f.split('/').pop().replace(/\.mdx$/, '')] = r;
    }
    const s = snapshot(watch, gauges);
    // days when some tier-list problem still had no page are skipped: the mean would cover a different set
    const tiers = Object.entries(watch).filter(([, e]) => e.tier).length;
    if (s && Object.keys(gauges).filter((g) => watch[g]?.tier).length === tiers) snaps.set(day, s);
  }
  const today = utcDay();
  snaps.set(today, snapshotFromDisk());
  // one entry per day: days without commits repeat the previous day
  const out = [];
  let prev = null;
  for (let t = new Date(`${FROM}T00:00:00Z`); utcDay(t) <= today; t = new Date(t.getTime() + 864e5)) {
    const day = utcDay(t);
    prev = snaps.get(day) ?? prev;
    if (prev) out.push({ date: day, ...prev });
  }
  save(out);
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = process.argv.includes('--backfill') ? backfill() : [recordTemperature()];
  for (const e of r) console.log(e?.date, e?.value);
}
