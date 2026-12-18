# Inbox

Paste links here, one per line, with optional `#problem` tags and a free-form comment.
`npm run inbox` (also run by the daily Action) turns them into feed signals and archives them in `processed.md`.
For posts on X, the URL is enough; optionally paste the post text after `>`.

Examples (lines starting with `<!--` are ignored):
<!-- - https://arxiv.org/abs/2611.01234 #riemann looks serious, several analysts are sharing it -->
<!-- - https://x.com/someone/status/123 #p-vs-np > "I think the VP≠VNP argument has a gap in Lemma 4" -->

## Pending

- https://www.theblock.co/news/ecosystems/2026-12-17-ethereum-foundation-researchers-found-a-much-more-devastating-attack-on-elliptic-curve-cryptography-justin-drake-says-455926 #ecdlp #pairings From Grok's X scan (CoinDesk post of 2026-12-17 checked; The Block article per search summaries): Ethereum Foundation researcher Justin Drake said at a webinar on 2026-12-16 that a seven-person EF team found an unpublished attack on elliptic-curve cryptography, "much more devastating" than Zhang's published L[1/2] result; the team is assessing consequences before publishing. He urged institutions holding over 1 billion USD of client assets with exposed public keys to move funds, said smaller holders need not act right away, and repeated that Tornado Cash users (BN254) should withdraw quickly. No curve named, no technical detail; the webinar recording was not found, so this is press relaying a named foundation researcher (level D until the EF publishes, B if it does). SERIOUS: add to the ECDLP watchFor entries on 256-bit curves and on BN254.
- https://x.com/asanso/status/2133564920021020885 #ecdlp From Grok's X scan, post checked (Antonio Sanso, Ethereum Foundation, 2026-12-17; only the start of the long post is readable): the EF group of elliptic-curve cryptanalysts working with unreleased frontier models reports results after Zhang's preprint of 2026-12-16. Per Grok's summary (not seen in the readable part): a classical L[1/2, 2] algorithm built on Zhang's idea, matching a bound Eike Kiltz found independently with GPT-6.3 Astra, still galactic (about 2^391, crossover with Pollard rho near 2,104-bit curves), improvements for low-discriminant curves, Lean statement to follow. Check the full post or an EF write-up before citing numbers; level C (named expert, asymptotic result).
