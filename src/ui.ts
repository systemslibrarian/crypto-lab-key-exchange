// ui.ts — Key Exchange Evolution interactive UI.
//
// Mounts a single `mountApp(root)` that renders the demo. Sections are
// built with the suite-standard classes from style.css; anything genuinely
// new (timeline rail, chips, point displays, attack output) gets a class
// in extra.css that styles in terms of the existing CSS variables.

import {
	DEMO_CURVE,
	HYBRID_LABEL,
	bytesToHex,
	diffieHellman,
	discreteLogAttack,
	ecAdd,
	ecdh,
	encodeDhSecret,
	hybridCombine,
	INFINITY,
	isOnCurve,
	mitmRelay,
	mlkemEncapsulateDemo,
	modPow,
	pointToString,
	type Curve,
	type DhResult,
	type ECPoint,
	type EcdhResult,
	type KemResult,
	type MitmRelayResult,
} from './engine.ts';
import {
	DEPLOYMENTS,
	GENERATIONS,
	GLOSSARY,
	HISTORY,
	REFERENCES,
	SIZES,
	type Generation,
} from './data.ts';
import { renderPuzzles } from './merkle/ui.ts';
import { simulateNumericComparison, type PairingResult, type PairingScenario } from './pairing.ts';

function el<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	className?: string,
	html?: string,
): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (html !== undefined) node.innerHTML = html;
	return node;
}

function clampInt(value: string, min: number, max: number, fallback: number): number {
	const n = parseInt(value, 10);
	if (!Number.isFinite(n)) return fallback;
	return Math.min(max, Math.max(min, n));
}

// Keep the control's label stable and report each copy result next to it.
// The delegated handler also serves chips rendered with new calculations.
function copyChip(value: string, label = 'Copy'): string {
	// HTML-escape the value for the data-attribute and the visible chip.
	const safe = value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
	return `<span class="copy-control"><button type="button" class="copy-chip" data-copy="${safe}" aria-label="Copy ${label} to clipboard">📋 ${label}</button><span class="copy-status" role="status"></span></span>`;
}

// Threat-model chip strip. Every interactive section gets an explicit
// statement of which adversary it does (and does not) protect against.
type Threat = 'passive' | 'active' | 'quantum' | 'migration';
const THREAT_LABEL: Record<Threat, string> = {
	passive: 'Passive eavesdropper',
	active: 'Active MitM',
	quantum: 'Large quantum computer',
	migration: 'Harvest-now-decrypt-later',
};
function threatBadges(protects: Threat[], doesNot: Threat[]): string {
	const yes = protects
		.map((t) => `<span class="threat-chip threat-chip--yes">✓ vs ${THREAT_LABEL[t]}</span>`)
		.join('');
	const no = doesNot
		.map((t) => `<span class="threat-chip threat-chip--no">✗ vs ${THREAT_LABEL[t]}</span>`)
		.join('');
	return `<div class="threat-strip" role="note" aria-label="Threat model for this section">${yes}${no}</div>`;
}

// Standardised "this section uses toy parameters" warning so the caveat
// is visible in every interactive panel, not just buried in prose.
function toyBanner(detail: string): string {
	return `
		<div class="toy-banner" role="note">
			<span class="toy-banner-tag">Toy parameters</span>
			<span class="toy-banner-body">${detail}</span>
		</div>
	`;
}

function wireCopyButtons(root: HTMLElement): void {
	const pending = new WeakSet<HTMLButtonElement>();
	const timers = new WeakMap<HTMLButtonElement, number>();

	root.addEventListener('click', async (e) => {
		const target = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('.copy-chip');
		if (!target || pending.has(target)) return;
		const status = target.parentElement?.querySelector<HTMLElement>('.copy-status');
		if (!status) return;

		pending.add(target);
		window.clearTimeout(timers.get(target));
		status.textContent = '';
		target.classList.remove('copy-chip--ok');

		let copied = false;
		try {
			await navigator.clipboard.writeText(target.dataset.copy ?? '');
			copied = true;
		} catch {
			// The displayed value is still available for manual copying.
		} finally {
			pending.delete(target);
		}
		if (!root.contains(target)) return;

		const fullKemResult = target.closest('#kem-output')?.querySelector<HTMLDetailsElement>('#kem-full-bytes');
		if (!copied && fullKemResult) {
			fullKemResult.open = true;
			status.textContent = 'Could not copy. Select the value under “Full ML-KEM result bytes”.';
			return;
		}
		status.textContent = copied ? 'Copied.' : 'Could not copy.';
		target.classList.toggle('copy-chip--ok', copied);
		timers.set(target, window.setTimeout(() => {
			status.textContent = '';
			target.classList.remove('copy-chip--ok');
			timers.delete(target);
		}, 1400));
	});
}

// ---------- 1. Hero ----------------------------------------------------------

function renderHero(): HTMLElement {
	const hero = el('header', 'cl-hero');
	// The #theme-toggle button is hidden by the shared topbar (its toggle
	// replaces it) but must stay in the DOM so initThemeToggle() keeps working.
	hero.innerHTML = `
		<button id="theme-toggle" class="theme-toggle" type="button" aria-label="Switch to light mode">🌙</button>
		<div class="cl-hero-main">
			<h1 class="cl-hero-title">Key Exchange</h1>
			<p class="cl-hero-sub">DH · ECDH · X25519 · ML-KEM · Hybrid</p>
			<p class="cl-hero-desc">Walk the five generations of agreeing on a shared secret over an open channel. Run live DH and ECDH, trace ML-KEM encapsulation, and compare the classroom hybrid calculation with X25519MLKEM768 in TLS.</p>
		</div>
		<aside class="cl-hero-why" aria-label="Why it matters">
			<span class="cl-hero-why-label">WHY IT MATTERS</span>
			<p class="cl-hero-why-text">Quantum computers exist today. A fault-tolerant machine can still be too small or slow for Q-Day, when it could compromise an exchange like X25519 at real key sizes. Hybrid TLS adds an ML-KEM secret as a hedge for session confidentiality under the protocol’s security assumptions.</p>
		</aside>
	`;
	return hero;
}

function renderChallengeCallout(): HTMLElement {
	const callout = el('aside', 'challenge-callout');
	callout.setAttribute('aria-label', 'Student challenge');
	callout.innerHTML = '<a href="#challenge">🎯 Challenge — write your own attack in Python and measure it →</a>';
	return callout;
}

// ---------- 2. Generation timeline -------------------------------------------

function renderTimeline(): HTMLElement {
	const section = el('section', 'lab-section');
	section.id = 'generations';
	section.setAttribute('aria-labelledby', 'generations-heading');

	const header = el('div', 'section-heading-row');
	header.innerHTML = `
		<div>
			<p class="section-kicker">Section · 1</p>
			<h2 id="generations-heading">Five generations</h2>
			<p class="panel-copy">Click a generation to see its mechanic, the hard problem it leans on, the typical key size, what drove the next move, and how it fares against quantum.</p>
		</div>
	`;
	section.appendChild(header);

	const list = el('div', 'gen-rail');
	list.setAttribute('role', 'tablist');
	list.setAttribute('aria-label', 'Generations of key exchange');

	const panelId = 'gen-detail-panel';
	const detail = el('div', 'gen-detail');
	detail.id = panelId;
	detail.setAttribute('role', 'tabpanel');
	detail.tabIndex = 0;

	const buttons: HTMLButtonElement[] = GENERATIONS.map((gen, idx) => {
		const btn = el('button', 'gen-pill');
		btn.type = 'button';
		btn.id = `gen-tab-${gen.id}`;
		btn.setAttribute('role', 'tab');
		btn.setAttribute('aria-selected', 'false');
		btn.setAttribute('aria-controls', panelId);
		btn.tabIndex = -1;
		btn.dataset.id = gen.id;
		btn.innerHTML = `
			<span class="gen-pill-year">${gen.year}</span>
			<span class="gen-pill-name">${gen.name}</span>
			<span class="gen-pill-chip ${gen.usesPqKem ? 'chip-safe' : 'chip-broken'}">${gen.usesPqKem ? 'Uses PQ KEM' : 'Vulnerable to Shor'}</span>
		`;
		btn.addEventListener('click', () => select(idx));
		btn.addEventListener('keydown', (e: KeyboardEvent) => {
			const last = buttons.length - 1;
			let next = -1;
			if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = idx === last ? 0 : idx + 1;
			else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = idx === 0 ? last : idx - 1;
			else if (e.key === 'Home') next = 0;
			else if (e.key === 'End') next = last;
			if (next >= 0) {
				e.preventDefault();
				select(next);
				buttons[next]!.focus();
			}
		});
		return btn;
	});

	buttons.forEach((b) => list.appendChild(b));
	section.appendChild(list);
	section.appendChild(detail);

	function select(idx: number): void {
		buttons.forEach((b, i) => {
			const active = i === idx;
			b.classList.toggle('is-active', active);
			b.setAttribute('aria-selected', String(active));
			b.tabIndex = active ? 0 : -1;
		});
		const gen = GENERATIONS[idx]!;
		detail.innerHTML = renderGenerationDetail(gen);
		detail.setAttribute('aria-labelledby', `gen-tab-${gen.id}`);
	}

	select(0);
	return section;
}

function renderGenerationDetail(g: Generation): string {
	const chip = g.usesPqKem
		? `<span class="gen-pill-chip chip-safe">Uses a post-quantum KEM</span>`
		: `<span class="gen-pill-chip chip-broken">Broken by Shor</span>`;
	return `
		<div class="gen-detail-head">
			<div>
				<p class="hero-metric-label">${g.year} · ${g.name}</p>
				<h3>${g.name}</h3>
			</div>
			${chip}
		</div>
		<dl class="gen-dl">
			<dt>Mechanic</dt><dd>${g.mechanic}</dd>
			<dt>Hard problem</dt><dd>${g.hardProblem}</dd>
			<dt>Key size</dt><dd>${g.keySize}</dd>
			<dt>What drove the next move</dt><dd>${g.drove}</dd>
			<dt>Quantum threat</dt><dd>${g.threat}</dd>
		</dl>
	`;
}

// ---------- 3. DH playground -------------------------------------------------

function renderDhPlayground(): { section: HTMLElement; sharedSecret: () => number | null } {
	const section = el('section', 'lab-section');
	section.id = 'dh';
	section.setAttribute('aria-labelledby', 'dh-heading');

	section.innerHTML = `
		<div class="section-heading-row">
			<div>
				<p class="section-kicker">Section · 2</p>
				<h2 id="dh-heading">Live Diffie–Hellman</h2>
				<p class="panel-copy">Pick a small prime <code>p</code>, a multiplicative-group base <code>g</code>, and Alice’s and Bob’s secret exponents. The powers of <code>g</code> stay in the subgroup it generates. Agreement demonstrates the algebra. It does not establish security for these classroom inputs.</p>
			</div>
		</div>
		${threatBadges([], ['passive', 'active', 'quantum'])}
		${toyBanner('The standardized TLS FFDHE groups use primes from 2,048 to 8,192 bits. This demo uses primes of at most four decimal digits so you can see the arithmetic.')}
		<div class="kx-inputs" role="group" aria-label="Diffie–Hellman inputs">
			<label>
				<span>Prime <code>p</code></span>
				<input type="number" id="dh-p" min="3" max="9973" value="23" />
			</label>
			<label>
				<span>Base <code>g</code></span>
				<input type="number" id="dh-g" min="2" value="5" />
			</label>
			<label>
				<span>Alice secret <code>a</code></span>
				<input type="number" id="dh-a" min="1" value="6" />
			</label>
			<label>
				<span>Bob secret <code>b</code></span>
				<input type="number" id="dh-b" min="1" value="15" />
			</label>
		</div>
		<div id="dh-output" class="kx-output" aria-live="polite"></div>
		<div class="kx-actions">
			<button id="dh-attack" class="tab-button" type="button">Break it (brute-force discrete log)</button>
		</div>
		<div id="dh-attack-output" class="attack-output" aria-live="polite"></div>
		<details id="dh-strength-reference" class="kx-footnote">
			<summary>How NIST compares finite-field parameters</summary>
			<ul>
				<li>A 1,024-bit modulus with a 160-bit subgroup is rated at most 80 bits. That strength is no longer approved for applying cryptographic protection to federal information.</li>
				<li>A 2,048-bit modulus with a 224-bit subgroup is rated at 112 bits.</li>
			</ul>
			<p>These are comparable classical security strengths for parameter pairs. The modulus size alone does not determine the rating. The table in the classroom search reports trial counts under a separate model. <a href="https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-57pt1r5.pdf" target="_blank" rel="noopener noreferrer">NIST SP 800-57 Part 1 Rev. 5, §5.6.1.1, Table 2</a>.</p>
		</details>
	`;

	const pInput = section.querySelector<HTMLInputElement>('#dh-p')!;
	const gInput = section.querySelector<HTMLInputElement>('#dh-g')!;
	const aInput = section.querySelector<HTMLInputElement>('#dh-a')!;
	const bInput = section.querySelector<HTMLInputElement>('#dh-b')!;
	const output = section.querySelector<HTMLElement>('#dh-output')!;
	const attackBtn = section.querySelector<HTMLButtonElement>('#dh-attack')!;
	const attackOut = section.querySelector<HTMLElement>('#dh-attack-output')!;

	let result: DhResult | null = null;
	const inputs = [pInput, gInput, aInput, bInput];

	function read(): DhResult | { fields: HTMLInputElement[]; message: string } {
		const p = pInput.valueAsNumber;
		if (!Number.isInteger(p) || p < 3 || p > 9973) {
			return { fields: [pInput], message: 'Enter a whole-number prime p from 3 to 9,973.' };
		}
		for (let divisor = 2; divisor * divisor <= p; divisor++) {
			if (p % divisor === 0) {
				return { fields: [pInput], message: `${p} is composite. Enter a prime p.` };
			}
		}
		const g = gInput.valueAsNumber;
		if (!Number.isInteger(g) || g < 2 || g >= p) {
			return { fields: [gInput], message: 'Enter a whole-number base g from 2 to p−1.' };
		}
		const invalidExponents = [aInput, bInput].filter(({ valueAsNumber }) =>
			!Number.isInteger(valueAsNumber) || valueAsNumber < 1 || valueAsNumber >= p);
		if (invalidExponents.length > 0) {
			return { fields: invalidExponents, message: 'Enter whole-number secret exponents from 1 to p−1.' };
		}
		return diffieHellman(p, g, aInput.valueAsNumber, bInput.valueAsNumber);
	}

	function rerun(): void {
		const next = read();
		const error = 'message' in next ? next : null;
		for (const input of inputs) {
			if (error?.fields.includes(input)) {
				input.setAttribute('aria-invalid', 'true');
				input.setAttribute('aria-describedby', output.id);
			} else {
				input.removeAttribute('aria-invalid');
				input.removeAttribute('aria-describedby');
			}
		}
		if ('message' in next) {
			result = null;
			output.textContent = next.message;
		} else {
			result = next;
			output.innerHTML = renderDhResult(next);
		}
		attackBtn.disabled = result === null;
		attackOut.replaceChildren();
		window.dispatchEvent(new CustomEvent('kx-state-changed'));
	}

	inputs.forEach((input) => input.addEventListener('input', rerun));

	attackBtn.addEventListener('click', () => {
		if (!result) return;
		const { p, g, a, A } = result;
		const recovered = discreteLogAttack(g, A, p);
		// Re-run with a counter so we can show how many operations the
		// brute force actually took.
		let iterations = 0;
		for (let x = 1; x < p; x++) {
			iterations++;
			if (modPow(g, x, p) === A) break;
		}
		attackOut.innerHTML = renderDhAttack(recovered, a, A, g, p, iterations);
	});

	rerun();
	return { section, sharedSecret: () => result?.sharedFromAlice ?? null };
}

