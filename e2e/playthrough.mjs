/**
 * Plays the built game in Chromium and checks it against the real page: the
 * acceptance criteria of issue #1 (prices, both purchase orders, saving) and
 * the fishing itself (reading the bobber, hooking, the fight). Run
 * `pnpm build` first, then `pnpm e2e`.
 *
 * It serves dist/ itself and saves screenshots to .artifacts/screenshots/.
 *
 * Fishing takes timing, so most of the script runs the page on a clock, on
 * frames and on dice that it drives by hand. That makes every press land at
 * an exact moment, and makes the run the same every time. The presses
 * themselves are real mouse, keyboard and touch input. One part plays on the
 * real clock with real frames, to show that the page runs by itself.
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

const SAVE_KEY = 'fishy.save.v1';

/** A player who has caught fish before, so nothing is made easy for them. */
const SEASONED = {
  v: 2,
  coins: 0,
  basket: { minnow: 0, buttonfish: 0 },
  hasStall: false,
  hasRod: false,
  spot: 'near',
  caught: { minnow: 4, buttonfish: 0 },
  ordersFilled: 0,
  best: { minnow: 6, buttonfish: 0 },
};

/**
 * Runs in the page before the game starts. It replaces the clock, the frames
 * and the dice with ones the test drives:
 *
 * - Time only passes when the test says so.
 * - A frame is only drawn when the test says so.
 * - `Math.random` plays back the rolls the test queued. After those it
 *   follows `seed`, or returns 0 when `seed` is null. A roll of 0 means no
 *   nibbles, the shortest waits, the smallest fish and the earliest pulls.
 */
function handDriven({ seed, save, saveKey }) {
  const queued = [];
  let state = seed;
  Math.random = () => {
    if (queued.length > 0) return queued.shift();
    if (state === null) return 0;
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };

  let now = 1000;
  const frames = [];
  performance.now = () => now;
  window.requestAnimationFrame = (callback) => frames.push(callback);
  const draw = () => {
    for (const callback of frames.splice(0)) callback(now);
  };
  const seen = () => {
    const button = document.querySelector('#action');
    return {
      line: document.querySelector('#scene').dataset.line,
      mode: button.dataset.mode,
      pull: button.dataset.pull === 'true',
      ready: button.getAttribute('aria-disabled') !== 'true',
    };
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
    /**
     * Play until the screen shows one of `wants`, such as `{ line: 'biting' }`.
     * Returns how long that took, or -1 if `limit` ms went by first.
     */
    playUntil(wants, limit) {
      for (let played = 0; played <= limit; played += 10) {
        const screen = seen();
        const met = wants.some((want) =>
          Object.entries(want).every(([key, value]) => screen[key] === value),
        );
        if (met) return played;
        now += 10;
        draw();
      }
      return -1;
    },
    /** Queue the next rolls of the dice. */
    rolls(values) {
      queued.push(...values);
    },
  };

  if (save) {
    try {
      if (window.localStorage.getItem(saveKey) === null) {
        window.localStorage.setItem(saveKey, JSON.stringify(save));
      }
    } catch {
      // No storage: the game starts fresh.
    }
  }
}

/** Open the game on a hand-driven page. */
async function openHandDriven(browser, url, { viewport, seed = null, save = null, ...options }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, ...options });
  await context.addInitScript(handDriven, { seed, save, saveKey: SAVE_KEY });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  return { context, page, errors };
}

/** Helpers for a hand-driven page. */
function player(page, label) {
  const game = (method, ...args) =>
    page.evaluate(([name, rest]) => window.game_[name](...rest), [method, args]);
  const play = (ms) => game('play', ms);
  const pass = (ms) => game('pass', ms);
  const draw = () => game('draw');
  const rolls = (...values) => game('rolls', values);
  /** Play until the screen shows one of `wants`. Throws if it never does. */
  async function until(wants, limit = 30_000) {
    const list = Array.isArray(wants) ? wants : [wants];
    const took = await game('playUntil', list, limit);
    if (took < 0) throw new Error(`${label}: never saw ${JSON.stringify(list)}`);
    return took;
  }

  const look = () =>
    page.evaluate(() => {
      const button = document.querySelector('#action');
      const text = (selector) => document.querySelector(selector).textContent.trim();
      return {
        mode: button.dataset.mode,
        label: button.textContent,
        notReady: button.getAttribute('aria-disabled') === 'true',
        held: button.dataset.held === 'true',
        pull: button.dataset.pull === 'true',
        line: document.querySelector('#scene').dataset.line,
        hint: text('#hint'),
        basket: text('#basket .sr-only'),
        coins: Number(text('#coins')),
        status: text('#status'),
        alert: text('#alert'),
        tension: Number(
          document.querySelector('#meter-marker').style.getPropertyValue('--progress') || 0,
        ),
        meter: document.querySelector('#meter').dataset.line,
        top: Math.round(button.getBoundingClientRect().top + window.scrollY),
      };
    });

  /**
   * After a purchase the page scrolls back up to the dock by itself, and that
   * runs on the real clock. Wait for it, or the press lands where the button
   * was.
   */
  async function scrollSettled() {
    let last = await page.evaluate(() => window.scrollY);
    for (let tries = 0; last > 0 && tries < 50; tries += 1) {
      await page.waitForTimeout(50);
      const y = await page.evaluate(() => window.scrollY);
      if (y === last) return;
      last = y;
    }
  }

  // Real input, sent straight to the middle of the button. Playwright's own
  // click would wait for frames that this page only draws when told to.
  async function aim(selector = '#action') {
    await page.evaluate((target) => {
      const element = document.querySelector(target);
      const box = element.getBoundingClientRect();
      if (box.top < 0 || box.bottom > window.innerHeight) {
        element.scrollIntoView({ block: 'center', behavior: 'instant' });
      }
    }, selector);
    await scrollSettled();
    const box = await page.locator(selector).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  }
  async function down() {
    await aim();
    await page.mouse.down();
  }
  const up = () => page.mouse.up();
  async function tap() {
    await down();
    await up();
  }
  /** Click another button on the page, with the mouse. */
  async function click(selector) {
    await aim(selector);
    await page.mouse.down();
    await page.mouse.up();
  }

  const count = (selector) => page.locator(selector).count();

  /** Screenshot from the top of the page, where the dock is. */
  async function shot(name) {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({ path: join(shots, `${label}-${name}.png`) });
  }

  /** How quickly this player reacts to what the screen shows. */
  const REACT_MS = 150;

  /**
   * Fight the fish on the line the way the hint says: hold while it is calm,
   * let go when it pulls. `hold` and `letGo` are the input to fight with: the
   * mouse unless told otherwise.
   */
  async function fight({ onCalm, onPull, hold = down, letGo = up } = {}) {
    const over = { mode: 'cast' };
    await play(REACT_MS);
    while ((await look()).mode === 'reel') {
      await hold();
      if (onCalm) {
        await play(250);
        await onCalm();
        onCalm = null;
      }
      await until([{ pull: true }, over]);
      if ((await look()).mode !== 'reel') break;
      if (onPull) {
        await play(60);
        await onPull();
        onPull = null;
      }
      await play(REACT_MS);
      await letGo();
      await until([{ pull: false }, over]);
      await play(REACT_MS);
    }
    await letGo();
  }

  /** Cast, read the bobber, hook the bite and fight the fish in. */
  async function catchFish({ onWait, onBite, onHooked, onCalm, onPull, onCatch } = {}) {
    await play(400); // past the pause after a catch
    const before = (await look()).basket;
    await tap();
    if (onWait) {
      await play(500);
      await onWait();
    }
    await until({ line: 'biting' });
    if (onBite) await onBite();
    await play(REACT_MS);
    await tap();
    if (onHooked) await onHooked();
    await fight({ onCalm, onPull });
    const after = await look();
    if (after.basket === before) {
      throw new Error(`${label}: the fish was not landed: ${JSON.stringify(after)}`);
    }
    if (onCatch) await onCatch();
  }

  return {
    game,
    play,
    pass,
    draw,
    rolls,
    until,
    look,
    aim,
    down,
    up,
    tap,
    click,
    count,
    shot,
    fight,
    catchFish,
  };
}

