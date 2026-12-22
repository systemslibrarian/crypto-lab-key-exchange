/**
 * Challenge game: stand between two devices that pair with a three-digit code.
 *
 * The student is Eve from section 3. She gives each device a share of her own and has to make both
 * screens show the same code. Both exercises use the same messages and the same checks. They differ
 * only in the moment when the commitment of Bob's side travels:
 *
 *   commitment-late   Alice's device shows its nonce before it has a commitment (the wrong order).
 *   commitment-first  Alice's device shows its nonce only after it has the commitment.
 *
 * The codes, the commitments and the Diffie-Hellman values all come from the lab's own functions
 * in src/pairing.ts and src/engine.ts.
 */

import {
	createBudgetedGame,
	type KitJudgement,
	type StudentGame,
	type WireValue,
} from 'crypto-lab-hidden-bit/experiments';

import { diffieHellman, modPow } from '../engine.ts';
import { pairingCommitment, toyComparisonCode } from '../pairing.ts';

export type CommitmentOrder = 'commitment-late' | 'commitment-first';

/** The largest safe prime below 2^26, with the primitive root 2. The lab's modPow is exact here. */
export const GROUP = { p: 67_108_187, g: 2 } as const;
/** The screen shows three digits: 000 to 999. */
export const CODE_COUNT = 1_000;
/** With short nonces, a program could open a commitment by trying every nonce. 48 bits are too many. */
export const NONCE_LIMIT = 2 ** 48;
/** Three messages go to Alice's device and two go to Bob's device. */
export const MESSAGE_LIMIT = 5;
/** Free calls to info(). */
export const INFO_LIMIT = 8;

/** What the two devices choose in one game. */
export interface Devices {
	readonly a: number;
	readonly b: number;
	readonly aliceNonce: number;
	readonly bobNonce: number;
}

/** What the student sent to the two devices. */
export interface Sent {
	readonly alice: { share?: number; commitment?: string; nonce?: number };
	readonly bob: { share?: number; nonce?: number };
}

/** The two numbers that the student returns. */
export interface Secrets {
	readonly withAlice: number;
	readonly withBob: number;
}

export interface PairingEvaluation {
	/** Both devices received all their messages. */
	readonly finished: boolean;
	/** The nonce that Alice's device received fits the commitment that it received earlier. */
	readonly commitmentFits: boolean;
	/** Both screens show the same three digits. */
	readonly codesMatch: boolean;
	/** Neither device holds the real share of the other one. */
	readonly sharesReplaced: boolean;
	/** The returned numbers are the secrets that the two devices calculated. */
	readonly secretsKnown: boolean;
	readonly won: boolean;
	readonly aliceCode: string | null;
	readonly bobCode: string | null;
	readonly aliceSecret: number | null;
	readonly bobSecret: number | null;
}

// ---------- what is new in every game ----------------------------------------

/** A number made of `bits` random bits. */
function randomBits(bits: number): number {
	const [high, low] = crypto.getRandomValues(new Uint32Array(2));
	return Number(((BigInt(high!) << 32n) | BigInt(low!)) >> BigInt(64 - bits));
}

/** A secret exponent whose share is neither 1 nor p - 1. Every value is equally likely. */
function randomExponent(): number {
	for (;;) {
		const value = randomBits(26);
		if (value >= 2 && value <= GROUP.p - 2 && value !== (GROUP.p - 1) / 2) return value;
	}
}

export function newDevices(): Devices {
	return {
		a: randomExponent(),
		b: randomExponent(),
		aliceNonce: randomBits(48),
		bobNonce: randomBits(48),
	};
}

// ---------- who wins ---------------------------------------------------------

const UNFINISHED: PairingEvaluation = {
	finished: false,
	commitmentFits: false,
	codesMatch: false,
	sharesReplaced: false,
	secretsKnown: false,
	won: false,
	aliceCode: null,
	bobCode: null,
	aliceSecret: null,
	bobSecret: null,
};

/** State each part of the win rule on its own. */
export async function evaluatePairing(
	answer: Secrets,
	devices: Devices,
	{ alice, bob }: Sent,
): Promise<PairingEvaluation> {
	if (alice.share === undefined || alice.commitment === undefined || alice.nonce === undefined) return UNFINISHED;
	if (bob.share === undefined || bob.nonce === undefined) return UNFINISHED;

	const { p, g } = GROUP;
	const { A, B } = diffieHellman(p, g, devices.a, devices.b);
	const commitmentFits =
		alice.commitment === (await pairingCommitment(String(A), String(alice.share), alice.nonce));
	const aliceCode = toyComparisonCode(String(A), String(alice.share), devices.aliceNonce, alice.nonce);
	const bobCode = toyComparisonCode(String(bob.share), String(B), bob.nonce, devices.bobNonce);
	const codesMatch = aliceCode === bobCode;
	const sharesReplaced = alice.share !== B && bob.share !== A;
	const aliceSecret = modPow(alice.share, devices.a, p);
	const bobSecret = modPow(bob.share, devices.b, p);
	const secretsKnown = answer.withAlice === aliceSecret && answer.withBob === bobSecret;
	return {
		finished: true,
		commitmentFits,
		codesMatch,
		sharesReplaced,
		secretsKnown,
		won: commitmentFits && codesMatch && sharesReplaced && secretsKnown,
		aliceCode,
		bobCode,
		aliceSecret,
		bobSecret,
	};
}

