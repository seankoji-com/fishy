/**
 * Plays the built game in Chromium and checks it against the real page: the
 * acceptance criteria of issue #1 (prices, both purchase orders, saving), the
 * fishing itself (telling a fish from a tiddler and a boot, hooking, the fight) and the dock round
 * it (walking, the bucket, the customers at the stall). Run `pnpm build`
 * first, then `pnpm e2e`.
 *
 * The game is made for a wide screen: a tablet on its side or a desktop. So
 * the whole loop is played at 1280 by 800 with the keyboard and at 1024 by
 * 768 with a finger, a phone on its side gets a shorter run, and a phone held upright is checked
 * for the note that asks to be turned.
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
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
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

/** The drawing is this many scene units across and down. */
const SCENE = { width: 640, height: 400 };
/** The planks end here, in scene units. Past it is open water. */
const DECK_END = 428;
/** Where the water starts, in scene units down the drawing. */
const WATER_Y = 250;

/** The screens the game is made for. */
const DESKTOP = { width: 1280, height: 800 };
const TABLET = { width: 1024, height: 768 };
const TARGETS = [
  TABLET,
  { width: 1180, height: 820 },
  { width: 1366, height: 1024 },
  DESKTOP,
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];
/** A phone on its side: smaller, and still playable. The second is the smallest supported. */
const PHONE_WIDE = { width: 844, height: 390 };
const PHONE_SMALLEST = { width: 667, height: 375 };
/** A phone held upright: asked to turn. */
const PHONE_UPRIGHT = { width: 390, height: 844 };

/** A player who has caught fish before, so nothing is made easy for them. */
const SEASONED = {
  v: 3,
  coins: 0,
  basket: { minnow: 0, buttonfish: 0 },
  hasStall: false,
  hasRod: false,
  spot: 'near',
  caught: { minnow: 4, buttonfish: 0 },
  ordersFilled: 0,
  best: { minnow: 6, buttonfish: 0 },
  carrying: null,
};

/**
 * Dice for one cast by a seasoned player at the near spot, where two
 * visitors can come before the bite. Each visitor is `[kind, variety]`:
 * `variety` picks which thing drifts in, whether a tiddler pulls the bobber
 * under (0.6 and up) and whether a fish sniffs the bait (0.5 and up). Every
 * visit and every gap is the shortest there is, and the fish bites.
 * The last two rolls pick the seal and the hidden cane on this regular cast.
 */
function castDice(visitors, { seal = 0, cane = 0.5 } = {}) {
  const KIND = { fish: 0.1, tiddler: 0.4, thing: 0.8 };
  const values = [(visitors.length + 0.5) / 3, 0];
  for (const [kind, variety = 0] of visitors) values.push(KIND[kind], variety, 0, 0);
  values.push(0, seal, cane);
  return values;
}

/** The key that tells `until` to wait for a customer with a given order. */
const ORDER_KEY = { minnow: 'orderMinnow', pair: 'orderPair', buttonfish: 'orderButtonfish' };

/**
 * Runs in the page before the game starts. It replaces the clock, the frames
 * and the dice with ones the test drives:
 *
 * - Time only passes when the test says so.
 * - A frame is only drawn when the test says so.
 * - `Math.random` plays back the rolls the test queued. After those it
 *   follows `seed`, or returns 0 when `seed` is null. A roll of 0 means no
 *   visitors before the bite, the shortest waits, the smallest fish and the
 *   earliest pulls, and customers who come as often as they can.
 *
 * The page rolls its next customers after every press of the main button, so
 * queue the rolls for a cast or a hook just before that press.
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
    const scene = document.querySelector('#scene');
    const crowd = [...scene.querySelectorAll('[data-customer]')];
    const waiting = crowd.filter((each) => each.dataset.state === 'waiting');
    const wants = (order) => waiting.some((each) => each.dataset.order === order);
    return {
      line: scene.dataset.line,
      mode: button.dataset.mode,
      pull: button.dataset.pull === 'true',
      ready: button.getAttribute('aria-disabled') !== 'true',
      place: scene.dataset.place,
      carrying: scene.dataset.carrying,
      // What is in the circle round the bobber: fish, tiddler, a thing, or none.
      visitor: scene.dataset.visitor,
      walking: scene.dataset.walking === 'true',
      waiting: waiting.length,
      anyWaiting: waiting.length > 0,
      coming: crowd.filter((each) => each.dataset.state === 'coming').length,
      customers: crowd.filter((each) => ['coming', 'waiting'].includes(each.dataset.state)).length,
      orderMinnow: wants('minnow'),
      orderPair: wants('pair'),
      orderButtonfish: wants('buttonfish'),
    };
  };

  let hidden = false;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });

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
    seen,
    /** Queue the next rolls of the dice. */
    rolls(values) {
      queued.push(...values);
    },
    /** How many frames the page has asked for and not yet been given. */
    pending: () => frames.length,
    /** Hide the page, as a tab in the background is hidden, or show it again. */
    hide(value) {
      hidden = value;
      document.dispatchEvent(new Event('visibilitychange'));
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
/** Leave home the only way there is: tap the sign and walk down the path to the pier. */
async function leaveHome(page) {
  const left = await page.evaluate(() => {
    const farm = document.querySelector('#farm');
    const path = document.querySelector('#path');
    if (!farm?.open || path.hidden || farm.dataset.night === 'true') return true;
    path.click();
    // A page on the real clock walks on its own; wait for it below.
    if (!window.game_) return null;
    for (let i = 0; i < 1000 && farm.open; i += 1) window.game_.play(10);
    return !farm.open;
  });
  if (left === null) await page.waitForSelector('#farm', { state: 'hidden', timeout: 15000 });
  else if (!left) throw new Error('the cat did not reach the pier down the path');
}
async function openHandDriven(
  browser,
  url,
  { home = false, viewport, seed = null, save = null, offline = false, ...options },
) {
  // Opt in for playthroughs that must run from the installed cache.
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 2,
    serviceWorkers: offline ? 'allow' : 'block',
    ...options,
  });
  await context.addInitScript(handDriven, { seed, save, saveKey: SAVE_KEY });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto(url);
  if (offline) {
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    // The manual clock does not run animation frames while this awaits control.
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
      polling: 100,
    });
    await context.setOffline(true);
    await page.reload();
    check(await page.evaluate(() => !navigator.onLine), 'playing from the installed cache offline');
  }
  if (!home) await leaveHome(page);
  await page.evaluate(() => document.fonts.ready);
  return { context, page, errors };
}

/** Helpers for a hand-driven page. */
/**
 * `input` is how this player presses things:
 *
 * - `mouse`: the mouse, for everything.
 * - `keys`: the keyboard. Space is the main button, the arrow keys walk, and
 *   every other button is reached and pressed with the keyboard too.
 * - `touch`: a finger, through Chromium's debugging channel.
 */
function player(page, label, { input = 'mouse' } = {}) {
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
    if (took < 0) {
      throw new Error(
        `${label}: never saw ${JSON.stringify(list)}; saw ${JSON.stringify(await game('seen'))}`,
      );
    }
    return took;
  }

  const look = () =>
    page.evaluate(() => {
      const button = document.querySelector('#action');
      const scene = document.querySelector('#scene');
      const text = (selector) => document.querySelector(selector).textContent.trim();
      return {
        ...window.game_.seen(),
        label: button.textContent,
        notReady: button.getAttribute('aria-disabled') === 'true',
        held: button.dataset.held === 'true',
        pose: scene.dataset.pose,
        hint: text('#hint'),
        bucket: text('#basket .sr-only'),
        queue: text('#queue .sr-only'),
        coins: Number(text('#coins')),
        status: text('#status'),
        alert: text('#alert'),
        tension: Number(
          document.querySelector('#meter-marker').style.getPropertyValue('--progress') || 0,
        ),
        meter: document.querySelector('#meter').dataset.line,
        // Where the button sits on the screen. A press squashes the button
        // for a moment, which must not count as the button moving, so this is
        // its place in the layout and not its drawn outline.
        top: Math.round(button.offsetParent.getBoundingClientRect().top + button.offsetTop),
        // Where the cat is drawn, in scene units from the left.
        x: Number(scene.querySelector('[data-layer="cat"]').getAttribute('data-x')),
      };
    });

  // Real input, sent straight to the middle of the button. Playwright's own
  // click would wait for frames that this page only draws when told to.
  // Nothing on the page scrolls, so every button is where it is drawn.
  async function middleOf(selector) {
    const box = await page.locator(selector).boundingBox();
    return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
  }
  async function aim(selector = '#action') {
    const at = await middleOf(selector);
    await page.mouse.move(at.x, at.y);
  }

  /** The key that does what each held button does. */
  const KEY_FOR = { '#action': 'Space', '#walk-left': 'ArrowLeft', '#walk-right': 'ArrowRight' };
  /** The key this player is holding, if any. */
  let heldKey = null;
  /** Space presses the main button when no other control has the focus. */
  const freeTheFocus = () =>
    page.evaluate(() => {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active.id !== 'action' && active !== document.body) {
        active.blur();
      }
    });

  let channel = null;
  async function touch(type, at) {
    channel ??= await page.context().newCDPSession(page);
    await channel.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
    // Give the page a moment to take the event in.
    await page.waitForTimeout(30);
  }

  /** Press a held button and keep it down: the main button or an arrow. */
  async function down(selector = '#action') {
    if (input === 'keys') {
      if (selector === '#action') await freeTheFocus();
      heldKey = KEY_FOR[selector];
      await page.keyboard.down(heldKey);
    } else if (input === 'touch') {
      await touch('touchStart', await middleOf(selector));
    } else {
      await aim(selector);
      await page.mouse.down();
    }
  }
  async function up() {
    if (input === 'keys') {
      if (heldKey) await page.keyboard.up(heldKey);
      heldKey = null;
    } else if (input === 'touch') {
      await touch('touchEnd');
    } else {
      await page.mouse.up();
    }
  }
  async function tap() {
    await down();
    await up();
  }
  /** Press another button on the page: a place, a spot, the shop, Start over. */
  async function click(selector) {
    if (input === 'keys') {
      await page.locator(selector).focus();
      await page.keyboard.press('Enter');
    } else if (input === 'touch') {
      await touch('touchStart', await middleOf(selector));
      await touch('touchEnd');
    } else {
      await aim(selector);
      await page.mouse.down();
      await page.mouse.up();
    }
  }

  const count = (selector) => page.locator(selector).count();

  /**
   * Screenshot of the screen. Things that pop up do so on the real clock, so
   * give them a moment to finish.
   */
  async function shot(name) {
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(shots, `${label}-${name}.png`) });
  }

  /** How quickly this player reacts to what the screen shows. */
  const REACT_MS = 150;

  /** Tap a place on the dock and walk there. */
  async function walkTo(place) {
    if ((await look()).place === place) return;
    await click(`#go-${place}`);
    await until({ place });
  }

  /** Carry the catch to the bucket and put it in. */
  async function stow() {
    await walkTo('bucket');
    const before = (await look()).bucket;
    await tap();
    // The fish takes a moment to drop in.
    await play(300);
    const after = await look();
    if (after.bucket === before || after.carrying !== 'none') {
      throw new Error(`${label}: the fish did not go in the bucket: ${JSON.stringify(after)}`);
    }
  }

  /**
   * Walk to the stall and serve one customer. With `order`, wait for a
   * customer who wants that. Returns the coins the sale brought in.
   */
  async function sell(order) {
    await walkTo('stall');
    const want = { mode: 'sell', ready: true };
    if (order) want[ORDER_KEY[order]] = true;
    await until(want, 300_000);
    const before = (await look()).coins;
    await tap();
    const after = await look();
    if (after.coins <= before) {
      throw new Error(`${label}: nobody was served: ${JSON.stringify(after)}`);
    }
    return after.coins - before;
  }

  /**
   * Fight the fish on the line the way the hint says: hold while it is calm,
   * let go when it pulls. `hold` and `letGo` are the input to fight with: the
   * mouse unless told otherwise.
   */
  async function fight({ onCalm, onPull, hold = () => down(), letGo = up } = {}) {
    // A fight ends on Cast after a miss, and on the way to the bucket after a catch.
    const over = [{ mode: 'cast' }, { mode: 'go' }];
    await play(REACT_MS);
    while ((await look()).mode === 'reel') {
      await hold();
      if (onCalm) {
        await play(250);
        await onCalm();
        onCalm = null;
      }
      await until([{ pull: true }, ...over]);
      if ((await look()).mode !== 'reel') break;
      if (onPull) {
        await play(60);
        await onPull();
        onPull = null;
      }
      await play(REACT_MS);
      await letGo();
      await until([{ pull: false }, ...over]);
      await play(REACT_MS);
    }
    await letGo();
  }

  /**
   * Walk to the edge and cast until a proper fish bites. Whatever else comes
   * to the circle is left alone, and a cast where nothing bites is cast again.
   */
  async function castForBite({ onWait } = {}) {
    for (let casts = 0; casts < 20; casts += 1) {
      await walkTo('edge');
      await until({ mode: 'cast', ready: true }, 5000);
      await tap();
      if (onWait) {
        await play(500);
        await onWait();
        onWait = null;
      }
      // The line shows `biting` for a proper fish only. A cast with no bite
      // ends back on Cast.
      await until([{ line: 'biting' }, { mode: 'cast' }], 60_000);
      if ((await look()).line === 'biting') return;
    }
    throw new Error(`${label}: no fish ever bit`);
  }

  /**
   * Walk to the edge, cast, wait for a proper bite, hook it and fight the
   * fish in. Then carry it to the bucket, unless `keep` is set.
   */
  async function catchFish({ onWait, onBite, onHooked, onCalm, onPull, onCatch, keep } = {}) {
    await castForBite({ onWait });
    if (onBite) await onBite();
    await play(REACT_MS);
    await tap();
    if (onHooked) await onHooked();
    await fight({ onCalm, onPull });
    const after = await look();
    if (after.carrying === 'none') {
      throw new Error(`${label}: the fish was not landed: ${JSON.stringify(after)}`);
    }
    if (onCatch) await onCatch();
    if (!keep) await stow();
  }

  return {
    castForBite,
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
    walkTo,
    stow,
    sell,
    fight,
    catchFish,
  };
}

async function noSidewaysScroll(page, message) {
  const fits = await page.evaluate(
    () =>
      document.documentElement.scrollWidth <= document.documentElement.clientWidth &&
      document.documentElement.scrollHeight <= document.documentElement.clientHeight,
  );
  check(fits, message);
}

/**
 * Check the layout in the viewport the page is in: nothing scrolls, the
 * drawing is as big as fits, every control is on the screen, and nothing laid
 * over the drawing covers the play.
 */
async function fitsTheScreen(page, where, { thumbs = true } = {}) {
  const found = await page.evaluate((across) => {
    const box = (element) => {
      const rect = element.getBoundingClientRect();
      return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
    };
    const shown = (element) => {
      const rect = element.getBoundingClientRect();
      return rect.width > 1 && rect.height > 1 && getComputedStyle(element).visibility !== 'hidden';
    };
    const pick = (selectors) =>
      selectors
        .map((selector) => [selector, document.querySelector(selector)])
        .filter(([, element]) => element && shown(element))
        .map(([selector, element]) => ({ selector, ...box(element) }));
    // A thing that is on the page and not put away, but that nobody can see.
    const lost = (selectors) =>
      selectors.filter((selector) => {
        const element = document.querySelector(selector);
        return !element || (!element.hidden && !shown(element));
      });
    const controls = [
      '#action',
      '#walk-left',
      '#walk-right',
      '#buy-stall',
      '#buy-rod',
      '#sea-rod',
      '#visit',
      '#walk-home',
      '#hint',
      '#coins',
    ];
    const scene = document.querySelector('#scene').getBoundingClientRect();
    return {
      view: { width: window.innerWidth, height: window.innerHeight },
      scrolls:
        document.documentElement.scrollWidth > document.documentElement.clientWidth ||
        document.documentElement.scrollHeight > document.documentElement.clientHeight,
      scene: { width: scene.width, height: scene.height, scale: scene.width / across },
      // Everything the player presses or reads round the drawing.
      controls: pick(controls),
      lost: lost(controls),
      laidOver: pick([
        '.corner',
        '#visit',
        '#walk-home',
        '.hint-box',
        '.shop',
        '.pad',
        '.notes',
        '#meter',
        '#action',
      ]),
      // The play: the cat, the stall, the bucket, the queue and the two spots.
      play: pick([
        '[data-layer="cat"]',
        '[data-layer="stall"]',
        '[data-layer="bucket"]',
        '[data-layer="tackle"]',
        '#spot-near',
        '#spot-deep',
        '[data-layer="spots"] text:last-child',
      ]),
    };
  }, SCENE.width);

  check(!found.scrolls, `${where}: nothing scrolls, across or down`);
  const expected = Math.min(found.view.width / SCENE.width, found.view.height / SCENE.height);
  check(
    Math.abs(found.scene.scale - expected) < 0.01 &&
      Math.abs(found.scene.width / found.scene.height - SCENE.width / SCENE.height) < 0.01,
    `${where}: the drawing keeps its shape and is as big as fits`,
  );
  const off = found.controls.filter(
    (each) =>
      each.left < -0.5 ||
      each.top < -0.5 ||
      each.right > found.view.width + 0.5 ||
      each.bottom > found.view.height + 0.5,
  );
  check(
    found.lost.length === 0 && off.length === 0,
    `${where}: the main button, the arrows, the shop, the hint and the coins are all on the screen` +
      (off.length ? ` (off: ${off.map((each) => each.selector).join(', ')})` : '') +
      (found.lost.length ? ` (not shown: ${found.lost.join(', ')})` : ''),
  );
  const covered = [];
  for (const over of found.laidOver) {
    for (const under of found.play) {
      const overlap =
        Math.min(over.right, under.right) - Math.max(over.left, under.left) > 1 &&
        Math.min(over.bottom, under.bottom) - Math.max(over.top, under.top) > 1;
      if (overlap) covered.push(`${over.selector} over ${under.selector}`);
    }
  }
  check(
    covered.length === 0,
    `${where}: nothing laid over the drawing covers the cat, the stall, the bucket, the rod or the spots` +
      (covered.length ? ` (${covered.join('; ')})` : ''),
  );
  if (thumbs) {
    const at = (selector) => found.controls.find((each) => each.selector === selector);
    const [left, right, action] = [at('#walk-left'), at('#walk-right'), at('#action')];
    check(
      left.right <= found.view.width / 3 &&
        right.right <= found.view.width / 3 &&
        left.top >= found.view.height * 0.6 &&
        right.top >= found.view.height * 0.6,
      `${where}: the arrows are in the bottom left corner, under the left thumb`,
    );
    check(
      action.left >= (found.view.width * 2) / 3 - 60 && action.top >= found.view.height * 0.6,
      `${where}: the main button is in the bottom right corner, under the right thumb`,
    );
    check(
      [left, right, action].every(
        (each) => each.right - each.left >= 44 && each.bottom - each.top >= 44,
      ),
      `${where}: the arrows and the main button are big enough for a thumb`,
    );
  }
  return found;
}

/**
 * Check that every word in the drawing is at least `minPx` CSS px tall in
 * this viewport: 16 on the screens the game is made for, and never under 14.
 */
async function letteringIsReadable(page, when, expected, minPx = 16) {
  const words = await page.evaluate((across) => {
    const scene = document.querySelector('#scene');
    const scale = scene.getBoundingClientRect().width / across;
    return [...scene.querySelectorAll('text')]
      .filter((word) => word.getBoundingClientRect().width > 0)
      .map((word) => ({
        word: word.textContent,
        px: Math.round(parseFloat(getComputedStyle(word).fontSize) * scale * 10) / 10,
      }));
  }, SCENE.width);
  const small = words.filter(({ px }) => px < minPx).map(({ word, px }) => `"${word}" ${px}px`);
  const missing = expected.filter((want) => !words.some(({ word }) => word === want));
  check(
    small.length === 0 && missing.length === 0,
    `${when}: the words in the drawing are ${minPx}px or more` +
      (small.length ? ` (too small: ${small.join(', ')})` : '') +
      (missing.length ? ` (not found: ${missing.join(', ')})` : ''),
  );
}

/** Check that every word drawn on the water has the paper-coloured halo. */
async function wordsOnWaterHaveHalo(page, when, expected) {
  const words = await page.evaluate(
    ({ across, waterY, deckEnd }) => {
      const scene = document.querySelector('#scene');
      const frame = scene.getBoundingClientRect();
      const scale = frame.width / across;
      return (
        [...scene.querySelectorAll('text')]
          .map((word) => {
            const box = word.getBoundingClientRect();
            const style = getComputedStyle(word);
            return {
              word: word.textContent,
              cue: word.matches('[data-fight="shout"]'),
              shown: box.width > 0 && style.visibility !== 'hidden',
              // Where the middle of the word is, in scene units.
              x: (box.left + box.width / 2 - frame.left) / scale,
              y: (box.top + box.height / 2 - frame.top) / scale,
              halo: style.paintOrder.startsWith('stroke') && parseFloat(style.strokeWidth) >= 4,
            };
          })
          // The water starts below the dock, which stands in it up to its
          // end. A word that straddles the waterline counts as on the water.
          // The pull cue keeps its halo even when it clears the waves.
          .filter(({ shown, x, y, cue }) => shown && (cue || y > waterY - 10) && x > deckEnd)
      );
    },
    { across: SCENE.width, waterY: WATER_Y, deckEnd: DECK_END },
  );
  const bare = words.filter(({ halo }) => !halo).map(({ word }) => `"${word}"`);
  const missing = expected.filter((want) => !words.some(({ word }) => word === want));
  check(
    bare.length === 0 && missing.length === 0,
    `${when}: the words on the water have the paper halo` +
      (bare.length ? ` (no halo: ${bare.join(', ')})` : '') +
      (missing.length ? ` (missing label: ${missing.join(', ')})` : ''),
  );
}

/** The paws rule, read from the page: one paw per arm that is not out. */
async function paws(p) {
  return {
    left: await p.count('[data-layer="cat"] [data-part="paw-left"]'),
    right: await p.count('[data-layer="cat"] [data-part="paw-right"]'),
    rodArm: await p.count('[data-part="arm-rod"]'),
    raisedArm: await p.count('[data-part="arm-raised"]'),
    serveArm: await p.count('[data-part="arm-serve"]'),
  };
}

/** True if the words are lettered in the drawing, each as its own line. */
async function lettered(page, ...words) {
  const found = await page.evaluate(() =>
    [...document.querySelectorAll('#scene text')].map((word) => word.textContent),
  );
  return words.every((word) =>
    found.some((each) => (word instanceof RegExp ? word.test(each) : each === word)),
  );
}

/**
 * Catch three minnows, carry each to the bucket and sell them to three
 * customers: the three coins both routes start from.
 */
