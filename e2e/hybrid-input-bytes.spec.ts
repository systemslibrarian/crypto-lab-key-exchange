import { hkdfSync } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('displayed hybrid inputs reproduce the classroom result', async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 900 });
  await page.goto('./#hybrid');
  const hybrid = page.locator('#hybrid');
  const diagram = hybrid.getByRole('group', { name: 'Classroom combiner input order' });
  await expect(diagram.locator('.hybrid-half-label')).toHaveText([
    'First input · post-quantum', 'Second input · classical', 'HKDF',
  ]);
  const kem = hybrid.locator('#hybrid-kem-bytes');
  const dh = hybrid.locator('#hybrid-dh-bytes');
  const result = hybrid.locator('#hybrid-result-bytes');
  const label = hybrid.locator('#hybrid-info-label');
  const status = hybrid.getByRole('status').and(hybrid.locator('#hybrid-status'));
  await expect(hybrid.locator('#hybrid-output')).not.toHaveAttribute('aria-live');

  async function checkResult(decimal: number) {
    await expect(kem).toHaveText(/^[a-f0-9]{64}$/);
    const dhBytes = Buffer.alloc(4);
    dhBytes.writeUInt32BE(decimal);
    await expect(dh).toHaveText(dhBytes.toString('hex'));
    const input = Buffer.concat([Buffer.from(await kem.innerText(), 'hex'), dhBytes]);
    const info = await label.innerText();
    expect(info).toBe('crypto-lab-key-exchange X25519MLKEM768 v1');
    const expected = hkdfSync('sha256', input, Buffer.alloc(0), Buffer.from(info, 'utf8'), 32);
    await expect(result).toHaveText(Buffer.from(expected).toString('hex'));
    await expect(status).toHaveText('32-byte classroom output ready.');
  }

  await checkResult(2);
  const previousKem = await kem.innerText();
  const encapsulate = page.getByRole('button', { name: 'Run encapsulation' });
  await encapsulate.press('Enter');
  await expect(kem).not.toHaveText(previousKem);
  await checkResult(2);
  await expect(encapsulate).toBeFocused();
  await expect(encapsulate).toBeInViewport();
  await page.locator('#dh-a').fill('7');
  await checkResult(15);
  expect(await hybrid.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);

  const scan = await new AxeBuilder({ page }).include('#hybrid')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);

  await page.locator('#dh-a').fill('');
  await expect(kem).toHaveCount(0);
  await expect(dh).toHaveCount(0);
  await expect(result).toHaveCount(0);
  await expect(status).toHaveText('Waiting for valid Diffie–Hellman inputs.');
});

test('toy ECDH agreement carries no passive secrecy verdict', async ({ page }) => {
  await page.goto('./#ecdh');
  const section = page.locator('#ecdh');
  await expect(section.getByRole('note', { name: 'Threat model for this section' }))
    .toContainText('✗ vs Passive eavesdropper');
  await expect(section).toContainText('These classroom values do not hide the shared point');
  await page.locator('#ec-a').fill('2');
  await page.locator('#ec-b').fill('3');
  await expect(section.locator('#ec-output')).toContainText('(16, 13)');
  await page.locator('#ec-b').fill('');
  await expect(section.locator('#ec-output')).toContainText('Enter whole-number scalars');
  await expect(section.locator('#ec-output')).not.toContainText('(16, 13)');
});