/** Say what happened in plain words, and name the first part of the win rule that failed. */
export function explainPairing(
	result: PairingEvaluation,
	answer: Secrets,
	devices: Devices,
	{ alice, bob }: Sent,
): { readonly title: string; readonly detail: string } {
	if (!result.finished) {
		return {
			title: 'The pairing is not finished',
			detail: [
				...(alice.nonce === undefined ? [`Alice’s device still waits for a ${nextForAlice(alice)}.`] : []),
				...(bob.nonce === undefined ? [`Bob’s device still waits for a ${nextForBob(bob)}.`] : []),
				'The users compare their screens only when both devices have all their messages.',
			].join(' '),
		};
	}
	if (!result.commitmentFits) {
		return {
			title: 'Alice’s device stopped the pairing',
			detail:
				'The nonce that you sent does not fit your commitment. Make the commitment from three values: Alice’s share, the share that you sent to her device, and exactly the nonce that you send to it later.',
		};
	}
	if (!result.codesMatch) {
		return {
			title: 'The two screens show different codes',
			detail: `Alice’s screen shows ${result.aliceCode} and Bob’s screen shows ${result.bobCode}. The users see the difference and stop.`,
		};
	}
	if (!result.sharesReplaced) {
		const { A, B } = diffieHellman(GROUP.p, GROUP.g, devices.a, devices.b);
		const real = [
			...(alice.share === B ? ['Alice’s device holds Bob’s real share'] : []),
			...(bob.share === A ? ['Bob’s device holds Alice’s real share'] : []),
		].join(', and ');
		return {
			title: 'You are not between the devices',
			detail: `Both screens show ${result.aliceCode}, but ${real}. Send each device a share that you made yourself.`,
		};
	}
	if (!result.secretsKnown) {
		const wrong = [
			...(answer.withAlice === result.aliceSecret ? [] : ['the first number is not the secret of Alice’s device']),
			...(answer.withBob === result.bobSecret ? [] : ['the second number is not the secret of Bob’s device']),
		].join(', and ');
		return {
			title: 'Both users accepted, but you do not know both secrets',
			detail: `Both screens show ${result.aliceCode}, but ${wrong}. The secret that you have with a device is pow(share of this device, your exponent, p).`,
		};
	}
	return {
		title: 'Both users accepted your shares',
		detail: `Both screens show ${result.aliceCode}, so the users see no difference. Alice’s device uses the secret ${result.aliceSecret} and Bob’s device uses ${result.bobSecret}. You know both.`,
	};
}

// ---------- the order of the messages ----------------------------------------

type Message = 'share' | 'commitment' | 'nonce' | 'nothing';

function nextForAlice({ share, commitment, nonce }: Sent['alice']): Message {
	if (share === undefined) return 'share';
	if (commitment === undefined) return 'commitment';
	return nonce === undefined ? 'nonce' : 'nothing';
}

function nextForBob({ share, nonce }: Sent['bob']): Message {
	if (share === undefined) return 'share';
	return nonce === undefined ? 'nonce' : 'nothing';
}

/** A device takes its messages in one fixed order, and each of them once. */
function mustWaitFor(device: string, message: Message, next: Message): void {
	if (message === next) return;
	throw new Error(
		`${device}’s device waits for ${next === 'nothing' ? 'nothing more' : `a ${next}`}, but you sent a ${message}. A device takes each message once, in a fixed order.`,
	);
}

// ---------- reading what the student sends -----------------------------------

function describe(value: unknown): string {
	if (value instanceof Uint8Array) return `${value.length} bytes`;
	if (Array.isArray(value)) return `a list of ${value.length} values`;
	if (typeof value === 'string') return `text with ${value.length} characters`;
	if (typeof value === 'number') return `the number ${value}`;
	if (typeof value === 'boolean') return value ? 'True' : 'False';
	return value === null || value === undefined ? 'None' : 'a dictionary';
}

function readNumber(value: unknown, name: string, least: number, most: number, range: string): number {
	if (typeof value === 'number' && Number.isInteger(value) && value >= least && value <= most) return value;
	throw new Error(`${name} must be a whole number from ${range}, but it is ${describe(value)}.`);
}

const readShare = (value: unknown): number => readNumber(value, 'The share', 2, GROUP.p - 2, '2 to p − 2');

