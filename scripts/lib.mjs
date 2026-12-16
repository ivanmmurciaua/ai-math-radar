// Helpers shared by the ingest and tracking scripts.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const p = (...xs) => resolve(ROOT, ...xs);

const UA = { 'User-Agent': 'ai-math-radar-tracker' };
const GITHUB_HOSTS = new Set(['api.github.com', 'raw.githubusercontent.com']);

/** The token is only ever sent to GitHub, never to arXiv or any other site. */
function authFor(url) {
  const host = new URL(url).hostname;
  return process.env.GITHUB_TOKEN && GITHUB_HOSTS.has(host) ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {};
}

const RETRY_WAITS = [2000, 5000, 15000];  // ms before each new attempt
const retryable = (status) => status === 429 || status >= 500;

/** Fetches text. Dropped connections, 429 and 5xx are retried (one ECONNRESET lost the whole 2026-12-15 run). */
export async function getText(url, headers = {}) {
  for (let i = 0; ; i++) {
    let error;
    try {
      const r = await fetch(url, { headers: { ...UA, ...authFor(url), ...headers } });
      if (r.ok) return await r.text();
      error = new Error(`HTTP ${r.status} en ${url}`);
      if (!retryable(r.status)) error.final = true;
    } catch (e) { error = e; }
    if (error.final || i >= RETRY_WAITS.length) throw error;
    console.warn(`Retrying ${url}: ${error.cause?.code ?? error.message}`);
    await new Promise((done) => setTimeout(done, RETRY_WAITS[i]));
  }
}
export const getJSON = async (url) => JSON.parse(await getText(url, { Accept: 'application/vnd.github+json' }));

export const raw = (repo, sha, path) => getText(`https://raw.githubusercontent.com/${repo}/${sha}/${path}`);
export const headSha = async (repo) => (await getJSON(`https://api.github.com/repos/${repo}/commits/main`)).sha;

export async function readJSON(file, fallback) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { return fallback; }
}
export async function writeJSON(file, data) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(data, null, 2) + '\n');
}

export const idOf = (s) => createHash('sha1').update(s).digest('hex').slice(0, 12);
export const today = () => new Date().toISOString().slice(0, 10);

/** Strips light markdown/HTML to keep readable plain text (LaTeX is preserved). */
export function plain(md) {
  return md
    .replace(/<[^>]+>/g, '')
    .replace(/\$`([^`]*)`\$/g, '$$$1$$')          // GitHub's $`x`$ → $x$
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/&emsp;|&nbsp;/g, ' ')
    .replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&')
    .replace(/\{\\(?:em|it|bf|rm|sl)\s+([^{}]*)\}/g, '$1')  // {\em S} → S (arXiv text macros)
    .replace(/\\\[([\s\S]*?)\\\]/g, '$$$1$$')            // \[ … \] → $ … $
    .replace(/\\\(([\s\S]*?)\\\)/g, '$$$1$$')            // \( … \) → $ … $
    .replace(/\$\$([^$]+)\$\$/g, '$$$1$$')                 // $$ … $$ → $ … $ (everything inline)
    .replace(/\s+/g, ' ')
    .trim();
}

/** Truncates without leaving a $…$ formula cut in half. */
export function clip(s, n = 400) {
  if (s.length <= n) return s;
  let cut = s.slice(0, n);
  if ((cut.match(/\$/g) ?? []).length % 2) cut = cut.slice(0, cut.lastIndexOf('$'));
  return cut.replace(/\s+\S*$/, '') + '…';
}

/** Appends new entries to the daily feed, deduplicated by id. Returns how many were added. */
export async function appendFeed(items) {
  const file = p('src/data/feed.json');
  const feed = await readJSON(file, []);
  const seen = new Set(feed.map((f) => f.id));
  const fresh = items.filter((i) => !seen.has(i.id));
  if (fresh.length) {
    feed.push(...fresh);
    feed.sort((a, b) => b.date.localeCompare(a.date));
    await writeJSON(file, feed);
  }
  return fresh.length;
}

/** Keywords per problem: what to search for and how to recognize that something is about it. */
export const loadWatch = () => readJSON(p('src/data/watch.json'), {});

export function matchProblems(text, watch) {
  const t = text.toLowerCase();
  return Object.entries(watch)
    .filter(([, w]) => w.match.some((k) => t.includes(k.toLowerCase())))
    .map(([slug]) => slug);
}
