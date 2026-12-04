# Processed

## 2026-12-02
- https://cryptobriefing.com/rsa-896-factored-ai-assistance-public-record/ #factoring-rsa Reported: RSA-896 factored with AI assistance (Sep 2026), new public record. Verify against the RSA numbers record (primary source) before rating.
- https://www.secure.com/news/rsa-2048-rumor #factoring-rsa Reported: RSA-2048 break rumor (29 Nov 2026) with no evidence. Rate as rumor unless a primary source appears.
- https://arxiv.org/abs/2606.03194 #p-vs-np Claimed Lean-verified proof of P = NP; ProofAtlas reports external axioms. Check the axioms before rating.
- https://cryptobriefing.com/ai-breaks-post-quantum-hawk-mceliece/ #hawk #code-based Reported: HAWK withdrawn in July 2026 after a key-recovery attack; Classic McEliece quasipolynomial distinguisher (not a break). Confirm both in primary sources (ePrint, designers' statement).
- https://postquantum.com/security-pqc/mceliece-quasipolynomial-distinguisher/ #code-based Classic McEliece distinguisher is not a break (commentary). Find the ePrint paper.
- https://blog.cr.yp.to/20260630-risk.html #lattices Bernstein on lattice risks (June 2026).
- https://postquantum.com/security-pqc/luo-ml-kem-quantum-attack-analysis/ #lattices Analysis of a paper claiming ML-KEM is broken by a quantum attack. Check the claim against the paper.
- https://arxiv.org/pdf/2603.28846 #ecdlp Google Quantum AI resource estimates for breaking secp256k1 (Mar 2026). Estimates, not a break.

## 2026-12-04
- https://www.anthropic.com/news/joint-statement-post-quantum-cryptography #factoring-rsa #ecdlp Joint statement (2026-12-02) by Amazon, Anthropic, Apple, Cloudflare, Google, Microsoft, OpenAI and Oracle backing U.S. guidance to migrate to NIST PQC as soon as possible. Cloudflare's CEO said on X to assume RSA/ECC are affected, with details not yet public. Gauges raised to 50 by hand; rate as a strong signal, not a break, unless a primary technical source appears.
- https://github.com/anthropics/formal-math/tree/main/isp-hilbert-spaces #invariant-subspace Anthropic (2026-12-02): a bounded operator on l^2 with no non-trivial closed invariant subspace, i.e. a negative answer to the invariant subspace problem on Hilbert space; paper and Lean proof (Comparator, Lean kernel and nanoda). Not peer reviewed.
- https://github.com/carlostoledo1891/cert-machine #hadwiger Independent replay of openai/math Comparator challenges (2026-10-10): HadwigerCounterexample (family 157) CERTIFIED under Lean's kernel and nanoda. The same replay could not confirm family 102 (Unique Games): the Comparator step failed.
