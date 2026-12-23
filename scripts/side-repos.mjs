// New math repositories published by the AI labs outside the repos we ingest in full.
// Added on 2026-12-04: OpenAI had published Lean results in separate repositories (ten-proofs,
// NavierStokesAndEuler, PrimeGaps186, LongGapsBetweenPrimes, cdc-lean) that the tracker never saw.
// Lists each organisation's repositories by creation date and keeps the ones that look like
// mathematics: Lean as main language, or math/proof/crypto words in the name or description.
import { getJSON, idOf, matchProblems } from './lib.mjs';

const ORGS = ['openai', 'anthropics', 'google-deepmind', 'google-research', 'yang-mills-group']; // google-research added 2026-12-10 (q-stability Lean proof was missed); yang-mills-group 2026-12-11 (its validation of OpenAI's 4D construction was missed)
// Ingested in full elsewhere: their own commits are tracked there.
const INGESTED = new Set(['openai/math', 'anthropics/formal-math', 'google-deepmind/formal-conjectures', 'google-deepmind/alphaevolve']);
const MATHY = /\blean\b|lean4|mathlib|proof|prove|theorem|conjecture|formali[sz]|certificate|math|prime|lattice|crypt|navier|riemann|erd[őo]s|graph theory|combinator|number theory/i;

/** Feed items for math-looking repositories created, or first pushed, in the last `days` days.
 * Sorting by push also catches repos created long ago but made public later (anthropics/crypto-notes:
 * created 2026-12-03, public on 2026-12-22, missed). appendFeed drops ids it has seen, so each repo is filed once. */
export async function sideRepoItems(days, watch) {
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const items = [];
  for (const org of ORGS) {
    let repos = [];
    try {
      repos = await getJSON(`https://api.github.com/orgs/${org}/repos?sort=pushed&direction=desc&per_page=100`);
    } catch (e) { console.warn(`${org} repos failed: ${e.message}`); continue; }
    for (const r of repos) {
      if (r.pushed_at < since) break; // sorted by last push, newest first
      if (INGESTED.has(r.full_name) || r.fork || r.archived) continue;
      const text = `${r.name.replace(/[-_]/g, ' ')} ${r.description ?? ''} ${(r.topics ?? []).join(' ')}`;
      if (r.language !== 'Lean' && !MATHY.test(text)) continue;
      items.push({
        id: idOf(`side-repo-${r.full_name}`), date: r.created_at.slice(0, 10),
        problems: matchProblems(text, watch),
        source: 'github', url: r.html_url,
        title: `New repository ${r.full_name}${r.description ? `: ${r.description}` : ''}`,
        summary: `Created ${r.created_at.slice(0, 10)}${r.language ? `, main language ${r.language}` : ''}. Not yet rated: read its README for the result and its Lean status (sorry, axioms).`,
        signal: 'discussion', addedBy: 'action',
      });
    }
  }
  return items;
}