async function firstThreeCoins(page, p, { screenshots }) {
  let seen = await p.look();
  check(seen.coins === 0, 'starts with 0 coins');
  check(seen.hint === 'Tap Cast', 'first hint is "Tap Cast"');
  check(seen.label === 'Cast', 'the main button says Cast');
  check(seen.place === 'edge', 'the cat starts at the edge of the dock');
  let cat = await paws(p);
  check(cat.left === 1 && cat.right === 1, 'standing cat has both paws on its chest');
  check(
    (await page.locator('#spot-deep').getAttribute('aria-disabled')) === 'true',
    'deep spot starts locked',
  );
  if (screenshots) await p.shot('1-first-screen');

  let fightTop = 0;
  await p.catchFish({
    keep: true,
    async onWait() {
      seen = await p.look();
      check(
        seen.hint === 'Only hook a big fish that bites!',
        'the first cast says "Only hook a big fish that bites!"',
      );
      check(
        seen.label === 'Hook!' && !seen.notReady,
        'while the line is out the button says Hook!',
      );
      check(seen.visitor === 'none', 'on the first cast nothing comes to the circle but the fish');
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
        seen.mode === 'reel' && seen.bucket === 'Bucket: empty' && seen.carrying === 'none',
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
      check(
        await page
          .locator('#action')
          .evaluate((el) => parseFloat(el.style.getPropertyValue('--landed')) > 0),
        'the button fills as the fish gets closer',
      );
      cat = await paws(p);
      check(
        cat.right === 0 &&
          cat.left === 1 &&
          cat.rodArm === 1 &&
          (await p.count('[data-layer="cat"] [data-part="brows"]')) === 1,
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
      check(
        seen.carrying === 'minnow' && seen.bucket === 'Bucket: empty',
        'the fight ends with the minnow in the paw, not yet in the bucket',
      );
      check(
        /^You caught a minnow, \d+ centimetres\./.test(seen.status),
        'the catch is read out with its size',
      );
      check(await lettered(page, 'Minnow', /^\d+ cm!$/), 'the catch is lettered with its size');
      check(
        await page
          .locator('#action')
          .evaluate((el) => el.style.getPropertyValue('--landed') === '100%'),
        'a landed catch completes the reel progress',
      );
      // The first customer is not on the dock yet, so the catch goes in the bucket.
      check(
        seen.anyWaiting === false && /Take it to the bucket/.test(seen.hint),
        'before the first customer the catch says "Take it to the bucket"',
      );
      check(
        seen.mode === 'go' && seen.label === 'Walk to the bucket' && seen.notReady,
        'just after a catch the main button names the bucket, and waits a moment',
      );
      const lifted = page.locator('[data-part="held-fish"]');
      const firstY = (await lifted.boundingBox()).y;
      await p.play(190);
      check(
        (await lifted.boundingBox()).y < firstY - 5,
        'the fish rises out of the water into the raised paw',
      );
      if (screenshots) await p.shot('4-first-catch');
    },
  });
  check((await p.look()).top === fightTop, 'the main button stays where it is from fight to catch');

  // Walk to the bucket by holding the left arrow button, and let go near it.
  await p.down('#walk-left');
  await p.play(600);
  seen = await p.look();
  cat = await paws(p);
  check(seen.walking && seen.place === 'between', 'holding the left arrow walks the cat');
  check(
    seen.pose === 'caught' && cat.raisedArm === 1 && cat.left === 1 && cat.right === 0,
    'carrying a catch: raised arm, only the other paw on the chest',
  );
  if (screenshots) await p.shot('5-carrying');
  await p.play(400);
  await p.up();
  await p.until({ place: 'bucket' }, 2000);
  seen = await p.look();
  check(!seen.walking, 'letting go near the bucket walks the last steps and stops there');
  check(
    seen.mode === 'stow' && seen.label === 'Put in bucket' && !seen.notReady,
    'at the bucket the main button says "Put in bucket"',
  );
  check(seen.hint === 'Put it in the bucket!', 'the hint says "Put it in the bucket!"');
  check(seen.status.includes('At the bucket.'), 'arriving at the bucket is read out');
  await p.tap();
  await p.play(300);
  seen = await p.look();
  check(
    seen.bucket === 'Bucket: 1 minnow' && seen.carrying === 'none',
    'the minnow goes in the bucket',
  );
  check(seen.status.includes('In the bucket: 1 minnow.'), 'the bucket is read out');
  cat = await paws(p);
  check(cat.left === 1 && cat.right === 1, 'with the fish put down both paws are on the chest');
  if (screenshots) await p.shot('6-bucket');

  await p.catchFish();
  await p.catchFish();
  seen = await p.look();
  check(seen.bucket === 'Bucket: 3 minnows', 'three catches put three minnows in the bucket');
  check(seen.coins === 0, 'fish in the bucket are not coins yet');

  // Sell them at the stall, one customer at a time.
  await p.until({ anyWaiting: true }, 60_000);
  check(
    (await p.look()).hint === 'A customer! Walk to the stall.',
    'a customer the bucket can serve calls the cat to the stall',
  );
  await p.walkTo('stall');
  await p.until({ mode: 'sell', ready: true }, 60_000);
  seen = await p.look();
  check(seen.label === 'Sell' && seen.hint === 'Tap Sell!', 'at the stall the button says Sell');
  check(
    /^\d customers?: 1 minnow for 1 coin/.test(seen.queue),
    'the dock panel says what the customer wants and pays',
  );
  check(
    (await p.count('[data-customer][data-state="waiting"] [data-part="wanted"]')) >= 1,
    'the customer shows the order in a bubble, as a picture of the fish',
  );
  if (screenshots) await p.shot('7-queue');
  await p.tap();
  seen = await p.look();
  check(seen.coins === 1 && seen.bucket === 'Bucket: 2 minnows', 'a minnow sells for 1 coin');
  check(
    seen.status.includes('Coral grew under the dock! Seahorse'),
    'the reward is announced before the next goal',
  );
  check(seen.status.includes('Sold 1 minnow for 1 coin. You have 1 coin.'), 'the sale is read out');
  cat = await paws(p);
  check(
    cat.serveArm === 1 && cat.left === 1 && cat.right === 0,
    'serving cat: one arm out, only the other paw on the chest',
  );
  await p.play(200);
  check((await p.count('[data-flyer]')) > 0, 'the fish and the coins fly over the counter');
  if (screenshots) await p.shot('8-serving');
  await p.sell();
  await p.sell();
  seen = await p.look();
  check(seen.coins === 3, 'three minnows sell for 3 coins');
  check(seen.bucket === 'Bucket: empty', 'the sold fish have left the bucket');
  await p.play(1000);
  check(
    (await p.look()).hint === 'You can buy something! Pick one.',
    'three coins prompt the purchase choice',
  );
}

async function stallFirst(browser, url, viewport, label, options = {}, input = 'mouse') {
  console.log(`\n${label}, ${viewport.width} by ${viewport.height}: Fish Stall first`);
  const { context, page, errors } = await openHandDriven(browser, url, {
    viewport,
    seed: 11,
    ...options,
  });
  const p = player(page, label, { input });
  await p.play(100);
  await fitsTheScreen(page, `${label}, first screen`);

  await firstThreeCoins(page, p, { screenshots: true });

  await p.click('#buy-stall');
  check((await p.look()).coins === 0, 'Fish Stall costs 3 coins');
  check(await lettered(page, 'FISH', 'STALL'), 'crate becomes the stall');
  await p.shot('9-after-fish-stall');

  await p.catchFish();
  await p.catchFish();
  check((await p.sell('pair')) === 6, 'a customer at the stall pays 6 coins for 2 minnows');
  let seen = await p.look();
  check(seen.coins === 6, 'both minnows went to one customer (5 catches so far)');
  check(seen.bucket === 'Bucket: empty', 'the order took both minnows');

  await p.click('#buy-rod');
  check((await p.look()).coins === 0, 'Longer Rod costs 6 coins: both bought after 5 catches');
  check(
    (await page.locator('#spot-deep').getAttribute('aria-pressed')) === 'true',
    'rod opens the deep spot and points the next cast at it',
  );

  await p.rolls(0, 0, 0, 0);
  await p.catchFish({
    async onPull() {
      await p.shot('10-buttonfish-pulling');
    },
    async onCatch() {
      check((await p.count('[data-part="held-fish"]')) === 1, 'cat holds up the Buttonfish');
      check(
        await lettered(page, 'Buttonfish', /^\d+ cm!$/),
        'the Buttonfish is lettered with its size',
      );
      await p.shot('11-after-longer-rod-buttonfish');
    },
  });
  check((await p.sell('buttonfish')) === 3, 'a Buttonfish sells for 3 coins');
  check((await p.look()).coins === 3, 'the Buttonfish customer paid');

  // The two-minnow order comes again, and single fish still sell beside it.
  await p.click('#spot-near');
  check(
    (await page.locator('#spot-near').getAttribute('aria-pressed')) === 'true',
    'near spot is still available with the rod',
  );
  await p.rolls(0, 0, 0, 0);
  await p.catchFish();
  await p.rolls(0, 0, 0, 0);
  await p.catchFish();
  // Orders never change, so a line that came for other fish keeps wanting
  // them. Customers are not saved: a reload starts a fresh line.
  await page.reload();
  await p.play(1600);
  await leaveHome(page);
  await p.walkTo('stall');
  await p.until({ mode: 'sell', ready: true, orderPair: true }, 300_000);
  await p.shot('12-two-minnow-order');
  check((await p.sell('pair')) === 6, 'the two-minnow order can be filled again');
  check((await p.look()).coins === 9, 'the second order paid 6 coins');
  await p.play(2700);
  check(!(await page.locator('#farm').isVisible()), 'six sales leave the dock open');
  const countdown = await page.locator('#visit').textContent();
  await p.click('#visit');
  await p.play(5000);
  await leaveHome(page);
  check(
    (await page.locator('#visit').textContent()) === countdown,
    'visiting home preserves the remaining fishing time',
  );
  await page.evaluate(() => {
    for (let i = 0; i < 900 && !document.querySelector('#farm').open; i++) {
      window.game_.pass(200);
      window.game_.draw();
    }
  });
  await p.play(1600);
  check(
    (await page.locator('[data-night-sky]').isVisible()) &&
      !(await page.locator('#farm').isVisible()),
    'sunset leaves the cat on the pier',
  );
  await p.shot('night-pier');
  await fitsTheScreen(page, label + ' at night');
  await p.down('#walk-left');
  await p.play(3000);
  await p.up();
  check(
    (await p.look()).place === 'stall' && !(await page.locator('#farm').isVisible()),
    'holding left stops at the stall',
  );
  await p.down('#walk-left');
  await p.up();
  await p.play(1600);
  check(
    await page.locator('#farm[data-night=true]').isVisible(),
    'a fresh left press at the stall takes the cat home after sunset',
  );
  check(await page.locator('#westont[open]').isVisible(), 'the night path passes Westont');
  await p.click('[data-station="home"]');
  await p.play(1500);
  await p.shot('night');
  check(
    (await page.locator('#farm-news').textContent()).includes('6 served · 18 coins earned'),
    'the night report counts sales and earnings before purchases',
  );
  await p.click('#sleep');
  await p.play(1800);
  check(
    (await page.locator('#farm-title').textContent()).includes('Day 2'),
    'sleep starts the second day',
  );
  await p.shot('day');
  await leaveHome(page);
  // A new day's line keeps the orders it came with: catch for the pair it wants.
  await p.rolls(0, 0, 0, 0);
  await p.catchFish();
  await p.rolls(0, 0, 0, 0);
  await p.catchFish();
  check((await p.sell('pair')) === 6, 'the new day’s two-minnow customer pays 6 coins');
  check((await p.look()).coins === 15, 'the day starts from the coins saved overnight');

  // Let a bite go by on purpose.
  await p.rolls(0, 0, 0, 0);
  await p.catchFish();
  const before = await p.look();
  await p.castForBite();
  await p.until({ mode: 'cast' }, 4000);
  seen = await p.look();
  check(seen.hint === 'It got away!', 'a bite nobody hooks says "It got away!"');
  const ripple = page.locator('[data-ripple]');
  const first = await ripple.getAttribute('transform');
  await p.play(250);
  check(
    first !== (await ripple.getAttribute('transform')),
    'a missed bite sends ripples across the ring',
  );
  await p.shot('miss');
  check(seen.coins === before.coins, 'a miss keeps the coins');
  check(seen.bucket === before.bucket, 'a miss keeps the bucket');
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

  // Progress survives a reload, a fish in the paw included. Start over clears it.
  await p.rolls(0, 0, 0, 0);
  await p.catchFish({ keep: true });
  const saved = await p.look();
  const bests = await page.locator('#bests .sr-only').textContent();
  await page.reload();
  await leaveHome(page);
  await page.evaluate(() => document.fonts.ready);
  await p.play(100);
  seen = await p.look();
  check(seen.coins === saved.coins, 'coins are saved across a reload');
  check(seen.bucket === saved.bucket, 'the bucket is saved across a reload');
  check(
    seen.carrying === 'minnow' && seen.place === 'edge' && seen.mode === 'go',
    'the fish in the paw is saved across a reload, and the cat is back at the edge',
  );
  check(await lettered(page, 'FISH', 'STALL'), 'the stall is saved across a reload');
  check(
    (await page.locator('#bests .sr-only').textContent()) === bests,
    'the biggest catches are saved across a reload',
  );
  check(seen.customers === 0, 'the customers start again after a reload');
  await p.until({ anyWaiting: true }, 20_000);
  check(true, 'and a new customer comes');
  await p.click('#reset');
  await p.click('#reset-yes');
  seen = await p.look();
  check(seen.coins === 0, 'Start over goes back to 0 coins');
  check(await lettered(page, 'SELL'), 'Start over removes the stall');
  check(seen.carrying === 'none' && seen.bucket === 'Bucket: empty', 'Start over empties the paws');
  check(await page.locator('#bests').isHidden(), 'Start over forgets the biggest catches');
  await page.reload();
  await leaveHome(page);
  await p.play(100);
  check((await p.look()).coins === 0, 'Start over is saved');

  await noSidewaysScroll(page, `${label}: still nothing scrolls after a whole game`);
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await context.close();
}

async function rodFirst(browser, url, viewport, label, options = {}, input = 'mouse') {
  console.log(`\n${label}, ${viewport.width} by ${viewport.height}: Longer Rod first`);
  const { context, page, errors } = await openHandDriven(browser, url, {
    viewport,
    seed: 23,
    ...options,
  });
  const p = player(page, label, { input });
  await p.play(100);

  await firstThreeCoins(page, p, { screenshots: false });

  await p.click('#buy-rod');
  check((await p.look()).coins === 0, 'Longer Rod costs 3 coins');
  check(await lettered(page, 'SELL'), 'no stall without buying it');
  await p.catchFish();
  await p.catchFish({
    async onCatch() {
      await p.shot('13-rod-first-buttonfish');
    },
  });
  check((await p.look()).bucket === 'Bucket: 2 Buttonfish', 'two casts at the deep spot');
  check((await p.sell('buttonfish')) === 3, 'a Buttonfish customer pays 3 coins');
  check((await p.sell('buttonfish')) === 3, 'and so does the next one');
  check((await p.look()).coins === 6, 'two Buttonfish sell for 6 coins (5 catches so far)');
  await p.click('#buy-stall');
  check((await p.look()).coins === 0, 'Fish Stall costs 6 coins: both bought after 5 catches');
  await p.shot('14-rod-first-both-bought');
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await context.close();
}

/**
 * The whole loop, with a screenshot of each thing the player has to read:
 * a boot, a tiddler and a fish that only looks, the bite, the fight while the
 * fish is calm and while it pulls, the catch with its size, the walk to the
 * bucket, the bucket, the queue at the stall and a sale. Then a purchase,
 * the ways to lose a fish, and the keyboard.
 */
async function theWholeLoop(browser, url, label, viewport, options = {}, input = 'mouse') {
  console.log(
    `\n${label}, ${viewport.width} by ${viewport.height}, by ${input}: the whole loop, hook to stall to shop`,
  );
  const { context, page, errors } = await openHandDriven(browser, url, {
    viewport,
    save: { ...SEASONED, coins: 2 },
    ...options,
  });
  const p = player(page, label, { input });
  await p.play(100);
  await fitsTheScreen(page, `${label}, first screen`);
  const start = await p.look();
  check(start.mode === 'cast' && start.coins === 2, 'the saved game loads on the hand-driven page');

  // Cast 1. An old boot drifts into the circle 1500 ms after the cast and
  // bumps the bobber. The player strikes: a snag.
  await p.rolls(...castDice([['thing', 0.3]]));
  await p.tap();
  let seen = await p.look();
  check(
    seen.mode === 'hook' && seen.notReady && seen.line === 'casting',
    'straight after the cast Hook is drawn as not ready: the bobber is still in the air',
  );
  check(
    (await page.locator('[data-layer="cast"]').getAttribute('display')) === 'inline',
    'the cast draws the line and the bobber flying out',
  );
  await p.play(900);
  seen = await p.look();
  check(
    seen.line === 'waiting' && seen.hint === 'Watch the water…' && seen.visitor === 'none',
    'the wait says "Watch the water…", with the circle empty',
  );
  check(seen.label === 'Hook!' && !seen.notReady, 'Hook is ready once the bobber has landed');
  check(seen.meter === 'waiting' && seen.tension === 0, 'the tension meter rests during the wait');
  await letteringIsReadable(page, 'waiting', ['SELL', 'near', 'Longer Rod', 'opens this']);
  await wordsOnWaterHaveHalo(page, 'waiting', ['near', 'Longer Rod', 'opens this']);
  await p.shot('1-waiting');

  const toBoot = await p.until({ visitor: 'boot' });
  check(toBoot === 600, 'something drifts into the circle 1500 ms after the cast');
  await p.play(400);
  seen = await p.look();
  check(
    (await page.locator('[data-layer="drift"]').getAttribute('visibility')) === 'visible' &&
      (await p.count('[data-layer="drift"] [data-part="boot"]')) === 1,
    'it is drawn afloat on the water: an old boot',
  );
  check(
    (await page.locator('[data-layer="approach"]').getAttribute('visibility')) === 'hidden',
    'a thing afloat is not drawn as a shadow, the way a fish is',
  );
  check(seen.status.includes('A boot drifts in.'), 'the boot is read out, once');
  check(
    seen.label === 'Hook!' && seen.hint === 'Watch the water…' && seen.alert === '',
    'a thing in the circle changes neither the button nor the hint, and is no alert',
  );
  await p.shot('2-not-a-fish');
  await p.until({ line: 'bump' });
  await p.play(100);
  check(
    (await p.count('[data-bobber="bump"] .bob--bump')) === 1,
    'the boot bumps the bobber as it drifts past',
  );
  check(
    (await p.count('[data-layer="cat"] [data-part="paw-right"]')) === 0 &&
      (await p.look()).pose === 'fish',
    'the cat does not react to a bump',
  );
  const kept = await p.look();
  await p.tap();
  seen = await p.look();
  check(
    seen.line === 'snagged' && seen.mode === 'cast',
    'a strike with the boot in the circle snags it: no fight',
  );
  check(seen.hint === 'Snagged a boot!', 'a snag says "Snagged a boot!"');
  check(seen.status.includes('Snagged a boot!'), 'the snag is read out');
  check(
    (await p.count('[data-part="snag"][data-thing="boot"] [data-part="boot"]')) === 1,
    'the boot hangs from the rod',
  );
  check(
    seen.coins === kept.coins && seen.bucket === kept.bucket && seen.carrying === 'none',
    'a snag keeps the coins and the bucket, and puts nothing in the paw',
  );
  let cat = await paws(p);
  check(
    cat.rodArm === 1 && cat.left === 1 && cat.right === 0,
    'snag: rod arm out, one paw on the chest',
  );
  check(seen.notReady, 'Cast is not ready while the boot is on the line');
  await letteringIsReadable(page, 'snag', ['A boot!', 'near']);
  await p.shot('3-snag');
  await p.tap();
  check((await p.look()).line === 'snagged', 'a tap on Cast while it is not ready does nothing');
  await p.play(720);
  seen = await p.look();
  check(seen.line === 'released', 'after a moment the cat throws the boot back');
  check((await p.count('[data-flyer]')) === 1, 'the boot flies back to the water');
  check((await p.look()).notReady, 'Cast is still not ready while the boot is in the air');
  await p.play(300);
  check(!(await p.look()).notReady, 'and Cast is ready again a second after the snag');

  // Cast 2. A tiddler darts in and nibbles. The player strikes: too small.
  const prawn = input === 'touch';
  await p.rolls(...castDice([['tiddler', prawn ? 0.1 : 0.4]]));
  await p.tap();
  const toNibble = await p.until({ line: 'nibble' });
  check(toNibble === 1980, 'a tiddler nibbles 480 ms after it comes into the circle');
  await p.play(150);
  seen = await p.look();
  check(seen.visitor === 'tiddler', 'the fish at the bait is a tiddler');
  check(
    (await p.count('[data-bobber="nibble"] .bob--nibble')) === 1,
    'a nibble twitches the bobber',
  );
  check(
    await page.evaluate(() => {
      const shadow = document.querySelector('[data-layer="approach"]');
      const scale = Number(/scale\((-?[\d.]+)/.exec(shadow.getAttribute('transform'))?.[1]);
      return shadow.getAttribute('visibility') === 'visible' && Math.abs(scale) < 0.4;
    }),
    'a tiddler is drawn as a shadow well under half the size of a proper fish',
  );
  check(
    seen.label === 'Hook!' && seen.hint === 'Watch the water…' && seen.alert === '',
    'a nibble changes neither the button nor the hint, and is no alert',
  );
  check(
    seen.status.includes(prawn ? 'A tiny prawn nibbles.' : 'A tiny fish nibbles.'),
    prawn ? 'the prawn is read out' : 'the tiddler is read out',
  );
  check(
    (await p.count('[data-layer="cat"] [data-part="paw-right"]')) === 0 && seen.pose === 'fish',
    'the cat does not react to a nibble',
  );
  await p.shot('4-tiddler-nibble');
  await p.tap();
  seen = await p.look();
  check(
    seen.line === 'released' && seen.mode === 'cast' && seen.notReady,
    'a strike at the tiddler brings it up and the cat lets it go: no fight',
  );
  check(seen.hint === 'Too small! Let it go.', 'it says "Too small! Let it go."');
  check(seen.status.includes('Too small! Let it go.'), 'the release is read out');
  check((await p.count('[data-flyer]')) === 1, 'the tiddler flies back to the water');
  check(
    seen.coins === kept.coins && seen.bucket === kept.bucket && seen.carrying === 'none',
    'a tiddler keeps the coins and the bucket, and is not kept',
  );
  cat = await paws(p);
  check(
    cat.rodArm === 1 && cat.left === 1 && cat.right === 0,
    'release: rod arm out, one paw on the chest',
  );
  await p.play(150);
  await letteringIsReadable(page, 'too small', ['Too small!', 'near']);
  await p.shot('5-too-small');
  await p.play(900);
  check(!(await p.look()).notReady, 'Cast is ready again once the tiddler is back in the water');

  // Cast 3. A tiddler pulls the bobber right under, and is left alone. Then
  // a proper fish circles and swims off. Then another one bites.
  await p.rolls(
    ...castDice([
      ['tiddler', 0.9],
      ['fish', 0],
    ]),
  );
  await p.tap();
  const toTug = await p.until({ line: 'dunk' });
  check(toTug === 1980, 'a tiddler pulls the bobber under');
  await p.play(100);
  seen = await p.look();
  check(
    (await p.count('[data-bobber="dunk"] .bob--under')) === 1 &&
      (await p.count('[data-bobber="dunk"] .splash')) === 1,
    "a tiddler's tug looks just like a bite on the bobber",
  );
  cat = await paws(p);
  check(seen.pose === 'alert' && cat.rodArm === 1, 'and the cat jumps at it as it does at a bite');
  check(seen.visitor === 'tiddler', 'only the size of the fish says it is not the one');
  check(
    await page.evaluate(() => {
      const tiny = document.querySelector('[data-layer="approach"]').getBoundingClientRect();
      return [...document.querySelectorAll('[data-swimmer]')].every((fish) => {
        const r = fish.getBoundingClientRect();
        return (
          r.left > tiny.right || r.right < tiny.left || r.top > tiny.bottom || r.bottom < tiny.top
        );
      });
    }),
    'the school leaves the tiny shadow clear at a false bite',
  );
  check(seen.alert === '', 'it is not announced as a bite');
  check(
    seen.status.includes('A tiny fish tugs the bobber under. Leave it.'),
    'a screen reader is told it is a tiny fish',
  );
  check(seen.label === 'Hook!' && !seen.notReady, 'Hook is there to be pressed, or not');
  await p.shot('6-tiddler-tug');

  await p.until({ visitor: 'fish' });
  check((await p.look()).status.includes('A fish is circling.'), 'the circling fish is read out');
  await p.play(700);
  seen = await p.look();
  check(
    seen.line === 'waiting' && seen.visitor === 'fish' && seen.pose === 'fish',
    'a proper fish comes into the circle and the bobber stays up',
  );
  check(
    await page.evaluate(() => {
      const shadow = document.querySelector('[data-layer="approach"]');
      const scale = Number(/scale\((-?[\d.]+)/.exec(shadow.getAttribute('transform'))?.[1]);
      return shadow.getAttribute('visibility') === 'visible' && Math.abs(scale) > 0.6;
    }),
    'it is drawn full size',
  );
  await p.shot('7-fish-circling');
  const circled = await p.until({ visitor: 'none' });
  seen = await p.look();
  check(
    circled > 0 && seen.line === 'waiting' && seen.mode === 'hook',
    'it swims off without biting, and the line stays out',
  );

  const toBite = await p.until({ line: 'biting' });
  check(toBite > 0 && toBite <= 600, 'then a fish swims in and the bobber goes under');
  await p.play(100);
  seen = await p.look();
  check(
    (await p.count('[data-bobber="biting"] .bob--under')) === 1,
    'the bite pulls the bobber right under',
  );
  check((await p.count('[data-bobber="biting"] .splash')) === 1, 'the bite makes a splash');
  check(seen.visitor === 'fish', 'the fish at the bait is a proper one');
  check(
    seen.label === 'Hook!' && seen.hint === 'Watch the water…',
    'the bite changes neither the button nor the hint: the player reads the water',
  );
  check(seen.alert === 'A bite! Hook it!', 'the bite is announced to screen readers at once');
  cat = await paws(p);
  check(
    cat.rodArm === 1 && cat.left === 1 && cat.right === 0,
    'bite: rod arm out, one paw on the chest',
  );
  await p.shot('8-bite');

  // At the hook: a fish of 11 cm, which beats the saved best of 6 cm.
  await p.play(50);
  await p.rolls(0.9);
  await p.tap();
  seen = await p.look();
  check(
    seen.line === 'fighting' && seen.mode === 'reel',
    'a tap on Hook while the bobber is under hooks the fish',
  );
  check(
    seen.bucket === 'Bucket: empty' && seen.carrying === 'none',
    'the fish is on the line, not in the paw or the bucket',
  );
  check(seen.status.includes('Hooked! Hold to reel!'), 'the hook is read out');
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
      await p.shot('9-fight-calm');
    },
    async onPull() {
      seen = await p.look();
      check(seen.pull && seen.hint === "It's pulling! Let go!", 'a pull is shown on the hint');
      check(
        seen.label === (seen.held ? 'Let go!' : 'Wait…'),
        'the reel button tells the player to ease off during a pull',
      );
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
      await letteringIsReadable(page, 'pulling', ['Let go!', 'near']);
      await wordsOnWaterHaveHalo(page, 'pulling', ['Let go!', 'near']);
      check(
        await page.locator('[data-fight="shout"]').evaluate((cue, water) => {
          const scene = document.querySelector('#scene').getBoundingClientRect();
          return cue.getBoundingClientRect().bottom < scene.top + scene.height * water;
        }, WATER_Y / SCENE.height),
        'the pull cue clears the waterline',
      );
      await p.shot('10-fight-pulling');
    },
    async letGo() {
      await p.up();
      const released = await p.look();
      if (!released.pull) return;
      check(
        await page.locator('.action__pause').evaluate((bars) => {
          const icon = bars.getBoundingClientRect();
          const button = bars.parentElement.getBoundingClientRect();
          return Math.abs(icon.top + icon.height / 2 - button.top - button.height / 2) < 2;
        }),
        'the pause bars sit beside Wait at the middle of the button',
      );
      check(
        (await page.locator('[data-fight="shout"]').textContent()) === 'Wait…' &&
          released.label === 'Wait…' &&
          released.alert === 'Pulling! Wait…' &&
          (await page.locator('.action__pause').isVisible()) &&
          released.hint === "It's pulling! Wait…",
        'letting go changes the water, button and hint to Wait',
      );
    },
  });
  seen = await p.look();
  check(
    seen.mode === 'go' && seen.carrying === 'minnow',
    'reeling the fish all the way in catches it',
  );
  check(
    seen.label === 'Walk to the stall' && seen.notReady,
    'the main button names the stall, and is not ready',
  );
  check(
    seen.hint === 'Take it to the stall or bucket',
    'the hint offers both places to take the catch',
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
  await letteringIsReadable(page, 'catch', ['Minnow', '11 cm!', 'New best!']);
  check(
    (await page.locator('#bests .sr-only').textContent()) ===
      'Biggest catches: minnow 11 centimetres',
    'the new best goes on the dock panel',
  );
  check(seen.top === fightTop, 'the main button did not move during the fight');
  await p.shot('11-catch');

  // A tap straight after a catch is a late press on the reel: it does not walk.
  await p.tap();
  seen = await p.look();
  check(
    seen.mode === 'go' && seen.place === 'edge' && !seen.walking && seen.line === 'none',
    'a tap straight after a catch neither walks nor casts',
  );

  // Carry the fish with the left arrow button.
  const edgeX = seen.x;
  await p.down('#walk-left');
  check(
    (await page.locator('#walk-left').getAttribute('data-down')) === 'true',
    'the arrow button shows that it is held',
  );
  await p.play(500);
  seen = await p.look();
  check(seen.walking && seen.x < edgeX, 'the left arrow button walks the cat towards the stall');
  cat = await paws(p);
  check(
    seen.pose === 'caught' && cat.raisedArm === 1 && cat.left === 1 && cat.right === 0,
    'carrying: raised arm, one paw on the chest',
  );
  check(
    (await p.count('[data-layer="cat"] [data-part^="leg-"][transform]')) === 2,
    'the cat steps as it walks',
  );
  await p.shot('12-carrying');
  await p.play(500);
  await p.up();
  check(
    (await page.locator('#walk-left').getAttribute('data-down')) === 'false',
    'letting go shows on the arrow button',
  );
  await p.until({ place: 'bucket' }, 2000);
  seen = await p.look();
  check(
    seen.label === 'Put in bucket' && !seen.notReady && seen.hint === 'Put it in the bucket!',
    'at the bucket the button says "Put in bucket"',
  );
  check(seen.status.includes('At the bucket.'), 'arriving at the bucket is read out');
  check(seen.top === fightTop, 'the main button has not moved on the way');
  await p.tap();
  check((await p.count('[data-flyer]')) === 1, 'the fish drops from the paw into the bucket');
  await p.play(300);
  seen = await p.look();
  check(
    seen.bucket === 'Bucket: 1 minnow' && seen.carrying === 'none',
    'the fish is in the bucket',
  );
  check(seen.status.includes('In the bucket: 1 minnow.'), 'the bucket is read out');
  check((await p.count('[data-layer="bucket"] [data-flop]')) === 2, 'the bucket shows its fish');
  await letteringIsReadable(page, 'bucket', ['×1', 'SELL']);
  await p.shot('13-bucket');

  // Walk on to the stall with the arrow key.
  const bucketX = seen.x;
  await page.keyboard.down('ArrowLeft');
  await p.play(400);
  seen = await p.look();
  check(seen.walking && seen.x < bucketX, 'the left arrow key walks the cat');
  cat = await paws(p);
  check(
    seen.pose === 'stand' && cat.left === 1 && cat.right === 1 && cat.raisedArm === 0,
    'walking with free paws: both paws on the chest',
  );
  await p.shot('14-walking');
  const midX = seen.x;
  // A held key repeats. The repeats are not new walks.
  await page.keyboard.down('ArrowLeft');
  await page.keyboard.down('ArrowLeft');
  check((await p.look()).x === midX, 'key repeat does not move the cat by itself');
  await p.until({ place: 'stall' }, 3000);
  seen = await p.look();
  check(!seen.walking, 'the cat stops at the end of the dock, with the key still down');
  check(seen.status.includes('At the stall.'), 'arriving at the stall is read out');
  await page.keyboard.down('ArrowLeft');
  await page.keyboard.up('ArrowLeft');
  check(
    (await p.look()).place === 'stall' && !(await page.locator('#farm').isVisible()),
    'key repeat and release at the stall never walk home',
  );
  check(
    (await page.locator('#walk-left').getAttribute('aria-disabled')) !== 'true' &&
      (await page.locator('#walk-left').getAttribute('aria-label')) === 'Walk home',
    'at the stall a fresh left press can walk home',
  );

  // The queue: two customers, each with an order bubble without a patience bar.
  await p.until({ waiting: 2 }, 60_000);
  seen = await p.look();
  check(
    seen.mode === 'sell' && !seen.notReady && seen.hint === 'Tap Sell!',
    'with a customer at the counter the button says Sell',
  );
  check(
    seen.queue === '2 customers: 1 minnow for 1 coin; 1 minnow for 1 coin.',
    'the dock panel lists the queue',
  );
  check(
    (await p.count('[data-customer][data-state="waiting"] [data-part="wanted"]')) === 2 &&
      (await p.count('[data-customer][data-state="waiting"] [data-bar]')) === 0,
    'each customer shows an order without a patience bar',
  );
  check((await p.count('#scene [data-customer] text')) === 0, 'the order bubbles have no words');
  await letteringIsReadable(page, 'queue', ['SELL', '×1', 'near']);
  await p.shot('15-queue');

  // Serve the first customer.
  await p.tap();
  seen = await p.look();
  check(seen.coins === 3 && seen.bucket === 'Bucket: empty', 'the minnow sells for 1 coin');
  check(
    seen.status.includes('Sold 1 minnow for 1 coin. You have 3 coins.'),
    'the sale is read out',
  );
  cat = await paws(p);
  check(
    seen.pose === 'serve' && cat.serveArm === 1 && cat.left === 1 && cat.right === 0,
    'serve: one arm out, one paw on the chest',
  );
  check((await p.count('[data-customer][data-state="served"]')) === 1, 'the customer is served');
  await p.play(200);
  check((await p.count('[data-flyer]')) >= 2, 'the fish flies to the customer and coins fly back');
  await p.shot('16-serving');
  await p.play(400);
  check(
    (await p.count('[data-customer][data-state="served"] [data-part="bought"]')) === 1,
    'the customer walks off with the fish',
  );
  seen = await p.look();
  check(
    seen.mode === 'go' && seen.label === 'Walk to the edge' && seen.waiting === 1,
    'with an empty bucket the button leads back to fishing, though a customer is waiting',
  );
  check(
    seen.hint === 'You can buy something! Pick one.',
    'three coins prompt the purchase choice, at the stall too',
  );
  await p.play(3000);
  check((await p.count('[data-customer][data-state="served"]')) === 0, 'and is gone');

  // Buy the stall with the three coins.
  await p.click('#buy-stall');
  seen = await p.look();
  check(seen.coins === 0, 'the Fish Stall costs 3 coins');
  check(await lettered(page, 'FISH', 'STALL'), 'the crate becomes the stall');
  await letteringIsReadable(page, 'stall', ['FISH', 'STALL', 'near']);
  await p.shot('17-stall');
  await fitsTheScreen(page, `${label}, with the stall bought`);

  // Back to the edge with the right arrow button, held all the way.
  await p.down('#walk-right');
  await p.until({ place: 'edge' }, 4000);
  await p.up();
  seen = await p.look();
  check(seen.mode === 'cast' && !seen.notReady, 'the right arrow button walks back to the edge');
  check(seen.status.includes('At the edge.'), 'arriving at the edge is read out');

  // A snap: hook the next fish and never let go.
  const before = await p.look();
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
  check(seen.status.includes('Snap! Let go when it pulls.'), 'the snap is read out');
  check(
    seen.coins === before.coins && seen.bucket === before.bucket && seen.carrying === 'none',
    'a snap keeps the coins and the bucket',
  );
  check((await p.count('[data-part="broken-line"]')) === 1, 'the broken line hangs from the rod');
  cat = await paws(p);
  check(
    cat.rodArm === 1 && cat.left === 1 && cat.right === 0,
    'snap: rod arm out, one paw on the chest',
  );
  await letteringIsReadable(page, 'snap', ['Snap!']);
  await p.shot('18-snap');
  await p.up();
  seen = await p.look();
  check(seen.mode === 'cast' && seen.line === 'snapped', 'letting go after the snap does not cast');

  // A spook: strike at still water, before anything has come.
  await p.tap();
  check((await p.look()).mode === 'hook', 'Cast works straight after a snap');
  await p.play(800);
  await p.tap();
  seen = await p.look();
  check(
    seen.mode === 'cast' && seen.hint === 'Too soon! It swam off.',
    'a strike at empty water says "Too soon! It swam off."',
  );
  check(seen.status.includes('Too soon! It swam off.'), 'the spook is read out');
  check(
    seen.coins === before.coins && seen.bucket === before.bucket,
    'a spooked fish keeps the coins and the bucket',
  );
  check(!seen.notReady, 'after a spook Cast is ready at once');
  await p.shot('19-spooked');

  // A strike while the fish that will bite is still swimming in is too soon as well.
  await p.tap();
  await p.until({ visitor: 'fish' });
  await p.tap();
  check(
    (await p.look()).hint === 'Too soon! It swam off.',
    'a strike before the bobber goes under scares the fish off',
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
    seen.coins === before.coins && seen.bucket === before.bucket,
    'an escape keeps the coins and the bucket',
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
    seen.mode === 'go' && seen.carrying === 'minnow',
    'a whole fight on the Space key lands the fish',
  );

  // The rest of the loop on the keyboard too: arrows to walk, Space to act.
  await page.keyboard.down('ArrowLeft');
  await p.play(1000);
  await page.keyboard.up('ArrowLeft');
  await p.until({ place: 'bucket' }, 2000);
  await page.keyboard.press('Space');
  await p.play(300);
  check((await p.look()).bucket === 'Bucket: 1 minnow', 'Space puts the fish in the bucket');
  await page.keyboard.down('ArrowLeft');
  await p.until({ place: 'stall' }, 3000);
  await page.keyboard.up('ArrowLeft');
  await p.until({ mode: 'sell', ready: true, orderMinnow: true }, 300_000);
  // The stall is open now, so somebody may be waiting for two minnows as
  // well. One minnow can only go to the customer who wants one.
  await page.keyboard.press('Enter');
  seen = await p.look();
  check(seen.coins === 1 && seen.bucket === 'Bucket: empty', 'Enter sells to the customer');
  await page.keyboard.down('ArrowRight');
  await p.until({ place: 'edge' }, 4000);
  await page.keyboard.up('ArrowRight');
  check((await p.look()).mode === 'cast', 'the right arrow key walks back to the edge');

  // And with the button focused: Enter casts and hooks, holding Enter reels.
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
  check(seen.carrying === 'minnow', 'a whole fight on the Enter key lands the fish');
  check(
    await page.evaluate(() => document.activeElement?.id === 'action'),
    'the main button keeps the focus through the fight',
  );
  // The arrows walk the cat while the main button has the focus.
  await page.keyboard.down('ArrowLeft');
  await p.play(300);
  check((await p.look()).walking, 'the arrow keys walk the cat with the main button focused');
  await page.keyboard.up('ArrowLeft');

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
 * exact moment either side of a boundary. The dice default to 0: no
 * nibbles, the bite 1500 ms after the cast for 2200 ms, the first pull
 * 900 ms after the hook, and a customer every seven seconds while there is
 * room in the queue.
 */
async function boundaries(browser, url) {
  console.log('\nPresses at the boundaries');
  const { context, page, errors } = await openHandDriven(browser, url, {
    viewport: TABLET,
    hasTouch: true,
    save: { ...SEASONED, basket: { minnow: 5, buttonfish: 0 } },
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
    seen.line === 'casting' && seen.hint !== 'Too soon! It swam off.',
    'a double tap on Cast does not scare the fish',
  );
  await play(390);
  check((await look()).notReady, '390 ms after the cast Hook is still drawn as not ready');
  await pass(20);
  await tap();
  check(
    (await look()).line === 'casting',
    'a tap on Hook while it is still drawn as not ready does nothing, even after 400 ms',
  );
  await draw();
  seen = await look();
  check(!seen.notReady && seen.line === 'waiting', 'the next frame draws Hook as ready');

  // 2. The bite begins between two frames.
  await play(1080);
  check((await look()).line === 'waiting', 'ten ms before the bite the bobber is still up');
  await pass(50);
  await tap();
  seen = await look();
  check(
    seen.mode === 'reel' && seen.carrying === 'none',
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
  check(seen.status.includes('Snap! Let go when it pulls.'), 'the snap is read out');

  // 4. Casting again at once reads out the new wait, not the miss a second time.
  await tap();
  seen = await look();
  check(
    seen.mode === 'hook' && seen.hint === 'Snap! Let go when it pulls.',
    'Cast works straight after a miss, and the news of the miss stays up for a moment',
  );
  check(
    seen.status.includes('Watch the water…') && !seen.status.includes('Snap'),
    'the miss is not read out a second time',
  );

  // 5. The bite runs out between two frames.
  await play(3690);
  check(
    (await look()).line === 'biting',
    'ten ms before the bite runs out the bobber is still under',
  );
  await pass(100);
  await tap();
  seen = await look();
  check(
    seen.mode === 'cast' && seen.hint === 'It got away!' && seen.carrying === 'none',
    'a tap on Hook just after the bite ran out is a miss and does not cast again',
  );
  check(seen.status.includes('It got away!'), 'the miss is read out');

  // 6. A press that began on Hook, after the miss has been drawn, does not cast.
  await tap(); // cast
  await play(3690);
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
  check(
    (await page.locator('#action').getAttribute('data-down')) === 'true',
    'the main button is drawn pressed in while it is held',
  );

  // 8. Presses that overlap. Each press is its own source, so another key,
  //    another pointer or a move of the focus cannot change what it does.
  //    No time passes here, so the fish does nothing meanwhile.
  // The main button is the last control on the page, so go back from it.
  await page.keyboard.press('Shift+Tab'); // the focus leaves the button
  check(
    await page.evaluate(() => document.activeElement?.id !== 'action'),
    'Shift and Tab move the focus off the main button',
  );
  check((await look()).held, 'moving the focus away does not end a mouse hold');
  await up();
  check(!(await look()).held, 'letting the mouse button go ends the hold');
  check(
    (await page.locator('#action').getAttribute('data-down')) === 'false',
    'and the button springs back',
  );

  await page.locator('#action').focus();
  await page.keyboard.down('Space');
  check((await look()).held, 'Space on the focused button reels');
  await page.keyboard.press('Shift+Tab');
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

  // The arrows do not walk a cat with a fish on the line, and do not disturb
  // the fight.
  await page.keyboard.down('ArrowLeft');
  seen = await look();
  check(
    seen.mode === 'reel' && seen.place === 'edge' && !seen.walking,
    'an arrow key does not walk the cat away from a fight',
  );
  check(seen.hint === 'Finish this cast first.', 'and the hint says why');
  await page.keyboard.up('ArrowLeft');
  check(
    (await page.locator('#walk-left').getAttribute('aria-disabled')) === 'true' &&
      (await page.locator('#go-stall').getAttribute('aria-disabled')) === 'true',
    'the ways to walk are marked unavailable while the line is out',
  );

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
  // Keep the next sales on the one-coin minnow order.
  await p.rolls(...castDice([]));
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
  check(seen.mode === 'go' && seen.carrying === 'minnow', 'the fish is landed after all that');

  // 10. With a fish in the paw the button names the stall. It is not ready,
  //     and it does not cast.
  check(
    seen.notReady && seen.label === 'Walk to the stall',
    'straight after a catch the main button is marked not ready',
  );
  await tap();
  seen = await look();
  check(
    seen.mode === 'go' && seen.line === 'none' && !seen.walking,
    'a tap straight after a catch does not cast again, and does not walk',
  );

  // 11. The cat reaches the bucket between two frames.
  await page.keyboard.down('ArrowRight');
  await p.click('#go-bucket'); // 1200 ms away
  await play(640);
  await page.keyboard.up('ArrowRight');
  check((await look()).walking, 'releasing an unavailable arrow preserves the tapped destination');
  await play(510);
  seen = await look();
  // Two customers have come, so the sign now sends the cat on to the stall.
  check(
    seen.walking && seen.label === 'Walk to the stall' && !seen.notReady,
    'fifty ms short of the bucket the sign names the stall',
  );
  await pass(100);
  await tap();
  const pressed = await look();
  check(
    pressed.carrying === 'minnow' && pressed.bucket === 'Bucket: 5 minnows',
    'a tap on the walk sign only walks, though the cat has arrived: it does not stow',
  );
  await play(200);
  seen = await look();
  check(seen.walking && seen.x < pressed.x, 'and it walks where the sign said, towards the stall');
  await p.walkTo('bucket');
  await draw();
  seen = await look();
  check(
    seen.mode === 'stow' && !seen.notReady && seen.place === 'bucket',
    'at the bucket the main button is a ready "Put in bucket"',
  );
  await tap();
  await tap();
  await play(300);
  seen = await look();
  check(
    seen.bucket === 'Bucket: 6 minnows' && seen.carrying === 'none',
    'two taps on "Put in bucket" put one fish in',
  );

  // Waiting has no deadline.
  await p.walkTo('stall');
  await p.until({ mode: 'sell', ready: true, waiting: 2 }, 120000);
  await play(62000);
  seen = await look();
  check(seen.waiting === 2 && !seen.notReady, 'both customers still wait after a minute');
  await tap();
  const coinsBefore = (await look()).coins;
  await draw();
  await tap();
  seen = await look();
  check(
    seen.coins === coinsBefore + 1 && seen.bucket === 'Bucket: 4 minnows',
    'serve both patient customers',
  );
  await tap();
  check((await look()).coins === coinsBefore + 1, 'nothing sells without a customer');

  // 13. A customer reaches the counter between two frames. Sell was drawn as
  //     not ready, so the press does nothing.
  await p.until({ waiting: 0, coming: 1 }, 60_000);
  await play(1500);
  seen = await look();
  check(
    seen.mode === 'sell' && seen.notReady && seen.coming === 1,
    'while a customer is still walking up, Sell is drawn as not ready',
  );
  await pass(120);
  await tap();
  seen = await look();
  check(
    seen.coins === coinsBefore + 1,
    'a tap on Sell while it is drawn as not ready does nothing, though the customer has arrived',
  );
  await draw();
  check(!(await look()).notReady, 'the next frame draws Sell as ready');
  await tap();
  check((await look()).coins === coinsBefore + 2, 'and a tap then serves the customer');

  // 14. The arrows. Each held arrow is its own source, like a press.
  const stallX = (await look()).x;
  await down('#walk-right');
  await play(300);
  seen = await look();
  check(seen.walking && seen.x > stallX, 'holding the right arrow button walks towards the water');
  const turnedAt = seen.x;
  await page.keyboard.down('ArrowLeft');
  await play(200);
  seen = await look();
  check(seen.walking && seen.x < turnedAt, 'an arrow key pressed meanwhile turns the cat round');
  const backAt = seen.x;
  await page.keyboard.up('ArrowLeft');
  await play(200);
  seen = await look();
  check(
    seen.walking && seen.x > backAt,
    'letting the key go walks the way of the arrow that is still held',
  );
  await up();
  await play(400);
  seen = await look();
  check(!seen.walking, 'the cat stops when the last arrow comes up');
  const restX = seen.x;
  await play(300);
  check((await look()).x === restX, 'and stays stopped');

  await page.keyboard.down('ArrowRight');
  await play(200);
  check((await look()).walking, 'the right arrow key walks');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await play(500);
  seen = await look();
  check(!seen.walking, 'the window losing the player stops the walk');
  const blurX = seen.x;
  await page.keyboard.up('ArrowRight');
  await play(200);
  check((await look()).x === blurX, 'the late key-up does nothing');

  // Space on a focused arrow button holds it, as a finger does.
  await page.locator('#walk-left').focus();
  await page.keyboard.down('Space');
  await play(200);
  seen = await look();
  check(seen.walking && seen.x < blurX, 'Space on the focused left arrow walks while it is held');
  check(seen.line === 'none', 'and does not press the main button');
  await page.keyboard.up('Space');
  await play(600);
  check(!(await look()).walking, 'letting Space go stops the walk');

  // A click with no press behind it cannot hold, so it walks to the next place.
  await page.waitForTimeout(150);
  await p.walkTo('bucket');
  await page.evaluate(() => document.querySelector('#walk-right').click());
  await p.until({ place: 'edge' }, 3000);
  check(true, 'a click with no press behind it on the right arrow walks to the next place');
  await page.evaluate(() => document.querySelector('#walk-left').click());
  await p.until({ place: 'bucket' }, 3000);
  await page.evaluate(() => document.querySelector('#walk-left').click());
  await p.until({ place: 'stall' }, 3000);
  check(true, 'and on the left arrow, one place at a time');
  await p.walkTo('bucket');
  await page.keyboard.down('ArrowRight');
  await p.until({ place: 'edge' }, 3000);
  await p.click('#go-bucket');
  await play(640);
  await page.keyboard.up('ArrowRight');
  await play(700);
  const atBucket = await look();
  check(atBucket.place === 'bucket', 'a hold that reached the edge cannot cancel a later tap');

  await page.keyboard.down('ArrowLeft');
  await play(400);
  await p.click('#go-edge');
  await play(100);
  await page.keyboard.up('ArrowLeft');
  await play(700);
  seen = await look();
  check(
    seen.walking && seen.x > atBucket.x,
    'a tap turns the cat back past the bucket toward the edge',
  );
  await page.keyboard.down('ArrowLeft');
  await play(200);
  check((await look()).x < seen.x, 'a fresh arrow press can turn the cat around');
  await page.keyboard.up('ArrowLeft');
  await p.walkTo('stall');
  await page.evaluate(() => document.querySelector('#go-edge').click());
  await p.until({ place: 'edge' }, 4000);
  check(
    (await page.locator('#go-edge').getAttribute('aria-current')) === 'true' &&
      (await page.locator('#go-edge-label').textContent()) === 'The cat is at the edge.',
    'a click on a place walks there, and the place says the cat is there',
  );

  // A press that began on Cast keeps to the edge: the walk does not carry it off.
  await page.keyboard.down('ArrowLeft');
  await tap();
  seen = await look();
  check(
    seen.mode === 'go' && seen.line === 'none',
    'a tap on the main button while the cat walks does not cast from the dock',
  );
  await page.keyboard.up('ArrowLeft');
  await p.walkTo('edge');

  // 15. The bobber going under is not enough: with a tiddler at the bait the
  //     strike brings up the tiddler. Then Cast is not ready until the cat
  //     has let it go, a second later.
  await p.rolls(...castDice([['tiddler', 0.9]]));
  await tap();
  await p.until({ line: 'dunk' });
  await play(100);
  await tap();
  seen = await look();
  check(
    seen.mode === 'cast' && seen.line === 'released' && seen.hint === 'Too small! Let it go.',
    'a tap on Hook while a tiddler has the bobber under is no fight: too small',
  );
  check(seen.notReady, 'straight after a tiddler Cast is drawn as not ready');
  await tap();
  check((await look()).line === 'released', 'a tap on Cast while it is not ready does not cast');
  await play(980);
  check((await look()).notReady, '980 ms after the tiddler Cast is still drawn as not ready');
  await pass(40);
  await tap();
  check(
    (await look()).mode === 'cast',
    'a tap on Cast while it is still drawn as not ready does nothing, even after a second',
  );
  await draw();
  check(!(await look()).notReady, 'the next frame draws Cast as ready');

  // A thing drifts out of the circle between two frames: the press that
  // began with it drawn in the circle scares the fish, and snags nothing.
  await p.rolls(...castDice([['thing', 0]]));
  await tap();
  await p.until({ visitor: 'leaf' });
  await play(1780); // the leaf stays 1800 ms
  check((await look()).visitor === 'leaf', 'ten ms before it drifts out the leaf is in the circle');
  await pass(60);
  await tap();
  seen = await look();
  check(
    seen.hint === 'Too soon! It swam off.' && !seen.notReady,
    'a tap just after the leaf drifted out is too soon, and is not a snag',
  );

  // 16. A finger. Chromium takes touch input through its debugging channel.
  const cdp = await context.newCDPSession(page);
  const fingerOn = async (selector) => {
    const box = await page.locator(selector).boundingBox();
    return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
  };
  let finger = await fingerOn('#action');
  const touch = async (type) => {
    await cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchStart' ? [finger] : [],
    });
    // Give the page a moment to take the event in.
    await page.waitForTimeout(40);
  };
  await touch('touchStart');
  await touch('touchEnd');
  check((await look()).mode === 'hook', 'a finger tap casts');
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

  // A finger on an arrow walks while it is down.
  finger = await fingerOn('#walk-left');
  const edgeX = (await look()).x;
  await touch('touchStart');
  await play(300);
  seen = await look();
  check(seen.walking && seen.x < edgeX, 'a finger on the left arrow walks the cat');
  await touch('touchEnd');
  await play(600);
  check(!(await look()).walking, 'lifting the finger stops the walk');
  await touch('touchStart');
  await play(200);
  await touch('touchCancel');
  await play(600);
  check(!(await look()).walking, 'a cancelled touch stops the walk too');

  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await context.close();
}

/** What the scene's moving parts are set to at this moment. */
function motionOf(page) {
  return page.evaluate(() => {
    const scene = document.querySelector('#scene');
    const read = (selector, name) => scene.querySelector(selector)?.getAttribute(name) ?? '';
    return {
      seed: read('#wob feTurbulence', 'seed'),
      movingSeed: read('#wob-m feTurbulence', 'seed'),
      water: read('#water', 'patternTransform'),
      surface: read('[data-move="surface"]', 'transform'),
      cloud: read('[data-move="cloud0"]', 'transform'),
      rays: read('[data-move="rays"]', 'transform'),
      tail: read('[data-layer="cat"] [data-part="tail"]', 'transform'),
      cat: read('[data-layer="cat"]', 'transform'),
    };
  });
}

/** Play for a while and collect each different value the moving parts took. */
async function watchMotion(page, p, ms) {
  const seen = {};
  for (let played = 0; played < ms; played += 40) {
    await p.play(40);
    for (const [name, value] of Object.entries(await motionOf(page))) {
      (seen[name] ??= new Set()).add(value);
    }
  }
  return Object.fromEntries(Object.entries(seen).map(([name, values]) => [name, values.size]));
}

/**
 * Everything in the drawing moves, and all of it follows the game clock, so
 * the hand-driven page shows exactly what each second looks like. Reduced
 * motion keeps the picture alive, but calm.
 */
async function animation(browser, url) {
  console.log('\nAnimation');
  const moving = await openHandDriven(browser, url, {
    viewport: { width: 1024, height: 768 },
    save: { ...SEASONED, basket: { minnow: 2, buttonfish: 0 } },
  });
  let p = player(moving.page, 'animation');
  await p.play(100);

  const first = await moving.page.locator('#scene').screenshot();
  let values = await watchMotion(moving.page, p, 1200);
  const second = await moving.page.locator('#scene').screenshot();
  check(!first.equals(second), 'the picture is not a still: two moments differ');
  check(
    values.seed === 3 && values.movingSeed === 3,
    'the marker line boils through three drawings',
  );
  check(values.water > 5, 'the stripes of the water slide');
  check(values.surface > 3, 'the surface of the water sways');
  check(values.cloud > 5, 'the clouds drift');
  check(values.rays > 5, 'the sun turns');
  check(values.tail > 3, "the cat's tail swishes");
  check(values.cat === 2, 'the cat breathes');
  // The slow things move a dozen times a second, not on every frame.
  check(
    values.water <= 16 && values.cloud <= 16,
    'the slow things move about twelve times a second',
  );
  const driftSteps = values.cloud;

  // The blink: the eyes shut for a moment every few seconds.
  let blinked = false;
  for (let played = 0; played < 4000 && !blinked; played += 50) {
    await p.play(50);
    blinked = (await p.count('[data-layer="cat"] [data-part="blink"]')) === 1;
  }
  check(blinked, 'the cat blinks');

  // The fish in the bucket flop now and then.
  const flops = new Set();
  for (let played = 0; played < 5000; played += 50) {
    await p.play(50);
    flops.add(
      await moving.page
        .locator('[data-layer="bucket"] [data-flop]')
        .first()
        .getAttribute('transform'),
    );
  }
  check(flops.size > 4, 'the fish in the bucket flop');

  // Customers bob as they walk in.
  await p.until({ coming: 1 }, 70_000);
  const bobs = new Set();
  const steps = new Set();
  for (let played = 0; played < 600; played += 30) {
    await p.play(30);
    bobs.add(
      await moving.page
        .locator('[data-customer] [data-role="body"]')
        .last()
        .getAttribute('transform'),
    );
    steps.add(await moving.page.locator('[data-customer]').last().getAttribute('transform'));
  }
  check(steps.size > 10, 'a customer walks up to the stall');
  check(bobs.size > 5, 'with a bob in the step');

  // The cast: the bobber flies out in an arc. A leaf will drift in after it.
  await p.rolls(...castDice([['thing', 0]]));
  await p.tap();
  const flight = new Set();
  for (let played = 0; played < 400; played += 40) {
    flight.add(await moving.page.locator('[data-cast="bobber"]').getAttribute('transform'));
    await p.play(40);
  }
  check(flight.size >= 8, 'the bobber flies out to the water when the line is cast');
  check((await p.look()).line === 'waiting', 'and lands');
  check(
    (await moving.page.locator('[data-layer="cast"]').getAttribute('display')) === 'none',
    'the flying bobber is put away once it has landed',
  );
  await p.until({ visitor: 'leaf' });
  const drift = new Set();
  for (let played = 0; played < 600; played += 30) {
    await p.play(30);
    drift.add(await moving.page.locator('[data-layer="drift"]').getAttribute('transform'));
  }
  check(drift.size > 15, 'a leaf drifts through the circle, riding the water');
  const tailFishing = new Set();
  for (let played = 0; played < 600; played += 80) {
    await p.play(80);
    tailFishing.add((await motionOf(moving.page)).tail);
  }
  check(tailFishing.size > 2, 'the tail keeps moving while the cat fishes');

  // One loop draws everything, and it stops while nobody can see the page.
  check((await p.game('pending')) === 1, 'the page asks for one frame at a time');
  await p.game('hide', true);
  await p.draw();
  check((await p.game('pending')) === 0, 'a hidden page stops asking for frames');
  const hiddenAt = await motionOf(moving.page);
  await p.pass(200);
  await p.draw();
  check(
    JSON.stringify(await motionOf(moving.page)) === JSON.stringify(hiddenAt),
    'and nothing moves while it is hidden',
  );
  await p.game('hide', false);
  check((await p.game('pending')) === 1, 'the loop starts again when the page is shown');
  await p.play(100);
  check(
    (await p.look()).line === 'waiting',
    'the cast is where it was left: hidden time does not count',
  );
  check(
    moving.errors.length === 0,
    `no page errors${moving.errors.length ? `: ${moving.errors.join(' | ')}` : ''}`,
  );
  await moving.context.close();

  // Reduced motion: calmer, but still alive.
  const calm = await openHandDriven(browser, url, {
    viewport: { width: 1024, height: 768 },
    save: { ...SEASONED, basket: { minnow: 2, buttonfish: 0 } },
    reducedMotion: 'reduce',
  });
  p = player(calm.page, 'reduced-motion');
  await p.play(100);
  const calmFirst = await calm.page.locator('#scene').screenshot();
  const swimmer = calm.page.locator('[data-swimmer]').first();
  const startX = await swimmer.evaluate((el) => el.transform.baseVal.getItem(0).matrix.e);
  check(
    (await calm.page.locator('[data-school="buttonfish"][visibility="visible"]').count()) === 0,
    'Buttonfish stay hidden until the Longer Rod',
  );
  values = await watchMotion(calm.page, p, 1200);
  const distance =
    (await swimmer.evaluate((el) => el.transform.baseVal.getItem(0).matrix.e)) - startX;
  check(distance > 0 && distance < 16, 'reduced motion lets a school drift slowly');
  const calmSecond = await calm.page.locator('#scene').screenshot();
  check(
    values.seed === 1 && values.movingSeed === 1,
    'reduced motion: the marker line holds still',
  );
  check(
    values.surface === 1 && values.rays === 1,
    'reduced motion: the water does not sway, the sun does not turn',
  );
  check(values.tail === 1, 'reduced motion: the tail does not swish');
  check(
    values.cloud > 1 && values.water > 1,
    'reduced motion: the clouds and the water still drift',
  );
  check(values.cloud < driftSteps, 'reduced motion: and they drift more slowly');
  check(!calmFirst.equals(calmSecond), 'reduced motion: the picture is still alive');
  let breaths = 1;
  for (let played = 0; played < 6000 && breaths < 2; played += 200) {
    breaths = (await watchMotion(calm.page, p, 200)).cat > 1 ? 2 : breaths;
  }
  check(breaths === 2, 'reduced motion: the cat still breathes');

  // The cat still walks, the customers still come, and a sale still shows,
  // with nothing thrown through the air.
  await p.walkTo('stall');
  check((await p.look()).place === 'stall', 'reduced motion: the cat still walks');
  await p.until({ mode: 'sell', ready: true }, 60_000);
  check(
    (await calm.page
      .locator('[data-customer] [data-role="body"]')
      .first()
      .getAttribute('transform')) === 'translate(0 0) rotate(0)',
    'reduced motion: customers do not bob',
  );
  await p.tap();
  await p.play(150);
  check(
    (await p.look()).pose === 'serve' && (await p.count('[data-flyer]')) === 0,
    'reduced motion: a sale shows on the cat and the customer, and nothing flies',
  );
  await p.walkTo('edge');
  await p.rolls(...castDice([['fish', 0]]));
  await p.tap();
  check(
    (await calm.page.locator('[data-cast="bobber"]').getAttribute('transform'))?.startsWith(
      'translate(492 272)',
    ) ?? false,
    'reduced motion: the bobber is on the water at once',
  );
  await p.until({ visitor: 'fish' });
  await p.play(200);
  const holding = await calm.page.locator('[data-layer="approach"]').getAttribute('transform');
  await p.play(800);
  check(
    (await p.look()).visitor === 'fish' &&
      (await calm.page.locator('[data-layer="approach"]').getAttribute('transform')) === holding,
    'reduced motion: a fish in the circle holds still, it does not circle',
  );
  check(
    calm.errors.length === 0,
    `no page errors${calm.errors.length ? `: ${calm.errors.join(' | ')}` : ''}`,
  );
  const swimmerX = () => swimmer.evaluate((el) => el.transform.baseVal.getItem(0).matrix.e);
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const x = await swimmerX();
    await calm.page.emulateMedia({ reducedMotion });
    await p.play(160);
    const dx = (await swimmerX()) - x;
    check(dx > 0 && dx < 6, `schools keep their place when motion changes to ${reducedMotion}`);
  }
  await calm.context.close();
}

/**
 * The real clock and real frames, with nothing driven by hand: a new player
 * catches a first fish, carries it to the bucket and sells it. The first
 * fight is gentle enough to win by holding the button down, so this does not
 * depend on how fast the script is.
 */
async function onTheRealClock(browser, url) {
  console.log('\nOn the real clock');
  const context = await browser.newContext({ viewport: DESKTOP });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(url);
  await leaveHome(page);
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

  // The page animates by itself.
  const early = await page.locator('#scene').screenshot();
  await page.waitForTimeout(500);
  const later = await page.locator('#scene').screenshot();
  check(!early.equals(later), 'the dock is animated on the real clock');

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
  await showing('#scene', 'data-carrying', 'minnow');
  await page.mouse.up();
  check(true, 'a first fish is landed by holding the button: the first fight is gentle');

  // Tap the bucket to walk there, and put the fish in.
  await page.locator('#go-bucket').click();
  await showing('#scene', 'data-place', 'bucket');
  check((await mode()) === 'stow', 'a tap on the bucket walks the cat to it');
  await action.click();
  await page.waitForFunction(
    () => document.querySelector('#basket .sr-only')?.textContent === 'Bucket: 1 minnow',
  );
  check(true, 'the fish goes in the bucket');

  // Tap the stall, wait for a customer and sell.
  await page.locator('#go-stall').click();
  await showing('#scene', 'data-place', 'stall');
  const waitForSale = () =>
    page.waitForFunction(
      () => {
        const button = document.querySelector('#action');
        return button.dataset.mode === 'sell' && button.getAttribute('aria-disabled') === 'false';
      },
      undefined,
      { timeout: 20_000 },
    );
  await waitForSale();
  check(true, 'a customer comes to the stall by themselves');
  // A real first cast can land a cane as well. Its buyer gets served first.
  const cane = await page.locator('[data-state="waiting"][data-order="cane"]').count();
  if (cane) {
    await action.click();
    check(
      (await page.locator('#coins').textContent()) === '30',
      'the bonus cane sells for 30 coins',
    );
    await waitForSale();
  }
  await action.click();
  const total = cane ? '31' : '1';
  check((await page.locator('#coins').textContent()) === total, 'the minnow sells for 1 coin');
  await page.reload();
  await leaveHome(page);
  check(
    (await page.locator('#coins').textContent()) === total,
    'the coins are saved across a reload',
  );
  check(errors.length === 0, 'no page errors on the real clock');
  await context.close();
}

/**
 * A phone on its side: the smallest kind of screen the game supports. One
 * fish, from the cast to the coins, with a finger's worth of controls.
 */
async function phoneOnItsSide(browser, url) {
  const { width, height } = PHONE_WIDE;
  console.log(`\nA phone on its side, ${width} by ${height}: one fish from cast to coins`);
  const { context, page, errors } = await openHandDriven(browser, url, {
    viewport: PHONE_WIDE,
    hasTouch: true,
    save: SEASONED,
  });
  const p = player(page, 'phone-landscape', { input: 'touch' });
  await p.play(100);
  await fitsTheScreen(page, 'phone on its side');
  await letteringIsReadable(
    page,
    'phone on its side',
    ['SELL', 'near', 'Longer Rod', 'opens this'],
    14,
  );
  await wordsOnWaterHaveHalo(page, 'phone on its side', ['near', 'Longer Rod', 'opens this']);
  check(await page.locator('#rotate').isHidden(), 'a phone on its side is not asked to turn');
  await p.shot('1-first-screen');

  await p.rolls(...castDice([]));
  await p.catchFish({
    keep: true,
    async onPull() {
      await letteringIsReadable(page, 'phone on its side, pulling', ['Let go!', 'near'], 14);
      await p.shot('2-fight-pulling');
    },
  });
  let seen = await p.look();
  check(seen.carrying === 'minnow', 'a fish is hooked, fought and landed');
  await letteringIsReadable(page, 'phone on its side, catch', ['Minnow'], 14);
  await p.down('#walk-left');
  await p.play(1000);
  await p.up();
  await p.until({ place: 'bucket' }, 2000);
  await p.tap();
  await p.play(300);
  check((await p.look()).bucket === 'Bucket: 1 minnow', 'the arrow walks it to the bucket');
  check((await p.sell()) === 1, 'and a customer at the stall buys it');
  await p.play(250);
  await p.shot('3-sold');
  await fitsTheScreen(page, 'phone on its side, at the stall');
  seen = await p.look();
  check(seen.coins === 1, 'the coins are counted');
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await context.close();
}

async function farmFits(page, name) {
  await page.locator('#visit').click();
  await page.waitForSelector('#farm[open]');
  const shown = await page
    .locator('#farm button:not([hidden])')
    .evaluateAll((buttons) => buttons.map((button) => button.id).join(','));
  check(
    await page.locator('#farm').evaluate((farm) => {
      const buttons = [...farm.querySelectorAll('button:not([hidden])')];
      return (
        farm.open &&
        farm.scrollHeight <= farm.clientHeight &&
        farm.scrollWidth <= farm.clientWidth &&
        buttons.map((button) => button.id).join(',') === 'path,yard-pause,upgrade,sleep' &&
        buttons.every((button) => {
          const r = button.getBoundingClientRect();
          return (
            r.width > 0 &&
            r.height > 0 &&
            r.left >= 0 &&
            r.top >= 0 &&
            r.right <= innerWidth &&
            r.bottom <= innerHeight &&
            button.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
          );
        })
      );
    }),
    `${name}: every farm button is visible and reachable without scrolling (${shown})`,
  );
  await leaveHome(page);
}

async function reefAndFocus(browser, url) {
  for (const viewport of [...TARGETS, PHONE_WIDE, PHONE_SMALLEST]) {
    const { page, context } = await openHandDriven(browser, url, {
      viewport,
      deviceScaleFactor: 1,
      save: {
        ...SEASONED,
        hasRod: true,
        hasStall: true,
        ordersFilled: 1,
        best: { minnow: 6, buttonfish: 25 },
        caught: { minnow: 6, buttonfish: 3 },
        basket: { minnow: 2, buttonfish: 1 },
      },
    });
    const p = player(page, 'reef');
    await p.play(18000);
    const label = viewport.width;
    await page.screenshot({ path: join(shots, `reef-${label}.png`) });
    check(
      await page.evaluate(() => {
        const box = (selector) => document.querySelector(selector).getBoundingClientRect();
        const r = box('[data-reef]');
        return (
          r.width > 0 &&
          ['.notes', '#meter', '#action'].every((selector) => {
            const b = box(selector);
            return r.right <= b.left || r.left >= b.right || r.bottom <= b.top;
          })
        );
      }),
      `reef clear of controls at ${label}`,
    );
    await page.focus('#walk-right');
    await page.keyboard.press('Tab');
    check(
      await page.evaluate(
        () =>
          document.activeElement.id === 'reset' &&
          parseFloat(getComputedStyle(document.activeElement).fontSize) >= 14 &&
          getComputedStyle(document.querySelector('.foot')).clipPath === 'none',
      ),
      `visible reset focus at ${label}`,
    );
    await page.keyboard.press('Enter');
    await page.keyboard.press('p');
    check(
      await page.evaluate(
        () => !document.querySelector('#guide').open && document.activeElement.id === 'reset-no',
      ),
      `pause respects reset at ${label}`,
    );
    if (viewport.width === PHONE_SMALLEST.width) {
      const visit = page.locator('#visit');
      const before = await visit.textContent();
      await p.play(2500);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(60);
      await p.play(100);
      check((await visit.textContent()) === before, 'reset stops the fishing clock');
      await p.play(2000);
      check((await visit.textContent()) !== before, 'Escape resumes fishing time');
    }
    await context.close();
  }
}

async function extras(browser, url) {
  console.log('\nEvery screen the game is made for');
  for (const viewport of TARGETS) {
    const name = `${viewport.width}x${viewport.height}`;
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await page.goto(url);
    await leaveHome(page);
    await page.evaluate(() => document.fonts.ready);
    await fitsTheScreen(page, name);
    await letteringIsReadable(page, name, [
      'Walk home',
      'SELL',
      'near',
      'Longer Rod',
      'opens this',
    ]);
    await wordsOnWaterHaveHalo(page, name, ['near', 'Longer Rod', 'opens this']);
    check(await page.locator('#rotate').isHidden(), `${name}: no note asking to turn the screen`);
    await page.screenshot({ path: join(shots, `first-screen-${name}.png`) });
    await farmFits(page, name);
    await context.close();
  }

  console.log('\nThe smallest screen, and a phone held upright');
  const smallest = await browser.newContext({ viewport: PHONE_SMALLEST });
  const smallPage = await smallest.newPage();
  await smallPage.goto(url);
  await leaveHome(smallPage);
  await smallPage.evaluate(() => document.fonts.ready);
  await fitsTheScreen(smallPage, '667x375');
  await letteringIsReadable(
    smallPage,
    '667x375',
    ['Walk home', 'SELL', 'near', 'Longer Rod', 'opens this'],
    14,
  );
  await smallPage.screenshot({ path: join(shots, 'first-screen-667x375.png') });
  for (const viewport of [PHONE_SMALLEST, PHONE_WIDE]) {
    await smallPage.setViewportSize(viewport);
    await farmFits(smallPage, `${viewport.width}x${viewport.height}`);
    await smallPage.locator('#pause').click();
    check(
      await smallPage
        .locator('#guide')
        .evaluate(
          (el) =>
            el.scrollHeight <= el.clientHeight &&
            el.scrollWidth <= el.clientWidth &&
            el.scrollTop === 0,
        ),
      `the full pause guide fits at ${viewport.width}x${viewport.height}`,
    );
    await smallPage.screenshot({ path: join(shots, `guide-${viewport.width}.png`) });
    for (const id of ['resume', 'sound', 'music', 'motion']) {
      await smallPage.keyboard.press('Tab');
      await smallPage.focus('#' + id);
      check(
        await smallPage.evaluate(
          () => getComputedStyle(document.activeElement).outlineWidth === '3px',
        ),
        `visible focus on ${id}`,
      );
    }
    await smallPage.locator('#guide-reset').click();
    check(
      await smallPage.locator('#reset-no:focus').isVisible(),
      'phone reset starts on the safe choice',
    );
    await smallPage.locator('#reset-no').click();
    await smallPage.locator('#pause').click();
    await smallPage.locator('#resume').click();
  }
  await smallest.close();

  // A phone held upright is asked to turn. The game is behind the note and
  // still plays if the player puts the note away.
  const upright = await browser.newContext({ viewport: PHONE_UPRIGHT, hasTouch: true });
  const uprightPage = await upright.newPage();
  const uprightErrors = [];
  uprightPage.on('pageerror', (error) => uprightErrors.push(String(error)));
  await uprightPage.goto(url);
  await leaveHome(uprightPage);
  await uprightPage.evaluate(() => document.fonts.ready);
  check(
    (await uprightPage.locator('#rotate').isVisible()) &&
      (await uprightPage.locator('#rotate-heading').textContent()) === 'Turn sideways to play',
    'a phone held upright shows "Turn sideways to play"',
  );
  check(
    (await uprightPage.locator('#rotate-icon svg').count()) === 1,
    'the note has a drawing of a phone being turned',
  );
  await noSidewaysScroll(uprightPage, 'held upright, nothing scrolls or spills over');
  await uprightPage.screenshot({ path: join(shots, 'phone-upright-turn-sideways.png') });
  await uprightPage.keyboard.press('p');
  check(!(await uprightPage.locator('#guide').isVisible()), 'pause respects the rotation prompt');
  await uprightPage.locator('#rotate-dismiss').click();
  check(await uprightPage.locator('#rotate').isHidden(), '"Play this way" puts the note away');
  check(
    await uprightPage.evaluate(() => document.activeElement?.id === 'action'),
    'and hands the focus to the main button',
  );
  await fitsTheScreen(uprightPage, 'held upright', { thumbs: false });
  await uprightPage.locator('#action').click();
  check(
    (await uprightPage.locator('#action').getAttribute('data-mode')) === 'hook',
    'the game still plays held upright',
  );
  await uprightPage.screenshot({ path: join(shots, 'phone-upright-playing.png') });
  await noSidewaysScroll(uprightPage, 'held upright and playing, nothing scrolls or spills over');
  check(uprightErrors.length === 0, 'no page errors held upright');
  // Turned on its side, the note is gone without being put away.
  await upright.close();
  const turned = await browser.newContext({ viewport: PHONE_UPRIGHT });
  const turnedPage = await turned.newPage();
  await turnedPage.goto(url);
  await leaveHome(turnedPage);
  check(await turnedPage.locator('#rotate').isVisible(), 'the note is there again on a new visit');
  await turnedPage.setViewportSize(PHONE_WIDE);
  check(await turnedPage.locator('#rotate').isHidden(), 'turning the phone puts the note away');
  await turned.close();

  console.log('\nExtras');
  const tablet = await browser.newContext({ viewport: TABLET });
  const page = await tablet.newPage();
  await page.goto(url);
  await leaveHome(page);
  await page.evaluate(() => document.fonts.ready);
  check(
    await page.evaluate(() =>
      [...document.querySelectorAll('.game button')].every(
        (each) => each instanceof HTMLButtonElement && !each.disabled,
      ),
    ),
    'every control is a real button, and none is disabled outright',
  );
  const tabOrder = await page.evaluate(() =>
    [...document.querySelectorAll('.game button:not([hidden])')]
      .filter((each) => each.tabIndex >= 0 && each.getBoundingClientRect().width > 0)
      .map((each) => each.id),
  );
  check(
    [
      'go-stall',
      'walk-home',
      'spot-near',
      'buy-stall',
      'buy-rod',
      'walk-left',
      'walk-right',
      'reset',
      'action',
    ].every((id) => tabOrder.includes(id)),
    'Tab reaches every button',
  );

  const ink = 'rgb(24, 24, 27)';
  const colours = await page.evaluate(() =>
    ['#walk-right', '#buy-stall', '#buy-rod'].map(
      (id) => getComputedStyle(document.querySelector(id)).color,
    ),
  );
  check(
    colours.every((colour) => colour === ink),
    'the words on unavailable buttons stay black',
  );

  // A save written by version 1 of the game: a player who owns the stall and
  // the rod, has one minnow in the basket and is fishing the near spot. It
  // has no personal bests and no fish in the paw.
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
  await leaveHome(page);
  await page.evaluate(() => document.fonts.ready);
  check(
    (await page.locator('#hint').textContent()) === 'Hold Shift or Space for deep!',
    'a save from version 1 loads, and the hint names the deep spot',
  );
  check(
    (await page.locator('#basket .sr-only').textContent()) === 'Bucket: 1 minnow' &&
      (await lettered(page, 'FISH', 'STALL')),
    'the version 1 save keeps its fish, now in the bucket, and its stall',
  );
  check(await page.locator('#bests').isHidden(), 'a version 1 save has no biggest catches yet');
  check(
    (await page.locator('#scene').getAttribute('data-carrying')) === 'none',
    'a version 1 save has nothing in the paw',
  );
  await letteringIsReadable(page, 'stall, rod and a fish', ['FISH', 'STALL', '×1', 'near', 'deep']);
  await wordsOnWaterHaveHalo(page, 'stall, rod and a fish', ['near', 'deep']);
  await fitsTheScreen(page, 'stall, rod and a fish');
  await page.screenshot({ path: join(shots, 'tablet-stall-and-rod.png') });
  /** Tap a point given in scene units. */
  const tapScene = async (x, y) => {
    const box = await page.locator('#scene').boundingBox();
    await page.mouse.click(
      box.x + (x / SCENE.width) * box.width,
      box.y + (y / SCENE.height) * box.height,
    );
  };
  const pressed = (id) => page.locator(id).getAttribute('aria-pressed');
  await tapScene(578, 319);
  check((await pressed('#spot-deep')) === 'true', 'a tap on the word "deep" picks the deep spot');
  await tapScene(492, 304);
  check((await pressed('#spot-near')) === 'true', 'a tap on the word "near" picks the near spot');

  // A tap on a place in the drawing walks the cat there.
  const placed = (place) =>
    page
      .waitForFunction(
        (want) => document.querySelector('#scene')?.getAttribute('data-place') === want,
        place,
        { timeout: 5000 },
      )
      .then(
        () => true,
        () => false,
      );
  await tapScene(142, 180);
  check(await placed('stall'), 'a tap on the stall walks the cat to it');
  await tapScene(291, 208);
  check(await placed('bucket'), 'a tap on the bucket walks the cat to it');
  await tapScene(385, 170);
  check(await placed('edge'), 'a tap on the end of the dock walks the cat back to the edge');

  // Start over asks first, in the middle of the screen.
  await page.locator('#reset').click();
  const asks = await page.locator('#reset-confirm').boundingBox();
  check(
    asks !== null &&
      asks.x >= 0 &&
      asks.y >= 0 &&
      asks.x + asks.width <= TABLET.width &&
      asks.y + asks.height <= TABLET.height,
    'Start over asks first, on the screen',
  );
  await page.locator('#reset-yes').click();
  check(
    await page.evaluate(() => document.activeElement?.id === 'action'),
    'Start over hands the focus to Cast',
  );
  check(await page.locator('#reset').isVisible(), 'Start over is offered again afterwards');
  check(
    await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).onPier, SAVE_KEY),
    'Start over saves the new pier visit',
  );
  check(await lettered(page, 'SELL'), 'and the game is new');
  await page.reload();
  await leaveHome(page);
  check(await lettered(page, 'SELL'), 'the old stall stays gone after reload');
  await tablet.close();

  const calm = await browser.newContext({
    viewport: TABLET,
    reducedMotion: 'reduce',
  });
  // A seasoned player with every roll in the middle: a tiddler comes 2000 ms
  // after the cast and nibbles, and a proper fish bites at 4300 ms.
  await calm.addInitScript(
    ({ save, saveKey }) => {
      Math.random = () => 0.5;
      try {
        window.localStorage.setItem(saveKey, JSON.stringify(save));
      } catch {
        // No storage: the game starts fresh.
      }
    },
    { save: SEASONED, saveKey: SAVE_KEY },
  );
  const calmPage = await calm.newPage();
  await calmPage.goto(url);
  await leaveHome(calmPage);
  await calmPage.locator('#action').click();
  const animationOf = (selector) =>
    calmPage.evaluate((target) => {
      const element = document.querySelector(target);
      return element ? getComputedStyle(element).animationName : 'missing';
    }, selector);
  await calmPage.waitForFunction(
    () => document.querySelector('#scene')?.getAttribute('data-line') === 'waiting',
  );
  check((await animationOf('.bob')) === 'none', 'reduced motion: the bobber does not animate');
  const shadow = () =>
    calmPage.evaluate(() =>
      document.querySelector('[data-layer="approach"]')?.getAttribute('transform'),
    );
  await calmPage.waitForFunction(
    () => document.querySelector('#scene')?.getAttribute('data-visitor') === 'tiddler',
  );
  const early = await shadow();
  await calmPage.waitForTimeout(300);
  const later = await shadow();
  check(
    Boolean(early) && early === later,
    'reduced motion: a tiddler in the circle holds still until it nibbles',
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
      (await calmPage.locator('[data-fight="shout"]').textContent()) === 'Let go!' &&
      (await calmPage.locator('#hint').textContent()) === "It's pulling! Let go!",
    'reduced motion: a pull shows on the button and the hint, and nothing shakes',
  );
  await calmPage.mouse.up();
  await calm.close();

  // The game must play with storage blocked.
  const blocked = await browser.newContext({ viewport: TABLET });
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
  await leaveHome(blockedPage);
  await blockedPage.keyboard.press('p');
  await blockedPage.locator('#guide[open]').waitFor();
  const still = await blockedPage.locator('#scene').innerHTML();
  await blockedPage.keyboard.press('ArrowLeft');
  await blockedPage.locator('#sound').click();
  await blockedPage.locator('#sound[aria-pressed="false"]').waitFor();
  await blockedPage.locator('#motion').click();
  check((await blockedPage.locator('html.calm').count()) === 1, 'calm works with blocked storage');
  await blockedPage.locator('#music').click();
  check(
    (await blockedPage.locator('#music').getAttribute('aria-pressed')) === 'false',
    'music can be muted independently',
  );
  await blockedPage.locator('#sound').click();
  await blockedPage.locator('#sound[aria-pressed="true"]').waitFor();
  check(
    still === (await blockedPage.locator('#scene').innerHTML()),
    'pause freezes the dock while changing sound',
  );
  await blockedPage.locator('#resume').click();
  await blockedPage.locator('#action:focus').waitFor();
  check(
    (await blockedPage.locator('#action').textContent()) === 'Cast',
    'resume returns to the same action',
  );
  await blockedPage.locator('#action').click();
  check(
    (await blockedPage.locator('#action').getAttribute('data-mode')) === 'hook',
    'plays with localStorage blocked',
  );
  check(errors.length === 0, 'no errors with localStorage blocked');
  await blocked.close();
}

