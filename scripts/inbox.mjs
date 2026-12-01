// Turns the lines of inbox/inbox.md ("Pending" section) into daily feed signals.
// Format: - URL [#slug …] [comment] [> quoted text]
import { readFile, writeFile, appendFile } from 'node:fs/promises';
import { appendFeed, idOf, today, loadWatch, matchProblems, p } from './lib.mjs';

const file = p('inbox/inbox.md');
const md = await readFile(file, 'utf8');
const [head, pendingBlock = ''] = md.split(/^## Pending\s*$/m);
const lines = pendingBlock.split('\n').filter((l) => /^\s*-\s+https?:\/\//.test(l));
if (!lines.length) { console.log('Inbox is empty.'); process.exit(0); }

const watch = await loadWatch();

async function pageTitle(url) {
  // X/Twitter requires a login: do not try to read it.
  if (/(^|\.)(x|twitter)\.com$/.test(new URL(url).hostname)) return null;
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'ai-math-radar-inbox' }, signal: AbortSignal.timeout(10000) });
    const html = (await r.text()).slice(0, 200_000);
    const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i);
    const t = og?.[1] ?? html.match(/<title[^>]*>([^<]+)/i)?.[1];
    return t?.trim().replace(/\s+/g, ' ') ?? null;
  } catch { return null; }
}

const items = [];
for (const line of lines) {
  const body = line.replace(/^\s*-\s+/, '');
  const url = body.match(/^(\S+)/)[1];
  const rest = body.slice(url.length);
  const [comment, quote] = rest.split(/\s>\s?/, 2).map((s) => s?.trim() ?? '');
  const tags = [...comment.matchAll(/#([\w-]+)/g)].map((m) => m[1]);
  const note = comment.replace(/#[\w-]+/g, '').trim();
  const host = new URL(url).hostname.replace(/^www\./, '');
  const isX = /^(x|twitter)\.com$/.test(host);
  const title = (await pageTitle(url)) ?? (isX ? `Post on X by @${url.split('/')[3] ?? '?'}` : host);
  const text = [quote && `"${quote.replace(/^["“”]+|["“”]+$/g, '')}"`, note].filter(Boolean).join(' — ');
  items.push({
    id: idOf(url), date: today(),
    problems: [...new Set([...tags.filter((t) => watch[t]), ...matchProblems(`${title} ${text}`, watch)])],
    source: isX ? 'x' : /arxiv\.org$/.test(host) ? 'arxiv' : 'inbox',
    url, title, summary: text || 'Shared by hand, not rated yet.',
    signal: 'discussion', addedBy: 'user',
  });
}

const added = await appendFeed(items);
await appendFile(p('inbox/processed.md'), `\n## ${today()}\n${lines.join('\n')}\n`);
await writeFile(file, `${head}## Pending\n\n`);
console.log(`Inbox: ${added} new signals from ${lines.length} links.`);
