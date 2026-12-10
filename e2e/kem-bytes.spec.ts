import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('KEM result bytes remain available after clipboard refusal', async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 900 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => { throw new DOMException('Clipboard denied', 'NotAllowedError'); } },
    });
  });
  await page.goto('./#kem');
  const kem = page.locator('#kem');
  const copy = kem.getByRole('button', { name: 'Copy ciphertext to clipboard' });
  const details = kem.locator('#kem-full-bytes');
  const ciphertext = details.locator('#kem-ciphertext-bytes');
  await expect(ciphertext).toBeHidden();

  await copy.press('Enter');
  await expect(copy).toBeFocused();
  await expect(kem.getByText('Could not copy. Select the value under “Full ML-KEM result bytes”.')).toBeVisible();
  const full = await copy.getAttribute('data-copy');
  expect(full).toMatch(/^[0-9a-f]{2176}$/);
  await expect(ciphertext).toBeVisible();
  await expect(ciphertext).toHaveText(full!);

  const shared = await details.locator('#kem-bob-bytes').textContent();
  expect(shared).toMatch(/^[0-9a-f]{64}$/);
  await expect(details.locator('#kem-alice-bytes')).toHaveText(shared!);
  await expect(page.locator('#hybrid-kem-bytes')).toHaveText(shared!);
  expect(await kem.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  const scan = await new AxeBuilder({ page }).include('#kem')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);

  await kem.getByRole('button', { name: 'Run encapsulation' }).click();
  await expect(ciphertext).toBeHidden();
  await expect(copy).not.toHaveAttribute('data-copy', full!);
  await details.getByText('Full ML-KEM result bytes', { exact: true }).press('Enter');
  await expect(ciphertext).toBeVisible();
  await expect(ciphertext).toHaveText((await copy.getAttribute('data-copy'))!);
});

test('KEM security wording describes a current belief and the observed behavior', async ({ page }) => {
  await page.goto('./#kem');
  const kem = page.locator('#kem');
  await expect(kem).toContainText('currently believed to resist large-scale quantum attacks');
  await expect(kem.getByRole('note', { name: 'Threat model for this section' }))
    .not.toContainText('✓ vs Large quantum computer');
  await expect(kem).toContainText('Secret Alice derives from the changed ciphertext');
  await expect(kem).toContainText('without an explicit failure flag');
  await expect(page.locator('#mitm')).toContainText('The tiny group here offers no such secrecy.');
});
