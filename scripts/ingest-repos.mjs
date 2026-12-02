// Downloads and normalizes the two AI math repos:
//   openai/math              → src/data/repos/openai.json
//   anthropics/formal-math   → src/data/repos/anthropic.json
// Returns { openai, anthropic, prev } so track.mjs can work out what is new.
import { raw, getJSON, headSha, readJSON, writeJSON, plain, p, loadWatch } from './lib.mjs';

const OAI = 'openai/math';
const ANT = 'anthropics/formal-math';

function parseOpenAIContents(md, sha) {
  // Each family starts with "**NNN. Title.** description ([Lean](lean/docs/NNN.md))"
  // followed by its manuscripts "&emsp;[Title](preprints/…pdf)" + abstract.
  const families = [];
  let cur = null;
  const lines = md.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fam = line.match(/^(?:<a name="family-\d+"><\/a>)?\*\*(\d{3})\. (.+?)\*\* ?(.*)$/);
    if (fam) {
      const [, n, title, rest] = fam;
      const lean = rest.match(/\(\[Lean\]\(([^)]+)\)\)/);
      cur = {
        n: Number(n),
        title: plain(title).replace(/\.$/, ''),
        summary: plain(rest.replace(/\(\[Lean\]\([^)]+\)\)/, '')),
        lean: lean ? `https://github.com/${OAI}/blob/${sha}/${lean[1]}` : null,
        manuscripts: [],
      };
      families.push(cur);
      continue;
    }
    const ms = line.match(/^&emsp;\[(.+?)\]\((preprints\/[^)]+)\)/);
    if (ms && cur) {
      // the abstract is the next non-empty paragraph
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j++;
      const date = ms[2].match(/(January|February|March|April|May|June|July|August|September|October|November|December)-(\d{1,2})-(\d{4})/);
      cur.manuscripts.push({
        title: plain(ms[1]),
        url: `https://github.com/${OAI}/blob/main/${ms[2]}`,
        date: date ? new Date(`${date[1]} ${date[2]} ${date[3]} UTC`).toISOString().slice(0, 10) : null,
        abstract: plain(lines[j] ?? ''),
      });
    }
  }
  return families;
}

