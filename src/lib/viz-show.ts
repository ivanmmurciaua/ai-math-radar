// Shared contract between <SeeIt> links in the page text and a visualization island.
// SeeIt dispatches `viz:show` and also leaves the request in `window.__vizShow`, so an
// island that has not hydrated yet (client:visible) can pick it up when it mounts.
export interface VizShowDetail { tab: string; preset?: string }

declare global {
  interface Window { __vizShow?: VizShowDetail | null }
}

/** Take the pending request, if any (used on mount). */
export function takePendingVizShow(): VizShowDetail | null {
  if (typeof window === 'undefined') return null;
  const p = window.__vizShow ?? null;
  window.__vizShow = null;
  return p;
}
