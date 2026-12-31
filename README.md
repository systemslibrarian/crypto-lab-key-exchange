# crypto-lab-key-exchange

## What It Is

An interactive walk through five generations of key exchange: Diffie–Hellman (1976), ECDH (1985), X25519 (2006), ML-KEM (FIPS 203, 2024), and hybrid X25519+ML-KEM (2024). A prequel section runs Merkle puzzles (1978): key agreement from AES alone, with real work counters, and shows the protocol's quadratic limit. The prequel is not a sixth generation and the five-generation timeline remains unchanged. The point is that the generations are not five different problems — they are one problem ("agree on a shared secret over an open channel") addressed by several constructions. X25519 is a concrete elliptic-curve Diffie–Hellman function, ML-KEM derives a shared key and ciphertext from the recipient’s public key and fresh randomness, and the hybrid combines two secrets inside a protocol.

The Merkle section uses real single-block AES-128 from [`@noble/ciphers`](https://github.com/paulmillr/noble-ciphers). Its safe default is a clearly labelled lab modification: each puzzle has an independent public key prefix. The shared-zero-prefix form printed in Boneh–Shoup v0.6 §10.8 remains available only behind a **BROKEN** switch because one reusable `E(k, 0)` table solves every puzzle. Neither form is production cryptography.

Puzzle indices run from 1 through L, reserving zero for the check block. This
prevents identifying a shuffled puzzle just by comparing its index and check
ciphertexts. Bob reports first-match trials, the uniqueness audit, and both
follow-up AES decryptions separately. Eve's variance uses a sum of independent
puzzle-search costs. A cancelled, rebuilt, or replaced run cannot update the
current verdict, including when Worker is unavailable and work falls back to the
main thread.

The first three public-key generations rely on the hardness of the discrete-log problem in Z_p* or on an elliptic curve, which Shor's algorithm addresses in polynomial time on a sufficiently capable quantum computer. Fault tolerance controls errors. Q-Day for these exchanges would also require the capacity and speed to compromise real keys in practice. ML-KEM rests on the presumed hardness of Module-LWE over polynomial rings. [FIPS 203 §1](https://doi.org/10.6028/NIST.FIPS.203) describes it as currently believed to resist attacks by large-scale quantum computers. Hybrid key agreement combines two shared secrets to hedge the confidentiality of the handshake secret under the protocol’s security assumptions. The DH and ECDH primitives are implemented from scratch in TypeScript with deliberately tiny parameters so the math is visible; the discrete-log attack on Z_p* is real and runs in milliseconds. The ML-KEM step is **real ML-KEM-768 (FIPS 203)** from [`@noble/post-quantum`](https://github.com/paulmillr/noble-post-quantum) — standardized parameters, full Module-LWE, NTT, and compression. The live hybrid calculator uses a four-byte toy Diffie–Hellman value and a real ML-KEM secret as inputs to standalone labelled HKDF-SHA-256. The TLS group X25519MLKEM768 concatenates two 32-byte secrets in ML-KEM-first order and passes the result to the TLS key schedule. RFC 10024 §6 relies on the TLS transcript in its security analysis. The browser exercise does not establish an authenticated channel, certify a random generator, or provide constant-time execution or guaranteed memory erasure.

At the end of the page, the [Challenge](https://systemslibrarian.github.io/crypto-lab-key-exchange/#challenge) lets students write the attack on the short pairing code themselves in Python. They measure it twice: once with the commitment in the wrong order, and once in the correct order.

## Exhibits

1. **Merkle-puzzle prequel.** Build and shuffle independent AES puzzles, let Bob brute-force one, compare Alice's and Bob's 128-bit secrets byte for byte, then run Eve over the transcript alone. The three-row work meter places measured AES calls beside the derived `3L`, `(|K|+1)/2`, and `((L+1)/2)·((|K|+1)/2)` predictions.
2. **The one-table break.** The non-default textbook-form switch uses one shared reduced key space. A real `E(k, 0)` table solves every puzzle; switching back to independent prefixes makes the same table match zero puzzles in the evidence fixture.
3. **Five generations.** The existing tablist keeps DH, ECDH, X25519, ML-KEM, and hybrid as five generations with their mechanics, assumptions, sizes, migration pressure, and quantum status.
4. **DH, active interception, and device pairing.** Run toy Diffie–Hellman with a checked small prime, a base and whole-number exponents. Invalid inputs clear the arithmetic and withdraw the DH input from the hybrid display. See why both exponent towers meet at `g^(ab)`, recover a toy exponent, then compare the AES-GCM relay with a signed-share check that stops this substitution when Alice already trusts Bob’s Ed25519 verification key. A second comparison models a displayed short code: an honest exchange, Eve adapting a nonce after seeing the target code, and the same choice rejected by a prior commitment.
5. **ECDH.** Plot the full toy curve and step through scalar multiplication one point at a time before contrasting the toy curve with Curve25519. When public shares or the shared point coincide with one another or the generator, the plot shows concentric markers and lists the roles at that coordinate.
6. **ML-KEM and hybrid.** Run real ML-KEM-768, mutate its ciphertext, and combine its secret with the numeric DH result from the earlier teaching panel through HKDF.
7. **Compare, sizes, and dated history.** Put all five deployed generations on one screen, compare byte sizes, and follow the evidence-backed history now including Merkle's 1978 paper.
8. **Shor and Module-LWE.** Inspect classical order finding and the DFT of a window of residues. Shor’s quantum circuit instead transforms the exponent register and may need repeated samples. Then toggle Module-LWE noise and run the actual modular solver to see why the error term matters.
9. **Production and synthesis.** Connect the mechanisms to current deployments, then close with the three distinctions the lesson is designed to preserve.
10. **Challenge.** Write Eve's program for the short-code pairing in Python, run it against new devices in every game, and see how often both users accept. See the next section.

## Challenge: Relay the Short-Code Pairing in Python

The [Challenge panel](https://systemslibrarian.github.io/crypto-lab-key-exchange/#challenge) lets students write and run Python in the page. It has two exercises at advanced level. Alice's device and Bob's device exist only inside the page, and nothing goes over a network.

The program is Eve from section 3 of the page. She plays Bob to Alice's device and Alice to Bob's device. Both exercises have the same messages and the same win rule. Only the order of the answers is different:

1. **The commitment comes too late.** Alice's device shows its nonce as soon as it has a share, and takes the commitment after that. This is the wrong order.
2. **The commitment comes first.** Alice's device shows its nonce only when it already has the commitment, and Bob's device sends its commitment together with its share. This is the correct order, and here even the worked program almost always loses.

- **What the program receives:** `p`, `g`, Alice's share, and the answers of the two devices. It can send five messages: a share, a commitment and a nonce to Alice's device, and a share and a nonce to Bob's device. Each device takes each message once and in this order.
- **What it must return:** two whole numbers, the secret with Alice's device and the secret with Bob's device.
- **How a game is won:** both devices have all their messages, Eve's nonce fits her commitment, both screens show the same three digits, neither device has the real share of the other one, and both returned secrets are right. An honest relay therefore never wins.

Every game makes new secret exponents and two new nonces with 48 random bits. With short nonces, a program could take a commitment and try all nonces until one fits, and then the correct order would not help either. The page counts wins over 10 to 20 fresh games and shows the success rate with a 95% interval. An exception, a wrong return type, a message out of turn or a timeout stops the run as an error and is never counted as a win.

The code has three digits, so a nonce that is chosen without knowledge of both codes fits with a chance of 1 in 1,000. This gives the predictions:

| Program | Exercise 1 (too late) | Exercise 2 (first) |
| --- | --- | --- |
| Worked solution | wins every game, with 1,000 tried nonces on average | wins about 1 game in 1,000 |
| Starter (passes every message on) | wins none | wins none |
| Commitment made before the search | wins none: the nonce does not fit | wins none: the nonce does not fit |

The results are about this lab's pairing model with three digits and a prime of 26 bits, not about Bluetooth or another real protocol. The shares and secrets come from `src/engine.ts`, and the codes and commitments come from `src/pairing.ts`, the same code that the exhibits use. The rules of the games are in `src/challenge/pairing-relay.ts`. [RFC 6189](https://doi.org/10.17487/RFC6189), sections 4.4.1.1 and 7, explains the same idea for encrypted calls: with a commitment, the attacker has only one guess. Python runs in the browser with Pyodide, which is served from this site and is loaded only after the first run.

**Python kit.** The panel links to `key-exchange-python-kit.zip`, which plays the same games on your own computer. It needs Python 3.10 or newer and nothing else. Run only your own or trusted Python files. The native runner executes them with your local account’s permissions. Its source is in [`python/`](python/), with its own [README](python/README.md).

## When to Use It

- **Teaching the migration story** — show why "post-quantum" is not just a bigger key, it's a different mechanic.
- **Briefing engineers on hybrid** — compare the toy calculator with the X25519MLKEM768 input order and TLS key schedule.
- **Demonstrating why discrete log fails on tiny primes** — the "Break it" button actually recovers Alice's secret exponent, and the toy search records its trial count. The separate NIST comparison pairs modulus and subgroup sizes with comparable classical security strengths.
- **Reference: in production, use these** — ML-KEM (FIPS 203) for post-quantum key establishment, or a standard hybrid such as X25519MLKEM768 during migration. X25519 alone is a classical exchange to migrate away from; see Curve status below. Use a vetted library (BoringSSL, OpenSSL, liboqs, libsodium, BouncyCastle) — never roll your own.
- Do NOT use this demo's tiny p, g, or curve for anything — they exist so the brute-force discrete log can run in your browser. That is the entire point of choosing them.

## Live Demo

**[systemslibrarian.github.io/crypto-lab-key-exchange](https://systemslibrarian.github.io/crypto-lab-key-exchange/)**

The page is one long scrollable lesson with a numbered exhibit strip near the top that jumps to each section and to the Challenge. A **"New here?" banner** points a first-timer straight at the DH playground, and the engineer-facing production decision card is tucked behind a "for engineers" disclosure so a newcomer meets arithmetic before jargon. Inside: the Merkle-puzzle prequel and its live Alice/Bob/Eve work meter; the five-generation tablist; a live DH playground whose **"why do they match?" panel** renders the two exponent towers `(g^a)^b` and `(g^b)^a` collapsing to the same `g^(ab)` so the commutativity is *shown*, not asserted; a MitM playground that goes past the mismatched numbers — a **relay exhibit** where Eve's HKDF-derived AES-256-GCM key really decrypts Alice's ciphertext, optionally rewrites it, and re-encrypts it to Bob (whose decryption then succeeds with every tag verifying), plus a signed-key-share variant where a real Ed25519 verification fails and Alice aborts before sending, with a control verification over Bob's genuine share returning valid in the same run; ECDH with a plot of every point on the demo curve plus a **step-by-step scalar-multiplication walk** (`G → 2G → 3G → … → a·G`) that shows how repeated point addition computes the public point, with a prompt defining the reverse discrete-log question; a live ML-KEM-768 encapsulation and a changed-ciphertext comparison that illustrates implicit rejection without exposing a failure flag; the hybrid combine with **live provenance chips** showing which half came from which section; an all-five comparison table; sizes and history sections; a roster of real production deployments; interactive Shor classical order-finding backed by a **"Shor in three registers" visualization** (the real periodic `a^x mod N` and the real |DFT| of that window peaking at multiples of `1/r`, labelled as the classical stand-in for the quantum step); a Module-LWE panel where you can **flip the noise `e` on and off and run real Gaussian elimination** — the exact-equation solution equals the secret when the error is zero and differs for nonzero error, even when that solution still has small entries; a closing "remember three things" synthesis; and a references-and-glossary panel. When **Enable single-key shortcuts** is checked, `1`–`9` and `0` jump to the first ten strip entries and `?` opens the help. Clear the checkbox to turn off these keys. The exhibit links and the **Keyboard shortcuts** button still work. This browser remembers your choice when local storage is available. Every interactive section carries an explicit threat-model chip strip (what it protects against, what it does not) and a visible "toy parameters" warning.

## What Can Go Wrong

- **Unauthenticated Diffie–Hellman** is wide open to a man-in-the-middle; key agreement must be authenticated by signatures, certificates, or a PAKE. In this exhibit Alice already trusts Bob’s verification key and verifies his signature over his public share. Bob does not authenticate Alice. The arithmetic playground displays the raw DH secret. It also displays a scope warning when either public share is 1 or p−1, values that [RFC 7919 §5.1](https://www.rfc-editor.org/rfc/rfc7919.html#section-5.1) rejects in negotiated TLS FFDHE groups. Certificate-based TLS 1.3 authenticates the handshake transcript and derives traffic keys separately. See [RFC 9846 §4.5.2](https://www.rfc-editor.org/rfc/rfc9846.html#section-4.5.2) and [§7.1](https://www.rfc-editor.org/rfc/rfc9846.html#section-7.1).
- **A matching short code needs the whole pairing protocol.** In the numeric-comparison subpanel, Eve can force a match in a deliberately three-digit toy by selecting her nonce after seeing the other leg. A SHA-256 commitment to the public shares and nonce made before reveal rejects that late change. The fixed-nonce, non-cryptographic three-digit display is a teaching model, not Bluetooth or an estimate of its six-digit attack probability. [Bluetooth Core Specification v6.3 (5 May 2026), Security Manager §2.3.5.6.2](https://www.bluetooth.com/wp-content/uploads/Files/Specification/HTML/Core_v6.3/out/en/host/security-manager-specification.html) specifies the real P-256, fresh nonce, f4/g, commitment, six-digit confirmation, and abort sequence.
- **Weak or unvalidated group parameters** enable downgrade and precomputation attacks (e.g., Logjam against export-grade DH groups).
- **Reusing an ephemeral DH private key** puts every session that used that key at risk if it is later exposed. Generate a fresh key pair for each exchange and erase the ephemeral secret promptly ([NIST SP 800-56A Rev. 3 §5.6.3.3](https://doi.org/10.6028/NIST.SP.800-56Ar3)). Forward secrecy with respect to a separate long-term authentication key addresses later compromise of that authentication key after the completed session and its keying material have been erased ([RFC 9846 Appendix F.1](https://www.rfc-editor.org/rfc/rfc9846.html#appendix-F.1)).
- **Skipping point/parameter validation** invites small-subgroup and invalid-curve attacks that can leak the private key.
- **Harvest now, decrypt later.** An observer can record the ciphertext and public handshake from sessions whose keys rely on classical DH or ECDH alone. Future quantum hardware capable of breaking that exchange could put the recorded data at risk. This motivates hybrid migration for long-lived confidential data. See [NIST IR 8547 §3](https://doi.org/10.6028/NIST.IR.8547).

## Real-World Usage

- **X25519** is a widely used TLS 1.3 key-share group (RFC 9846 recommends supporting it) and is used in SSH.
- **The Signal Protocol** builds X3DH and the Double Ratchet on X25519.
- **WireGuard** uses X25519 in its Noise-based handshake.
- **ML-KEM** (FIPS 203) is NIST's standardized post-quantum KEM.
- **Hybrid X25519MLKEM768** is deployed in TLS 1.3 by Chrome and Cloudflare. Cloudflare’s [October 2022 beta](https://blog.cloudflare.com/post-quantum-for-all/) used a draft X25519+Kyber group on the visitor-facing connection and needed compatible clients. Its [September 2023 announcement](https://blog.cloudflare.com/post-quantum-to-origins/) describes the separate rollout from Cloudflare to origin servers.

## How to Run Locally

You need Node.js 22 (22.12 or later) or Node.js 24. `npm test` does not run on Node 20.

```bash
git clone https://github.com/systemslibrarian/crypto-lab-key-exchange
cd crypto-lab-key-exchange
npm install
npm run dev
```

## How to Teach From It

If you have **5 minutes** — the time it takes a manager to skim:
1. Production decision card (top of page) — "if I'm building today, use…"
2. The five-generation tablist — one screen, every mechanism named
3. The synthesis card near the bottom — "remember three things"

If you have **15 minutes** — a brown-bag walk-through:
1. Production decision card
2. Five-generation tablist (click each chip, read the mechanic and threat)
3. Merkle-puzzle prequel — build the independent form, run Bob and Eve, then flip on the visibly broken textbook form to see one table solve every puzzle
4. DH playground — change `a`, watch both ends agree, then read the "why do they match?" panel to see the exponents commute to `g^(ab)`
5. "Break it" — recover Alice's exponent and read the scaling table
6. MitM panel — see Alice and Bob end with mismatched secrets, then hit **Relay it** and watch Eve decrypt the actual message and re-encrypt it to Bob; hit **Require Bob’s signed share** to watch an Ed25519 check stop the identical attack
7. KEM section — note the *shape* change vs DH
8. Hybrid combine — run it once and expand "How does this differ from the TLS hybrid group?"
9. Synthesis card

If you have **30 minutes** — a class or onboarding session:
1. Full top-to-bottom in nav order
2. Pause on ECDH for the point plot, the "walk a·G one hop at a time" animation, and the Curve25519 contrast table
3. Pause on Shor for the order-finding cycle, the classical periodicity and spectrum plots, and the resource estimates
4. Pause on Module-LWE for the `b = A·s + e` matrix layout, then flip the noise off/on and compare the public vectors. The three-equation example uses scalars modulo 11. [FIPS 203 §§3 and 5 and Table 2](https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.203.pdf#page=22) describe the polynomial matrix and the full KEM
5. End on References & glossary — every claim has a stable link

## Validation contract

What is tested, what is intentionally not tested, and how to run each:

| Test | Command | What it covers |
| --- | --- | --- |
| Engine unit tests | `npm test` | `modPow`, `modInverse`, `diffieHellman`, `discreteLogAttack`, `isOnCurve`, `ecAdd`, `ecMul` (incl. agreement with iterated addition and `n·G = ∞`), `ecdh` agreement for every scalar pair on the demo curve, `pointToString`; **real ML-KEM-768** FIPS 203 sizes (1184/1088/32), encapsulate↔decapsulate round-trip, implicit rejection of a flipped-bit ciphertext and of the wrong decapsulation key; `hybridCombine` determinism, fixed-width DH encoding, and the full `hybridHandshake` (real X25519 + real ML-KEM-768) both-ends-agree check; and the `mitmRelay` exhibit — Eve's real AES-GCM decrypt of Alice's ciphertext, her relay landing in Bob's plaintext, Bob's real tag failure on Alice's own ciphertext, and the signed-key-share variant aborting before anything is sent (with the honest no-attacker control still going through). The separate pairing-model tests check honest codes, adaptive substitution, failed commitment, and independently recompute SHA-256. Deterministic except for fresh keygen/encapsulation randomness (asserted on properties, not fixed bytes). |
| Merkle puzzle + AES unit tests | `npm test` | The FIPS 197-upd1 Appendix B AES-128 block, all four blocks from NIST SP 800-38A F.1.1, 100 Alice/Bob agreements, transcript-only Eve input, the 1,024/1,024 textbook table break, the salted-table negative control, ambiguity restart, cap/cancel paths, exact counters, and a repeated Eve mean checked against variance-derived tolerance. |
| Browser smoke | `npm run smoke` | Playwright/Chromium on three viewports (desktop 1280, iPhone 12, narrow 360×740). Exercises every interactive control end-to-end, the URL-hash deep-links, the keyboard shortcuts, the copy-to-clipboard chips, the EC curve plot, the MitM panel, the Shor cycle, and the Module-LWE matrices. Also pins the sourced figures corrected on 15 November 2026 — the finite-field parameter pairs and their 80-bit and 112-bit comparable strengths (SP 800-57 Part 1 Rev. 5, Table 2), ≈ 6 190 logical qubits for RSA-2048 (3n + 0.002·n·lg n, Gidney & Ekerå 2019), the demo curve's 18 affine points + ∞, the 2,272-byte ML-KEM contribution to the two key shares, `mlkem_secret ‖ x25519_secret` and its RFC 10024 § 4.3 citation, the RFC 9846 § 9.1 MUST/SHOULD split, ML-KEM's July 2022 selection, and the Cloudflare (2022) and AWS KMS (April 2025) deployment dates — so reverting any of them fails the run. Asserts no console errors and no horizontal overflow. |
| Browser exhibit + WCAG suite | `npm run test:a11y` | The Playwright suite in `e2e/`: the WCAG A/AA gate at desktop, 380px, and 320px with Merkle and MitM results rendered; computed MitM outcomes; and `claims.spec.ts`, created for this extension, which independently recomputes every displayed Merkle work claim, reads both secrets, inspects the real worker payload, checks retirement/no-op behaviour, and reaches the §4.1d recovery fixture. It also cross-checks eight random noble AES blocks against WebCrypto AES-CBC's zero-IV first block. |
| Challenge unit tests | `npm run test:unit` | 12 Vitest tests of the two pairing games: the fixture that other tools calculated, the order in which each value is shown, every part of the win rule on its own, new values in every game, refused values, and the chance of 1 in 1,000 over 20,000 games. The same command runs the 61 Node tests in `scripts/` first. |
| Python kit tests | `npm run test:python` | 21 tests of the kit in `python/`, against the same fixture. `npm test` runs these tests and then `npm run test:unit`. |
| Challenge mistakes | `npm run test:challenge-mutations` | 58 deliberate mistakes in the rules of the game. Each must change the build and fail the test that is named for it. The result is saved in `mutation-evidence-challenge.json`. |
| Challenge in the browser | `npm run test:a11y` | `e2e/challenge.spec.ts` runs the starters, the solutions and the controls in the page and checks errors, links, the kit and accessibility. The WCAG gate also scans a finished and a stopped Challenge. |
| Merkle review regressions | `npm test` | Exhaustive index/check separation, enumeration of independent search-cost distributions, and instrumented AES-call accounting. Mutation-report fixtures reject zero tests, browser crashes, setup failures, timeouts, signals, skips, retries, and unrelated assertions. |
| Merkle verdict mutations | `npm run test:mutations` | Ten concrete patches in `mutations/ledger.json`; requires a clean committed tree. Each must compile, move the JavaScript bundle hash, and fail an assertion in its exact owning test, with a green control and `--retries=0`. Restoration rebuilds the original bundle and reruns the green owning test even when the mutant fails unexpectedly. Both CI and deployment enforce this gate. |
| Accessibility audit | `npm run axe` | axe-core WCAG 2.1 A/AA against six configurations (3 viewport widths × 2 themes). Currently zero violations. |
| Local build, unit, smoke, and axe checks | `npm run verify` | Builds and tests, then runs smoke and axe against a preview server you start on port 4659. The hosted gate also runs the Playwright exhibit suite and the mutation suite. |

For the local `verify` sequence, run `npm ci`, `npx playwright install chromium`, and `npm run build` first. In one terminal, start `npm run preview -- --port 4659 --strictPort` and leave it running while you run `npm run verify` in a second terminal. Stop that preview before a separate `npm run test:a11y` so Playwright can start its own preview. The published lesson runs client-side without API keys.

What is **not** tested, by design:
- The visual appearance of the EC curve plot (only the count of finite points and the highlight classification is asserted).
- The exact text of every long-form explanation — that would freeze the prose against intentional editing.
- Real-network behaviour. The page is fully static and client-side.

The ML-KEM panel runs ML-KEM-768 from `@noble/post-quantum`. Each run creates a fresh Alice key pair before encapsulation. Encapsulation produces both the shared key and the ciphertext. FIPS 203 requires approved randomness for key generation and encapsulation. The browser display exposes its generated shared keys for teaching. Open **Full ML-KEM result bytes** to inspect or manually copy the complete values. FIPS 203 §1 describes resistance to large-scale quantum attacks as a current belief. The classroom check demonstrates agreement. A deployment needs appropriate key storage and erasure. FIPS 203 §§7.2–7.3 specify checks on the encapsulation key, decapsulation key and ciphertext before use. For example, a ciphertext is length-checked on every decapsulation, while a checked decapsulation key may be used more than once. Implicit rejection is a separate operation on the checked inputs. FIPS 203 Algorithm 17 encrypts internal randomness, from which both parties derive the shared key using the encapsulation-key hash. The visible hybrid panel passes the numeric DH result from section 2 and the current matching ML-KEM result to `hybridCombine`. Starting a new encapsulation clears the previous output. The combiner waits for the new KEM run to produce matching secrets. Its HKDF input starts with the ML-KEM secret, followed by the encoded teaching DH value. A separate tested `hybridHandshake` helper performs an X25519 exchange using locally generated shares. Both helpers apply a classroom HKDF label. In TLS, the concatenated secrets feed the TLS key schedule and its separate transcript binding. [RFC 10024 §§4.1–4.3](https://www.rfc-editor.org/rfc/rfc10024.html#section-4.1) specifies the order per group, the encapsulation-key and ciphertext-length checks, and rejection of all-zero X25519 output.

[RFC 10024 §5](https://www.rfc-editor.org/rfc/rfc10024.html#section-5) explains the group-specific shared-secret order for the FIPS-approved derivation it describes. The first secret comes from a scheme with a certified implementation. ML-KEM comes first for X25519MLKEM768, and ECDHE comes first for the two SecP hybrid groups. Follow the negotiated group's specified order. FIPS 203 defines three ML-KEM parameter sets. X25519MLKEM768 specifies ML-KEM-768, which targets NIST security category 3.

CI runs `build + test + smoke + axe` on every push to `main` and on every PR (`.github/workflows/ci.yml`). The deploy workflow (`.github/workflows/deploy.yml`) only fires on push to `main`.

## Curve status · Dec 2026

Reviewed **31 December 2026**. **OFFICIAL ACTION:** on 30 December 2026, ODNI, ONCD, NSA, CISA and NIST asked organizations to move quickly from prime-field elliptic curves other than P-384 and P-521 to post-quantum cryptography. X25519 is not named, but Curve25519 is a curve of that kind. NIST now lists elliptic curves smaller than 384 bits as deprecated, and disallowed after 2027 for new key establishment. Its tables do not list X25519 or hybrid key exchange by name. X25519 on its own also gives no protection against a future quantum computer. For new designs, plan for ML-KEM, alone or in a standard hybrid. [Joint statement](https://www.nist.gov/news-events/news/2026/12/usg-follow-joint-statement-post-quantum-cryptography) · [NIST transitions](https://csrc.nist.gov/projects/crypto-transitions) · [dated notice and sources](https://github.com/systemslibrarian/crypto-lab/blob/main/docs/curve-status-2026-12.md)

## Further reading

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **Original Diffie-Hellman paper.** W. Diffie, M. E. Hellman. New directions in cryptography. IEEE Transactions on Information Theory 22(6), 1976, pp. 644-654. [doi:10.1109/tit.1976.1055638](https://doi.org/10.1109/tit.1976.1055638). Sets out the problem that every generation on this page answers, agreeing on keys without a secure channel to distribute them, and suggests how new kinds of cryptographic systems can solve it; the Live Diffie–Hellman panel runs the 1976 exchange with toy numbers.
- **Quadratic limit of Merkle puzzles.** B. Barak, M. Mahmoody-Ghidary. Merkle Puzzles Are Optimal: An O(n²)-Query Attack on Any Key Exchange from a Random Oracle. Advances in Cryptology (CRYPTO 2009), 2009, pp. 374-390. [doi:10.1007/978-3-642-03356-8_22](https://doi.org/10.1007/978-3-642-03356-8_22). Gives an eavesdropper that breaks any key exchange built only from a random oracle with O(n²) oracle queries when the honest parties make n, so the quadratic gap that Eve's work meter measures in the Merkle-puzzle section is the most such a scheme can give, as that section's real-scale card says.
- **Short authenticated strings.** S. Vaudenay. Secure Communications over Insecure Channels Based on Short Authenticated Strings. Advances in Cryptology (CRYPTO 2005), 2005, pp. 309-326. [doi:10.1007/11535218_19](https://doi.org/10.1007/11535218_19). Shows how two peers can authenticate their public keys over an insecure channel by checking only a short string over an authenticated channel, with Bluetooth pairing among its uses: the setting of the short-code pairing panel and of the Challenge, where Eve relays the pairing and the order of the commitment decides whether she can win.
- **X25519 and X448.** A. Langley, M. Hamburg, S. Turner. Elliptic Curves for Security. RFC 7748, RFC Editor, 2016. [doi:10.17487/RFC7748](https://doi.org/10.17487/RFC7748). The function and interoperability reference for the curve-based key-agreement examples.
- **Shor's algorithm.** P. W. Shor. Polynomial-Time Algorithms for Prime Factorization and Discrete Logarithms on a Quantum Computer. SIAM Journal on Computing 26(5), 1997, pp. 1484-1509. [doi:10.1137/s0097539795293172](https://doi.org/10.1137/s0097539795293172). Gives efficient randomized algorithms for factoring and for discrete logarithms on a quantum computer: the threat to the discrete-log generations that the Shor section models with classical order finding, following §5 of this paper.
- **Cost of Shor's algorithm at 2048 bits.** C. Gidney, M. Ekerå. How to factor 2048 bit RSA integers in 8 hours using 20 million noisy qubits. Quantum 5, 2021, p. 433. [doi:10.22331/q-2021-04-15-433](https://doi.org/10.22331/q-2021-04-15-433). Estimates what factoring and finite-field discrete logarithms would cost on a noisy superconducting qubit grid, counting repeated attempts and layout: the source of the RSA-2048 and 2048-bit Diffie–Hellman rows in the Shor section's resource table.
- **ML-KEM standard.** National Institute of Standards and Technology (US). Module-lattice-based key-encapsulation mechanism standard. FIPS 203, National Institute of Standards and Technology (U.S.), 2024. [doi:10.6028/NIST.FIPS.203](https://doi.org/10.6028/NIST.FIPS.203). The defining standard for the ML-KEM example.
- **Hybrid key agreement in TLS.** K. Kwiatkowski, P. Kampanakis, B. E. Westerbaan, D. Stebila. Post-Quantum Traditional (PQ/T) Hybrid Key Agreement Mechanisms for TLS 1.3. RFC 10024, 2026. [doi:10.17487/RFC10024](https://doi.org/10.17487/RFC10024). The published protocol reference for the hybrid key-agreement comparison.

<!-- END GENERATED FURTHER READING -->

## Related demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [Curve Lens](https://systemslibrarian.github.io/crypto-lab-curve-lens/)
- [Hybrid Wire](https://systemslibrarian.github.io/crypto-lab-hybrid-wire/)
- [PQ TLS Handshake](https://systemslibrarian.github.io/crypto-lab-pq-tls-handshake/)
- [X3DH Wire](https://systemslibrarian.github.io/crypto-lab-x3dh-wire/)
- [Noise Pipe](https://systemslibrarian.github.io/crypto-lab-noise-pipe/)
- [Agreeing in Public](https://systemslibrarian.github.io/crypto-lab-agreeing-in-public/)

<!-- END GENERATED RELATED DEMOS -->

The page and these two lists share `src/reading.json` and `src/related.json`. Run `npm run reading:write` in the application directory after editing either; the build runs `npm run reading:check`. [The verification record](docs/doi-verification.json) records bibliographic metadata and editions. Existing cryptographic code and dated research claims are unchanged.

---

*Part of the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*
