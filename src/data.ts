// data.ts — narrative corpus for the key-exchange evolution demo.
//
// Five generations connect by a single thread: "agree on a shared secret
// over an open channel." Each row records what mechanic the generation
// introduced, what hard problem its security depended on, what key size
// was typical, what drove the move to the next generation, and how the
// arrival of a large quantum computer changes the picture.

export interface Generation {
	id: string;
	year: number;
	name: string;
	mechanic: string;
	hardProblem: string;
	keySize: string;
	drove: string;
	threat: string;
	usesPqKem: boolean;
}

export const GENERATIONS: Generation[] = [
	{
		id: 'dh',
		year: 1976,
		name: 'Diffie–Hellman',
		mechanic:
			'Both sides raise a public base g in the multiplicative group modulo p to a private exponent. They exchange the resulting public values and raise the received value to their own exponent. Both obtain the same shared value.',
		hardProblem:
			'The discrete logarithm of g^a mod p to base g determines a modulo the order of g. Classical hardness depends on the modulus, the order of g, and the secret-exponent range.',
		keySize: 'RFC 7919 defines TLS FFDHE groups with 2,048-, 3,072-, 4,096-, 6,144-, and 8,192-bit prime moduli. This demo uses a tiny prime.',
		drove:
			'Beautiful but heavy: arithmetic on multi-thousand-bit numbers is expensive, and index-calculus attacks chip away at the security margin every few years.',
		threat:
			'Broken by Shor’s algorithm on a large fault-tolerant quantum computer — the discrete-log problem in Z_p* falls in polynomial time.',
		usesPqKem: false,
	},
	{
		id: 'ecdh',
		year: 1985,
		name: 'ECDH (Elliptic-curve Diffie–Hellman)',
		mechanic:
			'Replace Z_p* with the additive group of points on an elliptic curve. Each side scales the other side’s public point to obtain a shared value. The group defines the shared value’s encoding, and the surrounding protocol defines how keys are derived from it.',
		hardProblem:
			'Elliptic-curve discrete logarithm (ECDLP): given P and k·P on a curve, find k. No sub-exponential algorithm is known classically.',
		keySize:
			'NIST’s 128-bit classical strength comparison pairs 256-bit elliptic-curve parameters with a 3072-bit finite-field modulus and 256-bit subgroup. Encoded share lengths depend on the protocol.',
		drove:
			'Mobile and embedded devices needed shorter keys and faster handshakes. ECC made TLS with forward secrecy practical on phones.',
		threat:
			'Also broken by Shor — the elliptic-curve discrete-log problem falls in the same polynomial-time framework.',
		usesPqKem: false,
	},
	{
		id: 'x25519',
		year: 2006,
		name: 'X25519',
		mechanic:
			'X25519 performs scalar multiplication on Curve25519. Its ladder uses the same sequence of field operations for every secret scalar. Actual timing and leakage depend on the implementation.',
		hardProblem:
			'ECDLP on Curve25519, whose published design explains the criteria used to choose its parameters.',
		keySize: '32-byte public keys and shared secrets. X25519 fixes the curve and encoding. TLS 1.3 can negotiate X25519 as a named group (RFC 9846 §4.3.7).',
		drove:
			'Curve25519 was published in 2006 with an explicit parameter rationale. The later Dual_EC_DRBG controversy renewed attention to how cryptographic parameters are chosen. TLS 1.3 names no default group: RFC 9846 § 9.1 requires support for secp256r1 (NIST P-256) and says implementations SHOULD support X25519.',
		threat:
			'Still ECDLP under the hood; still broken by Shor on a large quantum computer.',
		usesPqKem: false,
	},
	{
		id: 'mlkem',
		year: 2024,
		name: 'ML-KEM (FIPS 203, derived from Kyber)',
		mechanic:
			'Not Diffie–Hellman at all. A Key Encapsulation Mechanism: Bob encapsulates to Alice’s public key and derives a ciphertext and a shared secret. Alice decapsulates the ciphertext with her secret key. Different shape, same end state — both parties hold the same key.',
		hardProblem:
			'Module Learning-With-Errors (Module-LWE) over polynomial rings. Conjectured hard for both classical and quantum adversaries.',
		keySize: 'Encapsulation key / ciphertext sizes: ML-KEM-512, 800 / 768 bytes; ML-KEM-768, 1184 / 1088 bytes; ML-KEM-1024, 1568 / 1568 bytes. Source: FIPS 203, Table 3.',
		drove:
			'Harvest now, decrypt later. If an observer records the public handshake and ciphertext from a session whose keys rely only on X25519, a future quantum computer capable of breaking that exchange could put the data at risk. NIST selected Kyber in July 2022 and published its standardized derivative as ML-KEM in FIPS 203 in August 2024.',
		threat:
			'No known quantum attack is practical against ML-KEM’s parameter sets. Asymptotically, a November 2026 paper gives quasi-polynomial quantum algorithms for search Module-LWE as the ring degree grows far past ML-KEM’s n = 256, a reminder that the ring’s algebraic structure is attack surface. Confidence comes from sustained cryptanalysis rather than a reduction to a single proven-hard problem.',
		usesPqKem: true,
	},
	{
		id: 'hybrid',
		year: 2024,
		name: 'Hybrid X25519+ML-KEM',
		mechanic:
			'In TLS X25519MLKEM768, concatenate the 32-byte ML-KEM secret and the 32-byte X25519 secret, in that order. TLS uses the result as input to its transcript-bound key schedule.',
		hardProblem:
			'The TLS design aims to preserve confidentiality of the negotiated secret if one component remains secure under the protocol’s assumptions. Peer authentication is a separate property.',
		keySize: '1,216-byte client share and 1,120-byte server share for X25519MLKEM768, excluding TLS framing.',
		drove:
			'Belt-and-braces migration. ML-KEM is young; X25519 has decades of cryptanalysis. Hybrid hedges against an unknown weakness in either while you transition.',
		threat:
			'An attacker with a sufficiently capable quantum computer could break X25519. The confidentiality hedge then depends on ML-KEM and the TLS construction.',
		usesPqKem: true,
	},
];