async function tightLineAndQueue(browser, url) {
  const save = { ...SEASONED, hasRod: true, spot: 'deep', basket: { minnow: 1, buttonfish: 1 } };
  const { page, context, errors } = await openHandDriven(browser, url, {
    viewport: TABLET,
    save,
    seed: 3,
  });
  const p = player(page, 'handover');
  await p.play(100);
  await p.walkTo('stall');
  await p.until({ waiting: 2 });
  const positions = () =>
    page
      .locator('[data-customer]')
      .evaluateAll((nodes) =>
        Object.fromEntries(
          nodes.map((node) => [node.dataset.order, node.transform.baseVal.getItem(0).matrix.e]),
        ),
      );
  const before = await positions();
  check(before.minnow > before.buttonfish, 'the Buttonfish buyer is second in line');
  await p.tap();
  await p.play(430);
  const after = await positions();
  await p.shot('second-buyer');
  check(
    (await p.look()).coins === 3 &&
      after.minnow === before.minnow &&
      after.buttonfish === before.buttonfish,
    'both buyers keep their places during a handover to the second customer',
  );
  await p.walkTo('edge');
  await p.rolls(0, 0, 0, 0);
  await p.tap();
  await p.play(800);
  await page.keyboard.press('ArrowLeft');
  await p.until({ line: 'biting' });
  check(
    (await p.look()).hint === 'Finish this cast first.',
    'a real bite cannot give itself away by clearing a walk notice',
  );
  await p.rolls(0, 0.999);
  await p.tap();
  await p.down();
  await p.play(1380);
  const tight = await p.look();
  await p.shot('tight-line');
  check(
    !tight.pull &&
      (await page.locator('[data-fight="shout"]').textContent()) === 'Let go!' &&
      tight.tension >= 0.7 &&
      tight.alert === 'Line tight! Let go!' &&
      tight.hint === tight.alert,
    'high tension warns visually and by live alert before a pull',
  );
  await p.up();
  await p.play(15);
  check((await p.look()).alert === 'Line tight! Wait…', 'a tight release waits for slack');
  await p.down();
  const early = await p.look();
  check(
    early.held && early.alert === '' && !early.status.includes('Calm'),
    'pressing again before the line eases is not told all is calm',
  );
  await p.up();
  await p.play(1100);
  check((await p.look()).alert === '', 'the tension alert clears after easing off');
  check(errors.length === 0, 'no errors during handover or tension warning');
  await context.close();
}

