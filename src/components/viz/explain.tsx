/*
 * Shared "explain" helpers for the visualizations: a caption on every tab and
 * "see it" links in the page text that open a tab and apply a preset.
 *
 * How to adopt this in another visualization (3 steps):
 *
 * 1. MDX: wrap the viz in `<div id="viz">...</div>` (the anchor <SeeIt> scrolls to).
 * 2. Viz component: put `<Says see="..." tryThis="..." />` at the top of each tab, then in the
 *    container call
 *      const { flash, frameStyle } = useVizShow(['a', 'b'], (tab, preset) => {
 *        setMode(tab as Mode);
 *        setPreset({ n: ++seq.current, tab: tab as Mode, name: preset });
 *      });
 *    and spread `frameStyle` on the outer frame element (style={{ ...yourBox, ...frameStyle }}).
 *    Each tab applies its preset in a useEffect on `preset` (`n` changes on every request so the
 *    same preset can be applied twice). Reset the preset to null when the reader clicks a tab.
 * 3. MDX levels: add `<SeeIt tab="a" preset="name">label</SeeIt>` links (src/components/SeeIt.astro).
 *
 * The event contract (`viz:show`, `window.__vizShow`) lives in src/lib/viz-show.ts. Tabs that are
 * not in the `tabs` list are ignored.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';

import { takePendingVizShow, type VizShowDetail } from '../../lib/viz-show';

export function prefersReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

const SAYS: Record<string, CSSProperties> = {
  says: { background: 'var(--bg-3)', borderLeft: '3px solid var(--accent)', borderRadius: 6, padding: '8px 12px', margin: '0 0 12px' },
  p: { margin: '2px 0', fontSize: 14.5, lineHeight: 1.45, color: 'var(--text)' },
  b: { color: 'var(--accent)' },
};

/** "What you see / Try this" caption for the top of a tab. */
export function Says({ see, tryThis }: { see: string; tryThis: string }) {
  return (
    <div style={SAYS.says}>
      <p style={SAYS.p}><b style={SAYS.b}>What you see:</b> {see}</p>
      <p style={SAYS.p}><b style={SAYS.b}>Try this:</b> {tryThis}</p>
    </div>
  );
}

/**
 * Listens for `viz:show` (and reads a request made before hydration). For a known tab it calls
 * `onShow(tab, preset)` and lights a 1 s accent ring. Returns `flash` and a ready `frameStyle`
 * (ring plus a reduced-motion aware transition) to spread on the viz frame.
 */
export function useVizShow(tabs: string[], onShow: (tab: string, preset?: string) => void): { flash: boolean; frameStyle: CSSProperties } {
  const [flash, setFlash] = useState(false);
  const cb = useRef(onShow);
  cb.current = onShow;
  const known = useRef(tabs);
  known.current = tabs;

  useEffect(() => {
    let timer = 0;
    const show = (d: VizShowDetail | null) => {
      if (!d || !known.current.includes(d.tab)) return;
      cb.current(d.tab, d.preset);
      setFlash(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setFlash(false), 1000);
    };
    show(takePendingVizShow()); // a link clicked before this island hydrated
    const onEvent = (e: Event) => { takePendingVizShow(); show((e as CustomEvent<VizShowDetail>).detail); };
    window.addEventListener('viz:show', onEvent);
    return () => { window.removeEventListener('viz:show', onEvent); window.clearTimeout(timer); };
  }, []);

  const frameStyle: CSSProperties = {
    transition: prefersReducedMotion() ? 'none' : 'box-shadow 0.25s',
    ...(flash ? { boxShadow: '0 0 0 3px var(--accent)' } : null),
  };
  return { flash, frameStyle };
}
