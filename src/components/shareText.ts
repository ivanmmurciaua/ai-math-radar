/**
 * "Share on X" links: the standard x.com/intent/post URL with prewritten text. Nothing is sent
 * anywhere until the reader presses Post on X; no API, no tracking.
 */
import { riskBand } from './labels';

const BAND_EMOJI: Record<string, string> = { settled: '✅', hot: '🔥', warm: '🌡️', cold: '🧊' };
const MAX = 256; // X counts the link as 23 characters: 280 - 23 - 1 separator
const LINK = 23;
export const CTA = '🌡️ Keep an eye on the temperature:';

/** Absolute URL of a site path (needs `site` in astro.config.mjs; on Pages it includes the base). */
export const absolute = (site: URL | undefined, path: string) =>
  new URL(`${import.meta.env.BASE_URL.replace(/\/$/, '')}${path}`, site ?? 'http://localhost:4321').href;

const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…`);

export function xIntent(text: string, link: string) {
  const u = new URL('https://x.com/intent/post');
  u.searchParams.set('text', text); // texts are sized by their builders; the CTA is never cut
  u.searchParams.set('url', link);
  return u.href;
}

/** Short name for a post: the acronym in parentheses when there is one ("… (ECDLP)" → "ECDLP"). */
const shortTitle = (t: string) => (t.match(/\(([A-Z][A-Z0-9 /-]{1,15})\)\s*$/)?.[1] ?? t);

const bandEmoji = (risk: number) => BAND_EMOJI[riskBand(risk).word] ?? '';

/** Text for a gauge: "ECDLP · break risk 70 🔥\n\n<tl;dr>\n\n<CTA>". The TL;DR gives way first. */
export function gaugeText(title: string, risk: number, tldr: string) {
  const head = `${shortTitle(title)} · break risk ${risk} ${bandEmoji(risk)}`.trim();
  const room = MAX - head.length - CTA.length - 4;
  return `${head}\n\n${clip(tldr, room)}\n\n${CTA}`;
}

/** First sentence of a summary when it is short and factual enough, else the title. */
export function oneSentence(title: string, summary: string, max = 140) {
  const clean = (t: string) => t.replace(/\$/g, '').replace(/\s+/g, ' ').trim();
  const first = clean(summary).split(/(?<=[.!?])\s+(?=[A-Z0-9])/)[0] ?? '';
  return first.length >= 20 && first.length <= max ? first : clip(clean(title), max);
}

export interface RadarPart { name: string; risk: number }

/** Text for a feed signal: sentence, "Radar: Name N 🔥 · ...", "Source: url", blank line, CTA. */
export function signalText(sentence: string, radar: RadarPart[], source?: string) {
  const radarLine = radar.length ? `Radar: ${radar.map((r) => `${r.name} ${r.risk} ${bandEmoji(r.risk)}`.trim()).join(' · ')}` : '';
  const srcLine = source ? `Source: ${source}` : '';
  const tail = [radarLine, srcLine].filter(Boolean).join('\n');
  // X counts any URL as 23 characters
  const fixed = (tail ? tail.length - (source ? source.length - LINK : 0) + 1 : 0) + 2 + CTA.length + '📡 '.length;
  return `📡 ${clip(sentence, MAX - fixed)}\n${tail ? `${tail}\n` : ''}\n${CTA}`;
}

/** Text for the thermometer: value, band, weekly change and the biggest moves. */
export function temperatureText(value: number, delta: number, base: number, movers: { name: string; before: number; after: number }[]) {
  const b = riskBand(value);
  const change = delta === 0 ? 'unchanged this week' : `${delta > 0 ? 'up' : 'down'} from ${base}° this week`;
  const line1 = `Radar temperature ${value}° ${bandEmoji(value)} ${b.word}, ${change}.`;
  const take = (n: number) => movers.slice(0, n).map((m) => `${m.name} ${m.before} → ${m.after}`).join(', ');
  for (let n = movers.length; n >= 0; n--) {
    const line2 = n ? `\nBiggest moves: ${take(n)}.` : '';
    const t = `${line1}${line2}\n\n${CTA}`;
    if (t.length <= MAX) return t;
  }
  return `${line1}\n\n${CTA}`;
}
