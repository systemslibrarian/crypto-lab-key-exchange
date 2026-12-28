import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

for (const width of [390, 1280]) {
  test(`skip to content focuses the Key Exchange lesson at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('./')
    const lesson = page.getByRole('main')
    const skip = page.getByRole('link', { name: 'Skip to content' })
    await expect(lesson.getByRole('heading', { name: 'Key Exchange', exact: true })).toBeVisible()
    await expect(skip).toHaveCount(1)
    await page.keyboard.press('Tab')
    await expect(skip).toBeFocused()
    await expect(skip).toBeInViewport()
    await page.keyboard.press('Enter')
    await expect(lesson).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(lesson.locator(':focus')).toHaveCount(1)

    if (width === 390) {
      const scan = await new AxeBuilder({ page }).include('.exhibit-strip')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
      expect(scan.violations).toEqual([])
    }
  })
}

test('the note for new readers links to each part of the short route', async ({ page }) => {
  await page.goto('./')
  const note = page.getByRole('complementary', { name: 'New here?' })
  for (const [name, id] of [['DH', 'dh'], ['MitM', 'mitm'], ['KEM', 'kem'], ['Hybrid', 'hybrid'], ['Challenge', 'challenge']]) {
    await expect(note.getByRole('link', { name, exact: true })).toHaveAttribute('href', `#${id}`)
    await expect(page.locator(`#${id}`)).toHaveCount(1)
  }
})