function renderDhResult(r: DhResult): string {
	const boundaryShare = [r.A, r.B].some(share => share === 1 || share === r.p - 1);
	const status = r.agree
		? `<span class="scenario-status--valid">✓ Both sides agree</span>`
		: `<span class="scenario-status--invalid">✗ Disagree (bad inputs)</span>`;
	return `
		<div class="kx-grid">
			<div class="kx-side">
				<p class="hero-metric-label">Alice</p>
				<p class="mono-inline">A = g<sup>a</sup> mod p = ${r.g}<sup>${r.a}</sup> mod ${r.p} = <strong>${r.A}</strong></p>
				<p class="mono-inline">shared = B<sup>a</sup> mod p = ${r.B}<sup>${r.a}</sup> mod ${r.p} = <strong>${r.sharedFromAlice}</strong> ${copyChip(String(r.sharedFromAlice), 'shared')}</p>
			</div>
			<div class="kx-side">
				<p class="hero-metric-label">Bob</p>
				<p class="mono-inline">B = g<sup>b</sup> mod p = ${r.g}<sup>${r.b}</sup> mod ${r.p} = <strong>${r.B}</strong></p>
				<p class="mono-inline">shared = A<sup>b</sup> mod p = ${r.A}<sup>${r.b}</sup> mod ${r.p} = <strong>${r.sharedFromBob}</strong> ${copyChip(String(r.sharedFromBob), 'shared')}</p>
			</div>
		</div>
		${renderDhWhyMatch(r)}
		<p class="kx-footnote">This number is the raw Diffie–Hellman shared secret. TLS 1.3 derives traffic keys from its key schedule and the handshake transcript.</p>
		<p class="kx-status">${status}</p>
		${boundaryShare ? `<p class="kx-footnote">TLS FFDHE rejects a public share of 1 or p−1. The numbers here still show the arithmetic on your classroom inputs. See <a href="https://www.rfc-editor.org/rfc/rfc7919.html#section-5.1">RFC 7919 §5.1</a>.</p>` : ''}
	`;
}

// The single most important intuition in DH: WHY two people who never shared a
// secret arrive at the same number. Neither exponentiation on its own explains
// it — the reason is that the two exponent towers commute to the SAME g^(ab).
// We render Alice's tower and Bob's tower side by side and collapse both to
// g^(a·b), highlighting the exponents so the commutativity is the visible fact,
// not the green checkmark below it.
function renderDhWhyMatch(r: DhResult): string {
	const ab = r.a * r.b;
	// g^(ab) mod p, computed directly, must equal both shared values — this is
	// the number both towers land on. Shown so the learner can verify by hand.
	const gab = modPow(r.g, ab, r.p);
	const agreeReal = gab === r.sharedFromAlice && gab === r.sharedFromBob;
	return `
		<div class="dh-why" role="note" aria-label="Why Alice and Bob compute the same secret">
			<p class="dh-why-title">Why do they match? Follow the exponents.</p>
			<div class="dh-why-rows">
				<p class="dh-why-row">
					<span class="dh-why-who">Alice takes Bob's B and raises it to <em>a</em>:</span>
					<span class="dh-why-math">B<sup>a</sup> = (g<sup class="expo expo-b">b</sup>)<sup class="expo expo-a">a</sup> = g<sup class="expo"><span class="expo-b">b</span>·<span class="expo-a">a</span></sup></span>
				</p>
				<p class="dh-why-row">
					<span class="dh-why-who">Bob takes Alice's A and raises it to <em>b</em>:</span>
					<span class="dh-why-math">A<sup>b</sup> = (g<sup class="expo expo-a">a</sup>)<sup class="expo expo-b">b</sup> = g<sup class="expo"><span class="expo-a">a</span>·<span class="expo-b">b</span></sup></span>
				</p>
				<p class="dh-why-collapse">
					<span class="dh-why-math">Multiplying exponents commutes: <span class="expo-a">${r.a}</span>·<span class="expo-b">${r.b}</span> = <span class="expo-b">${r.b}</span>·<span class="expo-a">${r.a}</span> = ${ab},
					so both are <strong>g<sup class="expo">a·b</sup> = ${r.g}<sup>${ab}</sup> mod ${r.p} = ${gab}</strong>.</span>
				</p>
			</div>
			<p class="dh-why-foot ${agreeReal ? 'scenario-status--valid' : 'scenario-status--invalid'}">
				${agreeReal
					? '✓ Both peers compute g^(a·b) without sending it. With these tiny parameters, an observer can also derive it from the public shares.'
					: '✗ Inputs out of range for this identity — pick a, b in [1, p−1].'}
			</p>
		</div>
	`;
}

function renderDhAttack(
	recovered: number | null,
	real: number,
	A: number,
	g: number,
	p: number,
	iterations: number,
): string {
	if (recovered === null) {
		return `<p class="scenario-status--invalid">Brute force found no exponent — check inputs (g should be a generator mod p).</p>`;
	}
	const matches = recovered === real;
	// Illustrate elapsed time at a fixed hypothetical classroom trial rate.
	const opsPerSec = 1e9;
	function fmtTime(ops: number): string {
		const sec = ops / opsPerSec;
		if (sec < 1e-6) return `< 1 µs`;
		if (sec < 1e-3) return `< 1 ms`;
		if (sec < 1) return `${(sec * 1000).toFixed(1)} ms`;
		if (sec < 60) return `${sec.toFixed(1)} s`;
		if (sec < 3600) return `${(sec / 60).toFixed(1)} min`;
		if (sec < 86400) return `${(sec / 3600).toFixed(1)} h`;
		if (sec < 86400 * 365) return `${(sec / 86400).toFixed(1)} days`;
		return `${(sec / (86400 * 365)).toFixed(1)} years`;
	}
	function fmtOps(ops: number): string {
		if (ops < 1e6) return ops.toLocaleString();
		return ops.toExponential(1);
	}
	const tiers = [
		{ label: 'Your demo run', bits: Math.ceil(Math.log2(p)), ops: iterations, here: true },
		{ label: '32-bit prime (trial-count upper bound)', bits: 32, ops: 2 ** 32, here: false },
		{ label: '64-bit prime (trial-count upper bound)', bits: 64, ops: 2 ** 64, here: false },
	];
	const rows = tiers
		.map(
			(t) => `
		<tr class="${t.here ? 'scale-row scale-row--here' : 'scale-row'}">
			<td>${t.here ? '<strong>← you are here</strong> ' : ''}${t.label}</td>
			<td class="mono-cell">${t.bits} bits</td>
			<td class="mono-cell">${fmtOps(t.ops)}</td>
			<td class="mono-cell">${fmtTime(t.ops)}</td>
		</tr>
	`,
		)
		.join('');
	return `
		<div class="attack-card">
			<p class="hero-metric-label">Eve, watching the wire</p>
			<p class="mono-inline">Observed: g=${g}, p=${p}, A=${A}</p>
			<p class="mono-inline">Brute force: try x = 1, 2, … until g<sup>x</sup> mod p = A</p>
			<p class="mono-inline">Recovered Alice’s secret: <strong>x = ${recovered}</strong> ${matches ? '✓' : '(matches a different exponent in same residue class)'}</p>
			<p class="mono-inline">Iterations needed: <strong>${iterations}</strong></p>
			<h3 class="attack-table-heading">How this scales</h3>
			<div class="table-shell" tabindex="0" role="region" aria-label="Discrete-log brute-force scaling table">
				<table class="math-table scale-table">
					<thead><tr><th>Setting</th><th>Prime size</th><th>Trials</th><th>Illustration at 10⁹ trials/s</th></tr></thead>
					<tbody>${rows}</tbody>
				</table>
			</div>
			<p class="kx-footnote">The first row counts the trials in this classroom run. The next two rows bound a naive enumeration by the size of the finite field. A smaller subgroup or earlier match can end the search sooner. The time column assumes a fixed trial rate for illustration. See the separate NIST parameter comparison below.</p>
		</div>
	`;
}

// ---------- 3b. MitM panel ---------------------------------------------------

// The classic critique of textbook DH: confidentiality against a passive
// eavesdropper, NOTHING about authentication. Eve sits in the middle and
// runs TWO DH exchanges — Alice ↔ Eve and Eve ↔ Bob — so each end thinks
// they share a secret with the other, but really they share a secret with
// Eve. Alice and Bob never compute the same value.
function renderMitm(): HTMLElement {
	const section = el('section', 'lab-section');
	section.id = 'mitm';
	section.setAttribute('aria-labelledby', 'mitm-heading');

	section.innerHTML = `
		<div class="section-heading-row">
			<div>
				<p class="section-kicker">Section · 3</p>
				<h2 id="mitm-heading">What DH does NOT give you</h2>
				<p class="panel-copy">With suitable parameters and private exponents, Diffie–Hellman can keep the shared secret hidden from a passive observer. The tiny group here offers no such secrecy. Basic DH does not authenticate either peer, so an active attacker can substitute shares.</p>
			</div>
		</div>
		${threatBadges([], ['active'])}
		<div class="kx-inputs" role="group" aria-label="MitM inputs">
			<label>
				<span>Prime <code>p</code></span>
				<input type="number" id="mitm-p" min="3" max="9973" value="23" />
			</label>
			<label>
				<span>Generator <code>g</code></span>
				<input type="number" id="mitm-g" min="2" value="5" />
			</label>
			<label>
				<span>Alice secret <code>a</code></span>
				<input type="number" id="mitm-a" min="1" value="6" />
			</label>
			<label>
				<span>Bob secret <code>b</code></span>
				<input type="number" id="mitm-b" min="1" value="15" />
			</label>
			<label>
				<span>Eve→Alice <code>e₁</code></span>
				<input type="number" id="mitm-e1" min="1" value="4" />
			</label>
			<label>
				<span>Eve→Bob <code>e₂</code></span>
				<input type="number" id="mitm-e2" min="1" value="11" />
			</label>
		</div>
		<div id="mitm-output" class="kx-output" aria-live="polite"></div>
		<h3 class="mitm-relay-heading">Now make Eve <em>do</em> something with it</h3>
		<p class="panel-copy">Two different numbers is the diagnosis, not the damage. Give Alice a message and watch Eve
			decrypt it with the key she just tricked Alice into sharing, then re-encrypt it to Bob under <em>his</em> key —
			so Bob's decryption succeeds and neither end sees anything wrong. Then run the identical attack with Alice configured to verify <strong>Bob’s signed share</strong>.</p>
		${toyBanner(
			'The AES-256-GCM below is real WebCrypto, but its key is HKDF-derived from a DH value in this toy group — with p = 23 that is under 5 bits, so the key is guessable on its own. Eve’s advantage here comes from the key substitution, not the key size; production DH uses 2048-bit primes and X25519 uses a 255-bit curve.',
		)}
		<div class="kx-inputs" role="group" aria-label="Relay inputs">
			<label class="kx-input-wide">
				<span>Alice’s message</span>
				<input type="text" id="mitm-msg" value="Attack at dawn. Bring the ledger. — Alice" />
			</label>
			<label class="kx-input-check">
				<input type="checkbox" id="mitm-tamper" />
				<span>Eve rewrites it before relaying</span>
			</label>
		</div>
		<div class="kx-actions">
			<button id="mitm-relay" class="tab-button" type="button">Relay it — unauthenticated</button>
			<button id="mitm-authrun" class="tab-button" type="button">Require Bob’s signed share</button>
		</div>
		<p class="kx-footnote" id="mitm-signature-scope"><strong>What the signature covers.</strong> Alice starts with Bob’s trusted Ed25519 verification key and checks a signature on his share. Bob does not authenticate Alice. This comparison checks one substituted share. SSH gives an example of wider transcript binding: the server signs an exchange hash covering both DH shares, the host key, both version strings, both key-exchange initialization messages, and the DH shared secret. See <a href="https://www.rfc-editor.org/rfc/rfc4253.html#section-8">RFC 4253 §8</a>. SSH handles client authentication separately in <a href="https://www.rfc-editor.org/rfc/rfc4252.html#section-1">RFC 4252 §1</a>.</p>
		<div id="mitm-relay-output" class="attack-output" aria-live="polite"></div>
		<div id="pairing-panel" class="pairing-panel">
			<h3 id="pairing-heading">What if the devices show the same short code?</h3>
			<p class="panel-copy">Alice and Bob can compare a number on their screens instead of relying on a pre-known signing key. An active relay can still choose the public keys each device sees. Try what happens when Eve can choose her last nonce <em>after</em> seeing the other side's number, then bind her choice <em>before</em> the nonce exchange.</p>
			${toyBanner('This is a three-digit teaching model with a non-cryptographic display function and fixed example nonces so a bounded search finishes in the browser. The commitment is SHA-256. Bluetooth LE Secure Connections uses fresh 128-bit nonces, P-256, its specified f4/g functions, and a six-digit comparison. This panel is not a Bluetooth implementation or a claim that compliant pairing is broken.')}
			<div class="kx-actions" role="group" aria-label="Pairing comparison scenarios">
				<button class="tab-button" type="button" data-pairing="honest">Honest exchange</button>
				<button class="tab-button" type="button" data-pairing="adaptive">Eve chooses late</button>
				<button class="tab-button" type="button" data-pairing="committed">Same attempt, commit first</button>
			</div>
			<div id="pairing-output" class="attack-output" aria-live="polite" aria-atomic="true">
				<p class="kx-footnote">Choose a scenario to compare the displayed codes and the commitment check.</p>
			</div>
			<p class="kx-footnote">Source: <a href="https://www.bluetooth.com/wp-content/uploads/Files/Specification/HTML/Core_v6.3/out/en/host/security-manager-specification.html" target="_blank" rel="noopener noreferrer">Bluetooth Core Specification v6.3 (5 May 2026), Security Manager §2.3.5.6.2</a>. Its order binds the public keys and nonce before reveal; a failed commitment or unequal codes aborts pairing.</p>
		</div>
	`;

	const fields = ['p', 'g', 'a', 'b', 'e1', 'e2'] as const;
	const inputs = Object.fromEntries(
		fields.map((f) => [f, section.querySelector<HTMLInputElement>(`#mitm-${f}`)!]),
	) as Record<(typeof fields)[number], HTMLInputElement>;
	const output = section.querySelector<HTMLElement>('#mitm-output')!;
	const msgInput = section.querySelector<HTMLInputElement>('#mitm-msg')!;
	const tamperInput = section.querySelector<HTMLInputElement>('#mitm-tamper')!;
	const relayBtn = section.querySelector<HTMLButtonElement>('#mitm-relay')!;
	const authBtn = section.querySelector<HTMLButtonElement>('#mitm-authrun')!;
	const relayOut = section.querySelector<HTMLElement>('#mitm-relay-output')!;
	const pairingOut = section.querySelector<HTMLElement>('#pairing-output')!;
	const pairingBtns = section.querySelectorAll<HTMLButtonElement>('[data-pairing]');
	let relayRevision = 0;

	function clearRelayResult(): void {
		relayRevision++;
		relayOut.replaceChildren();
	}

	function rerun(): void {
		clearRelayResult();
		const p = clampInt(inputs.p.value, 3, 9973, 23);
		const g = clampInt(inputs.g.value, 2, p - 1, 5);
		const a = clampInt(inputs.a.value, 1, p - 1, 6);
		const b = clampInt(inputs.b.value, 1, p - 1, 15);
		const e1 = clampInt(inputs.e1.value, 1, p - 1, 4);
		const e2 = clampInt(inputs.e2.value, 1, p - 1, 11);

		// Honest values each party WOULD compute on a clean wire.
		const A = modPow(g, a, p);
		const B = modPow(g, b, p);
		// Eve's substituted public values, masquerading as Bob/Alice.
		const E1 = modPow(g, e1, p); // Eve's "I am Bob" key, sent to Alice
		const E2 = modPow(g, e2, p); // Eve's "I am Alice" key, sent to Bob
		// What each end computes after Eve's swap.
		const aliceShared = modPow(E1, a, p); // Alice thinks: g^(a·b); really: g^(a·e1)
		const bobShared = modPow(E2, b, p); // Bob thinks: g^(b·a); really: g^(b·e2)
		// What Eve computes — both halves, because she knows e1 and e2.
		const eveWithAlice = modPow(A, e1, p); // = g^(a·e1) = Alice's view
		const eveWithBob = modPow(B, e2, p); // = g^(b·e2) = Bob's view

		const matchAlice = aliceShared === eveWithAlice;
		const matchBob = bobShared === eveWithBob;
		const aliceBob = aliceShared === bobShared;

		output.innerHTML = `
			<div class="mitm-diagram" aria-hidden="true">
				<div class="mitm-party mitm-party--alice">
					<p class="hero-metric-label">Alice</p>
					<p class="mono-inline">sees “Bob's” key: E₁ = ${E1}</p>
					<p class="mono-inline">computes: <strong>${aliceShared}</strong></p>
				</div>
				<div class="mitm-party mitm-party--eve">
					<p class="hero-metric-label">Eve (in the middle)</p>
					<p class="mono-inline">with Alice: A<sup>e₁</sup> = <strong>${eveWithAlice}</strong></p>
					<p class="mono-inline">with Bob: B<sup>e₂</sup> = <strong>${eveWithBob}</strong></p>
				</div>
				<div class="mitm-party mitm-party--bob">
					<p class="hero-metric-label">Bob</p>
					<p class="mono-inline">sees “Alice's” key: E₂ = ${E2}</p>
					<p class="mono-inline">computes: <strong>${bobShared}</strong></p>
				</div>
			</div>
			<dl class="mitm-checks">
				<dt>Alice's secret matches what Eve has</dt>
				<dd class="${matchAlice ? 'scenario-status--invalid' : 'scenario-status--valid'}">${matchAlice ? '✗ Eve can decrypt Alice→Bob' : '✓ Mismatch (good for Alice)'}</dd>
				<dt>Bob's secret matches what Eve has</dt>
				<dd class="${matchBob ? 'scenario-status--invalid' : 'scenario-status--valid'}">${matchBob ? '✗ Eve can decrypt Bob→Alice' : '✓ Mismatch (good for Bob)'}</dd>
				<dt>Alice and Bob computed the same secret</dt>
				<dd class="${aliceBob ? '' : 'scenario-status--invalid'}">${aliceBob ? 'Same numerical value. Agreement alone does not authenticate either peer.' : '✗ Different secrets — they are talking to Eve, not each other'}</dd>
			</dl>
		`;
	}

	// Run the relay for real. Both buttons mount the SAME key substitution; the
	// only difference is whether Alice checks the Ed25519 signature over the key
	// share she was handed.
	async function runRelay(authenticated: boolean, btn: HTMLButtonElement): Promise<void> {
		const p = clampInt(inputs.p.value, 3, 9973, 23);
		const g = clampInt(inputs.g.value, 2, p - 1, 5);
		const a = clampInt(inputs.a.value, 1, p - 1, 6);
		const b = clampInt(inputs.b.value, 1, p - 1, 15);
		const e1 = clampInt(inputs.e1.value, 1, p - 1, 4);
		const e2 = clampInt(inputs.e2.value, 1, p - 1, 11);
		clearRelayResult();
		const revision = relayRevision;
		btn.disabled = true;
		btn.setAttribute('aria-busy', 'true');
		try {
			const r = await mitmRelay({
				p,
				g,
				a,
				b,
				e1,
				e2,
				message: msgInput.value,
				authenticated,
				substitute: true,
				tamper: tamperInput.checked,
			});
			if (revision === relayRevision) relayOut.innerHTML = renderRelayResult(r);
		} catch (err) {
			if (revision === relayRevision) {
				const error = el('p', 'scenario-status--invalid');
				error.textContent = `Relay failed: ${(err as Error).message}`;
				relayOut.replaceChildren(error);
			}
		} finally {
			btn.disabled = false;
			btn.removeAttribute('aria-busy');
		}
	}

	relayBtn.addEventListener('click', () => {
		void runRelay(false, relayBtn);
	});
	authBtn.addEventListener('click', () => {
		void runRelay(true, authBtn);
	});
	for (const btn of pairingBtns) {
		btn.addEventListener('click', async () => {
			for (const candidate of pairingBtns) candidate.disabled = true;
			pairingOut.setAttribute('aria-busy', 'true');
			try {
				const result = await simulateNumericComparison(btn.dataset.pairing as PairingScenario);
				pairingOut.innerHTML = renderPairingResult(result);
			} catch (err) {
				pairingOut.textContent = `Pairing model failed: ${(err as Error).message}`;
			} finally {
				pairingOut.removeAttribute('aria-busy');
				for (const candidate of pairingBtns) candidate.disabled = false;
			}
		});
	}

	Object.values(inputs).forEach((i) => i.addEventListener('input', rerun));
	msgInput.addEventListener('input', clearRelayResult);
	tamperInput.addEventListener('change', clearRelayResult);
	rerun();
	return section;
}

