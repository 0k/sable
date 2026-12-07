import { expect, test, SIGNED_OUT } from './fixtures/test';

test.use({ storageState: SIGNED_OUT, viewport: { width: 1280, height: 800 } });

test('the composer keeps its whole border above the bottom of the window', async ({
  page,
  app,
  installRoomCore,
}) => {
  // The one-line composer, whose margin the bottom bar used to set.
  await page.addInitScript(() => {
    const stored = JSON.parse(localStorage.getItem('sable-preferences') ?? '{}') as object;
    localStorage.setItem('sable-preferences', JSON.stringify({ ...stored, composerForm: 'short' }));
  });
  await installRoomCore('ready');
  await app.openRoom('!room:example.test');

  await expect(page.locator('.composer-stack.short').first()).toBeVisible();
  const composer = await page.locator('.composer-stack').first().boundingBox();
  const dock = await page.locator('.composer-dock').first().boundingBox();
  if (!composer || !dock) throw new Error('The composer is not laid out.');

  expect(composer.y + composer.height).toBeLessThanOrEqual(dock.y + dock.height);
  expect(composer.y + composer.height).toBeLessThanOrEqual(800);
});
