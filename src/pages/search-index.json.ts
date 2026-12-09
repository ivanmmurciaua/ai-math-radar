import { getCollection } from 'astro:content';
import type { APIRoute } from 'astro';
import feedRaw from '../data/feed.json';
import watchRaw from '../data/watch.json';
import type { FeedItem } from '../data/types';
import { variantSlug } from '../components/share';
import { STATUS, VERIFICATION, RISK_BANDS } from '../components/labels';
import type { Doc } from '../lib/search';

export const prerender = true;

/** Plain text of the four levels: JSX, code, LaTeX and Markdown marks removed, a slice per level. */
function plain(body: string, per = 600): string {
  const clean = (s: string) =>
    s.replace(/```[\s\S]*?```/g, ' ')
      .replace(/\$\$[\s\S]*?\$\$/g, ' ')
      .replace(/\$[^$\n]*\$/g, ' ')
      .replace(/<\/?[A-Za-z][^>]*>/g, ' ')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/^(import|export) .*$/gm, ' ')
      .replace(/[#*_`>|{}\\]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const cut = (s: string) => (s.length <= per ? s : s.slice(0, per).replace(/\s+\S*$/, ''));
  const parts = [...body.matchAll(/<Level id="[a-z0-9]+">([\s\S]*?)<\/Level>/g)].map((m) => cut(clean(m[1])));
  return (parts.length ? parts : [cut(clean(body))]).join(' ');
}

const host = (u: string) => { try { const x = new URL(u); return x.hostname.replace(/^www\./, '') + x.pathname.replace(/\/$/, ''); } catch { return ''; } };
const trim = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + '…');

export const GET: APIRoute = async () => {
  const docs: Doc[] = [];
  const problems = await getCollection('problems');
  const slugs = new Set(problems.map((p) => p.id));
  const titleOf = (s: string) => problems.find((p) => p.id === s)?.data.title ?? (watchRaw as Record<string, { title: string }>)[s]?.title ?? s;

  for (const p of problems) {
    const d = p.data;
    const page = `/problems/${p.id}`;
    docs.push({
      t: 'page', title: d.title, url: page, ctx: d.area, p: p.id,
      text: [d.short, STATUS[d.status].label, VERIFICATION[d.verification].label, d.riskNote, d.tags.join(' '), plain(p.body ?? '')].join(' '),
    });
    for (const v of d.variants) {
      docs.push({ t: 'variant', title: v.name, url: `${page}#v-${variantSlug(v.name)}`, ctx: d.title, p: p.id,
        text: [v.usedIn, v.security, v.note].filter(Boolean).join('. ') });
    }
    for (const w of d.watchFor) {
      docs.push({ t: 'watch', title: w.inference, url: `${page}#watching`, ctx: d.title, p: p.id, text: w.awaiting });
    }
    for (const e of d.timeline) {
      docs.push({ t: 'timeline', title: e.text, url: page, ctx: d.title, p: p.id, text: '', date: e.date });
    }
    const seen = new Set<string>();
    for (const s of d.sources) {
      if (seen.has(s.url)) continue;
      seen.add(s.url);
      docs.push({ t: 'source', title: s.label, url: s.url, ctx: d.title, p: p.id, text: host(s.url) });
    }
  }

  for (const f of (feedRaw as FeedItem[]).filter((x) => x.signal !== 'noise')) {
    const titles = f.problems.map(titleOf).join(', ');
    docs.push({
      t: 'feed', title: f.title, url: f.url, date: f.date, p: f.problems.join(' '),
      ctx: titles ? `${f.source} · ${titles}` : f.source,
      text: `${f.signal}. ${trim(f.summary, 600)}`,
    });
  }

  for (const [slug, w] of Object.entries(watchRaw as Record<string, { title: string; short?: string }>)) {
    if (slugs.has(slug)) continue;
    docs.push({ t: 'static', title: w.title, url: '/', ctx: 'Watched, no page yet', p: slug, text: w.short ?? '' });
  }

  const legend = [
    ...Object.values(STATUS).map((s) => `${s.label}: ${s.help}`),
    ...Object.values(VERIFICATION).map((s) => `${s.label}: ${(s as { help?: string }).help ?? ''}`),
    ...RISK_BANDS.map((b) => `Break risk ${b.word}: ${b.help}`),
  ].join(' ');
  docs.push(
    { t: 'static', title: 'How to read this page: statuses, verification levels, break risk', url: '/#legend', ctx: 'Radar', text: legend },
    { t: 'static', title: 'Radar', url: '/', ctx: 'Home', text: 'The tier list of what breaks if it falls, radar temperature, latest signals.' },
    { t: 'static', title: 'Problems', url: '/problems', ctx: 'All problem pages', text: 'Millennium problems, famous conjectures, algorithms and complexity.' },
    { t: 'static', title: 'Daily feed', url: '/feed', ctx: 'Site', text: 'Everything the tracking has picked up: arXiv, ePrint, AI repos, industry news, inbox.' },
    { t: 'static', title: 'AI repos', url: '/repos', ctx: 'Site', text: 'openai/math families and anthropics/formal-math theorems.' },
    { t: 'static', title: 'Contribute', url: '/contribute', ctx: 'Site', text: 'Report a correction, send news, open a pull request.' },
  );

  return new Response(JSON.stringify(docs), { headers: { 'Content-Type': 'application/json' } });
};
