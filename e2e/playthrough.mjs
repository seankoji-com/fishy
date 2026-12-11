/**
 * Plays the built game in Chromium and checks the acceptance criteria of
 * issue #1 against the real page. Run `pnpm build` first, then `pnpm e2e`.
 *
 * It serves dist/ itself, plays both purchase orders at a phone and a
 * desktop size, and saves screenshots to .artifacts/screenshots/.
 *
 *   FISHY_CHROMIUM=/path/to/chrome  use a specific browser binary
 *   FISHY_SHOTS=dir                 where to put the screenshots
 */
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const dist = join(root, 'dist');
const shots = resolve(process.env.FISHY_SHOTS ?? join(root, '.artifacts', 'screenshots'));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function serve() {
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname);
    const file = normalize(join(dist, path === '/' ? 'index.html' : path));
    try {
      if (!file.startsWith(dist)) throw new Error('outside dist');
      const body = await readFile(file);
      response.writeHead(200, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      });
      response.end(body);
    } catch {
      const body = await readFile(join(dist, '404.html')).catch(() => 'Not found');
      response.writeHead(404, { 'content-type': TYPES['.html'] });
      response.end(body);
    }
  });
  return new Promise((done) => {
    server.listen(0, '127.0.0.1', () => done(server));
  });
}

const failures = [];
function check(condition, message) {
  if (condition) {
    console.log(`  ok    ${message}`);
  } else {
    console.log(`  FAIL  ${message}`);
    failures.push(message);
  }
}

/** Helpers bound to one page. */
function player(page, label) {
  const action = page.locator('#action');
  const mode = () => action.getAttribute('data-mode');
  const coins = async () => Number(await page.locator('#coins').textContent());
  const hint = () => page.locator('#hint').textContent();
  /** Screenshot from the top of the page, where the dock is. */
  async function shot(name) {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({ path: join(shots, `${label}-${name}.png`) });
  }

  async function waitForMode(wanted, timeout = 8000) {
    await page.waitForFunction(
      (value) => document.querySelector('#action')?.getAttribute('data-mode') === value,
      wanted,
      { timeout },
    );
  }

  /**
   * Click Reel. The button pulses while a fish is biting, so Playwright never
   * sees it as "stable"; `force` skips that wait and still clicks for real.
   */
  const reel = () => action.click({ force: true });

  /** Cast, wait for the bite and reel it in. */
  async function catchFish({ onBite, onCatch } = {}) {
    await page.waitForTimeout(400); // past the double-tap guard
    await action.click();
    await waitForMode('reel');
    if (onBite) await onBite();
    await reel();
    await waitForMode('cast');
    if (onCatch) await onCatch();
  }

  return { action, mode, coins, hint, shot, waitForMode, catchFish, reel };
}

async function noSidewaysScroll(page, message) {
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  check(fits, message);
}

/** Catch three minnows and sell them: the six coins both routes start from. */
async function firstSixCoins(page, p, { screenshots }) {
  check((await p.coins()) === 0, 'starts with 0 coins');
  check((await p.hint()) === 'Tap Cast', 'first hint is "Tap Cast"');
  check(
    (await page.locator('[data-part="paw-left"]').count()) === 1 &&
      (await page.locator('[data-part="paw-right"]').count()) === 1,
    'standing cat has both paws on its chest',
  );
  check(
    (await page.locator('#spot-deep').getAttribute('aria-disabled')) === 'true',
    'deep spot starts locked',
  );
  if (screenshots) await p.shot('1-first-screen');

  await p.catchFish({
    async onBite() {
      check((await p.hint()) === 'Now! Tap Reel!', 'bite shows "Now! Tap Reel!"');
      check(
        (await page.locator('[data-part="paw-right"]').count()) === 0 &&
          (await page.locator('[data-part="arm-rod"]').count()) === 1,
        'fishing cat: rod arm out, only the other paw on the chest',
      );
      if (screenshots) await p.shot('2-bite');
    },
    async onCatch() {
      check(
        (await page.locator('[data-part="arm-raised"]').count()) === 1 &&
          (await page.locator('[data-part="paw-right"]').count()) === 0 &&
          (await page.locator('[data-part="paw-left"]').count()) === 1,
        'cat lifting a catch: raised arm, only the other paw on the chest',
      );
    },
  });
  await p.catchFish();
  await p.catchFish();
  check((await p.hint()) === 'Sell your fish!', 'three minnows prompt "Sell your fish!"');
  await page.locator('#sell').click();
  check((await p.coins()) === 6, 'three minnows sell for 6 coins');
  check(
    (await p.hint()) === 'You can buy something! Pick one.',
    'six coins prompt the purchase choice',
  );
}

