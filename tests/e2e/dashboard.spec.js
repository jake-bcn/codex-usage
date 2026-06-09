import { expect, test } from '@playwright/test';

test('dashboard renders usage overview and selectable daily detail', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Usage dashboard' })).toBeVisible();
  await expect(page.locator('.card')).toHaveCount(3);
  await expect(page.locator('.day')).toHaveCount(2);
  expect(await page.locator('.turn').count()).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Today' }).click();
  await expect(page.locator('.day')).toHaveCount(1);

  const firstDay = page.locator('.day').first();
  await firstDay.click();

  await expect(firstDay).toHaveClass(/active/);
  await expect(page.locator('.drawer')).not.toHaveClass(/open/);

  await firstDay.dblclick();
  await expect(page.locator('.drawer')).toHaveClass(/open/);
  expect(await page.locator('.turn').count()).toBeGreaterThan(0);
});