async function snappedJump(browser, url) {
  const { page, context, errors } = await openHandDriven(browser, url, {
    viewport: TABLET,
    save: { ...SEASONED, hasRod: true, hasStall: true },
  });
  const p = player(page, 'snapped jump');
  await p.walkTo('edge');
  await p.click('#spot-near');
  await p.rolls(0, 0, 0, 0.8, 0, 0.5);
  await p.castForBite();
  await p.rolls(0.5, 0, 0, 0, 0.5);
  await p.tap();
  // Start reeling late in the first jump so the line breaks at the peak of the next.
  await p.play(1070);
  await p.down();
  await p.until({ line: 'snapped' });
  await p.up();
  check(
    await page.locator('[data-airborne] [data-fish="flying"]').isVisible(),
    'the snapped Flying Fish stays in colour above water',
  );
  await p.play(700);
  check(
    await page.locator('[data-swimming] [data-shadow="flying"]').isVisible(),
    'the same Flying Fish becomes a shadow underwater',
  );
  check(!errors.length, 'no errors on an airborne snap');
  await context.close();
}

async function heldThroughAPull(browser, url) {
  const { page, context, errors } = await openHandDriven(browser, url, { viewport: TABLET });
  const p = player(page, 'held through a pull');
  await p.walkTo('edge');
  await p.tap();
  await p.until({ line: 'biting' });
  await p.tap();
  await p.play(400);
  await p.down();
  await p.until({ pull: true });
  await p.until({ pull: false });
  const calm = await p.look();
  check(
    calm.held && calm.mode === 'reel' && calm.alert === '' && calm.status.includes('Calm. Reel!'),
    'a player who holds right through a pull hears that it is over',
  );
  await p.up();
  check(errors.length === 0, 'no errors when holding through a pull');
  await context.close();
}

