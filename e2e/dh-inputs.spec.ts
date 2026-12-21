import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('invalid DH inputs retire arithmetic and the classical hybrid half', async ({ page }) => {
  // This test exercises only the standalone DH controls. Stop the unrelated
  // automatic KEM example before it can generate a key or compare ciphertexts.
  await page.addInitScript(() => {
    const original = Object.getOwnPropertyDescriptor(Crypto.prototype, 'getRandomValues')!;
    document.addEventListener('restore-original-randomness', () => {
      Object.defineProperty(Crypto.prototype, 'getRandomValues', original);
    }, { once: true });
    Object.defineProperty(Crypto.prototype, 'getRandomValues', {
      configurable: true,
      value() { throw new Error('KEM disabled for the DH inputs regression'); },
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./#dh');
  const result = page.locator('#dh-output');
  const chip = page.locator('#hybrid-dh-chip');
  const p = page.locator('#dh-p');
  const g = page.locator('#dh-g');
  const a = page.locator('#dh-a');
  const b = page.locator('#dh-b');
  await expect(result).toContainText('Both sides agree');
  await expect(chip).toHaveText('2');
  await p.fill('21');
  await expect(result).toContainText('21 is composite');
  await expect(p).toHaveAttribute('aria-invalid', 'true');
  await expect(p).toHaveAccessibleDescription(/21 is composite/);
  await expect(result.getByText('Both sides agree')).toHaveCount(0);
  await expect(page.locator('#dh-attack')).toBeDisabled();
  await expect(chip).toHaveText('waiting for valid DH inputs');
  await expect(page.locator('#hybrid-run')).toBeDisabled();
  await p.fill('23');
  await g.fill('23');
  await expect(result).toContainText('base g from 2 to p−1');
  await expect(p).not.toHaveAttribute('aria-invalid', 'true');
  await expect(g).toHaveAccessibleDescription(/base g from 2 to p−1/);
  await g.fill('5');
  await a.fill('6.5');
  await expect(result).toContainText('whole-number secret exponents');
  await expect(a).toHaveAccessibleDescription(/whole-number secret exponents/);
  await b.fill('');
  await expect(b).toHaveAccessibleDescription(/whole-number secret exponents/);
  await a.fill('6');
  await expect(a).not.toHaveAttribute('aria-invalid', 'true');
  await expect(result).not.toContainText('Both sides agree');
  await b.fill('15');
  await expect(b).not.toHaveAttribute('aria-invalid', 'true');
  await expect(b).toHaveAccessibleDescription('');
  await a.fill('');
  await expect(chip).toHaveText('waiting for valid DH inputs');
  await a.fill('7');
  await expect(result).toContainText('Both sides agree');
  await expect(chip).toHaveText('15');
  const signatureScope = page.locator('#mitm-signature-scope');
  await expect(signatureScope).toBeVisible();
  await expect(signatureScope).toContainText('Bob does not authenticate Alice.');
  await expect(signatureScope).toContainText('This comparison checks one substituted share.');
  await expect(signatureScope.getByRole('link', { name: 'RFC 4253 §8' })).toHaveAttribute('href', /#section-8$/);
  await expect(page.locator('#mitm-relay-output')).toBeEmpty();
  // For p = 23 and g = 22, odd exponents yield the boundary share 22.
  await g.fill('22');
  await expect(chip).toHaveText('22');
  await expect(result).toContainText('Both sides agree');
  await expect(result).toContainText('TLS FFDHE rejects a public share of 1 or p−1');
  await g.fill('5');
  await expect(result.getByText('TLS FFDHE rejects a public share', { exact: false })).toHaveCount(0);
  await expect(page.locator('#dh')).toContainText('2,048 to 8,192 bits');
  const strength = page.locator('#dh-strength-reference');
  const strengthSummary = strength.locator('summary');
  await expect(strengthSummary).toBeVisible({ timeout: 2000 });
  await strengthSummary.press('Enter');
  await expect(strength.getByRole('list')).toBeVisible();
  await expect(strength).toContainText('1,024-bit modulus with a 160-bit subgroup is rated at most 80 bits');
  await expect(strength).toContainText('2,048-bit modulus with a 224-bit subgroup is rated at 112 bits');
  await expect(strength).toContainText('The modulus size alone does not determine the rating');
  await expect(page.locator('#dh-attack-output')).toBeEmpty();
  await expect(page.locator('#kem-output')).toContainText('KEM disabled for the DH inputs regression');
  await page.getByText('Production decision card', { exact: false }).click();
  await expect(page.locator('.decision-details')).toContainText('does not establish constant-time execution');
  await expect(page.locator('#gen-detail-panel')).toContainText('multiplicative group modulo p');
  const logScope = 'Classical hardness depends on the modulus, the order of g, and the secret-exponent range.';
  await expect(page.locator('#gen-detail-panel')).toContainText(logScope);
  await expect(page.locator('#compare')).toContainText(logScope);
  await page.locator('#gen-tab-x25519').click();
  await expect(page.locator('#generations')).toContainText('Actual timing and leakage depend on the implementation.');
  await page.locator('#gen-tab-ecdh').click();
  await expect(page.locator('#generations')).toContainText('Encoded share lengths depend on the protocol.');
  const sizes = page.locator('#sizes');
  await expect(sizes).toContainText('37 times the size of an X25519 share');
  const hybridShare = sizes.getByRole('listitem').filter({ hasText: 'X25519MLKEM768 client share' });
  await expect(hybridShare).toContainText('1,216 B');
  await expect(hybridShare).toContainText('1,120 bytes');

  await page.evaluate(() => document.dispatchEvent(new Event('restore-original-randomness')));
  const scan = await new AxeBuilder({ page }).include('#dh').include('#mitm-signature-scope').include('#hybrid-output').include('.decision-details').include('#sizes')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

test('DH copy reports repeated success and denial with a stable keyboard control', async ({ page }) => {
  await page.addInitScript(() => {
    let writes = 0;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        async writeText(text: string) {
          document.body.dataset.testCopy = text;
          if (++writes === 3) throw new DOMException('Denied', 'NotAllowedError');
        },
      },
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./#dh');
  const button = page.locator('#dh-output').getByRole('button', { name: 'Copy shared to clipboard' }).first();
  const feedback = page.locator('#dh-output .copy-status').first();
  const getInput = async (id: string) => BigInt(await page.locator(id).inputValue());
  const p = await getInput('#dh-p');
  const g = await getInput('#dh-g');
  const a = await getInput('#dh-a');
  const b = await getInput('#dh-b');
  const expected = ((g ** b % p) ** a % p).toString();

  await button.press('Enter');
  await expect(feedback).toHaveText('Copied.');
  await button.press('Enter');
  await expect(feedback).toHaveText('Copied.');
  await expect(page.locator('body')).toHaveAttribute('data-test-copy', expected);
  await expect(button).toBeFocused();
  await expect(button).toContainText('shared');
  await expect(feedback).toBeEmpty();
  await button.press('Enter');
  await expect(feedback).toHaveText('Could not copy.');
  await expect(feedback).toHaveAttribute('role', 'status');
  await expect(button).toBeFocused();
  const scan = await new AxeBuilder({ page }).include('#dh')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});
