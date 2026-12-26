import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

test('kitchen controls', { timeout: 90000 }, async (t) => {
  // Drive the real simulation with controlled inputs only in the local fixture.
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
            get ready() { return !!(poppy && cheeseModel && mousetrapModel && knifeModel) },
            startGame, advanceGame, jump, cheeses, obstacles, knives,
            collide(collect) {
              if (collect) {
                spawnCheese();
                cheeses.at(-1).position.copy(poppy.position);
              }
              spawnObstacle();
              obstacles.at(-1).position.copy(poppy.position);
            }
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
      await page.waitForFunction(() => window.game?.ready);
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
      // Collect and lose on the same tick, while jumping and holding right.
      await page.evaluate(() => game.collide(true));
      await page.waitForFunction(() => !game.running);
      assert.equal(await page.textContent('#final-score'), 'Final Score: 1');
      assert.equal(await page.textContent('#high-score-display'), 'High Score: 1');
      assert.equal(await page.textContent('#high-score'), 'Best: 1');
      assert.equal(await page.evaluate(() => localStorage.getItem('poppyHighScore')), '1');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'restart-button');
      await activate('#restart-button');
      assert.deepEqual(await page.evaluate(() => [
        game.running, game.right, game.player.x, game.player.y,
      ]), [true, 0, 0, 1.5]);
      await page.keyboard.up('d');
      assert.equal(await page.textContent('#current-score'), 'Score: 0');
      assert.equal(await page.textContent('#high-score'), 'Best: 1');
      if (mobile) await page.getByRole('button', { name: 'Jump' }).tap();
      else await page.keyboard.press('Space');
      await page.waitForFunction(() => game.player.y > 1.5);

      // A lower score on replay must not overwrite the record.
      await page.evaluate(() => game.collide(false));
      await page.waitForFunction(() => !game.running);
      assert.equal(await page.textContent('#final-score'), 'Final Score: 0');
      assert.equal(await page.textContent('#high-score-display'), 'High Score: 1');
      assert.equal(await page.textContent('#high-score'), 'Best: 1');
      assert.equal(await page.evaluate(() => localStorage.getItem('poppyHighScore')), '1');
      // Check focus in the click task, before the browser lays out the hidden overlay.
      assert.equal(await page.evaluate(() => {
        const retry = document.getElementById('restart-button');
        retry.click();
        return game.running && document.activeElement !== retry;
      }), true);

      await checkTiming(page);
      await checkSuspension(page);
      if (mobile) {
        await page.setViewportSize({ width: 360, height: 640 });
        await checkCanvas();
      }
      assert.deepEqual(errors, []);
    });
  }
});

// Run synchronously so real animation frames cannot interleave with synthetic timestamps.
async function checkTiming(page) {
  const runs = await page.evaluate(() => {
    const random = Math.random;
    Math.random = () => 0.5; // All objects start at z = -70.
    try {
      return [60, 10, 30, 120, 4].map(fps => {
        game.startGame();
        game.player.z = 100; // Keep this timing sample free of collisions.
        game.advanceGame(0);
        game.jump();
        let jumpHeight;
        for (let frame = 1; frame <= fps * 6; frame++) {
          game.advanceGame(frame * 1000 / fps);
          if (frame === fps / 2) jumpHeight = game.player.y;
        }
        const positions = items => items.map(item => +item.position.z.toFixed(2));
        return {
          fps, jumpHeight, landed: game.player.y,
          cheese: positions(game.cheeses), traps: positions(game.obstacles),
          knives: positions(game.knives),
        };
      });
    } finally {
      Math.random = random;
      game.startGame();
    }
  });
  for (const { fps, jumpHeight, ...state } of runs) {
    // Original 60 Hz trajectory at 0.5s and object positions after 6s.
    assert.ok(Math.abs(jumpHeight - 6.525) < 1e-8, `jump at ${fps} FPS`);
    assert.deepEqual(state, {
      landed: 1.5, cheese: [0.08, -51.76], traps: [1.52], knives: [-62.8],
    }, `motion and spawning at ${fps} FPS`);
  }
}

async function checkSuspension(page) {
  const result = await page.evaluate(() => {
    game.startGame();
    for (let ms = 0; ms <= 1700; ms += 100) game.advanceGame(ms);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    game.jump();
    const visibility = hidden => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const state = () => [game.player.x, game.player.y, game.left, game.cheeses.length];
    try {
      visibility(true);
      game.advanceGame(31000);
      const hidden = state();
      visibility(false);
      game.advanceGame(61700);
      const resumed = state();
      game.advanceGame(61800);
      const moving = state();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd' }));
      game.advanceGame(71800); // Foreground stall, at most 15 steps.
      const stalled = game.player.x;
      game.advanceGame(71850); // Only three more steps, no queued backlog.
      return { hidden, resumed, moving, stalled, next: game.player.x };
    } finally {
      delete document.hidden;
      game.startGame();
    }
  });
  assert.deepEqual(result.hidden, [0, 1.5, 0, 0]);
  assert.deepEqual(result.resumed, result.hidden);
  const [x, height, held, count] = result.moving;
  assert.deepEqual([x, held, count], [0, 0, 1]);
  assert.ok(Math.abs(height - 3.585) < 1e-8);
  assert.ok(Math.abs(result.stalled - 4.5) < 1e-8);
  assert.ok(Math.abs(result.next - 5.4) < 1e-8);
}
