import { expect, test } from '@playwright/test';

test('restores a guest backup across two browser origins and keeps the original', async ({
  page,
}) => {
  await page.route('**/auth/v1/**', (route) => route.abort());
  await page.goto('/quick-log');
  await page.getByRole('checkbox', { name: /18 or older/ }).click();
  await page.getByRole('button', { name: 'Log one drink' }).click();
  await page.getByRole('button', { name: 'Log one non-alcoholic chaser' }).click();
  await expect(page.getByText('1 drink · 1 chaser', { exact: true })).toBeVisible();

  await page.goto('/quick-log/move');
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download guest logs' }).click();
  const backup = await downloaded;
  expect(backup.suggestedFilename()).toBe('dwd-guest-quick-log.json');

  const original = new URL(page.url());
  const destination = new URL(original);
  destination.hostname = original.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
  await page.goto(destination.href);
  await expect(page.getByRole('button', { name: 'Download guest logs' })).toHaveCount(0);
  await page.getByLabel('Guest backup file').setInputFiles(await backup.path());
  await page.getByRole('button', { name: 'Restore guest logs' }).click();
  await expect(page.getByText('Guest logs are saved on this device.')).toBeVisible();

  await page.goto(new URL('/quick-log', destination).href);
  await expect(page.getByRole('checkbox', { name: /18 or older/ })).toBeVisible();
  await page.getByRole('checkbox', { name: /18 or older/ }).click();
  await expect(page.getByText('1 drink · 1 chaser', { exact: true })).toBeVisible();
  await page.goto(new URL('/quick-log', original).href);
  await expect(page.getByText('1 drink · 1 chaser', { exact: true })).toBeVisible();
});
