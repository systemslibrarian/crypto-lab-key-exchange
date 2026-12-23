import { addNativeKitNotice } from './native-kit-notice';
import 'crypto-lab-hidden-bit/experiments/style.css';
import {
	mountStudentWorkspace,
	type StudentExercise,
	type StudentWorkspace,
} from 'crypto-lab-hidden-bit/experiments';

import firstSolution from '../python/solutions/commitment_first.py?raw';
import lateSolution from '../python/solutions/commitment_late.py?raw';
import firstStarter from '../python/starters/commitment_first.py?raw';
import lateStarter from '../python/starters/commitment_late.py?raw';
import {
	CODE_COUNT,
	GROUP,
	INFO_LIMIT,
	createPairingGame,
	type Secrets,
} from './challenge/pairing-relay.ts';

/** The shared panel can also run JavaScript. This lab offers Python only, so this is never shown. */
const UNUSED_JAVASCRIPT = 'async function attack() { return [0, 0]; }';

const CODES = CODE_COUNT.toLocaleString('en-US');

const INPUT_HINT =
	'Return two whole numbers: first the secret with Alice’s device, then the secret with Bob’s device. Each secret is a number from 0 to p − 1.';

const METHODS =
	'def recover(oracle) -> tuple[int, int]. oracle.info() gives p, g and alice_share. To Alice’s device: send_share_to_alice(share), send_commitment_to_alice(commitment), send_nonce_to_alice(nonce). To Bob’s device: send_share_to_bob(share), send_nonce_to_bob(nonce). Every answer is a dictionary, and "waits_for" names the message that the device expects next.';

const LATE_API = `${METHODS} In this exercise, "nonce" from Alice’s device is in the answer to send_share_to_alice. "share" from Bob’s device is in the answer to send_share_to_bob. Its "commitment" and "nonce" are in the answer to send_nonce_to_bob.`;

const FIRST_API = `${METHODS} In this exercise, "nonce" from Alice’s device is in the answer to send_commitment_to_alice. "share" and "commitment" from Bob’s device are in the answer to send_share_to_bob. Its "nonce" is in the answer to send_nonce_to_bob.`;

const BUDGET = `Five messages: a share, a commitment and a nonce to Alice’s device, and a share and a nonce to Bob’s device. Each device takes each message once, in this order. You can change between the two devices whenever you want. oracle.info() is free, up to ${INFO_LIMIT} calls. You get one answer per game.`;

const FUNCTIONS_NOTE =
	'The program that you start with has two functions. short_code(...) gives the code on a screen, and commitment(...) gives a commitment. “First” means Alice’s side, and “second” means Bob’s side. For Alice’s device you are Bob’s side, and for Bob’s device you are Alice’s side.';

const RFC_6189 = {
	href: 'https://doi.org/10.17487/RFC6189',
	label: 'RFC 6189 (the call encryption protocol ZRTP), sections 4.4.1.1 and 7: a commitment comes first, so a short code is enough',
};

