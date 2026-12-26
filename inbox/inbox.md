# Inbox

Paste links here, one per line, with optional `#problem` tags and a free-form comment.
`npm run inbox` (also run by the daily Action) turns them into feed signals and archives them in `processed.md`.
For posts on X, the URL is enough; optionally paste the post text after `>`.

Examples (lines starting with `<!--` are ignored):
<!-- - https://arxiv.org/abs/2611.01234 #riemann looks serious, several analysts are sharing it -->
<!-- - https://x.com/someone/status/123 #p-vs-np > "I think the VP≠VNP argument has a gap in Lemma 4" -->

## Pending

- https://shivakintali.github.io/papers/NEXP.pdf #p-vs-np Shiva Kintali's homepage lists "NEXP is not equal to TC0. NSUBEXP is not equal to NC1" (single author, AI-assisted per his page; manuscript, no venue). Per Grok, Lech Mazur reports a partial Lean formalization of lemmas, main theorems unverified (post not checked). A major claim if it holds: no unconditional TC0 lower bound for NEXP was known. Does not settle P vs NP.
- https://github.com/gbotrel/papers #pairings #ecdlp Gautam Botrel posts two preprints (ePrint pending, 2026-12-26): uniform DLP-to-CDH reductions from Maurer-Wolf's L[1/2] to heuristic L[1/3], and subgroup CDH in finite fields at L_r[1/2] with no divisor assumption on r-1. Reductions and a finite-field subgroup result; per Grok he says deployed 128-bit curves (BLS12-381, BN254, secp256k1) stay practically unaffected (post not checked). No gauge move.
- https://arxiv.org/abs/2612.38673 Manuel Hauke-Treuer: a complete disproof of the inhomogeneous Duffin-Schaeffer conjecture (Ramirez's analogue of the Koukoulopoulos-Maynard theorem), for every non-zero inhomogeneous parameter (2026-12-23). Not on the watch list.
- https://arxiv.org/abs/2612.22767 Ilan Doron-Arad and Elchanan Mossel: the three-body problem is PSPACE-hard to approximate in general (2026-12-14). Per Grok the proof is AI-assisted and Lean-verified (post not checked; the abstract does not say). Not on the watch list.
- https://github.com/Siddhartha-Mahajan/suranyi-lean Siddhartha Mahajan: Lean 4 proof of Suranyi's conjecture (only nontrivial solution of a!b! = n! is 6!7! = 10!), stated as formal-conjectures' Erdos373 suranyi variant, no sorry, standard axioms, Comparator config; archived by Palomar. Not on the watch list.
- https://github.com/AccelerateHumanity/open-math-swarm/tree/main/results/Lassak-1989 open-math-swarm: a claimed counterexample to Lassak's 1989 conjecture on convex bodies (Problem 15 of arXiv:2611.21947), checked in Lean 4 per the repo; per Grok found by a Claude overnight run (post not checked). Not on the watch list.
