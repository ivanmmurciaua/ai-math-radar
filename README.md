# ai-math-radar

The big math problems, solved and open, explained at four levels (ELI5, ELI18, technical and Lean 4)
and tracked daily to see which one is about to fall.

It pays special attention to two sources that are changing the game:
[openai/math](https://github.com/openai/math) (AI-generated manuscripts, partly formalized) and
[anthropics/formal-math](https://github.com/anthropics/formal-math) (Lean-verified results).
Every claim on the site carries its verification level: peer reviewed, Lean verified, partly in Lean, or manuscript only.

```bash
npm install
npm run dev        # http://localhost:4321
npm run track      # ingest openai/math + anthropics/formal-math + arXiv → src/data/feed.json
npm run inbox      # process the links you paste into inbox/inbox.md
npm run build
```

## Layout
| Path | What it is |
|---|---|
| `src/content/problems/*.mdx` | One page per problem. Schema in `src/content.config.ts`. |
| `src/components/viz/*.tsx` | Interactive visualization for each problem (React). |
| `src/data/lean/*.json` | Lean dependency graph for each problem (drawn by `LeanGraph.tsx`). |
| `src/data/watch.json` | What is watched per problem: keywords and arXiv query. |
| `src/data/feed.json` | The daily feed (written by the scripts, the Action and the Claude agent). |
| `src/data/repos/*.json` | Normalized snapshot of the AI math repos. |
| `inbox/inbox.md` | Your inbox: paste links or posts here. |
| `CLAUDE_TRACKER.md` | Instructions for the scheduled Claude agent that rates the signals. |

## Automation
- `.github/workflows/daily-track.yml` runs every day: inbox + tracking, then opens a PR. It merges it automatically
  only if every changed file is under `src/data/` or `inbox/`; anything else waits for review. Then it deploys.
- `.github/workflows/deploy.yml` deploys to GitHub Pages on every push to `main`.
- `main` is protected by a ruleset: no deletion, no force push, changes only through pull requests.

## Adding a problem
1. Add it to `src/data/watch.json` (if it is not there).
2. Create `src/content/problems/<slug>.mdx` (copy `collatz.mdx` as a template), `src/components/viz/<Name>Viz.tsx` and `src/data/lean/<slug>.json`.

## License

[CC0 1.0](LICENSE): public domain.

Exception: `src/data/repos/openai.json`, `src/data/repos/anthropic.json` and `src/data/repos/formal-conjectures.json` contain titles,
abstracts and statements taken from [openai/math](https://github.com/openai/math), [anthropics/formal-math](https://github.com/anthropics/formal-math)
and [google-deepmind/formal-conjectures](https://github.com/google-deepmind/formal-conjectures), all under Apache-2.0; `src/data/repos/cert-machine.json` holds verdicts and links from [cert-machine](https://github.com/carlostoledo1891/cert-machine) (MIT); that content keeps its original license and authorship.