async function noSidewaysScroll(page, message) {
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
  check(fits, message);
}

/** Check that every word in the drawing is at least 14 CSS px tall here. */
async function letteringIsReadable(page, when, expected) {
  const words = await page.evaluate(() => {
    const scene = document.querySelector('#scene');
    const scale = scene.getBoundingClientRect().width / 400;
    return [...scene.querySelectorAll('text')]
      .filter((word) => word.getBoundingClientRect().width > 0)
      .map((word) => ({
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
}

/** Check that every word drawn on the water has the paper-coloured halo. */
async function wordsOnWaterHaveHalo(page, when, expected) {
  const words = await page.evaluate(() => {
    const scene = document.querySelector('#scene');
    const frame = scene.getBoundingClientRect();
    const scale = frame.width / 400;
    return (
      [...scene.querySelectorAll('text')]
        .map((word) => {
          const box = word.getBoundingClientRect();
          const style = getComputedStyle(word);
          return {
            word: word.textContent,
            shown: box.width > 0 && style.visibility !== 'hidden',
            // Where the middle of the word is, in scene units.
            x: (box.left + box.width / 2 - frame.left) / scale,
            y: (box.top + box.height / 2 - frame.top) / scale,
            halo: style.paintOrder.startsWith('stroke') && parseFloat(style.strokeWidth) >= 4,
          };
        })
        // The water starts at y 178, and the dock stands in it up to x 204.
        .filter(({ shown, x, y }) => shown && y > 178 && x > 204)
    );
  });
  const bare = words.filter(({ halo }) => !halo).map(({ word }) => `"${word}"`);
  const missing = expected.filter((want) => !words.some(({ word }) => word === want));
  check(
    bare.length === 0 && missing.length === 0,
    `${when}: the words on the water have the paper halo` +
      (bare.length ? ` (no halo: ${bare.join(', ')})` : '') +
      (missing.length ? ` (not on the water: ${missing.join(', ')})` : ''),
  );
}

/** The paws rule, read from the page: one paw per arm that is not out. */
async function paws(p) {
  return {
    left: await p.count('[data-part="paw-left"]'),
    right: await p.count('[data-part="paw-right"]'),
    rodArm: await p.count('[data-part="arm-rod"]'),
    raisedArm: await p.count('[data-part="arm-raised"]'),
  };
}

/** Catch three minnows and sell them: the six coins both routes start from. */
async function firstSixCoins(page, p, { screenshots }) {
  let seen = await p.look();
  check(seen.coins === 0, 'starts with 0 coins');
  check(seen.hint === 'Tap Cast', 'first hint is "Tap Cast"');
  check(seen.label === 'Cast', 'the main button says Cast');
  let cat = await paws(p);
  check(cat.left === 1 && cat.right === 1, 'standing cat has both paws on its chest');
  check(
    (await page.locator('#spot-deep').getAttribute('aria-disabled')) === 'true',
    'deep spot starts locked',
  );
  if (screenshots) await p.shot('1-first-screen');

  let fightTop = 0;
  await p.catchFish({
    async onWait() {
      seen = await p.look();
      check(
        seen.hint === 'Wait for it to go right under',
        'the first cast says "Wait for it to go right under"',
      );
      check(
        seen.label === 'Hook!' && !seen.notReady,
        'while the line is out the button says Hook!',
      );
    },
    async onBite() {
      seen = await p.look();
      check(seen.hint === 'Now! Tap Hook!', 'the first bite says "Now! Tap Hook!"');
      cat = await paws(p);
      check(
        cat.right === 0 && cat.left === 1 && cat.rodArm === 1,
        'fishing cat: rod arm out, only the other paw on the chest',
      );
      if (screenshots) await p.shot('2-first-bite');
    },
    async onHooked() {
      seen = await p.look();
      fightTop = seen.top;
      check(
        seen.mode === 'reel' && seen.basket === 'Basket: empty',
        'hooking a fish does not catch it yet',
      );
      check(seen.label === 'Hold to reel', 'in the fight the button says "Hold to reel"');
      check(
        seen.hint === 'Hold to reel. Let go when it pulls!',
        'the first fight says "Hold to reel. Let go when it pulls!"',
      );
    },
    async onCalm() {
      seen = await p.look();
      check(seen.held && seen.tension > 0, 'holding the button reels and loads the line');
      cat = await paws(p);
      check(
        cat.right === 0 &&
          cat.left === 1 &&
          cat.rodArm === 1 &&
          (await p.count('[data-part="brows"]')) === 1,
        'fighting cat: rod arm out, only the other paw on the chest',
      );
      if (screenshots) await p.shot('3-first-fight');
    },
    async onPull() {
      seen = await p.look();
      check(seen.hint === "It's pulling! Let go!", 'a pull says "It\'s pulling! Let go!"');
      cat = await paws(p);
      check(
        cat.right === 0 &&
          cat.left === 1 &&
          cat.rodArm === 1 &&
          (await p.count('[data-part="eyes-shut"]')) === 1,
        'straining cat: rod arm out, only the other paw on the chest',
      );
    },
    async onCatch() {
      seen = await p.look();
      cat = await paws(p);
      check(
        cat.raisedArm === 1 && cat.right === 0 && cat.left === 1 && cat.rodArm === 0,
        'cat lifting a catch: raised arm, only the other paw on the chest',
      );
      check(seen.basket === 'Basket: 1 minnow', 'the fight ends with the minnow in the basket');
      check(
        /^You caught a minnow, \d+ centimetres\./.test(seen.status),
        'the catch is read out with its size',
      );
      check(
        /Minnow, \d+ cm!</.test(await page.locator('#scene').innerHTML()),
        'the catch is lettered with its size',
      );
      if (screenshots) await p.shot('4-first-catch');
    },
  });
  check((await p.look()).top === fightTop, 'the main button stays where it is from fight to catch');
  await p.catchFish();
  await p.catchFish();
  seen = await p.look();
  check(seen.hint === 'Sell your fish!', 'three minnows prompt "Sell your fish!"');
  await p.click('#sell');
  seen = await p.look();
  check(seen.coins === 6, 'three minnows sell for 6 coins');
  check(seen.hint === 'You can buy something! Pick one.', 'six coins prompt the purchase choice');
}

async function stallFirst(browser, url, viewport, label) {
  console.log(`\n${label}: Fish Stall first`);
  const { context, page, errors } = await openHandDriven(browser, url, { viewport, seed: 11 });
  const p = player(page, label);
  await p.play(100);
  await noSidewaysScroll(page, `no sideways scroll at ${viewport.width}px`);

  await firstSixCoins(page, p, { screenshots: true });

  await p.click('#buy-stall');
  check((await p.look()).coins === 0, 'Fish Stall costs 6 coins');
  check(await page.locator('#order').isVisible(), 'stall adds the order button');
  check(/FISH<.*STALL</.test(await page.locator('#scene').innerHTML()), 'crate becomes the stall');
  await p.shot('5-after-fish-stall');

  await p.catchFish();
  await p.catchFish();
  check((await p.look()).hint === 'Fill the stall order!', 'two minnows prompt the stall order');
  await p.click('#order');
  check((await p.look()).coins === 6, 'order pays 6 coins for 2 minnows (5 catches so far)');
  check(
    (await page.locator('#order').getAttribute('aria-disabled')) === 'true',
    'order waits for two more minnows',
  );

  await p.click('#buy-rod');
  check((await p.look()).coins === 0, 'Longer Rod costs 6 coins: both bought after 5 catches');
  check(
    (await page.locator('#spot-deep').getAttribute('aria-pressed')) === 'true',
    'rod opens the deep spot and points the next cast at it',
  );

  await p.catchFish({
    async onPull() {
      await p.shot('6-buttonfish-pulling');
    },
    async onCatch() {
      check((await p.count('[data-part="held-fish"]')) === 1, 'cat holds up the Buttonfish');
      check(
        /Buttonfish, \d+ cm!</.test(await page.locator('#scene').innerHTML()),
        'the Buttonfish is lettered with its size',
      );
      await p.shot('7-after-longer-rod-buttonfish');
    },
  });
  await p.click('#sell');
  check((await p.look()).coins === 3, 'a Buttonfish sells for 3 coins');

  // The order is repeatable, and regular sales still work beside it.
  await p.click('#spot-near');
  check(
    (await page.locator('#spot-near').getAttribute('aria-pressed')) === 'true',
    'near spot is still available with the rod',
  );
  await p.catchFish();
  await p.catchFish();
  await p.click('#order');
  check((await p.look()).coins === 9, 'the stall order can be filled again');
  await p.catchFish();
  await p.click('#sell');
  check((await p.look()).coins === 11, 'a regular sale still pays 2 coins for a minnow');

  // Let a bite go by on purpose.
  await p.catchFish();
  const before = await p.look();
  await p.play(400);
  await p.tap();
  await p.until({ line: 'biting' });
  await p.until({ mode: 'cast' }, 4000);
  let seen = await p.look();
  check(seen.hint === 'It got away!', 'a bite nobody hooks says "It got away!"');
  check(seen.coins === before.coins, 'a miss keeps the coins');
  check(seen.basket === before.basket, 'a miss keeps the basket');
  await p.tap();
  seen = await p.look();
  check(seen.mode === 'hook', 'after a miss the next cast starts at once');
  await p.until({ mode: 'cast' }, 20_000);

  // The biggest fish so far is on the dock panel, something to beat.
  check(
    /^Biggest catches: minnow \d+ centimetres and Buttonfish \d+ centimetres$/.test(
      (await page.locator('#bests .sr-only').textContent()) ?? '',
    ),
    'the dock lists the biggest minnow and the biggest Buttonfish',
  );

  // Progress survives a reload; Start over clears it.
  const saved = await p.look();
  const bests = await page.locator('#bests .sr-only').textContent();
  await page.reload();
  await p.play(100);
  check((await p.look()).coins === saved.coins, 'coins are saved across a reload');
  check(await page.locator('#order').isVisible(), 'the stall is saved across a reload');
  check(
    (await page.locator('#bests .sr-only').textContent()) === bests,
    'the biggest catches are saved across a reload',
  );
  await p.click('#reset');
  await p.click('#reset-yes');
  check((await p.look()).coins === 0, 'Start over goes back to 0 coins');
  check(await page.locator('#order').isHidden(), 'Start over removes the stall');
  check(await page.locator('#bests').isHidden(), 'Start over forgets the biggest catches');
  await page.reload();
  await p.play(100);
  check((await p.look()).coins === 0, 'Start over is saved');

  await noSidewaysScroll(page, `still no sideways scroll at ${viewport.width}px`);
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await context.close();
}

async function rodFirst(browser, url, viewport, label) {
  console.log(`\n${label}: Longer Rod first`);
  const { context, page, errors } = await openHandDriven(browser, url, { viewport, seed: 23 });
  const p = player(page, label);
  await p.play(100);

  await firstSixCoins(page, p, { screenshots: false });

  await p.click('#buy-rod');
  check((await p.look()).coins === 0, 'Longer Rod costs 6 coins');
  check(await page.locator('#order').isHidden(), 'no stall order without the stall');
  await p.catchFish();
  await p.catchFish({
    async onCatch() {
      await p.shot('8-rod-first-buttonfish');
    },
  });
  check((await p.look()).hint === 'Sell your fish!', 'two Buttonfish prompt a sale');
  await p.click('#sell');
  check((await p.look()).coins === 6, 'two Buttonfish sell for 6 coins (5 catches so far)');
  await p.click('#buy-stall');
  check((await p.look()).coins === 0, 'Fish Stall costs 6 coins: both bought after 5 catches');
  await p.shot('9-rod-first-both-bought');
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await context.close();
}

/**
 * A whole cast on a phone 360px wide, with a screenshot of each thing the
 * player has to read: the still bobber, a nibble, the bite, the fight while
 * the fish is calm and while it pulls, the catch with its size, and a snap.
 * Then the other ways to lose a fish, and the keyboard.
 */
async function fishingOnASmallPhone(browser, url) {
  console.log('\nFishing at 360px: hook, fight, catch, sell');
  const label = 'phone-360';
  const { context, page, errors } = await openHandDriven(browser, url, {
    viewport: { width: 360, height: 640 },
    save: SEASONED,
  });
  const p = player(page, label);
  await p.play(100);
  await noSidewaysScroll(page, 'no sideways scroll at 360px');
  const start = await p.look();
  check(start.mode === 'cast' && start.coins === 0, 'the saved game loads on the hand-driven page');

  // One nibble 1500 ms after the cast, then the bite at 2400 ms. At the hook:
  // a fish of 11 cm, which beats the saved best of 6 cm.
  await p.rolls(0.5, 0, 0, 0.9);
  await p.tap();
  let seen = await p.look();
  check(
    seen.mode === 'hook' && seen.notReady,
    'straight after the cast Hook is drawn as not ready: the bobber is still landing',
  );
  await p.play(900);
  seen = await p.look();
  check(
    seen.line === 'waiting' && seen.hint === 'Watch the bobber…',
    'the wait says "Watch the bobber…"',
  );
  check(seen.label === 'Hook!' && !seen.notReady, 'Hook is ready once the bobber has landed');
  check(seen.meter === 'waiting' && seen.tension === 0, 'the tension meter rests during the wait');
  await letteringIsReadable(page, 'waiting', ['SELL', 'near', 'Longer Rod', 'opens this']);
  await wordsOnWaterHaveHalo(page, 'waiting', ['near', 'Longer Rod', 'opens this']);
  await p.shot('1-waiting');

  const toNibble = await p.until({ line: 'nibble' });
  check(toNibble === 600, 'the bobber twitches at the nibble, 1500 ms after the cast');
  await p.play(150);
  seen = await p.look();
  check(
    (await p.count('[data-bobber="nibble"] .bob--nibble')) === 1,
    'a nibble twitches the bobber',
  );
  check(
    seen.label === 'Hook!' && seen.hint === 'Watch the bobber…' && seen.alert === '',
    'a nibble changes neither the button nor the hint, and is not announced',
  );
  check((await p.count('[data-part="paw-right"]')) === 0, 'the cat does not react to a nibble');
  await p.shot('2-nibble');

  const toBite = await p.until({ line: 'biting' });
  check(toBite === 750, 'the bobber goes under at the bite, 500 ms after the nibble ends');
  await p.play(100);
  seen = await p.look();
  check(
    (await p.count('[data-bobber="biting"] .bob--under')) === 1,
    'the bite pulls the bobber right under',
  );
  check((await p.count('[data-bobber="biting"] .splash')) === 1, 'the bite makes a splash');
  check(
    seen.label === 'Hook!' && seen.hint === 'Watch the bobber…',
    'the bite changes neither the button nor the hint: the player reads the bobber',
  );
  check(seen.alert === 'A bite! Hook it!', 'the bite is announced to screen readers at once');
  let cat = await paws(p);
  check(
    cat.rodArm === 1 && cat.left === 1 && cat.right === 0,
    'bite: rod arm out, one paw on the chest',
  );
  await p.shot('3-bite');

  await p.play(50);
  await p.tap();
  seen = await p.look();
  check(
    seen.line === 'fighting' && seen.mode === 'reel',
    'a tap on Hook while the bobber is under hooks the fish',
  );
  check(seen.basket === 'Basket: empty', 'the fish is on the line, not in the basket');
  check(seen.status === 'Hooked! Hold to reel!', 'the hook is read out');
  check(seen.alert === '', 'the bite alert is cleared once the fish is hooked');
  const fightTop = seen.top;
  check(fightTop === start.top, 'the main button has not moved since the first screen');

  await p.fight({
    async onCalm() {
      seen = await p.look();
      check(seen.held && seen.hint === 'Hold to reel!', 'holding the button reels the fish in');
      check(seen.tension > 0 && seen.tension < 0.3, 'calm water loads the line slowly');
      check(seen.meter === 'fighting', 'the tension meter is live during the fight');
      cat = await paws(p);
      check(
        cat.rodArm === 1 && cat.left === 1 && cat.right === 0,
        'fight: rod arm out, one paw on the chest',
      );
      await p.shot('4-fight-calm');
    },
    async onPull() {
      seen = await p.look();
      check(seen.pull && seen.hint === "It's pulling! Let go!", 'a pull is shown on the hint');
      check(seen.alert === 'Pulling! Let go!', 'a pull is announced to screen readers at once');
      check(seen.tension > 0.15, 'a pull loads the line fast while the button is held');
      cat = await paws(p);
      check(
        cat.rodArm === 1 &&
          cat.left === 1 &&
          cat.right === 0 &&
          (await p.count('[data-part="eyes-shut"]')) === 1,
        'pull: the cat strains, rod arm out, one paw on the chest',
      );
      await letteringIsReadable(page, 'pulling', ['Pulling!', 'near']);
      await wordsOnWaterHaveHalo(page, 'pulling', ['Pulling!', 'near']);
      await p.shot('5-fight-pulling');
    },
  });
  seen = await p.look();
  check(
    seen.mode === 'cast' && seen.basket === 'Basket: 1 minnow',
    'reeling the fish all the way in catches it',
  );
  check(
    seen.status.startsWith('You caught a minnow, 11 centimetres. New best!'),
    'the catch is read out with its size and the new best',
  );
  check(seen.alert === '', 'the pull alert is cleared after the fight');
  cat = await paws(p);
  check(
    cat.raisedArm === 1 && cat.left === 1 && cat.right === 0,
    'catch: raised arm, one paw on the chest',
  );
  await letteringIsReadable(page, 'catch', ['Minnow, 11 cm!', 'New best!', '×1']);
  check(
    (await page.locator('#bests .sr-only').textContent()) ===
      'Biggest catches: minnow 11 centimetres',
    'the new best goes on the dock panel',
  );
  check(seen.top === fightTop, 'the main button did not move during the fight');
  await p.shot('6-catch');
  await p.click('#sell');
  seen = await p.look();
  check(seen.coins === 2 && seen.basket === 'Basket: empty', 'the minnow sells for 2 coins');
  await noSidewaysScroll(page, 'still no sideways scroll at 360px after a catch');

  // A snap: hook the next fish and never let go.
  const kept = await p.look();
  await p.play(400);
  await p.tap();
  await p.until({ line: 'biting' });
  await p.play(150);
  await p.tap();
  await p.play(100);
  await p.down();
  const toSnap = await p.until({ mode: 'cast' });
  seen = await p.look();
  check(seen.line === 'snapped', 'holding through a pull snaps the line');
  check(toSnap > 800 && toSnap < 2500, 'the line snaps during the first pull, not before it');
  check(seen.hint === 'Snap! Let go when it pulls.', 'a snap says "Snap! Let go when it pulls."');
  check(seen.status === 'Snap! Let go when it pulls.', 'the snap is read out');
  check(
    seen.coins === kept.coins && seen.basket === kept.basket,
    'a snap keeps the coins and the basket',
  );
  check((await p.count('[data-part="broken-line"]')) === 1, 'the broken line hangs from the rod');
  cat = await paws(p);
  check(
    cat.rodArm === 1 && cat.left === 1 && cat.right === 0,
    'snap: rod arm out, one paw on the chest',
  );
  await letteringIsReadable(page, 'snap', ['Snap!']);
  await p.shot('7-snap');
  await p.up();
  seen = await p.look();
  check(seen.mode === 'cast' && seen.line === 'snapped', 'letting go after the snap does not cast');

  // A spook: strike at the nibble.
  await p.rolls(0.5, 0, 0);
  await p.tap();
  check((await p.look()).mode === 'hook', 'Cast works straight after a snap');
  await p.until({ line: 'nibble' });
  await p.play(120);
  await p.tap();
  seen = await p.look();
  check(
    seen.mode === 'cast' && seen.hint === 'Too soon! It swam off.',
    'a strike at a nibble says "Too soon! It swam off."',
  );
  check(seen.status === 'Too soon! It swam off.', 'the spook is read out');
  check(
    seen.coins === kept.coins && seen.basket === kept.basket,
    'a spooked fish keeps the coins and the basket',
  );
  check(!seen.notReady, 'after a spook Cast is ready at once');
  await p.shot('8-spooked');

  // A strike in still water, before anything has happened, spooks too.
  await p.tap();
  await p.play(800);
  await p.tap();
  check(
    (await p.look()).hint === 'Too soon! It swam off.',
    'a strike in still water scares the fish off too',
  );

  // An escape: hook it and never reel.
  await p.tap();
  await p.until({ line: 'biting' });
  await p.play(150);
  await p.tap();
  const toEscape = await p.until({ mode: 'cast' });
  seen = await p.look();
  check(seen.hint === 'It got away! Keep reeling.', 'a fish nobody reels gets away');
  check(toEscape > 3000, 'the fish takes a few seconds to get away');
  check(
    seen.coins === kept.coins && seen.basket === kept.basket,
    'an escape keeps the coins and the basket',
  );

  // The keyboard, with nothing focused: Space casts, Enter hooks, and holding
  // Space reels.
  await page.evaluate(
    () => document.activeElement instanceof HTMLElement && document.activeElement.blur(),
  );
  await p.play(MISS_NOTICE_MS);
  await page.keyboard.press('Space');
  check((await p.look()).mode === 'hook', 'Space casts');
  await p.until({ line: 'biting' });
  await p.play(150);
  await page.keyboard.press('Enter');
  seen = await p.look();
  check(seen.mode === 'reel' && !seen.held, 'Enter hooks, and does not reel');
  await page.keyboard.down('Space');
  await p.play(200);
  seen = await p.look();
  check(seen.held && seen.tension > 0, 'holding Space reels');
  const tensionBefore = seen.tension;
  // A held key repeats. The repeats are not new presses.
  await page.keyboard.down('Space');
  await page.keyboard.down('Space');
  seen = await p.look();
  check(
    seen.held && seen.tension === tensionBefore,
    'key repeat neither lets go nor presses again',
  );
  await page.keyboard.up('Space');
  check(!(await p.look()).held, 'letting Space go stops reeling');
  await p.fight({
    hold: () => page.keyboard.down('Space'),
    letGo: () => page.keyboard.up('Space'),
  });
  seen = await p.look();
  check(
    seen.mode === 'cast' && seen.basket === 'Basket: 1 minnow',
    'a whole fight on the Space key lands the fish',
  );

  // And with the button focused: Enter casts and hooks, holding Enter reels.
  await p.play(400);
  await page.locator('#action').focus();
  await page.keyboard.press('Enter');
  check((await p.look()).mode === 'hook', 'Enter on the focused button casts once');
  await p.until({ line: 'biting' });
  await p.play(150);
  await page.keyboard.press('Space');
  check((await p.look()).mode === 'reel', 'Space on the focused button hooks');
  await p.fight({
    hold: () => page.keyboard.down('Enter'),
    letGo: () => page.keyboard.up('Enter'),
  });
  seen = await p.look();
  check(seen.basket === 'Basket: 2 minnows', 'a whole fight on the Enter key lands the fish');
  check(
    await page.evaluate(() => document.activeElement?.id === 'action'),
    'the main button keeps the focus through the fight',
  );

  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await context.close();
}

/** How long the news of a miss stays on the hint. */
const MISS_NOTICE_MS = 2500;

/**
 * What the player sees and what the page hears can be a moment apart. The
 * button is redrawn once a frame, and the game can move on between two
 * frames, and between a finger going down and coming back up.
 *
 * A press acts the moment it begins, on what the button showed then. A hold
 * reels only if it began on "Hold to reel". These checks put each press at an
 * exact moment either side of a boundary. Every roll of the dice is 0: no
 * nibbles, the bite 1500 ms after the cast for 1000 ms, and the first pull
 * 900 ms after the hook.
 */
async function boundaries(browser, url) {
  console.log('\nPresses at the boundaries');
  const { context, page, errors } = await openHandDriven(browser, url, {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    save: SEASONED,
  });
  const p = player(page, 'boundaries');
  const { play, pass, draw, tap, down, up, look } = p;
  await play(100);
  check((await look()).mode === 'cast', 'the hand-driven page starts on Cast');

  // 1. A double tap on Cast does not scare the fish.
  await tap(); // cast
  let seen = await look();
  check(seen.mode === 'hook' && seen.notReady, 'straight after the cast Hook is not ready');
  await tap();
  seen = await look();
  check(
    seen.line === 'waiting' && seen.hint !== 'Too soon! It swam off.',
    'a double tap on Cast does not scare the fish',
  );
  await play(390);
  check((await look()).notReady, '390 ms after the cast Hook is still drawn as not ready');
  await pass(20);
  await tap();
  check(
    (await look()).line === 'waiting',
    'a tap on Hook while it is still drawn as not ready does nothing, even after 400 ms',
  );
  await draw();
  check(!(await look()).notReady, 'the next frame draws Hook as ready');

  // 2. The bite begins between two frames.
  await play(1080);
  check((await look()).line === 'waiting', 'ten ms before the bite the bobber is still up');
  await pass(50);
  await tap();
  seen = await look();
  check(
    seen.mode === 'reel' && seen.basket === 'Basket: empty',
    'a tap on Hook just after the bite began, before a frame showed it, hooks the fish',
  );

  // 3. A press that began on "Hold to reel" and is still down when the line
  //    snaps does nothing more: letting go does not cast.
  await play(100);
  await down();
  await p.until({ mode: 'cast' });
  seen = await look();
  check(
    seen.line === 'snapped' && seen.label === 'Cast',
    'the snap is drawn while the mouse button is still down',
  );
  await up();
  seen = await look();
  check(
    seen.mode === 'cast' && seen.line === 'snapped',
    'a press that began on Hold to reel does not cast after the snap',
  );
  check(seen.status === 'Snap! Let go when it pulls.', 'the snap is read out');

  // 4. Casting again at once reads out the new wait, not the miss a second time.
  await tap();
  seen = await look();
  check(
    seen.mode === 'hook' && seen.hint === 'Snap! Let go when it pulls.',
    'Cast works straight after a miss, and the news of the miss stays up for a moment',
  );
  check(seen.status === 'Watch the bobber…', 'the miss is not read out a second time');

  // 5. The bite runs out between two frames.
  await play(2490);
  check(
    (await look()).line === 'biting',
    'ten ms before the bite runs out the bobber is still under',
  );
  await pass(100);
  await tap();
  seen = await look();
  check(
    seen.mode === 'cast' && seen.hint === 'It got away!' && seen.basket === 'Basket: empty',
    'a tap on Hook just after the bite ran out is a miss and does not cast again',
  );
  check(seen.status === 'It got away!', 'the miss is read out');

  // 6. A press that began on Hook, after the miss has been drawn, does not cast.
  await tap(); // cast
  await play(2490);
  check((await look()).line === 'biting', 'the next bite is on');
  await pass(100);
  await draw();
  check((await look()).mode === 'cast', 'the miss is drawn');
  await tap();
  check((await look()).mode === 'hook', 'a tap on Cast casts again');

  // 7. A press that began on Hook never reels, however long it is held.
  await play(1600);
  await down(); // on Hook, with the bobber under
  seen = await look();
  check(seen.mode === 'reel' && !seen.held, 'the press that hooks the fish does not reel');
  await play(600);
  seen = await look();
  check(
    seen.mode === 'reel' && !seen.held && seen.tension === 0,
    'a mouse press held from Hook into the fight does not reel, however long it is held',
  );
  await up();
  check(!(await look()).held, 'letting that press go changes nothing');
  await down();
  check((await look()).held, 'a fresh press on Hold to reel reels');

  // 8. Presses that overlap. Each press is its own source, so another key,
  //    another pointer or a move of the focus cannot change what it does.
  //    No time passes here, so the fish does nothing meanwhile.
  await page.keyboard.press('Tab'); // the focus leaves the button
  check((await look()).held, 'moving the focus away does not end a mouse hold');
  await up();
  check(!(await look()).held, 'letting the mouse button go ends the hold');

  await page.locator('#action').focus();
  await page.keyboard.down('Space');
  check((await look()).held, 'Space on the focused button reels');
  await page.keyboard.press('Tab');
  check(!(await look()).held, 'moving the focus away ends a keyboard hold');
  await page.keyboard.up('Space');
  seen = await look();
  check(seen.mode === 'reel' && !seen.held, 'letting Space go afterwards does nothing');

  await page.locator('#action').focus();
  await page.keyboard.down('Enter');
  await down();
  check((await look()).held, 'Enter and the mouse both reel');
  await page.keyboard.up('Enter');
  check((await look()).held, 'letting Enter go does not end the mouse hold');
  await up();
  check(!(await look()).held, 'the hold ends when the last press ends');

  await down();
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  check(!(await look()).held, 'the window losing the player ends the hold');
  await up();
  check(!(await look()).held, 'the late mouse-up does nothing');

  // A click with no press behind it, as assistive technology makes: it
  // cannot hold, so one click starts reeling and the next one stops. The page
  // takes a click that comes within 100 real ms of a key to be that key's
  // click, so let the keys above get that far behind.
  await page.waitForTimeout(150);
  await page.evaluate(() => document.querySelector('#action').click());
  check((await look()).held, 'a click with no press behind it starts reeling');
  await page.evaluate(() => document.querySelector('#action').click());
  check(!(await look()).held, 'the next such click stops reeling');

  await p.until({ mode: 'cast' });
  check((await look()).hint === 'It got away! Keep reeling.', 'left alone, the fish gets away');

  // 9. The key that hooked is still down when the mouse starts to reel.
  await page.locator('#action').focus();
  await tap(); // cast
  await play(1600);
  await page.keyboard.down('Space'); // on Hook
  await play(300);
  seen = await look();
  check(seen.mode === 'reel' && !seen.held, 'Space held from Hook into the fight does not reel');
  await down(); // the mouse, on Hold to reel
  check((await look()).held, 'the mouse reels while Space is still down');
  await page.keyboard.up('Space');
  check((await look()).held, 'letting go of the key that hooked does not end the mouse hold');
  await up();
  check(!(await look()).held, 'the mouse hold ends with the mouse');
  await p.fight();
  seen = await look();
  check(
    seen.mode === 'cast' && seen.basket === 'Basket: 1 minnow',
    'the fish is landed after all that',
  );

  // 10. After a catch Cast is not ready for 350 ms, and says so.
  check(seen.notReady, 'straight after a catch Cast is marked not ready');
  check(seen.hint === 'Got one!', 'the hint does not ask for Cast while Cast is not ready');
  await tap();
  check((await look()).mode === 'cast', 'a tap straight after a catch does not cast again');
  await play(200);
  check((await look()).notReady, '200 ms after the catch Cast is still drawn as not ready');
  await pass(160);
  await tap();
  check(
    (await look()).mode === 'cast',
    'a tap on Cast while it is still drawn as not ready does nothing, even after 350 ms',
  );
  await draw();
  seen = await look();
  check(
    !seen.notReady && seen.hint === 'Tap Cast',
    'the next frame draws Cast as ready and asks for it',
  );
  await tap();
  check((await look()).mode === 'hook', 'Cast works once it is drawn as ready');

  // 11. A finger. Chromium takes touch input through its debugging channel.
  const cdp = await context.newCDPSession(page);
  const box = await page.locator('#action').boundingBox();
  const finger = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
  const touch = async (type) => {
    await cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchStart' ? [finger] : [],
    });
    // Give the page a moment to take the event in.
    await page.waitForTimeout(40);
  };
  await p.until({ line: 'biting' });
  await play(100);
  await touch('touchStart'); // on Hook
  await play(400);
  seen = await look();
  check(seen.mode === 'reel' && !seen.held, 'a finger held from Hook into the fight does not reel');
  await touch('touchEnd');
  check(!(await look()).held, 'lifting that finger changes nothing');
  await touch('touchStart'); // on Hold to reel
  check((await look()).held, 'a finger on Hold to reel reels');
  await touch('touchCancel');
  check(!(await look()).held, 'a cancelled touch ends the hold');
  await touch('touchStart');
  check((await look()).held, 'the finger can take hold again');
  await touch('touchEnd');
  check(!(await look()).held, 'lifting the finger ends the hold');
  await p.until({ mode: 'cast' });
  await touch('touchStart');
  await touch('touchEnd');
  check((await look()).mode === 'hook', 'a finger tap casts');

  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await context.close();
}

/**
 * The real clock and real frames, with nothing driven by hand: a new player
 * catches a first fish. The first fight is gentle enough to win by holding
 * the button down, so this does not depend on how fast the script is.
 */
async function onTheRealClock(browser, url) {
  console.log('\nOn the real clock');
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  const action = page.locator('#action');
  const mode = () => action.getAttribute('data-mode');
  const showing = (selector, name, value, timeout = 15_000) =>
    page.waitForFunction(
      ([target, attribute, wanted]) =>
        document.querySelector(target)?.getAttribute(attribute) === wanted,
      [selector, name, value],
      { timeout },
    );

  await action.click();
  check((await mode()) === 'hook', 'a click on Cast casts');
  await showing('#scene', 'data-line', 'biting');
  const box = await action.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  check((await mode()) === 'reel', 'a press while the bobber is under hooks the fish');
  await page.mouse.down();
  await showing('#action', 'data-held', 'true', 2000);
  const moving = await page
    .waitForFunction(
      () =>
        Number(document.querySelector('#meter-marker').style.getPropertyValue('--progress')) > 0,
      undefined,
      { timeout: 3000 },
    )
    .then(
      () => true,
      () => false,
    );
  check(moving, 'holding the button moves the tension meter');
  await showing('#action', 'data-mode', 'cast');
  await page.mouse.up();
  check(
    (await page.locator('#basket .sr-only').textContent()) === 'Basket: 1 minnow',
    'a first fish is landed by holding the button: the first fight is gentle',
  );
  await page.locator('#sell').click();
  check((await page.locator('#coins').textContent()) === '2', 'the minnow sells for 2 coins');
  await page.reload();
  check(
    (await page.locator('#coins').textContent()) === '2',
    'the coins are saved across a reload',
  );
  check(errors.length === 0, 'no page errors on the real clock');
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
  await letteringIsReadable(page, 'first screen', ['SELL', 'near', 'Longer Rod', 'opens this']);
  await wordsOnWaterHaveHalo(page, 'first screen', ['near', 'Longer Rod', 'opens this']);
  check(
    await page.evaluate(() => {
      const button = document.querySelector('#action').getBoundingClientRect();
      return button.bottom <= window.innerHeight;
    }),
    'the main button is on the first screen at 360 by 640',
  );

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

  // A save written by version 1 of the game: a small phone, a player who
  // owns the stall and the rod, has one minnow in the basket and is fishing
  // the near spot. It has no personal bests.
  await page.evaluate((key) => {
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
    window.localStorage.setItem(key, JSON.stringify(save));
  }, SAVE_KEY);
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  check(
    (await page.locator('#hint').textContent()) === 'Tap the deep spot!',
    'a save from version 1 loads, and the hint names the deep spot',
  );
  check(
    (await page.locator('#basket .sr-only').textContent()) === 'Basket: 1 minnow' &&
      (await page.locator('#order').isVisible()),
    'the version 1 save keeps its basket and its stall',
  );
  check(await page.locator('#bests').isHidden(), 'a version 1 save has no biggest catches yet');
  await letteringIsReadable(page, 'stall, rod and a fish', [
    'FISH',
    'STALL',
    '= 6',
    '×1',
    'near',
    'deep',
  ]);
  await wordsOnWaterHaveHalo(page, 'stall, rod and a fish', ['near', 'deep']);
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

  // The layout the game is mostly played on: a tablet on its side.
  const tablet = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  const tabletPage = await tablet.newPage();
  await tabletPage.goto(url);
  await tabletPage.evaluate(() => document.fonts.ready);
  await noSidewaysScroll(tabletPage, 'no sideways scroll on a tablet on its side');
  check(
    await tabletPage.evaluate(() => {
      const button = document.querySelector('#action').getBoundingClientRect();
      const shop = document.querySelector('#buy-rod').getBoundingClientRect();
      return button.bottom <= window.innerHeight && shop.bottom <= window.innerHeight;
    }),
    'a tablet on its side shows the main button and the shop with no scrolling',
  );
  await tabletPage.screenshot({ path: join(shots, 'tablet-landscape-first-screen.png') });
  await tablet.close();

  const calm = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  });
  // Make every wait the longest one, so there is time to watch it. A new
  // player gets one nibble 2500 ms after the cast and the bite at 3900 ms.
  await calm.addInitScript(() => {
    Math.random = () => 0.999;
  });
  const calmPage = await calm.newPage();
  await calmPage.goto(url);
  await calmPage.locator('#action').click();
  const animationOf = (selector) =>
    calmPage.evaluate((target) => {
      const element = document.querySelector(target);
      return element ? getComputedStyle(element).animationName : 'missing';
    }, selector);
  check((await animationOf('.bob')) === 'none', 'reduced motion: the bobber does not animate');
  const shadow = () =>
    calmPage.evaluate(() =>
      document.querySelector('[data-layer="approach"]')?.getAttribute('transform'),
    );
  const early = await shadow();
  await calmPage.waitForTimeout(1500);
  const later = await shadow();
  check(
    Boolean(early) && early === later,
    'reduced motion: the fish shadow holds still during the wait',
  );
  await calmPage.waitForFunction(
    () => document.querySelector('#scene')?.getAttribute('data-line') === 'nibble',
  );
  check(
    (await animationOf('.bob--nibble')) === 'none' &&
      (await calmPage.evaluate(
        () => getComputedStyle(document.querySelector('.bob--nibble')).transform !== 'none',
      )),
    'reduced motion: a nibble shows as a bobber sitting lower, with no twitching',
  );
  await calmPage.waitForFunction(
    () => document.querySelector('#scene')?.getAttribute('data-line') === 'biting',
  );
  check((await shadow()) !== later, 'reduced motion: the bite still shows on the shadow');
  check(
    (await animationOf('.bob--under')) === 'none' && (await animationOf('.splash')) === 'none',
    'reduced motion: the bite shows with no animation',
  );
  const calmBox = await calmPage.locator('#action').boundingBox();
  await calmPage.mouse.move(calmBox.x + calmBox.width / 2, calmBox.y + calmBox.height / 2);
  await calmPage.mouse.down();
  await calmPage.mouse.up();
  await calmPage.mouse.down();
  await calmPage.waitForFunction(
    () => document.querySelector('#action')?.getAttribute('data-pull') === 'true',
    undefined,
    { timeout: 10_000 },
  );
  check(
    (await animationOf('#action')) === 'none' &&
      (await calmPage.locator('#hint').textContent()) === "It's pulling! Let go!",
    'reduced motion: a pull shows on the button and the hint, and nothing shakes',
  );
  await calmPage.mouse.up();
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
    (await blockedPage.locator('#action').getAttribute('data-mode')) === 'hook',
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
  await fishingOnASmallPhone(browser, url);
  await boundaries(browser, url);
  await onTheRealClock(browser, url);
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
