import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('the periodicity plots distinguish classroom arithmetic from quantum sampling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  const lesson = page.locator('#shor');
  const visual = lesson.locator('#shor-viz');
  await expect(lesson.getByText('exponent register', { exact: true })).toBeVisible();
  await expect(lesson.getByText(/Several samples or bases may be needed/)).toBeVisible();
  await expect(visual.getByText('Classical Fourier illustration')).toBeVisible();
  await expect(visual.getByText(/when the window contains whole periods/)).toBeVisible();
  await expect(visual.locator('figcaption').first()).toContainText('r = 4');
  await expect(visual.locator('title').filter({ hasText: 'x=4:' })).toHaveText('x=4: 2^4 mod 15 = 1');

  await lesson.locator('#shor-N').selectOption('21');
  await lesson.locator('#shor-a').fill('4');
  await expect(visual.locator('figcaption').first()).toContainText('r = 3');
  await expect(visual.locator('title').filter({ hasText: 'x=3:' })).toHaveText('x=3: 4^3 mod 21 = 1');
  await lesson.locator('#shor-a').fill('3');
  await expect(visual.getByText(/Pick an .* coprime to 21/)).toBeVisible();
  await expect(visual.locator('figure')).toHaveCount(0);

  await expect(lesson.locator('#galactic-note')).toContainText('no deployment ranking');
  const resource = lesson.getByRole('row').filter({ hasText: 'NIST P-256 (ECDLP)' });
  await expect(resource).toContainText('≤ 2 330');
  await expect(resource.getByRole('cell', { name: 'not estimated' })).toHaveCount(2);

  const accessibility = await new AxeBuilder({ page }).include('#shor')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(accessibility.violations).toEqual([]);
});
