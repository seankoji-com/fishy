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
    // The script plays faster than a person. Let the short pause after a
    // catch pass, so the picture shows what a player would be looking at.
    await page.waitForFunction(() => {
      const button = document.querySelector('#action');
      return button?.dataset.mode !== 'cast' || button.getAttribute('aria-disabled') === 'false';
    });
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
  check(/FISH<.*STALL</.test(await page.locator('#scene').innerHTML()), 'crate becomes the stall');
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

  /** Check that every word in the drawing is at least 14 CSS px tall here. */
  const letteringIsReadable = async (when, expected) => {
    const words = await page.evaluate(() => {
      const scene = document.querySelector('#scene');
      const scale = scene.getBoundingClientRect().width / 400;
      return [...scene.querySelectorAll('text')].map((word) => ({
        word: word.textContent,
        px: Math.round(parseFloat(getComputedStyle(word).fontSize) * scale * 10) / 10,
      }));
    });
    const small = words.filter(({ px }) => px < 14).map(({ word, px }) => `"${word}" ${px}px`);
    const missing = expected.filter((want) => !words.some(({ word }) => word === want));
    check(
      small.length === 0 && missing.length === 0,
      `${when}: the words in the drawing are 14px or more at 360px wide` +
        (small.length ? ` (too small: ${small.join(', ')})` : '') +
        (missing.length ? ` (not found: ${missing.join(', ')})` : ''),
    );
  };
  await letteringIsReadable('first screen', ['SELL', 'near', 'Longer Rod', 'opens this']);

  const ink = 'rgb(24, 24, 27)';
  const colours = await page.evaluate(() =>
    ['#sell', '#buy-stall', '#buy-rod'].map(
      (id) => getComputedStyle(document.querySelector(id)).color,
    ),
  );
  check(
    colours.every((colour) => colour === ink),
    'the words on unavailable buttons stay black',
  );

  // A small phone, a player who owns the stall and the rod, has one minnow
  // in the basket and is fishing the near spot.
  await page.evaluate(() => {
    const save = {
      v: 1,
      coins: 0,
      basket: { minnow: 1, buttonfish: 0 },
      hasStall: true,
      hasRod: true,
      spot: 'near',
      caught: { minnow: 3, buttonfish: 0 },
      ordersFilled: 0,
    };
    window.localStorage.setItem('fishy.save.v1', JSON.stringify(save));
  });
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  check(
    (await page.locator('#hint').textContent()) === 'Tap the deep spot!',
    'the hint names the deep spot',
  );
  await letteringIsReadable('stall, rod and a fish', [
    'FISH',
    'STALL',
    '= 6',
    '×1',
    'near',
    'deep',
  ]);
  await page.screenshot({ path: join(shots, 'phone-360-stall-and-rod.png') });
  /** Tap a point given in scene units (the drawing is 400 by 310). */
  const tapScene = async (x, y) => {
    const box = await page.locator('#scene').boundingBox();
    await page.mouse.click(box.x + (x / 400) * box.width, box.y + (y / 310) * box.height);
  };
  const pressed = (id) => page.locator(id).getAttribute('aria-pressed');
  await tapScene(346, 284);
  check((await pressed('#spot-deep')) === 'true', 'a tap on the word "deep" picks the deep spot');
  await tapScene(252, 247);
  check((await pressed('#spot-near')) === 'true', 'a tap on the word "near" picks the near spot');

  // Start over from the bottom of the page comes back to the dock.
  await page.locator('#reset').scrollIntoViewIfNeeded();
  await page.locator('#reset').click();
  await page.locator('#reset-yes').click();
  const backAtTop = await page
    .waitForFunction(() => window.scrollY === 0, undefined, { timeout: 3000 })
    .then(
      () => true,
      () => false,
    );
  check(backAtTop, 'Start over scrolls back up to the cat');
  check(
    await page.evaluate(() => document.activeElement?.id === 'action'),
    'Start over hands the focus to Cast',
  );
  check(await page.locator('#reset').isVisible(), 'Start over is offered again afterwards');
  await small.close();

  const calm = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  });
  // Make every wait the longest one, so there is time to watch it.
  await calm.addInitScript(() => {
    Math.random = () => 0.999;
  });
  const calmPage = await calm.newPage();
  await calmPage.goto(url);
  await calmPage.locator('#action').click();
  const animation = await calmPage.evaluate(() => {
    const bob = document.querySelector('.bob');
    return bob ? getComputedStyle(bob).animationName : 'missing';
  });
  check(animation === 'none', 'reduced motion: the bobber does not animate');
  const moving = () =>
    calmPage.evaluate(() => ({
      shadow: document.querySelector('[data-layer="approach"]')?.getAttribute('transform'),
      marker: document.querySelector('#meter-marker')?.style.getPropertyValue('--progress'),
    }));
  const early = await moving();
  await calmPage.waitForTimeout(1500);
  const later = await moving();
  check(
    Boolean(early.shadow) && early.shadow === later.shadow,
    'reduced motion: the fish shadow holds still during the wait',
  );
  check(
    early.marker === later.marker,
    'reduced motion: the meter fish holds still during the wait',
  );
  await calmPage.waitForFunction(
    () => document.querySelector('#action')?.getAttribute('data-mode') === 'reel',
  );
  const atBite = await moving();
  check(
    atBite.shadow !== later.shadow && atBite.marker !== later.marker,
    'reduced motion: the bite still shows on the shadow and the meter',
  );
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

