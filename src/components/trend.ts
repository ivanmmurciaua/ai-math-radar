/**
 * Radar temperature over time: the daily series from src/data/temperature.json (written by
 * scripts/temperature.mjs) plus today's live value, the change over the last 7 days and the pages
 * whose gauges moved most in that window.
 */
import { getCollection } from 'astro:content';
import history from '../data/temperature.json';
import watch from '../data/watch.json';
import { globalThermometer } from './thermometer';

export interface Point { date: string; value: number; gauges: Record<string, number> }
export interface Mover { slug: string; name: string; before: number; after: number }

const W = watch as Record<string, { title: string; short?: string }>;
/** Short display name of a radar page ("Pairings", "ECDLP", ...). */
export const shortName = (slug: string) => W[slug]?.short ?? W[slug]?.title ?? slug;

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

export async function temperatureTrend(days = 7) {
  const today = new Date().toISOString().slice(0, 10);
  const live = await globalThermometer();
  const gauges = Object.fromEntries((await getCollection('problems')).map((p) => [p.id, p.data.breakRisk]));
  const series: Point[] = [...(history as Point[]).filter((e) => e.date < today), { date: today, value: live.value, gauges }];
  // baseline: the last point on or before (today - days), else the oldest point we have
  const cut = addDays(today, -days);
  const base = [...series].reverse().find((e) => e.date <= cut) ?? series[0];
  const delta = live.value - base.value;
  const movers: Mover[] = Object.entries(gauges)
    .filter(([s]) => base.gauges[s] !== undefined && base.gauges[s] !== gauges[s])
    .map(([slug, after]) => ({ slug, name: shortName(slug), before: base.gauges[slug], after }))
    .sort((a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before))
    .slice(0, 3);
  return { value: live.value, series, base, delta, movers, days: Math.round((Date.parse(today) - Date.parse(base.date)) / 864e5) };
}
