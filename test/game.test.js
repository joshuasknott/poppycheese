import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

test('kitchen controls', { timeout: 90000 }, async (t) => {
  // Expose state only in the local fixture so retry doesn't depend on random spawns.
  const server = await createServer({
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false },
    plugins: [{
      name: 'game-fixture',
      transform(code, id) {
        if (id.endsWith('/src/main.js')) return code + `
          // Keep the first WebGL render and canvas resize, skip repeated GPU work in CI.
          composer.render = () => {};
          window.game = {
            get player() { return poppy?.position },
            get running() { return gameRunning },
            get left() { return keys.a.size },
            get right() { return keys.d.size },
            gameOver
          };
        `;
      },
    }],
  });
  t.after(() => server.close());
  await server.listen();
  const origin = server.resolvedUrls.local[0];
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    args: ['--enable-unsafe-swiftshader'],
  });
  t.after(() => browser.close());

  for (const mobile of [false, true]) {
    await t.test(mobile ? 'touch' : 'desktop', async (t) => {
      const page = await browser.newPage({
        viewport: mobile ? { width: 360, height: 640 } : { width: 900, height: 550 },
        isMobile: mobile, hasTouch: mobile,
        userAgent: mobile ? 'Android Mobile' : undefined,
      });
      t.after(() => page.close());
      const errors = [];
      page.setDefaultTimeout(25000);
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/*', route => {
        const url = route.request().url();
        if (url.startsWith(origin) || url.startsWith('blob:')) return route.continue();
        errors.push('Unexpected external request');
        return route.abort();
      });
      await page.goto(origin);
      await page.waitForFunction(() => window.game?.player);
      const checkCanvas = async () => {
        const { width, height } = page.viewportSize();
        // setViewportSize can resolve before the game's resize handler runs.
        await page.waitForFunction(({ width, height }) => {
          const canvas = document.querySelector('canvas');
          const rect = canvas?.getBoundingClientRect();
          return rect?.width === width && rect.height === height &&
            canvas.width === width && canvas.height === height;
        }, { width, height }, { timeout: 5000 });
        assert.deepEqual(await page.locator('canvas').boundingBox(), { x: 0, y: 0, width, height });
      };
      await checkCanvas();
      assert.equal(await page.locator('#left-control').isVisible(), mobile);
      // The Start button continuously animates, so target its visible center.
      const activate = async id => {
        const { x, y, width, height } = await page.locator(id).boundingBox();
        const center = [x + width / 2, y + height / 2];
        if (mobile) await page.touchscreen.tap(...center);
        else await page.mouse.click(...center);
      };
      assert.equal(await page.evaluate(() => game.running), false);
      await activate('#start-button');
      assert.equal(await page.evaluate(() => game.running), true);

      if (mobile) {
        await page.setViewportSize({ width: 844, height: 390 });
        await checkCanvas();
        const session = await page.context().newCDPSession(page);
        const { x, y } = await page.getByRole('button', { name: 'Move left' }).boundingBox();
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchStart', touchPoints: [{ x: x + 30, y: y + 30 }],
        });
        await page.waitForFunction(() => game.player.x < 0);
        await session.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
        assert.equal(await page.evaluate(() => game.left), 0);
        await page.getByRole('button', { name: 'Jump' }).tap();
      } else {
        await page.keyboard.down('a');
        await page.waitForFunction(() => game.player.x < 0);
        await page.evaluate(() => window.dispatchEvent(new Event('blur')));
        assert.equal(await page.evaluate(() => game.left), 0);
        await page.keyboard.up('a');
        await page.keyboard.press('Space');
      }

      await page.waitForFunction(() => game.player.y > 1.5);
      await page.keyboard.down('d');
      assert.equal(await page.evaluate(() => game.right), 1);
      await page.evaluate(() => game.gameOver());
      assert.equal(await page.evaluate(() => document.activeElement.id), 'restart-button');
      await activate('#restart-button');
      assert.deepEqual(await page.evaluate(() => [
        game.running, game.right, game.player.x, game.player.y,
      ]), [true, 0, 0, 1.5]);
      await page.keyboard.up('d');
      if (mobile) {
        await page.setViewportSize({ width: 360, height: 640 });
        await checkCanvas();
      }
      assert.deepEqual(errors, []);
    });
  }
});