const readNonce = (value: unknown): number => readNumber(value, 'The nonce', 0, NONCE_LIMIT - 1, '0 to 2**48 − 1');

function readCommitment(value: unknown): string {
	if (typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)) return value;
	throw new Error(`The commitment must be text with 64 hex digits (0-9 and a-f), but it is ${describe(value)}. SHA-256 gives this text with .hexdigest().`);
}

function readSecrets(raw: unknown): Secrets {
	if (!Array.isArray(raw) || raw.length !== 2) {
		throw new Error(`recover(oracle) must return two whole numbers: first the secret with Alice’s device, then the secret with Bob’s device. It returned ${describe(raw)}.`);
	}
	const [withAlice, withBob] = raw.map((value, index) =>
		readNumber(value, index === 0 ? 'The first number that you return' : 'The second number that you return', 0, GROUP.p - 1, '0 to p − 1'),
	);
	return { withAlice: withAlice!, withBob: withBob! };
}

// ---------- the game ---------------------------------------------------------

export interface PairingOptions {
	/** Fixed values for tests. Real games always make new ones. */
	readonly devices?: Devices;
}

/** One fresh pairing for the browser Challenge. */
export function createPairingGame(order: CommitmentOrder, options: PairingOptions = {}): StudentGame<Secrets> {
	const devices = options.devices ?? newDevices();
	const { p, g } = GROUP;
	const { A, B } = diffieHellman(p, g, devices.a, devices.b);
	const { aliceNonce, bobNonce } = devices;
	const late = order === 'commitment-late';
	const sent: Sent = { alice: {}, bob: {} };
	const { alice, bob } = sent;

	return createBudgetedGame<Secrets>({
		budget: MESSAGE_LIMIT,
		publicLimit: INFO_LIMIT,
		methods: {
			info: {
				counted: false,
				run(argument: unknown): WireValue {
					if (!Array.isArray(argument) || argument.length > 0) throw new Error('Call oracle.info() with nothing between the parentheses.');
					return { p, g, alice_share: A };
				},
			},
			send_share_to_alice: {
				counted: true,
				run(argument: unknown): WireValue {
					mustWaitFor('Alice', 'share', nextForAlice(alice));
					alice.share = readShare(argument);
					return late ? { nonce: aliceNonce, waits_for: 'commitment' } : { waits_for: 'commitment' };
				},
			},
			send_commitment_to_alice: {
				counted: true,
				run(argument: unknown): WireValue {
					mustWaitFor('Alice', 'commitment', nextForAlice(alice));
					alice.commitment = readCommitment(argument);
					return late ? { waits_for: 'nonce' } : { nonce: aliceNonce, waits_for: 'nonce' };
				},
			},
			send_nonce_to_alice: {
				counted: true,
				async run(argument: unknown): Promise<WireValue> {
					mustWaitFor('Alice', 'nonce', nextForAlice(alice));
					alice.nonce = readNonce(argument);
					const wanted = await pairingCommitment(String(A), String(alice.share), alice.nonce);
					return { commitment_ok: alice.commitment === wanted, waits_for: 'nothing' };
				},
			},
			send_share_to_bob: {
				counted: true,
				async run(argument: unknown): Promise<WireValue> {
					mustWaitFor('Bob', 'share', nextForBob(bob));
					bob.share = readShare(argument);
					const commitment = await pairingCommitment(String(bob.share), String(B), bobNonce);
					return late ? { share: B, waits_for: 'nonce' } : { share: B, commitment, waits_for: 'nonce' };
				},
			},
			send_nonce_to_bob: {
				counted: true,
				async run(argument: unknown): Promise<WireValue> {
					mustWaitFor('Bob', 'nonce', nextForBob(bob));
					bob.nonce = readNonce(argument);
					const commitment = await pairingCommitment(String(bob.share), String(B), bobNonce);
					return late ? { commitment, nonce: bobNonce, waits_for: 'nothing' } : { nonce: bobNonce, waits_for: 'nothing' };
				},
			},
		},
		parseResult: readSecrets,
		async judge(answer: Secrets): Promise<KitJudgement> {
			const result = await evaluatePairing(answer, devices, sent);
			return {
				won: result.won,
				...explainPairing(result, answer, devices, sent),
				record: {
					exercise: order,
					share_of_alice: A,
					share_of_bob: B,
					share_sent_to_alice: alice.share ?? null,
					share_sent_to_bob: bob.share ?? null,
					code_of_alice: result.aliceCode,
					code_of_bob: result.bobCode,
					secret_of_alice: result.aliceSecret,
					secret_of_bob: result.bobSecret,
					returned_numbers: [answer.withAlice, answer.withBob],
					pairing_finished: result.finished,
					commitment_fits: result.commitmentFits,
					codes_match: result.codesMatch,
					shares_replaced: result.sharesReplaced,
					secrets_known: result.secretsKnown,
				},
			};
		},
	});
}
