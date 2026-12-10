# Inbox

Paste links here, one per line, with optional `#problem` tags and a free-form comment.
`npm run inbox` (also run by the daily Action) turns them into feed signals and archives them in `processed.md`.
For posts on X, the URL is enough; optionally paste the post text after `>`.

Examples (lines starting with `<!--` are ignored):
<!-- - https://arxiv.org/abs/2611.01234 #riemann looks serious, several analysts are sharing it -->
<!-- - https://x.com/someone/status/123 #p-vs-np > "I think the VP≠VNP argument has a gap in Lemma 4" -->

## Pending

- https://github.com/google-research/symmetric-q-stability-lean From Grok's X scan, checked (repo README read; post by @papexlabs, 2026-12-10): Javanmard, Mirrokni and Woodruff (Google Research) prove Yu's symmetric q-stability conjecture for balanced Boolean functions for q in [1/2, 9], including the balanced Courtade–Kumar inequality (q -> 1), with equality only for dictators (arXiv:2612.11578). Lean 4 proof, standard axioms only, no sorry or native_decide per the README; 1.78 billion lines, mostly kernel-checked numerical certificates, checked in 30 slabs. Not a watched problem; candidate for the watch list (Courtade–Kumar). SERIOUS (primary repo and preprint), not replayed by us.
- https://x.com/xxiang_xie/status/2130117882361360485 #ecdlp From Grok's X scan, post checked (Xiang Xie, Primus Labs, 2026-12-08): "Now secp112k1 is broken!" by an advisor team led by Yu Yu, "still no impact to any systems in use today". The post has only a photo; Grok reports about 3.5 days on up to 10,240 CPU cores and a published discrete log, which I could not find. If confirmed, a record for an ordinary prime-field curve (113-bit group; the 2009 record was 112-bit secp112r1), expected classical progress on a tiny curve, no gauge move. RUMOUR until a primary write-up or the discrete log is found.
