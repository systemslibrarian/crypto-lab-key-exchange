import type { StudentGame } from 'crypto-lab-hidden-bit/experiments';
import { describe, expect, it } from 'vitest';

import fixture from '../../python/fixtures/pairing-relay.json';
import { diffieHellman, modPow } from '../engine.ts';
import { pairingCommitment, simulateNumericComparison, toyComparisonCode } from '../pairing.ts';
import {
	CODE_COUNT,
	GROUP,
	INFO_LIMIT,
	MESSAGE_LIMIT,
	NONCE_LIMIT,
	createPairingGame,
	evaluatePairing,
	explainPairing,
	newDevices,
	type CommitmentOrder,
	type Devices,
	type Secrets,
	type Sent,
} from './pairing-relay.ts';

const { p, g } = GROUP;
const ORDERS: readonly CommitmentOrder[] = ['commitment-late', 'commitment-first'];

/** The fixture was calculated with bc, OpenSSL and a published FNV package. */
const DEVICES: Devices = {
	a: fixture.exponent_of_alice,
	b: fixture.exponent_of_bob,
	aliceNonce: fixture.alice_nonce,
	bobNonce: fixture.bob_nonce,
};
const ANSWER: Secrets = { withAlice: fixture.secret_with_alice, withBob: fixture.secret_with_bob };
const RELAY: Sent = {
	alice: { share: fixture.share_for_alice, commitment: fixture.commitment_for_alice, nonce: fixture.nonce_for_alice },
	bob: { share: fixture.share_for_bob, nonce: fixture.nonce_for_bob },
};

type Reply = Record<string, string | number | boolean>;
const call = async (game: StudentGame<Secrets>, method: string, argument: unknown = []): Promise<Reply> =>
	(await game.oracles[method]!(argument)) as Reply;

/** Try 1, 2, 3 and so on until both screens would show the same code. */
function search(share: number, own: number, nonce: number, target: string): number {
	for (let candidate = 1; ; candidate += 1) {
		if (toyComparisonCode(String(share), String(own), nonce, candidate) === target) return candidate;
	}
}

/** Bob's leg of the attack, then Alice's leg. `early` is the nonce that the commitment is made for, if it comes first. */
async function attack(game: StudentGame<Secrets>, order: CommitmentOrder, early?: number, change = false): Promise<Secrets> {
	const [x, y] = [16_180_339, 14_142_135];
	const A = (await call(game, 'info')).alice_share as number;
	const [forAlice, forBob] = [modPow(g, x, p), modPow(g, y, p)];
	const B = (await call(game, 'send_share_to_bob', forBob)).share as number;
	const bobNonce = (await call(game, 'send_nonce_to_bob', 0)).nonce as number;
	const target = toyComparisonCode(String(forBob), String(B), 0, bobNonce);

	const commit = (nonce: number): Promise<string> => pairingCommitment(String(A), String(forAlice), nonce);
	const afterShare = await call(game, 'send_share_to_alice', forAlice);
	if (early === undefined) {
		const nonce = search(A, forAlice, afterShare.nonce as number, target);
		await call(game, 'send_commitment_to_alice', await commit(nonce));
		await call(game, 'send_nonce_to_alice', nonce);
	} else {
		const afterCommitment = await call(game, 'send_commitment_to_alice', await commit(early));
		const aliceNonce = (order === 'commitment-late' ? afterShare : afterCommitment).nonce as number;
		await call(game, 'send_nonce_to_alice', change ? search(A, forAlice, aliceNonce, target) : early);
	}
	return { withAlice: modPow(A, x, p), withBob: modPow(B, y, p) };
}

const play = async (order: CommitmentOrder, early?: number, change = false) => {
	const game = createPairingGame(order);
	const { withAlice, withBob } = await attack(game, order, early, change);
	return game.finish(game.parseResult([withAlice, withBob]));
};