async function stallFirst(browser, url, viewport, label) {
  console.log(`\n${label}: Fish Stall first`);
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  const p = player(page, label);
  await noSidewaysScroll(page, `no sideways scroll at ${viewport.width}px`);

  await firstSixCoins(page, p, { screenshots: true });

  await page.locator('#buy-stall').click();
  check((await p.coins()) === 0, 'Fish Stall costs 6 coins');
  check(await page.locator('#order').isVisible(), 'stall adds the order button');
  check(
    (await page.locator('#scene').innerHTML()).includes('FISH STALL'),
    'crate becomes the stall',
  );
  await p.shot('3-after-fish-stall');

  await p.catchFish();
  await p.catchFish();
  check((await p.hint()) === 'Fill the stall order!', 'two minnows prompt the stall order');
  await page.locator('#order').click();
  check((await p.coins()) === 6, 'order pays 6 coins for 2 minnows (5 catches so far)');
  check(
    (await page.locator('#order').getAttribute('aria-disabled')) === 'true',
    'order waits for two more minnows',
  );

  await page.locator('#buy-rod').click();
  check((await p.coins()) === 0, 'Longer Rod costs 6 coins: both bought after 5 catches');
  check(
    (await page.locator('#spot-deep').getAttribute('aria-pressed')) === 'true',
    'rod opens the deep spot and points the next cast at it',
  );

  await p.catchFish({
    async onCatch() {
      check(
        (await page.locator('[data-part="held-fish"]').count()) === 1,
        'cat holds up the Buttonfish',
      );
      await p.shot('4-after-longer-rod-buttonfish');
    },
  });
  await page.locator('#sell').click();
  check((await p.coins()) === 3, 'a Buttonfish sells for 3 coins');

  // The order is repeatable, and regular sales still work beside it.
  await page.locator('#spot-near').click();
  check(
    (await page.locator('#spot-near').getAttribute('aria-pressed')) === 'true',
    'near spot is still available with the rod',
  );
  await p.catchFish();
  await p.catchFish();
  await page.locator('#order').click();
  check((await p.coins()) === 9, 'the stall order can be filled again');
  await p.catchFish();
  await page.locator('#sell').click();
  check((await p.coins()) === 11, 'a regular sale still pays 2 coins for a minnow');

  // Miss a bite on purpose.
  await p.catchFish();
  const coinsBefore = await p.coins();
  const basketBefore = await page.locator('#basket .sr-only').textContent();
  await page.waitForTimeout(400);
  await p.action.click();
  await p.waitForMode('reel');
  await p.waitForMode('cast', 4000);
  check((await p.hint()) === 'It got away! Cast again.', 'a miss says "It got away! Cast again."');
  check((await p.coins()) === coinsBefore, 'a miss keeps the coins');
  check(
    (await page.locator('#basket .sr-only').textContent()) === basketBefore,
    'a miss keeps the basket',
  );
  await p.action.click();
  check((await p.mode()) === 'wait', 'after a miss the next cast starts at once');
  await p.waitForMode('reel');
  await p.reel();
  await p.waitForMode('cast');

  // Keyboard: Space and Enter, with nothing focused.
  await page.evaluate(
    () => document.activeElement instanceof HTMLElement && document.activeElement.blur(),
  );
  await page.waitForTimeout(400);
  await page.keyboard.press('Space');
  check((await p.mode()) === 'wait', 'Space casts');
  await p.waitForMode('reel');
  await page.keyboard.press('Enter');
  check((await p.mode()) === 'cast', 'Enter reels');
  await page.waitForTimeout(400);
  await p.action.focus();
  await page.keyboard.press('Enter');
  check((await p.mode()) === 'wait', 'Enter on the focused button casts once');
  await p.waitForMode('reel');
  await page.keyboard.press('Space');
  check((await p.mode()) === 'cast', 'Space on the focused button reels');

  // Progress survives a reload; Start over clears it.
  const coinsSaved = await p.coins();
  await page.reload();
  check((await p.coins()) === coinsSaved, 'coins are saved across a reload');
  check(await page.locator('#order').isVisible(), 'the stall is saved across a reload');
  await page.locator('#reset').click();
  await page.locator('#reset-yes').click();
  check((await p.coins()) === 0, 'Start over goes back to 0 coins');
  check(await page.locator('#order').isHidden(), 'Start over removes the stall');
  await page.reload();
  check((await p.coins()) === 0, 'Start over is saved');

  await noSidewaysScroll(page, `still no sideways scroll at ${viewport.width}px`);
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await context.close();
}

