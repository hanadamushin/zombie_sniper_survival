// Client's request (coordinator, after MP4): in single-player, opening the command layer from the
// field stops the clock; leaving it starts the clock again at the speed it had.
import { expect, test } from '@playwright/test';

test('the command layer pauses the clock and leaving it resumes; a speed chosen there is kept', async ({ page }) => {
  await page.goto('/?seed=12&scenario=0&res=fixed');
  await page.getByTestId('new-game').click();
  await page.getByTestId('intro-skip').click();
  await page.getByTestId('start-0').click();
  await page.waitForFunction(() => window.__game?.map != null && window.__game.state?.mode === 'tactical');
  const speed = () => page.evaluate(() => window.__game!.state!.time.speed);
  await page.keyboard.press('Digit2'); // x3
  await expect.poll(speed).toBe(3);
  await page.keyboard.press('Tab');
  await expect.poll(() => page.evaluate(() => window.__game!.state!.mode)).toBe('command');
  await expect.poll(speed).toBe(0);
  const minute = await page.evaluate(() => window.__game!.state!.time.minute);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__game!.state!.time.minute)).toBe(minute);
  await page.keyboard.press('Tab');
  await expect.poll(() => page.evaluate(() => window.__game!.state!.mode)).toBe('tactical');
  await expect.poll(speed).toBe(3);
  // A speed chosen in the command layer stays.
  await page.keyboard.press('Tab');
  await expect.poll(speed).toBe(0);
  await page.keyboard.press('Digit1');
  await expect.poll(speed).toBe(1);
  await page.keyboard.press('Tab');
  await expect.poll(() => page.evaluate(() => window.__game!.state!.mode)).toBe('tactical');
  expect(await speed()).toBe(1);
});
