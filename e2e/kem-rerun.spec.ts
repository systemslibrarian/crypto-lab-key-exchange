import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('a failed KEM rerun retires the old hybrid output until a successful retry', async ({ page }) => {
  await page.addInitScript(() => {
    const random = Crypto.prototype.getRandomValues;
    let fail = false;
    document.addEventListener('test-randomness-failure', () => { fail = true; });
    document.addEventListener('test-randomness-restored', () => { fail = false; });
    Crypto.prototype.getRandomValues = function <T extends ArrayBufferView | null>(input: T): T {
      if (fail) throw new Error('Simulated classroom randomness error');
      return random.call(this, input) as T;
    };
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./#kem');
  const kem = page.locator('#kem-output');
  const hybrid = page.locator('#hybrid-output');
  const chip = page.locator('#hybrid-out-chip');
  const encapsulate = page.getByRole('button', { name: 'Run encapsulation' });
  await expect(kem).toContainText('secrets agree: ✓');
  await expect(hybrid).toContainText('Combiner output = HKDF-SHA256');
  await page.evaluate(() => document.dispatchEvent(new Event('test-randomness-failure')));
  await encapsulate.click();
  await expect(kem).toContainText('Encapsulation failed: Simulated classroom randomness error');
  await expect(chip).toHaveText('waiting for KEM half');
  await expect(page.locator('#hybrid-kem-chip')).toHaveText('no current result');
  await expect(hybrid).not.toContainText('Combiner output = HKDF-SHA256');
  await page.locator('#dh-a').fill('7');
  await expect(chip).toHaveText('waiting for KEM half');

  await page.evaluate(() => document.dispatchEvent(new Event('test-randomness-restored')));
  await encapsulate.click();
  await expect(encapsulate).toBeEnabled();
  await expect(kem).toContainText('secrets agree: ✓');
  await expect(hybrid).toContainText('dh = 15');
  await expect(hybrid).toContainText('Combiner output = HKDF-SHA256');
  const { violations } = await new AxeBuilder({ page }).include('#kem-output').include('#hybrid-output')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations).toEqual([]);
});