async function farmAndCasting(browser, url) {
  const { context, page, errors } = await openHandDriven(browser, url, {
    viewport: TABLET,
    hasTouch: true,
    home: true,
    save: {
      ...SEASONED,
      coins: 0,
      hasRod: true,
      spot: 'deep',
      basket: { minnow: 2, buttonfish: 0 },
    },
  });
  const p = player(page, 'farm', { input: 'touch' });
  await p.play(1400);
  check(
    (await page.locator('#farm').isVisible()) && !(await p.count('.beds button')),
    'wake with no garden',
  );
  check(
    (await p.count('[data-cushion]')) === 1 && !(await p.count('[data-tree]')),
    'start with a cushion and no apple tree',
  );
  await p.shot('home');
  // Holding the right arrow walks the cat off the yard and along the dock.
  await page.keyboard.down('ArrowRight');
  await p.play(600);
  await page.keyboard.up('ArrowRight');
  await p.play(3800);
  check(
    (await p.look()).place === 'edge' && !(await page.locator('#farm').isVisible()),
    'walk right from home to fishing',
  );
  await p.play(100);
  check(
    (await page.locator('#hint').textContent()) === 'Shift or Space · tap near, hold far',
    'keyboard movement on a touch device switches the casting hint',
  );
  await p.click('#spot-deep');
  await p.play(100);
  check(
    (await page.locator('#hint').textContent()) === 'Tap near or deep, then Cast',
    'touch players see how to select a casting spot',
  );
  await page.keyboard.down('Space');
  await p.play(200);
  check(
    (await p.look()).mode === 'cast' && (await p.look()).label === 'Near · release',
    'short Space previews near before casting',
  );
  await page.keyboard.up('Space');
  check(
    (await p.look()).mode === 'hook' &&
      (await page.locator('#spot-near').getAttribute('aria-pressed')) === 'true',
    'short Space casts near even from deep',
  );
  await p.play(650);
  await page.focus('#action');
  await page.keyboard.press('Shift+Tab');
  check(
    (await p.look()).mode === 'hook' && !(await page.locator('#action:focus').count()),
    'Shift+Tab moves focus without striking',
  );
  await page.focus('#action');
  await page.keyboard.press('Space');
  await page.keyboard.down('Space');
  await p.play(560);
  await page.keyboard.down('Space');
  check(
    (await p.look()).label === 'Far · release',
    'a held Space previews far without starting a second cast',
  );
  await page.keyboard.up('Space');
  check(
    (await p.look()).mode === 'hook' &&
      (await page.locator('#spot-deep').getAttribute('aria-pressed')) === 'true',
    'long Space casts far',
  );
  await p.play(500);
  await page.keyboard.press('Space');
  await page.keyboard.down('Space');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.keyboard.up('Space');
  check((await p.look()).mode === 'cast', 'losing focus cancels a cast in progress');
  await p.play(5000);
  for (const key of ['ShiftLeft', 'ShiftRight']) {
    await page.keyboard.down(key);
    await p.play(key === 'ShiftLeft' ? 100 : 700);
    await page.keyboard.up(key);
    check(
      (await p.look()).mode === 'hook' &&
        (await page
          .locator(key === 'ShiftLeft' ? '#spot-near' : '#spot-deep')
          .getAttribute('aria-pressed')) === 'true',
      'cast with ' + key,
    );
    await p.play(500);
    await page.keyboard.press('Space');
  }
  await p.shot('cow');
  await p.click('#pause');
  await p.game('hide', true);
  await p.play(100);
  await p.game('hide', false);
  await p.click('#resume');
  await page.waitForSelector('#action:focus');
  await p.click('#visit');
  await p.until({ place: 'stall' });
  await p.play(50);
  const kitty = page.locator('#home-cat [data-kitty]');
  const doorway = await kitty.getAttribute('transform');
  await p.play(600);
  check(
    (await kitty.getAttribute('transform')) !== doorway &&
      (await page.locator('#farm').evaluate((el) => el.style.filter === '')),
    'after a tab switch while paused the farm brightens and the cat walks out',
  );
  await p.click('#upgrade');
  check((await p.count('[data-cushion]')) === 1, 'the cushion stays until you can pay for a house');
  check(errors.length === 0, 'no errors while casting from home');
  await context.close();
}

async function paidGarden(browser, url) {
  const { context, page, errors } = await openHandDriven(browser, url, {
    viewport: TABLET,
    hasTouch: true,
    home: true,
    save: {
      ...SEASONED,
      coins: 46,
      hasRod: true,
      spot: 'deep',
      basket: { minnow: 2, buttonfish: 0 },
    },
  });
  const p = player(page, 'farm', { input: 'touch' });
  await p.play(1600);
  check((await p.count('[data-barn]')) === 0, 'the cushion starts without a barn');
  await p.click('#upgrade');
  check(
    !(await p.count('[data-barn]')) &&
      !(await p.count('.beds button')) &&
      !(await p.count('[data-cushion]')),
    'buying a house gives no free beds or barn',
  );
  await p.click('#upgrades');
  await p.shot('shop');
  await p.click('[data-buy="garden"]');
  check((await p.count('.beds button')) === 4, 'the first paid row adds four beds');
  await p.click('[data-buy="garden"]');
  await p.click('[data-buy="tree"]');
  await p.click('[data-buy="barn"]');
  check(!(await p.count('[data-chicken]')), 'a new barn is empty');
  for (let i = 1; i <= 3; i++) {
    await p.rolls((i - 1) / 3);
    await p.click('[data-buy="chicken"]');
    check((await p.count('[data-barn] [data-chicken]')) === i, `paid chicken ${i} appears`);
  }
  check(
    (await p.count('[data-buy="chicken"]:focus')) === 1,
    'buying keeps the selected upgrade focused',
  );
  await p.click('#market-back');
  await p.click('#upgrades');
  check(
    (await p.count('[data-buy="chicken"]:focus')) === 1,
    'reopening upgrades restores the last choice',
  );
  await page.keyboard.press('p');
  check(!(await p.count('#guide[open]')), 'pause leaves an open shop in control');
  await p.click('#market-back');
  const henAt = () => page.locator('[data-chicken="0"]').getAttribute('transform');
  const henBefore = await henAt();
  await p.play(800);
  check((await henAt()) !== henBefore, 'the hens potter about the barn');
  let clucked = false;
  for (let i = 0; i < 12 && !clucked; i++) {
    await p.play(500);
    clucked = (await page.locator('[data-cluck][opacity="1"]').count()) > 0;
  }
  check(clucked, 'a hen clucks now and then');
  check((await p.count('.beds button')) === 8, 'the second row expands to eight beds');
  await p.click('.beds button:first-child');
  // The seed button moves on a crop each press: carrot, capsicum, melon.
  await p.click('#seed');
  await p.click('#seed');
  check(
    (await page.locator('#seed').getAttribute('data-seed')) === 'melon',
    'the seed button picks a melon',
  );
  await p.click('.beds button:nth-child(2)');
  await p.click('#sleep');
  check(await page.locator('#path').isVisible(), 'the player needs a sale before sleeping');
  await leaveHome(page);
  check((await p.sell('minnow')) === 1, 'the first sale earns the regular price');
  await page.reload();
  check(await page.locator('#farm[open]').isVisible(), 'empty paws start at home by day');
  await p.click('#sleep');
  await p.play(2000);
  await page.reload();
  await p.play(2000);
  check(
    await page.locator('#farm[data-night=true]').isVisible(),
    'ending early at home survives another reload',
  );
  await p.shot('bedtime');
  await sleepIndoors(page, p);
  await p.play(2000);
  check(
    (await p.count('.beds [data-ready=true]')) === 1,
    'one night ripens a carrot but not a melon',
  );
  check(
    (await p.count('.eggs button')) === 1 &&
      (await page.locator('#sell-egg').textContent()).includes('Eggs · 0'),
    'the first hen lays at dawn, and the egg waits in the barn',
  );
  await p.shot('morning');
  await p.click('.eggs button');
  check(
    !(await p.count('.eggs button')) &&
      (await page.locator('#sell-egg').textContent()).includes('Eggs · 1'),
    'tapping the egg picks it up',
  );
  // The cat steps out of the door. Walk it to the tree and pick with Space.
  await page.keyboard.down('ArrowLeft');
  await p.play(700);
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.press(' ');
  check(
    (await page.locator('#upgrades').textContent()).includes('2 coins'),
    'Space by the tree picks an apple for one coin',
  );
  await p.click('.beds button:first-child');
  check(
    (await page.locator('#upgrades').textContent()).includes('4 coins'),
    'a ripe carrot immediately sells for two coins',
  );
  // Shift and the right arrow run the cat off the yard to the dock.
  await page.keyboard.down('Shift');
  await page.keyboard.down('ArrowRight');
  await p.play(2600);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.up('Shift');
  check(!(await page.locator('#farm').isVisible()), 'running right from the yard reaches the dock');
  check((await p.sell('minnow')) === 1, 'an auto-sold carrot cannot pay twice');
  await p.play(210);
  check(
    (await p.count('[data-flyer]')) >= 2,
    'the first customer of a new day gets a fresh handover animation',
  );
  check(errors.length === 0, 'no errors while farming and casting');
  await context.close();
}

async function surpriseCatches(browser, url, viewport, calm = false) {
  const label = 'surprise-' + viewport.width;
  const { page, context, errors } = await openHandDriven(browser, url, {
    viewport,
    reducedMotion: calm ? 'reduce' : 'no-preference',
    save: SEASONED,
  });
  const p = player(page, label);
  await p.rolls(...castDice([], { seal: 0.99, cane: 0.0199 }));
  await p.catchFish({
    keep: true,
    async onBite() {
      check((await p.count('[data-shadow="seal"]')) > 0, label + ' seal shadow at the bait');
    },
    async onPull() {
      check((await p.count('[data-cane]')) === 0, label + ' cane stays hidden during the fight');
      await p.shot('pull');
    },
  });
  await p.play(250);
  check(
    (await p.look()).carrying === 'seal' &&
      (await p.count('[data-layer="effects"] [data-cane]')) === 1 &&
      (await p.look()).hint.includes('giant candy cane'),
    label + ' the seal and cane land together',
  );
  await letteringIsReadable(page, label, ['Chunky-rabid', 'seal'], calm ? 14 : 16);
  await fitsTheScreen(page, label);
  await p.shot('landed');
  await page.reload();
  await p.until({ waiting: 2 }, 60_000);
  const { queue, carrying } = await p.look();
  check(
    carrying === 'seal' &&
      queue.includes('1 giant candy cane for 30 coins') &&
      queue.includes('1 chunky-rabid seal for 20 coins') &&
      (await p.count('[data-part="wanted"] [data-cane]')) === 1 &&
      (await p.count('[data-part="wanted"] [data-fish="seal"]')) === 1,
    label + ' both orders have pictures and spoken prices after reload',
  );
  await p.shot('orders');
  check(
    (await p.sell()) === 30 && (await p.look()).carrying === 'seal',
    label + ' only the cane sold',
  );
  await p.play(700);
  await p.shot('sold');
  check((await p.sell()) === 20 && (await p.look()).carrying === 'none', label + ' seal sold once');
  check(errors.length === 0, label + ' no page errors');
  await context.close();
}

async function homeBreak(browser, url) {
  const { context, page, errors } = await openHandDriven(browser, url, {
    home: true,
    viewport: PHONE_SMALLEST,
    deviceScaleFactor: 1,
  });
  const p = player(page, 'home-break');
  await p.play(1000);
  await page.keyboard.down('ArrowLeft');
  await p.play(150);
  await page.keyboard.press('p');
  await page.keyboard.up('ArrowLeft');
  await page.waitForSelector('#guide[open]');
  const yard = await page.locator('#land').innerHTML();
  await p.game('hide', true);
  await p.game('hide', false);
  await p.play(4000);
  check(yard === (await page.locator('#land').innerHTML()), 'a tab switch keeps the yard paused');
  await p.click('#motion');
  await p.click('#resume');
  await page.waitForSelector('#farm:focus');
  await p.play(100);
  const cat = '#home-cat [data-kitty]';
  const before = await feet(page, cat);
  await p.play(500);
  check(before.x === (await feet(page, cat)).x, 'resuming releases the held arrow');
  await page.reload();
  await p.play(500);
  await p.click('#yard-pause');
  check((await page.locator('#motion[aria-pressed=true]').count()) === 1, 'calm survives reload');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForSelector('#motion[aria-disabled=true]');
  await p.click('#motion');
  check((await page.locator('html.calm').count()) === 1, 'device motion preference wins');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForSelector('#motion[aria-disabled=false]');
  await p.click('#motion');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#farm:focus');
  check(
    !(await page.locator('html.calm').count()) && !errors.length,
    'normal motion returns without errors',
  );
  await context.close();
}

async function rainyFishing(browser, url) {
  for (const [spot, id, share] of [
    ['near', 'teal', 0.18],
    ['deep', 'royal', 0.13],
    ['deep', 'smiley', 0.15],
  ]) {
    const { page, context, errors } = await openHandDriven(browser, url, {
      viewport: PHONE_SMALLEST,
      home: true,
      save: {
        ...SEASONED,
        v: 6,
        hasRod: true,
        hasStall: true,
        caught: { minnow: 5, buttonfish: 2 },
        farm: {
          day: 3,
          sales: 0,
          pets: ['moon', 'queen', 'whiskerfin', 'comet'],
          carrots: 0,
          melons: 0,
          harvested: 0,
          plots: [{ crop: 'melon', nights: 2 }, ...Array(7).fill(null)],
        },
      },
    });
    const p = player(page, 'rain');
    await p.play(1600);
    if (id === 'teal') {
      const bed = page.locator('.beds button').first();
      check(
        (await bed.textContent()).includes('1 night') &&
          (await bed.getAttribute('aria-label')).includes('Rain'),
        'rain shortens the melon forecast',
      );
      await p.shot('yard');
    }
    await leaveHome(page);
    await p.play(13000);
    await p.click('#spot-' + spot);
    await p.rolls(0, 0, 0, 0.5, share, 0, 0.5);
    await p.catchFish({ keep: true });
    await p.play(240);
    check(
      (await p.look()).carrying === id && (await page.locator('[data-move="shower"]').isVisible()),
      id + ' landed in the rain',
    );
    await p.shot(id);
    check(!errors.length, 'no errors catching ' + id);
    await context.close();
  }
}

async function expandedFishing(browser, url, viewport, calm = false) {
  const label = 'new-' + viewport.width + (calm ? '-calm' : '');
  const { page, context, errors } = await openHandDriven(browser, url, {
    viewport,
    reducedMotion: calm ? 'reduce' : 'no-preference',
    save: {
      ...SEASONED,
      v: 6,
      hasRod: true,
      hasStall: true,
      caught: { minnow: 5, buttonfish: 2 },
      farm: {
        day: 2,
        sales: 0,
        pets: ['moon', 'queen', 'whiskerfin', 'comet'],
        carrots: 0,
        melons: 0,
        harvested: 0,
        plots: Array(8).fill(null),
      },
    },
  });
  const p = player(page, label);
  async function checkCatchLabel(id, words) {
    const when = label + ' ' + id;
    await letteringIsReadable(page, when, words, viewport.width === 667 ? 14 : 16);
    await wordsOnWaterHaveHalo(page, when, ['near', 'deep']);
  }
  await p.play(13000);
  for (const [spot, id, share] of [
    ['near', 'octopus', 0.1],
    ['deep', 'king', 0.24],
  ]) {
    await p.click('#spot-' + spot);
    await p.rolls(0, 0, 0, share, 0.5);
    await p.castForBite();
    check((await p.count('[data-' + id + '-shadow]')) === 1, id + ' casts its own shadow');
    await p.tap();
    await p.fight();
    await p.play(400);
    check(
      (await p.look()).carrying === 'none' &&
        (await page.locator('#scene').textContent()).includes('Legendary'),
      id + ' is a legendary pond resident',
    );
    await checkCatchLabel(id, [
      id === 'king' ? 'King Chompy-fish!' : 'One-toothed Octopus!',
      'Legendary',
    ]);
    await p.shot(id);
  }
  await page.reload();
  await p.play(1600);
  check(
    (await p.count('[data-pet]')) === 6,
    'the two new legends join all four residents from the old save',
  );
  const positions = () =>
    page.locator('[data-pet]').evaluateAll((nodes) =>
      nodes.map((node) => {
        const { a, e } = node.transform.baseVal.consolidate().matrix;
        return { x: e, face: Math.sign(a) * (node.dataset.pet === 'whiskerfin' ? -1 : 1) };
      }),
    );
  await p.shot('pond');
  const before = await positions();
  await p.play(calm ? 9817 : 2417);
  const after = await positions();
  check(
    before.every((pose, i) => pose.face === -after[i].face),
    'every pond resident turns at the end of its swim',
  );
  await p.shot('turn');
  await p.play(60);
  const step = await positions();
  check(
    step.every(
      (pose, i) => Math.sign(pose.x - after[i].x) === pose.face || pose.face !== after[i].face,
    ),
    'all six face their direction of travel',
  );
  await p.click('#feed');
  check(
    (await page.locator('#farm-news').textContent()).includes('gobble it up'),
    'a tap on the pond feeds the fish, as Space does',
  );
  await leaveHome(page);
  for (const [spot, id, share, price] of [
    ['near', 'mousefish', 0.6, 2],
    ['near', 'flying', 0.8, 3],
    ['near', 'parrot', 0.95, 4],
    ['deep', 'eel', 0.6, 3],
    ['deep', 'barracuda', 0.8, 4],
    ['deep', 'angler', 0.95, 5],
  ]) {
    await p.walkTo('edge');
    await p.click('#spot-' + spot);
    await p.rolls(0, 0, 0, 0.5, share, 0, 0.5);
    const marker = page.locator('#meter-marker');
    const resting = await marker.innerHTML();
    await p.catchFish({
      keep: true,
      onBite: async () =>
        check((await marker.innerHTML()) === resting, id + ' stays off the meter until hooked'),
      onHooked: async () =>
        check((await marker.innerHTML()) !== resting, id + ' appears on the meter after hooking'),
    });
    await p.play(240);
    check(
      (await p.look()).carrying === id &&
        (await p.count('[data-part="held-fish"] [data-fish="' + id + '"]')) === 1,
      id + ' is held up after landing',
    );
    if (id === 'mousefish' || id === 'barracuda') {
      const offer = page.locator('[data-layer="follower"]');
      check(
        (await p.look()).status.includes('in the next 20 seconds'),
        label + ' reads out the recast window',
      );
      check(
        (await offer.isVisible()) &&
          (await offer.textContent()).trim() === '' &&
          (await p.count('[data-following]')) === 2,
        label + ' shows two following shadows without another instruction',
      );
      await checkCatchLabel(
        id,
        id === 'mousefish' ? ['Sharp-nose', 'Mousefish'] : ['Striped', 'Barracuda'],
      );
      await p.shot(id + '-label');
    }
    // Orders never change, so a line that came for other fish keeps wanting
    // them. Customers are not saved: after a reload the line starts empty and
    // the first newcomer asks for the rare fish in the paw.
    await page.reload();
    await p.until({ waiting: 1 }, 60_000);
    await p.shot(id);
    check(
      (await p.count('[data-state="waiting"] [data-part="wanted"] [data-fish="' + id + '"]')) === 1,
      id + ' is ordered by picture',
    );
    check((await p.sell()) === price, id + ' sells for ' + price);
  }
  await fitsTheScreen(page, label + ' with six personal bests');
  check(!errors.length, label + ' has no page errors');
  await context.close();
}

async function specialCatches(browser, url) {
  const pair = await openHandDriven(browser, url, {
    viewport: DESKTOP,
    save: {
      ...SEASONED,
      hasStall: true,
      basket: { minnow: 1, buttonfish: 0 },
      carrying: { fish: 'minnow', sizeCm: 6 },
    },
  });
  const p = player(pair.page, 'direct');
  await p.play(18000);
  check(
    (await p.sell('pair')) === 6 &&
      (await p.look()).carrying === 'none' &&
      (await p.look()).bucket === 'Bucket: empty',
    'sell one minnow from the paw and one from the bucket',
  );
  await pair.context.close();
  const royal = await openHandDriven(browser, url, {
    viewport: TABLET,
    save: {
      ...SEASONED,
      v: 5,
      coins: 40,
      hasRod: true,
      spot: 'deep',
      caught: { minnow: 4, buttonfish: 2 },
      best: { minnow: 6, buttonfish: 20 },
      farm: {
        day: 2,
        sales: 0,
        queen: false,
        carrots: 0,
        melons: 0,
        harvested: 0,
        plots: Array(8).fill(null),
      },
    },
  });
  const q = player(royal.page, 'queen');
  await q.play(300);
  check(
    (await q.count('[data-school="buttonfish"][visibility="visible"]')) === 2,
    'the Longer Rod reveals both Buttonfish schools',
  );
  const school = royal.page.locator('[data-swimmer]').first();
  const before = await school.getAttribute('transform');
  await q.play(1000);
  check(
    (await q.count('[data-swimmer]')) >= 20 && before !== (await school.getAttribute('transform')),
    'schools swim before the cast',
  );
  await q.shot('schools');
  await q.castForBite();
  check(
    (await q.count('[data-layer="approach"] [data-queen-shadow]')) === 1,
    'the crowned Queen bites in deep water',
  );
  await q.shot('bite');
  await q.play(200);
  await q.tap();
  await q.play(300);
  check(
    (await q.count('[data-layer="approach"] [data-queen-shadow]')) === 1 &&
      (await q.look()).mode === 'reel',
    'the Queen is on the line before landing',
  );
  await q.shot('fight');
  await q.until({ mode: 'cast' }, 30000);
  await royal.page.reload();
  await q.play(1600);
  check(
    (await q.count('[data-royal] path')) === 0,
    'an escaped Queen leaves the pond empty after reload',
  );
  await q.shot('empty');
  await leaveHome(royal.page);
  await q.castForBite();
  await q.play(200);
  await q.tap();
  await q.fight();
  await q.play(550);
  check(
    (await q.count('[data-legend]')) === 1 && (await q.look()).carrying === 'none',
    'the legendary Queen goes to the pond instead of the stall',
  );
  await q.shot('catch');
  await royal.page.reload();
  await q.play(1500);
  check((await q.count('[data-royal] path')) > 0, 'the Queen lives at home after reload');
  await q.shot('pond');
  check((await q.count('[data-bowl]')) === 1, 'the first Queen fits in the fishbowl');
  await q.click('#upgrades');
  await q.click('[data-buy="pond"]');
  await q.click('#market-back');
  check((await q.count('[data-pond="2"]')) === 1, 'the first pond purchase makes space for two');
  await q.click('#upgrades');
  await q.click('[data-buy="largePond"]');
  await q.click('#market-back');
  check((await q.count('[data-pond="6"]')) === 1, 'the large pond fits six');
  // The cat comes up the path from the dock onto the garden. Walk it across the beds.
  await royal.page.keyboard.down('ArrowLeft');
  await q.play(950);
  await royal.page.keyboard.up('ArrowLeft');
  check(
    await royal.page.locator('[data-kitty]').evaluate((cat) => {
      const overlay = cat.closest('svg');
      const r = cat.getBoundingClientRect();
      overlay.style.pointerEvents = 'all';
      const visible = overlay.contains(
        document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 3),
      );
      overlay.style.pointerEvents = '';
      return visible && getComputedStyle(overlay).pointerEvents === 'none';
    }),
    'the walking cat is drawn in front of the garden without blocking taps',
  );
  await q.shot('walking');
  // A tap on the sign takes the cat down the path to the pier from wherever it stands.
  await leaveHome(royal.page);
  check(
    (await q.look()).place === 'edge' && !(await royal.page.locator('#farm').isVisible()),
    'walk past eight beds and reach the edge',
  );
  await q.castForBite();
  await q.play(200);
  await q.tap();
  await q.fight();
  check((await q.look()).carrying === 'buttonfish', 'the next deep catch is a regular Buttonfish');
  await q.stow();
  await q.walkTo('edge');
  for (const [spot, id, share] of [
    ['deep', 'moon', 0.1],
    ['deep', 'whiskerfin', 0.18],
    ['near', 'comet', 0.04],
  ]) {
    await q.click('#spot-' + spot);
    await q.rolls(0, 0, 0, share, 0.5);
    await q.tap();
    await q.play(1040);
    const layer = royal.page.locator('[data-layer="approach"]');
    const first = await layer.getAttribute('transform');
    check(
      Number(await layer.getAttribute('opacity')) < 0.3,
      'fish glides into view from the school',
    );
    await q.until({ line: 'biting' }, 3000);
    check(
      (await q.count('[data-layer="approach"] [data-' + id + '-shadow]')) === 1 &&
        first !== (await layer.getAttribute('transform')),
      id + ' swims to the bait',
    );
    await q.tap();
    await q.fight();
    await q.play(600);
    await q.shot(id);
  }
  await royal.page.reload();
  await q.play(1800);
  check((await q.count('[data-pet]')) === 4, 'all four caught pets live together after reload');
  await q.shot('pets');
  check(!royal.errors.length && !pair.errors.length, 'special catches have no page errors');
  await royal.context.close();
}
async function walkUnderStars(browser, url) {
  const { context, page, errors } = await openHandDriven(browser, url, {
    viewport: PHONE_SMALLEST,
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  });
  const p = player(page, 'sunset');
  const sun = () =>
    page
      .locator('[data-move="sun"]')
      .evaluate((node) => node.transform.baseVal.getItem(0).matrix.e);
  const saved = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), SAVE_KEY);
  const advance = (ms) =>
    page.evaluate((duration) => {
      for (let left = duration; left > 0; left -= 200) {
        window.game_.pass(Math.min(left, 200));
        window.game_.draw();
      }
    }, ms);
  check(
    (await saved()).onPier && (await sun()) < 320,
    'the day starts on the left with the pier visit saved',
  );
  await advance(90000);
  check(
    (await sun()) === 320 && (await page.locator('[data-move="sun"]').isVisible()),
    'the sun is overhead at noon even in reduced motion',
  );
  await p.shot('noon');
  await p.click('#visit');
  await p.play(900);
  await p.click('#go-edge');
  await p.play(2100);
  check(
    (await p.look()).place === 'edge' && (await saved()).farm.remainingMs === 87000,
    'turning back cancels Farm and charges the walk',
  );
  await advance(57000);
  check(
    (await sun()) > 320 && (await p.look()).status.includes('30 seconds of daylight'),
    'the sun moves right and the last 30 seconds are announced',
  );
  await p.shot('last-30');
  await p.catchFish({
    keep: true,
    onWait: async () => {
      await p.click('#walk-home');
      check(
        (await p.look()).hint === 'Finish this cast first.' &&
          (await page.getAttribute('#visit', 'aria-disabled')) === 'true',
        'neither exit interrupts a cast',
      );
    },
  });
  await advance(30000);
  check(
    (await p.look()).status.includes('Sunset.') && (await saved()).carrying?.fish === 'minnow',
    'sunset is announced and the landed minnow stays in the paw',
  );
  await page.reload();
  await p.play(100);
  await p.shot('night-catch');
  await fitsTheScreen(page, 'night with a catch on a phone');
  check(
    (await p.look()).carrying === 'minnow' && !(await page.locator('#farm').isVisible()),
    'a night reload keeps a landed fish at the pier',
  );
  await p.click('#walk-home');
  await p.play(500);
  const before = (await p.look()).x;
  await p.click('#pause');
  await p.play(3000);
  await p.click('#resume');
  await page.waitForSelector('#action:focus');
  await p.game('hide', true);
  await p.play(3000);
  await p.game('hide', false);
  check(before === (await p.look()).x, 'pausing and hiding freeze the night walk');
  await p.play(2000);
  const home = await saved();
  check(
    !home.onPier &&
      !home.carrying &&
      home.basket.minnow === 1 &&
      (await page.locator('#farm[open]').isVisible()),
    'the sign walks all the way home and stores the fish once',
  );
  await page.reload();
  check(
    (await page.locator('#farm[data-night=true]').isVisible()) &&
      (await saved()).basket.minnow === 1,
    'reloading at night after departure keeps one fish at home',
  );
  check(
    await page.locator('#westont[open]').isVisible(),
    'reloading after the pier restores the path',
  );
  await p.click('[data-station="home"]');
  await p.play(1500);
  await p.click('#sleep');
  await p.play(1800);
  await leaveHome(page);
  await advance(177500);
  await p.tap();
  await p.until({ line: 'biting' }, 2200);
  await p.play(150);
  await p.tap();
  await p.until({ mode: 'home' });
  const lost = await p.look();
  check(
    (await saved()).farm.remainingMs === 0 &&
      lost.hint === 'It got away! Keep reeling.' &&
      lost.status.includes(lost.hint),
    'a fish escaping after sunset still gives visible and spoken feedback',
  );
  await p.shot('night-escape');
  await p.play(2600);
  check(
    (await p.look()).hint === "It's night. Walk home to rest.",
    'the night hint returns after the fight result',
  );
  await page.reload();
  await p.play(700);
  check(
    (await p.look()).place === 'edge' &&
      (await page.locator('[data-night-sky]').isVisible()) &&
      !(await page.locator('#farm').isVisible()),
    'a night reload with empty paws returns to the pier',
  );
  const closed = await p.look();
  check(
    closed.mode === 'home' && closed.label === 'Walk home' && !closed.notReady,
    'after sunset the main button offers the walk home',
  );
  await p.tap();
  await p.play(300);
  check(
    (await p.look()).walking && (await p.look()).hint === 'Walking home\u2026',
    'the main button walks home',
  );
  await p.down('#walk-right');
  await p.play(3000);
  await p.up();
  check(!(await page.locator('#farm').isVisible()), 'an arrow cancels the walk home');
  await p.walkTo('stall');
  check((await p.look()).mode === 'home', 'at the stall the button still offers the walk home');
  await p.click('#walk-home');
  check(await page.locator('#farm[open]').isVisible(), 'the sign at the stall leaves immediately');
  check(errors.length === 0, 'no errors walking under the stars');
  await context.close();
}

