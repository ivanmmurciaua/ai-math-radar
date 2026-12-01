// Daily tracking (run by the GitHub Action; can also be run by hand: npm run track).
//  1. Ingests openai/math and anthropics/formal-math and turns anything new into signals.
//  2. Searches arXiv for the latest submissions on each watched problem.
// Everything ends up in src/data/feed.json. The fine-grained rating (riskDelta, summary)
// is done afterwards by the scheduled Claude agent: see CLAUDE_TRACKER.md.
import { ingest } from './ingest-repos.mjs';
import { appendFeed, clip, getText, idOf, today, loadWatch, matchProblems, plain } from './lib.mjs';

const DAYS_BACK = Number(process.env.TRACK_DAYS ?? 7);
const watch = await loadWatch();
const items = [];

// ── 1. AI repos ───────────────────────────────────────────────────────────────
const { openai, anthropic, prev } = await ingest();

// OpenAI's changelog is the cleanest source: one entry per date.
for (const h of openai.history) {
  const firstLine = plain(h.text.split('\n').find((l) => l.trim() && !l.startsWith('**')) ?? h.text).slice(0, 400);
  items.push({
    id: idOf(`openai-history-${h.date}`),
    date: h.date,
    problems: matchProblems(h.text, watch),
    source: 'openai-math',
    url: 'https://github.com/openai/math/blob/main/history.md',
    title: `openai/math · ${(h.text.match(/\*\*(.+?)\*\*/) ?? [, 'update'])[1]}`,
    summary: firstLine,
    signal: /withdraw|retract/i.test(h.text) ? 'retraction' : /formaliz/i.test(h.text) && !/new results/i.test(h.text) ? 'formalization' : 'breakthrough',
    addedBy: 'action',
  });
}

// Families that are new since the last ingest (on the first run there is no "before").
if (prev.openai) {
  const known = new Set(prev.openai.families.map((f) => f.n));
  for (const f of openai.families.filter((f) => !known.has(f.n))) {
    items.push({
      id: idOf(`openai-family-${f.n}`), date: today(),
      problems: matchProblems(`${f.title} ${f.summary}`, watch),
      source: 'openai-math', url: `https://github.com/openai/math/blob/main/CONTENTS.md#family-${f.n}`,
      title: `New family ${f.n}: ${f.title}`, summary: clip(f.summary),
      signal: 'breakthrough', addedBy: 'action',
    });
  }
  const hadLean = new Set(prev.openai.families.filter((f) => f.lean).map((f) => f.n));
  for (const f of openai.families.filter((f) => f.lean && known.has(f.n) && !hadLean.has(f.n))) {
    items.push({
      id: idOf(`openai-lean-${f.n}`), date: today(),
      problems: matchProblems(`${f.title} ${f.summary}`, watch),
      source: 'openai-math', url: f.lean,
      title: `Formalized in Lean: family ${f.n} (${f.title})`, summary: clip(f.summary, 300),
      signal: 'formalization', addedBy: 'action',
    });
  }
}

// Anthropic projects: each one is a Lean-verified result.
// Always emitted: appendFeed drops ids it already has, so only new ones get in.
for (const pr of anthropic.projects) {
  items.push({
    id: idOf(`anthropic-project-${pr.dir}`), date: today(),
    problems: matchProblems(pr.statement, watch),
    source: 'anthropic-formal-math', url: pr.url,
    title: `anthropics/formal-math · ${pr.dir}`, summary: clip(pr.statement),
    signal: 'formalization', addedBy: 'action',
  });
}

// ── 2. arXiv ─────────────────────────────────────────────────────────────────
const since = new Date(Date.now() - DAYS_BACK * 864e5);
for (const [slug, w] of Object.entries(watch)) {
  if (!w.arxiv) continue;
  const url = `https://export.arxiv.org/api/query?search_query=${encodeURIComponent(w.arxiv)}&sortBy=submittedDate&sortOrder=descending&max_results=15`;
  let xml;
  try { xml = await getText(url); } catch (e) { console.warn(`arXiv failed for ${slug}: ${e.message}`); continue; }
  for (const entry of xml.split('<entry>').slice(1)) {
    const get = (tag) => (entry.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)) ?? [])[1]?.trim() ?? '';
    const published = new Date(get('published'));
    if (published < since) continue;
    const absUrl = get('id').replace('http://', 'https://').replace(/v\d+$/, '');
    const title = plain(get('title'));
    const abstract = plain(get('summary'));
    items.push({
      id: idOf(absUrl), date: published.toISOString().slice(0, 10),
      problems: [...new Set([slug, ...matchProblems(`${title} ${abstract}`, watch)])],
      source: 'arxiv', url: absUrl, title,
      summary: clip(abstract),
      signal: 'discussion', // the Claude agent reclassifies it
      addedBy: 'action',
    });
  }
  await new Promise((r) => setTimeout(r, 3100)); // arXiv asks for ≥3 s between requests
}

// ── 3. IACR ePrint ───────────────────────────────────────────────────────────
// Cryptography is published on ePrint rather than arXiv. One RSS feed with the latest
// papers; only those that match a watched problem get in.
try {
  const rss = await getText('https://eprint.iacr.org/rss/rss.xml');
  for (const item of rss.split('<item>').slice(1)) {
    const get = (tag) => (item.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)) ?? [])[1]?.trim() ?? '';
    const published = new Date(get('pubDate'));
    if (!(published >= since)) continue;
    const title = plain(get('title'));
    const abstract = plain(get('description').replace(/^<!\[CDATA\[|\]\]>$/g, ''));
    const problems = matchProblems(`${title} ${abstract}`, watch);
    if (!problems.length) continue;
    const url = get('link');
    items.push({
      id: idOf(url), date: published.toISOString().slice(0, 10), problems,
      source: 'eprint', url, title, summary: clip(abstract),
      signal: 'discussion', addedBy: 'action',
    });
  }
} catch (e) { console.warn(`ePrint failed: ${e.message}`); }

// The same paper can show up in several searches: merge by id, joining the problems.
const byId = new Map();
for (const it of items) {
  const had = byId.get(it.id);
  if (had) had.problems = [...new Set([...had.problems, ...it.problems])];
  else byId.set(it.id, it);
}
const added = await appendFeed([...byId.values()]);
console.log(`New signals: ${added} (of ${items.length} candidates)`);
