import { hkdfSync } from 'node:crypto';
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
  const kemChip = page.locator('#hybrid-kem-chip');
  const dhExponent = page.locator('#dh-a');
  const encapsulate = page.getByRole('button', { name: 'Run encapsulation' });
  const combine = page.getByRole('button', { name: 'Combine DH + KEM' });
  const calculator = page.getByRole('region', { name: 'Hybrid combine' });
  await expect(calculator).toContainText('The displayed inputs and 32-byte output let you check the derivation');
  await expect(calculator.getByRole('note', { name: 'Threat model for this section' })).toHaveCount(0);
  await calculator.getByText('How does this differ from the TLS hybrid group?').click();
  await expect(calculator.getByText('The confidentiality hedge applies under those protocol assumptions.', { exact: false })).toBeVisible();
  await expect(kem).toContainText('secrets agree: ✓');
  await expect(hybrid).toContainText('Combiner output = HKDF-SHA256');
  const fullBytes = kem.locator('#kem-full-bytes');
  const summary = fullBytes.getByText('Full ML-KEM result bytes');
  await summary.press('Enter');
  await expect(fullBytes).toHaveJSProperty('open', true);
  const initialSecret = await fullBytes.locator('#kem-bob-bytes').textContent();
  await dhExponent.fill('');
  await expect(chip).toHaveText('waiting for DH half');
  await expect(kemChip).toHaveClass(/hybrid-half-val--set/);

  await page.evaluate(() => document.dispatchEvent(new Event('test-randomness-failure')));
  await encapsulate.press('Enter');
  await expect(kem).toContainText('Encapsulation failed: Simulated classroom randomness error');
  await expect(fullBytes).toHaveCount(0);
  await expect(encapsulate).toBeFocused();
  await expect(chip).toHaveText('waiting for DH half');
  await expect(kemChip).toHaveText('no current result');
  await expect(kemChip).not.toHaveClass(/hybrid-half-val--set/);
  await dhExponent.fill('7');
  await expect(chip).toHaveText('waiting for KEM half');
  await expect(hybrid).not.toContainText('Combiner output = HKDF-SHA256');
  await expect(combine).toBeDisabled();
  const pending = hybrid.getByText('Run or retry the KEM section');
  const pendingLink = await pending.elementHandle();
  await combine.press('Enter');
  await expect(combine).toBeFocused();
  await expect(pending).toBeVisible();
  expect(await pendingLink!.evaluate((link) => link.isConnected)).toBe(true);

  await dhExponent.fill('');
  await page.evaluate(() => document.dispatchEvent(new Event('test-randomness-restored')));
  await encapsulate.press('Enter');
  await expect(encapsulate).toBeEnabled();
  await expect(encapsulate).toBeFocused();
  await expect(kem).toContainText('secrets agree: ✓');
  await expect(fullBytes).toHaveJSProperty('open', true);
  await expect(fullBytes.locator('#kem-bob-bytes')).not.toHaveText(initialSecret!);
  await expect(chip).toHaveText('waiting for DH half');
  await expect(kemChip).toHaveClass(/hybrid-half-val--set/);
  await dhExponent.fill('7');
  await expect(hybrid).toContainText('Combiner output = HKDF-SHA256');

  await expect(combine).toBeEnabled();
  await combine.press('Enter');
  await expect(combine).toBeFocused();

  const kemSecret = await kem.getByRole('button', { name: 'Copy Alice’s recovered secret to clipboard', exact: true }).getAttribute('data-copy');
  expect(kemSecret).toMatch(/^[0-9a-f]{64}$/);
  const dhBytes = Buffer.alloc(4);
  dhBytes.writeUInt32BE(Number((5n ** (7n * 15n)) % 23n));
  await expect(hybrid.locator('#hybrid-dh-bytes')).toHaveText(dhBytes.toString('hex'));
  const inputs = Buffer.concat([Buffer.from(kemSecret!, 'hex'), dhBytes]);
  const expected = Buffer.from(hkdfSync('sha256', inputs, '', 'crypto-lab-key-exchange X25519MLKEM768 v1', 32)).toString('hex');
  await expect(hybrid.getByRole('button', { name: 'Copy educational combiner output to clipboard' })).toHaveAttribute('data-copy', expected);
  const { violations } = await new AxeBuilder({ page }).include('#kem-output').include('#hybrid')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations).toEqual([]);

  await summary.press('Enter');
  await expect(fullBytes).toHaveJSProperty('open', false);
  await encapsulate.press('Enter');
  await expect(kem).toContainText('secrets agree: ✓');
  await expect(fullBytes).toHaveJSProperty('open', false);
});