function renderPairingResult(r: PairingResult): string {
	const verdict = r.scenario === 'honest'
		? '✓ Honest exchange: codes match and the commitment verifies'
		: r.aborted
			? '✓ Commitment mismatch: Alice aborts before approving the code'
			: '✗ Same short code, two different key-share transcripts';
	const explanation = r.scenario === 'honest'
		? 'Alice and Bob saw each other’s real public shares. They independently computed the same displayed value from the same shares and nonces.'
		: r.aborted
			? `Eve committed to nonce ${r.initialEveNonce} before Alice disclosed hers. Her later choice ${r.revealedEveNonce} would make the toy codes match, but it does not match the SHA-256 commitment, so the comparison cannot be accepted.`
			: `Eve used ${r.searchTrials} trial nonce${r.searchTrials === 1 ? '' : 's'} after learning Alice’s nonce. The toy codes match even though Eve substituted different public shares on the two legs. A number checked without binding the preceding transcript is insufficient.`;
	return `
		<div class="attack-card pairing-result">
			<p class="hero-metric-label" id="pairing-verdict">${verdict}</p>
			<dl class="mitm-checks">
				<dt>${r.aborted ? 'Alice’s would-be code (never displayed)' : 'Alice’s displayed code'}</dt><dd class="mono-inline" id="pairing-alice-code">${r.aliceCode}</dd>
				<dt>Bob’s displayed code</dt><dd class="mono-inline" id="pairing-bob-code">${r.bobCode}</dd>
				${r.sharesSubstituted ? `<dt>Alice’s code if Eve keeps her early nonce</dt><dd class="mono-inline" id="pairing-initial-code">${r.initialAliceCode}</dd>` : ''}
				<dt>Different key-share transcripts?</dt><dd>${r.sharesSubstituted ? 'yes — Eve has two legs' : 'no — one honest exchange'}</dd>
				<dt>Commitment verified before comparison?</dt><dd id="pairing-commitment">${r.commitmentValid === null ? 'not checked' : r.commitmentValid ? 'yes' : 'no — changed nonce'}</dd>
				<dt>Device proceeds?</dt><dd id="pairing-proceeds">${r.aborted ? 'no — abort' : 'yes in this model'}</dd>
			</dl>
			<p class="kx-footnote">${explanation}</p>
			${r.commitmentHex ? `<p class="mono-inline pairing-digest">Committed SHA-256: ${r.commitmentHex}</p>` : ''}
			<p class="kx-footnote">${r.aborted ? 'The matching code above is hypothetical: Alice aborts at the commitment check before displaying or approving it. ' : ''}The fixed nonces make these three runs comparable. A real retry needs fresh random nonces; the three-digit search frequency and toy digest say nothing about Bluetooth’s six-digit attack probability.</p>
		</div>
	`;
}

// Renders ONLY values the run computed: the two AES keys HKDF-derived from this
// run's DH values, the real ciphertexts, the plaintexts each party's key
// actually recovered, and the real Ed25519 verification results.
function renderRelayResult(r: MitmRelayResult): string {
	const sigRows = `
		<dl class="mitm-checks">
			<dt>Key share Alice received</dt>
			<dd class="${r.shareSubstituted ? 'scenario-status--invalid' : 'scenario-status--valid'}">${r.offeredToAlice}${r.shareSubstituted ? ` — Eve’s, not Bob’s (B = ${r.B})` : ' — genuine'}</dd>
			<dt>Did Alice check its signature?</dt>
			<dd class="${r.signatureChecked ? 'scenario-status--valid' : 'scenario-status--invalid'}">${r.signatureChecked ? 'Alice requires signed key shares from Bob' : '✗ accepted on sight'}</dd>
			<dt>Ed25519 verify against Bob’s identity key</dt>
			<dd class="${r.signatureWouldVerify ? 'scenario-status--valid' : 'scenario-status--invalid'}">${r.signatureWouldVerify ? '✓ VALID' : '✗ INVALID'}${r.signatureChecked ? '' : ' — computed here, but Alice never ran it'}</dd>
			<dt>Control: same check over Bob’s genuine share</dt>
			<dd class="${r.genuineShareVerifies ? 'scenario-status--valid' : 'scenario-status--invalid'}">${r.genuineShareVerifies ? '✓ VALID' : '✗ INVALID'}</dd>
		</dl>
	`;

	if (r.aborted) {
		return `
			<div class="attack-card">
				<p class="hero-metric-label" id="mitm-verdict">✓ Substituted share rejected — Alice sent nothing</p>
				${sigRows}
				<p class="kx-footnote">${r.abortReason ?? ''}</p>
				<p class="kx-footnote">Eve decrypted: <strong id="mitm-eve-read">nothing</strong>. Bob read: <strong id="mitm-bob-read">nothing</strong>.
					The same check returns VALID for Bob’s genuine share. To compare the two modes, keep the group, exponents and message the same.
					The result shows how Alice handled this share using Bob’s trusted verification key.</p>
			</div>
		`;
	}

	return `
		<div class="attack-card">
			<p class="hero-metric-label" id="mitm-verdict">${
				r.eveRecovered !== null
					? '✗ Eve read the message — and Bob’s decryption still succeeded'
					: '✓ Eve’s key did not open the ciphertext'
			}</p>
			${sigRows}
			<dl class="mitm-checks">
				<dt>Alice’s AES key (HKDF over ${r.aliceShared})</dt>
				<dd class="mono-inline">${shortHex(r.aliceLegKeyHex ?? '')}</dd>
				<dt>Bob’s AES key (HKDF over ${r.bobShared})</dt>
				<dd class="mono-inline">${shortHex(r.bobLegKeyHex ?? '')}</dd>
				<dt>Ciphertext Alice sent</dt>
				<dd class="mono-inline">${shortHex(r.aliceCiphertextHex ?? '')} ${copyChip(r.aliceCiphertextHex ?? '', 'ciphertext')}</dd>
				<dt>Could Bob open <em>that</em> ciphertext?</dt>
				<dd class="${r.bobCanOpenAliceCiphertext ? 'scenario-status--valid' : 'scenario-status--invalid'}">${r.bobCanOpenAliceCiphertext ? '✓ yes' : '✗ no — real AES-GCM tag failure'}</dd>
				<dt>Eve decrypted</dt>
				<dd class="${r.eveRecovered !== null ? 'scenario-status--invalid' : 'scenario-status--valid'}" id="mitm-eve-read">${escapeText(r.eveRecovered ?? 'nothing — the tag rejected her key')}</dd>
				<dt>Ciphertext Eve forwarded</dt>
				<dd class="mono-inline">${shortHex(r.relayedCiphertextHex ?? '')}</dd>
				<dt>Bob read</dt>
				<dd class="${r.bobSawAlteredText ? 'scenario-status--invalid' : ''}" id="mitm-bob-read">${escapeText(r.bobRecovered ?? 'nothing he could open')}</dd>
			</dl>
			<p class="kx-footnote">${
				r.eveRecovered !== null
					? `Eve re-encrypted ${r.bobSawAlteredText ? '<strong>her own text</strong>' : 'the message verbatim'} under the key she shares with Bob, so Bob’s tag verified and his decryption succeeded. Every cryptographic check on Bob’s side passed. The exchange was never broken — Alice simply agreed a key with the wrong party.`
					: 'Eve could not read this run’s ciphertext, so nothing was relayed.'
			}</p>
			<p class="kx-footnote">Scale, stated plainly: the DH value feeding HKDF here ranges over at most ${r.legKeyEntropyBits} bits. The AES-GCM is real; the key’s entropy is not production-grade, and this panel does not claim otherwise.</p>
		</div>
	`;
}