/**
 * What the player sees and what the page hears can be a moment apart. The
 * button is redrawn once a frame, and a click only arrives when the finger or
 * the Space key comes back up. The game can move on in between.
 *
 * These checks run the page on a clock and on frames that the test drives by
 * hand, so each press lands at an exact moment either side of a boundary. The
 * presses themselves are real mouse and keyboard input.
 */
async function boundaries(browser, url) {
  console.log('\nPresses at the boundaries');
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  await context.addInitScript(() => {
    // Every wait is the shortest one: the bite comes 1200 ms after the cast.
    Math.random = () => 0;
    let now = 1000;
    const queue = [];
    performance.now = () => now;
    window.requestAnimationFrame = (callback) => queue.push(callback);
    const draw = () => {
      for (const callback of queue.splice(0)) callback(now);
    };
    window.game_ = {
      /** Let time pass with no frame drawn. Stay under the clock's 250 ms step. */
      pass(ms) {
        now += ms;
      },
      draw,
      /** Let time pass, drawing a frame every 10 ms. */
      play(ms) {
        for (let left = ms; left > 0; left -= 10) {
          now += Math.min(10, left);
          draw();
        }
      },
    };
  });
  const page = await context.newPage();
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);

  const game = (method, ms) =>
    page.evaluate(([name, amount]) => window.game_[name](amount), [method, ms]);
  const look = () =>
    page.evaluate(() => {
      const button = document.querySelector('#action');
      return {
        mode: button.dataset.mode,
        notReady: button.getAttribute('aria-disabled') === 'true',
        hint: document.querySelector('#hint').textContent,
        basket: document.querySelector('#basket .sr-only').textContent,
        empty: document.querySelector('#basket .sr-only').textContent === 'Basket: empty',
        status: document.querySelector('#status').textContent.trim(),
      };
    });

  // Real input, sent straight to the middle of the button. Playwright's own
  // click would wait for frames that this page only draws when told to.
  const box = await page.locator('#action').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const tap = async () => {
    await page.mouse.down();
    await page.mouse.up();
  };
  await game('play', 100);
  check((await look()).mode === 'cast', 'the hand-driven page starts on Cast');

  // 1. Quick taps that land between two frames.
  await tap(); // cast: the bite comes in 1200 ms and lasts 2000 ms
  await game('play', 1190);
  check((await look()).mode === 'wait', 'ten ms before the bite the button shows Wait');
  await game('pass', 50);
  await tap();
  let seen = await look();
  check(
    seen.mode === 'reel' && seen.empty,
    'a tap on Wait just after the bite began shows Reel and does not catch the fish',
  );

  await game('play', 1900);
  check((await look()).mode === 'reel', 'ten ms before the window closes the button shows Reel');
  await game('pass', 100);
  await tap();
  seen = await look();
  check(
    seen.mode === 'cast' && seen.hint === 'It got away! Cast again.' && seen.empty,
    'a tap on Reel just after the window closed is a miss and does not cast again',
  );
  check(seen.status === 'It got away! Cast again.', 'the miss is read out');

  // 2. Casting again at once reads out the new wait, not the miss a second time.
  await tap();
  seen = await look();
  check(
    seen.mode === 'wait' && seen.hint === 'It got away! Try again…',
    'Cast works straight after a miss',
  );
  check(seen.status === 'Wait for the dip…', 'the miss is not read out a second time');

  // 3. Presses held across a boundary: down on one action, up after the next
  //    one has been drawn.
  await game('play', 1190);
  await page.mouse.down();
  await game('play', 60);
  check((await look()).mode === 'reel', 'the bite is drawn while the mouse button is still down');
  await page.mouse.up();
  seen = await look();
  check(seen.mode === 'reel' && seen.empty, 'a press that began on Wait does not catch the fish');

  await game('play', 1890);
  await page.mouse.down();
  await game('play', 100);
  check((await look()).mode === 'cast', 'the miss is drawn while the mouse button is still down');
  await page.mouse.up();
  seen = await look();
  check(
    seen.mode === 'cast' && seen.empty,
    'a press that began on Reel does not cast after the miss',
  );

  await page.locator('#action').focus();
  await page.keyboard.press('Enter'); // cast
  check((await look()).mode === 'wait', 'Enter casts on the hand-driven page');
  await game('play', 1190);
  await page.keyboard.down('Space');
  await game('play', 60);
  await page.keyboard.up('Space');
  seen = await look();
  check(
    seen.mode === 'reel' && seen.empty,
    'Space held from Wait into the bite does not catch the fish',
  );

  await game('play', 1890);
  await page.keyboard.down('Space');
  await game('play', 100);
  await page.keyboard.up('Space');
  seen = await look();
  check(seen.mode === 'cast' && seen.empty, 'Space held from Reel past the miss does not cast');

  // 4. After a catch Cast is not ready for 350 ms, and says so.
  await tap();
  await game('play', 1250);
  await tap(); // reel
  seen = await look();
  check(seen.mode === 'cast' && !seen.empty, 'a tap on Reel inside the window catches the fish');
  check(seen.notReady, 'straight after a catch Cast is marked not ready');
  check(seen.hint === 'Got one!', 'the hint does not ask for Cast while Cast is not ready');
  await tap();
  check((await look()).mode === 'cast', 'a double tap on Reel does not cast again');

  await game('play', 200);
  check((await look()).notReady, '200 ms after the catch Cast is still drawn as not ready');
  await game('pass', 151);
  await tap();
  check(
    (await look()).mode === 'cast',
    'a tap on Cast while it is still drawn as not ready does nothing, even after 350 ms',
  );
  await game('draw');
  seen = await look();
  check(
    !seen.notReady && seen.hint === 'Tap Cast',
    'the next frame draws Cast as ready and asks for it',
  );
  await tap();
  check((await look()).mode === 'wait', 'Cast works once it is drawn as ready');

  // 5. Presses that overlap. Each press keeps its own note of what it began
  //    on, so another key, another pointer or a move of the focus cannot
  //    change what it does.
  let basket = (await look()).basket;

  await game('play', 1190);
  await page.mouse.down(); // on Wait
  await page.keyboard.press('Tab'); // the focus leaves the button
  await game('play', 60);
  check((await look()).mode === 'reel', 'the bite is drawn after Tab, with the mouse still down');
  await page.mouse.up();
  seen = await look();
  check(
    seen.mode === 'reel' && seen.basket === basket,
    'mouse held from Wait, with Tab pressed meanwhile, does not catch the fish',
  );

  await game('play', 1890);
  await page.mouse.down(); // on Reel
  await page.keyboard.press('Tab');
  await game('play', 100);
  check((await look()).mode === 'cast', 'the miss is drawn after Tab, with the mouse still down');
  await page.mouse.up();
  seen = await look();
  check(
    seen.mode === 'cast' && seen.basket === basket,
    'mouse held from Reel, with Tab pressed meanwhile, does not cast after the miss',
  );

  await tap(); // cast
  check((await look()).mode === 'wait', 'Cast still works after those presses');
  await game('play', 1190);
  await page.mouse.down(); // on Wait
  await game('play', 60);
  await page.keyboard.down('Space'); // on Reel, while the mouse is still down
  await page.mouse.up();
  seen = await look();
  check(
    seen.mode === 'reel' && seen.basket === basket,
    'Space going down on Reel does not let a mouse press that began on Wait catch the fish',
  );
  // Chromium drops the Space click once the mouse has been let go, so
  // letting Space go does nothing here. A browser that does click would
  // catch the fish, which is fair: that Space press began on Reel.
  await page.keyboard.up('Space');
  seen = await look();
  check(
    seen.mode === 'reel' ? seen.basket === basket : seen.basket !== basket,
    'letting Space go afterwards does nothing, or catches the fish it began on',
  );
  if (seen.mode === 'reel') await tap();
  seen = await look();
  check(seen.mode === 'cast' && seen.basket !== basket, 'a fresh tap on Reel catches the fish');
  basket = seen.basket;

  await game('play', 400); // past the pause after the catch
  await page.keyboard.press('Enter'); // cast
  check((await look()).mode === 'wait', 'Enter casts after the pause');
  await game('play', 1190);
  await page.keyboard.down('Space'); // on Wait
  await page.keyboard.press('Enter'); // a second key, tapped meanwhile
  await game('play', 60);
  await page.keyboard.up('Space');
  seen = await look();
  check(
    seen.mode === 'reel' && seen.basket === basket,
    'Space held from Wait, with Enter tapped meanwhile, does not catch the fish',
  );

  await game('play', 2000); // let that one get away
  await page.keyboard.press('Enter'); // cast
  check((await look()).mode === 'wait', 'Enter casts after the miss');
  await game('play', 1190);
  await page.keyboard.down('Space'); // on Wait
  await page.keyboard.press('Tab'); // the focus leaves,
  await page.keyboard.press('Shift+Tab'); // and comes back
  await game('play', 60);
  await page.keyboard.up('Space');
  seen = await look();
  check(
    seen.mode === 'reel' && seen.basket === basket,
    'Space held from Wait, with the focus moved away and back, does not catch the fish',
  );

  // A finger. Chromium takes touch input through its debugging channel.
  const cdp = await context.newCDPSession(page);
  const finger = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
  const touch = (type) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [finger],
    });
  /** Wait for the click that follows a lifted finger. */
  const lifted = () => page.waitForTimeout(80);
  await game('play', 2000); // let that one get away too
  await touch('touchStart');
  await touch('touchEnd');
  await lifted();
  check((await look()).mode === 'wait', 'a finger tap casts on the hand-driven page');
  await game('play', 1190);
  await touch('touchStart'); // on Wait
  await game('play', 60);
  check((await look()).mode === 'reel', 'the bite is drawn while the finger is still down');
  await touch('touchEnd');
  await lifted();
  seen = await look();
  check(
    seen.mode === 'reel' && seen.basket === basket,
    'a finger held from Wait into the bite does not catch the fish',
  );
  await touch('touchStart'); // on Reel
  await touch('touchEnd');
  await lifted();
  seen = await look();
  check(seen.mode === 'cast' && seen.basket !== basket, 'a finger tap on Reel catches the fish');
  await context.close();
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
  await boundaries(browser, url);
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
