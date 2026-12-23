import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('hybrid teaching distinguishes group-specific order and parameter choices', async ({ page }) => {
  await page.goto('./#hybrid');
  const order = page.getByText('How does this differ from the TLS hybrid group?', { exact: true });
  await order.focus();
  await order.press('Enter');
  const hybrid = page.locator('#hybrid');
  await expect(hybrid).toContainText('ML-KEM comes first for X25519MLKEM768');
  await expect(hybrid).toContainText('The two SecP hybrid groups place ECDHE first');
  await expect(hybrid.getByRole('link', { name: 'RFC 10024 § 5' })).toBeVisible();
  await expect(hybrid).toContainText('the first secret comes from a scheme with a certified implementation');
  const guidance = page.getByText('Need post-quantum confidentiality', { exact: true });
  await expect(guidance.locator('..')).toContainText('Follow the parameter set required by your protocol and deployment');
  const scan = await new AxeBuilder({ page }).include('#hybrid')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

test('ML-KEM sizes and PQ3 refresh scope are explicit', async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 900 });
  await page.goto('./#compare');
  const table = page.locator('#compare').getByRole('table');
  const sizeRow = table.getByRole('row', { name: /Typical key size/ });
  await expect(sizeRow).toContainText(/ML-KEM-512, 800 \/ 768 bytes; ML-KEM-768, 1184 \/ 1088 bytes; ML-KEM-1024, 1568 \/ 1568 bytes/);
  await expect(sizeRow).toContainText('2,048-, 3,072-, 4,096-, 6,144-, and 8,192-bit prime moduli');
  await expect(sizeRow).toContainText('X25519 fixes the curve and encoding. TLS 1.3 can negotiate X25519 as a named group');
  await expect(page.locator('#hybrid')).toContainText('This calculation uses two secrets and a fixed label. A protocol like TLS also binds the handshake messages and authenticates the peer.');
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

test('the timeline separates the research prototype from the standardized TLS group', async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 900 });
  await page.goto('./#history');
  const early = page.locator('#history .hist-item').filter({ hasText: 'Experimental post-quantum TLS 1.2' });
  await expect(early).toContainText('2015');
  await expect(early).toContainText('OpenSSL prototype');
  await expect(early).toContainText('TLS 1.3 hybrid groups have their own wire format in RFC 10024');
  await expect(early.getByRole('link', { name: 'Bos et al., 2015, § V-B' }))
    .toHaveAttribute('href', 'https://www.ieee-security.org/TC/SP2015/papers-archived/6949a553.pdf');
  const chrome = page.locator('#production article').filter({ has: page.getByRole('heading', { name: 'Google Chrome' }) });
  await expect(chrome).toContainText('Chrome 124 enabled the draft Kyber hybrid');
  await expect(chrome).toContainText('Chrome 131 switched desktop TLS to the X25519MLKEM768 group');
  await expect(chrome.getByRole('link', { name: 'Source for Google Chrome' }))
    .toHaveAttribute('href', 'https://storage.googleapis.com/support-kms-prod/iyjek7IwHxgoOFAUNsErTMqBfhKrbd1STuVR#page=14');
  const scan = await new AxeBuilder({ page }).include('#history').include('#production')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

test('the timeline distinguishes Dual_EC_DRBG concerns from NIST’s removal', async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 900 });
  await page.goto('./#history');
  const history = page.locator('#history');
  const row = history.locator('.hist-item').filter({ hasText: 'Dual_EC_DRBG' });
  await expect(row).toContainText('2013');
  await expect(row).toContainText('concern about a potential backdoor');
  await expect(row).toContainText('removed it from SP 800-90A in the 2015 revision');
  await expect(page.getByRole('link', { name: 'SP 800-90A Rev. 1 removes Dual_EC_DRBG', exact: true }))
    .toHaveAttribute('href', 'https://csrc.nist.gov/news/2015/nist-computer-security-released-the-nist-sp-800-90');
  const scan = await new AxeBuilder({ page }).include('#history')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});
