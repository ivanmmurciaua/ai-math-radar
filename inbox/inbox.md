# Inbox

Paste links here, one per line, with optional `#problem` tags and a free-form comment.
`npm run inbox` (also run by the daily Action) turns them into feed signals and archives them in `processed.md`.
For posts on X, the URL is enough; optionally paste the post text after `>`.

Examples (lines starting with `<!--` are ignored):
<!-- - https://arxiv.org/abs/2611.01234 #riemann looks serious, several analysts are sharing it -->
<!-- - https://x.com/someone/status/123 #p-vs-np > "I think the VP≠VNP argument has a gap in Lemma 4" -->

## Pending

- https://github.com/Roasbeef/libp521 #ecdlp Found while checking an X thread (2026-12-20), README read: Olaoluwa Osuntokun (Lightning Labs) posts an experimental Go library for NIST P-521 with draft Bitcoin protocols on it (BIP 340-style Schnorr with 131-byte signatures, MuSig2, adaptor signatures, BIP 32-style HD), with Lean proofs of the field, scalar and group identities and bounded security games; created 2026-12-11, "Experimental. Do not use real keys." Context for the P-521 variant: Bitcoin developers are drafting a move from secp256k1 to P-521 after December's elliptic-curve warnings. No gauge move.
- https://github.com/abhay/secp521r1 #ecdlp Found with the item above, README read: a Lean 4 specification and verified constant-time C99 library for P-521 (0 sorry, 0 custom axioms per its README), proposed as the base of a "Bitcoin Cryptography Upgrade" (P2MR script trees, SHRINCS post-quantum signatures, P-521 leaves); created 2026-12-08. These proofs cover implementation correctness (arithmetic, formulas, encodings); they cannot show the curve has no backdoor. Context for the P-521 variant; no gauge move. Dropped in the same thread: a claim of "100% confirmed" NIST curve backdoors with a key-recovery video (no source; not filed).
