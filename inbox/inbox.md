# Inbox

Paste links here, one per line, with optional `#problem` tags and a free-form comment.
`npm run inbox` (also run by the daily Action) turns them into feed signals and archives them in `processed.md`.
For posts on X, the URL is enough; optionally paste the post text after `>`.

Examples (lines starting with `<!--` are ignored):
<!-- - https://arxiv.org/abs/2611.01234 #riemann looks serious, several analysts are sharing it -->
<!-- - https://x.com/someone/status/123 #p-vs-np > "I think the VP≠VNP argument has a gap in Lemma 4" -->

## Pending

- https://github.com/anthropics/crypto-notes Reviewed by two Claude subagents on 2026-12-23 (READMEs and Lean read; Lean grepped, 0 sorry or axiom; nothing compiled or replayed): Anthropic's 222 rough research notes, public since about 2026-12-22, CC0/MIT, not peer reviewed. No note claims an attack on a deployed or standardized scheme; no gauge moves. Page edits filed in this PR (P vs NP notes 000139 and 000163, LP notes 000168 and 000219, smooth 4D note 000142). Context only: 000138 refutes the pseudorandom-codes and permuted-puzzles conjectures and distinguishes noisy scrambled AG-code keys, explicitly not Classic McEliece (code-based); 000011 reviews the Bitcoin P-521 plus SHRINCS upgrade proposal behind libp521 and secp521r1 (ecdlp); 000094 and 000095 prove idealized quantum security for the sponge and quantum collision memory bounds (sha-3, sha-256); 000183 says the 6-clique hypothesis fails if omega > 2, leaning on OpenAI's unrefereed omega = 9/4 (eth); 000187 a worst-to-average reduction for 3SUM (eth). Not watched but notable: 000193 an explicit non-sofic hyperbolic group (bears on the "More problems on the watch list" decision), 000178 graph isomorphism in n^O(log n) (still quasipolynomial), 000140 a T^5 Aaronson–Ambainis bound (the conjecture was already proved, arXiv 2611.09773).