function escapeText(s: string): string {
	return s
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

// ---------- 4. ECDH playground -----------------------------------------------

function renderEcdhPlayground(): HTMLElement {
	const section = el('section', 'lab-section');
	section.id = 'ecdh';
	section.setAttribute('aria-labelledby', 'ecdh-heading');

	const c = DEMO_CURVE;

	section.innerHTML = `
		<div class="section-heading-row">
			<div>
				<p class="section-kicker">Section · 4</p>
				<h2 id="ecdh-heading">Live ECDH</h2>
				<p class="panel-copy">The same Diffie–Hellman idea, on an elliptic curve. We use a tiny teaching curve so every point is visible.</p>
			</div>
		</div>
		${threatBadges([], ['passive', 'active', 'quantum'])}
		${toyBanner('y² = x³ + 2x + 2 (mod 17) is a teaching curve over a 5-bit field with 19 points including infinity. These classroom values do not hide the shared point from a passive observer. Production choices include P-256 and X25519. A real protocol derives keys from its group’s encoded shared value.')}
		<p class="kx-curve">
			<span class="kx-curve-part">Curve: <code>y² = x³ + ${c.a}x + ${c.b} (mod ${c.p})</code></span>
			<span class="kx-curve-part">generator <code>G = ${pointToString(c.G)}</code></span>
			<span class="kx-curve-part">order <code>n = ${c.n}</code></span>
		</p>
		<div class="kx-inputs" role="group" aria-label="ECDH inputs">
			<label>
				<span>Alice scalar <code>a</code></span>
				<input type="number" id="ec-a" required min="1" max="${c.n - 1}" value="3" />
			</label>
			<label>
				<span>Bob scalar <code>b</code></span>
				<input type="number" id="ec-b" required min="1" max="${c.n - 1}" value="9" />
			</label>
		</div>
		<div class="ec-walk-controls">
			<button id="ec-walk" class="tab-button" type="button">▶ Walk a·G one hop at a time</button>
			<p class="ec-walk-hint" id="ec-walk-hint">Scalar multiplication <code>a·G</code> means adding <code>G</code> to itself <code>a</code> times: <code>G → 2G → 3G → …</code>. Each hop follows the same rule. The elliptic-curve discrete logarithm asks the reverse question: given <code>G</code> and <code>A = a·G</code>, which scalar <code>a</code> gives <code>A</code>?</p>
		</div>
		<div class="ec-grid">
			<div id="ec-output" class="kx-output" aria-live="polite"></div>
			<div class="ec-plot-wrap">
				<div id="ec-plot"></div>
				<p id="ec-walk-step" class="ec-walk-step" aria-live="polite"></p>
				<details class="why-details" id="ec-walk-history" aria-labelledby="ec-walk-history-label" hidden>
					<summary id="ec-walk-history-label">Walk coordinates in order</summary>
					<ol id="ec-walk-points"></ol>
				</details>
				<ul class="ec-legend" aria-label="Point legend">
					<li><span class="ec-dot ec-dot--curve"></span>Other curve points</li>
					<li><span class="ec-dot ec-dot--g"></span>G = (5, 1)</li>
					<li><span class="ec-dot ec-dot--a"></span>A = a·G</li>
					<li><span class="ec-dot ec-dot--b"></span>B = b·G</li>
					<li><span class="ec-dot ec-dot--shared"></span>shared = a·B = b·A</li>
				</ul>
			</div>
		</div>
		<h3 class="curve-contrast-heading">Demo curve vs Curve25519</h3>
		<div class="table-shell" tabindex="0" role="region" aria-label="Demo curve vs Curve25519 comparison">
			<table class="math-table curve-contrast">
				<thead><tr><th>Property</th><th>This demo</th><th>Curve25519 (production)</th></tr></thead>
				<tbody>
					<tr><td>Prime <code>p</code></td><td class="mono-cell">17</td><td class="mono-cell">2²⁵⁵ − 19</td></tr>
					<tr><td>Curve equation</td><td class="mono-cell">y² = x³ + 2x + 2</td><td class="mono-cell">y² = x³ + 486662 x² + x (Montgomery)</td></tr>
					<tr><td>Generator</td><td class="mono-cell">(5, 1)</td><td class="mono-cell">u = 9 (Montgomery x-coord)</td></tr>
					<tr><td>Order of the base-point subgroup</td><td class="mono-cell">19 = 18 points + ∞</td><td class="mono-cell">≈ 2²⁵² (curve cofactor 8)</td></tr>
					<tr><td>Bits of classical security</td><td class="mono-cell">≈ 2 (broken instantly)</td><td class="mono-cell">≈ 128 (production target)</td></tr>
					<tr><td>Public key encoding</td><td class="mono-cell">Point displayed as coordinates</td><td class="mono-cell">32 bytes in X25519</td></tr>
					<tr><td>Year / author</td><td class="mono-cell">teaching only</td><td class="mono-cell">2006, D. J. Bernstein</td></tr>
				</tbody>
			</table>
		</div>
	`;

	const aInput = section.querySelector<HTMLInputElement>('#ec-a')!;
	const bInput = section.querySelector<HTMLInputElement>('#ec-b')!;
	const output = section.querySelector<HTMLElement>('#ec-output')!;
	const plot = section.querySelector<HTMLElement>('#ec-plot')!;
	const walkBtn = section.querySelector<HTMLButtonElement>('#ec-walk')!;
	const walkStep = section.querySelector<HTMLElement>('#ec-walk-step')!;
	const walkHistory = section.querySelector<HTMLDetailsElement>('#ec-walk-history')!;
	const walkPoints = section.querySelector<HTMLOListElement>('#ec-walk-points')!;

	// Cancel pending hops and reset the control when the inputs change.
	let walkTimer: number | null = null;

	function cancelWalk(): void {
		if (walkTimer !== null) {
			window.clearTimeout(walkTimer);
			walkTimer = null;
		}
		walkBtn.disabled = false;
		walkBtn.removeAttribute('aria-busy');
		walkBtn.removeAttribute('aria-disabled');
	}

	function readScalars(): [number, number] | null {
		if (!aInput.validity.valid || !bInput.validity.valid) return null;
		return [aInput.valueAsNumber, bInput.valueAsNumber];
	}

	// Build the sequence of partial points 1·G, 2·G, …, a·G by iterated
	// addition (P_{k+1} = P_k + G) — the definition of scalar multiplication.
	function scalarWalk(a: number): ECPoint[] {
		const seq: ECPoint[] = [];
		let acc: ECPoint = INFINITY;
		for (let k = 0; k < a; k++) {
			acc = ecAdd(acc, c.G, c);
			seq.push(acc);
		}
		return seq;
	}

	function rerun(): void {
		cancelWalk();
		walkStep.textContent = '';
		walkHistory.hidden = true;
		walkPoints.replaceChildren();
		const scalars = readScalars();
		for (const input of [aInput, bInput]) {
			if (input.validity.valid) {
				input.removeAttribute('aria-invalid');
				input.removeAttribute('aria-describedby');
			} else {
				input.setAttribute('aria-invalid', 'true');
				input.setAttribute('aria-describedby', output.id);
			}
		}
		plot.hidden = scalars === null;
		if (scalars === null) {
			walkBtn.disabled = true;
			plot.replaceChildren();
			output.textContent = `Enter whole-number scalars from 1 to ${c.n - 1} to compute the shared point.`;
			return;
		}
		const r = ecdh(c, ...scalars);
		output.innerHTML = renderEcdhResult(r);
		plot.innerHTML = renderCurvePlot(c, r);
	}

	function runWalk(): void {
		if (walkBtn.getAttribute('aria-busy') === 'true') return;
		const scalars = readScalars();
		if (scalars === null) return;
		cancelWalk();
		const [a, b] = scalars;
		const r = ecdh(c, a, b);
		const seq = scalarWalk(a);
		const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		walkPoints.replaceChildren();
		walkHistory.hidden = false;
		walkBtn.setAttribute('aria-disabled', 'true');
		walkBtn.setAttribute('aria-busy', 'true');

		const stepTo = (upto: number): void => {
			// Redraw the plot with the walk path revealed up to `upto` hops.
			plot.innerHTML = renderCurvePlot(c, r, seq, upto);
			for (let i = walkPoints.children.length; i < upto; i++) {
				const li = document.createElement('li');
				li.textContent = `${i + 1}·G = ${pointToString(seq[i]!)}`;
				walkPoints.append(li);
			}
			const pt = seq[upto - 1]!;
			walkStep.textContent =
				upto < a
					? `Hop ${upto} of ${a}:  ${upto}·G = ${pointToString(pt)}`
					: `Arrived: ${a}·G = A = ${pointToString(pt)}. This walk computed A from a and G.`;
		};

		if (reduced) {
			// No animation: draw the full path at once, still numbered.
			stepTo(a);
			cancelWalk();
			return;
		}

		let i = 1;
		const tick = (): void => {
			stepTo(i);
			if (i >= a) {
				cancelWalk();
				return;
			}
			i++;
			walkTimer = window.setTimeout(tick, 650);
		};
		tick();
	}

	[aInput, bInput].forEach((i) => i.addEventListener('input', rerun));
	walkBtn.addEventListener('click', runWalk);

	rerun();
	return section;
}

// All (x, y) with 0 ≤ x, y < p satisfying the curve equation. With p=17
// this yields 18 finite points plus the point at infinity — small enough
// to enumerate and plot.
function enumerateCurvePoints(curve: Curve): ECPoint[] {
	const points: ECPoint[] = [];
	for (let x = 0; x < curve.p; x++) {
		for (let y = 0; y < curve.p; y++) {
			if (isOnCurve({ x, y }, curve)) points.push({ x, y });
		}
	}
	return points;
}

function renderCurvePlot(
	curve: Curve,
	r: EcdhResult,
	walk?: ECPoint[],
	upto = 0,
): string {
	const points = enumerateCurvePoints(curve);
	const W = 320;
	const H = 320;
	const pad = 28;
	const span = curve.p - 1;
	const sx = (x: number) => pad + (x / span) * (W - 2 * pad);
	const sy = (y: number) => H - pad - (y / span) * (H - 2 * pad);

	const roles = [
		{ name: 'G', className: 'ec-dot--g', point: curve.G },
		{ name: 'A', className: 'ec-dot--a', point: r.A },
		{ name: 'B', className: 'ec-dot--b', point: r.B },
		{ name: 'shared point', className: 'ec-dot--shared', point: r.sharedFromAlice },
	];
	const overlaps: string[] = [];

	const axes = `
		<line class="ec-axis" x1="${pad}" y1="${H - pad}" x2="${W - pad}" y2="${H - pad}" />
		<line class="ec-axis" x1="${pad}" y1="${pad}" x2="${pad}" y2="${H - pad}" />
		<text class="ec-axis-label" x="${W - pad + 6}" y="${H - pad + 4}">x</text>
		<text class="ec-axis-label" x="${pad - 6}" y="${pad - 6}" text-anchor="end">y</text>
		<text class="ec-axis-label" x="${pad - 4}" y="${H - pad + 14}" text-anchor="end">0</text>
		<text class="ec-axis-label" x="${W - pad}" y="${H - pad + 14}" text-anchor="middle">${span}</text>
		<text class="ec-axis-label" x="${pad - 4}" y="${pad + 4}" text-anchor="end">${span}</text>
	`;

	const dots = points
		.map((pt) => {
			const matches = roles.filter(({ point }) => !point.infinity && point.x === pt.x && point.y === pt.y);
			const coordinate = pointToString(pt);
			const title = matches.length ? `${coordinate}: ${matches.map(({ name }) => name).join(', ')}` : coordinate;
			if (matches.length > 1) overlaps.push(title);
			const circles = matches.length
				? matches.map(({ className }, i) =>
					`<circle class="ec-svg-dot ${className}" r="${7 + (matches.length - 1 - i) * 2}" />`).join('')
				: '<circle class="ec-svg-dot ec-dot--curve" r="4" />';
			return `<g transform="translate(${sx(pt.x)}, ${sy(pt.y)})"><title>${title}</title>${circles}</g>`;
		})
		.join('');

	// Optional infinity marker tucked in the top-right corner.
	const infinityMarker = `
		<text class="ec-infty" x="${W - pad + 4}" y="${pad - 8}" text-anchor="end">∞</text>
	`;

	// Scalar-multiplication walk overlay. When a walk is supplied we draw the
	// path G -> 2G -> ... revealed up to `upto` hops: connecting segments plus
	// a numbered marker on each visited point. Only finite points are drawn;
	// a hop that lands on O (rare on this curve for a in [1, n-1]) is skipped
	// visually but still counted in the label.
	let walkOverlay = '';
	if (walk && upto > 0) {
		const revealed = walk.slice(0, upto).filter((p) => !p.infinity);
		const segs = revealed
			.map((pt, i) => {
				if (i === 0) return '';
				const prev = revealed[i - 1]!;
				return `<line class="ec-walk-seg" x1="${sx(prev.x)}" y1="${sy(prev.y)}" x2="${sx(pt.x)}" y2="${sy(pt.y)}" />`;
			})
			.join('');
		const markers = revealed
			.map((pt, i) => {
				const isLast = i === revealed.length - 1;
				return `
					<circle class="ec-walk-node${isLast ? ' ec-walk-node--head' : ''}" cx="${sx(pt.x)}" cy="${sy(pt.y)}" r="10" />
					<text class="ec-walk-num" x="${sx(pt.x)}" y="${sy(pt.y) + 3.5}" text-anchor="middle">${i + 1}</text>
				`;
			})
			.join('');
		walkOverlay = `<g class="ec-walk-layer" aria-hidden="true">${segs}${markers}</g>`;
	}

	return `
		<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Plot of the 18 finite points and the point at infinity. Colored rings mark the selected points." focusable="false">
			${axes}
			${dots}
			${walkOverlay}
			${infinityMarker}
		</svg>
		<p class="ec-plot-caption">${points.length} finite points + O. Curve = <code>y² = x³ + ${curve.a}x + ${curve.b} (mod ${curve.p})</code>.</p>
		${overlaps.length ? `<p class="ec-plot-caption">Roles at the same point: ${overlaps.join("; ")}.</p>` : ''}
	`;
}


function renderEcdhResult(r: EcdhResult): string {
	const status = r.agree
		? `<span class="scenario-status--valid">✓ a·B = b·A</span>`
		: `<span class="scenario-status--invalid">✗ Disagree</span>`;
	return `
		<div class="kx-grid">
			<div class="kx-side">
				<p class="hero-metric-label">Alice</p>
				<p class="mono-inline">A = a·G = ${r.a}·G = <strong>${pointToString(r.A)}</strong></p>
				<p class="mono-inline">shared = a·B = ${r.a}·${pointToString(r.B)} = <strong>${pointToString(r.sharedFromAlice)}</strong></p>
			</div>
			<div class="kx-side">
				<p class="hero-metric-label">Bob</p>
				<p class="mono-inline">B = b·G = ${r.b}·G = <strong>${pointToString(r.B)}</strong></p>
				<p class="mono-inline">shared = b·A = ${r.b}·${pointToString(r.A)} = <strong>${pointToString(r.sharedFromBob)}</strong></p>
			</div>
		</div>
		<p class="kx-status">${status}</p>
		<p class="kx-footnote">X25519 uses scalar multiplication on Curve25519 with the 255-bit prime 2²⁵⁵ − 19. It uses 32-byte public-key encodings and targets roughly 128 bits of classical security.</p>
	`;
}

// ---------- 5. ML-KEM encapsulation (real FIPS 203) --------------------------

interface SharedSecrets {
	kem: string;
}

function renderKemSection(state: SharedSecrets): HTMLElement {
	const section = el('section', 'lab-section');
	section.id = 'kem';
	section.setAttribute('aria-labelledby', 'kem-heading');

	section.innerHTML = `
		<div class="section-heading-row">
			<div>
				<p class="section-kicker">Section · 5</p>
				<h2 id="kem-heading">The mechanic shift: KEM vs DH</h2>
				<p class="panel-copy">In DH and ECDH, both sides combine a private value with the other side’s public share. In this KEM, Bob uses Alice’s public key to produce a shared secret and a ciphertext. Alice decapsulates the ciphertext to derive the matching secret.</p>
			</div>
		</div>
		${threatBadges(['passive'], ['active'])}
		<div class="toy-banner" role="note">
			<span class="toy-banner-tag toy-banner-tag--real">Real crypto</span>
			<span class="toy-banner-body">This runs <strong>ML-KEM-768 with standardized FIPS 203 parameters</strong> using <code>@noble/post-quantum</code>. Each run generates a fresh key pair for Alice. Bob uses her public key to derive a shared key and a ciphertext. Alice uses her private key and the ciphertext to derive her copy of that shared key. See § Module-LWE for the underlying hard problem.</span>
		</div>
		<div class="reuse-grid">
			<div class="panel-card">
				<h3>DH / ECDH</h3>
				<p class="panel-copy">Each side combines its secret with the other side’s public share using modular exponentiation for DH or scalar multiplication for ECDH.</p>
			</div>
			<div class="panel-card">
				<h3>ML-KEM (FIPS 203)</h3>
				<p class="panel-copy">Bob encapsulates to Alice’s public key and sends the resulting ciphertext. ML-KEM encrypts internal randomness and derives the shared key from that randomness and a hash of Alice’s encapsulation key. See <a href="https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.203.pdf#page=42">FIPS 203, Algorithm 17</a>.</p>
			</div>
		</div>
		<div class="kx-actions">
			<button id="kem-run" class="tab-button" type="button">Run encapsulation</button>
		</div>
		<p class="kx-footnote"><a href="https://doi.org/10.6028/NIST.FIPS.203">FIPS 203 § 1</a> describes ML-KEM as currently believed to resist large-scale quantum attacks. This browser run checks agreement and illustrates decapsulation behavior.</p>
		<p class="kx-footnote">FIPS 203 requires an approved random bit generator for key generation and encapsulation. This demonstration uses browser randomness and displays shared keys for inspection.</p>
		<p class="kx-footnote"><strong>Classroom keys only.</strong> The browser holds the result bytes and their hexadecimal text. Rerunning clears the previous display, but JavaScript does not guarantee that old copies are erased from memory.</p>
		<p class="kx-footnote"><strong>Input checks come first.</strong> This panel generates the keys and ciphertext locally. <a href="https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.203.pdf#page=45">FIPS 203 §§ 7.2–7.3</a> specifies byte lengths and a coefficient-range check for the encapsulation key. Decapsulation checks the ciphertext length on every call and requires a checked decapsulation key, including its length and the hash of its embedded encapsulation key. Implicit rejection still applies after those checks.</p>
		<div id="kem-output" class="kx-output" aria-live="polite"></div>
	`;

	const btn = section.querySelector<HTMLButtonElement>('#kem-run')!;
	const output = section.querySelector<HTMLElement>('#kem-output')!;
	let fullBytesOpen = false;
	let running = false;

	async function run(): Promise<void> {
		if (running) return;
		running = true;
		fullBytesOpen = output.querySelector<HTMLDetailsElement>('#kem-full-bytes')?.open ?? fullBytesOpen;
		btn.setAttribute('aria-disabled', 'true');
		btn.setAttribute('aria-busy', 'true');
		output.setAttribute('aria-busy', 'true');
		state.kem = '';
		output.textContent = 'Running a fresh encapsulation…';
		window.dispatchEvent(new CustomEvent('kx-state-changed'));
		try {
			const r = await mlkemEncapsulateDemo();
			output.innerHTML = renderKemResult(r, fullBytesOpen);
			if (r.agree) {
				state.kem = r.aliceSecret;
				window.dispatchEvent(new CustomEvent('kx-state-changed'));
			}
		} catch (err) {
			output.innerHTML = `<p class="scenario-status--invalid">Encapsulation failed: ${escapeText((err as Error).message)}</p>`;
		} finally {
			running = false;
			btn.removeAttribute('aria-disabled');
			btn.removeAttribute('aria-busy');
			output.removeAttribute('aria-busy');
		}
	}

	btn.addEventListener('click', () => {
		void run();
	});

	void run();
	return section;
}

function renderKemResult(r: KemResult, fullBytesOpen: boolean): string {
	return `
		<div class="kx-grid">
			<div class="kx-side">
				<p class="hero-metric-label">Bob (encapsulator)</p>
				<p class="mono-inline">encaps to Alice’s public key (${r.publicKeyLen.toLocaleString()} B)</p>
				<p class="mono-inline">secret = <strong>${shortHex(r.bobSecret)}</strong> ${copyChip(r.bobSecret, 'Bob’s shared secret')}</p>
				<p class="mono-inline">ciphertext → Alice (${r.ciphertextLen.toLocaleString()} B) = <strong>${shortHex(r.ciphertext)}</strong> ${copyChip(r.ciphertext, 'ciphertext')}</p>
			</div>
			<div class="kx-side">
				<p class="hero-metric-label">Alice (decapsulator)</p>
				<p class="mono-inline">decaps the actual ciphertext</p>
				<p class="mono-inline">recovered secret = <strong>${shortHex(r.aliceSecret)}</strong> ${copyChip(r.aliceSecret, 'Alice’s recovered secret')}</p>
				<p class="mono-inline mono-status ${r.agree ? 'mono-status--ok' : 'mono-status--bad'}">secrets agree: ${r.agree ? '✓' : '✗'}</p>
			</div>
		</div>
		<div class="kx-side kem-tamper">
			<p class="hero-metric-label">Tamper comparison — flip one ciphertext bit</p>
			<p class="mono-inline">Secret Alice derives from the changed ciphertext: <strong>${shortHex(r.tamperedSecret)}</strong></p>
			<p class="mono-inline mono-status ${r.tamperRejected ? 'mono-status--ok' : 'mono-status--bad'}">${r.tamperRejected ? '✓ The changed ciphertext yielded a different secret in this run' : '✗ Tampered ciphertext produced Bob’s secret — this should not happen'}</p>
		</div>
		<p class="kx-footnote">FIPS 203 implicit rejection returns a fallback secret without an explicit failure flag. This panel compares the two secrets for teaching. A communicating protocol must authenticate or confirm the resulting key.</p>

		<details class="why-details" id="kem-full-bytes"${fullBytesOpen ? ' open' : ''}>
			<summary>Full ML-KEM result bytes</summary>
			<div class="kx-side">
				<p class="mono-inline">Bob’s shared secret (32 bytes): <code id="kem-bob-bytes">${r.bobSecret}</code></p>
				<p class="mono-inline">Ciphertext (1,088 bytes): <code id="kem-ciphertext-bytes">${r.ciphertext}</code></p>
				<p class="mono-inline">Alice’s shared secret (32 bytes): <code id="kem-alice-bytes">${r.aliceSecret}</code></p>
				<p class="mono-inline">Secret from the changed ciphertext (32 bytes): <code id="kem-changed-bytes">${r.tamperedSecret}</code></p>
			</div>
		</details>
		<p class="kx-footnote">${r.note}</p>
	`;
}

function shortHex(hex: string): string {
	if (hex.length <= 32) return hex;
	return `${hex.slice(0, 16)}…${hex.slice(-8)}`;
}

// ---------- 6. Hybrid combine ------------------------------------------------

function renderHybridSection(state: SharedSecrets, getDh: () => number | null): HTMLElement {
	const section = el('section', 'lab-section');
	section.id = 'hybrid';
	section.setAttribute('aria-labelledby', 'hybrid-heading');

	section.innerHTML = `
		<div class="section-heading-row">
			<div>
				<p class="section-kicker">Section · 6</p>
				<h2 id="hybrid-heading">Hybrid combine</h2>
				<p class="panel-copy">Combine the ML-KEM secret with the four-byte toy DH value using labelled HKDF-SHA256. The displayed inputs and 32-byte output let you check the derivation. This calculation uses two secrets and a fixed label. A protocol like TLS also binds the handshake messages and authenticates the peer.</p>
			</div>
		</div>
		<div class="hybrid-halves" role="group" aria-label="Classroom combiner input order">
			<div class="hybrid-half hybrid-half--kem">
				<p class="hybrid-half-label">First input · post-quantum</p>
				<p class="hybrid-half-src">ML-KEM-768 secret · from § 5 KEM</p>
				<p class="mono-inline hybrid-half-val" id="hybrid-kem-chip">—</p>
			</div>
			<div class="hybrid-arrow" aria-hidden="true">＋</div>
			<div class="hybrid-half hybrid-half--dh">
				<p class="hybrid-half-label">Second input · classical</p>
				<p class="hybrid-half-src">DH shared secret · from § 2 Diffie–Hellman</p>
				<p class="mono-inline hybrid-half-val" id="hybrid-dh-chip">—</p>
			</div>
			<div class="hybrid-arrow" aria-hidden="true">→</div>
			<div class="hybrid-half hybrid-half--out">
				<p class="hybrid-half-label">HKDF</p>
				<p class="hybrid-half-src">32-byte educational combiner output</p>
				<p class="mono-inline hybrid-half-val" id="hybrid-out-chip">—</p>
			</div>
		</div>
		<div class="kx-actions">
			<button id="hybrid-run" class="tab-button" type="button" aria-disabled="true">Combine DH + KEM</button>
		</div>
		<p id="hybrid-status" class="kx-footnote" role="status"></p>
		<div id="hybrid-output" class="kx-output"></div>
		<details class="why-details hybrid-security">
			<summary>How does this differ from the TLS hybrid group?</summary>
      <p>Here the classical input is a four-byte toy DH value. In X25519MLKEM768,
        <code>mlkem_secret ‖ x25519_secret</code> combines two 32-byte secrets in a fixed order.
        TLS feeds the result into its key schedule and binds traffic keys to the handshake transcript.
        See <a href="https://www.rfc-editor.org/rfc/rfc10024.html#section-4.3">RFC 10024 § 4.3</a>.
        <a href="https://www.rfc-editor.org/rfc/rfc10024.html#section-6">Section 6</a> relies on the TLS transcript in its security analysis. The confidentiality hedge applies under those protocol assumptions. Peer authentication is a separate check.</p>
      <p>ML-KEM comes first for X25519MLKEM768. The two SecP hybrid groups place ECDHE first. <a href="https://www.rfc-editor.org/rfc/rfc10024.html#section-5">RFC 10024 § 5</a> explains the choice: for the FIPS-approved derivation it describes, the first secret comes from a scheme with a certified implementation. Follow the order specified for the negotiated group.</p>
      <p>The two key-share payloads include 2,272 extra bytes from ML-KEM-768 compared with
        X25519 alone. The client sends 1,184 + 32 = 1,216 bytes and the server sends
        1,088 + 32 = 1,120 bytes. These counts exclude TLS framing and other handshake fields.</p>
      <p>The calculator uses locally generated KEM keys and a toy DH value. In TLS, the server checks the client’s ML-KEM encapsulation key, the client checks the ML-KEM ciphertext length, and both peers abort if their X25519 shared secret is all zero.</p>
    </details>
	`;

	const btn = section.querySelector<HTMLButtonElement>('#hybrid-run')!;
	const status = section.querySelector<HTMLElement>('#hybrid-status')!;
	const output = section.querySelector<HTMLElement>('#hybrid-output')!;
	const dhChip = section.querySelector<HTMLElement>('#hybrid-dh-chip')!;
	const kemChip = section.querySelector<HTMLElement>('#hybrid-kem-chip')!;
	const outChip = section.querySelector<HTMLElement>('#hybrid-out-chip')!;

	let generation = 0;
	async function run(): Promise<void> {
		const request = ++generation;
		const dh = getDh();
		const kem = state.kem;
		// The KEM can finish or fail while the classical input is invalid.
		kemChip.textContent = kem ? shortHex(kem) : 'no current result';
		kemChip.classList.toggle('hybrid-half-val--set', Boolean(kem));
		btn.setAttribute('aria-disabled', 'true');
		output.replaceChildren();
		outChip.textContent = '—';
		outChip.classList.remove('hybrid-half-val--set');
		btn.setAttribute('aria-busy', 'true');
		output.setAttribute('aria-busy', 'true');
		try {
			if (dh === null) {
				dhChip.textContent = 'waiting for valid DH inputs';
				dhChip.classList.remove('hybrid-half-val--set');
				outChip.textContent = 'waiting for DH half';
				status.textContent = 'Waiting for valid Diffie–Hellman inputs.';
				output.innerHTML = '<p class="scenario-status--pending">Correct the <a href="#dh" class="hybrid-jump-link">Diffie–Hellman inputs</a> before deriving a combined output.</p>';
				return;
			}
			dhChip.textContent = String(dh);
			dhChip.classList.add('hybrid-half-val--set');
			if (!kem) {
				outChip.textContent = 'waiting for KEM half';
				outChip.classList.remove('hybrid-half-val--set');
				status.textContent = 'Waiting for a successful current ML-KEM run.';
				output.innerHTML = `<p class="scenario-status--pending">The classical half (dh = ${dh}) is ready from § 2. The post-quantum half needs a successful current result. <a href="#kem" class="hybrid-jump-link">Run or retry the KEM section</a> to derive a new combined output.</p>`;
				return;
			}
			outChip.textContent = 'deriving output';
			status.textContent = '';
			const session = await hybridCombine(dh, kem);
			if (request !== generation) return;
			outChip.textContent = shortHex(session);
			outChip.classList.add('hybrid-half-val--set');
			output.innerHTML = `
				<div class="kx-side">
					<p class="hero-metric-label">Exact HKDF inputs</p>
					<p class="mono-inline">First 32 bytes, ML-KEM: <code id="hybrid-kem-bytes">${kem}</code></p>
					<p class="mono-inline">Next 4 bytes, toy DH (${dh}): <code id="hybrid-dh-bytes">${bytesToHex(encodeDhSecret(dh))}</code></p>
					<p class="mono-inline">Info label (UTF-8): <code id="hybrid-info-label">${HYBRID_LABEL}</code></p>
				</div>
				<div class="kx-side">
					<p class="hero-metric-label">Combiner output = HKDF-SHA256(kem ‖ dh<sub>4B</sub>, info = label)</p>
					<p class="mono-inline"><code id="hybrid-result-bytes">${session}</code> ${copyChip(session, 'educational combiner output')}</p>
				</div>
				<p class="kx-footnote">The calculator puts the 32-byte ML-KEM secret first and encodes the toy DH value as four big-endian bytes. HKDF-SHA256 uses an empty salt and a fixed label to derive the 32-byte result.</p>
			`;
			status.textContent = '32-byte classroom output ready.';
		} catch (err) {
			if (request !== generation) return;
			outChip.textContent = 'derivation failed';
			status.textContent = 'The classroom derivation failed.';
			output.innerHTML = `<p class="scenario-status--invalid">Combine failed: ${(err as Error).message}</p>`;
		} finally {
			if (request === generation) {
				btn.setAttribute('aria-disabled', String(dh === null || !kem));
				btn.removeAttribute('aria-busy');
				output.removeAttribute('aria-busy');
			}
		}
	}

	btn.addEventListener('click', () => {
		if (btn.getAttribute('aria-disabled') === 'true') return;
		void run();
	});

	// Auto-run whenever either half changes: the KEM section fires this after
	// encapsulating, and the DH playground fires it when its inputs change.
	window.addEventListener('kx-state-changed', () => {
		void run();
	});

	// Initial paint so the classical-half chip shows the current DH value and
	// the pending banner explains what is still needed — no dead "—" state.
	void run();

	return section;
}

// ---------- Production decision card ----------------------------------------

// The "if I'm building today, what should I use?" answer. Placed
// up-front so engineers and architects can find it without scrolling
// through the teaching content first.
function renderDecisionCard(): HTMLElement {
	const card = el('section', 'lab-section decision-card');
	card.id = 'decision';
	card.setAttribute('aria-labelledby', 'decision-heading');
	// The decision card + its engineer-facing vocabulary (NIST categories,
	// parameter sets) is deferred behind a disclosure so a newcomer meeting
	// key exchange for the first time lands on arithmetic, not on a
	// "what should I ship" briefing. Engineers expand it; beginners scroll past.
	card.innerHTML = `
		<details class="decision-details">
			<summary class="decision-summary">
				<span class="section-kicker">For engineers · optional</span>
				<span class="decision-summary-title" id="decision-heading">Production decision card — what to ship today</span>
				<span class="decision-summary-hint">If you just want to learn how key exchange works, skip this and start with the DH playground below.</span>
			</summary>
		<div class="decision-grid">
			<div class="decision-row">
				<p class="hero-metric-label">Classical-only environment</p>
				<p class="panel-copy"><strong>Use X25519.</strong> TLS 1.3 names no default group — RFC 9846 § 9.1 (July 2026) requires secp256r1 (P-256) and says you SHOULD also support X25519. It is the default in libsodium and is used in SSH. X25519 public keys are 32 bytes. The ladder has a fixed sequence of field operations. This browser lab does not establish constant-time execution. See <a href="https://www.rfc-editor.org/rfc/rfc7748.html#section-5.1">RFC 7748 §5.1</a>.</p>
			</div>
			<div class="decision-row">
				<p class="hero-metric-label">Need post-quantum confidentiality</p>
				<p class="panel-copy"><strong>Use a protocol that specifies ML-KEM.</strong> FIPS 203 defines three parameter sets. ML-KEM-768 targets NIST security category 3 and is the set specified for X25519MLKEM768. Follow the parameter set required by your protocol and deployment.</p>
			</div>
			<div class="decision-row">
				<p class="hero-metric-label">Migrating today</p>
				<p class="panel-copy"><strong>Use hybrid X25519+ML-KEM-768.</strong> In TLS 1.3, use the standardized X25519MLKEM768 group where supported. It aims to protect the negotiated secret if one component remains secure under the TLS assumptions. Use the application’s peer-authentication checks as well.</p>
			</div>
			<div class="decision-row decision-row--warn">
				<p class="hero-metric-label">In every case</p>
				<p class="panel-copy"><strong>Use a vetted library.</strong> BoringSSL, OpenSSL, libsodium, liboqs, BouncyCastle, RustCrypto. Never roll your own — this lab is for teaching, not deployment.</p>
			</div>
		</div>
		</details>
	`;
	return card;
}

// A one-line on-ramp for someone meeting key exchange for the first time.
// Points straight at the DH playground (§2) so the first thing a newcomer
// touches is live arithmetic, not naming or a shipping decision.
function renderBeginnerBanner(): HTMLElement {
	const banner = el('aside', 'beginner-banner');
	banner.setAttribute('aria-label', 'New here?');
	banner.innerHTML = `
		<span class="beginner-banner-tag">New here?</span>
		<p class="beginner-banner-text">
			Key exchange is how two people agree on a shared secret while a stranger watches every message.
			Start with the hands-on math — <a href="#dh" class="beginner-banner-link">jump to the Diffie–Hellman playground</a> — then follow the five generations up to post-quantum. Short on time? Do <a href="#dh" class="beginner-banner-link">DH</a>, <a href="#mitm" class="beginner-banner-link">MitM</a>, <a href="#kem" class="beginner-banner-link">KEM</a> and <a href="#hybrid" class="beginner-banner-link">Hybrid</a>, then the <a href="#challenge" class="beginner-banner-link">Challenge</a>. The other parts can wait.
		</p>
	`;
	return banner;
}

// ---------- Synthesis card --------------------------------------------------

// "If you remember only three things." Placed just before References so
// the page has a clean closing summary that survives skimming.
function renderSynthesis(): HTMLElement {
	const section = el('section', 'lab-section');
	section.id = 'synthesis';
	section.setAttribute('aria-labelledby', 'synthesis-heading');
	section.innerHTML = `
		<div class="section-heading-row">
			<div>
				<p class="section-kicker">Closing</p>
				<h2 id="synthesis-heading">If you remember three things</h2>
			</div>
		</div>
		<ol class="synthesis-list">
			<li>
				<h3>X25519 is a concrete elliptic-curve Diffie–Hellman function.</h3>
				<p class="panel-copy">Finite-field DH and elliptic-curve DH use different groups but share the agreement idea. X25519 specifies how to carry out elliptic-curve DH using Curve25519, including the byte encoding. Security also depends on parameter choices, protocol authentication, and implementation. A sufficiently capable quantum computer running Shor’s algorithm threatens both finite-field and elliptic-curve DH.</p>
			</li>
			<li>
				<h3>ML-KEM is a genuinely different mechanism.</h3>
				<p class="panel-copy">ML-KEM works over polynomial rings. Its security rests on the presumed hardness of Module-LWE. <a href="https://doi.org/10.6028/NIST.FIPS.203">FIPS 203, §1</a> describes it as currently believed to resist attacks by large-scale quantum computers.</p>
			</li>
			<li>
				<h3>Hybrid is the migration bridge, not a destination.</h3>
				<p class="panel-copy">X25519MLKEM768 combines a classical and a post-quantum secret inside TLS 1.3. This hedges confidentiality under the protocol’s assumptions. It does not replace transcript and peer authentication.</p>
			</li>
		</ol>
	`;
	return section;
}

// ---------- Side-by-side comparison (all 5 generations at once) -------------

// The five generations have their own tablist (§ 1) — but for compare-
// across questions you really want one screen with everything visible.
// This is that screen.
function renderCompare(): HTMLElement {
	const section = el('section', 'lab-section');
	section.id = 'compare';
	section.setAttribute('aria-labelledby', 'compare-heading');

	const rows = [
		{ field: 'Year', get: (g: Generation) => String(g.year) },
		{ field: 'Mechanism', get: (g: Generation) => g.mechanic },
		{ field: 'Hard problem', get: (g: Generation) => g.hardProblem },
		{ field: 'Typical key size', get: (g: Generation) => g.keySize },
		{
			field: 'Post-quantum?',
			get: (g: Generation) =>
				g.usesPqKem
					? '<span class="gen-pill-chip chip-safe">Uses a post-quantum KEM</span>'
					: '<span class="gen-pill-chip chip-broken">Broken by Shor</span>',
		},
	];

	const header = `<tr><th scope="col">&nbsp;</th>${GENERATIONS.map(
		(g) => `<th scope="col">${g.name}<br><span class="compare-year">${g.year}</span></th>`,
	).join('')}</tr>`;

	const body = rows
		.map(
			(r) =>
				`<tr><th scope="row">${r.field}</th>${GENERATIONS.map((g) => `<td>${r.get(g)}</td>`).join('')}</tr>`,
		)
		.join('');

	section.innerHTML = `
		<div class="section-heading-row">
			<div>
				<p class="section-kicker">Compare across</p>
				<h2 id="compare-heading">All five at once</h2>
				<p class="panel-copy">The five-generation tablist lets you drill into one; this table puts every generation on the same screen so the contrast — mechanism, hard problem, size, quantum status — is unmissable.</p>
			</div>
		</div>
		<div class="table-shell" tabindex="0" role="region" aria-label="All five generations compared">
			<table class="math-table compare-table">
				<thead>${header}</thead>
				<tbody>${body}</tbody>
			</table>
		</div>
	`;
	return section;
}

// ---------- 7. Sizes comparison ----------------------------------------------

function renderSizes(): HTMLElement {
	const section = el('section', 'lab-section');
	section.id = 'sizes';
	section.setAttribute('aria-labelledby', 'sizes-heading');

	const max = Math.max(...SIZES.map((s) => s.bytes));
	const rows = SIZES.map((s) => {
		const pct = Math.max(2, (s.bytes / max) * 100);
		return `
			<li class="size-row">
				<div class="size-label"><strong>${s.label}</strong> <span class="size-bytes">${s.bytes.toLocaleString()} B</span></div>
				<div class="size-bar-track"><div class="size-bar-fill size-bar-fill--${s.id}" style="width: ${pct.toFixed(1)}%"></div></div>
				<p class="size-note">${s.note}</p>
			</li>
		`;
	}).join('');

	section.innerHTML = `
		<div class="section-heading-row">
			<div>
				<p class="section-kicker">Section · 7</p>
				<h2 id="sizes-heading">Sizes across generations</h2>
				<p class="panel-copy">Compare the bytes in selected public values and the TLS hybrid client share. The ML-KEM-768 encapsulation key is 37 times the size of an X25519 share. The hybrid also sends an X25519 share to retain a classical component alongside ML-KEM.</p>
			</div>
		</div>
		<ul class="size-list" aria-label="Byte sizes of selected public values and the hybrid client share">${rows}</ul>
	`;
	return section;
}

// ---------- 8. History timeline ----------------------------------------------

function renderHistory(): HTMLElement {
	const section = el('section', 'lab-section');
	section.id = 'history';
	section.setAttribute('aria-labelledby', 'history-heading');

	const items = HISTORY.map(
		(h) => `
		<li class="hist-item hist-item--${h.kind}">
			<div class="hist-year">${h.year}</div>
			<div class="hist-body">
				<p class="hist-kind">${h.kind}</p>
				<h3>${h.title}</h3>
				<p class="panel-copy">${h.body}</p>
				${h.source ? `<p class="panel-copy"><a href="${h.source.url}">${h.source.label}</a></p>` : ''}
			</div>
		</li>
	`,
	).join('');

	section.innerHTML = `
		<div class="section-heading-row">
			<div>
				<p class="section-kicker">Section · 8</p>
				<h2 id="history-heading">A dated history</h2>
				<p class="panel-copy">Every entry below is something you can look up — paper, attack, RFC, FIPS standard.</p>
			</div>
		</div>
		<ol class="hist-list">${items}</ol>
	`;
	return section;
}

// ---------- 9. Production deployments ---------------------------------------

function renderDeployments(): HTMLElement {
	const section = el('section', 'lab-section');
	section.id = 'production';
	section.setAttribute('aria-labelledby', 'production-heading');

	const cards = DEPLOYMENTS.map(
		(d) => `
		<article class="panel-card">
			<p class="hero-metric-label">${d.year}</p>
			<h3>${d.name}</h3>
			<p class="panel-copy">${d.what}</p>
			<p class="panel-copy"><a class="deployment-link" href="${d.url}" target="_blank" rel="noopener noreferrer" aria-label="Source for ${d.name}">Source ↗</a></p>
		</article>
	`,
	).join('');

	section.innerHTML = `
		<div class="section-heading-row">
			<div>
				<p class="section-kicker">Section · 9</p>
				<h2 id="production-heading">Production today</h2>
				<p class="panel-copy">Examples of hybrid key establishment in TLS and messaging, with sources for each deployment.</p>
			</div>
		</div>
		<div class="reuse-grid">${cards}</div>
	`;
	return section;
}

// ---------- 10. Shor's algorithm ---------------------------------------------

// Classical implementation of Shor's order-finding subroutine.  The
// quantum part of Shor — finding the period of f(x) = a^x mod N — is
// what a fault-tolerant quantum computer does in polynomial time.
// Here we compute the period by brute force (feasible because N is tiny)
// and then run the same classical post-processing Shor would: take
// gcd(a^(r/2) ± 1, N) to recover non-trivial factors of N.
function shorClassical(N: number, a: number): {
	cycle: number[];
	period: number;
	successful: boolean;
	failureReason?: string;
	factors?: [number, number];
	half?: number;
} {
	if (gcdInt(a, N) !== 1) {
		return { cycle: [], period: 0, successful: false, failureReason: `gcd(${a}, ${N}) = ${gcdInt(a, N)} — already a factor, no Shor needed.` };
	}
	const cycle: number[] = [];
	let cur = 1;
	for (let i = 1; i <= N; i++) {
		cur = (cur * a) % N;
		cycle.push(cur);
		if (cur === 1) {
			const r = i;
			if (r % 2 !== 0) {
				return { cycle, period: r, successful: false, failureReason: `Period ${r} is odd — Shor retries with a different a.` };
			}
			const half = modPow(a, r / 2, N);
			if (half === N - 1) {
				return { cycle, period: r, successful: false, failureReason: `a^(r/2) = N − 1 — trivial case, Shor retries with a different a.`, half };
			}
			const f1 = gcdInt(half - 1, N);
			const f2 = gcdInt(half + 1, N);
			if (f1 > 1 && f1 < N && f2 > 1 && f2 < N && f1 * f2 === N) {
				return { cycle, period: r, half, successful: true, factors: [f1, f2] };
			}
			return { cycle, period: r, half, successful: false, failureReason: `Recovered gcds (${f1}, ${f2}) are not a clean factorisation — try a different a.` };
		}
	}
	return { cycle, period: 0, successful: false, failureReason: 'No period found within N — pick a smaller N or different a.' };
}

function gcdInt(a: number, b: number): number {
	let x = Math.abs(a);
	let y = Math.abs(b);
	while (y !== 0) {
		[x, y] = [y, x % y];
	}
	return x;
}

const SHOR_TARGETS = [15, 21, 33, 35, 39, 51, 55, 77, 85, 91];

function renderShor(): HTMLElement {
	const section = el('section', 'lab-section');
	section.id = 'shor';
	section.setAttribute('aria-labelledby', 'shor-heading');

	section.innerHTML = `
		<div class="section-heading-row">
			<div>
				<p class="section-kicker">Section · 10</p>
				<h2 id="shor-heading">Shor's algorithm — the threat</h2>
				<p class="panel-copy">A sufficiently large fault-tolerant quantum computer could use Shor's discrete-log algorithm against DH, ECDH, and X25519. The example below uses small public numbers to illustrate the order-finding problem from Shor's separate factoring algorithm. The browser finds the order by classical iteration and then uses it in the factoring step.</p>
			</div>
		</div>
		<div class="kx-inputs" role="group" aria-label="Shor inputs">
			<label>
				<span>Composite <code>N</code> to factor</span>
				<select id="shor-N">
					${SHOR_TARGETS.map((n) => `<option value="${n}"${n === 15 ? ' selected' : ''}>${n}</option>`).join('')}
				</select>
			</label>
			<label>
				<span>Random base <code>a</code> (coprime to N)</span>
				<input type="number" id="shor-a" min="2" value="2" />
			</label>
			<label class="kx-spans-both">
				<button id="shor-random-a" class="tab-button" type="button">Pick a new random a</button>
			</label>
		</div>
		<div id="shor-output" class="kx-output" aria-live="polite"></div>
		<div id="shor-viz" class="shor-viz-wrap"></div>
		<div class="panel-card shor-context">
			<h3>What the quantum part actually does</h3>
			<p class="panel-copy">
				<a href="https://doi.org/10.1137/S0097539795293172">Shor's factoring paper, §5</a>, starts from a superposition of exponents <code>x</code> and computes <code>f(x) = aˣ mod N</code> in a second register. It applies the quantum Fourier transform to the <strong>exponent register</strong> and measures a frequency sample. Continued fractions supply a possible order from the sample. Several samples or bases may be needed before verification yields a useful order.
			</p>
			<p class="panel-copy">
				<strong>Why the order-finding example differs from Module-LWE.</strong> Module-LWE presents noisy linear relations over a polynomial ring. The discrete-log order-finding argument above does not apply to those relations. ML-KEM's assessment depends on the known attacks and the chosen parameters.
			</p>
			<p class="panel-copy" id="galactic-note">
				<strong>The asymptotic picture changed in November 2026.</strong> A paper from Anthropic, <a href="https://github.com/anthropics/formal-math/blob/487d55985d80f85f6b749248c513ec43eae38336/lattices/papers/01-quasi-polynomial-quantum-algorithms.pdf" target="_blank" rel="noopener noreferrer"><cite>Galactic quasi-polynomial quantum algorithms for integral and module lattices</cite></a>, gives quantum algorithms for search Module-LWE over the ring ML-KEM uses, <code>Z[x]/(xⁿ + 1)</code>, that are quasi-polynomial as the ring degree <code>n</code> grows. ML-KEM fixes <code>n = 256</code> and varies the module rank across its parameter sets. The authors state in §12.5 that their algorithms are "not practical for the parameter sets of ML-KEM and ML-DSA." The growing-degree result changes the asymptotic picture for the paper's families. The paper gives no deployment ranking for standardized ML-KEM parameter sets or hybrid groups.
			</p>
			<h3>Quantum resource estimates</h3>
			<div class="table-shell" tabindex="0" role="region" aria-label="Quantum resource estimates to break RSA-2048 by factoring, 2048-bit Diffie-Hellman by finite-field discrete logarithm and NIST P-256 by elliptic-curve discrete logarithm, with the source of each estimate">
				<table class="math-table shor-resources">
					<thead><tr><th>Target</th><th>Logical qubits</th><th>Physical qubits</th><th>Wall time</th><th>Source</th></tr></thead>
					<tbody>
						<tr><td>RSA-2048</td><td class="mono-cell">≈ 6 190</td><td class="mono-cell">≈ 20 000 000</td><td class="mono-cell">≈ 8 hours</td><td>Gidney &amp; Ekerå, 2019</td></tr>
						<tr><td>2048-bit DH (FFDHE-2048, short exponent)</td><td class="mono-cell">not stated</td><td class="mono-cell">≈ 20 000 000</td><td class="mono-cell">≈ 1.2 hours per run</td><td>Gidney &amp; Ekerå, 2019, Table 4 (safe-prime, short exponent, z = 112; 9% retry risk)</td></tr>
						<tr><td>NIST P-256 (ECDLP)</td><td class="mono-cell">≤ 2 330</td><td class="mono-cell">not estimated</td><td class="mono-cell">not estimated</td><td><a href="https://arxiv.org/abs/1706.06752">Roetteler, Naehrig, Svore &amp; Lauter, ASIACRYPT 2017</a></td></tr>
					</tbody>
				</table>
			</div>
			<p class="kx-footnote">These figures come from two different papers and are not directly comparable. The RSA-2048 row is Gidney &amp; Ekerå's headline result, and the 8 hours is their figure for <em>factoring</em>, not for any discrete logarithm; its abstract-circuit logical-qubit count is 3n + 0.002·n·lg n — 6 190 at n = 2048. The finite-field row is the safe-prime short-exponent case from their Table 4, which reports physical qubits and runtime <em>per run</em> (with a 9% chance of needing another run) and states no logical-qubit count, so that cell is left empty rather than borrowed from the factoring circuit; with full-length exponents the same table gives 26 megaqubits and 11 hours per run, and Shor's algorithm with the group order known gives 26 megaqubits and 7.0 hours per run (their Table 5). The ECDLP row uses Roetteler et al.'s bound of 9n + 2⌈log₂ n⌉ + 10 logical qubits, giving 2 330 for the studied NIST P-256 curve. The paper supplies a circuit estimate. A physical-qubit count or elapsed time would require a separate hardware and error-correction model.</p>
		</div>
	`;

	const nSel = section.querySelector<HTMLSelectElement>('#shor-N')!;
	const aInput = section.querySelector<HTMLInputElement>('#shor-a')!;
	const randomBtn = section.querySelector<HTMLButtonElement>('#shor-random-a')!;
	const output = section.querySelector<HTMLElement>('#shor-output')!;
	const viz = section.querySelector<HTMLElement>('#shor-viz')!;

	function rerun(): void {
		const N = parseInt(nSel.value, 10);
		let a = clampInt(aInput.value, 2, N - 1, 2);
		const r = shorClassical(N, a);
		output.innerHTML = renderShorResult(N, a, r);
		viz.innerHTML = renderShorPeriodViz(N, a, r.period);
	}

	function pickRandomA(): void {
		const N = parseInt(nSel.value, 10);
		// Pick a coprime to N for a clean run.
		for (let attempt = 0; attempt < 100; attempt++) {
			const candidate = 2 + Math.floor(Math.random() * (N - 3));
			if (gcdInt(candidate, N) === 1) {
				aInput.value = String(candidate);
				rerun();
				return;
			}
		}
	}

	nSel.addEventListener('change', rerun);
	aInput.addEventListener('input', rerun);
	randomBtn.addEventListener('click', pickRandomA);

	rerun();
	return section;
}

function renderShorResult(
	N: number,
	a: number,
	r: ReturnType<typeof shorClassical>,
): string {
	const cycleHtml = r.cycle.length
		? r.cycle
				.map(
					(v, i) =>
						`<span class="shor-cycle-step${v === 1 && i === r.cycle.length - 1 ? ' shor-cycle-step--end' : ''}">${a}<sup>${i + 1}</sup> = ${v}</span>`,
				)
				.join('<span class="shor-cycle-arrow">→</span>')
		: '';
	if (!r.successful) {
		return `
			<div class="kx-side">
				<p class="hero-metric-label">Trying ${a}ˣ mod ${N}</p>
				<p class="mono-inline shor-cycle">${cycleHtml || '(no cycle)'}</p>
				${r.period ? `<p class="mono-inline">Period r = <strong>${r.period}</strong></p>` : ''}
				${r.half !== undefined ? `<p class="mono-inline">a<sup>r/2</sup> mod N = ${r.half}</p>` : ''}
				<p class="scenario-status--invalid">✗ ${r.failureReason}</p>
				<p class="kx-footnote">Shor's algorithm allows for some retries — about a constant fraction of choices of <code>a</code> yield a clean factorisation.</p>
			</div>
		`;
	}
	const [f1, f2] = r.factors!;
	return `
		<div class="kx-side">
			<p class="hero-metric-label">Trying ${a}ˣ mod ${N}</p>
			<p class="mono-inline shor-cycle">${cycleHtml}</p>
			<p class="mono-inline">Period r = <strong>${r.period}</strong> (even ✓)</p>
			<p class="mono-inline">a<sup>r/2</sup> mod N = ${a}<sup>${r.period / 2}</sup> mod ${N} = <strong>${r.half}</strong></p>
			<p class="mono-inline">gcd(${r.half} − 1, ${N}) = <strong>${f1}</strong></p>
			<p class="mono-inline">gcd(${r.half} + 1, ${N}) = <strong>${f2}</strong></p>
			<p class="scenario-status--valid">✓ ${N} = ${f1} × ${f2}</p>
		</div>
	`;
}

// The plots show a classical residue sequence and its DFT magnitude.
// The quantum algorithm instead measures a frequency after transforming
// the exponent register of the joint quantum state.
function renderShorPeriodViz(N: number, a: number, period: number): string {
	if (gcdInt(a, N) !== 1 || period <= 0) {
		return `<p class="shor-viz-note">Pick an <code>a</code> coprime to ${N} to see the periodic structure the quantum Fourier transform exploits.</p>`;
	}
	// Sample the periodic function over the displayed window.
	const cols = Math.min(48, Math.max(period * 3, 16));
	const fvals: number[] = [];
	let cur = 1;
	for (let x = 0; x < cols; x++) {
		fvals.push(cur);
		cur = (cur * a) % N;
	}

	// Classical |DFT| of the sampled window. We report the magnitude at
	// each frequency bin; a whole number of periods confines nonzero energy to harmonics.
	// We use a direct O(n^2) DFT
	// (cols is tiny). Bin 0 (the DC term) is dropped from the display since it
	// only reflects the mean and would dwarf the informative peaks.
	const mags: number[] = [];
	for (let k = 0; k < cols; k++) {
		let re = 0;
		let im = 0;
		for (let x = 0; x < cols; x++) {
			const ang = (-2 * Math.PI * k * x) / cols;
			re += fvals[x]! * Math.cos(ang);
			im += fvals[x]! * Math.sin(ang);
		}
		mags.push(Math.hypot(re, im));
	}
	const specVals = mags.slice(1); // drop DC bin
	const maxF = Math.max(...fvals, 1);
	const maxS = Math.max(...specVals, 1);

	// SVG geometry.
	const W = 640;
	const rowH = 120;
	const pad = 30;
	const barW = (W - 2 * pad) / cols;

	const fBars = fvals
		.map((v, x) => {
			const h = (v / maxF) * (rowH - 24);
			const inFirstPeriod = x < period;
			return `<rect class="shor-bar${inFirstPeriod ? ' shor-bar--period' : ''}" x="${pad + x * barW + 1}" y="${rowH - 4 - h}" width="${Math.max(1, barW - 2)}" height="${h}"><title>x=${x}: ${a}^${x} mod ${N} = ${v}</title></rect>`;
		})
		.join('');

	// Mark the first full period in the classical residue plot.
	const periodBracket = `
		<line class="shor-period-rule" x1="${pad}" y1="${rowH - 2}" x2="${pad + period * barW}" y2="${rowH - 2}" />
		<text class="shor-viz-tick" x="${pad + (period * barW) / 2}" y="${rowH + 12}" text-anchor="middle">period r = ${period}</text>
	`;

	const sBars = specVals
		.map((v, i) => {
			const k = i + 1;
			const h = (v / maxS) * (rowH - 24);
			// A bin is a "peak" if it is close to a multiple of cols/r.
			const nearestMultiple = Math.round((k * period) / cols) * (cols / period);
			const isPeak = Math.abs(k - nearestMultiple) < 0.5 && v > 0.35 * maxS;
			return `<rect class="shor-bar shor-bar--spec${isPeak ? ' shor-bar--peak' : ''}" x="${pad + i * barW + 1}" y="${rowH - 4 - h}" width="${Math.max(1, barW - 2)}" height="${h}"><title>frequency bin ${k}: |DFT| = ${v.toFixed(1)}</title></rect>`;
		})
		.join('');

	return `
		<div class="panel-card shor-viz-card">
			<div class="shor-viz-head">
				<h3>Periodicity in a classical plot</h3>
				<span class="shor-viz-badge">Classical Fourier illustration</span>
			</div>
			<p class="panel-copy shor-viz-lede">
				The first plot shows the residues in this classroom example. The second plots the magnitude of their classical DFT, with the zero-frequency bin omitted. In the quantum algorithm, the exponent-register measurement gives one frequency sample from a probability distribution.
			</p>
			<figure class="shor-viz-figure">
				<figcaption class="shor-viz-cap">Modular powers — <code>f(x) = ${a}ˣ mod ${N}</code> repeats every <strong>r = ${period}</strong> steps</figcaption>
				<svg viewBox="0 0 ${W} ${rowH + 20}" width="100%" role="img" aria-label="Bar plot of a to the x mod N, showing it repeats every ${period} steps">
					${fBars}
					${periodBracket}
				</svg>
			</figure>
			<figure class="shor-viz-figure">
				<figcaption class="shor-viz-cap">Classical |DFT| — harmonics occur at multiples of <code>window / r</code> when the window contains whole periods. A partial period spreads energy into neighboring bins.</figcaption>
				<svg viewBox="0 0 ${W} ${rowH + 8}" width="100%" role="img" aria-label="Classical Fourier magnitudes of the displayed modular powers, excluding bin zero">
					${sBars}
				</svg>
			</figure>
			<p class="kx-footnote shor-viz-foot">
				The browser already knows <code>r</code> from iterating the cycle. It uses that value to highlight harmonics in the plot. The quantum speed-up comes from efficiently sampling frequency information without enumerating the classical cycle. A single sample need not determine the order.
			</p>
		</div>
	`;
}

// ---------- 11. Module-LWE ---------------------------------------------------

// Scalar noisy equations for teaching. ML-KEM uses a module over a
// polynomial ring and a complete key-encapsulation construction.
function renderModuleLwe(): HTMLElement {
	const section = el('section', 'lab-section');
	section.id = 'mlwe';
	section.setAttribute('aria-labelledby', 'mlwe-heading');

	section.innerHTML = `
		<div class="section-heading-row">
			<div>
				<p class="section-kicker">Section · 11</p>
				<h2 id="mlwe-heading">Module-LWE — the new hard problem</h2>
				<p class="panel-copy">ML-KEM relies on the hardness of Module Learning With Errors. This scalar exercise shows how a small error vector changes <code>b = A·s + e mod q</code>. Toggle the error and compare the public vector with the same matrix and secret.</p>
			</div>
		</div>
		${toyBanner('The toy has three scalar equations modulo 11. In ML-KEM, A is a square k×k matrix of polynomials, with k ∈ {2, 3, 4}, degree below 256 and coefficients modulo 3329. The toy omits the polynomial structure and the KEM construction.')}
		<div class="kx-inputs mlwe-controls" role="group" aria-label="Module-LWE controls">
			<label class="mlwe-toggle">
				<input type="checkbox" id="mlwe-noise" checked />
				<span>Include the sampled error <code>e</code></span>
			</label>
		</div>
		<div class="kx-actions">
			<button id="mlwe-resample" class="tab-button" type="button">Resample A, s, e</button>
			<button id="mlwe-solve" class="tab-button" type="button">Solve A·s = b for s (Gaussian elimination)</button>
		</div>
		<div id="mlwe-output" class="kx-output" aria-live="polite"></div>
		<div id="mlwe-attack" class="kx-output" aria-live="polite"></div>
		<div class="panel-card">
			<h3>Why this is hard</h3>
			<p class="panel-copy">
				The matrix in this exercise is invertible. With <code>e = 0</code>, the ordinary linear solution is the original <code>s</code>. With a nonzero error, the unique solution to the exact equations differs from <code>s</code>, even if its entries are all small. The toy sampler can also draw an all-zero error. Those outcomes illustrate the limits of solving exact equations and provide no security estimate for an ML-KEM parameter set. In the standard, the noisy polynomial relations form the basis of an internal public-key encryption component used inside a KEM. See <a href="https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.203.pdf#page=22">FIPS 203 §§3 and 5, and Table 2</a>.
			</p>
		</div>
	`;

	const output = section.querySelector<HTMLElement>('#mlwe-output')!;
	const attackOut = section.querySelector<HTMLElement>('#mlwe-attack')!;
	const resampleBtn = section.querySelector<HTMLButtonElement>('#mlwe-resample')!;
	const solveBtn = section.querySelector<HTMLButtonElement>('#mlwe-solve')!;
	const noiseToggle = section.querySelector<HTMLInputElement>('#mlwe-noise')!;

	let instance = sampleModuleLwe();

	function render(): void {
		const useNoise = noiseToggle.checked;
		output.innerHTML = renderModuleLweInstance(instance, useNoise);
		attackOut.innerHTML = '';
	}
	function resample(): void {
		instance = sampleModuleLwe();
		render();
	}
	function solve(): void {
		const useNoise = noiseToggle.checked;
		attackOut.innerHTML = renderModuleLweSolve(instance, useNoise);
	}

	resampleBtn.addEventListener('click', resample);
	solveBtn.addEventListener('click', solve);
	noiseToggle.addEventListener('change', render);
	render();
	return section;
}

interface MlweInstance {
	q: number;
	n: number;
	k: number;
	A: number[][];
	s: number[];
	e: number[];
	bNoisy: number[]; // A·s + e mod q
	bClean: number[]; // A·s      mod q
}

function mlweMod(x: number, q: number): number {
	return ((x % q) + q) % q;
}

// Sample an invertible scalar matrix so the classroom system has a
// unique exact solution both with and without the sampled error.
function sampleModuleLwe(): MlweInstance {
	const q = 11;
	const n = 3;
	const k = 3;
	for (let attempt = 0; attempt < 200; attempt++) {
		const A: number[][] = Array.from({ length: k }, () =>
			Array.from({ length: n }, () => Math.floor(Math.random() * q)),
		);
		if (matDetInvertible(A, q)) {
			const s = Array.from({ length: n }, () => Math.floor(Math.random() * 3) - 1);
			const e = Array.from({ length: k }, () => Math.floor(Math.random() * 3) - 1);
			const bClean = A.map((row) =>
				mlweMod(row.reduce((acc, aij, j) => acc + aij * s[j]!, 0), q),
			);
			const bNoisy = bClean.map((v, i) => mlweMod(v + e[i]!, q));
			return { q, n, k, A, s, e, bNoisy, bClean };
		}
	}
	// Fallback: identity A (always invertible) — keeps the demo deterministic
	// even in the astronomically unlikely case above never hits.
	const A = [
		[1, 0, 0],
		[0, 1, 0],
		[0, 0, 1],
	];
	const s = [1, -1, 0];
	const e = [0, 1, -1];
	const bClean = A.map((row) => mlweMod(row.reduce((acc, aij, j) => acc + aij * s[j]!, 0), q));
	const bNoisy = bClean.map((v, i) => mlweMod(v + e[i]!, q));
	return { q, n, k, A, s, e, bNoisy, bClean };
}

// Is det(A) a unit mod q (i.e. gcd(det, q) = 1)? q = 11 is prime, so this is
// just det != 0 mod q, but we keep the general form.
function matDetInvertible(A: number[][], q: number): boolean {
	const n = A.length;
	const M = A.map((r) => r.slice());
	let det = 1;
	for (let col = 0; col < n; col++) {
		let piv = -1;
		for (let r = col; r < n; r++) {
			if (mlweMod(M[r]![col]!, q) !== 0) {
				piv = r;
				break;
			}
		}
		if (piv === -1) return false;
		if (piv !== col) {
			[M[col], M[piv]] = [M[piv]!, M[col]!];
			det = mlweMod(-det, q);
		}
		det = mlweMod(det * M[col]![col]!, q);
		const inv = modInverseSmall(M[col]![col]!, q);
		for (let r = col + 1; r < n; r++) {
			const factor = mlweMod(M[r]![col]! * inv, q);
			for (let c = col; c < n; c++) {
				M[r]![c] = mlweMod(M[r]![c]! - factor * M[col]![c]!, q);
			}
		}
	}
	return mlweMod(det, q) !== 0;
}

// Modular inverse of a small value mod prime q by brute search (q ≤ 11 here).
function modInverseSmall(a: number, q: number): number {
	const am = mlweMod(a, q);
	for (let x = 1; x < q; x++) {
		if (mlweMod(am * x, q) === 1) return x;
	}
	throw new Error(`no inverse of ${a} mod ${q}`);
}

// Solve A·x = b mod q by Gaussian elimination (q prime). Returns the unique
// solution vector x. Real code, no shortcuts — this is the exact classical
// attack, and its whole point is that it succeeds on the noise-free b and
// fails (recovers a wrong vector) on the noisy b.
function gaussSolveModQ(A: number[][], b: number[], q: number): number[] {
	const n = A.length;
	const M = A.map((r, i) => [...r, b[i]!]);
	for (let col = 0; col < n; col++) {
		let piv = -1;
		for (let r = col; r < n; r++) {
			if (mlweMod(M[r]![col]!, q) !== 0) {
				piv = r;
				break;
			}
		}
		if (piv === -1) throw new Error('singular');
		[M[col], M[piv]] = [M[piv]!, M[col]!];
		const inv = modInverseSmall(M[col]![col]!, q);
		for (let c = col; c <= n; c++) M[col]![c] = mlweMod(M[col]![c]! * inv, q);
		for (let r = 0; r < n; r++) {
			if (r === col) continue;
			const factor = mlweMod(M[r]![col]!, q);
			for (let c = col; c <= n; c++) {
				M[r]![c] = mlweMod(M[r]![c]! - factor * M[col]![c]!, q);
			}
		}
	}
	return M.map((row) => mlweMod(row[n]!, q));
}

// Represent a residue in the centered range (−q/2, q/2] so "short" is visible.
function centeredRep(v: number, q: number): number {
	const m = mlweMod(v, q);
	return m > q / 2 ? m - q : m;
}

function fmtSignedLwe(v: number): string {
	return v >= 0 ? `+${v}` : `${v}`;
}

function renderModuleLweInstance(inst: MlweInstance, useNoise: boolean): string {
	const { q, n, k, A, s, e } = inst;
	const b = useNoise ? inst.bNoisy : inst.bClean;

	function matrixHtml(label: string, m: number[][]): string {
		const rows = m
			.map((row) => `<tr>${row.map((v) => `<td class="mono-cell">${v}</td>`).join('')}</tr>`)
			.join('');
		return `
			<div class="mlwe-matrix">
				<p class="hero-metric-label">${label}</p>
				<table class="mlwe-grid" aria-label="${label}"><tbody>${rows}</tbody></table>
			</div>
		`;
	}
	function vectorHtml(label: string, v: number[], signed = false): string {
		const cells = v
			.map((x) => `<td class="mono-cell">${signed ? fmtSignedLwe(x) : x}</td>`)
			.join('');
		return `
			<div class="mlwe-matrix">
				<p class="hero-metric-label">${label}</p>
				<table class="mlwe-grid" aria-label="${label}"><tbody><tr>${cells}</tr></tbody></table>
			</div>
		`;
	}

	const bLabel = useNoise ? `Public b = A·s + e mod ${q}` : `Public b = A·s mod ${q} (noise off)`;
	const eBlock = useNoise
		? vectorHtml('Error e (short)', e, true)
		: `<div class="mlwe-matrix mlwe-matrix--off">
				<p class="hero-metric-label">Error e</p>
				<table class="mlwe-grid" aria-label="Error e disabled"><tbody><tr>${e
					.map(() => `<td class="mono-cell mono-cell--off">0</td>`)
					.join('')}</tr></tbody></table>
			</div>`;

	return `
		<div class="mlwe-grid-row">
			${matrixHtml('Public A (k=' + k + ' × n=' + n + ')', A)}
			${vectorHtml('Secret s (short)', s, true)}
			${eBlock}
			${vectorHtml(bLabel, b)}
		</div>
		<p class="kx-footnote">
			Public: <strong>A</strong>, <strong>b</strong>.  Secret: <strong>s</strong>, <strong>e</strong>.  Modulus q = ${q}.  ${
				useNoise
					? 'The sampled error is <strong>included</strong>. It may be all zero.'
					: 'Noise is <strong>off</strong> — this is a plain linear system. Hit "Solve" and elimination recovers s exactly.'
			}  These are scalar equations over the field modulo 11.
		</p>
	`;
}

function renderModuleLweSolve(inst: MlweInstance, useNoise: boolean): string {
	const { q, A, s } = inst;
	const b = useNoise ? inst.bNoisy : inst.bClean;
	let solved: number[];
	try {
		solved = gaussSolveModQ(A, b, q);
	} catch {
		return `<p class="scenario-status--invalid">A turned out singular mod ${q} — hit Resample.</p>`;
	}
	// Compare the eliminated solution to the true short secret s.
	const sMod = s.map((v) => mlweMod(v, q));
	const exact = solved.every((v, i) => v === sMod[i]);
	const centered = solved.map((v) => centeredRep(v, q));
	const isShort = centered.every((v) => Math.abs(v) <= 1);

	const solvedCells = solved
		.map((v, i) => {
			const good = v === sMod[i];
			// State via symbol + colour, never colour alone.
			return `<td class="mono-cell ${good ? 'mlwe-cell--hit' : 'mlwe-cell--miss'}">${v}<span class="mlwe-cell-mark" aria-hidden="true">${good ? '✓' : '✗'}</span></td>`;
		})
		.join('');
	const sCells = sMod
		.map((v) => `<td class="mono-cell">${v}</td>`)
		.join('');

	const verdict = useNoise
		? exact
			? `<p class="scenario-status--valid">The solution equals <strong>s</strong>. The sampled error is all zero, so including it leaves the equations unchanged.</p>`
			: `<p class="scenario-status--pending">The exact-equation solution <strong>x = (${centered
					.map(fmtSignedLwe)
					.join(', ')})</strong> ${isShort ? 'has small entries' : 'has an entry outside {−1, 0, +1}'} and differs from <strong>s</strong>. This outcome describes the sample.</p>`
		: exact
			? `<p class="scenario-status--valid">✓ With no noise, Gaussian elimination recovers <strong>s exactly</strong> for this invertible matrix.</p>`
			: `<p class="scenario-status--invalid">Unexpected mismatch on a noise-free system — please resample.</p>`;

	return `
		<div class="attack-card mlwe-attack-card">
			<p class="hero-metric-label">Gaussian elimination on A·x = b mod ${q}</p>
			<div class="mlwe-solve-compare">
				<div class="mlwe-matrix">
					<p class="hero-metric-label">Recovered x</p>
					<table class="mlwe-grid" aria-label="Recovered vector x"><tbody><tr>${solvedCells}</tr></tbody></table>
				</div>
				<div class="mlwe-matrix">
					<p class="hero-metric-label">True secret s (mod ${q})</p>
					<table class="mlwe-grid" aria-label="True secret s"><tbody><tr>${sCells}</tr></tbody></table>
				</div>
			</div>
			${verdict}
		</div>
	`;
}

// ---------- 12. References + Glossary ---------------------------------------

function renderRefs(): HTMLElement {
	const section = el('section', 'lab-section');
	section.id = 'refs';
	section.setAttribute('aria-labelledby', 'refs-heading');

	const refs = REFERENCES.map(
		(r) => `
		<li class="ref-row">
			<span class="ref-meta">${r.authors} (${r.year})</span>
			<a class="ref-title" href="${r.url}" target="_blank" rel="noopener noreferrer">${r.title}</a>
			<span class="ref-venue">${r.venue}</span>
		</li>
	`,
	).join('');

	const glossary = GLOSSARY.map(
		(g) => `
		<div class="glossary-row">
			<dt>${g.term}</dt>
			<dd>${g.def}</dd>
		</div>
	`,
	).join('');

	section.innerHTML = `
		<div class="section-heading-row">
			<div>
				<p class="section-kicker">Section · 12</p>
				<h2 id="refs-heading">References &amp; glossary</h2>
				<p class="panel-copy">Canonical citations for everything claimed in the demo, plus a short glossary of the terms used.</p>
			</div>
		</div>
		<div class="refs-grid">
			<div>
				<h3 class="refs-subhead">References</h3>
				<ul class="refs-list">${refs}</ul>
			</div>
			<div>
				<h3 class="refs-subhead">Glossary</h3>
				<dl class="glossary">${glossary}</dl>
			</div>
		</div>
	`;
	return section;
}

// ---------- Exhibit strip ----------------------------------------------------

interface NavLink {
	hash: string;
	label: string;
}

const NAV_LINKS: NavLink[] = [
	{ hash: 'decision', label: 'Decide' },
	{ hash: 'generations', label: 'Generations' },
	{ hash: 'puzzles', label: 'Puzzles' },
	{ hash: 'dh', label: 'DH' },
	{ hash: 'mitm', label: 'MitM' },
	{ hash: 'ecdh', label: 'ECDH' },
	{ hash: 'kem', label: 'KEM' },
	{ hash: 'hybrid', label: 'Hybrid' },
	{ hash: 'compare', label: 'Compare' },
	{ hash: 'sizes', label: 'Sizes' },
	{ hash: 'history', label: 'History' },
	{ hash: 'production', label: 'Production' },
	{ hash: 'shor', label: 'Shor' },
	{ hash: 'mlwe', label: 'M-LWE' },
	{ hash: 'synthesis', label: 'Synthesis' },
	{ hash: 'refs', label: 'References' },
];

// The Challenge panel is the last part of <main> and has no number key.
const PAGE_LINKS: NavLink[] = [...NAV_LINKS, { hash: 'challenge', label: 'Challenge' }];
const NUMBER_KEYS = '1234567890';
const KEYBOARD_LINKS = NAV_LINKS.slice(0, NUMBER_KEYS.length);
const SHORTCUTS_PREFERENCE = 'key-exchange-single-key-shortcuts';

// The exhibit strip every lab shares: one numbered cell per part, Challenge last.
// The number is aria-hidden, so each link is named by its title alone.
function renderSectionNav(): HTMLElement {
	const nav = el('nav', 'exhibit-strip');
	nav.setAttribute('aria-label', 'Exhibits');
	nav.innerHTML = `<div class="kbd-settings">
		<label><input id="single-key-shortcuts" type="checkbox" checked /> Enable single-key shortcuts</label>
		<button id="show-keyboard-help" class="tab-button" type="button" aria-haspopup="dialog" aria-controls="keyboard-help">Keyboard shortcuts</button>
	</div><ol role="list">${PAGE_LINKS.map(
		(n, i) =>
			`<li><a class="exhibit-strip-item" href="#${n.hash}"><span class="exhibit-strip-num" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span> ${n.label}</a></li>`,
	).join('')}</ol>`;
	return nav;
}

function wireDeepLink(): void {
	const id = window.location.hash.replace(/^#/, '');
	if (!id) return;
	const target = document.getElementById(id);
	if (!target) return;
	// Defer one frame so the rendered layout is settled before scrolling.
	requestAnimationFrame(() => {
		target.scrollIntoView({ behavior: 'smooth', block: 'start' });
	});
}

// Strip scroll-spy: as sections cross above the middle of the viewport
// we mark the matching strip link with aria-current. IntersectionObserver lets us
// skip the scroll-listener-on-every-pixel pattern; we rebuild active state
// only when something actually crosses the threshold.
// Single-key navigation is optional and never runs while the user is typing.
function wireKeyboardShortcuts(): void {
	const shortcuts = document.querySelector<HTMLInputElement>('#single-key-shortcuts')!;
	const showHelp = document.querySelector<HTMLButtonElement>('#show-keyboard-help')!;
	try {
		shortcuts.checked = localStorage.getItem(SHORTCUTS_PREFERENCE) !== 'off';
	} catch {
		// The control still works for this page when storage is unavailable.
	}
	shortcuts.addEventListener('change', () => {
		try {
			localStorage.setItem(SHORTCUTS_PREFERENCE, shortcuts.checked ? 'on' : 'off');
		} catch {
			// Keep the learner’s current choice in the checkbox.
		}
	});

	const help = document.createElement('dialog');
	help.id = 'keyboard-help';
	help.className = 'kbd-help';
	help.setAttribute('aria-labelledby', 'kbd-help-title');
	help.innerHTML = `
		<div class="kbd-help-card">
			<h3 id="kbd-help-title">Keyboard shortcuts</h3>
			<p>Single-key shortcuts can be turned off next to the exhibit links.</p>
			<dl>
				${KEYBOARD_LINKS.map((n, i) => `<dt><kbd>${NUMBER_KEYS[i]}</kbd></dt><dd>Jump to ${n.label}</dd>`).join('')}
				<dt><kbd>?</kbd></dt><dd>Toggle this help</dd>
				<dt><kbd>Esc</kbd></dt><dd>Close help</dd>
			</dl>
			<button type="button" class="kbd-help-close tab-button" autofocus>Close</button>
		</div>
	`;
	document.body.appendChild(help);
	const closeBtn = help.querySelector<HTMLButtonElement>('.kbd-help-close')!;
	showHelp.addEventListener('click', () => help.showModal());
	closeBtn.addEventListener('click', () => help.close());

	function isTyping(): boolean {
		const a = document.activeElement;
		if (!a) return false;
		const tag = a.tagName.toLowerCase();
		return tag === 'input' || tag === 'textarea' || tag === 'select' || (a as HTMLElement).isContentEditable;
	}

	document.addEventListener('keydown', (e: KeyboardEvent) => {
		if (!shortcuts.checked || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || isTyping()) return;
		if (e.key === '?') {
			if (help.open) help.close();
			else help.showModal();
			e.preventDefault();
			return;
		}
		if (help.open) return;
		const target = e.key.length === 1 ? KEYBOARD_LINKS[NUMBER_KEYS.indexOf(e.key)] : undefined;
		if (!target) return;
		const destination = document.getElementById(target.hash);
		if (!destination) return;
		destination.scrollIntoView({ behavior: 'smooth', block: 'start' });
		history.replaceState(null, '', `#${target.hash}`);
		e.preventDefault();
	});
}

function wireScrollSpy(): void {
	const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('.exhibit-strip-item'));
	if (links.length === 0) return;
	const visible = new Set<string>();

	const observer = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				const id = entry.target.id;
				if (entry.isIntersecting) visible.add(id);
				else visible.delete(id);
			}
			// Highlight the first visible section in document order so the
			// active link tracks the section you're currently reading.
			const ids = PAGE_LINKS.map((n) => n.hash).filter((id) => visible.has(id));
			const active = ids[0];
			for (const link of links) {
				if (link.getAttribute('href') === `#${active}`) {
					link.setAttribute('aria-current', 'true');
				} else {
					link.removeAttribute('aria-current');
				}
			}
		},
		{ rootMargin: '-20% 0% -65% 0%' },
	);

	for (const link of links) {
		const id = link.getAttribute('href')?.slice(1);
		if (!id) continue;
		const target = document.getElementById(id);
		if (target) observer.observe(target);
	}
}

