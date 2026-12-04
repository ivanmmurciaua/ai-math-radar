# ai-math-radar

## What this is

A static site that explains the big math problems, solved and open, at four levels (ELI5, ELI18, technical and Lean 4), each with an interactive visualization and a Lean dependency graph. It tracks daily which problems look close to breaking, using arXiv, the openai/math and anthropics/formal-math repos, and links added by hand to an inbox. Audience: developers and math-curious readers, not research experts.

## Architecture

- Astro 7 + MDX + React islands; LaTeX via the unified pipeline (`@astrojs/markdown-remark`, remark-math, rehype-katex).
- `src/content/problems/*.mdx`: one page per problem, schema in `src/content.config.ts`; the body holds `<Levels>` with `eli5`, `eli18`, `tech`, `lean`. A `<Level>` tag written right after a Markdown list must start at column 0, or MDX reads it as part of the last list item and the build fails.
- `src/components/viz/*.tsx`: one interactive visualization per problem.
- `src/components/LeanGraph.tsx` + `src/data/lean/*.json`: Lean dependency graph with a layered layout (edge A → B means B uses A).
- `src/data/watch.json`: watched problems with keywords and arXiv query; the 25 tier-list problems also carry `tier`, `order`, `symbol` and, when there is no page, a `status`/`verification`/`note` set only from primary sources (a page overrides them). `src/data/feed.json`: the daily feed. `src/data/repos/*.json`: snapshots of the AI math repos (openai/math, anthropics/formal-math, and google-deepmind/formal-conjectures, read only for the files mapped by `formalConjectures` in watch.json).
- `scripts/track.mjs`, `scripts/ingest-repos.mjs`, `scripts/inbox.mjs`, `scripts/lib.mjs`: ingest, tracking and inbox (`npm run track`, `npm run inbox`).
- `.github/workflows/daily-track.yml` (daily: track, open PR, automerge if data-only, deploy) and `deploy.yml` (GitHub Pages on push to main).
- `CLAUDE_TRACKER.md`: instructions for the Claude agent that rates signals and adjusts gauges. It runs locally on the owner's machine, never in the cloud: a systemd user timer (`~/.config/systemd/user/ai-math-radar-tracker.timer`, daily 07:30 UTC, `Persistent=true`) runs `~/.local/share/ai-math-radar-tracker/run.sh`, which first starts `daily-track.yml` itself if GitHub skipped today's scheduled run, then works on a dedicated clone with `claude -p --model opus`, restricted tools, and opens a PR; logs in `~/.local/share/ai-math-radar-tracker/logs/`.

## Rules

- Everything in the project is in English: UI, pages, code comments, docs and feed summaries.
- Every claim shows its verification level: peer reviewed, Lean verified, partly in Lean, manuscript only, or no proof.
- A manuscript-only claim caps the break risk at 85; 100 needs an accepted or Lean-verified proof.
- The GitHub token is only ever sent to api.github.com and raw.githubusercontent.com.
- The tracking agent runs locally, never as a cloud scheduled task.
- `main` only changes through pull requests; the daily PR merges itself only if it touches nothing but `src/data/` and `inbox/`.
- Internal links go through `url()` so the site works under the GitHub Pages base path.
- Before writing or updating a page, check google-deepmind/formal-conjectures, openai/math, anthropics/formal-math and the feed for 2026 results on that problem (twice a big 2026 result was missed: Riemann, Navier–Stokes).
- An independent replay that could not run or finish (REFUSED) is never shown or described as a refutation; read the newest run, not a pinned old copy (a 2026-10-10 REFUSED for Unique Games became CERTIFIED on 2026-11-09).
- Do not invent URLs, authors, numbers or Mathlib names; check sources before citing them (Mathlib names against leanprover-community/mathlib4).
- Code and texts are CC0; `src/data/repos/*.json` keeps the license of its sources (Apache-2.0 for the AI repos and formal-conjectures, MIT for cert-machine).
- Microsoft Research was evaluated as a source (2026-12-02): no AI-for-math repo to ingest and no 2026 math announcement; its RSS rejects automated clients, and we do not disguise the tracker as a browser.

## Features built