export interface SizeEntry {
	id: string;
	label: string;
	bytes: number;
	note: string;
}

// Sizes of selected public values. For the hybrid, the chart shows the
// TLS client share and gives the different server length in the note.
export const SIZES: SizeEntry[] = [
	{ id: 'dh', label: 'DH (2048-bit)', bytes: 256, note: 'p ≈ 2^2048; one big number per side.' },
	{ id: 'ecdh', label: 'ECDH (P-256)', bytes: 65, note: 'TLS 1.3 uncompressed point: one prefix byte and two 32-byte coordinates. SEC 1 compressed form is 33 bytes.' },
	{ id: 'x25519', label: 'X25519', bytes: 32, note: 'Hard-coded Curve25519, 32-byte u-coordinate.' },
	{ id: 'mlkem', label: 'ML-KEM-768', bytes: 1184, note: 'Middle FIPS 203 parameter set; ciphertext is 1088 bytes.' },
	{ id: 'hybrid', label: 'X25519MLKEM768 client share', bytes: 1216, note: '1,184-byte encapsulation key + 32-byte X25519 share. The server sends a 1,088-byte ciphertext + 32-byte X25519 share = 1,120 bytes. TLS framing is excluded.' },
];

export interface HistoryEvent {
	year: number;
	title: string;
	body: string;
	kind: 'invention' | 'attack' | 'standard' | 'deployment';
	source?: { label: string; url: string };
}

