/**
 * Client-side search engine shared by the header overlay and /search.
 * No dependencies, no network after the index is loaded. Plain TypeScript (runs in Node too).
 *
 * Query syntax: words (every word must prefix-match a word of the title, context or text),
 * "quoted phrases", `type:feed|variant|page|watch|timeline|source|static`, `page:<slug>`.
 */

export type DocType = 'page' | 'variant' | 'timeline' | 'source' | 'watch' | 'feed' | 'static';

export interface Doc {
  t: DocType;
  title: string;
  text: string;
  /** Site path starting with "/" (the UI adds the base) or an external URL. */
  url: string;
  /** Page title, source or other context. */
  ctx: string;
  date?: string;
  /** Problem slugs this doc belongs to, space separated (for the page: filter). */
  p?: string;
}

export const GROUPS: { id: string; label: string; types: DocType[] }[] = [
  { id: 'pages', label: 'Pages', types: ['page', 'static'] },
  { id: 'variants', label: 'Variants', types: ['variant'] },
  { id: 'watch', label: 'Watching for', types: ['watch'] },
  { id: 'feed', label: 'Feed', types: ['feed'] },
  { id: 'timeline', label: 'Timeline', types: ['timeline'] },
  { id: 'sources', label: 'Sources', types: ['source'] },
];
export const TYPE_BADGE: Record<DocType, string> = {
  page: 'page', static: 'page', variant: 'variant', watch: 'watching', feed: 'feed', timeline: 'timeline', source: 'source',
};

/** Lowercase, strip diacritics, treat - _ / as spaces. */
export const normalize = (s: string): string =>
  s.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[-_/]/g, ' ');

export const tokenize = (s: string): string[] => normalize(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

interface Prepared { doc: Doc; title: string[]; ctx: string[]; text: string[]; flat: string; pages: string[]; time: number }
export interface Index { docs: Prepared[]; newest: number }

export function buildIndex(docs: Doc[]): Index {
  const prepared = docs.map((doc) => ({
    doc,
    title: [...new Set(tokenize(doc.title))],
    ctx: [...new Set(tokenize(doc.ctx))],
    text: [...new Set(tokenize(doc.text))],
    flat: ' ' + tokenize(`${doc.title} ${doc.ctx} ${doc.text}`).join(' ') + ' ',
    pages: (doc.p ?? '').split(' ').filter(Boolean),
    time: doc.date ? Date.parse(doc.date) || 0 : 0,
  }));
  return { docs: prepared, newest: Math.max(0, ...prepared.map((d) => d.time)) };
}

export interface Query { terms: string[]; phrases: string[][]; type?: string; page?: string; empty: boolean }

export function parseQuery(q: string): Query {
  let type: string | undefined;
  let page: string | undefined;
  const phrases: string[][] = [];
  let rest = q.replace(/"([^"]*)"/g, (_, p: string) => {
    const t = tokenize(p);
    if (t.length) phrases.push(t);
    return ' ';
  });
  rest = rest.replace(/\b(type|page):(\S+)/gi, (_, k: string, v: string) => {
    if (k.toLowerCase() === 'type') type = v.toLowerCase();
    else page = v.toLowerCase();
    return ' ';
  });
  const terms = tokenize(rest);
  return { terms, phrases, type, page, empty: !terms.length && !phrases.length && !type && !page };
}

/** Score of one query term in one token list: 2 for an exact word, 1 for a prefix, 0 for none. */
function fieldHit(tokens: string[], term: string): number {
  let best = 0;
  for (const t of tokens) {
    if (t === term) return 2;
    if (best < 1 && t.startsWith(term)) best = 1;
  }
  return best;
}

const TYPE_BOOST: Record<DocType, number> = { page: 30, static: 25, variant: 8, watch: 4, feed: 3, timeline: 0, source: 0 };

export interface Hit { doc: Doc; score: number }

export function search(index: Index, q: string, limit = 40): { hits: Hit[]; total: number; query: Query } {
  const query = parseQuery(q);
  if (query.empty) return { hits: [], total: 0, query };
  const hits: Hit[] = [];
  for (const d of index.docs) {
    const t = d.doc.t;
    if (query.type && t !== query.type && !(query.type === 'pages' && t === 'static')) continue;
    if (query.page && !d.pages.includes(query.page)) continue;
    let score = 0;
    let ok = true;
    for (const term of query.terms) {
      const ht = fieldHit(d.title, term);
      const hc = fieldHit(d.ctx, term);
      const hx = fieldHit(d.text, term);
      if (!ht && !hc && !hx) { ok = false; break; }
      score += ht * 10 + hc * 2 + hx * 1;
    }
    if (!ok) continue;
    for (const ph of query.phrases) {
      const needle = ' ' + ph.join(' ') + ' ';
      if (!d.flat.includes(needle)) { ok = false; break; }
      score += d.title.length && (' ' + d.title.join(' ') + ' ').includes(needle) ? 20 : 8;
    }
    if (!ok) continue;
    score += TYPE_BOOST[t] - Math.min(5, d.doc.title.length / 40); // short titles first
    if (d.time && index.newest) score += Math.max(0, 3 - (index.newest - d.time) / (86400000 * 20)); // up to +3, fades over 60 days
    if (!query.terms.length && !query.phrases.length) score += d.time ? 0 : 1; // filter-only: newest first below
    hits.push({ doc: d.doc, score });
  }
  const filterOnly = !query.terms.length && !query.phrases.length;
  hits.sort((a, b) =>
    filterOnly
      ? (b.doc.date ?? '').localeCompare(a.doc.date ?? '') || a.doc.title.localeCompare(b.doc.title)
      : b.score - a.score || a.doc.title.localeCompare(b.doc.title));
  return { hits: hits.slice(0, limit), total: hits.length, query };
}

/** Words to highlight for a query (terms and phrase words). */
export const highlightTerms = (query: Query): string[] => [...new Set([...query.terms, ...query.phrases.flat()])];

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** HTML-escaped string with the matched word prefixes wrapped in <mark>. */
export function highlight(s: string, terms: string[]): string {
  if (!terms.length) return esc(s);
  let out = '';
  let last = 0;
  for (const m of s.matchAll(/[\p{L}\p{N}]+/gu)) {
    const norm = normalize(m[0]);
    const term = terms.find((t) => norm.startsWith(t));
    if (!term) continue;
    const i = m.index!;
    const n = Math.min(m[0].length, term.length);
    out += esc(s.slice(last, i)) + '<mark>' + esc(s.slice(i, i + n)) + '</mark>';
    last = i + n;
  }
  return out + esc(s.slice(last));
}

/** A short window of `text` around the first matched word (or its start). */
export function snippet(text: string, terms: string[], len = 150): string {
  if (!text) return '';
  if (text.length <= len) return text;
  let at = -1;
  for (const m of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    const norm = normalize(m[0]);
    if (terms.some((t) => norm.startsWith(t))) { at = m.index!; break; }
  }
  if (at < 0) return text.slice(0, len).replace(/\s+\S*$/, '') + '…';
  let start = Math.max(0, at - 40);
  if (start > 0) start = text.indexOf(' ', start) + 1 || start;
  const end = Math.min(text.length, start + len);
  return (start > 0 ? '…' : '') + text.slice(start, end).trim() + (end < text.length ? '…' : '');
}