async function saveProtection(browser, url) {
  for (const [raw, heading] of [
    ['  {broken 🐟', 'Can’t read'],
    ['{"v":99}', 'newer'],
    [JSON.stringify(SEASONED), null],
  ]) {
    const context = await browser.newContext({ viewport: PHONE_SMALLEST, serviceWorkers: 'block' });
    await context.addInitScript(handDriven, { seed: null, save: null, saveKey: SAVE_KEY });
    await context.addInitScript(
      ({ key, raw, fail }) => {
        if (!sessionStorage.seeded) {
          localStorage.setItem(key, raw);
          sessionStorage.seeded = 'yes';
        }
        const get = Storage.prototype.getItem;
        window.mutations = [];
        if (fail && !sessionStorage.failed) {
          Storage.prototype.getItem = function (k) {
            if (k === key && !sessionStorage.failed) {
              sessionStorage.failed = 'yes';
              throw new Error('transient');
            }
            return get.call(this, k);
          };
        }
        for (const name of ['setItem', 'removeItem']) {
          const original = Storage.prototype[name];
          Storage.prototype[name] = function (k, ...args) {
            if (k === key) window.mutations.push(name);
            return original.call(this, k, ...args);
          };
        }
      },
      { key: SAVE_KEY, raw, fail: !heading },
    );
    const page = await context.newPage();
    await page.goto(url);
    if (heading) {
      await page.keyboard.press('Escape');
      check(
        await page.evaluate(
          (t) =>
            document.querySelector('#save-changed').open &&
            document.querySelector('#save-heading').textContent.includes(t) &&
            document.activeElement.textContent === 'Reload game',
          heading,
        ),
        'rejected save explains recovery and keeps focus',
      );
      for (const viewport of [TABLET, DESKTOP, PHONE_SMALLEST]) {
        await page.setViewportSize(viewport);
        check(
          await page.evaluate(() => {
            const d = document.querySelector('#save-changed');
            return (
              d.scrollHeight <= d.clientHeight &&
              d.scrollWidth <= d.clientWidth &&
              [...d.querySelectorAll('button')].every(
                (btn) => btn.getBoundingClientRect().height >= 44,
              )
            );
          }),
          'recovery fits ' + viewport.width,
        );
      }
      await page.locator('#temporary').click();
    }
    await page.evaluate((key) => {
      window.dispatchEvent(new StorageEvent('storage', { key }));
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    }, SAVE_KEY);
    check(
      (await page.locator('#farm .unsaved').isVisible()) &&
        !(await page.locator('#save-changed').isVisible()),
      'temporary play stays available after storage and pageshow',
    );
    await leaveHome(page);
    for (const viewport of [...TARGETS, PHONE_WIDE, PHONE_SMALLEST]) {
      await page.setViewportSize(viewport);
      await fitsTheScreen(page, 'temporary ' + viewport.width);
    }
    check(
      await page.evaluate(
        ({ key, raw }) => {
          window.game_.play(1200);
          document.querySelector('#reset').click();
          window.dispatchEvent(new PageTransitionEvent('pagehide'));
          const label = document.querySelector('.purse .unsaved');
          return (
            !document.querySelector('#reset-confirm').open &&
            !label.hidden &&
            parseFloat(getComputedStyle(label).fontSize) >= 14 &&
            !window.mutations.length &&
            localStorage.getItem(key) === raw
          );
        },
        { key: SAVE_KEY, raw },
      ),
      'temporary pier, reset and pagehide leave the original untouched',
    );
    await page.reload();
    check(
      await page.evaluate(
        ({ key, raw, heading }) =>
          heading
            ? document.querySelector('#save-changed').open &&
              localStorage.getItem(key) === raw &&
              !window.mutations.length
            : document.querySelector('#farm .unsaved').hidden &&
              JSON.parse(localStorage.getItem(key)).v === 18,
        { key: SAVE_KEY, raw, heading },
      ),
      'reload checks the original again',
    );
    await context.close();
  }

  for (const outcome of ['quota', 'changed', 'cancel', 'success']) {
    const { page, context } = await openHandDriven(browser, url, {
      viewport: TABLET,
      save: { ...SEASONED, coins: 14 },
    });
    await page.locator('#reset').click();
    await page.evaluate(
      ({ key, outcome }) => {
        if (outcome === 'changed') localStorage.removeItem(key);
        window.original = localStorage.getItem(key);
        window.mutations = [];
        for (const name of ['setItem', 'removeItem']) {
          const original = Storage.prototype[name];
          Storage.prototype[name] = function (k, ...args) {
            if (k === key) {
              window.mutations.push(name);
              if (outcome === 'quota') throw new Error('quota');
            }
            return original.call(this, k, ...args);
          };
        }
      },
      { key: SAVE_KEY, outcome },
    );
    await page.locator(outcome === 'cancel' ? '#reset-no' : '#reset-yes').click();
    check(
      await page.evaluate(
        ({ key, outcome }) => {
          const bytes = localStorage.getItem(key);
          const mutations = window.mutations.join();
          if (outcome === 'cancel')
            return !mutations && bytes === window.original && document.activeElement.id === 'reset';
          if (outcome === 'success')
            return (
              mutations === 'setItem' &&
              JSON.parse(bytes).coins === 0 &&
              document.activeElement.id === 'action'
            );
          window.dispatchEvent(new PageTransitionEvent('pagehide'));
          if (
            bytes !== window.original ||
            localStorage.getItem(key) !== bytes ||
            document.querySelector('#coins').textContent !== '14'
          )
            return false;
          if (outcome === 'changed')
            return (
              !window.mutations.length &&
              document.querySelector('#save-changed').open &&
              !document.querySelector('#reset-confirm').open &&
              document.querySelector('#reset-error').hidden
            );
          return (
            window.mutations.join() === 'setItem' &&
            document.querySelector('#reset-confirm').open &&
            !document.querySelector('#reset-error').hidden &&
            document.querySelector('#reset-yes').getAttribute('aria-disabled') === 'true' &&
            document.activeElement.id === 'reset-no'
          );
        },
        { key: SAVE_KEY, outcome },
      ),
      'confirmed reset: ' + outcome,
    );
    await context.close();
  }
}

async function twoTabs(browser, url) {
  const { context, page, errors } = await openHandDriven(browser, url, {
    viewport: PHONE_SMALLEST,
    home: true,
    save: { ...SEASONED, coins: 14 },
  });
  const other = await context.newPage();
  await other.goto(url);
  await other.locator('#upgrade').click();
  await page.locator('#save-changed').waitFor({ state: 'visible', timeout: 5000 });
  await other.close();
  await page.keyboard.press('Escape');
  check(
    await page.locator('#save-changed').isVisible(),
    'a stale tab stops play instead of silently losing progress',
  );
  await page.screenshot({ path: join(shots, 'save-changed.png') });
  await Promise.all([
    page.waitForEvent('load'),
    page.getByRole('button', { name: 'Reload game' }).click(),
  ]);
  await page.locator('#upgrades').click();
  await page.locator('[data-buy="barn"]').click();
  await page.reload();
  check(
    (await page.locator('[data-barn]').isVisible()) &&
      (await page.locator('#upgrades').textContent()).includes('0 coins'),
    'reloading restores the other tab’s house and saves new purchases',
  );
  check(!errors.length, 'no save conflict errors');
  await context.close();
}
async function roomFits(page, selector) {
  return page.locator(selector + ' button:visible').evaluateAll(
    (buttons) =>
      buttons.length > 0 &&
      buttons.every((b) => {
        const r = b.getBoundingClientRect();
        return (
          r.left >= 0 &&
          r.top >= 0 &&
          r.right <= innerWidth &&
          r.bottom <= innerHeight &&
          b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
        );
      }),
  );
}

async function checkRoomSizes(page, selector) {
  const original = page.viewportSize();
  for (const viewport of [...TARGETS, PHONE_WIDE, PHONE_SMALLEST]) {
    await page.setViewportSize(viewport);
    check(
      await roomFits(page, selector),
      selector + ' controls fit at ' + viewport.width + '×' + viewport.height,
    );
  }
  await page.setViewportSize(original);
}

async function dinnerRush(browser, url, viewport) {
  const phone = viewport.width === 667;
  const { context, page, errors } = await openHandDriven(browser, url, {
    viewport,
    offline: phone,
    home: true,
    hasTouch: phone,
    reducedMotion: phone ? 'reduce' : 'no-preference',
    save: {
      ...SEASONED,
      v: 10,
      coins: 100,
      basket: { minnow: 2, buttonfish: 0 },
      farm: {
        house: true,
        housePaid: true,
        owned: ['suit', 'restaurant'],
        upgradeSpend: 60,
        seedSpend: 0,
        chickens: 0,
        eggs: 0,
        layIn: [],
        apples: 0,
        day: 3,
        sales: 1,
        earnings: 0,
        remainingMs: 0,
        plots: [],
        pets: [],
        carrots: 0,
        melons: 0,
        harvested: 0,
        haul: null,
      },
    },
  });
  const label = 'westont-' + viewport.width;
  const p = player(page, label, { input: phone ? 'touch' : 'mouse' });
  const saved = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), SAVE_KEY);
  async function use(id) {
    const selector = `[data-station="${id}"]`;
    await p.click(selector);
    await p.play(2550);
  }
  async function fits() {
    check(await roomFits(page, '#westont'), label + ' controls fit and can be pressed');
  }
  await p.play(1000);
  await p.click('#path');
  await p.play(2600);
  await fits();
  await p.shot('door');
  if (phone) await use('door');
  else {
    await page.keyboard.press('Space');
    await p.play(100);
  }
  await p.shot('ready');
  await use('open');
  check((await saved()).dinner.status === 'open', label + ' opens a 90 second shift');
  await use('desk');
  await fits();
  await p.shot('seated');
  await use('seat-0-0');
  await use('seat-0-1');
  await use('kitchen');
  await p.shot('cooked');
  // Hiding commits the last fraction of a second before the clock stops.
  await p.game('hide', true);
  const plate = await saved();
  await p.play(15000);
  await p.game('hide', false);
  check(
    (await saved()).dinner.remainingMs === plate.dinner.remainingMs,
    label + ' hidden service uses no time',
  );
  await page.reload();
  await p.play(3000);
  check(
    JSON.stringify((await saved()).dinner) === JSON.stringify(plate.dinner),
    label + ' reload restores the plate and freezes time',
  );
  await p.click('#westont [data-break]');
  await p.play(1500);
  await p.click('#resume');
  await page.waitForSelector('#guide', { state: 'hidden' });
  check(
    (await saved()).dinner.remainingMs === plate.dinner.remainingMs,
    label + ' settings keep dinner paused',
  );
  await p.click('[data-close]');
  await use('seat-0-0');
  const first = await saved();
  check(
    first.coins === 110 && first.farm.meals === 1 && first.basket.minnow === 1,
    label + ' pays once for one plate',
  );
  await use('kitchen');
  await use('seat-0-1');
  const sold = await saved();
  check(
    sold.dinner.status === 'soldOut' &&
      sold.coins === 120 &&
      sold.basket.minnow === 0 &&
      sold.farm.meals === 2,
    label + ' sells both identical orders',
  );
  await p.shot('sold-out');
  await p.play(5000);
  check(
    (await saved()).dinner.remainingMs === sold.dinner.remainingMs,
    label + ' sellout waits for closure',
  );
  await use('desk');
  check((await saved()).dinner.completedDay === 3, label + ' closes at the desk');
  await use('exit');
  await use('home');
  await sleepIndoors(page, p);
  await p.play(1500);
  check((await saved()).farm.day === 4, label + ' sleeps after service');
  // Set up a second night with three portions. The staff serve a pair
  // while Bloop cooks and hands a takeaway over at reception.
  await page.evaluate((key) => {
    const save = JSON.parse(localStorage.getItem(key));
    save.farm.remainingMs = 0;
    save.basket.minnow = 3;
    localStorage.setItem(key, JSON.stringify(save));
  }, SAVE_KEY);
  await page.reload();
  await p.play(500);
  await p.click('#path');
  await p.play(3000);
  await use('door');
  await p.click('[data-tool="layout"]');
  const board = page.locator('#westont [data-panel]');
  check(
    await board.evaluate(
      (el) =>
        el.getBoundingClientRect().top >= 0 && el.getBoundingClientRect().bottom <= innerHeight,
    ),
    label + ' floor plan fits',
  );
  await p.shot('layout');
  await p.click('[data-table="0"]');
  await p.click('.layout button:first-child');
  await p.click('.layout button:nth-child(5)');
  await p.click('[data-action*="moomoo"]');
  await p.click('[data-action*="squirlez"]');
  await p.click('[data-close]');
  await page.reload();
  await p.play(100);
  const ready = await saved();
  check(
    ready.dinner.tables.length === 2 &&
      ready.dinner.tables[0].x === 220 &&
      ready.dinner.moomoo &&
      ready.dinner.squirlez &&
      ready.coins === 37,
    label + ' saves both hires and two table positions',
  );
  await use('open');
  await p.play(8100);
  await fits();
  if (phone) await checkRoomSizes(page, '#westont');
  await p.shot('staff');
  for (let i = 0; i < 3; i++) {
    await use('kitchen');
    const shift = (await saved()).dinner;
    if (shift.carrying) {
      check(shift.carrying.id === 3, label + ' Bloop handles the takeaway only');
      check(
        await page.locator('[data-plate] [data-takeaway]').isVisible(),
        label + ' carries a takeaway bag',
      );
      await p.shot('takeaway');
      await use('desk');
    }
    await p.play(3200);
  }
  const end = await saved();
  check(
    end.dinner.status === 'soldOut' && end.farm.meals === 5 && end.coins === 88,
    label + ' two staff meals, soy sauce and one takeaway are each paid once',
  );
  check(!errors.length, label + ' has no browser errors ' + errors.join(' '));
  await context.close();
}

async function eggDinner(browser, url) {
  const { context, page, errors } = await openHandDriven(browser, url, {
    viewport: PHONE_SMALLEST,
    hasTouch: true,
    home: true,
    save: {
      ...SEASONED,
      v: 10,
      farm: {
        house: true,
        housePaid: true,
        owned: ['barn', 'suit', 'restaurant'],
        upgradeSpend: 73,
        seedSpend: 0,
        chickens: 1,
        eggs: 3,
        layIn: [2],
        apples: 0,
        day: 6,
        sales: 1,
        earnings: 0,
        remainingMs: 0,
        plots: [],
        pets: [],
        carrots: 0,
        melons: 0,
        harvested: 0,
        haul: ['kelp', 'prawn', 'scallop', 'kelp'],
      },
      hasStall: true,
    },
  });
  const p = player(page, 'eggs', { input: 'touch' });
  await p.play(1600);
  await p.click('#sell-egg');
  check(
    (await page.locator('#upgrades').textContent()).includes('1 coin'),
    'barn sale pays one coin',
  );
  await p.click('#outing');
  await p.play(2450);
  await p.click('[data-tool="menu"]');
  const board = page.locator('#westont [data-panel]');
  check(
    await board.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight && el.scrollWidth <= el.clientWidth;
    }),
    'eggs and a full bag fit on the Westont menu on a phone',
  );
  check((await board.textContent()).includes('Omelette'), 'one egg can make an omelette');
  await p.shot('menu');
  await p.click('[data-close]');
  await p.click('[data-station="home"]');
  await p.play(1500);
  await page.reload();
  await p.play(1600);
  check(
    (await page.locator('#sell-egg').textContent()).includes('Eggs · 2'),
    'unserved eggs persist through a restaurant visit and reload',
  );
  await p.click('#sell-egg');
  await p.click('#sell-egg');
  check(
    (await page.locator('#sell-egg').getAttribute('aria-disabled')) === 'true',
    'sold eggs cannot be sold twice',
  );
  check(!errors.length, 'no egg service errors');
  await context.close();
}

