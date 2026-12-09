// Contributions from readers (the /contribute page, opened 2026-12-09): open issues and pull requests.
// - News issues (issue form `news.yml`) become unrated feed signals, so the daily agent verifies and rates
//   them like any inbox line.
// - Correction issues and pull requests from outside contributors are listed in
//   src/data/contributions.json for the daily agent, which checks them and lists them in its PR for the
//   maintainer. Nothing here comments on, labels, closes or merges anything.
import { getJSON, idOf, readJSON, writeJSON, p, loadWatch } from './lib.mjs';

const REPO = process.env.GITHUB_REPOSITORY ?? 'ivanmmurciaua/ai-math-radar';
const OWNER = REPO.split('/')[0];
const BOTS = /\[bot\]$|^github-actions$/;

/** Fields of a GitHub issue form body: "### Label\n\nvalue". */
function formFields(body = '') {
  const out = {};
  for (const part of body.split(/^### /m).slice(1)) {
    const [label, ...rest] = part.split('\n');
    const value = rest.join('\n').trim();
    if (value && value !== '_No response_') out[label.trim()] = value;
  }
  return out;
}

const kindOf = (issue) => {
  const labels = issue.labels.map((l) => l.name);
  if (labels.includes('news') || /^\[news\]/i.test(issue.title)) return 'news';
  if (labels.includes('correction') || /^\[correction\]/i.test(issue.title)) return 'correction';
  return 'other';
};

export async function contributionItems() {
  const watch = await loadWatch();
  const issues = (await getJSON(`https://api.github.com/repos/${REPO}/issues?state=open&per_page=100`)).filter((i) => !i.pull_request);
  const pulls = await getJSON(`https://api.github.com/repos/${REPO}/pulls?state=open&per_page=100`);
  const items = [];
  const list = { fetched: new Date().toISOString().slice(0, 10), issues: [], pulls: [] };

  for (const i of issues) {
    const kind = kindOf(i);
    const fields = formFields(i.body ?? '');
    list.issues.push({ number: i.number, kind, title: i.title, url: i.html_url, author: i.user.login, created: i.created_at.slice(0, 10), fields });
    if (kind !== 'news') continue;
    const slug = fields['Problem on the radar'];
    const link = fields['Link'] ?? '';
    items.push({
      id: idOf(`contribution-issue-${i.number}`), date: i.created_at.slice(0, 10),
      problems: slug && watch[slug] ? [slug] : [],
      source: 'inbox', url: link.startsWith('http') ? link : i.html_url,
      title: i.title.replace(/^\[news\]\s*/i, '') || `Reader news #${i.number}`,
      summary: `Reader report, issue #${i.number} by ${i.user.login} (${fields['How solid is it?'] ?? 'unrated'}): ${(fields['What does it claim?'] ?? '').slice(0, 400)} Not yet rated: verify the link before using it. ${i.html_url}`,
      signal: 'discussion', addedBy: 'action',
    });
  }
  for (const pr of pulls) {
    if (pr.user.login === OWNER || BOTS.test(pr.user.login)) continue; // our own and the bots' PRs are not contributions
    list.pulls.push({ number: pr.number, title: pr.title, url: pr.html_url, author: pr.user.login, created: pr.created_at.slice(0, 10), fromFork: pr.head.repo?.full_name !== REPO });
  }
  await writeJSON(p('src/data/contributions.json'), list);
  return items;
}