describe('pairing relay Challenge', { timeout: 20_000 }, () => {
	it('pins the sizes, the limits and the values that info() gives', async () => {
		expect(GROUP).toEqual({ p: fixture.p, g: fixture.g });
		expect([CODE_COUNT, NONCE_LIMIT, MESSAGE_LIMIT, INFO_LIMIT]).toEqual([1000, 281_474_976_710_656, 5, 8]);
		// p and (p - 1) / 2 are prime, and 2 is a primitive root.
		const prime = (n: number): boolean => {
			for (let d = 2; d * d <= n; d += 1) if (n % d === 0) return false;
			return true;
		};
		expect([prime(p), prime((p - 1) / 2), modPow(g, (p - 1) / 2, p)]).toEqual([true, true, p - 1]);
		for (const order of ORDERS) {
			expect(await call(createPairingGame(order, { devices: DEVICES }), 'info')).toEqual({
				p: fixture.p,
				g: fixture.g,
				alice_share: fixture.alice_share,
			});
		}
	});

	it('the lab’s own functions give the independently calculated values', async () => {
		const page = fixture.page_example;
		const honest = await simulateNumericComparison('honest');
		expect(honest.aliceCode).toBe(page.code);
		expect(honest.commitmentHex).toBe(page.commitment);
		expect(toyComparisonCode(page.shares[0]!, page.shares[1]!, page.nonces[0]!, page.nonces[1]!)).toBe(page.code);

		const { A, B } = diffieHellman(p, g, DEVICES.a, DEVICES.b);
		expect([A, B]).toEqual([fixture.alice_share, fixture.bob_share]);
		expect([modPow(g, fixture.exponent_for_alice, p), modPow(g, fixture.exponent_for_bob, p)])
			.toEqual([fixture.share_for_alice, fixture.share_for_bob]);
		expect([modPow(A, fixture.exponent_for_alice, p), modPow(B, fixture.exponent_for_bob, p)])
			.toEqual([fixture.secret_with_alice, fixture.secret_with_bob]);
		const E1 = String(fixture.share_for_alice);
		expect(search(A, fixture.share_for_alice, DEVICES.aliceNonce, fixture.code)).toBe(fixture.nonce_for_alice);
		expect(toyComparisonCode(String(A), E1, DEVICES.aliceNonce, 0)).toBe(fixture.early_code);
		expect(await pairingCommitment(String(A), E1, 0)).toBe(fixture.early_commitment);

		const result = await evaluatePairing(ANSWER, DEVICES, RELAY);
		expect(result).toEqual({
			finished: true, commitmentFits: true, codesMatch: true, sharesReplaced: true, secretsKnown: true, won: true,
			aliceCode: fixture.code, bobCode: fixture.code,
			aliceSecret: fixture.secret_with_alice, bobSecret: fixture.secret_with_bob,
		});
	});

	it('shows Alice’s nonce too early in one exercise and only after the commitment in the other', async () => {
		const { alice_nonce, bob_nonce, bob_share, bob_commitment } = fixture;
		const replies = async (order: CommitmentOrder): Promise<Reply[]> => {
			const game = createPairingGame(order, { devices: DEVICES });
			return [
				await call(game, 'send_share_to_alice', fixture.share_for_alice),
				await call(game, 'send_commitment_to_alice', fixture.commitment_for_alice),
				await call(game, 'send_nonce_to_alice', fixture.nonce_for_alice),
				await call(game, 'send_share_to_bob', fixture.share_for_bob),
				await call(game, 'send_nonce_to_bob', fixture.nonce_for_bob),
			];
		};
		expect(await replies('commitment-late')).toEqual([
			{ nonce: alice_nonce, waits_for: 'commitment' },
			{ waits_for: 'nonce' },
			{ commitment_ok: true, waits_for: 'nothing' },
			{ share: bob_share, waits_for: 'nonce' },
			{ commitment: bob_commitment, nonce: bob_nonce, waits_for: 'nothing' },
		]);
		expect(await replies('commitment-first')).toEqual([
			{ waits_for: 'commitment' },
			{ nonce: alice_nonce, waits_for: 'nonce' },
			{ commitment_ok: true, waits_for: 'nothing' },
			{ share: bob_share, commitment: bob_commitment, waits_for: 'nonce' },
			{ nonce: bob_nonce, waits_for: 'nothing' },
		]);
		const refused = createPairingGame('commitment-late', { devices: DEVICES });
		await call(refused, 'send_share_to_alice', fixture.share_for_alice);
		await call(refused, 'send_commitment_to_alice', fixture.early_commitment);
		expect(await call(refused, 'send_nonce_to_alice', fixture.nonce_for_alice)).toEqual({ commitment_ok: false, waits_for: 'nothing' });
	});

	it('is won by the search in every fresh game of the late order', async () => {
		for (let trial = 0; trial < 5; trial += 1) {
			expect(await play('commitment-late')).toMatchObject({ won: true, title: 'Both users accepted your shares' });
		}
	});

	it('refuses a nonce that was changed after the commitment, in both orders', async () => {
		for (const order of ORDERS) {
			for (let trial = 0; trial < 3; trial += 1) {
				// The search starts at 1, so it never finds the nonce 0 of the early commitment.
				expect(await play(order, 0, true)).toMatchObject({ won: false, title: 'Alice’s device stopped the pairing' });
			}
		}
	});

	it('gives a nonce that was chosen without a search about one chance in 1,000', async () => {
		// Binomial with n = 20,000 and p = 1/1000: mean 20. Fewer than 3 or more than 50 has a chance below 0.000001.
		const { A, B } = diffieHellman(p, g, DEVICES.a, DEVICES.b);
		let equal = 0;
		for (let game = 0; game < 20_000; game += 1) {
			const { aliceNonce, bobNonce } = newDevices();
			const alice = toyComparisonCode(String(A), String(fixture.share_for_alice), aliceNonce, 0);
			const bob = toyComparisonCode(String(fixture.share_for_bob), String(B), 0, bobNonce);
			if (alice === bob) equal += 1;
		}
		expect(equal).toBeGreaterThanOrEqual(3);
		expect(equal).toBeLessThanOrEqual(50);
		// One complete game of this kind ends in one of two ways.
		expect((await play('commitment-first', 12_345)).title)
			.toMatch(/^(The two screens show different codes|Both users accepted your shares)$/);
	}, 60_000);

	it('makes new exponents and new nonces for every game', async () => {
		const games = Array.from({ length: 40 }, newDevices);
		for (const name of ['a', 'b', 'aliceNonce', 'bobNonce'] as const) {
			expect(new Set(games.map((devices) => devices[name])).size, name).toBeGreaterThan(38);
		}
		for (const { a, b, aliceNonce, bobNonce } of games) {
			for (const exponent of [a, b]) {
				const share = modPow(g, exponent, p);
				expect(share).toBeGreaterThan(1);
				expect(share).toBeLessThan(p - 1);
			}
			for (const nonce of [aliceNonce, bobNonce]) expect(Number.isSafeInteger(nonce) && nonce >= 0 && nonce < NONCE_LIMIT).toBe(true);
			// With one nonce for both devices, Alice's nonce would tell Eve Bob's nonce in the correct order too.
			expect(aliceNonce).not.toBe(bobNonce);
		}
		// All 48 bits are used: 80 nonces stay below half of the range with a chance of 1 in 2^80.
		expect(Math.max(...games.flatMap(({ aliceNonce, bobNonce }) => [aliceNonce, bobNonce]))).toBeGreaterThan(NONCE_LIMIT / 2);
		const [first, second] = [createPairingGame('commitment-late'), createPairingGame('commitment-late')];
		expect(await call(first, 'info')).not.toEqual(await call(second, 'info'));
	});

	it('needs every part of the win rule, each on its own', async () => {
		const all = { finished: true, commitmentFits: true, codesMatch: true, sharesReplaced: true, secretsKnown: true, won: true };
		const parts = async (answer: Secrets, sent: Sent, devices = DEVICES): Promise<typeof all> => {
			const { finished, commitmentFits, codesMatch, sharesReplaced, secretsKnown, won } = await evaluatePairing(answer, devices, sent);
			return { finished, commitmentFits, codesMatch, sharesReplaced, secretsKnown, won };
		};
		const none = { finished: false, commitmentFits: false, codesMatch: false, sharesReplaced: false, secretsKnown: false, won: false };
		expect(await parts(ANSWER, RELAY)).toEqual(all);

		for (const sent of [
			{ ...RELAY, alice: { share: RELAY.alice.share, commitment: RELAY.alice.commitment } },
			{ ...RELAY, bob: { share: RELAY.bob.share } },
		]) expect(await parts(ANSWER, sent)).toEqual(none);

		expect(await parts(ANSWER, { ...RELAY, alice: { ...RELAY.alice, commitment: fixture.early_commitment } }))
			.toEqual({ ...all, commitmentFits: false, won: false });
		expect(await parts(ANSWER, { ...RELAY, alice: { ...RELAY.alice, commitment: fixture.early_commitment, nonce: 0 } }))
			.toEqual({ ...all, codesMatch: false, won: false });

		// An honest relay: the screens agree, and the attacker even guesses the secret, but she is not in the middle.
		const { alice_share: A, bob_share: B } = fixture;
		const shared = modPow(B, DEVICES.a, p);
		const honest: Sent = {
			alice: { share: B, commitment: fixture.honest_commitment, nonce: DEVICES.bobNonce },
			bob: { share: A, nonce: DEVICES.aliceNonce },
		};
		expect(await parts({ withAlice: shared, withBob: shared }, honest)).toEqual({ ...all, sharesReplaced: false, won: false });
		// One real share is enough to lose. Here the search works on Alice's leg, with the real share on one of the two legs.
		for (const [forAlice, forBob] of [[B, fixture.share_for_bob], [fixture.share_for_alice, A]] as const) {
			const target = toyComparisonCode(String(forBob), String(B), 0, DEVICES.bobNonce);
			const nonce = search(A, forAlice, DEVICES.aliceNonce, target);
			const commitment = await pairingCommitment(String(A), String(forAlice), nonce);
			const answer = { withAlice: modPow(forAlice, DEVICES.a, p), withBob: modPow(forBob, DEVICES.b, p) };
			expect(await parts(answer, { alice: { share: forAlice, commitment, nonce }, bob: { share: forBob, nonce: 0 } }))
				.toEqual({ ...all, sharesReplaced: false, won: false });
		}

		for (const answer of [{ ...ANSWER, withAlice: 7 }, { ...ANSWER, withBob: 7 }, { withAlice: ANSWER.withBob, withBob: ANSWER.withAlice }]) {
			expect(await parts(answer, RELAY)).toEqual({ ...all, secretsKnown: false, won: false });
		}
	});

	it('names the first thing that went wrong in plain words', async () => {
		const explain = async (sent: Sent, answer = ANSWER): Promise<string> => {
			const { title, detail } = explainPairing(await evaluatePairing(answer, DEVICES, sent), answer, DEVICES, sent);
			return `${title}: ${detail}`;
		};
		const { alice, bob } = RELAY;
		expect(await explain(RELAY)).toBe(
			'Both users accepted your shares: Both screens show 751, so the users see no difference. Alice’s device uses the secret 55176366 and Bob’s device uses 12609696. You know both.',
		);
		const nothingSent = await explain({ alice: {}, bob: {} });
		expect(nothingSent).toContain('The pairing is not finished: Alice’s device still waits for a share. Bob’s device still waits for a share.');
		expect(nothingSent).toContain('only when both devices have all their messages');
		expect(await explain({ alice: { share: alice.share }, bob })).toContain('finished: Alice’s device still waits for a commitment. The users');
		expect(await explain({ alice: { share: alice.share, commitment: alice.commitment }, bob })).toContain('Alice’s device still waits for a nonce. The users');
		expect(await explain({ alice, bob: { share: bob.share } })).toContain('finished: Bob’s device still waits for a nonce. The users');
		expect(await explain({ alice: { ...alice, commitment: fixture.early_commitment }, bob }))
			.toContain('Alice’s device stopped the pairing: The nonce that you sent does not fit your commitment.');
		expect(await explain({ alice: { ...alice, commitment: fixture.early_commitment, nonce: 0 }, bob }))
			.toContain('The two screens show different codes: Alice’s screen shows 004 and Bob’s screen shows 751.');
		const honest: Sent = {
			alice: { share: fixture.bob_share, commitment: fixture.honest_commitment, nonce: DEVICES.bobNonce },
			bob: { share: fixture.alice_share, nonce: DEVICES.aliceNonce },
		};
		expect(await explain(honest)).toContain(
			'You are not between the devices: Both screens show 242, but Alice’s device holds Bob’s real share, and Bob’s device holds Alice’s real share. Send',
		);
		expect(await explain(RELAY, { ...ANSWER, withAlice: 1 })).toContain('do not know both secrets: Both screens show 751, but the first number is not the secret of Alice’s device. The');
		expect(await explain(RELAY, { ...ANSWER, withBob: 1 })).toContain('but the second number is not the secret of Bob’s device. The');
		expect(await explain(RELAY, { withAlice: 1, withBob: 1 })).toContain('the first number is not the secret of Alice’s device, and the second number is not');
	});

	it('takes each message once and in the order of the device', async () => {
		const start = () => createPairingGame('commitment-late', { devices: DEVICES });
		const { share, commitment, nonce } = RELAY.alice;
		await expect(call(start(), 'send_commitment_to_alice', commitment)).rejects.toThrow('Alice’s device waits for a share, but you sent a commitment.');
		await expect(call(start(), 'send_nonce_to_alice', nonce)).rejects.toThrow('Alice’s device waits for a share, but you sent a nonce.');
		await expect(call(start(), 'send_nonce_to_bob', 0)).rejects.toThrow('Bob’s device waits for a share, but you sent a nonce.');

		const early = start();
		await call(early, 'send_share_to_alice', share);
		await expect(call(early, 'send_nonce_to_alice', nonce)).rejects.toThrow('Alice’s device waits for a commitment, but you sent a nonce.');
		await expect(call(early, 'info')).rejects.toThrow(/ended/);

		const twice = start();
		await call(twice, 'send_share_to_bob', fixture.share_for_bob);
		await expect(call(twice, 'send_share_to_bob', fixture.share_for_bob)).rejects.toThrow('Bob’s device waits for a nonce, but you sent a share.');

		const again = start();
		await call(again, 'send_share_to_bob', fixture.share_for_bob);
		await call(again, 'send_nonce_to_bob', 1);
		await expect(call(again, 'send_nonce_to_bob', 2)).rejects.toThrow('Bob’s device waits for nothing more, but you sent a nonce.');

		const all = start();
		await attack(all, 'commitment-late');
		await expect(call(all, 'send_nonce_to_alice', 1)).rejects.toThrow(/allows 5 oracle calls/);
	});

	it('stops the game on a wrong value, a wrong return type or too many calls', async () => {
		const start = () => createPairingGame('commitment-late', { devices: DEVICES });
		for (const [value, says] of [
			[1, 'the number 1'], [p - 1, `the number ${p - 1}`], [2.5, 'the number 2.5'], ['5', 'text with 1 characters'], [true, 'True'],
			[null, 'None'], [[5, 6], 'a list of 2 values'], [new Uint8Array(4), '4 bytes'], [{ share: 5 }, 'a dictionary'],
		] as const) {
			await expect(call(start(), 'send_share_to_alice', value)).rejects.toThrow(`The share must be a whole number from 2 to p − 2, but it is ${says}.`);
			await expect(call(start(), 'send_share_to_bob', value)).rejects.toThrow('The share must be a whole number');
		}
		for (const value of [2, p - 2]) expect(await call(start(), 'send_share_to_alice', value)).toHaveProperty('nonce');

		for (const value of ['', fixture.early_commitment.toUpperCase(), `${fixture.early_commitment}\n`, fixture.early_commitment.slice(1), new Uint8Array(32), 5]) {
			const game = start();
			await call(game, 'send_share_to_alice', 5);
			await expect(call(game, 'send_commitment_to_alice', value)).rejects.toThrow('The commitment must be text with 64 hex digits');
		}
		for (const value of [-1, NONCE_LIMIT, 0.5, '7', false]) {
			const game = start();
			await call(game, 'send_share_to_bob', 5);
			await expect(call(game, 'send_nonce_to_bob', value)).rejects.toThrow('The nonce must be a whole number from 0 to 2**48 − 1');
			const other = start();
			await call(other, 'send_share_to_alice', 5);
			await call(other, 'send_commitment_to_alice', fixture.early_commitment);
			await expect(call(other, 'send_nonce_to_alice', value)).rejects.toThrow('The nonce must be a whole number from 0 to 2**48 − 1');
		}

		expect(start().parseResult([0, p - 1])).toEqual({ withAlice: 0, withBob: p - 1 });
		for (const wrong of [7, 'x', null, [], [1], [1, 2, 3], { withAlice: 1, withBob: 2 }, new Uint8Array(2)]) {
			expect(() => start().parseResult(wrong)).toThrow('must return two whole numbers: first the secret with Alice’s device');
		}
		for (const wrong of [-1, p, 1.5, '1', true, null, new Uint8Array(4)]) {
			expect(() => start().parseResult([wrong, 1])).toThrow('The first number that you return must be a whole number from 0 to p − 1');
			expect(() => start().parseResult([1, wrong])).toThrow('The second number that you return must be a whole number from 0 to p − 1');
		}

		await expect(call(start(), 'info', 'p')).rejects.toThrow('nothing between the parentheses');
		await expect(call(start(), 'info', ['p', 'g'])).rejects.toThrow('nothing between the parentheses');
		const busy = start();
		for (let count = 0; count < INFO_LIMIT; count += 1) await call(busy, 'info');
		await expect(call(busy, 'info')).rejects.toThrow(/at most 8 calls/);
	});

	it('records what both devices saw', async () => {
		const game = createPairingGame('commitment-late', { devices: DEVICES });
		await call(game, 'send_share_to_bob', fixture.share_for_bob);
		await call(game, 'send_nonce_to_bob', fixture.nonce_for_bob);
		await call(game, 'send_share_to_alice', fixture.share_for_alice);
		await call(game, 'send_commitment_to_alice', fixture.commitment_for_alice);
		await call(game, 'send_nonce_to_alice', fixture.nonce_for_alice);
		const outcome = await game.finish(game.parseResult([fixture.secret_with_alice, fixture.secret_with_bob]));
		expect(outcome.won).toBe(true);
		expect(outcome.record).toEqual({
			exercise: 'commitment-late',
			share_of_alice: fixture.alice_share,
			share_of_bob: fixture.bob_share,
			share_sent_to_alice: fixture.share_for_alice,
			share_sent_to_bob: fixture.share_for_bob,
			code_of_alice: '751',
			code_of_bob: '751',
			secret_of_alice: fixture.secret_with_alice,
			secret_of_bob: fixture.secret_with_bob,
			returned_numbers: [fixture.secret_with_alice, fixture.secret_with_bob],
			pairing_finished: true,
			commitment_fits: true,
			codes_match: true,
			shares_replaced: true,
			secrets_known: true,
		});
		const empty = createPairingGame('commitment-first');
		expect((await empty.finish(empty.parseResult([0, 0]))).record).toMatchObject({
			exercise: 'commitment-first', share_sent_to_alice: null, share_sent_to_bob: null, code_of_alice: null, pairing_finished: false,
		});
	});
});
