import { createECDH, hkdfSync } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('the chart counts encoded points, and the hybrid formula describes the displayed key', async ({ page }) => {
  await page.goto('.');
  const p256 = createECDH('prime256v1');
  p256.generateKeys();
  const rows = page.locator('#sizes .size-row');
  await expect(rows.nth(1).locator('.size-bytes')).toHaveText(p256.getPublicKey().length + ' B');
  await expect(rows.nth(1)).toContainText(p256.getPublicKey(undefined, 'compressed').length + ' bytes');
  await expect(rows.nth(2).locator('.size-bytes')).toHaveText('32 B');
  await expect(rows.nth(4)).toContainText('1120 bytes');

  await page.locator('#kem-run').click();
  const result = page.locator('#hybrid-output');
  await expect(result).toContainText('HKDF-SHA256(kem ‖ dh');
  const kemHex = await page.locator('#kem-output button[aria-label="Copy secret to clipboard"]').first().getAttribute('data-copy');
  expect(kemHex).toMatch(/^[0-9a-f]{64}$/i);
  const dh = Buffer.alloc(4);
  dh.writeUInt32BE(Number(await page.locator('#hybrid-dh-chip').innerText()));
  const inputs = Buffer.concat([Buffer.from(kemHex!, 'hex'), dh]);
  const expected = hkdfSync('sha256', inputs, Buffer.alloc(0), 'crypto-lab-key-exchange X25519MLKEM768 v1', 32);
  await expect(result.locator('button[data-copy]')).toHaveAttribute('data-copy', Buffer.from(expected).toString('hex'));
});