// ---------- Review date and status (end of the last exhibit) ---------------
// The scripture footer is static in index.html, after Further reading and Related demos.

function renderReviewStatus(): HTMLElement {
	const meta = el('div', 'footer-meta');
	const reviewed = '2026-06';
	meta.innerHTML = `
		<div class="footer-meta-item">
			<p class="hero-metric-label">Last reviewed</p>
			<p class="mono-inline">${reviewed}</p>
		</div>
		<div class="footer-meta-item">
			<p class="hero-metric-label">Status</p>
			<p class="panel-copy">Educational use only. Tiny parameters by design — they exist so the math is visible and the discrete-log break can run in milliseconds. Use a vetted library (BoringSSL, OpenSSL, liboqs, libsodium, BouncyCastle) for production.</p>
		</div>
	`;
	return meta;
}

// ---------- mountApp ---------------------------------------------------------

export function mountApp(root: HTMLElement): void {
	const state: SharedSecrets = { kem: '' };

	// The lesson's parts go straight into <main>, ahead of the Challenge panel that index.html
	// already holds there, so `main > section` lists every exhibit with the Challenge last.
	const shell = document.createDocumentFragment();
	const hero = renderHero();
	hero.id = 'playground-heading';
	shell.appendChild(hero);
	shell.appendChild(renderChallengeCallout());
	shell.appendChild(renderSectionNav());
	shell.appendChild(renderBeginnerBanner());
	shell.appendChild(renderDecisionCard());
	shell.appendChild(renderTimeline());
	shell.appendChild(renderPuzzles());
	const dh = renderDhPlayground();
	shell.appendChild(dh.section);
	shell.appendChild(renderMitm());
	shell.appendChild(renderEcdhPlayground());
	shell.appendChild(renderKemSection(state));
	shell.appendChild(renderHybridSection(state, dh.sharedSecret));
	shell.appendChild(renderCompare());
	shell.appendChild(renderSizes());
	shell.appendChild(renderHistory());
	shell.appendChild(renderDeployments());
	shell.appendChild(renderShor());
	shell.appendChild(renderModuleLwe());
	shell.appendChild(renderSynthesis());
	const refs = renderRefs();
	refs.appendChild(renderReviewStatus());
	shell.appendChild(refs);

	root.prepend(shell);

	wireDeepLink();
	window.addEventListener('hashchange', wireDeepLink);
	wireScrollSpy();
	wireKeyboardShortcuts();
	wireCopyButtons(root);
}
