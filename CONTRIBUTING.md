# Contributing to ai-math-radar

Thanks for helping. The radar is only useful if it is accurate and never repeats itself, so every contribution needs a source we can open.

## Report something (no code needed)

- **News**: a new result, attack, claim, warning or expert reaction. [Open a news issue](https://github.com/ivanmmurciaua/ai-math-radar/issues/new?template=news.yml). Check the [daily feed](https://ivanmmurciaua.github.io/ai-math-radar/feed/) first: repeats are dropped.
- **Correction**: something on a page is wrong, outdated or unsourced. [Open a correction issue](https://github.com/ivanmmurciaua/ai-math-radar/issues/new?template=correction.yml).

News issues are read by the maintainer and the daily tracking agent; what has a primary source goes to the feed, and may move a gauge.

## Change it yourself (pull request)

1. Fork the repo and create a branch.
2. `npm install`, then `npm run dev` to work and `npm run build` to check.
3. Where things live:
   - a problem page: `src/content/problems/<slug>.mdx` (frontmatter schema in `src/content.config.ts`); its visualization in `src/components/viz/`, its Lean graph in `src/data/lean/<slug>.json`;
   - a link for the feed: add one line to `inbox/inbox.md` under `## Pending` (format explained at the top of the file);
   - the watched problems and their keywords: `src/data/watch.json`.
4. Open a pull request; the template has a short checklist. `main` only changes through pull requests.

## Rules

- Everything in English.
- Every claim shows its verification level: peer reviewed, Lean verified, partly in Lean, manuscript only, or no proof.
- Do not invent URLs, authors, numbers or Mathlib names; check Mathlib names against leanprover-community/mathlib4.
- A manuscript-only claim caps a gauge at 85; 100 needs an accepted or Lean-verified proof.
- No repeats and no noise: one item per story, from the most primary source.

Code and texts are CC0. `src/data/repos/*.json` keeps the license of its sources.
