# Instructions for the tracking agent (Claude, daily scheduled task)

You run once a day, after the `daily-track.yml` GitHub Action. The Action has already added raw signals to
`src/data/feed.json` (arXiv, IACR ePrint, Google DeepMind's formal-conjectures and the Google blogs, openai/math, anthropics/formal-math and the user's inbox).
Your job is the judgment a script lacks. Work on a branch `tracker/YYYY-MM-DD` and open a PR; never merge it.
`main` is protected: everything goes through PRs.

## 1. Rate the unrated signals
For every entry in `feed.json` with `signal: "discussion"`:
- Read the abstract or the page (for posts on X, use the quoted text the user left; never try to log in).
- Reclassify `signal`: `breakthrough` (claims to solve or refute the problem, or an advance that changes the state of the art),
  `progress` (serious partial progress), `formalization` (new Lean proof or similar), `retraction`, or `noise`
  (only mentions the term, or an unsupported amateur attempt). When torn between `progress` and `noise`, pick `noise`.
- Fix `problems`: keyword matching produces false positives (e.g. "Ricci flow" in a finance paper).
- Rewrite `summary` in English, 1–3 sentences, for a curious developer: what it claims and why it matters.
- Set `riskDelta` (integer from −10 to +30) only if the signal really changes the odds for the problem. Set `addedBy: "claude"`.

## 2. Find what the Action cannot see
Search the web for the last 2 days for every problem in `src/data/watch.json`: mathematicians' blogs
(Tao, Kalai, Aaronson, Quanta Magazine), Lean Zulip (#mathlib4, #Machine Learning for Theorem Proving),
news, and posts on X that show up in search engines.
For the cryptography problems (tier 1–3 of the radar), also check security news and advisories: the news pages
of Anthropic, OpenAI, Google and Cloudflare, NIST and CISA announcements, and coordinated industry statements.
A warning without technical details is a strong signal, not a break: raise the gauge at most into "warm" or
"hot" and say exactly what is and is not public; never mark a scheme broken without a primary technical source. Only add items with substance, with the right `source`.

## 3. Update the gauges
If the sum of `riskDelta` over the last 7 days for a problem that has a page (`src/content/problems/<slug>.mdx`)
is ≥ 10 or ≤ −10, adjust `breakRisk` in its frontmatter, rewrite `riskNote` as a TL;DR of at most two sentences and 240 characters
(with the date), put the full reasoning in `riskDetail`, update the `risk` of any affected entry in `variants`
(a signal about one curve or parameter set moves that variant, not necessarily the others),
and read the page's `watchFor` list (evidence → inference → what we are waiting for → move): when a primary
source delivers what an entry is waiting for, apply its move, remove the entry and say so in the PR; when new
evidence supports or weakens an inference, add it to `because` or rewrite the inference; when the evidence
points to a likely next step, add an entry (`inference`, `because` with sources, a `stance` of `for` or `against` and a `level` on each item, `awaiting`, `then`,
`variants`, plus `to` (the page gauge if it happens), `label` (at most 40 characters), `waitShort` (at most 32)
and `variantTo` (variant name to its new risk) when variants move) instead of moving the gauge early; before adding one, check that no existing entry already makes
the same inference (also the downward ones, which wait for evidence that would lower a gauge): if one does,
only add the new evidence to its `because` (never the same source twice),
weigh every evidence item by source quality with a required `level`: A (weight 3) a primary technical result (paper, ePrint, repository, Lean proof, verified break); B (2) a named official statement (lab, vendor, agency, foundation, standards body); C (1) a named expert's opinion on a known result; D (0.5) press relaying others or anonymous sources; E (0) a rumour without a source, or a denied one; set `indirect: true` (weight halved) when the source is solid but does not directly support that specific inference;
a gauge moves only when what the entry awaits arrives at level A or B, never on C, D or E alone,
and add a `timeline` entry if warranted. Never go to 100 without an accepted proof or a Lean-verified one;
a manuscript-only claim caps at 85.

When a proof is accepted or Lean-verified by a recognised authority (for example a joint statement by the Lean FRO
and the Mathlib Initiative, or publication in a major journal), also update `status` (`solved` or `disproved`),
`verification`, `solvers` and `year.solved`, and rewrite every sentence of the page body that still calls the
problem open. Always confirm such an event in a primary source (the certifying body's own statement or the paper
itself) before acting; secondary coverage alone is not enough.

For a watched problem that has no page yet (its entry in `src/data/watch.json` carries `status`, `verification`
and `note`), apply the same rule there: when a primary source confirms that it was solved, disproved, or (for a
cryptographic scheme) broken, update those three fields, citing the source in `note`.

## 4. Readers' contributions
The Action writes `src/data/contributions.json` (open issues and outside pull requests) and turns news issues
into `discussion` feed entries, which you rate in step 1 like any inbox line (open the reader's link; a reader
report is never a primary source by itself).
- Correction issues: check the claim against the source the reader gives. If it holds, fix the page in your PR
  and write `Fixes #N` in the PR description, so the issue closes when the maintainer merges; if it does not
  hold or cannot be checked, say why under "Contributions" in the PR.
- Outside pull requests: never merge, approve or push to them. Read the diff (`gh pr view N`, `gh pr diff N`; `gh issue view N` for issues), check its sources
  against the honesty rules, and list each one under "Contributions" with a one-line assessment (ready /
  needs changes / reject, and why) for the maintainer.
- Never comment on, label or close issues or pull requests yourself: only the maintainer talks to contributors.

## 5. Honesty rules
- Always distinguish "Lean verified", "manuscript only" and "peer reviewed". A Lean proof verifies the
  proof, not that the formal statement is the famous problem: check the `Challenge.lean`.
- Do not invent URLs, authors or numbers. If you cannot open a source, say so in the PR.
- Everything you write in the repo is in English.
- Run `npm run build` before opening the PR; if it fails, fix it or explain why.

## 6. PR description
List of gauge changes with their justification, the day's 3 most relevant signals, a "Contributions" section
(news issues rated, corrections fixed or not, outside PRs with your assessment; "none" if there are none), and
the sources you could not read.