async function rodFirst(browser, url, viewport, label) {
  console.log(`\n${label}: Longer Rod first`);
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  const p = player(page, label);

  await firstSixCoins(page, p, { screenshots: false });

  await page.locator('#buy-rod').click();
  check((await p.coins()) === 0, 'Longer Rod costs 6 coins');
  check(await page.locator('#order').isHidden(), 'no stall order without the stall');
  await p.catchFish();
  await p.catchFish({
    async onCatch() {
      await p.shot('5-rod-first-buttonfish');
    },
  });
  check((await p.hint()) === 'Sell your fish!', 'two Buttonfish prompt a sale');
  await page.locator('#sell').click();
  check((await p.coins()) === 6, 'two Buttonfish sell for 6 coins (5 catches so far)');
  await page.locator('#buy-stall').click();
  check((await p.coins()) === 0, 'Fish Stall costs 6 coins: both bought after 5 catches');
  await p.shot('6-rod-first-both-bought');
  await context.close();
}

async function extras(browser, url) {
  console.log('\nExtras');
  const small = await browser.newContext({ viewport: { width: 360, height: 640 } });
  const page = await small.newPage();
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  await noSidewaysScroll(page, 'no sideways scroll at 360px');
  await page.screenshot({ path: join(shots, 'phone-360-first-screen.png') });
  await small.close();

  const calm = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  });
  const calmPage = await calm.newPage();
  await calmPage.goto(url);
  await calmPage.locator('#action').click();
  const animation = await calmPage.evaluate(() => {
    const bob = document.querySelector('.bob');
    return bob ? getComputedStyle(bob).animationName : 'missing';
  });
  check(animation === 'none', 'reduced motion: the bobber does not animate');
  await calm.close();

  // The game must play with storage blocked.
  const blocked = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await blocked.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
  });
  const blockedPage = await blocked.newPage();
  const errors = [];
  blockedPage.on('pageerror', (error) => errors.push(String(error)));
  await blockedPage.goto(url);
  await blockedPage.locator('#action').click();
  check(
    (await blockedPage.locator('#action').getAttribute('data-mode')) === 'wait',
    'plays with localStorage blocked',
  );
  check(errors.length === 0, 'no errors with localStorage blocked');
  await blocked.close();
}

await mkdir(shots, { recursive: true });
const server = await serve();
const address = server.address();
const url = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/`;
const browser = await chromium.launch({
  executablePath: process.env.FISHY_CHROMIUM || undefined,
});

try {
  const sizes = [
    ['phone', { width: 390, height: 844 }],
    ['desktop', { width: 1280, height: 800 }],
  ];
  for (const [label, viewport] of sizes) {
    await stallFirst(browser, url, viewport, label);
    await rodFirst(browser, url, viewport, label);
  }
  await extras(browser, url);
} finally {
  await browser.close();
  server.close();
}

console.log(`\nScreenshots: ${shots}`);
if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed:\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('All checks passed.');
