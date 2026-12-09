// Daily tracking (run by the GitHub Action; can also be run by hand: npm run track).
//  1. Ingests openai/math and anthropics/formal-math and turns anything new into signals.
//  2. Searches arXiv for the latest submissions on each watched problem.
// Everything ends up in src/data/feed.json. The fine-grained rating (riskDelta, summary)
// is done afterwards by the scheduled Claude agent: see CLAUDE_TRACKER.md.
import { ingest } from './ingest-repos.mjs';
import { ingestCertMachine } from './ingest-certmachine.mjs';
import { sideRepoItems } from './side-repos.mjs';
import { ecdlpLiveItems } from './ecdlp-live.mjs';
import { contributionItems } from './contributions.mjs';
import { appendFeed, clip, getText, idOf, today, loadWatch, matchProblems, plain, readJSON, writeJSON, p } from './lib.mjs';

const DAYS_BACK = Number(process.env.TRACK_DAYS ?? 7);
const watch = await loadWatch();
const items = [];

// ── 1. AI repos ───────────────────────────────────────────────────────────────
const { openai, anthropic, formalConjectures, prev } = await ingest();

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

// cert-machine: independent replays of published Lean proofs. A change in a problem's headline verdict
// (for example Hodge going from "not confirmed" to "certified") becomes a signal.
try {
  const before = await readJSON(p('src/data/repos/cert-machine.json'), null);
  const after = await ingestCertMachine();
  await writeJSON(p('src/data/repos/cert-machine.json'), after);
  for (const [slug, v] of Object.entries(after.problems)) {
    const was = before?.problems?.[slug]?.headline ?? null;
    if (!v.headline || v.headline === was) continue;
    items.push({
      id: idOf(`cert-machine-${slug}-${v.headline}-${after.sha}`), date: today(), problems: [slug],
      source: 'github', url: `https://github.com/carlostoledo1891/cert-machine/tree/${after.sha}/certs`,
      title: `Independent replay (cert-machine): ${slug} headline is now ${v.headline}${was ? ` (was ${was})` : ''}`,
      summary: v.rows.map((r) => `${r.id}: ${r.verdict}`).join('; ').slice(0, 400),
      signal: v.headline === 'refuted' ? 'retraction' : 'formalization', addedBy: 'action',
    });
  }
} catch (e) { console.warn(`cert-machine failed: ${e.message}`); }

// New math repositories from OpenAI, Anthropic and Google DeepMind outside the ones ingested above.
items.push(...await sideRepoItems(DAYS_BACK, watch));

// ── 2. arXiv ─────────────────────────────────────────────────────────────────
// The arXiv search API (export.arxiv.org) answers 403 to us since 2026-12-02, so we read the
// daily announcement RSS of every category a watched problem lives in, and keep the papers
// that match a watched problem (the `arxiv` queries in watch.json are no longer used).
const ARXIV_CATEGORIES = [
  'math.NT', 'math.AG', 'math.AP', 'math.CO', 'math.DS', 'math.GT', 'math.DG', 'math.LO',
  'math-ph', 'hep-th', 'quant-ph', 'cs.CC', 'cs.CR', 'cs.DS', 'cs.LO',
];
const since = new Date(Date.now() - DAYS_BACK * 864e5);
try {
  const rss = await getText(`https://rss.arxiv.org/rss/${ARXIV_CATEGORIES.join('+')}`);
  for (const item of rss.split('<item>').slice(1)) {
    const get = (tag) => (item.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)) ?? [])[1]?.trim() ?? '';
    const published = new Date(get('pubDate'));
    if (!(published >= since)) continue;
    const title = plain(get('title'));
    const abstract = plain(get('description').replace(/^[\s\S]*?Abstract:\s*/, ''));
    const problems = matchProblems(`${title} ${abstract}`, watch);
    if (!problems.length) continue;
    const absUrl = get('link').replace('http://', 'https://').replace(/v\d+$/, '');
    items.push({
      id: idOf(absUrl), date: published.toISOString().slice(0, 10), problems,
      source: 'arxiv', url: absUrl, title, summary: clip(abstract),
      signal: 'discussion', // the Claude agent reclassifies it
      addedBy: 'action',
    });
  }
} catch (e) { console.warn(`arXiv RSS failed: ${e.message}`); }

// google-deepmind/formal-conjectures: a watched conjecture marked solved with a formal proof is a signal.
// Emitted every run; appendFeed keeps only ids it has not seen, so each one enters once.
for (const [slug, decls] of Object.entries(formalConjectures.problems)) {
  for (const d of decls.filter((d) => d.status === 'solved' && d.proof)) {
    items.push({
      id: idOf(`formal-conjectures-solved-${d.file}-${d.theorem}`), date: today(), problems: [slug],
      source: 'formal-conjectures', url: d.url,
      title: `formal-conjectures marks ${d.theorem} as solved, with a formal proof`,
      summary: `Google DeepMind's formal-conjectures lists the Lean statement ${d.theorem} (${d.file.replace('FormalConjectures/', '')}) as solved and links a Lean proof: ${d.proof}`,
      signal: 'formalization', addedBy: 'action',
    });
  }
}

