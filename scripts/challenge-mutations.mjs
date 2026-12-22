/**
 * One deliberate mistake per entry, in the code that decides who wins the Challenge.
 * check-challenge-mutations.mjs applies them one at a time and requires the named test to fail.
 */
export const sourceFile = 'src/challenge/pairing-relay.ts';
export const testFile = 'src/challenge/pairing-relay.test.ts';

const contract = 'pins the sizes, the limits and the values that info() gives';
const values = 'the lab’s own functions give the independently calculated values';
const order = 'shows Alice’s nonce too early in one exercise and only after the commitment in the other';
const wins = 'is won by the search in every fresh game of the late order';
const refused = 'refuses a nonce that was changed after the commitment, in both orders';
const fresh = 'makes new exponents and new nonces for every game';
const conditions = 'needs every part of the win rule, each on its own';
const words = 'names the first thing that went wrong in plain words';
const turns = 'takes each message once and in the order of the device';
const misuse = 'stops the game on a wrong value, a wrong return type or too many calls';
const record = 'records what both devices saw';

const WON = 'won: commitmentFits && codesMatch && sharesReplaced && secretsKnown,';

export const mutations = [
  // Each part of the win rule, left out or loosened on its own.
  { name: 'the commitment is dropped from the win', owner: conditions, before: WON, after: 'won: codesMatch && sharesReplaced && secretsKnown,' },
  { name: 'the equal codes are dropped from the win', owner: conditions, before: WON, after: 'won: commitmentFits && sharesReplaced && secretsKnown,' },
  { name: 'an honest relay may win', owner: conditions, before: WON, after: 'won: commitmentFits && codesMatch && secretsKnown,' },
  { name: 'the secrets are dropped from the win', owner: conditions, before: WON, after: 'won: commitmentFits && codesMatch && sharesReplaced,' },
  { name: 'every finished game is a win', owner: refused, before: 'won: result.won,', after: 'won: true,' },
  { name: 'Alice’s device does not need all its messages', owner: conditions,
    before: 'if (alice.share === undefined || alice.commitment === undefined || alice.nonce === undefined) return UNFINISHED;',
    after: 'if (alice.share === undefined || alice.commitment === undefined) return UNFINISHED; alice = { nonce: 487, ...alice }; if (alice.nonce === undefined) return UNFINISHED;' },
  { name: 'Bob’s device does not need all its messages', owner: conditions,
    before: 'if (bob.share === undefined || bob.nonce === undefined) return UNFINISHED;',
    after: 'if (bob.share === undefined) return UNFINISHED; bob = { nonce: 0, ...bob }; if (bob.nonce === undefined) return UNFINISHED;' },
  { name: 'the commitment check forgets the share that Alice’s device received', owner: values,
    before: 'await pairingCommitment(String(A), String(alice.share), alice.nonce));',
    after: 'await pairingCommitment(String(A), String(B), alice.nonce));' },
  { name: 'Alice’s screen uses Bob’s real share', owner: values,
    before: 'toyComparisonCode(String(A), String(alice.share), devices.aliceNonce, alice.nonce)',
    after: 'toyComparisonCode(String(A), String(B), devices.aliceNonce, alice.nonce)' },
  { name: 'Alice’s screen forgets her own nonce', owner: values,
    before: 'toyComparisonCode(String(A), String(alice.share), devices.aliceNonce, alice.nonce)',
    after: 'toyComparisonCode(String(A), String(alice.share), 0, alice.nonce)' },
  { name: 'Bob’s screen uses Alice’s real share', owner: values,
    before: 'toyComparisonCode(String(bob.share), String(B), bob.nonce, devices.bobNonce)',
    after: 'toyComparisonCode(String(A), String(B), bob.nonce, devices.bobNonce)' },
  { name: 'Bob’s screen forgets the nonce that he received', owner: values,
    before: 'toyComparisonCode(String(bob.share), String(B), bob.nonce, devices.bobNonce)',
    after: 'toyComparisonCode(String(bob.share), String(B), 0, devices.bobNonce)' },
  { name: 'the real share is allowed on Alice’s side', owner: conditions,
    before: 'const sharesReplaced = alice.share !== B && bob.share !== A;', after: 'const sharesReplaced = bob.share !== A;' },
  { name: 'the real share is allowed on Bob’s side', owner: conditions,
    before: 'const sharesReplaced = alice.share !== B && bob.share !== A;', after: 'const sharesReplaced = alice.share !== B;' },
  { name: 'only the secret with Bob’s device counts', owner: conditions,
    before: 'const secretsKnown = answer.withAlice === aliceSecret && answer.withBob === bobSecret;',
    after: 'const secretsKnown = answer.withBob === bobSecret;' },
  { name: 'only the secret with Alice’s device counts', owner: conditions,
    before: 'const secretsKnown = answer.withAlice === aliceSecret && answer.withBob === bobSecret;',
    after: 'const secretsKnown = answer.withAlice === aliceSecret;' },

  // The moment when each value is shown.
  { name: 'the late order shows no nonce before the commitment', owner: wins,
    before: "return late ? { nonce: aliceNonce, waits_for: 'commitment' } : { waits_for: 'commitment' };",
    after: "return { waits_for: 'commitment' };" },
  { name: 'the correct order shows Alice’s nonce too early', owner: order,
    before: "return late ? { nonce: aliceNonce, waits_for: 'commitment' } : { waits_for: 'commitment' };",
    after: "return { nonce: aliceNonce, waits_for: 'commitment' };" },
  { name: 'the correct order never shows Alice’s nonce', owner: order,
    before: "return late ? { waits_for: 'nonce' } : { nonce: aliceNonce, waits_for: 'nonce' };",
    after: "return { waits_for: 'nonce' };" },
  { name: 'Bob’s device never sends its commitment early', owner: order,
    before: "return late ? { share: B, waits_for: 'nonce' } : { share: B, commitment, waits_for: 'nonce' };",
    after: "return { share: B, waits_for: 'nonce' };" },
  { name: 'Bob’s device never sends its late commitment', owner: order,
    before: "return late ? { commitment, nonce: bobNonce, waits_for: 'nothing' } : { nonce: bobNonce, waits_for: 'nothing' };",
    after: "return { nonce: bobNonce, waits_for: 'nothing' };" },
  { name: 'Alice’s device always says that the commitment fits', owner: order,
    before: 'return { commitment_ok: alice.commitment === wanted,', after: 'return { commitment_ok: true,' },
  { name: 'every game uses the late order', owner: order,
    before: "const late = order === 'commitment-late';", after: "const late = order !== ('' as CommitmentOrder);" },

  // What is new in every game.
  { name: 'every game uses the devices of the first game', owner: fresh,
    before: 'options.devices ?? newDevices()', after: 'options.devices ?? ((globalThis as { d?: Devices }).d ??= newDevices())' },
  { name: 'Alice always has the same exponent', owner: fresh, before: 'a: randomExponent(),', after: 'a: 12_345,' },
  { name: 'Bob always has the same exponent', owner: fresh, before: 'b: randomExponent(),', after: 'b: 12_345,' },
  { name: 'Alice always has the same nonce', owner: fresh, before: 'aliceNonce: randomBits(48),', after: 'aliceNonce: 7,' },
  { name: 'Bob always has the same nonce', owner: fresh, before: 'bobNonce: randomBits(48),', after: 'bobNonce: 7,' },
  { name: 'the nonces have only 24 bits', owner: fresh, before: 'BigInt(64 - bits)', after: 'BigInt(64 - Math.min(bits, 26))' },
  { name: 'both devices use the same nonce', owner: fresh, before: 'export function newDevices(): Devices {',
    after: 'export function newDevices(): Devices { const same = randomBits(48); return { ...devicesWithOwnNonces(), aliceNonce: same, bobNonce: same }; }\nfunction devicesWithOwnNonces(): Devices {' },

  // The sizes, the limits and what info() gives.
  { name: 'the group uses another generator', owner: contract, before: 'p: 67_108_187, g: 2 }', after: 'p: 67_108_187, g: 4 }' },
  { name: 'the group uses another number p', owner: contract, before: 'p: 67_108_187, g: 2 }', after: 'p: 67_108_189, g: 2 }' },
  { name: 'the allowed nonces are shorter', owner: contract, before: 'NONCE_LIMIT = 2 ** 48', after: 'NONCE_LIMIT = 2 ** 47' },
  { name: 'a sixth message is allowed', owner: turns, before: 'MESSAGE_LIMIT = 5', after: 'MESSAGE_LIMIT = 6' },
  { name: 'info() allows one more call', owner: misuse, before: 'publicLimit: INFO_LIMIT,', after: 'publicLimit: INFO_LIMIT + 1,' },
  { name: 'info() gives Bob’s share as well', owner: contract,
    before: 'return { p, g, alice_share: A };', after: 'return { p, g, alice_share: A, bob_share: B };' },
  { name: 'info() gives Alice’s exponent', owner: contract,
    before: 'return { p, g, alice_share: A };', after: 'return { p, g, alice_share: A, a: devices.a };' },
  { name: 'info() accepts an argument', owner: misuse,
    before: 'if (!Array.isArray(argument) || argument.length > 0) throw', after: 'if (false) throw' },

  // The order of the messages and the values that a device takes.
  { name: 'a device takes a message out of turn', owner: turns, before: 'if (message === next) return;', after: 'if (message !== next || message === next) return;' },
  { name: 'Alice’s device takes a nonce before the commitment', owner: turns,
    before: "if (commitment === undefined) return 'commitment';", after: '' },
  { name: 'Alice’s device takes any share', owner: misuse, before: 'alice.share = readShare(argument);', after: 'alice.share = argument as number;' },
  { name: 'Bob’s device takes any share', owner: misuse, before: 'bob.share = readShare(argument);', after: 'bob.share = argument as number;' },
  { name: 'the share 1 is allowed', owner: misuse, before: "readNumber(value, 'The share', 2,", after: "readNumber(value, 'The share', 1," },
  { name: 'the share p - 1 is allowed', owner: misuse, before: "2, GROUP.p - 2, '2 to p − 2'", after: "2, GROUP.p - 1, '2 to p − 2'" },
  { name: 'a negative nonce is allowed', owner: misuse, before: "readNumber(value, 'The nonce', 0,", after: "readNumber(value, 'The nonce', -1," },
  { name: 'a nonce with 49 bits is allowed', owner: misuse, before: 'NONCE_LIMIT - 1,', after: 'NONCE_LIMIT,' },
  { name: 'broken numbers are allowed', owner: misuse, before: ' && Number.isInteger(value) &&', after: ' &&' },
  { name: 'the commitment may have capital letters', owner: misuse, before: '/^[0-9a-f]{64}$/', after: '/^[0-9a-f]{64}$/i' },
  { name: 'the commitment may be shorter', owner: misuse, before: '/^[0-9a-f]{64}$/', after: '/^[0-9a-f]+$/' },

  // The answer, the record and the text about the result.
  { name: 'any return value is accepted', owner: misuse, before: 'if (!Array.isArray(raw) || raw.length !== 2) {', after: 'if (!Array.isArray(raw)) {' },
  { name: 'an answer above p - 1 is accepted', owner: misuse, before: "0, GROUP.p - 1, '0 to p − 1'", after: "0, GROUP.p, '0 to p − 1'" },
  { name: 'the two returned numbers change places', owner: misuse,
    before: 'return { withAlice: withAlice!, withBob: withBob! };', after: 'return { withAlice: withBob!, withBob: withAlice! };' },
  { name: 'the text names the wrong secret', owner: words,
    before: 'answer.withAlice === result.aliceSecret ? []', after: 'answer.withBob === result.bobSecret ? []' },
  { name: 'the text about real shares names the wrong device', owner: words,
    before: 'alice.share === B ? [', after: 'alice.share === A ? [' },
  { name: 'the text about a missing message names the wrong device', owner: words,
    before: 'alice.nonce === undefined ? [`', after: 'bob.nonce === undefined ? [`' },
  { name: 'the text hides that the codes are different', owner: words, before: 'if (!result.codesMatch) {', after: 'if (false) {' },
  { name: 'the record shows Alice’s code for Bob', owner: record,
    before: 'code_of_bob: result.bobCode,', after: 'code_of_bob: result.bobCode && null,' },
  { name: 'the record says that every pairing is finished', owner: record,
    before: 'pairing_finished: result.finished,', after: 'pairing_finished: true,' },
];