// The dated spine of the migration story. Every entry is something a
// reader can look up and verify; no folk history.
export const HISTORY: HistoryEvent[] = [
	{
		year: 1976,
		kind: 'invention',
		title: 'Diffie–Hellman key exchange',
		body: 'Whitfield Diffie and Martin Hellman publish "New Directions in Cryptography" — the first public-key protocol for agreeing a shared secret over an open channel.',
	},
	{
		year: 1978,
		kind: 'invention',
		title: 'Merkle puzzles',
		body: 'Ralph Merkle, "Secure Communications over Insecure Channels", Communications of the ACM 21(4), April 1978 — key agreement from a symmetric cipher alone, with only a quadratic work gap.',
	},
	{
		year: 1985,
		kind: 'invention',
		title: 'Elliptic-curve cryptography proposed',
		body: 'Independently, Neal Koblitz and Victor Miller propose using the group of points on an elliptic curve over a finite field as the setting for discrete-log cryptography.',
	},
	{
		year: 1994,
		kind: 'attack',
		title: 'Shor’s algorithm',
		body: 'Peter Shor publishes a polynomial-time quantum algorithm for integer factorisation and discrete logarithms — invalidating DH, ECDH, RSA, and DSA on a sufficiently large quantum computer.',
	},
	{
		year: 2006,
		kind: 'invention',
		title: 'Curve25519',
		body: 'Daniel J. Bernstein publishes Curve25519 with explicit parameters and a ladder that supports efficient, side-channel-resistant implementations.',
	},
	{
		year: 2013,
		kind: 'attack',
		title: 'NIST advises against Dual_EC_DRBG',
		body: 'In 2013, reporting on leaked documents renewed concern about a potential backdoor in the published Dual_EC_DRBG parameters. NIST advised against using the generator and removed it from SP 800-90A in the 2015 revision.',
	},
	{
		year: 2015,
		kind: 'invention',
		title: 'Experimental post-quantum TLS 1.2',
		body: 'Bos, Costello, Naehrig and Stebila report an OpenSSL prototype with ring-LWE and hybrid ECDH plus ring-LWE cipher suites. This was a TLS 1.2 research experiment. The later TLS 1.3 hybrid groups have their own wire format in RFC 10024.',
		source: { label: 'Bos et al., 2015, § V-B', url: 'https://www.ieee-security.org/TC/SP2015/papers-archived/6949a553.pdf' },
	},
	{
		year: 2016,
		kind: 'standard',
		title: 'NIST PQC standardisation begins',
		body: 'NIST opens a multi-year competition to standardise post-quantum public-key cryptography. Kyber (later ML-KEM) is a lattice-based KEM submission.',
	},
	{
		year: 2018,
		kind: 'standard',
		title: 'TLS 1.3 (RFC 8446)',
		body: 'TLS 1.3 recommends support for X25519 and uses fresh (EC)DHE shares for certificate-based key exchange. The pre-shared-key-only mode omits a fresh share, and 0-RTT data lacks forward secrecy. Later post-quantum hybrid groups extend the key-share design.',
	},
	{
		year: 2022,
		kind: 'attack',
		title: 'SIKE broken',
		body: 'Castryck and Decru break SIKE — an isogeny-based KEM that was a NIST third-round alternate and then a fourth-round candidate, never a finalist — on a laptop in hours. A reminder that "post-quantum candidate" is not "post-quantum proven."',
	},
	{
		year: 2024,
		kind: 'standard',
		title: 'FIPS 203 (ML-KEM)',
		body: 'NIST publishes FIPS 203, defining ML-KEM based on CRYSTALS-Kyber. Earlier deployments included Cloudflare’s visitor-facing TLS beta in 2022, Signal PQXDH in 2023, and Apple iMessage PQ3 in February 2024. Chrome 131 switched its TLS hybrid from draft Kyber to standardized ML-KEM in 2024. AWS KMS announced support for the standardized hybrid at eligible endpoints in April 2025.',
	},
];

export interface Deployment {
	name: string;
	year: number;
	what: string;
	url: string;
}

export const DEPLOYMENTS: Deployment[] = [
	{
		name: 'Cloudflare',
		year: 2022,
		what: 'In October 2022, Cloudflare enabled draft X25519+Kyber by default as a beta for visitor-to-Cloudflare TLS 1.3. Negotiation required a compatible client. In September 2023, Cloudflare announced a separate rollout for outbound connections to compatible origin servers.',
		url: 'https://blog.cloudflare.com/post-quantum-to-origins/',
	},
	{
		name: 'Google Chrome',
		year: 2024,
		what: 'Chrome 124 enabled the draft Kyber hybrid by default on desktop. Chrome 131 switched desktop TLS to the X25519MLKEM768 group for handshakes with compatible servers.',
		url: 'https://storage.googleapis.com/support-kms-prod/iyjek7IwHxgoOFAUNsErTMqBfhKrbd1STuVR#page=14',
	},
	{
		name: 'Apple iMessage',
		year: 2024,
		what: 'Apple’s launch description of PQ3 pairs P-256 ECDH with Kyber-1024 for initial key establishment. Each message gets a new key, and a separate periodic Kyber-768 ratchet adds fresh post-quantum key material for recovery after compromise. PQ3 is a messaging protocol with its own key schedule.',
		url: 'https://security.apple.com/blog/imessage-pq3/',
	},
	{
		name: 'Signal',
		year: 2023,
		what: 'PQXDH: extends the X3DH key-agreement protocol with a post-quantum KEM round — Revision 3 pairs curve25519 (X25519) with CRYSTALS-Kyber-1024 in its worked example — against harvest-now-decrypt-later.',
		url: 'https://signal.org/docs/specifications/pqxdh/',
	},
	{
		name: 'AWS KMS',
		year: 2025,
		what: 'On 7 April 2025, AWS announced hybrid ML-KEM support for KMS, ACM, and Secrets Manager at non-FIPS endpoints in the standard AWS partition. Clients needed compatible TLS support to negotiate the hybrid group.',
		url: 'https://aws.amazon.com/blogs/security/ml-kem-post-quantum-tls-now-supported-in-aws-kms-acm-and-secrets-manager/',
	},
];

