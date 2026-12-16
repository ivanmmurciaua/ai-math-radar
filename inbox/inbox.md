# Inbox

Paste links here, one per line, with optional `#problem` tags and a free-form comment.
`npm run inbox` (also run by the daily Action) turns them into feed signals and archives them in `processed.md`.
For posts on X, the URL is enough; optionally paste the post text after `>`.

Examples (lines starting with `<!--` are ignored):
<!-- - https://arxiv.org/abs/2611.01234 #riemann looks serious, several analysts are sharing it -->
<!-- - https://x.com/someone/status/123 #p-vs-np > "I think the VP≠VNP argument has a gap in Lemma 4" -->

## Pending

- https://hexagonmath.org/2612.02490v1 #ecdlp From Grok's X scan (post by Yu Yu, 2026-12-15), page and GitHub releases read: Kaiyi Zhang (Tsinghua) claims a deterministic classical algorithm for discrete logs on arbitrary elliptic curves over F_q in worst-case L_q[1/2, sqrt(12)], "the first publicly described classical approach" to L[1/2] for general ECDLP (elliptic nets, theta functions, Gaussian sums over lattices). Lean 4 proves only the existence of an L_q[1/2, c] algorithm for an unspecified constant c (release kzoacn/math ec-dlog-lean-v1, 2026-12-15; nanoda and con-leche checked the statements per the author); the sqrt(12) bound is a different algorithm with no end-to-end formal proof (release ec-dlog-sqrt12-v1). Provenance: "primarily AI-generated" with OpenAI Codex, and "no part of the work has been both checked and understood by a human". SERIOUS: add to the ECDLP page (timeline, the classical-advance watchFor) next to ePrint 2026/3020; asymptotic only, see the reactions below before any gauge move.
- https://x.com/paulmillr/status/2132986578179956918 #ecdlp From Grok's X scan, post checked (Paul Miller, cryptographer, 2026-12-15): verified the main Lean proof (ec-dlog-lean-v1) and "it seems real", but it does not break real systems today: the sqrt(12) leading term is about 2^151 for secp256k1, above Pollard rho's 2^128. Expert reaction, level C.
- https://x.com/real_or_random/status/2133116620079788205 #ecdlp From Grok's X scan, post checked (Tim Ruffing, cryptographer, 2026-12-16, from a "quick LLM read"): 2^151 (2^107 with GLV) is only the leading term; the proof's own bounds at 256 bits give time above 2^2000 and memory above 2^1400, so Pollard rho at 2^128 stays the best attack on 256-bit curves. Expert reaction, level C, evidence against a practical threat.
- https://x.com/TheBlueMatt/status/2133011040644571405 #ecdlp From Grok's X scan, post checked (Matt Corallo, Bitcoin Core, 2026-12-16): calls it the first publicly known sub-exponential attack on ECDLP, "not a concern directly" for 256-bit curves but a substantial theoretical chink. Reaction, level D.
- https://eprint.iacr.org/2026/3187 #ecdlp Found through the Zhang preprint's references, abstract read: Akshima, Bacho, Huang, Kiltz, Nishaburi, Nooripoor, Tittelbach and Wiedijk, "A Subexponential Time Algorithm for Elliptic Curve Discrete Logarithm": expected time 2^O(b/(log b)^(1/4)) on b-bit prime fields, index calculus encoded as Boolean tensor networks contracted with OpenAI's algorithm; the abstract says the crossover with Pollard rho lies far beyond practical sizes. Missed by the tracker (not in the feed): add to the ECDLP page beside 2026/3020.
