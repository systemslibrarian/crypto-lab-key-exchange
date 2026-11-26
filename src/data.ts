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
	pqSafe: boolean;
}

export const GENERATIONS: Generation[] = [
	{
		id: 'dh',
		year: 1976,
		name: 'Diffie–Hellman',
		mechanic:
			'Both sides raise a public generator g to a private exponent in a finite field Z_p*; they swap the public values and re-exponentiate. Same secret on both ends.',
		hardProblem:
			'Discrete logarithm in Z_p*: given p, g, and g^a mod p, recovering a is conjectured hard for large prime p.',
		keySize: '2048–4096-bit primes today; this demo uses tiny p to make the math visible.',
		drove:
			'Beautiful but heavy: arithmetic on multi-thousand-bit numbers is expensive, and index-calculus attacks chip away at the security margin every few years.',
		threat:
			'Broken by Shor’s algorithm on a large fault-tolerant quantum computer — the discrete-log problem in Z_p* falls in polynomial time.',
		pqSafe: false,
	},
	{
		id: 'ecdh',
		year: 1985,
		name: 'ECDH (Elliptic-curve Diffie–Hellman)',
		mechanic:
			'Replace Z_p* with the additive group of points on an elliptic curve. Scalar multiplication k·G is the new exponentiation; the symmetric-key derivation is otherwise identical to DH.',
		hardProblem:
			'Elliptic-curve discrete logarithm (ECDLP): given P and k·P on a curve, find k. No sub-exponential algorithm is known classically.',
		keySize:
			'~256-bit curves match ~3072-bit classical DH security — a roughly 12× key-size reduction.',
		drove:
			'Mobile and embedded devices needed shorter keys and faster handshakes. ECC made TLS with forward secrecy practical on phones.',
		threat:
			'Also broken by Shor — the elliptic-curve discrete-log problem falls in the same polynomial-time framework.',
		pqSafe: false,
	},
	{
		id: 'x25519',
		year: 2006,
		name: 'X25519',
		mechanic:
			'A specific Montgomery curve (Curve25519) with a constant-time scalar-multiplication ladder. Same group-theoretic story as ECDH; the engineering is what changed.',
		hardProblem:
			'ECDLP on Curve25519 — chosen with rigid, verifiable parameters to rule out the suspicion of back-door curves.',
		keySize: '32-byte public keys, 32-byte shared secrets. Hard-coded; no agility, no parameter negotiation.',
		drove:
			'NIST P-curves’ history (and Dual_EC_DRBG fallout) created demand for transparently-chosen curves with side-channel-resistant implementations. TLS 1.3 names no default group: RFC 9846 § 9.1 requires support for secp256r1 (NIST P-256) and says implementations SHOULD support X25519.',
		threat:
			'Still ECDLP under the hood; still broken by Shor on a large quantum computer.',
		pqSafe: false,
	},
	{
		id: 'mlkem',
		year: 2024,
		name: 'ML-KEM (FIPS 203, derived from Kyber)',
		mechanic:
			'Bob runs randomized encapsulation with Alice’s public encapsulation key. It returns a shared secret and a ciphertext. Bob sends the ciphertext. Alice uses her private decapsulation key to derive the same secret.',
		hardProblem:
			'Module Learning-With-Errors (Module-LWE) over polynomial rings. Conjectured hard for both classical and quantum adversaries.',
		keySize: 'For ML-KEM-512, -768 and -1024 respectively: encapsulation keys are 800, 1184 and 1568 bytes. Ciphertexts are 768, 1088 and 1568 bytes. Each shared secret is 32 bytes.',
		drove:
			'Harvest-now-decrypt-later. A future computer able to solve the recorded X25519 exchange could put still-sensitive data at risk if the session relied on that exchange alone. NIST PQC standardisation selected Kyber — now ML-KEM — as its primary KEM in July 2022 and published it as FIPS 203 in August 2024.',
		threat:
			'No known quantum algorithm breaks Module-LWE in polynomial time. Confidence comes from sustained cryptanalysis rather than a reduction to a single proven-hard problem.',
		pqSafe: true,
	},
	{
		id: 'hybrid',
		year: 2024,
		name: 'Hybrid X25519+ML-KEM',
		mechanic:
			'X25519MLKEM768 concatenates the 32-byte ML-KEM secret followed by the 32-byte X25519 secret. TLS 1.3 takes these 64 bytes as input to its key schedule. The application traffic keys are derived later.',
		hardProblem:
			'Either ECDLP on Curve25519 *or* Module-LWE must hold. The combined session key is at least as strong as the stronger of the two.',
		keySize: 'X25519MLKEM768 client share: 1184 + 32 = 1216 bytes. Server share: 1088 + 32 = 1120 bytes. These lengths exclude TLS framing.',
		drove:
			'Belt-and-braces migration. ML-KEM is young; X25519 has decades of cryptanalysis. Hybrid hedges against an unknown weakness in either while you transition.',
		threat:
			'A quantum computer breaks the X25519 half, but not the ML-KEM half — so the combined key still resists. A future weakness in ML-KEM still leaves X25519 protecting classical adversaries.',
		pqSafe: true,
	},
];

export interface SizeEntry {
	id: string;
	label: string;
	bytes: number;
	note: string;
}