export interface Reference {
	authors: string;
	year: number;
	title: string;
	venue: string;
	url: string;
}

export const REFERENCES: Reference[] = [
	{
		authors: 'W. Diffie, M. Hellman',
		year: 1976,
		title: 'New Directions in Cryptography',
		venue: 'IEEE Trans. Inf. Theory 22(6)',
		url: 'https://ee.stanford.edu/~hellman/publications/24.pdf',
	},
	{
		authors: 'N. Koblitz',
		year: 1987,
		title: 'Elliptic curve cryptosystems',
		venue: 'Mathematics of Computation 48',
		url: 'https://www.ams.org/journals/mcom/1987-48-177/S0025-5718-1987-0866109-5/',
	},
	{
		authors: 'V. S. Miller',
		year: 1985,
		title: 'Use of Elliptic Curves in Cryptography',
		venue: 'CRYPTO ’85',
		url: 'https://link.springer.com/chapter/10.1007/3-540-39799-X_31',
	},
	{
		authors: 'P. Shor',
		year: 1994,
		title: 'Algorithms for quantum computation: discrete logarithms and factoring',
		venue: 'FOCS 1994',
		url: 'https://ieeexplore.ieee.org/document/365700',
	},
	{
		authors: 'D. J. Bernstein',
		year: 2006,
		title: 'Curve25519: New Diffie-Hellman Speed Records',
		venue: 'PKC 2006',
		url: 'https://cr.yp.to/ecdh/curve25519-20060209.pdf',
	},
	{
		authors: 'NIST',
		year: 2015,
		title: 'SP 800-90A Rev. 1 removes Dual_EC_DRBG',
		venue: 'Computer Security Resource Center',
		url: 'https://csrc.nist.gov/news/2015/nist-computer-security-released-the-nist-sp-800-90',
	},
	{
		authors: 'NIST',
		year: 2024,
		title: 'FIPS 203 — Module-Lattice-Based Key-Encapsulation Mechanism Standard',
		venue: 'NIST',
		url: 'https://csrc.nist.gov/pubs/fips/203/final',
	},
	{
		authors: 'Anthropic',
		year: 2026,
		title: 'Galactic quasi-polynomial quantum algorithms for integral and module lattices',
		venue: 'Research paper, November 2026 (anthropics/formal-math)',
		url: 'https://github.com/anthropics/formal-math/blob/487d55985d80f85f6b749248c513ec43eae38336/lattices/papers/01-quasi-polynomial-quantum-algorithms.pdf',
	},
	{
		authors: 'NIST',
		year: 2026,
		title: 'Transition to Post-Quantum Cryptography Standards',
		venue: 'NIST IR 8547 §3',
		url: 'https://doi.org/10.6028/NIST.IR.8547',
	},
	{
		authors: 'D. Stebila, S. Fluhrer, S. Gueron',
		year: 2026,
		title: 'Hybrid Key Exchange in TLS 1.3',
		venue: 'RFC 9954 (July 2026, Informational)',
		url: 'https://www.rfc-editor.org/rfc/rfc9954.html',
	},
	{
		authors: 'K. Kwiatkowski, P. Kampanakis, B. E. Westerbaan, D. Stebila',
		year: 2026,
		title: 'Post-Quantum Traditional (PQ/T) Hybrid Key Agreement Mechanisms for TLS 1.3',
		venue: 'RFC 10024 (August 2026)',
		url: 'https://www.rfc-editor.org/rfc/rfc10024.html',
	},
	{
		authors: 'W. Castryck, T. Decru',
		year: 2022,
		title: 'An efficient key recovery attack on SIDH',
		venue: 'EUROCRYPT 2023',
		url: 'https://eprint.iacr.org/2022/975',
	},
];

