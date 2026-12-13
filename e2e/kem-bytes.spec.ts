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
  const alice = details.locator('#kem-alice-bytes');
  await expect(alice).toHaveText(shared!);
  await expect(kem.getByRole('button', { name: 'Copy Bob’s shared secret to clipboard', exact: true }))
    .toHaveAttribute('data-copy', shared!);
  await expect(kem.getByRole('button', { name: 'Copy Alice’s recovered secret to clipboard', exact: true }))
    .toHaveAttribute('data-copy', (await alice.innerText()));
  await expect(page.locator('#hybrid-kem-bytes')).toHaveText(shared!);
  expect(await kem.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  const scan = await new AxeBuilder({ page }).include('#kem')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);

  await kem.getByRole('button', { name: 'Run encapsulation' }).click();
  await expect(details).toHaveJSProperty('open', true);
  await expect(copy).not.toHaveAttribute('data-copy', full!);
  await expect(ciphertext).toBeVisible();
  await expect(ciphertext).toHaveText((await copy.getAttribute('data-copy'))!);
  await details.getByText('Full ML-KEM result bytes', { exact: true }).press('Enter');
  await expect(ciphertext).toBeHidden();
});

test('KEM security wording describes a current belief and the observed behavior', async ({ page }) => {
  await page.goto('./#kem');
  const kem = page.locator('#kem');
  await expect(kem).toContainText('currently believed to resist large-scale quantum attacks');
  await expect(kem.getByRole('note', { name: 'Threat model for this section' }))
    .not.toContainText('✓ vs Large quantum computer');
  await expect(kem).toContainText('Secret Alice derives from the changed ciphertext');
  await expect(kem).toContainText('without an explicit failure flag');
  const classroomKeys = kem.getByText('Classroom keys only.').locator('..');
  await expect(classroomKeys).toBeVisible();
  await expect(classroomKeys).toContainText('Rerunning clears the previous display');
  await expect(classroomKeys).toContainText('does not guarantee that old copies are erased from memory');
  const checks = kem.getByText('Input checks come first.').locator('..');
  await expect(checks).toContainText('This panel generates the keys and ciphertext locally');
  await expect(checks).toContainText('coefficient-range check for the encapsulation key');
  await expect(checks).toContainText('checks the ciphertext length on every call');
  await expect(checks).toContainText('hash of its embedded encapsulation key');
  await expect(checks).toContainText('Implicit rejection still applies after those checks');
  await expect(checks.getByRole('link')).toHaveAttribute('href', /NIST\.FIPS\.203\.pdf#page=45$/);

  await expect(page.locator('#mitm')).toContainText('The tiny group here offers no such secrecy.');
});
