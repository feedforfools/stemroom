import { expect, test as setup } from '@playwright/test';

// The webkit and mobile projects depend on this: a browser that cannot open a page costs 30 s, not 120 s per test.
setup.setTimeout(30_000);
setup('WebKit opens a page', async ({ page }) => {
  await page.setContent('<h1>ok</h1>');
  await expect(page.locator('h1')).toHaveText('ok');
});