export const commitmentLate: StudentExercise<Secrets> = {
	id: 'pairing-commitment-late',
	label: 'The commitment comes too late',
	description:
		'Alice’s device shows its nonce before it has a commitment from the other side. Use this mistake to stand between the two devices.',
	inputHint: INPUT_HINT,
	apiHint: LATE_API,
	metric: {
		kind: 'recovery',
		explanation: `Success is the percentage of fresh games that you won. A program that chooses all its values without looking at the codes wins about 1 game in ${CODES}. The result is about this lab’s pairing model with a three-digit code. It does not say how safe a real product is.`,
	},
	card: {
		construction: `Diffie–Hellman with the small numbers p = ${GROUP.p.toLocaleString('en-US')} and g = ${GROUP.g}, and the short code from section 3. Each device chooses a secret exponent x and sends its share pow(g, x, p). Each screen shows one of ${CODES} codes, 000 to 999. The code is calculated from both shares and both nonces. A nonce is a random number that is used once. The commitment is the SHA-256 hash of both shares and the nonce of Bob’s side. It fixes this nonce before the nonce is shown.`,
		game: 'You are Eve. To Alice’s device you play Bob, and to Bob’s device you play Alice. Alice’s device answers your share with its nonce at once. Only then does it take your commitment, and after that your nonce. Give each device a share of your own, and make both screens show the same code.',
		budget: BUDGET,
		predict: 'Before you run anything, calculate how many different nonces Eve has to try, on average, until a screen shows the code that she wants.',
		notes: [
			FUNCTIONS_NOTE,
			'A nonce has 48 bits here. With a short nonce, a program could take a commitment and try all nonces until one fits.',
			'The numbers are so small that a program could calculate a secret exponent from a share. That is not enough to win: neither device may have the real share of the other one.',
		],
		links: [RFC_6189],
	},
	starter: UNUSED_JAVASCRIPT,
	python: { starter: lateStarter, apiHint: LATE_API },
	worked: {
		source: UNUSED_JAVASCRIPT,
		pythonSource: lateSolution,
		title: 'Finish with Bob’s device first, then search for a nonce',
		prediction: `Every fresh game is won: 100% success, with ${CODES} tried nonces per game on average.`,
		explanation: `You finish with Bob’s device first, so you know the code on Bob’s screen. Then Alice’s device shows its nonce, but it has no commitment from you yet. Now you know everything in her code except your own nonce, and you can still choose this nonce. Each nonce gives the wanted code with a chance of 1 in ${CODES}, so the search needs ${CODES} tries on average. You make the commitment after the search, so it always fits. This check only helps when the commitment arrives before the other side shows its nonce. That is the correct order, and you measure it in the second exercise.`,
	},
	createGame: () => createPairingGame('commitment-late'),
};

export const commitmentFirst: StudentExercise<Secrets> = {
	id: 'pairing-commitment-first',
	label: 'The commitment comes first',
	description:
		'The same devices, the same messages and the same win rule, but now in the correct order. This is a control experiment: change your program so that it fits this order, and measure what is left of the attack.',
	inputHint: INPUT_HINT,
	apiHint: FIRST_API,
	metric: {
		kind: 'recovery',
		explanation: `Success is the percentage of fresh games that you won. The expected rate is 1 win in ${CODES} games, so 10 or 20 games almost always show 0 wins. That does not prove that the chance is zero. Look at the interval, or play more games with the Python kit.`,
	},
	card: {
		construction: 'The same shares, nonces, commitment and three-digit code as in the first exercise.',
		game: 'Alice’s device now answers your share with nothing new. It shows its nonce only when it has your commitment, and then it waits for your nonce. As before, it stops when your nonce does not fit your commitment.',
		budget: BUDGET,
		predict: 'Before you run anything, calculate the chance to win one game, and the chance to win at least one of 10 games.',
		notes: [
			FUNCTIONS_NOTE,
			'Bob’s side is now correct as well: Bob’s device sends its commitment together with its share.',
		],
		links: [RFC_6189],
	},
	starter: UNUSED_JAVASCRIPT,
	python: { starter: firstStarter, apiHint: FIRST_API },
	worked: {
		source: UNUSED_JAVASCRIPT,
		pythonSource: firstSolution,
		title: 'The correct order leaves one guess',
		prediction: `About 1 win in ${CODES} games. In 10 games you see no win with a chance of 99%.`,
		explanation: `Alice’s device shows its nonce only when it has your commitment. So you must choose your nonce before you can calculate her code. When you know her code, it is too late: another nonce does not fit the commitment, and her device stops the pairing. So the code on her screen is one of ${CODES} codes, and you cannot steer it. Bob’s side is the same: his device shows its nonce only after it has yours, so you cannot steer the code on his screen either. Her code is the same as the code on Bob’s screen in about 1 game of ${CODES}. The commitment does not make the attack impossible. It leaves Eve one guess for each pairing, and the length of the code decides how good this guess is.`,
	},
	createGame: () => createPairingGame('commitment-first'),
};

