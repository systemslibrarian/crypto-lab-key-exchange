import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('changes clear the current signed-share refusal', async ({ page }) => {
	await page.goto('./#mitm');
	const message = page.locator('#mitm-msg');
	const button = page.locator('#mitm-authrun');
	const verdict = page.locator('#mitm-verdict');
	await message.fill('Classroom example');
	await button.focus();
	await button.press('Enter');
	await expect(verdict).toContainText('Alice stopped before sending');
	await expect(page.locator('#mitm-bob-read')).toHaveText('nothing');
	const scan = await new AxeBuilder({ page }).include('#mitm-relay-output')
		.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
	expect(scan.violations).toEqual([]);

	await message.fill('A different classroom message');
	await expect(verdict).toHaveCount(0);
	await button.press('Enter');
	await expect(verdict).toContainText('Alice stopped before sending');
	await page.locator('#mitm-tamper').check();
	await expect(verdict).toHaveCount(0);
});

test('a superseded signed-share check cannot restore a verdict', async ({ page }) => {
	await page.goto('./#mitm');
	const button = page.locator('#mitm-authrun');
	await button.evaluate((control) => {
		(control as HTMLButtonElement).click();
		const input = document.querySelector<HTMLInputElement>('#mitm-msg')!;
		input.value = 'Updated during the check';
		input.dispatchEvent(new Event('input', { bubbles: true }));
	});

	await expect(button).toBeEnabled();
	await expect(page.locator('#mitm-verdict')).toHaveCount(0);
	await button.press('Enter');
	await expect(page.locator('#mitm-verdict')).toContainText('Alice stopped before sending');
});
