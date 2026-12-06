import { globalThermometer } from '../../components/thermometer';
import { renderHome, pngResponse } from '../../lib/og';
export async function GET() { return pngResponse(await renderHome((await globalThermometer()).value)); }