const QUICK_REFERENCE =
	'Keep the name <code>recover</code> and its parameter <code>oracle</code>. End your program with <code>return first_secret, second_secret</code>: two whole numbers (<code>int</code>).';

/** The shared line names oracle.encrypt and oracle.lr, which this game does not have. */
const CALLS_REFERENCE =
	'Each call gives the answer at once, as a dictionary: <code>reply = oracle.send_share_to_bob(share)</code>, then <code>reply["share"]</code>. A program that starts with <code>async def</code> also works, but it must write <code>await</code> before every oracle call.';

export function mountPairingChallenge(panel: HTMLElement): StudentWorkspace {
	panel.classList.add('student-workspace');
	return mountStudentWorkspace(panel, {
		exercises: [commitmentLate, commitmentFirst],
		kind: 'Recover',
		level: 'Advanced',
		heading: 'Challenge',
		kicker: 'STUDENT-WRITTEN PYTHON',
		goal: 'Stand between two devices that pair with a three-digit code, and make both users accept.',
		intro:
			'In section 3, “Eve chooses late” makes both screens show the same code, and “Same attempt, commit first” stops her. Now you write Eve’s program yourself in Python. All messages between Alice’s device and Bob’s device go through your program, and it decides what each device receives. In the first exercise the commitment is sent too late, and in the second exercise it is sent at the right time.',
		rules:
			'Every game makes two new devices with new secret exponents and new nonces. You win a game when all of these are true: both devices have all their messages, your nonce fits your commitment, both screens show the same code, neither device has the real share of the other one, and you return the secrets of both devices. The lab’s own functions calculate the codes, the commitments and the secrets. An exception, a wrong return type, a message out of turn or a timeout stops the run as an error. It is never counted as a win.',
		runtimeHint:
			'Every game starts your program again from the beginning, with two new devices. Your Python and the two devices all run inside this page. A program that needs more than 4 seconds for one game is stopped, and the next run starts clean.',
		traceHint:
			'This shows the messages that your program sent, what each device answered, and why the last game was won or lost.',
		languages: ['python'],
		classroom: {
			title: 'A classroom experiment',
			steps: [
				'In section 3, run “Eve chooses late” and then “Same attempt, commit first”. Say in one sentence why the second attempt fails.',
				'Write the program for the first exercise. Let it print how many nonces it tried. Run 10 games with the Python kit, calculate the average, and compare it with your prediction.',
				'Now change this program: make the commitment before the search, for a fixed nonce. Run it again and explain the text about the last game.',
				'Predict the number of wins in the second exercise for 10 games and for 10,000 games. Run 10 games on the page and 10,000 games with the Python kit.',
				'Calculate the same two values for a code with six digits: the average number of tries in the first exercise, and the chance to win one game in the second exercise.',
			],
			handIn: 'Hand in your two programs, the exported results of both exercises and your answers to the last three steps.',
		},
		defaultTrials: 10,
		maxTrials: 20,
		pythonKit: { href: 'key-exchange-python-kit.zip', label: 'Download the Python kit' },
		exportFilename: 'key-exchange-challenge.json',
		onMount: (mounted) => {
			addNativeKitNotice(mounted);
			// The shared quick reference says that recover() returns bytes. In this lab it returns two numbers.
			for (const item of mounted.querySelectorAll('#student-python-reference li')) {
				const text = item.textContent ?? '';
				if (text.includes('returns bytes')) item.innerHTML = QUICK_REFERENCE;
				else if (text.includes('byte format on the card')) item.remove();
				else if (text.includes('oracle.encrypt(m)')) item.innerHTML = CALLS_REFERENCE;
			}
			// The box with the printed text and the section around it have the same name. One of them needs its own.
			const printed = mounted.querySelector('#student-output');
			printed?.removeAttribute('aria-labelledby');
			printed?.setAttribute('aria-label', 'Printed text');
		},
	});
}
