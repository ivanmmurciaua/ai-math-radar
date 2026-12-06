/**
 * "Share on X" links: the standard x.com/intent/post URL with prewritten text. Nothing is sent
 * anywhere until the reader presses Post on X; no API, no tracking.
 */
import { riskBand } from './labels';

const BAND_EMOJI: Record<string, string> = { settled: '✅', hot: '🔥', warm: '🌡️', cold: '🧊' };
const MAX = 255; // X counts the link as 23 characters: 280 - 23 - 2 separators

/** Absolute URL of a site path (needs `site` in astro.config.mjs; on Pages it includes the base). */
export const absolute = (site: URL | undefined, path: string) =>
  new URL(`${import.meta.env.BASE_URL.replace(/\/$/, '')}${path}`, site ?? 'http://localhost:4321').href;

const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…`);

export function xIntent(text: string, link: string) {
  const u = new URL('https://x.com/intent/post');
  u.searchParams.set('text', clip(text, MAX));
  u.searchParams.set('url', link);
  return u.href;
}

/** Short name for a post: the acronym in parentheses when there is one ("… (ECDLP)" → "ECDLP"). */
const shortTitle = (t: string) => (t.match(/\(([A-Z][A-Z0-9 /-]{1,15})\)\s*$/)?.[1] ?? t);

/** Text for a gauge: "ECDLP · break risk 70 🔥\n\n<tl;dr>". The link card names the site. */
export function gaugeText(title: string, risk: number, tldr: string) {
  const b = riskBand(risk);
  const head = `${shortTitle(title)} · break risk ${risk} ${BAND_EMOJI[b.word] ?? ''}`.trim();
  return `${head}\n\n${clip(tldr, MAX - head.length - 4)}`;
}

/** Text for a feed signal: "📡 <title> · radar: <page titles>" */
export function signalText(title: string, pages: string[], riskDelta?: number) {
  const move = typeof riskDelta === 'number' && riskDelta !== 0 ? ` (risk ${riskDelta > 0 ? '+' : ''}${riskDelta})` : '';
  const on = pages.length ? `\n\nOn the radar: ${pages.join(', ')}${move}` : '';
  return `📡 ${clip(title, 150)}${on}`;
}
