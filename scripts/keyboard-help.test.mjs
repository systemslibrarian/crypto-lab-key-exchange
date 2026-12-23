import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from '@playwright/test';

const file = await readFile(new URL('../src/ui.ts', import.meta.url), 'utf8');
const navigation = file.slice(file.indexOf('const NAV_LINKS:'), file.indexOf('function wireDeepLink()'));
const keyboard = file.slice(file.indexOf('function wireKeyboardShortcuts()'), file.indexOf('function wireScrollSpy()'));
const source = stripTypeScriptTypes(`
	function el(tag, className) {
		const element = document.createElement(tag);
		element.className = className;
		return element;
	}
	${navigation}
	${keyboard}
	document.querySelector('main').prepend(renderSectionNav());
	wireKeyboardShortcuts();
`);

test('keyboard help lists only working one-digit shortcuts', async () => {
	const browser = await chromium.launch();
	try {
		const context = await browser.newContext();
		const page = await context.newPage();
		const ids = Array.from(navigation.matchAll(/hash: '([^']+)'/g), ([, id]) => id);
		const parts = ids.map(id => `<section id="${id}">${id}</section>`).join('');
		await context.route('https://key-exchange.test/', route => route.fulfill({
			contentType: 'text/html',
			body: `<!doctype html><html lang="en"><title>Keyboard test</title><main><label>Prime <input></label><button type="button">Leave input</button>${parts}</main></html>`,
		}));
		await page.goto('https://key-exchange.test/');
		await page.addScriptTag({ content: source });
		await page.keyboard.press('?');
		const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
		assert.deepEqual(await help.locator('kbd').allTextContents(), [...'1234567890', '?', 'Esc']);
		assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Close');
		const scan = await new AxeBuilder({ page }).include('.kbd-help')
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
		assert.deepEqual(scan.violations.map(({ id }) => id), []);
		await page.keyboard.press('Escape');
		assert.equal(await help.isVisible(), false);
		await page.keyboard.press('0');
		assert.equal(new URL(page.url()).hash, `#${ids[9]}`);
		await page.getByRole('textbox', { name: 'Prime' }).press('1');
		assert.equal(new URL(page.url()).hash, `#${ids[9]}`);
		await page.getByRole('button', { name: 'Leave input' }).press('1');
		assert.equal(new URL(page.url()).hash, `#${ids[0]}`);

		const preference = page.getByRole('checkbox', { name: 'Enable single-key shortcuts' });
		const openHelp = page.getByRole('button', { name: 'Keyboard shortcuts' });
		await preference.press('Space');
		assert.equal(await preference.isChecked(), false);
		await openHelp.press('0');
		assert.equal(new URL(page.url()).hash, `#${ids[0]}`);
		await openHelp.press('?');
		assert.equal(await help.isVisible(), false);
		await openHelp.press('Enter');
		assert.equal(await help.isVisible(), true);
		await page.keyboard.press('Escape');
		assert.equal(await help.isVisible(), false);
		assert.equal(await openHelp.evaluate(element => element === document.activeElement), true);

		const settings = await new AxeBuilder({ page }).include('.kbd-settings')
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
		assert.deepEqual(settings.violations.map(({ id }) => id), []);
		await page.reload();
		await page.addScriptTag({ content: source });
		assert.equal(await preference.isChecked(), false);
		await page.getByRole('link', { name: 'Generations' }).press('Enter');
		assert.equal(new URL(page.url()).hash, '#generations');
		await preference.press('Space');
		assert.equal(await preference.isChecked(), true);
		await openHelp.press('1');
		assert.equal(new URL(page.url()).hash, `#${ids[0]}`);
	} finally {
		await browser.close();
	}
});