// ── Google DeepMind and Google Research blogs, and AlphaEvolve commits ───────
// The blogs carry all topics: keep posts that match a watched problem or clearly talk about math.
const MATH_HINTS = /\b(math|mathematic|theorem|proof|prove[sd]?|conjecture|lean|formal|alphaproof|alphaevolve|alphageometry|erd[őo]s|olympiad)\b/i;
for (const feed of ['https://deepmind.google/blog/rss.xml', 'https://research.google/blog/rss/']) {
  try {
    const rss = await getText(feed);
    for (const item of rss.split('<item>').slice(1)) {
      const get = (tag) => (item.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)) ?? [])[1]?.trim() ?? '';
      const published = new Date(get('pubDate'));
      if (!(published >= since)) continue;
      const title = plain(get('title'));
      const text = `${title} ${plain(get('description'))}`;
      const problems = matchProblems(text, watch);
      if (!problems.length && !MATH_HINTS.test(text)) continue;
      const url = get('link');
      items.push({
        id: idOf(url), date: published.toISOString().slice(0, 10), problems,
        source: 'google-blog', url, title, summary: `Post on ${new URL(url).hostname}. Not yet rated.`,
        signal: 'discussion', addedBy: 'action',
      });
    }
  } catch (e) { console.warn(`${feed} failed: ${e.message}`); }
}
try {
  const atom = await getText('https://github.com/google-deepmind/alphaevolve/commits/main.atom');
  for (const entry of atom.split('<entry>').slice(1)) {
    const title = plain((entry.match(/<title>([\s\S]*?)<\/title>/) ?? [])[1] ?? '');
    const updated = new Date((entry.match(/<updated>([^<]+)<\/updated>/) ?? [])[1]);
    if (!(updated >= since) || !/omega|matmul|matrix/i.test(title)) continue;
    const url = (entry.match(/<link[^>]+href="([^"]+)"/) ?? [])[1];
    items.push({
      id: idOf(url), date: updated.toISOString().slice(0, 10), problems: ['matrix-multiplication'],
      source: 'github', url, title: `google-deepmind/alphaevolve: ${title}`,
      summary: 'Commit to the AlphaEvolve repository touching matrix multiplication (omega).',
      signal: 'discussion', addedBy: 'action',
    });
  }
} catch (e) { console.warn(`alphaevolve feed failed: ${e.message}`); }

// ── Industry and government news: security warnings reach us here before any paper ──
// Added on 2026-12-03 after the eight-company post-quantum statement was missed. Only items about
// cryptography or quantum computing, or that match a watched problem, get in. (CISA's feed rejects
// automated clients, and we do not disguise the tracker as a browser.) Google's security blog was added on
// 2026-12-04 after Chrome's P-256 distrust announcement (2026-12-03) was missed, and the Ethereum
// Foundation blog on 2026-12-06 after its BN254 warning reached us only through a hand-run X scan.
const CRYPTO_HINTS = /post[- ]quantum|quantum|cryptograph|encryption|\bRSA\b|elliptic|\bPQC\b|ML-KEM|ML-DSA|\bTLS\b|ECDSA|EdDSA|P-256|P-384|secp256|certificate authorit|BN254|BLS12|pairing|SNARK/i;
const PQC_PROBLEMS = ['factoring-rsa', 'ecdlp', 'lattices'];
const industryItem = (url, title, text, date) => {
  const problems = matchProblems(`${title} ${text}`, watch);
  if (!problems.length && !CRYPTO_HINTS.test(`${title} ${text}`)) return null;
  const pqc = /post[- ]quantum|\bPQC\b|quantum-safe|quantum safe/i.test(`${title} ${text}`);
  return {
    id: idOf(url), date, problems: problems.length ? problems : pqc ? PQC_PROBLEMS : [],
    source: 'industry', url, title, summary: `Post on ${new URL(url).hostname}. Not yet rated.`,
    signal: 'discussion', addedBy: 'action',
  };
};
for (const feed of ['https://openai.com/news/rss.xml', 'https://blog.cloudflare.com/rss/', 'https://www.nist.gov/news-events/news/rss.xml', 'https://blog.google/security/rss/', 'https://blog.ethereum.org/feed.xml']) {
  try {
    const rss = await getText(feed);
    for (const item of rss.split('<item>').slice(1)) {
      const get = (tag) => (item.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)) ?? [])[1]?.trim() ?? '';
      const published = new Date(get('pubDate'));
      if (!(published >= since)) continue;
      const url = plain(get('link'));
      const it = industryItem(url, plain(get('title')), plain(get('description')).slice(0, 2000), published.toISOString().slice(0, 10));
      if (it) items.push(it);
    }
  } catch (e) { console.warn(`${feed} failed: ${e.message}`); }
}
// Anthropic has no RSS: read the news index and keep the article slugs that look relevant.
// A slug enters once (deduplicated by id), dated the day it is first seen.
try {
  const page = await getText('https://www.anthropic.com/news');
  const slugs = [...new Set([...page.matchAll(/href="\/news\/([a-z0-9-]+)"/g)].map((m) => m[1]))];
  for (const slug of slugs) {
    const title = slug.replace(/-/g, ' ');
    const it = industryItem(`https://www.anthropic.com/news/${slug}`, title, '', today());
    if (it) items.push(it);
  }
} catch (e) { console.warn(`anthropic news failed: ${e.message}`); }

// ecdlp.live: only canary breaches, first breaks and frontier moves (see scripts/ecdlp-live.mjs).
try { items.push(...await ecdlpLiveItems()); } catch (e) { console.warn(`ecdlp.live failed: ${e.message}`); }

// Readers' contributions: news issues become unrated signals; corrections and outside PRs are listed
// in src/data/contributions.json for the daily agent (see scripts/contributions.mjs).
try { items.push(...await contributionItems()); } catch (e) { console.warn(`contributions failed: ${e.message}`); }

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

// Radar temperature: record today's point (src/data/temperature.json, one per UTC day).
const { recordTemperature } = await import('./temperature.mjs');
const t = recordTemperature();
if (t) console.log(`Radar temperature ${t.date}: ${t.value}`);
