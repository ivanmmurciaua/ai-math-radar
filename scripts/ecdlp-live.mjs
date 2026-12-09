// ecdlp.live: a daily elliptic-curve discrete-log arena (cryptography.consulting) whose breaks are
// proven with signatures and offline-verifiable bundles. Added on 2026-12-09 after the owner's research
// round (MNT4-126 first broken that day). Most of its feed is routine daily solves of small curves, so we
// keep only three kinds of event, comparing with the previous snapshot in src/data/repos/ecdlp-live.json:
//   1. a canary or special key breached (e.g. BN254's Powers of Tau commitment),
//   2. a curve broken for the first time,
//   3. a first break that moves the frontier: more effective bits than any curve of its track broken before.
import { getText, idOf, readJSON, writeJSON, p, today } from './lib.mjs';

const BASE = 'https://ecdlp.live';
const SNAP = p('src/data/repos/ecdlp-live.json');
// Pairing-friendly curves belong to the pairings page as well as ECDLP.
const problemsFor = (curveId, track) => (track === 'pairing' || /^(bn|bls|mnt|ss-|cp)/.test(curveId) ? ['pairings', 'ecdlp'] : ['ecdlp']);

export async function ecdlpLiveItems() {
  const [overview, special] = await Promise.all([
    getText(`${BASE}/api/overview`).then(JSON.parse),
    getText(`${BASE}/api/special`).then(JSON.parse),
  ]);
  const before = await readJSON(SNAP, null);
  const items = [];
  const date = today();

  // 1. canaries and special keys
  const breached = [...(overview.breachedCanaries ?? []), ...(overview.breachedSpecialKeys ?? []), ...(special.breachedSpecialKeys ?? [])];
  for (const b of breached) {
    const key = typeof b === 'string' ? b : b.slug ?? b.id ?? JSON.stringify(b);
    items.push({
      id: idOf(`ecdlp-live-canary-${key}`), date, problems: ['ecdlp', 'pairings'], source: 'web',
      url: `${BASE}/`, title: `ecdlp.live canary breached: ${key}`,
      summary: `ecdlp.live reports a breached canary or special key (${key}). Not yet rated: open the proof bundle and check which curve and key.`,
      signal: 'discussion', addedBy: 'action',
    });
  }
  for (const k of special.keys ?? []) {
    const was = before?.special?.[k.slug];
    if (k.firstBreak && !was) {
      items.push({
        id: idOf(`ecdlp-live-special-${k.slug}`), date, problems: problemsFor(k.curveId), source: 'web',
        url: `${BASE}/`, title: `ecdlp.live: special key broken, ${k.name} (${k.curveDisplayName})`,
        summary: `${k.shortContext ?? ''}. First break recorded by ecdlp.live (about ${k.effectiveSecurityBits} effective bits). Not yet rated: check the proof bundle.`,
        signal: 'discussion', addedBy: 'action',
      });
    }
  }

  // 2 and 3. first breaks and frontier moves (only once a previous snapshot exists)
  if (before) {
    const frontier = {};
    for (const c of overview.curves) {
      if ((before.curves?.[c.id]?.solves ?? 0) > 0) frontier[c.track] = Math.max(frontier[c.track] ?? 0, c.effectiveSecurityBits);
    }
    for (const c of overview.curves) {
      const had = before.curves?.[c.id]?.solves ?? 0;
      if (had > 0 || !(c.totalCurveSolves > 0)) continue;
      const moves = c.effectiveSecurityBits > (frontier[c.track] ?? 0);
      const r = c.allTimeRecord ?? {};
      items.push({
        id: idOf(`ecdlp-live-first-${c.id}`), date, problems: problemsFor(c.id, c.track), source: 'web',
        url: r.id ? `${BASE}/proof/${r.id}` : `${BASE}/curve/${c.id}`,
        title: `ecdlp.live: ${c.displayName} broken for the first time${moves ? ` (new ${c.track} frontier, about ${c.effectiveSecurityBits} effective bits)` : ''}`,
        summary: `${c.displayName} (${c.bits}-bit, about ${c.effectiveSecurityBits} effective bits, ${c.expectedRhoOps}) first broken on ecdlp.live${r.handle ? ` by ${r.handle}` : ''}${r.utcDate ? ` on ${r.utcDate}` : ''}; proof bundle verifiable offline. Not yet rated.`,
        signal: moves ? 'progress' : 'discussion', addedBy: 'action',
      });
    }
  }

  // snapshot for the next run
  const snap = { fetched: date, curves: {}, special: {} };
  for (const c of overview.curves) snap.curves[c.id] = { track: c.track, bits: c.bits, effective: c.effectiveSecurityBits, solves: c.totalCurveSolves ?? 0 };
  for (const k of special.keys ?? []) snap.special[k.slug] = Boolean(k.firstBreak);
  await writeJSON(SNAP, snap);
  return items;
}
