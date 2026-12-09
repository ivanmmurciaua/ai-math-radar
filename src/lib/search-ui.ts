import { buildIndex, search, GROUPS, TYPE_BADGE, highlight, highlightTerms, snippet, type Doc, type Index } from './search';

let pending: Promise<Index> | null = null;

/** Fetches the index once, on first use. */
export function loadIndex(indexUrl: string): Promise<Index> {
  pending ??= fetch(indexUrl)
    .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Doc[]>; })
    .then(buildIndex)
    .catch((e) => { pending = null; throw e; });
  return pending;
}

const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Renders grouped results into `root`; returns the number of rows. Rows are <a class="sr-row">. */
export function renderResults(root: HTMLElement, index: Index, q: string, base: string, limit: number): { shown: number; total: number } {
  const { hits, total, query } = search(index, q, limit);
  const terms = highlightTerms(query);
  const href = (u: string) => (u.startsWith('/') ? base + u : u);
  let html = '';
  for (const g of GROUPS) {
    const rows = hits.filter((h) => g.types.includes(h.doc.t));
    if (!rows.length) continue;
    html += `<div class="sr-group" role="group" aria-label="${g.label}"><div class="sr-h">${g.label}</div>`;
    for (const { doc } of rows) {
      const ext = !doc.url.startsWith('/');
      const body = doc.t === 'timeline' || doc.t === 'source' ? '' : snippet(doc.text, terms);
      html += `<a class="sr-row" role="option" href="${attr(href(doc.url))}"${ext ? ' rel="noopener" target="_blank"' : ''}>`
        + `<span class="sr-top"><span class="sr-badge sr-${doc.t}">${TYPE_BADGE[doc.t]}</span>`
        + `<span class="sr-title">${highlight(doc.title, terms)}</span></span>`
        + `<span class="sr-meta">${highlight(doc.ctx, terms)}${doc.date ? ` · ${doc.date}` : ''}${ext ? ' · external' : ''}</span>`
        + (body ? `<span class="sr-snip">${highlight(body, terms)}</span>` : '')
        + `</a>`;
    }
    html += '</div>';
  }
  root.innerHTML = html;
  return { shown: hits.length, total };
}
