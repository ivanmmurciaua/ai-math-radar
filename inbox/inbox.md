# Inbox

Paste links here, one per line, with optional `#problem` tags and a free-form comment.
`npm run inbox` (also run by the daily Action) turns them into feed signals and archives them in `processed.md`.
For posts on X, the URL is enough; optionally paste the post text after `>`.

Examples (lines starting with `<!--` are ignored):
<!-- - https://arxiv.org/abs/2611.01234 #riemann looks serious, several analysts are sharing it -->
<!-- - https://x.com/someone/status/123 #p-vs-np > "I think the VP≠VNP argument has a gap in Lemma 4" -->

## Pending

- https://ecdlp.live/feed.xml #pairings #ecdlp From Grok's X scan, checked: Raullen (X, 2026-12-09) claims classical attacks on BN254 cut to about 68 bits with a one-time table, "validated on NVIDIA B200s" by solving the live MNT4-126 challenge on ecdlp.live; the site's feed lists proof #2787 "MNT4-126 broken by Raullen in 1h 42m 56s" (solved the same day by forwardsecrecy and by DrWhax with an "SexTNFS CUDA + M5 Pro Metal" solver). MNT4-126 is a 126-bit-r, k=4 curve the site rates at about 2^52 NFS, not BN254 (the site rates BN254 at about 2^100 NFS). RUMOUR for the BN254 number: only the tweet's opening and ecdlp.live were readable; the ~52-bit / ~48k USD Groth16 forgery figure, the paper and the GitHub artifacts could not be read or found. The MNT4-126 break itself is listed as verified on the site (not re-checked by us).