export interface GlossaryEntry {
	term: string;
	def: string;
}

export const GLOSSARY: GlossaryEntry[] = [
	{
		term: 'KEM',
		def: 'Key Encapsulation Mechanism. Using Alice’s encapsulation key, Bob derives a shared secret and a ciphertext. Alice uses her decapsulation key and the ciphertext to derive the same shared secret on an honest run.',
	},
	{
		term: 'DH / ECDH',
		def: 'Diffie–Hellman. Both sides exponentiate a public generator to a private exponent in a group; they swap public values and re-exponentiate to a shared secret. ECDH is the same protocol in the elliptic-curve point group.',
	},
	{
		term: 'ECDLP',
		def: 'Elliptic-Curve Discrete Logarithm Problem. Given points P and k·P on a curve, recover k. Elliptic-curve Diffie–Hellman uses the related shared-point problem. Security assumptions depend on the construction and the chosen group.',
	},
	{
		term: 'Module-LWE',
		def: 'Module Learning-With-Errors. ML-KEM’s underlying hard problem: distinguish (A, A·s + e) from uniformly random, where s and e are short vectors over a polynomial ring. No known practical quantum attack at ML-KEM’s parameter sets; quasi-polynomial quantum algorithms (November 2026) apply only as the ring degree grows far beyond them.',
	},
	{
		term: 'Hybrid',
		def: 'Combine a classical and a post-quantum secret. Any guarantee that one secure component preserves confidentiality depends on the exact combiner and protocol.',
	},
	{
		term: 'Harvest-now-decrypt-later',
		def: 'An observer records ciphertext and the public handshake for possible future decryption if a quantum computer can break the key establishment that protects the session. The risk motivates migration for long-lived confidential data.',
	},
	{
		term: 'IND-CCA2',
		def: 'Indistinguishability under adaptive chosen-ciphertext attack — the strongest standard KEM security notion. Required by TLS-style protocols where the same key may decrypt many adversarially-chosen ciphertexts.',
	},
	{
		term: 'FIPS 203',
		def: 'NIST’s Federal Information Processing Standard for ML-KEM, published August 2024. The first standardised post-quantum KEM.',
	},
];

export interface KeyMoment {
	title: string;
	body: string;
	year?: number;
}

export const WHY_IT_MATTERS: KeyMoment[] = [
	{
		title: 'The math kept moving, the *idea* did not',
		body: 'Finite-field DH and elliptic-curve DH share the same agreement idea. X25519 is a concrete way to perform elliptic-curve DH using Curve25519. Its input encoding and implementation requirements matter separately from the hardness of the underlying problem. ML-KEM uses encapsulation instead.',
	},
	{
		title: 'Shor invalidates three generations in one move',
		year: 1994,
		body: 'Peter Shor’s algorithm doesn’t care whether the group is Z_p*, a NIST curve, or Curve25519 — discrete logarithms in any abelian group fall in polynomial time on a sufficiently capable quantum computer. Fault tolerance controls errors. Q-Day for a given group also requires enough capacity and speed to compromise real keys in practice.',
	},
	{
		title: 'Harvest now, decrypt later',
		body: 'A nation-state can record TLS handshakes today and decrypt them once it has the quantum hardware. That timeline is the entire reason ML-KEM is being deployed before the threat fully materialises.',
	},
	{
		title: 'Hybrid is the bridge, not the destination',
		year: 2024,
		body: 'Production is hybrid today — but not all the same hybrid. Cloudflare, Chrome, and AWS KMS negotiate the TLS group X25519MLKEM768; Apple iMessage PQ3 pairs P-256 with Kyber-1024, and Signal’s PQXDH pairs X25519 with Kyber-1024. Different pairings, one bet: if ML-KEM is later weakened, the classical half still protects against classical adversaries; if a sufficiently large, fault-tolerant quantum computer breaks the classical exchange, the KEM can still protect the session.',
	},
];