// Count the encoded client contribution, excluding protocol framing.
export const SIZES: SizeEntry[] = [
	{ id: 'dh', label: 'DH (ffdhe2048)', bytes: 256, note: 'A TLS public value is padded to the 256-byte width of the modulus.' },
	{ id: 'ecdh', label: 'ECDH (P-256)', bytes: 65, note: 'TLS 1.3 sends 04 followed by the 32-byte x and y coordinates. A compressed SEC 1 point is 33 bytes.' },
	{ id: 'x25519', label: 'X25519', bytes: 32, note: 'The encoded u-coordinate occupies 32 bytes.' },
	{ id: 'mlkem', label: 'ML-KEM-768', bytes: 1184, note: 'Standalone encapsulation key. The returning ciphertext is 1088 bytes.' },
	{ id: 'hybrid', label: 'X25519MLKEM768', bytes: 1216, note: 'TLS client: 1184-byte encapsulation key + 32-byte X25519 share. Server: 1088-byte ciphertext + 32-byte X25519 share = 1120 bytes.' },
];

export interface HistoryEvent {
	year: number;
	title: string;
	body: string;
	kind: 'invention' | 'attack' | 'standard' | 'deployment';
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
		body: 'Daniel J. Bernstein publishes Curve25519: rigid parameters, constant-time scalar multiplication, designed for high-speed and side-channel-resistant ECDH.',
	},
	{
		year: 2013,
		kind: 'attack',
		title: 'Dual_EC_DRBG backdoor revealed',
		body: 'Snowden disclosures confirm long-suspected back-door in NIST’s Dual_EC random number generator, accelerating adoption of transparently-chosen curves like Curve25519 and Ed25519.',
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
		body: 'TLS 1.3 ships with X25519 as the recommended classical key exchange and an ephemeral-only handshake — the baseline that hybrid PQ is added on top of.',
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
		body: 'NIST publishes FIPS 203 standardising ML-KEM (Kyber). Hybrid key agreement was already shipping on the Kyber drafts — Cloudflare in 2022, Signal PQXDH in 2023, Apple iMessage PQ3 in February 2024 — and the TLS group X25519MLKEM768 follows: Chrome 131 in 2024, AWS KMS in April 2025.',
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
		what: 'Post-quantum hybrid key agreement on by default for all websites and APIs served through Cloudflare — X25519Kyber768Draft00 in the October 2022 post, X25519MLKEM768 later; client and server.',
		url: 'https://blog.cloudflare.com/post-quantum-for-all/',
	},
	{
		name: 'Google Chrome',
		year: 2024,
		what: 'X25519MLKEM768 enabled by default in Chrome 131 for TLS handshakes to compatible servers.',
		url: 'https://blog.chromium.org/2024/05/advancing-our-amazing-bet-on-asymmetric.html',
	},
	{
		name: 'Apple iMessage',
		year: 2024,
		what: 'PQ3 protocol — hybrid P-256 ECDH + Kyber-1024 key establishment (Kyber-768 on each rekey), plus post-compromise security via continuous rekeying. Kyber is the pre-standard lineage of FIPS 203 ML-KEM, not the TLS group X25519MLKEM768.',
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
		what: 'Announced 7 April 2025: KMS, ACM, and Secrets Manager endpoints support ML-KEM for hybrid post-quantum key agreement, benchmarked as X25519MLKEM768.',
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
		year: 2024,
		title: 'FIPS 203 — Module-Lattice-Based Key-Encapsulation Mechanism Standard',
		venue: 'NIST',
		url: 'https://csrc.nist.gov/pubs/fips/203/final',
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
		def: 'Key Encapsulation Mechanism. Encapsulation takes a public key and randomness and outputs both a shared secret and a ciphertext. Decapsulation uses the corresponding private key and the ciphertext to derive the shared secret.',
	},
	{
		term: 'DH / ECDH',
		def: 'Diffie–Hellman. Both sides exponentiate a public generator to a private exponent in a group; they swap public values and re-exponentiate to a shared secret. ECDH is the same protocol in the elliptic-curve point group.',
	},
	{
		term: 'ECDLP',
		def: 'Elliptic-Curve Discrete Logarithm Problem. Given points P and k·P on a curve, recover k. The hardness assumption underlying every elliptic-curve cryptosystem.',
	},
	{
		term: 'Module-LWE',
		def: 'Module Learning-With-Errors. ML-KEM’s underlying hard problem: distinguish (A, A·s + e) from uniformly random, where s and e are short vectors over a polynomial ring. No known polynomial-time quantum attack.',
	},
	{
		term: 'Hybrid',
		def: 'Run a classical key exchange (X25519) and a post-quantum KEM (ML-KEM) in parallel, then derive the session key from both halves. Secure if either holds.',
	},
	{
		term: 'Harvest-now-decrypt-later',
		def: 'An attacker records encrypted traffic today and decrypts it when a sufficiently large quantum computer becomes available. The driver behind PQ migration of long-lived secrets.',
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
		body: 'DH, ECDH, and X25519 are the same protocol in three different groups. Each move bought shorter keys, faster handshakes, or cleaner engineering — never a different security story. ML-KEM is the first step that changed the mechanic itself.',
	},
	{
		title: 'Shor invalidates three generations in one move',
		year: 1994,
		body: 'Peter Shor’s algorithm doesn’t care whether the group is Z_p*, an NIST curve, or Curve25519 — discrete logarithms in any abelian group fall in polynomial time on a fault-tolerant quantum computer.',
	},
	{
		title: 'Harvest now, decrypt later',
		body: 'A nation-state can record TLS handshakes today and decrypt them once it has the quantum hardware. That timeline is the entire reason ML-KEM is being deployed before the threat fully materialises.',
	},
	{
		title: 'Hybrid is the bridge, not the destination',
		year: 2024,
		body: 'Production is hybrid today — but not all the same hybrid. Cloudflare, Chrome, and AWS KMS negotiate the TLS group X25519MLKEM768; Apple iMessage PQ3 pairs P-256 with Kyber-1024, and Signal’s PQXDH pairs X25519 with Kyber-1024. Different pairings, one bet: if ML-KEM is later weakened, the classical half still protects against classical adversaries; if a quantum computer arrives, the KEM half still protects.',
	},
];
