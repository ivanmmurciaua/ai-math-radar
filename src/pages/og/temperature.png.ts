import { temperatureTrend } from '../../components/trend';
import { renderTemperature, pngResponse } from '../../lib/og';
export async function GET() {
  const t = await temperatureTrend();
  return pngResponse(await renderTemperature({ value: t.value, delta: t.delta, days: t.days, series: t.series, movers: t.movers }));
}
