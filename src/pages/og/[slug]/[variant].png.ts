import { getCollection } from 'astro:content';
import { renderCard, pngResponse } from '../../../lib/og';
import { latestDate } from '../../../lib/share';
import { variantSlug } from '../../../components/share';
export async function getStaticPaths() {
  return (await getCollection('problems')).flatMap((p) => p.data.variants.map((v) => ({ params: { slug: p.id, variant: variantSlug(v.name) }, props: { d: p.data, v } })));
}
export async function GET({ props }: any) {
  const { d, v } = props;
  return pngResponse(await renderCard({ kicker: 'Variant', title: `${v.name} · ${d.title}`, risk: v.risk, status: v.status, verification: d.verification, note: v.note, date: latestDate(d.timeline) }));
}
