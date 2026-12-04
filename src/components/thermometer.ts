/**
 * Global thermometer: one number for "how hot is the radar today".
 * A weighted mean of the break risk of the tier-list problems, weighted by what breaks if they fall:
 * tier 1 (internet security) weighs 6, tier 6 (famous but harmless) weighs 1.
 * Problems that already fell (solved, disproved, broken) count at 100. Problems without a page have no
 * gauge yet and are left out until they get one.
 */
import { getCollection } from 'astro:content';
import watch from '../data/watch.json';

export const TIER_WEIGHT: Record<number, number> = { 1: 6, 2: 5, 3: 4, 4: 3, 5: 2, 6: 1 };

export interface ThermoPart { slug: string; title: string; tier: number; weight: number; risk: number }

export async function globalThermometer() {
  const pages = new Map((await getCollection('problems')).map((p) => [p.id, p.data]));
  const parts: ThermoPart[] = [];
  const missing: string[] = [];
  for (const [slug, e] of Object.entries(watch as Record<string, { title: string; tier?: number }>)) {
    if (!e.tier) continue;
    const page = pages.get(slug);
    if (!page) { missing.push(e.title); continue; }
    parts.push({ slug, title: e.title, tier: e.tier, weight: TIER_WEIGHT[e.tier], risk: page.breakRisk });
  }
  const total = parts.reduce((s, p) => s + p.weight, 0);
  const value = Math.round(parts.reduce((s, p) => s + p.weight * p.risk, 0) / total);
  // biggest contributions above the cold baseline, for the tooltip
  const hottest = [...parts].sort((a, b) => b.weight * b.risk - a.weight * a.risk).slice(0, 3);
  return { value, parts, missing, hottest };
}