- Header: a GitHub link and a "radar temperature" thermometer, the break risk of the tier-list problems weighted by tier (6 for tier 1 down to 1 for tier 6; fallen problems count at 100, problems without a page are left out), explained in the legend.
- Radar home page: a "What breaks if it falls" tier list of 25 problems (6 tiers, inspired by a community meme; sober labels chosen by the owner) coloured by current status; problems sorted by break risk, a "watched, no page yet" queue and the latest signals. A "How to read this page" legend (#legend, linked from every gauge) explains the break-risk bands (cold, warm, hot, settled), the statuses and the verification levels, generated from `src/components/labels.ts`.
- Poincaré page: loop test on a sphere vs a torus, and Ricci flow with surgery.
- Collatz page: orbit chart with BigInt, inverse tree and stopping times; `Collatz.lean` compiles with core Lean.
- Riemann page: solved (Alpöge, Lean-certified 2026-11-21; GRH for primitive Dirichlet L-functions proved in the same library); critical strip with zero-free regions (classical, the 2026 Re s > 7/8 result, what RH says), Hardy Z via Riemann–Siegel, and the explicit formula rebuilding ψ(x) from the zeros.
- Navier–Stokes page: solved via Clay alternatives (C)/(D), breakdown with forcing (OpenAI, Lean, September 2026), with the unforced (A)/(B) claimed disproved by Alpöge–Buckmaster (2026-11-20; Lean proves certificate ⇒ profile ⇒ blow-up, but the certificate check is numerical, outside Lean, and the certificate is unreleased); real 2D pseudo-spectral vorticity solver, vortex-stretching cartoon, a fluid-computer cartoon of the forced computation result, and a "What was proved" grid.
- Lattices page: good vs bad basis with Babai rounding, a tiny LWE instance with and without noise, and how "galactic" the 2026 quantum Module-LWE bound is.
- ETH page: brute force vs DPLL counting run live, exponential vs subexponential growth, and the ETH-based lower bounds the 2026 refutation removes.
- VP vs VNP page: determinant vs permanent with exact BigInt/Ryser computation, growth rates, and 2×2 arithmetic circuits.
- Unique Games page: a small Unique Games instance with brute-force optimum, Max-Cut local search vs the 0.878 line, and what changes under the 2026 claim (partly in Lean).
- Matrix multiplication page: Strassen's 7 products, the timeline of bounds on ω up to the 2026 ω = 9/4 claim, and what the exponent costs.
- Linear programming (Smale's 9th) page: simplex on a 2D polygon, the Klee–Minty cube, and polynomial vs strongly polynomial; the Lean scope covers rational LP only.
- Hodge page: holes in surfaces, interactive Hodge diamonds, and known vs open cases with the 2026 CM abelian varieties result.
- Integer factoring (RSA) page: multiply vs factor live (trial division, Pollard rho), the public record ladder up to RSA-896/RSA-270 (2026, AI-assisted), and GNFS L[1/3] scaling anchored at Cognition's RSA-260 cost.
- Elliptic-curve discrete log page: chord-and-tangent addition, y² = x³ + 7 over small fields with brute force vs baby-step giant-step, and classical vs quantum cost with Google's 2026 resource estimates.
- SHA-256 page: avalanche with the browser's SHA-256, birthday collisions on truncated hashes, and how many of the 64 steps are broken (39-step semi-free-start, 42-step preimage).
- AES page: one round step by step (checked against the FIPS-197 test vector), diffusion round by round, and brute force in perspective; reduced-round attacks up to Anthropic's 2026 7-round AES-128 key recovery (Nasr and Carlini, 2^7.6 to 2^9.7 faster than Derbez–Fouque–Jean 2013).
- Hadwiger's conjecture page: disproved (openai/math family 157, Lean, replayed by cert-machine); edge contraction to find clique minors, colouring vs Hadwiger number on small graphs with independence number at most 2, and the 2026 gap m/2 vs 26m/75 + 2/3.
- SHA-3 / Keccak page: one round of Keccak-f[1600] step by step (checked against the FIPS 202 vectors), the sponge with adjustable rate and capacity, and avalanche plus rounds attacked out of 24.
- Code-based cryptography page (McEliece, HQC): Hamming [7,4] syndrome decoding, a toy McEliece, and key vs ciphertext sizes against ML-KEM; the 2026 quasipolynomial distinguisher for Classic McEliece (ePrint 2026/1630, manuscript, no parameter set broken) drives the gauge.
- ChaCha20 page: the block function quarter round by quarter round (checked live against RFC 8439), diffusion per round, and rounds attacked (7.25 of 20).
- Pairings page: a real reduced Tate pairing by Miller's algorithm on a toy supersingular curve (bilinearity and the MOV idea live), BLS signature aggregation, and security levels of BN254 after exTNFS vs BLS12-381; gauge kept below ECDLP's.
- Isogenies page: the real supersingular 2-isogeny graph for small primes (Φ_2 roots in F_p[i]) with random walks and mixing, what SIDH/SIKE leaked and how Castryck–Decru broke it in 2022, and SQIsign sizes; the 2026 p^(1/3) path-finding algorithm (Wesolowski, ePrint 2026/1486) drives the gauge.
- HAWK page: broken (Anthropic key recovery, 2026-07-28; withdrawn by its designers 2026-07-29); lattice isomorphism in 2D with Lagrange–Gauss reduction, block size vs cost before and after the attack, and the 2026 quantum ZLIP manuscript (ePrint 2026/3129).
- Birch and Swinnerton-Dyer page: partial (openai/math family 2, full BSD formula for Selmer corank at most 1, manuscript, no Lean; already used by Colliot-Thélène and Skorobogatov); the original point-counting experiment on curves of rank 0 to 3 (a_p checked against LMFDB), rational points by exact search and chord-and-tangent, and a what-is-proved grid.
- Goldbach page: partitions of one even n up to 10^6, the Goldbach comet with the Hardy–Littlewood prediction, and the 1+α ladder with the December 2026 Chen-type exponents; Ostmann's inverse Goldbach conjecture (openai/math family 13, Lean) shown as a related result.
- P vs NP page: check vs find on subset sum, a live 3-SAT to Independent Set reduction (checked against brute force), and the 2026 neighbourhood (ETH and the Set Cover Conjecture refuted, VP ≠ VNP) that does not settle P vs NP.
- Yang–Mills page: a 2D U(1)/Z2 lattice gauge Monte Carlo checked against the exact plaquette average, Wilson loops and the area law, mass gap as exponential decay, and a what-is-proved grid with the 2026 lattice results and openai/math's 2D O(3) mass gap (a toy model, partly in Lean).
- Twin primes page: the count against Hardy–Littlewood up to 10^7, the bounded-gaps ladder from 70,000,000 down to the 2026 claims (OpenAI's 186 in openai/PrimeGaps186, conditional Lean; Song and Yue's 176, manuscript), and Brun's sum.
- Invariant subspace problem page: negative answer on l^2 (Anthropic, Lean, 2026-12-02); eigenvector lines in finite dimensions, a nilpotent block with a cyclic vector, and a cartoon of the coupling construction; Enflo's 2023 positive claim shown as contested.
- Independent replay: verdicts from cert-machine (C. Toledo, MIT; Comparator under Lean's kernel and nanoda) for the problems mapped by `replay` in watch.json, via `scripts/ingest-certmachine.mjs` into `src/data/repos/cert-machine.json`; an "Independent replay" section on pages, a replay marker in the tier list (replayed ✓, replayed (partly), replay not confirmed), and a legend block. The marker only reflects the headline claim (`headline` ids), never a side result.
- Break risk on pages: a TL;DR `riskNote` (max 240 characters, also the tier-list tooltip) with the full reasoning folded under "Why this number" (`riskDetail`), and a `variants` table (curves, key sizes, parameter sets) with a risk per variant; filled for the crypto pages (ECDLP, RSA, pairings, lattices, AES, SHA-256, SHA-3, ChaCha20, code-based, isogenies, HAWK).
- Four-level tabs and a Lean dependency graph on every page; pages also list the official Lean statements from google-deepmind/formal-conjectures.
- Daily feed page with source filters and a noise toggle.
- AI repos page: the 375 openai/math families with search and a Lean-only filter, and the theorems from anthropics/formal-math.
- Tracker for openai/math, anthropics/formal-math, cert-machine replays (a change in a problem's headline replay verdict becomes a signal), google-deepmind/formal-conjectures (a watched conjecture marked solved with a formal proof becomes a signal), the Google DeepMind and Google Research blogs, AlphaEvolve commits on ω, industry and government news (OpenAI, Cloudflare, NIST and Google security blog RSS, the Anthropic news index; crypto and quantum items only), arXiv (daily announcement RSS of the watched categories; the search API answers 403 since 2026-12-02) and IACR ePrint (RSS), with deduplication and LaTeX cleanup; inbox for hand-added links and posts on X.
- Daily GitHub Action with automerge of data-only PRs, plus Pages deployment; actions on Node 24 versions (checkout v7, setup-node v7, upload-pages-artifact v5, deploy-pages v5).
- Published at https://github.com/ivanmmurciaua/ai-math-radar (public, CC0) and https://ivanmmurciaua.github.io/ai-math-radar/; `main` has the same ruleset as R1DO-tools.

## Pending

- Tracker: watch new math/Lean repositories in the openai, anthropics and google-deepmind GitHub organisations, not only openai/math and anthropics/formal-math (missed so far: openai/ten-proofs, NavierStokesAndEuler, PrimeGaps186, LongGapsBetweenPrimes, cdc-lean; anthropics/cryptography-research-demo).
- Lattices and VP vs VNP pages: add the openai/ten-proofs results (polynomial-factor GapCVP hardness; n^4/log n formula lower bound for the permanent).

## Deferred

Parked by the owner; not tasks until moved to Pending. The brain does not read this section.

- Visit analytics for the GitHub Pages site (deferred 2026-12-03). Pages has no built-in analytics and the repo's Traffic tab counts github.com views, not the site. Recommended: GoatCounter (free for non-commercial use, open source, no cookies, so no consent banner); alternative: Cloudflare Web Analytics (free, cookieless, needs a Cloudflare account). The owner creates the account and passes the site id; then add the script to `src/layouts/Base.astro` and a one-line privacy note in the footer.

## History

- 2026-12-01: MVP built: Astro site, Poincaré and Collatz pages, tracker for openai/math, anthropics/formal-math and arXiv, inbox, GitHub Actions. Name chosen (`ai-math-radar`) and the whole project translated to English. Mathlib names in the Lean graphs checked against mathlib4, the Collatz bound fixed to every n < 2^71 (Barina, 2025), and the Riemann page added. Repo published, ruleset applied, Pages live. Local daily tracking agent set up (systemd timer, Opus). Navier–Stokes page added (PR #2). Riemann Hypothesis proof (Alpöge, certified 2026-11-21) found by the first tracker run and the page rewritten as solved (PR #3). Tier list of 25 problems, ePrint source, crypto reports queued in the inbox for the agent to verify. Pending work split into concrete tasks; Lattices, ETH and VP vs VNP pages; GitHub Actions on Node 24; Navier–Stokes references verified.
- 2026-12-02: google-deepmind/formal-conjectures and Google blogs added as sources; they revealed that GRH for primitive Dirichlet L-functions is proved in the same Lean library as RH, and that OpenAI's Lean proofs of Navier–Stokes breakdown with forcing (Clay alternatives C and D, September 2026) had been missed. Unique Games, matrix multiplication, Smale's 9th and Hodge pages (all OpenAI 2026 claims, labelled partly in Lean); `broken` status added and HAWK marked broken (designers' site); the year shown on a page now says claimed/partial instead of solved when that is the status. GitHub skipped the first scheduled daily run; the local tracker now starts it when missing. arXiv's search API started answering 403, so the tracker reads the daily arXiv RSS instead, with tighter keywords to keep noise down. Classical crypto pages (RSA, ECDLP, SHA-256, AES).
- 2026-12-03: the eight-company post-quantum joint statement (2026-12-02) and Cloudflare's CEO warning to assume RSA/ECC are affected were missed by the tracker; RSA and ECDLP gauges raised to 50 (strong signal, no public break), and industry/government news feeds added as a source. Navier–Stokes page updated with the Alpöge–Buckmaster unforced blow-up claim, checked by the maintainer in the paper, the Lean README and Tao's post. Hadwiger marked disproved (openai/math family 157, independently replayed by cert-machine) and the invariant subspace problem added to the watch list (Anthropic's negative answer on l^2, 2026-12-02); cert-machine found as an independent replay source, which could not confirm the Unique Games claim. cert-machine integrated as an independent replay source; reading its current records showed Unique Games replayed CERTIFIED on 2026-11-09 (the morning's REFUSED came from an old pinned copy), and Hodge not confirmed (one run terminated by the runner). Hadwiger and invariant subspace pages added. SHA-3, code-based cryptography and ChaCha20 pages added.
- 2026-12-04: daily feed filters fixed (the hidden attribute was overridden by display rules). Pairings, isogenies and HAWK pages added; writing HAWK showed that the AES page missed Anthropic's July 2026 reduced-round AES attack, now added. Birch and Swinnerton-Dyer and Goldbach pages added. Chrome's P-256 CA distrust (from 2027-03-15) was missed by the tracker: ECDLP raised to 60 and Google's security blog added as a source. Header thermometer and GitHub link. Break-risk notes cut to a TL;DR with the reasoning folded, and per-variant risks for the crypto pages (owner's request: P-256 is not P-384). P vs NP, Yang–Mills and twin primes pages added: every tier-list problem now has a page. OpenAI publishes some results in separate repositories the tracker does not read (found via openai/PrimeGaps186).