function parseHistory(md) {
  // "## Month D, YYYY" followed by a body up to the next "## "
  const out = [];
  const parts = md.split(/^## /m).slice(1);
  for (const part of parts) {
    const [head, ...body] = part.split('\n');
    const d = new Date(`${head.trim()} UTC`);
    if (isNaN(d)) continue;
    out.push({ date: d.toISOString().slice(0, 10), text: body.join('\n').trim() });
  }
  return out;
}

function parseAnthropicReadme(md, sha) {
  // Table rows: | [`dir/`](dir/) | Statement | toolchain |
  const rows = md.split('\n').filter((l) => /^\| \[`[^`]+\/`\]/.test(l));
  return rows.map((l) => {
    const cells = l.split(/\s\|\s/).map((c) => c.replace(/^\|\s*|\s*\|$/g, ''));
    const dir = cells[0].match(/`([^`]+)\/`/)[1];
    return {
      dir,
      statement: plain(cells[1]),
      toolchain: plain(cells[2] ?? ''),
      url: `https://github.com/${ANT}/tree/${sha}/${dir}`,
    };
  });
}

/** Extracts the theorems claimed in Challenge.lean: name + docstring. */
function parseChallenge(lean, file) {
  const out = [];
  // optional docstring right before `theorem name`
  const re = /(?:\/--\s*([\s\S]*?)-\/\s*)?theorem\s+([\w.'₀-₉]+)/g;
  let m;
  while ((m = re.exec(lean))) out.push({ name: m[2], doc: m[1] ? m[1].replace(/\s+/g, ' ').trim() : null, file });
  return out;
}

/** Challenge.lean at the root and/or Challenge/*.lean (Palomar layout). */
async function challengeFiles(sha, dir) {
  const entries = await getJSON(`https://api.github.com/repos/${ANT}/contents/${dir}?ref=${sha}`);
  const files = entries.filter((e) => e.name === 'Challenge.lean').map((e) => e.path);
  if (entries.some((e) => e.name === 'Challenge' && e.type === 'dir')) {
    const sub = await getJSON(`https://api.github.com/repos/${ANT}/contents/${dir}/Challenge?ref=${sha}`);
    files.push(...sub.filter((e) => e.name.endsWith('.lean')).map((e) => e.path));
  }
  return files;
}

const FC = 'google-deepmind/formal-conjectures';

/**
 * google-deepmind/formal-conjectures: Lean statements (on Mathlib) of open and solved conjectures.
 * Only the files mapped in watch.json (`formalConjectures`) are read. Each declaration carries
 * `@[category research open|solved, ..., formal_proof using lean4 at "<url>"]`; open ones end in
 * `sorry` by design, so this is a source of official statements and status, not of proofs.
 */
async function ingestFormalConjectures(watch) {
  const sha = await headSha(FC);
  const problems = {};
  for (const [slug, w] of Object.entries(watch)) {
    for (const path of w.formalConjectures ?? []) {
      let src;
      try { src = await raw(FC, sha, path); } catch (e) { console.warn(`formal-conjectures: ${path}: ${e.message}`); continue; }
      const re = /@\[category research (open|solved)([\s\S]*?)\]\s*(?:theorem|lemma)\s+([\w.'₀-₉]+)/g;
      let m;
      while ((m = re.exec(src))) {
        const proof = m[2].match(/formal_proof using lean4 at\s*"([^"]+)"/);
        const line = src.slice(0, m.index).split('\n').length;
        (problems[slug] ??= []).push({
          theorem: m[3], status: m[1], proof: proof ? proof[1] : null, file: path,
          url: `https://github.com/${FC}/blob/${sha}/${path}#L${line}`,
        });
      }
    }
  }
  return { repo: FC, sha, fetchedAt: new Date().toISOString(), license: 'Apache-2.0', problems };
}

export async function ingest() {
  const prev = {
    openai: await readJSON(p('src/data/repos/openai.json'), null),
    anthropic: await readJSON(p('src/data/repos/anthropic.json'), null),
    formalConjectures: await readJSON(p('src/data/repos/formal-conjectures.json'), null),
  };

  const [oSha, aSha] = await Promise.all([headSha(OAI), headSha(ANT)]);

  const [contents, history] = await Promise.all([raw(OAI, oSha, 'CONTENTS.md'), raw(OAI, oSha, 'history.md')]);
  const families = parseOpenAIContents(contents, oSha);
  if (families.length < 100) throw new Error(`Only ${families.length} OpenAI families: did the CONTENTS.md format change?`);
  const openai = {
    repo: OAI, sha: oSha, fetchedAt: new Date().toISOString(),
    stats: {
      families: families.length,
      manuscripts: families.reduce((s, f) => s + f.manuscripts.length, 0),
      withLean: families.filter((f) => f.lean).length,
    },
    families,
    history: parseHistory(history),
  };

  const readme = await raw(ANT, aSha, 'README.md');
  const projects = parseAnthropicReadme(readme, aSha);
  if (!projects.length) throw new Error('No projects found in the anthropics/formal-math README: did the table change?');
  for (const pr of projects) {
    pr.theorems = [];
    for (const file of await challengeFiles(aSha, pr.dir)) {
      pr.theorems.push(...parseChallenge(await raw(ANT, aSha, file), file));
    }
  }
  const anthropic = { repo: ANT, sha: aSha, fetchedAt: new Date().toISOString(), projects };

  await writeJSON(p('src/data/repos/openai.json'), openai);
  await writeJSON(p('src/data/repos/anthropic.json'), anthropic);
  const formalConjectures = await ingestFormalConjectures(await loadWatch());
  await writeJSON(p('src/data/repos/formal-conjectures.json'), formalConjectures);
  return { openai, anthropic, formalConjectures, prev };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { openai, anthropic } = await ingest();
  console.log(`openai/math: ${openai.stats.families} families, ${openai.stats.manuscripts} manuscripts, ${openai.stats.withLean} with Lean`);
  console.log(`anthropics/formal-math: ${anthropic.projects.map((x) => `${x.dir}(${x.theorems.length})`).join(', ')}`);
}
