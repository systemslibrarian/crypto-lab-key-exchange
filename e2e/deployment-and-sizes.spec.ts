import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('ML-KEM sizes and PQ3 refresh scope are explicit', async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 900 });
  await page.goto('./#compare');
  const table = page.locator('#compare').getByRole('table');
  const sizeRow = table.getByRole('row', { name: /Typical key size/ });
  await expect(sizeRow).toContainText(/ML-KEM-512, 800 \/ 768 bytes; ML-KEM-768, 1184 \/ 1088 bytes; ML-KEM-1024, 1568 \/ 1568 bytes/);
  const pq3 = page.locator('#production article').filter({ has: page.getByRole('heading', { name: 'Apple iMessage' }) });
  await expect(pq3).toContainText('Kyber-1024 for initial key establishment');
  await expect(pq3).toContainText('Each message gets a new key, and a separate periodic Kyber-768 ratchet');
  await expect(pq3.getByRole('link')).toHaveAttribute('href', 'https://security.apple.com/blog/imessage-pq3/');

  const scan = await new AxeBuilder({ page }).include('#compare').include('#production')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

test('deployment examples distinguish TLS legs and launch scope', async ({ page }) => {
  await page.goto('./#production');
  const production = page.getByRole('region', { name: 'Production today' });
  const cloudflare = production.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Cloudflare' }) });
  const aws = production.getByRole('article').filter({ has: page.getByRole('heading', { name: 'AWS KMS' }) });

  await expect(cloudflare).toContainText('October 2022');
  await expect(cloudflare).toContainText('visitor-to-Cloudflare TLS 1.3');
  await expect(cloudflare).toContainText('compatible client');
  await expect(cloudflare).toContainText('September 2023');
  await expect(cloudflare).toContainText('compatible origin servers');
  await expect(cloudflare.getByRole('link', { name: 'Source for Cloudflare' }))
    .toHaveAttribute('href', 'https://blog.cloudflare.com/post-quantum-to-origins/');
  await expect(aws).toContainText('non-FIPS endpoints in the standard AWS partition');
});
