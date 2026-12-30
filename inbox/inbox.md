# Inbox

Paste links here, one per line, with optional `#problem` tags and a free-form comment.
`npm run inbox` (also run by the daily Action) turns them into feed signals and archives them in `processed.md`.
For posts on X, the URL is enough; optionally paste the post text after `>`.

Examples (lines starting with `<!--` are ignored):
<!-- - https://arxiv.org/abs/2611.01234 #riemann looks serious, several analysts are sharing it -->
<!-- - https://x.com/someone/status/123 #p-vs-np > "I think the VP≠VNP argument has a gap in Lemma 4" -->

## Pending

- https://github.com/ethereum/EIPs/blob/master/EIPS/eip-8560.md #pairings EIP-8560, Temporarily Disable Attester Slashings (created 2026-12-16, Last Call until 2027-01-06, scheduled for Glamsterdam in EIP-7773 on 2026-12-28): a soft fork that ignores attester slashings until Izar, when validators stop signing with BLS, because one key recovered for an aggregate public key could slash up to 131,072 validators. A precaution against a weakening of BLS (cryptanalysis or quantum); names no attack. Added to the pairings timeline; no gauge move.
- https://x.com/andrENsobol/status/2138206463436706239 #pairings A post reports a CurveSmash result for BLS12-381 fixed-argument pairing inversion at about 83 bits of computation (post not checked, per Grok; no paper linked; the CurveSmash results table renders by JavaScript and was not read). No gauge move.
