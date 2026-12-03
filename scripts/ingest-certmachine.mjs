// Independent replays from cert-machine (github.com/carlostoledo1891/cert-machine, MIT, C. Toledo):
// each openai/math Comparator challenge re-run under Lean's kernel and nanoda, a ledger of decided
// claims, and the audit of Alpöge's RH/GRH release. We keep only the verdicts for the problems mapped
// in watch.json (`replay`) and link to the record that decided each one.
//
// Words: CERTIFIED (the replay confirms it), REFUSED (the replay could not confirm it: a job failed or
// was stopped; NOT a refutation), REFUTED, PARTIAL, MIXED, COMPUTED… shown as the replay states them.
import { getJSON, raw, headSha, readJSON, writeJSON, p, loadWatch } from './lib.mjs';

const CM = 'carlostoledo1891/cert-machine';
const blob = (sha, path) => `https://github.com/${CM}/blob/${sha}/${path}`;

export async function ingestCertMachine() {
  const sha = await headSha(CM);
  const watch = await loadWatch();
  const files = (await getJSON(`https://api.github.com/repos/${CM}/contents/certs?ref=${sha}`)).map((f) => f.name);
  const load = async (name) => JSON.parse(await raw(CM, sha, `certs/${name}`));

  // openai/math kernel lane: a base release plus amendments; keep the latest run of each challenge.
  const challenges = new Map();
  for (const name of files.filter((n) => /^openai-math-kernel(-[0-9a-f]+)?\.json$/.test(n))) {
    const d = await load(name);
    for (const r of d.rows ?? []) {
      const at = r.runs?.at(-1)?.at ?? '';
      const prev = challenges.get(r.challenge);
      if (!prev || at > prev.date) {
        challenges.set(r.challenge, {
          id: r.challenge, label: `openai/math ${r.challenge} (family ${(r.families ?? []).join(', ')})`,
          verdict: r.word, why: r.why, date: at.slice(0, 10), url: blob(sha, `certs/${name}`),
        });
      }
    }
  }
  const ledger = new Map((await load('claims-ledger.json')).rows.map((r) => [r.id, r]));
  const alpoge = files.includes('alpoge-grh-lean.json') ? await load('alpoge-grh-lean.json') : null;

  const problems = {};
  for (const [slug, w] of Object.entries(watch)) {
    const m = w.replay; if (!m) continue;
    const rows = [];
    for (const c of m.challenges ?? []) if (challenges.has(c)) rows.push(challenges.get(c));
    for (const id of m.ledger ?? []) {
      const r = ledger.get(id); if (!r) continue;
      rows.push({ id, label: r.claim, verdict: r.verdict, why: r.scope, date: r.recordedOn,
        url: r.page?.startsWith('http') ? r.page : `https://carlostoledo.co${r.page}` });
    }
    if (m.alpogeGrh && alpoge) {
      const count = {}; for (const r of alpoge.rows) count[r.verdict] = (count[r.verdict] ?? 0) + 1;
      const words = Object.entries(count).map(([k, v]) => `${v} ${k}`).join(', ');
      rows.push({ id: 'alpoge-grh', label: "Alpöge's Lean release of RH and GRH, check by check",
        verdict: count.REFUTED ? 'REFUTED' : count.CERTIFIED && !count.REFUSED ? 'CERTIFIED' : count.CERTIFIED ? 'PARTIAL' : 'REFUSED',
        why: `${words}. REFUSED checks there were stopped on cost or memory, not failed; see the record.`,
        date: '2026-11-20', url: blob(sha, 'certs/alpoge-grh-lean.json') });
    }
    if (!rows.length) continue;
    const head = (m.headline ?? []).map((id) => rows.find((r) => r.id === id)).filter(Boolean);
    const headline = !head.length ? null
      : head.some((r) => r.verdict === 'REFUTED') ? 'refuted'
      : head.every((r) => r.verdict === 'CERTIFIED') ? 'certified'
      : head.some((r) => r.verdict === 'CERTIFIED' || r.verdict === 'PARTIAL') ? 'partial' : 'not-confirmed';
    problems[slug] = { headline, rows };
  }
  return { repo: CM, sha, fetchedAt: new Date().toISOString(), license: 'MIT', problems };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const prev = await readJSON(p('src/data/repos/cert-machine.json'), null);
  const out = await ingestCertMachine();
  await writeJSON(p('src/data/repos/cert-machine.json'), out);
  for (const [slug, v] of Object.entries(out.problems)) console.log(slug.padEnd(22), (v.headline ?? '-').padEnd(14), v.rows.map((r) => `${r.id}:${r.verdict}`).join(' '));
  if (prev) console.log('previous snapshot:', prev.sha.slice(0, 7));
}
