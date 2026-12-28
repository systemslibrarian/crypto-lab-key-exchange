import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('editing a scalar cancels the ECDH walk and makes it available again', async ({ page }) => {
  await page.addInitScript(() => {
    const original = Object.getOwnPropertyDescriptor(Crypto.prototype, 'getRandomValues')!;
    document.addEventListener('restore-original-randomness', () => {
      Object.defineProperty(Crypto.prototype, 'getRandomValues', original);
    }, { once: true });
    Object.defineProperty(Crypto.prototype, 'getRandomValues', {
      configurable: true,
      value() { throw new Error('Unrelated automatic KEM example disabled for this browser check'); },
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install();
  await page.goto('./');
  const lesson = page.locator('#ecdh');
  const walk = lesson.getByRole('button', { name: 'Walk a·G one hop at a time' });
  const status = lesson.locator('#ec-walk-step');
  const alice = lesson.locator('#ec-a');
  const bob = lesson.locator('#ec-b');
  const result = lesson.locator('#ec-output');
  await alice.fill('8');
  await bob.fill('3');
  await walk.press('Enter');
  await expect(walk).toBeDisabled();
  await expect(status).toContainText('Hop 1 of 8');
  await expect(walk).toBeFocused();
  await page.clock.fastForward(650);
  await expect(status).toContainText('Hop 2 of 8');
  await page.keyboard.press('Space');
  await expect(status).toContainText('Hop 2 of 8');
  await expect(walk).toBeFocused();
  const hopHistory = lesson.getByRole('group', { name: 'Walk coordinates in order' });
  await hopHistory.getByText('Walk coordinates in order', { exact: true }).press('Enter');
  await expect(hopHistory.getByRole('listitem')).toHaveCount(2);
  await alice.fill('4');
  await expect(walk).toBeEnabled();
  await expect(walk).not.toHaveAttribute('aria-busy', 'true');
  await expect(status).toBeEmpty();
  await expect(hopHistory).toBeHidden();
  await page.clock.fastForward(10_000);
  await expect(status).toBeEmpty();
  await expect(result.locator('strong').filter({ hasText: '(0, 11)' })).toHaveCount(2);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await walk.click();
  await expect(status).toContainText('4·G = A = (3, 1)');
  await expect(hopHistory.getByRole('listitem')).toHaveText([
    '1·G = (5, 1)', '2·G = (6, 3)', '3·G = (10, 6)', '4·G = (3, 1)',
  ]);
  await expect(walk).toBeEnabled();

  await alice.fill('0');
  await expect(result).toContainText('Enter whole-number scalars from 1 to 18');
  await expect(alice).toHaveAttribute('aria-invalid', 'true');
  await expect(alice).toHaveAccessibleDescription(/Enter whole-number scalars from 1 to 18/);
  await expect(bob).not.toHaveAttribute('aria-invalid', 'true');
  await expect(result.getByText('a·B = b·A')).toHaveCount(0);
  await expect(walk).toBeDisabled();
  await expect(lesson.locator('#ec-plot')).toBeHidden();
  await expect(status).toBeEmpty();

  await bob.fill('2.5');
  await expect(bob).toHaveAttribute('aria-invalid', 'true');
  await expect(bob).toHaveAccessibleDescription(/Enter whole-number scalars from 1 to 18/);
  await alice.fill('4');
  await expect(alice).not.toHaveAttribute('aria-invalid', 'true');
  await expect(alice).toHaveAccessibleDescription('');
  await expect(walk).toBeDisabled();
  await bob.fill('3');
  await expect(bob).not.toHaveAttribute('aria-invalid', 'true');
  await expect(bob).toHaveAccessibleDescription('');
  await expect(result.locator('strong').filter({ hasText: '(0, 11)' })).toHaveCount(2);
  await expect(walk).toBeEnabled();
  await expect(lesson.locator('#ec-plot')).toBeVisible();
  await page.evaluate(() => document.dispatchEvent(new Event('restore-original-randomness')));
  const accessibility = await new AxeBuilder({ page }).include('#ecdh')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(accessibility.violations).toEqual([]);
});