async function diveAndCook(browser, url) {
  const { context, page, errors } = await openHandDriven(browser, url, {
    viewport: PHONE_SMALLEST,
    hasTouch: true,
    home: true,
    save: {
      ...SEASONED,
      v: 6,
      coins: 60,
      farm: {
        day: 1,
        sales: 1,
        pets: [],
        plots: Array(8).fill(null),
        carrots: 0,
        melons: 0,
        harvested: 0,
      },
    },
  });
  const p = player(page, 'reef', { input: 'touch' });
  async function fits() {
    return page.locator('#reef-trip button:visible').evaluateAll(
      (buttons) =>
        buttons.length > 0 &&
        buttons.every((b) => {
          const r = b.getBoundingClientRect();
          return (
            r.left >= 0 &&
            r.right <= innerWidth &&
            r.top >= 0 &&
            r.bottom <= innerHeight &&
            b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          );
        }),
    );
  }
  await p.play(1600);
  check(!(await page.locator('#outing').isVisible()), 'the house alone does not unlock dives');
  await p.click('#upgrades');
  await p.click('[data-buy="restaurant"]');
  check(
    (await page.locator('#market-news').textContent()).includes('suit first'),
    'the restaurant requires the suit',
  );
  await p.click('[data-buy="suit"]');
  check(
    await page
      .locator('#market')
      .evaluate((el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth),
    'all nine upgrades fit a landscape phone',
  );
  await p.shot('upgrades');
  await p.click('[data-buy="restaurant"]');
  await p.click('#market-back');
  await p.click('#outing');
  check(await fits(), 'trip preview fits a landscape phone');
  await p.shot('plan');
  await p.click('#start-trip');
  async function swim(key, ms) {
    await page.keyboard.down(key);
    await p.play(ms);
    await page.keyboard.up(key);
  }
  await swim('ArrowLeft', 2865);
  await swim('ArrowDown', 615);
  check(
    (await page.textContent('#dive-bag')).includes('0/6'),
    'swimming alone leaves the catch in the reef',
  );
  await page.keyboard.press('Space');
  check((await page.textContent('#dive-bag')).includes('1/6'), 'Space scoops the kelp');
  await p.play(150);
  await p.shot('scoop');
  await page.keyboard.down('ArrowRight');
  await p.play(1000);
  check(await fits(), 'the dive controls fit a landscape phone');
  await p.shot('swim');
  const air = await page.locator('#air').textContent();
  await p.click('#reef-trip [data-break]');
  await page.waitForSelector('#guide[open]');
  await p.play(15000);
  await p.game('hide', true);
  await p.game('hide', false);
  await p.play(15000);
  await p.click('#resume');
  await page.waitForSelector('#net:focus');
  await p.play(10);
  check(
    (await page.locator('#air').textContent()) === air,
    'a paused dive uses no air across a tab switch',
  );
  await p.game('hide', true);
  await p.play(20000);
  await p.game('hide', false);
  await p.play(10);
  check((await page.locator('#air').textContent()) === air, 'a hidden tab uses no air');
  await page.keyboard.up('ArrowRight');
  await swim('ArrowRight', 500);
  await swim('ArrowDown', 1350);
  await p.click('#net');
  await swim('ArrowLeft', 315);
  await swim('ArrowDown', 1395);
  check(
    (await page.textContent('#trip-status')).includes('urchin'),
    'the net reaches the sea urchin',
  );
  await p.click('#net');
  check((await page.textContent('#dive-bag')).includes('3/6'), 'the urchin takes one bag slot');
  await page.locator('#surface').focus();
  await page.keyboard.press('Space');
  await page.locator('#sprint').focus();
  await page.keyboard.press('Space');
  await p.play(2400);
  check(
    (await page.textContent('#farm-news')).includes('urchin +2 coins'),
    'a safe return pays for the urchin',
  );
  await page.reload();
  await p.play(1800);
  check(
    (await page.locator('#outing').getAttribute('aria-disabled')) === 'true',
    'reload preserves the daily dive limit',
  );
  await p.click('#sleep');
  await p.play(2000);
  await p.click('#outing');
  await p.play(2700);
  await p.shot('supper');
  await p.click('[data-station="door"]');
  await p.play(500);
  check(
    (await page.locator('#westont footer').textContent()).toLowerCase().includes('two') ||
      (await page.locator('#westont footer').textContent()).includes('2'),
    'one recipe cannot feed two guests on opening night',
  );
  await p.click('[data-station="home"]');
  await p.play(1500);
  await sleepIndoors(page, p);
  await p.play(1800);
  await p.click('#outing');
  await p.click('#start-trip');
  await p.down('[data-swim="ArrowLeft"]');
  await p.play(4065);
  await p.up();
  await p.down('[data-swim="ArrowDown"]');
  await p.play(3090);
  await p.up();
  await p.click('#net');
  check((await page.textContent('#dive-bag')).includes('1/6'), 'a netted prawn is at risk');
  await p.play(12500);
  check(
    (await page.locator('#farm-news').textContent()).includes('Rescued! You dropped everything.'),
    'tomorrow brings fresh air and rescue loses the entire haul',
  );
  const farm = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).farm, SAVE_KEY);
  check(
    farm.fridge.includes('kelp') && farm.fridge.includes('scallop') && farm.haul.length === 0,
    'the new dive leaves yesterday’s ingredients in the fridge',
  );
  check(errors.length === 0, 'no dive or dinner errors');
  await context.close();
}
async function upgradeCottage(browser, url) {
  const { context, page, errors } = await openHandDriven(browser, url, {
    viewport: PHONE_SMALLEST,
    hasTouch: true,
    save: {
      ...SEASONED,
      v: 4,
      farm: {
        day: 4,
        sales: 6,
        harvested: 5,
        carrots: 0,
        melons: 0,
        plots: [{ crop: 'melon', nights: 0 }, null, null],
      },
    },
  });
  const p = player(page, 'cottage', { input: 'touch' });
  await p.play(2000);
  await p.click('.beds button:first-child');
  await p.play(100);
  check(
    (await p.count('.beds button')) === 8 &&
      (await page.locator('#land').textContent()).includes('FISH'),
    'an existing garden keeps its crops and gains eight beds',
  );
  check((await p.count('[data-barn] [data-chicken]')) === 2, 'existing gardens get both chickens');
  check(
    await page
      .locator('#farm')
      .evaluate((el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth),
    'the upgraded farm fits a landscape phone',
  );
  await p.shot('upgrade');
  check(errors.length === 0, 'no errors upgrading the cottage');
  await context.close();
}

/** A cat with a hundred catches: the bag, the portal and the breeding centre are open. */
async function breedingCentre(browser, url, viewport) {
  const name = `centre-${viewport.width}`;
  const { context, page, errors } = await openHandDriven(browser, url, {
    viewport,
    hasTouch: true,
    home: true,
    save: {
      ...SEASONED,
      v: 12,
      coins: 160,
      dockSpend: 12,
      hasStall: true,
      hasRod: true,
      caught: {
        minnow: 60,
        buttonfish: 40,
        parrot: 2,
        mousefish: 1,
        flying: 1,
        eel: 1,
        barracuda: 1,
        angler: 1,
      },
      basket: { minnow: 1, buttonfish: 0, parrot: 2 },
      farm: {
        house: true,
        housePaid: true,
        chickens: 0,
        eggs: 0,
        laid: 0,
        layIn: [],
        apples: 0,
        seedSpend: 0,
        owned: [],
        upgradeSpend: 6,
        remainingMs: 0,
        earnings: 0,
        haul: null,
        pets: [],
        day: 4,
        sales: 2,
        harvested: 0,
        plots: Array(4).fill(null),
        carrots: 0,
        melons: 0,
        capsicums: 0,
        cucumbers: 0,
        bananas: 0,
        boxes: [
          { broods: [] },
          // A full box with all eight kinds: the most a box panel ever shows.
          {
            broods: [
              'eel',
              'minnow',
              'buttonfish',
              'mousefish',
              'flying',
              'parrot',
              'barracuda',
              'angler',
            ].map((kind) => ({ kind, count: kind === 'eel' ? 3 : 1, births: 0, due: 2 })),
          },
          { broods: [{ kind: 'eel', count: 2, births: 0, due: 1 }] },
        ],
      },
    },
  });
  const p = player(page, name, { input: 'touch' });
  await p.play(1600);
  check(
    (await page.locator('#bag').isVisible()) && (await page.locator('#portal').isVisible()),
    `${name}: a hundred catches bring the bag and the portal to the yard`,
  );
  const seeds = [];
  for (let i = 0; i < 5; i++) {
    seeds.push(await page.locator('#seed').getAttribute('data-seed'));
    await p.click('#seed');
  }
  check(
    seeds.join() === 'carrot,capsicum,melon,cucumber,banana',
    `${name}: the seed button offers all five crops`,
  );
  await p.click('#bag');
  await p.click('#wares button:has-text("Parrotfish")');
  await p.click('#wares button:has-text("Parrotfish")');
  check(
    (await page.locator('#wares button').count()) === 1,
    `${name}: both parrotfish go in the bag, and the minnow is left`,
  );
  await p.click('#market-back');
  await p.click('#portal');
  await p.play(2100);
  await p.play(400);
  check(
    (await page.locator('#farm-title').textContent()) === 'Fish breeding centre' &&
      (await page.locator('.boxes button').first().textContent()).includes('2/10'),
    `${name}: the portal leads to the centre, where both parrotfish share a box`,
  );
  check(
    await page.evaluate(() => {
      const sign = document.querySelector('#land [data-sign] text').getBoundingClientRect();
      return document.querySelector('#produce').getBoundingClientRect().left > sign.right;
    }),
    name + ' coins stay clear of the breeding centre sign',
  );
  await p.shot('centre');
  check(
    await page.locator('#farm').evaluate((farm) =>
      [...farm.querySelectorAll('button:not([hidden])')].every((button) => {
        const r = button.getBoundingClientRect();
        return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
      }),
    ),
    `${name}: every button in the centre is on the screen`,
  );
  await p.click('#buy-box');
  check((await page.locator('.boxes button').count()) === 4, `${name}: another box costs 50 coins`);
  // A full box of all eight kinds still fits its panel on the screen.
  await p.click('.boxes button:nth-child(2)');
  check(
    await page.locator('#market').evaluate((market) => {
      const done = market.querySelector('#market-back').getBoundingClientRect();
      const box = market.getBoundingClientRect();
      return (
        market.scrollHeight <= market.clientHeight &&
        done.bottom <= box.bottom &&
        done.bottom <= innerHeight
      );
    }),
    `${name}: a box with all eight kinds fits its panel`,
  );
  await p.shot('full-box');
  await p.click('#market-back');
  await p.click('.boxes button:first-child');
  check(
    (await page.locator('#wares').textContent()).includes('Baby in 2 nights'),
    `${name}: a pair in a box is due a baby in two nights`,
  );
  await p.click('#market-back');
  await p.click('#home-portal');
  await p.play(2100);
  await p.play(400);
  check(
    (await page.locator('#farm-title').textContent()).includes('Good night'),
    `${name}: the portal home brings the cat back to the yard`,
  );
  await sleepIndoors(page, p);
  await p.play(400);
  // By keyboard: Enter on the portal, and the arrows walk in the centre at once.
  await page.locator('#portal').focus();
  await page.keyboard.press('Enter');
  await p.play(2100);
  await p.play(400);
  const catX = async () =>
    Number(
      /translate\(([\d.]+)/.exec(
        (await page.locator('#home-cat [data-kitty]').getAttribute('transform')) ?? '',
      )?.[1] ?? NaN,
    );
  const arrived = await catX();
  await page.keyboard.down('ArrowUp');
  await p.play(700);
  await page.keyboard.up('ArrowUp');
  check(
    (await page.locator('#farm-title').textContent()) === 'Fish breeding centre' &&
      (await page.evaluate(() => document.activeElement?.id === 'farm')),
    `${name}: Enter on the portal leaves the keyboard with the centre`,
  );
  // Holding an arrow, open a box with Space and let go while the panel is open:
  // the cat must not carry on walking.
  await page.keyboard.down('ArrowRight');
  await page.keyboard.press(' ');
  await page.keyboard.up('ArrowRight');
  const opened = await catX();
  await p.play(1000);
  await p.click('#market-back');
  await p.play(500);
  check(
    Math.abs(arrived - 138) < 20 && Math.abs((await catX()) - opened) < 2,
    `${name}: letting go of an arrow while a box is open stops the cat`,
  );
  check(
    (await page.locator('.boxes button').nth(2).textContent()).includes('3/10'),
    `${name}: the eels that were due have their baby overnight`,
  );
  await p.click('.boxes button:first-child');
  check(
    (await page.locator('#wares').textContent()).includes('Baby in 1 night'),
    `${name}: one night on, the parrotfish baby is due tomorrow`,
  );
  // By keyboard: Space on Take keeps the focus on the redrawn choice.
  await page.locator('#wares button:has-text("Parrotfish")').focus();
  await page.keyboard.press(' ');
  check(
    (await page.locator('#wares').textContent()).includes('Needs a pair') &&
      (await page.evaluate(() => document.activeElement?.closest('#wares') !== null)),
    `${name}: taking a parrotfish by keyboard keeps the focus in the panel`,
  );
  await p.click('#market-back');

  // The walk to the pier crosses the portal without stepping through it.
  await p.click('#home-portal');
  await p.play(2500);
  await enterHouse(page, p);
  await p.click('#back-yard');
  await p.play(2500);
  await p.click('#path');
  await p.play(8000);
  check(
    !(await page.locator('#farm').isVisible()),
    `${name}: the path to the pier passes the portal and reaches the dock`,
  );
  check(!errors.length, `${name}: no errors at the breeding centre`);
  await context.close();
}

/**
 * A mouse click on the dock hands the keyboard back to the main button, and a
 * button reached with the keyboard keeps it.
 */
async function keysAfterClicks(browser, url) {
  console.log('\nSpace after a mouse click');
  const { context, page, errors } = await openHandDriven(browser, url, {
    viewport: DESKTOP,
    save: SEASONED,
  });
  const p = player(page, 'keys after clicks');
  await p.play(500);
  const focused = () => page.evaluate(() => document.activeElement?.id);
  for (const selector of ['#go-edge', '#spot-near']) {
    await p.click(selector);
    check((await focused()) === 'action', `a mouse click on ${selector} leaves Space for Cast`);
  }
  await page.keyboard.press('Space');
  await p.play(100);
  check((await p.look()).line === 'casting', 'Space casts straight after clicking a spot');
  await p.play(40000);
  await page.locator('#spot-near').focus();
  await page.keyboard.press('Enter');
  await p.play(100);
  check(
    (await focused()) === 'spot-near' && (await p.look()).line !== 'casting',
    'a spot reached with the keyboard keeps the focus and does not cast',
  );
  check(!errors.length, 'no errors handing the keyboard back');
  await context.close();
}

/**
 * A walk sign turns up under the finger. A double tap and a mashing thumb must
 * not press it; a tap after a moment's rest does.
 */
async function walkSigns(browser, url) {
  console.log('\nThe walk sign under a busy finger');
  const { context, page, errors } = await openHandDriven(browser, url, {
    viewport: PHONE_WIDE,
    hasTouch: true,
    isMobile: true,
    save: SEASONED,
  });
  const p = player(page, 'walk signs', { input: 'touch' });
  /** A fish in the paw at the bucket, and the button long left alone. */
  async function carryToBucket() {
    await p.walkTo('edge');
    await p.rolls(...castDice([]));
    await p.tap();
    await p.until({ line: 'biting' });
    await p.tap();
    await p.fight();
    await p.walkTo('bucket');
    await p.play(700);
  }
  const atBucket = async () => {
    const seen = await p.look();
    return seen.place === 'bucket' && !seen.walking && seen.carrying === 'none';
  };

  await carryToBucket();
  await p.tap();
  await p.play(100);
  await p.tap();
  await p.play(100);
  let seen = await p.look();
  check(
    (await atBucket()) && seen.mode === 'go' && seen.notReady,
    'a double tap on "Put in bucket" stows the fish and leaves the cat at the bucket',
  );
  for (let i = 0; i < 20; i++) {
    await p.tap();
    await p.play(150);
  }
  check(await atBucket(), 'hammering the sign does not walk');
  await p.play(700);
  seen = await p.look();
  check(!seen.notReady, 'the sign is ready once the finger rests');
  await p.tap();
  await p.play(100);
  check((await p.look()).walking, 'and then a tap walks');

  // The next press lands before any frame has been drawn since the release.
  await carryToBucket();
  await p.down();
  await p.play(700);
  await p.up();
  await p.tap();
  await p.play(100);
  check(await atBucket(), 'a press straight after letting go of a long one does not walk');

  // A second press while the first is still held, however long it has been.
  await carryToBucket();
  await page.keyboard.down('Space');
  await p.play(700);
  await p.tap();
  await p.play(100);
  check(await atBucket(), 'a tap while a key is held on the button does not walk');
  await page.keyboard.up('Space');

  // Assistive technology clicks with no release: the sign must not stay held.
  await carryToBucket();
  await page.locator('#action').evaluate((button) => button.click());
  await p.play(700);
  seen = await p.look();
  check(
    (await atBucket()) && seen.mode === 'go' && !seen.notReady,
    'a click with no press behind it stows, and leaves the sign usable',
  );
  // A press whose pointer capture fails still ends, wherever the finger lifts.
  await carryToBucket();
  await page.locator('#action').evaluate((button) => {
    button.setPointerCapture = () => {
      throw new DOMException('gone', 'NotFoundError');
    };
  });
  const box = await page.locator('#action').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await p.play(100);
  await page.mouse.move(10, 200);
  await page.mouse.up();
  await p.play(700);
  seen = await p.look();
  check(
    (await atBucket()) && seen.mode === 'go' && !seen.notReady,
    'a press released off the button still lets the sign rest and come ready',
  );

  await page.locator('#walk-right').evaluate((button) => {
    button.setPointerCapture = () => {
      throw new DOMException('gone', 'NotFoundError');
    };
  });
  const arrowBox = await page.locator('#walk-right').boundingBox();
  await page.mouse.move(arrowBox.x + arrowBox.width / 2, arrowBox.y + arrowBox.height / 2);
  await page.mouse.down();
  await p.play(80);
  check((await p.look()).walking, 'an uncaptured arrow starts the walk');
  await page.mouse.move(10, 200);
  await page.mouse.up();
  // Releasing within reach walks the last few steps back to the bucket.
  await p.play(100);
  check(await atBucket(), 'lifting outside an uncaptured arrow ends the walk at the bucket');

  // Clicks with no press behind them can also reel a fish all the way in.
  await p.walkTo('edge');
  await p.rolls(...castDice([]));
  await p.tap();
  await p.until({ line: 'biting' });
  await p.tap();
  const click = () => page.locator('#action').evaluate((button) => button.click());
  // Clicks only while there is a fish on: a last click afterwards would hide a stuck one.
  await p.fight({
    hold: click,
    letGo: async () => {
      if ((await p.look()).mode === 'reel') await click();
    },
  });
  await p.play(700);
  seen = await p.look();
  check(
    seen.mode === 'go' && seen.carrying === 'minnow' && !seen.notReady,
    'a fish reeled in by clicks with no press leaves the sign usable',
  );
  check(!errors.length, 'no errors under a busy finger');
  await context.close();
}

/** What the barn shows: its buttons, the news and the rainbow on the wall. */
function barnView(page) {
  return page.evaluate(() => {
    const dialog = document.querySelector('#farm');
    const land = document.querySelector('#land');
    const shown = [...dialog.querySelectorAll('button')].filter((b) => b.checkVisibility());
    return {
      title: document.querySelector('#farm-title').textContent,
      news: document.querySelector('#farm-news').textContent,
      buttons: shown.map((b) => b.id || b.dataset.thing || b.getAttribute('aria-label')),
      things: shown.filter((b) => b.dataset.thing).map((b) => b.dataset.thing),
      rainbow: Number(land.querySelector('[data-rainbow]')?.getAttribute('data-rainbow') ?? -1),
      bands: land.querySelectorAll('[data-rainbow] [data-band]').length,
      face: !!land.querySelector('[data-rainbow-face]'),
      yardRainbow: !!land.querySelector('[data-yard-rainbow]'),
      animals: [...land.querySelectorAll('[data-animal]')].map((a) => a.dataset.animal).sort(),
      poo: land.querySelectorAll('[data-poo]').length,
      focus: document.activeElement?.id ?? '',
    };
  });
}

/** Where a drawing's feet are, from its transform. */
async function feet(page, selector) {
  const transform = await page.locator(selector).getAttribute('transform');
  const [, x, y] = /translate\(([-\d.]+)[ ,]+([-\d.]+)/.exec(transform ?? '') ?? [];
  return { x: Number(x), y: Number(y) };
}

/** Walk the cat at home with the arrow keys, across first and then up or down. */
async function stroll(page, p, x, y) {
  for (const [axis, target, less, more] of [
    ['x', x, 'ArrowLeft', 'ArrowRight'],
    ['y', y, 'ArrowUp', 'ArrowDown'],
  ]) {
    const from = (await feet(page, '#home-cat [data-kitty]'))[axis];
    if (Math.abs(target - from) < 6) continue;
    const key = target < from ? less : more;
    await page.keyboard.down(key);
    for (let i = 0; i < 300; i += 1) {
      await p.play(30);
      const at = (await feet(page, '#home-cat [data-kitty]'))[axis];
      if (target < from ? at <= target + 3 : at >= target - 3) break;
    }
    await page.keyboard.up(key);
    await p.play(30);
  }
}

/** Every button shown at home is on the screen, and its words are 14px or more. */
async function barnFits(page, when) {
  const bad = await page.evaluate(() => {
    const dialog = document.querySelector('#farm');
    const buttons = [...dialog.querySelectorAll('button')]
      .filter((b) => b.checkVisibility())
      .flatMap((b) => {
        const name = b.id || b.dataset.thing || b.getAttribute('aria-label');
        const r = b.getBoundingClientRect();
        const off =
          r.left < -0.5 ||
          r.top < -0.5 ||
          r.right > innerWidth + 0.5 ||
          r.bottom > innerHeight + 0.5;
        const small = b.textContent.trim() && parseFloat(getComputedStyle(b).fontSize) < 14;
        return off || small ? [`${name}${off ? ' off the screen' : ' small'}`] : [];
      });
    const words = [...dialog.querySelectorAll('svg text')]
      .filter((t) => t.checkVisibility() && t.textContent.trim())
      .filter((t) => parseFloat(getComputedStyle(t).fontSize) * t.getScreenCTM().a < 13.9)
      .map((t) => `"${t.textContent}" small`);
    return [...buttons, ...words];
  });
  check(
    bad.length === 0,
    `${when}: every button is on the screen and every word is 14px or more` +
      (bad.length ? ` (${bad.join(', ')})` : ''),
  );
}

/** The farmer's panel, with all six choices and Done on the screen. */
async function animalPanelFits(page, when) {
  check(
    await page.locator('#market').evaluate((market) => {
      const box = market.getBoundingClientRect();
      const buttons = [...market.querySelectorAll('button')];
      return (
        market.open &&
        buttons.length === 7 &&
        market.scrollHeight <= market.clientHeight &&
        market.scrollWidth <= market.clientWidth &&
        buttons.every((b) => {
          const r = b.getBoundingClientRect();
          return (
            r.left >= box.left &&
            r.right <= Math.min(box.right, innerWidth) &&
            r.top >= Math.max(box.top, 0) &&
            r.bottom <= Math.min(box.bottom, innerHeight)
          );
        }) &&
        [...market.querySelectorAll('h2, p, strong, b, #market-back')].every(
          (word) => parseFloat(getComputedStyle(word).fontSize) >= 14,
        )
      );
    }),
    `${when}: the farmer's panel fits, with all six animals and words of 14px or more`,
  );
}

/** Tap the farmer, let the cat walk over, and let the panel settle. */
async function visitFarmer(page, p, settle = 500) {
  await p.click('#farm [data-thing="farmer"]');
  for (let i = 0; i < 100 && !(await page.locator('#market').isVisible()); i += 1) await p.play(50);
  await p.play(settle);
}

/** A finger on one point of the screen, whatever is under it by then. */
async function tapAt(page, { x, y }) {
  await page.touchscreen.tap(x, y);
  await page.waitForTimeout(30);
}

async function centreOf(page, selector) {
  const box = await page.locator(selector).boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Whether a pat shows: the hearts, and the animal's own trick. */
function trickShows(page, id) {
  return page.evaluate((id) => {
    const animal = document.querySelector(`#land [data-animal="${id}"]`);
    const part = (name) => animal.querySelector(`[data-part="${name}"]`);
    const trick = {
      blob: () => !/scale\(1 /.test(animal.getAttribute('transform')),
      pig: () => !part('brow-l').getAttribute('transform').startsWith('translate(0 0) rotate(0 '),
      turtle: () => Number(part('twinkle').getAttribute('opacity')) > 0,
      grump: () => part('lid').getAttribute('opacity') === '1',
    };
    return {
      hearts: document.querySelector('#land [data-hearts]').getAttribute('opacity') === '1',
      trick: trick[id](),
      over: !!document.querySelector(`#home-cat use[href="#barn-${id}"]`),
      heartsOver: !!document.querySelector('#home-cat use[href="#barn-hearts"]'),
      prompt: document.querySelector('#home-cat [data-prompt]').textContent,
    };
  }, id);
}

/**
 * The slips a hurried or heavy-handed player makes in and round the barn.
 * `kept` is a save from the barn, to start each one from.
 */
async function barnSlips(browser, url, viewport, kept) {
  const name = `barn-slips-${viewport.width}`;
  const melon = { crop: 'melon', nights: 2 };
  // What was spent on the barn and its hen.
  const spent = 10 + 3;
  const open = async (more, farm, input = 'touch') => {
    const opened = await openHandDriven(browser, url, {
      viewport,
      hasTouch: input === 'touch',
      home: true,
      save: {
        ...kept,
        ...more,
        farm: {
          ...kept.farm,
          laid: 0,
          sales: 2,
          day: 4,
          insideHouse: false,
          upgradeSpend: spent,
          seedSpend: 0,
          ...farm,
        },
      },
    });
    const p = player(opened.page, name, { input });
    await p.play(1600);
    return { ...opened, p };
  };
  const goIn = async (p) => {
    await p.click('#barn-door');
    await p.play(5000);
  };
  const done = async ({ context, errors }, what) => {
    check(!errors.length, `${name}: no errors ${what} (${errors.join('; ')})`);
    await context.close();
  };
  const farmer = '#farm [data-thing="farmer"]';
  const day = { remainingMs: 60_000, animals: [], poo: 0, plots: [] };
  const coins = (page) => page.locator('#market-title').textContent();

  // A second tap on the farmer, or a key held there, buys nothing.
  let at = await open({ coins: 30 }, day);
  let { page, p } = at;
  await goIn(p);
  const spot = await centreOf(page, farmer);
  await visitFarmer(page, p);
  await p.click('#market-back');
  const cat = await feet(page, '#home-cat [data-kitty]');
  check(
    Math.abs(cat.x - 532) < 4 && Math.abs(cat.y - 262) < 4,
    `${name}: a tap on the farmer leaves the cat beside them (${cat.x}, ${cat.y})`,
  );
  // Closing the panel starts the wait again, so this is a fresh double tap.
  await p.play(500);
  await tapAt(page, spot);
  await p.play(100);
  const under = await page.evaluate(({ x, y }) => {
    const choice = document.elementFromPoint(x, y)?.closest('#wares [data-animal]');
    return choice?.getAttribute('aria-disabled') === 'false';
  }, spot);
  await tapAt(page, spot);
  await p.play(100);
  check(
    under && (await page.locator('#market').isVisible()) && (await coins(page)).includes('30'),
    `${name}: a double tap on the farmer opens the panel and buys nothing`,
  );
  await p.click('#market-back');
  for (const [key, from] of [
    [' ', '#farm'],
    ['Enter', farmer],
  ]) {
    await page.locator(from).focus();
    await page.keyboard.down(key);
    await p.play(600);
    // A key already down sends a repeat.
    await page.keyboard.down(key);
    await page.keyboard.down(key);
    await page.keyboard.up(key);
    await p.play(100);
    check(
      (await page.locator('#market').isVisible()) && (await coins(page)).includes('30'),
      `${name}: holding ${key === ' ' ? 'Space' : key} at the farmer buys nothing`,
    );
    await p.click('#market-back');
  }
  // The keyboard is not a double tap: Enter on a choice buys at once.
  await page.locator('#farm').focus();
  await page.keyboard.press(' ');
  await p.play(50);
  await page.locator('#wares [data-animal="blob"]').focus();
  await page.keyboard.press('Enter');
  await p.play(50);
  check(
    !(await page.locator('#market').isVisible()) &&
      (await page.locator('#produce').textContent()).includes('22'),
    `${name}: a quick Enter on a choice buys it`,
  );
  await done(at, 'at the farmer');

  // Buying with a double tap does not press what was under the panel.
  at = await open({ coins: 30 }, day);
  ({ page, p } = at);
  await goIn(p);
  await visitFarmer(page, p);
  await p.play(1000);
  await tapAt(page, spot);
  await p.play(100);
  const uncovered = await page.evaluate(
    ({ x, y }) =>
      document.elementFromPoint(x, y)?.closest('[data-thing]')?.getAttribute('data-thing'),
    spot,
  );
  await tapAt(page, spot);
  await p.play(2500);
  check(
    uncovered === 'farmer' &&
      !(await page.locator('#market').isVisible()) &&
      (await page.locator('#land [data-animal]').count()) === 1,
    `${name}: a double tap on a choice buys one animal and leaves the panel shut`,
  );
  await done(at, 'buying with a double tap');

  // One coin short, and the grumpy one's name.
  at = await open({ coins: 7 }, day);
  ({ page, p } = at);
  await goIn(p);
  // A choice says why it is unavailable straight away.
  await visitFarmer(page, p, 0);
  await p.click('#wares [data-animal="blob"]');
  const oneShort = await page.locator('#market-news').textContent();
  await p.click('#wares [data-animal="grump"]');
  const forGrumpy = await page.locator('#market-news').textContent();
  check(
    oneShort === 'Earn 1 more coin for the Pink Blob.' &&
      forGrumpy === 'Earn 9 more coins for Grumpy.',
    `${name}: the farmer counts one coin, and says Grumpy (${oneShort} ${forGrumpy})`,
  );
  await done(at, 'short of coins');

  // A double press on the way out does not end the day.
  at = await open({}, day);
  ({ page, p } = at);
  await goIn(p);
  const out = await centreOf(page, '#barn-exit');
  await tapAt(page, out);
  await p.play(100);
  const landsOnSleep = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest('#sleep') !== null,
    out,
  );
  await tapAt(page, out);
  await p.play(200);
  let view = await barnView(page);
  check(
    landsOnSleep && view.title === 'Home · Day 4',
    `${name}: a double press on Back to the yard does not end the day (${view.title})`,
  );
  await done(at, 'pressing twice on the way out');

  // End day calls off a walk to the barn.
  at = await open({}, day);
  ({ page, p } = at);
  await p.click('#barn-door');
  await p.play(30);
  await p.click('#sleep');
  await p.play(5000);
  view = await barnView(page);
  check(
    view.title === 'Good night · Day 4' && view.news.startsWith('2 served'),
    `${name}: ending the day calls off the walk to the barn (${view.title})`,
  );
  await done(at, 'ending the day on the way');

  // So does the dive panel.
  at = await open({}, { ...day, owned: ['barn', 'suit'], upgradeSpend: spent + 24 });
  ({ page, p } = at);
  await p.click('#barn-door');
  await p.play(30);
  await p.click('#outing');
  await p.play(3000);
  await p.click('#cancel-trip');
  await p.play(2000);
  view = await barnView(page);
  check(
    view.title === 'Home · Day 4',
    `${name}: opening the dive panel calls off the walk to the barn (${view.title})`,
  );
  await done(at, 'opening the dive panel on the way');

  // Each poo is its own, and the seed keys are for the yard.
  const grumpy = { ...day, animals: ['grump'], poo: 3 };
  at = await open({}, grumpy);
  ({ page, p } = at);
  await goIn(p);
  const disabled = () =>
    page
      .locator('#farm [data-thing="poo"]')
      .evaluateAll((all) => all.map((one) => one.getAttribute('aria-disabled')).join());
  check(
    (await disabled()) === 'true,true,true',
    `${name}: with nothing growing the poo says it is unavailable (${await disabled()})`,
  );
  await done(at, 'with nothing growing');

  at = await open({ coins: 30 }, { ...grumpy, plots: [melon, null, null, null], seedSpend: 2 });
  ({ page, p } = at);
  const seed = () => page.locator('#seed').getAttribute('data-seed');
  const before = await seed();
  await goIn(p);
  const news = (await barnView(page)).news;
  await page.locator('#farm').focus();
  await page.keyboard.press('s');
  await page.keyboard.press('3');
  await p.play(100);
  check(
    (await barnView(page)).news === news && (await seed()) === before,
    `${name}: the seed keys do nothing in the barn (${(await barnView(page)).news})`,
  );
  check(
    (await disabled()) === 'false,false,false',
    `${name}: with a bed growing the poo is available`,
  );
  await p.click('#farm [data-thing="poo"] >> nth=0');
  await p.play(100);
  const left = await page
    .locator('#land [data-poo]')
    .evaluateAll((all) => all.map((one) => one.getAttribute('data-poo')).join());
  check(left === '1,2', `${name}: tapping a poo removes that one (left ${left})`);
  await done(at, 'scooping');

  // Whatever stands nearer than the cat is drawn over it.
  at = await open({}, { ...day, animals: ['blob', 'penguin'] }, 'mouse');
  ({ page, p } = at);
  await goIn(p);
  await page.locator('#farm').focus();
  await stroll(page, p, 52, 262);
  await stroll(page, p, 160, 262);
  const front = () =>
    page.locator('#home-cat use').evaluateAll((all) =>
      all
        .filter((one) => one.getBoundingClientRect().width > 0)
        .map((one) => one.getAttribute('href'))
        .join(),
    );
  check(
    (await front()).includes('#barn-blob'),
    `${name}: an animal in front of the cat is drawn over it (${await front()})`,
  );
  await p.shot('behind-the-blob');
  await stroll(page, p, 160, 322);
  check(
    !(await front()).includes('#barn-blob'),
    `${name}: and the cat in front of an animal is drawn over that`,
  );
  await stroll(page, p, 160, 300);
  const prompted = await page.locator('#home-cat [data-prompt]').textContent();
  await page.keyboard.press(' ');
  await p.play(300);
  const shown = await trickShows(page, 'blob');
  check(
    prompted.startsWith('Space:') && shown.over && shown.heartsOver && shown.prompt === '',
    `${name}: a pat shows over the cat, and its words make way (${prompted} then "${shown.prompt}")`,
  );
  await done(at, 'round the animals');
}

/** Six animals for the barn, bought from the farmer, with their hen, an egg and a poo. */
async function animalsInTheBarn(browser, url, viewport) {
  const name = `barn-${viewport.width}`;
  const save = ({ coins, chickens = 0, laid = 0, plots = [], remainingMs = 0, caught }) => ({
    ...SEASONED,
    v: 12,
    coins,
    dockSpend: 12,
    hasStall: true,
    hasRod: true,
    caught: caught ?? SEASONED.caught,
    farm: {
      house: true,
      housePaid: true,
      chickens,
      eggs: 0,
      laid,
      layIn: Array(chickens).fill(3),
      apples: 0,
      seedSpend: 0,
      owned: ['barn'],
      upgradeSpend: 10 + chickens * 3 + (plots.length ? 6 : 0),
      remainingMs,
      earnings: 0,
      haul: null,
      pets: [],
      day: 4,
      sales: 2,
      harvested: 0,
      plots,
      carrots: 0,
      melons: 0,
      capsicums: 0,
      cucumbers: 0,
      bananas: 0,
      boxes: [{ broods: [] }],
    },
  });
  const animal = (id) => `#farm [data-thing="${id}"]`;
  const offer = (id) => `#wares [data-animal="${id}"]`;
  const marketNews = () => page.locator('#market-news').textContent();

  // Just enough for the first animal.
  let { context, page, errors } = await openHandDriven(browser, url, {
    viewport,
    hasTouch: true,
    home: true,
    save: save({ coins: 8, remainingMs: 60_000 }),
  });
  let p = player(page, name, { input: 'touch' });
  await p.play(1600);
  await p.click('#barn-door');
  await p.play(4000);
  let view = await barnView(page);
  check(
    view.title === 'The barn' && view.focus === 'farm',
    `${name}: a tap on the barn walks the cat in, and the barn has the keyboard`,
  );
  check(
    view.rainbow === 0 && view.bands === 0 && !view.face && view.animals.length === 0,
    `${name}: an empty barn has only the outline of a rainbow`,
  );
  check(
    view.buttons.slice().sort().join() === 'barn-exit,farmer,mat,yard-pause',
    `${name}: only Pause and the barn's own buttons show in the barn (${view.buttons.join(', ')})`,
  );
  await barnFits(page, `${name}, empty barn`);
  await p.shot('empty');
  await visitFarmer(page, p);
  check(
    (await page.locator('#market-title').textContent()) === 'Animals · 8 coins',
    `${name}: a tap on the farmer opens the animals for sale`,
  );
  await animalPanelFits(page, name);
  await p.shot('panel');
  await p.click(offer('turtle'));
  check(
    (await marketNews()) === 'Earn 12 more coins for the Gem Turtle.' &&
      (await page.locator(offer('turtle')).getAttribute('aria-disabled')) === 'true',
    `${name}: the farmer says how many more coins the turtle needs`,
  );
  await p.click(offer('blob'));
  await p.play(100);
  const climbing = await feet(page, '#land [data-animal="blob"]');
  await p.shot('arriving');
  await p.play(700);
  const halfway = await feet(page, '#land [data-animal="blob"]');
  await p.play(1500);
  const home = await feet(page, '#land [data-animal="blob"]');
  check(
    !(await page.locator('#market').isVisible()) &&
      climbing.x > 480 &&
      halfway.x < climbing.x - 60 &&
      halfway.x > home.x + 60 &&
      Math.abs(home.x - 160) <= 16,
    `${name}: the Pink Blob climbs out by the car and walks to its place (${climbing.x}, ${halfway.x}, ${home.x})`,
  );
  view = await barnView(page);
  check(
    (await page.locator('#produce').textContent()).startsWith('0 ') &&
      view.rainbow === 1 &&
      view.bands === 1 &&
      view.face,
    `${name}: the exact price buys it, and the rainbow gets one band and a face`,
  );
  await p.shot('one-band');
  await visitFarmer(page, p);
  await p.click(offer('pig'));
  check(
    (await marketNews()) === 'Earn 10 more coins for the Pig.',
    `${name}: with no coins left the farmer refuses the pig`,
  );
  await p.click(offer('blob'));
  check(
    (await marketNews()) === 'The Pink Blob already lives here.',
    `${name}: an animal at home is not sold twice`,
  );
  await p.click('#market-back');
  const stood = await feet(page, '#home-cat [data-kitty]');
  const told = (await barnView(page)).news;
  await page.keyboard.press('Escape');
  await p.play(500);
  const stands = await feet(page, '#home-cat [data-kitty]');
  view = await barnView(page);
  check(
    (await page.locator('#farm').isVisible()) &&
      view.title === 'The barn' &&
      view.news === told &&
      stands.x === stood.x &&
      stands.y === stood.y,
    `${name}: Escape in the barn leaves the cat where it is in the barn`,
  );
  await p.click('#barn-exit');
  await p.play(4000);
  view = await barnView(page);
  const front = await feet(page, '#home-cat [data-kitty]');
  check(
    view.title !== 'The barn' &&
      Math.abs(front.x - 468) < 4 &&
      Math.abs(front.y - 204) < 4 &&
      view.things.length === 0 &&
      !view.buttons.includes('barn-exit') &&
      view.buttons.includes('barn-door') &&
      !view.yardRainbow,
    `${name}: Back to the yard brings the cat out in front of the barn`,
  );
  check(!errors.length, `${name}: no errors buying the first animal (${errors.join('; ')})`);
  await context.close();

  // Enough for all six and a carrot, at night, with an egg on the barn floor.
  ({ context, page, errors } = await openHandDriven(browser, url, {
    viewport,
    hasTouch: true,
    home: true,
    save: save({
      coins: 81,
      chickens: 1,
      laid: 1,
      plots: Array(4).fill(null),
      // A hundred catches, so the centre is open too.
      caught: { minnow: 60, buttonfish: 40 },
    }),
  }));
  p = player(page, name, { input: 'touch' });
  await p.play(1600);
  check(
    await page.evaluate(() => {
      const door = document.querySelector('#barn-door').getBoundingClientRect();
      const eggs = [...document.querySelectorAll('#farm .eggs button, #sell-egg')].filter((b) =>
        b.checkVisibility(),
      );
      return (
        eggs.length > 0 &&
        eggs.every((egg) => {
          const r = egg.getBoundingClientRect();
          return (
            Math.min(r.right, door.right) - Math.max(r.left, door.left) <= 1 ||
            Math.min(r.bottom, door.bottom) - Math.max(r.top, door.top) <= 1
          );
        })
      );
    }),
    `${name}: the way into the barn covers no egg button`,
  );
  await page.locator('#farm').focus();
  await stroll(page, p, 468, 204);
  await page.keyboard.press(' ');
  await p.play(200);
  view = await barnView(page);
  check(
    view.title !== 'The barn' && view.news.startsWith('Picked up an egg!'),
    `${name}: an egg on the floor wins Space at the barn (${view.news})`,
  );
  await page.keyboard.press(' ');
  await p.play(200);
  check(
    (await barnView(page)).title === 'The barn',
    `${name}: by keyboard, walking to the barn and pressing Space goes in`,
  );
  await page.keyboard.press(' ');
  await p.play(200);
  check((await barnView(page)).title !== 'The barn', `${name}: Space on the mat goes out`);
  await p.click('#barn-door');
  await p.play(1000);
  await stroll(page, p, 52, 228);
  await stroll(page, p, 488, 228);
  await page.keyboard.press(' ');
  await p.play(100);
  check(await page.locator('#market').isVisible(), `${name}: Space by the farmer opens the panel`);
  await p.play(500);
  const ids = ['blob', 'pig', 'penguin', 'lobster', 'grump', 'turtle'];
  for (const [i, id] of ids.entries()) {
    if (i) await visitFarmer(page, p);
    await p.click(offer(id));
    await p.play(1700);
  }
  view = await barnView(page);
  check(
    view.animals.join() === ids.slice().sort().join() &&
      view.rainbow === 6 &&
      view.bands === 6 &&
      !view.face &&
      view.news.includes('the rainbow is finished'),
    `${name}: six animals finish the rainbow, without the face, and the news cheers`,
  );
  check((await page.locator('#land [data-chicken]').count()) === 1, `${name}: the hen is in too`);
  check(
    !view.buttons.some((id) => ['buy-box', 'home-portal', 'bag', 'portal', 'sleep'].includes(id)),
    `${name}: no yard or centre button shows in the barn (${view.buttons.join(', ')})`,
  );
  await barnFits(page, `${name}, six animals`);
  await p.shot('six');

  // Pats: one by keyboard, the rest by tap.
  await stroll(page, p, 52, 300);
  await stroll(page, p, 160, 300);
  await page.keyboard.press(' ');
  await p.play(300);
  check(
    (await barnView(page)).news.startsWith('Boing!'),
    `${name}: Space beside the Pink Blob pats it`,
  );
  let pat = await trickShows(page, 'blob');
  check(pat.hearts && pat.trick, `${name}: the hearts float and the Pink Blob squashes`);
  for (const [id, says] of [
    ['pig', 'The Pig waggles'],
    ['turtle', 'Twinkle!'],
    ['grump', 'Grumpy gives you'],
  ]) {
    await p.click(animal(id));
    await p.play(300);
    check((await barnView(page)).news.startsWith(says), `${name}: a tap pats the ${id}`);
    pat = await trickShows(page, id);
    check(pat.hearts && pat.trick, `${name}: the hearts float and the ${id} does its trick`);
    await p.shot(`pat-${id}`);
    await p.play(1300);
    check(!(await trickShows(page, id)).hearts, `${name}: the ${id}'s hearts go again`);
  }

  // Out, and to bed: the grumpy one leaves a poo overnight.
  await p.click(animal('mat'));
  await p.play(5000);
  view = await barnView(page);
  check(
    view.title !== 'The barn' && view.things.length === 0 && !view.yardRainbow,
    `${name}: a tap on the mat goes out, and there is no rainbow in the yard at night`,
  );
  await sleepIndoors(page, p);
  await p.play(400);
  view = await barnView(page);
  check(view.yardRainbow, `${name}: by day a rainbow stands behind the barn`);
  await barnFits(page, `${name}, yard with the rainbow`);
  await p.shot('yard-rainbow');
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await p.play(1600);
  check((await barnView(page)).yardRainbow, `${name}: the rainbow is still there after a reload`);
  await p.click('#barn-door');
  await p.play(5000);
  view = await barnView(page);
  check(
    view.animals.length === 6 && view.bands === 6 && view.poo === 1 && view.things.includes('poo'),
    `${name}: after a night and a reload there are six animals and one poo`,
  );
  await p.shot('poo');
  await p.click(`${animal('poo')}:visible`);
  await p.play(100);
  view = await barnView(page);
  check(
    view.news === 'Plant something first, then scoop it onto the garden.' && view.poo === 1,
    `${name}: with nothing growing the poo stays`,
  );
  await p.click('#barn-exit');
  await p.play(5000);
  await p.click('.beds button:first-child');
  await p.play(100);
  await p.click('#barn-door');
  await p.play(5000);
  await p.click(`${animal('poo')}:visible`);
  await p.play(100);
  view = await barnView(page);
  check(
    view.news === 'Scooped onto bed 1! Your carrot is ready to pick.' &&
      view.poo === 0 &&
      !view.things.includes('poo') &&
      view.focus === 'farm',
    `${name}: the scooped poo ripens the carrot, and the keyboard stays in the barn (${view.news})`,
  );
  await p.shot('scooped');
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await p.play(1600);
  check(
    (await page.locator('.beds button:first-child').getAttribute('data-ready')) === 'true',
    `${name}: the ripe carrot survives a reload`,
  );
  await p.click('#barn-door');
  await p.play(5000);
  view = await barnView(page);
  check(
    view.animals.length === 6 && view.poo === 0,
    `${name}: the animals and the clean floor survive a reload`,
  );
  await p.click('#barn-exit');
  await p.play(5000);

  const kept = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key)), SAVE_KEY);

  // The centre has none of the barn's buttons.
  await p.click('#portal');
  await p.play(5000);
  view = await barnView(page);
  check(
    view.title === 'Fish breeding centre' &&
      view.things.length === 0 &&
      !view.buttons.includes('barn-exit') &&
      !view.buttons.includes('barn-door'),
    `${name}: no barn button shows in the breeding centre`,
  );
  check(!errors.length, `${name}: no errors in the barn (${errors.join('; ')})`);
  await context.close();
  await barnSlips(browser, url, viewport, kept);
}

async function enterHouse(page, p) {
  await p.click('#front-door');
  await p.play(2100);
  await p.play(50);
  if (await page.locator('#meeting').isVisible()) {
    await page.locator('#kitten-name').fill('Pe');
    await page.keyboard.type('pper');
    check(!(await p.count('#guide[open]')), 'typing p in the kitten name keeps the form open');
    await page.keyboard.press('Enter');
  }
  await p.play(50);
}

async function sleepIndoors(page, p) {
  await enterHouse(page, p);
  await p.click('#room-bed');
  await p.play(2100);
}

async function kittenGames(browser, url, viewport) {
  const label = 'kitten-' + viewport.width;
  const { page, context, errors } = await openHandDriven(browser, url, {
    home: true,
    viewport,
    offline: viewport === PHONE_SMALLEST,
    hasTouch: true,
    reducedMotion: viewport === TABLET ? 'reduce' : 'no-preference',
    save: { ...SEASONED, coins: 4, hasRod: true, caught: { minnow: 2, buttonfish: 1 } },
  });
  const p = player(page, label, { input: 'touch' });
  await p.play(500);
  await p.click('#upgrade');
  await enterHouse(page, p);
  const hearts = async (n) => (await page.textContent('#friendship')) === 'Pepper · ♥ ' + n;
  const fits = () => roomFits(page, '#house');
  check((await hearts(0)) && (await fits()), label + ' names the kitten and fits room controls');
  if (viewport === PHONE_SMALLEST) await checkRoomSizes(page, '#house');
  await p.shot('house');
  await p.click('#house [data-break]');
  await page.waitForSelector('#guide[open]');
  await p.click('#resume');
  await page.waitForSelector('#guide', { state: 'hidden' });
  await p.click('#mirror');
  await p.play(2000);
  await p.click('#wardrobe');
  check(
    (await page.textContent('#house-news')).includes('Abyssal Coil'),
    label + ' mirror explains missing coil',
  );
  await p.click('#cuddle');
  await p.play(2100);
  check(
    (await hearts(0)) && (await page.locator('#wardrobe').isHidden()),
    label + ' a cuddle is free and leaves the mirror',
  );
  for (let round = 0; round < 2; round++) {
    await p.click('#drawers');
    await p.play(2100);
    check(
      (await fits()) && (await page.getAttribute('#wand', 'aria-disabled')) === 'true',
      label + ' toy choices fit and wand waits for meals',
    );
    await p.click('#yarn');
    await p.play(20);
    if (!round) await p.shot('dodge');
    for (const i of [2, 1, 0]) await p.click('[data-tile="' + i + '"]');
    await p.play(50);
    check(
      (await hearts(1)) && (await page.getAttribute('[data-kitten]', 'data-pose')) === 'yarn',
      label + ' roll over on completion, one daily heart',
    );
    if (!round) {
      await page.reload();
      await p.play(100);
      check(
        (await page.locator('#house[open]').isVisible()) && (await hearts(1)),
        label + ' reload restores room and kitten',
      );
    }
  }
  await p.click('#drawers');
  await p.play(2100);
  await p.click('#plush');
  await p.click('[data-tile="1"]');
  check(await hearts(1), label + ' an unmarked tile earns no heart');
  await p.click('[data-star=true]');
  await p.play(550);
  check(await hearts(2), label + ' saved Buttonfish unlocks fetch');
  check(
    (await p.count('[data-toy-art] path')) > 0 === (viewport !== TABLET),
    label + ' only full motion throws the plush',
  );
  await p.play(600);
  await page.evaluate((key) => {
    const save = JSON.parse(localStorage.getItem(key));
    Object.assign(save.farm, { day: 6, remainingMs: 0, meals: 10 });
    save.farm.kitten.hearts = 9;
    save.basket.minnow = 1;
    localStorage.setItem(key, JSON.stringify(save));
  }, SAVE_KEY);
  await page.reload();
  await p.play(100);
  await p.click('#drawers');
  await p.play(2100);
  await p.click('#wand');
  await p.play(400);
  await p.game('hide', true);
  await p.play(12000);
  await p.game('hide', false);
  await p.play(20);
  await p.click('#pounce');
  check(await hearts(9), label + ' hidden time does not advance the wand');
  await p.play(500);
  await p.click('#pounce');
  check(
    (await hearts(10)) && (await page.getAttribute('[data-kitten]', 'data-pose')) === 'wand',
    label + ' tenth meal opens wand and a timed pounce earns shoulder ride',
  );
  const beforeDinner = await page.evaluate((key) => {
    const original = localStorage.getItem(key);
    const hungry = JSON.parse(original);
    hungry.basket.minnow = 0;
    localStorage.setItem(key, JSON.stringify(hungry));
    return original;
  }, SAVE_KEY);
  await page.reload();
  await p.play(100);
  check(
    (await page.getAttribute('[data-kitten]', 'data-pose')) === 'sad' &&
      (await page.getAttribute('#feed-kitty', 'aria-disabled')) === 'true',
    label + ' empty bucket leaves the kitten sad',
  );
  await p.shot('hungry');
  await p.click('#room-bed');
  await p.play(2100);
  check(
    (await page.locator('#house').isHidden()) &&
      (await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)).farm.kitten.hearts === 5,
        SAVE_KEY,
      )),
    label + ' hunger skips snuggles and costs five hearts',
  );
  await page.evaluate(([key, save]) => localStorage.setItem(key, save), [SAVE_KEY, beforeDinner]);
  await page.reload();
  await p.play(100);
  await p.click('#feed-kitty');
  await p.play(1100);
  check(
    (await page.getAttribute('#feed-kitty', 'aria-disabled')) === 'true',
    label + ' feeds one fish',
  );
  await p.click('#room-bed');
  await p.play(2100);
  await p.play(100);
  await p.shot('snuggles');
  check(
    (await page.getAttribute('[data-kitten]', 'data-pose')) === 'snuggle',
    label + ' ten hearts gives bedtime snuggles',
  );
  await p.click('#room-bed');
  await p.play(2100);
  await p.play(1000);
  await page.keyboard.press('Space');
  await p.play(100);
  check(
    (await page.locator('#house[open]').isVisible()) &&
      (await page.evaluate(() => document.activeElement.id === 'house')),
    label + ' Space at the door returns focus to the house',
  );
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
  });
  await p.click('#drawers');
  await p.play(2100);
  await p.click('#plush');
  await p.click('[data-star=true]');
  await p.play(1200);
  await p.shot('high-five');
  check(
    (await hearts(11)) && (await page.getAttribute('[data-kitten]', 'data-pose')) === 'plush',
    label + ' dawn refreshes fetch and high five with storage writes blocked',
  );
  check(!errors.length, label + ' no errors ' + errors.join(', '));
  await context.close();
}

