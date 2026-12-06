import { getCollection } from 'astro:content';
import { renderCard, pngResponse } from '../../lib/og';
import { latestDate } from '../../lib/share';
export async function getStaticPaths() {
  return (await getCollection('problems')).map((p) => ({ params: { slug: p.id }, props: { d: p.data } }));
}
export async function GET({ props }: any) {
  const d = props.d;
  return pngResponse(await renderCard({ title: d.title, risk: d.breakRisk, status: d.status, verification: d.verification, note: d.riskNote, date: latestDate(d.timeline) }));
}