async function deepSea(browser, url) {
  const { context, page, errors } = await openHandDriven(browser, url, {
    viewport: PHONE_SMALLEST,
    save: { ...SEASONED, coins: 307 },
  });
  const p = player(page, 'deep-sea');
  check(await page.locator('#sea-rod').isHidden(), 'the Longer Rod comes first');
  await p.click('#buy-rod');
  check(
    !(await page.locator('#sea-rod').getAttribute('aria-pressed')),
    'upgrade is a purchase before ownership',
  );
  await p.shot('upgrade');
  await p.play(100);
  await p.click('#sea-rod');
  check((await p.look()).coins === 4, 'the Abyssal Coil upgrade costs 300 coins');
  await p.click('#sea-rod');
  check(
    (await page.getAttribute('#sea-rod', 'aria-disabled')) === 'true' &&
      !(await page.textContent('#spot-near-label')).includes('scuba'),
    'the coil no longer takes the cat to sea by itself',
  );
  // The scuba gear goes on at home, by day; the walk back to the pier dives.
  await p.click('#visit');
  await p.until({ place: 'stall' });
  await p.play(400);
  await p.click('#upgrade');
  await enterHouse(page, p);
  check(await page.locator('#wardrobe').isHidden(), 'no global scuba shortcut');
  await page.keyboard.press('ArrowRight');
  await p.play(2000);
  await page.keyboard.press('Space');
  await p.play(200);
  check(
    (await page.getAttribute('#wardrobe', 'aria-pressed')) === 'true' &&
      (await page.locator('#house [data-part="mask"]').count()) === 1,
    'Space at the mirror puts on scuba gear',
  );
  await p.click('#wardrobe');
  check(
    (await page.getAttribute('#wardrobe', 'aria-pressed')) === 'false',
    'Wardrobe takes the gear off',
  );
  await p.click('#wardrobe');
  await p.play(100);
  await p.shot('scuba-at-home');
  await p.click('#back-yard');
  await p.play(2100);
  // Escape starts the walk to the pier; a second Escape, which the browser
  // always lets close the dialog, still lands the cat on the dock.
  await page.keyboard.press('Escape');
  await p.play(30);
  await page.keyboard.press('Escape');
  // Starting at the house door takes longer than starting by the path.
  await p.play(3000);
  check(
    !(await page.locator('#farm').isVisible()) && (await p.look()).label.includes('Cast'),
    'a second Escape at home goes on to the pier, ready to cast',
  );
  check(
    (await page.getAttribute('#spot-near', 'aria-disabled')) === 'true' &&
      (await page.textContent('#spot-near-label')).includes('scuba'),
    'in scuba gear the cat fishes only The Deep Sea',
  );
  await fitsTheScreen(page, 'Deep Sea');
  await p.shot('striped-rod');
  for (const [id, share, price] of [
    ['jelly', 0, 6],
    ['squid', 0.6, 8],
    ['catty', 0.5, 10],
    ['chomper', 0.95, 12],
  ]) {
    await p.walkTo('edge');
    await p.rolls(0, 0, 0, share, 0.5);
    await p.catchFish({
      keep: true,
      onWait: id === 'jelly' ? () => p.shot('waiting') : undefined,
      onHooked: id === 'jelly' ? () => p.shot('fight') : undefined,
    });
    await p.play(240);
    check((await p.look()).carrying === id, 'landed ' + id);
    await p.shot(id);
    await page.reload();
    await p.until({ waiting: 1 }, 60000);
    check((await p.sell()) === price, 'sold ' + id);
  }
  check(
    (await page.textContent('#spot-near-label')).includes('scuba') && !errors.length,
    'the scuba gear stays on, back to The Deep Sea',
  );
  await context.close();
}

/**
 * The game installs as an app: a manifest with icons that load, the tags a
 * shared link needs, and a service worker that lets it play offline after
 * the first visit.
 */
async function installable(browser, url) {
  const context = await browser.newContext({ viewport: TABLET });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(url);
  const head = await page.evaluate(() => {
    const meta = (key) =>
      document.querySelector(`meta[property="${key}"], meta[name="${key}"]`)?.content ?? '';
    return {
      manifest: document.querySelector('link[rel="manifest"]')?.href ?? '',
      canonical: document.querySelector('link[rel="canonical"]')?.href ?? '',
      appleIcon: document.querySelector('link[rel="apple-touch-icon"]')?.href ?? '',
      description: meta('description'),
      ogTitle: meta('og:title'),
      ogImage: meta('og:image'),
      twitter: meta('twitter:card'),
      jsonLd: JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent),
    };
  });
  check(
    head.canonical === 'https://fishy.seankoji.com/' &&
      head.description.length > 50 &&
      head.ogTitle &&
      head.ogImage === 'https://fishy.seankoji.com/social.png' &&
      head.twitter === 'summary_large_image' &&
      head.jsonLd['@type'] === 'VideoGame',
    'search and social tags describe the game',
  );
  const manifest = await (await page.request.get(head.manifest)).json();
  check(
    manifest.name === 'Fishy' &&
      manifest.start_url === '/' &&
      manifest.display === 'fullscreen' &&
      manifest.icons.some((each) => each.sizes === '512x512' && each.purpose === 'maskable') &&
      manifest.icons.some((each) => each.sizes === '192x192'),
    'the manifest names the game, opens it full screen and has the icons an install needs',
  );
  const files = [
    ...manifest.icons.map((each) => each.src),
    ...manifest.screenshots.map((each) => each.src),
    new URL(head.appleIcon).pathname,
    '/social.png',
    '/robots.txt',
    '/sitemap.xml',
  ];
  const missing = [];
  for (const file of files)
    if (!(await page.request.get(new URL(file, url).href)).ok()) missing.push(file);
  check(
    missing.length === 0,
    `every icon and image in the tags loads${missing.length ? ': ' + missing : ''}`,
  );
  const ready = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return registration.active?.scriptURL ?? '';
  });
  check(ready.endsWith('/sw.js'), 'a service worker installs');
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector('#farm[open]');
  check(
    (await page.locator('#scene [data-layer="cat"]').count()) === 1 && !errors.length,
    'offline, the installed game still loads and plays',
  );
  await context.setOffline(false);
  await context.close();
}

/**
 * Google's tag is asked for on the live site's address and nowhere else, and
 * the game plays with it blocked. The live address is answered from the local
 * build and everything else is refused, so nothing leaves this machine.
 */
async function analytics(browser, url) {
  console.log('\nAnalytics, with Google blocked');
  for (const [site, expected] of [
    ['https://fishy.seankoji.com/', 1],
    [url, 0],
  ]) {
    const context = await browser.newContext({ viewport: TABLET, serviceWorkers: 'block' });
    const asked = [];
    await context.route('**/*', async (route) => {
      const target = new URL(route.request().url());
      if (target.origin !== new URL(site).origin) {
        asked.push(target.href);
        return route.abort();
      }
      const response = await context.request.fetch(new URL(target.pathname, url).href);
      return route.fulfill({ response });
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(site);
    await leaveHome(page);
    await page.getByRole('button', { name: 'Cast', exact: true }).click({ timeout: 15000 });
    await page.getByRole('button', { name: 'Hook!' }).waitFor();
    const tags = asked.filter(
      (each) => each === 'https://www.googletagmanager.com/gtag/js?id=G-CPGFRHX5XH',
    );
    check(
      tags.length === expected && asked.length === expected && !errors.length,
      `${new URL(site).hostname} asks for the tag ${expected} time(s) and the game still casts`,
    );
    await context.close();
  }
}

await mkdir(shots, { recursive: true });
const server = await serve();
const address = server.address();
const url = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/`;
const browser = await chromium.launch({
  executablePath: process.env.FISHY_CHROMIUM || undefined,
});

try {
  await homeBreak(browser, url);
  await rainyFishing(browser, url);
  await surpriseCatches(browser, url, TABLET);
  await surpriseCatches(browser, url, PHONE_SMALLEST, true);
  await installable(browser, url);
  await analytics(browser, url);
  await walkUnderStars(browser, url);
  await kittenGames(browser, url, PHONE_SMALLEST);
  await kittenGames(browser, url, TABLET);
  await deepSea(browser, url);
  await breedingCentre(browser, url, DESKTOP);
  await breedingCentre(browser, url, PHONE_SMALLEST);
  await keysAfterClicks(browser, url);
  await walkSigns(browser, url);
  await animalsInTheBarn(browser, url, DESKTOP);
  await animalsInTheBarn(browser, url, PHONE_SMALLEST);
  await expandedFishing(browser, url, DESKTOP);
  await expandedFishing(browser, url, { width: 667, height: 375 }, true);
  await reefAndFocus(browser, url);
  await saveProtection(browser, url);
  await twoTabs(browser, url);
  await dinnerRush(browser, url, PHONE_SMALLEST);
  await dinnerRush(browser, url, DESKTOP);
  await eggDinner(browser, url);
  await diveAndCook(browser, url);
  await specialCatches(browser, url);
  await upgradeCottage(browser, url);
  await farmAndCasting(browser, url);
  await paidGarden(browser, url);
  await tightLineAndQueue(browser, url);
  await heldThroughAPull(browser, url);
  await snappedJump(browser, url);
  // The two purchase routes: by mouse on the desktop, by finger on the tablet.
  await stallFirst(browser, url, DESKTOP, 'desktop', {}, 'mouse');
  await rodFirst(browser, url, DESKTOP, 'desktop', {}, 'mouse');
  await stallFirst(browser, url, TABLET, 'tablet', { hasTouch: true }, 'touch');
  await rodFirst(browser, url, TABLET, 'tablet', { hasTouch: true }, 'touch');
  // The whole loop: by keyboard on the desktop, by finger on the tablet.
  await theWholeLoop(browser, url, 'desktop-loop', DESKTOP, {}, 'keys');
  await theWholeLoop(browser, url, 'tablet-loop', TABLET, { hasTouch: true }, 'touch');
  await phoneOnItsSide(browser, url);
  await boundaries(browser, url);
  await animation(browser, url);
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
