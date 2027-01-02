import '@fontsource/gochi-hand/latin-400.css';
import './styles.css';
import './reef.css';
import './farm.css';
import { startAnalytics } from './analytics';
import { setupMotion, reducedMotion } from './ui/motion';
import { createFarm } from './ui/farm';
import { petNames, DAY_MS, sideDish, crops, capacity } from './game/farm';
import { CUSTOMER_NAMES } from './ui/art';

import { createGameClock } from './game/clock';
import { allClear, hintFor, NIGHT_HINT, type Hint } from './game/hints';
import {
  PLACE_X,
  takesSide,
  purchaseCost,
  buy,
  buySeaRod,
  inScuba,
  SEA_ROD_COST,
  canBuy,
  catX,
  initialState,
  isSpotOpen,
  owns,
  press,
  release,
  rollCrowd,
  selectSpot,
  standingAt,
  startShift,
  timeLeft,
  followerAt,
  FOLLOW_MS,
  tick,
  setRunning,
  cancelDeparture,
  walkHome,
  walkEnd,
  walkStart,
  walkTo,
  type GameState,
  type PlaceId,
  type PurchaseId,
  type ShownAction,
  type SpotId,
} from './game/rules';
import { SAVE_KEY, openSave, toSave, type StorageLike } from './game/save';
import { createApp } from './ui/app';
import { createSound } from './ui/sound';
import { reef, reefNews } from './game/reef';
import { FISH_NAME, countCoins, describeBasket, describeOrder, waterNews } from './ui/view';

/** How long a notice ("Finish this cast first.") stays in place of the hint. */
const NOTICE_MS = 2200;

function findStorage(): StorageLike | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

setupMotion(document.querySelector<HTMLButtonElement>('#motion')!);
const sound = createSound(
  document.querySelector<HTMLButtonElement>('#sound')!,
  document.querySelector<HTMLButtonElement>('#music')!,
);
const goal = document.querySelector<HTMLElement>('#reef-goal')!;
const clock = createGameClock(() => performance.now());

/**
 * Roll the next customers. `tick` reads these rolls and never rolls its own,
 * so the dice are thrown here: when a game starts and after the player acts.
 */
function withCrowd(next: GameState): GameState {
  return rollCrowd(next, Math.random);
}

const session = openSave(findStorage(), clock.now());
const { loaded } = session;
let state: GameState = withCrowd(loaded ?? initialState(clock.now()));
let saved = JSON.stringify(toSave(state));
function showUnsaved() {
  for (const label of document.querySelectorAll<HTMLElement>('.unsaved')) label.hidden = false;
  const reset = document.querySelector<HTMLButtonElement>('#reset')!;
  reset.setAttribute('aria-disabled', 'true');
  reset.setAttribute('aria-label', 'Start over unavailable while not saving');
}
const changed = document.querySelector<HTMLDialogElement>('#save-changed')!;
changed.addEventListener('cancel', (event) => event.preventDefault());
changed.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') event.preventDefault();
});
changed.querySelector('button')!.onclick = () => window.location.reload();
// Keep a stale tab from overwriting newer progress or continuing without saving.
function saveChanged() {
  if (changed.open || session.current()) return;
  if (session.status !== 'changed') {
    showUnsaved();
    return;
  }
  resetDialog.close();
  changed.showModal();
  clock.pause();
  yardClock.pause();
  sound.pause(true);
}
window.addEventListener('storage', (event) => {
  if (event.key === SAVE_KEY || event.key === null) saveChanged();
});
window.addEventListener('pageshow', saveChanged);
function persist(snapshot: string): boolean {
  if (session.status !== 'loaded' && session.status !== 'empty') return false;
  if (!session.write(snapshot)) {
    saveChanged();
    return false;
  }
  saved = snapshot;
  return true;
}
let notice: { text: string; until: number } | null = null;

// Screen reader news. What happened is collected in `news` and read out with
// the next hint, in one message, so nothing is said twice.
let news: string[] = [];
// Hybrid devices keep their primary pointer even after the player switches inputs.
let touch = matchMedia('(pointer: coarse)').matches;
document.addEventListener(
  'pointerdown',
  (event) => {
    touch = event.pointerType === 'touch' || event.pointerType === 'pen';
  },
  true,
);
document.addEventListener(
  'keydown',
  (event) => {
    if (
      !event.repeat &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      [
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'Shift',
        ' ',
        'Enter',
        'Tab',
        'p',
        'P',
      ].includes(event.key)
    )
      touch = false;
  },
  true,
);
let spoken: Hint = hintFor(state, clock.now(), touch);

/** Why the cat cannot walk just now, said once per try. */
function cannotWalk(): boolean {
  if (tick(state, clock.now()).phase.kind === 'idle') return false;
  say('Finish this cast first.');
  return true;
}

const PLACES: readonly PlaceId[] = ['stall', 'bucket', 'edge'];

const app = createApp(document, {
  now: clock.now,
  action(shown: ShownAction) {
    commit(press(state, shown, clock.now(), Math.random));
    state = withCrowd(state);
    if ((shown.kind === 'cast' || shown.kind === 'sell') && !state.farm.remainingMs)
      say(NIGHT_HINT);
  },
  release() {
    commit(release(state, clock.now()));
  },
  explainBlockedWalk: cannotWalk,
  walk(direction, run, fresh) {
    if (!state.onPier) return;
    const now = clock.now();
    if (direction === null) return commit(walkEnd(state, now));
    if (cannotWalk()) return;
    commit(walkStart(state, direction, now, run, fresh));
  },
  run(on) {
    commit(setRunning(state, on, clock.now()));
  },
  stride(direction) {
    if (cannotWalk()) return;
    const now = clock.now();
    const from = catX(tick(state, now), now);
    // The next place that way, or the last one if the cat is already past it.
    const ahead = PLACES.filter((place) =>
      direction < 0 ? PLACE_X[place] < from - 0.5 : PLACE_X[place] > from + 0.5,
    );
    const next = direction < 0 ? ahead[ahead.length - 1] : ahead[0];
    if (next) commit(walkTo(state, next, now));
    else if (direction < 0 && from === PLACE_X.stall) commit(walkHome(state, now));
  },
  go(place: PlaceId) {
    const now = clock.now();
    if (standingAt(tick(state, now)) === place) return;
    if (cannotWalk()) return;
    commit(walkTo(state, place, now));
  },
  buy(item: PurchaseId) {
    commit(cancelDeparture(state, clock.now()));
    if (owns(state, item)) return;
    if (!canBuy(state, item)) {
      const short = purchaseCost(state) - state.coins;
      return say(`Save ${short} more ${short === 1 ? 'coin' : 'coins'} first.`);
    }
    commit(buy(state, item), () => {
      news.push(
        item === 'stall'
          ? 'You bought the Fish Stall. More customers will come, and some want 2 minnows for 6 coins.'
          : 'You bought the Longer Rod. The deep spot is open.',
      );
    });
    state = withCrowd(state);
  },
  seaRod() {
    commit(cancelDeparture(state, clock.now()));
    if (!state.hasRod) return say('Buy the Longer Rod before upgrading to the Abyssal Coil.');
    if (state.seaRod)
      return say(
        inScuba(state)
          ? 'Walk to the pier to fish The Deep Sea.'
          : 'Put on your scuba gear at the house mirror, then walk to the pier.',
      );
    if (state.coins < SEA_ROD_COST)
      return say(`Save ${SEA_ROD_COST - state.coins} more coins for the Abyssal Coil.`);
    commit(buySeaRod(state), () => {
      news.push(
        'Your Abyssal Coil unlocks The Deep Sea! Put on your scuba gear at the house mirror, then walk to the pier.',
      );
    });
    state = withCrowd(state);
  },
  spot(id: SpotId) {
    commit(cancelDeparture(state, clock.now()));
    if (inScuba(state)) return say('Take off your scuba gear at the house mirror first.');
    if (!isSpotOpen(state, id)) return say('The Longer Rod opens the deep spot.');
    const now = clock.now();
    const current = tick(state, now);
    if (current.phase.kind !== 'idle') {
      commit(current);
      if (current.spot !== id) say('Finish this cast first.');
      return;
    }
    commit(selectSpot(current, id, now), (next) => {
      if (next.spot === id)
        news.push(
          id === 'ocean'
            ? 'The Deep Sea chosen.'
            : id === 'deep'
              ? 'Deep spot chosen.'
              : 'Near spot chosen.',
        );
    });
  },
  pauseFor,
  reset() {
    const fresh = startShift(withCrowd(initialState(clock.now())), clock.now());
    if (!persist(JSON.stringify(toSave(fresh)))) return false;
    notice = null;
    commit(fresh, () => news.push('Started over.'));
    return true;
  },
});

/** Show a short message in place of the hint, and read it out. */
function say(text: string): void {
  notice = { text, until: clock.now() + NOTICE_MS };
  news.push(text);
  render();
}

const ARRIVAL: Readonly<Record<PlaceId, string>> = {
  stall: 'At the stall.',
  bucket: 'At the bucket.',
  edge: 'At the edge.',
};

/** Collect the news of what changed between two states, for screen readers. */
function report(previous: GameState, next: GameState): void {
  sound.change(previous, next);
  if (previous.onPier && previous.farm.remainingMs > 0) {
    if (!next.farm.remainingMs) {
      notice = null;
      news.push('Sunset. Fishing and sales have ended.');
    } else if (previous.farm.remainingMs > 30000 && next.farm.remainingMs <= 30000) {
      news.push('30 seconds of daylight left.');
    }
  }
  const outcome = next.lastOutcome;
  if (outcome?.kind === 'caught' && outcome !== previous.lastOutcome) {
    const best = outcome.newBest ? ' New best!' : '';
    if (outcome.pet)
      news.push(
        `${petNames[outcome.pet]} joined your ${capacity(next.farm) === 1 ? 'fishbowl' : 'pond'}!`,
      );
    else
      news.push(
        `You caught ${outcome.fish === 'angler' ? 'an' : 'a'} ${FISH_NAME[outcome.fish]}, ${outcome.sizeCm} centimetres.${best}`,
      );
    if (outcome.cane) news.push('You also landed a giant candy cane!');
    if (followerAt(next, clock.now()) !== null)
      news.push(
        `More fish followed! Cast again in the next ${FOLLOW_MS / 1000} seconds for a bite. The fish leave at sunset.`,
      );
  }
  if (next.phase.kind === 'fighting' && previous.phase.kind !== 'fighting')
    news.push(next.phase.pet ? petNames[next.phase.pet] + ' hooked!' : 'Hooked!');

  const place = standingAt(next);
  if (place && place !== standingAt(previous)) news.push(ARRIVAL[place]);

  if (next.lastStow && next.lastStow !== previous.lastStow) {
    news.push(`In the bucket: ${describeBasket(next.basket)}.`);
  }

  // Customers: who has come, who changed their order and who was served.
  if (next.crowd !== previous.crowd) {
    const before = new Map(previous.crowd.queue.map((each) => [each.id, each.order]));
    for (const each of next.crowd.queue) {
      const side = sideDish(next.farm);
      if (before.get(each.id) !== each.order)
        news.push(
          `The ${CUSTOMER_NAMES[each.look]} wants ${describeOrder(each.order, side ? crops[side].bonus : 0)}.`,
        );
    }
    const gone = new Set(previous.crowd.left);
    for (const each of next.crowd.left) {
      if (gone.has(each)) continue;
      if (each.served) {
        const pays = next.coins - previous.coins;
        const dish = takesSide(each.customer.order) ? sideDish(previous.farm) : null;
        if (dish) news.push(`${crops[dish].name} side dish! ${crops[dish].bonus} extra coins.`);
        app.showGain(pays);
        news.push(
          `Sold ${describeOrder(each.customer.order, dish ? crops[dish].bonus : 0)}. You have ${countCoins(next.coins)}.`,
        );
      }
    }
  }
}

/**
 * Take a new state: note what happened, save, and redraw. `onChange` runs
 * only if the state really changed, before the redraw.
 */
function commit(next: GameState, onChange?: (next: GameState) => void): void {
  if (changed.open || next === state) return;
  const previous = state;
  state = next;

  report(previous, next);
  // A miss needs no news of its own: the hint says what went wrong.
  // A real bite must not clear a notice earlier than a tiddler's dunk.
  if (next.phase.kind !== previous.phase.kind && next.phase.kind !== 'biting') notice = null;
  onChange?.(next);
  news.push(...reefNews(previous, next));

  const snapshot = JSON.stringify(toSave(next));
  if (snapshot !== saved) persist(snapshot);
  if (previous.onPier && !next.onPier && !changed.open) {
    clock.pause();
    app.letGo();
    notice = null;
    yard.open();
  }
  render();
}

/** The last thing said about the circle round the bobber, so it is said once. */
let waterKey = '';

function render(): void {
  const { day, sales } = state.farm;
  const seconds = Math.ceil(timeLeft(state, clock.now()) / 1000);
  const progress = `${day}-${seconds}-${sales}`;
  if (visit.dataset.progress !== progress) {
    visit.dataset.progress = progress;
    visit.textContent = `Farm · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    visit.style.setProperty('--day', 100 - (seconds * 100000) / DAY_MS + '%');
    visit.setAttribute('aria-label', `Farm. Day ${day}. ${seconds} seconds left. ${sales} served.`);
    document.body.dataset.sunset = String(seconds <= 30);
    document.body.dataset.night = String(seconds === 0);
  }
  const unavailable = String(state.phase.kind !== 'idle');
  for (const button of [visit, homeSign]) {
    if (button.getAttribute('aria-disabled') !== unavailable)
      button.setAttribute('aria-disabled', unavailable);
  }
  const target = reef(state).goal;
  if (goal.textContent !== target) goal.textContent = target;
  const now = clock.now();
  if (notice && now >= notice.until) notice = null;
  // Who has come to the circle: one short line each, for screen readers.
  const water = waterNews(state, now);
  if (water && water.key !== waterKey) {
    waterKey = water.key;
    news.push(water.text);
  }
  const hint = hintFor(state, now, touch);
  const fight = app.update(state, now, hint, notice?.text ?? null);
  sound.reel(fight);
  speak(hint);
}

/** A bite, pull or tight line needs an immediate response. */
function urgentNews(hint: Hint): string {
  if (state.phase.kind === 'biting')
    return state.phase.pet ? petNames[state.phase.pet] + '! Hook it!' : 'A bite! Hook it!';
  if (hint.id === 'pull' && state.phase.kind === 'fighting')
    return state.phase.holding ? 'Pulling! Let go!' : 'Pulling! Wait…';
  if (hint.id === 'tight') return hint.text;
  return '';
}

function speak(hint: Hint): void {
  // A bite and a pull are short, so they interrupt. Everything else is
  // polite. Clearing the alert in between lets the next pull be said again.
  app.alert(urgentNews(hint));

  const changed = hint.text !== spoken.text || hint.id !== spoken.id;
  const parts = news;
  news = [];
  if (changed) {
    // After the news of a miss the plain hint returns; that is not news.
    const settling =
      (spoken.id === 'missed' && hint.id === 'cast') ||
      (spoken.id === 'missed-wait' && hint.id === 'wait');
    if (spoken.id === 'missed' && hint.id === 'missed-wait') {
      // The miss has been said. A cast straight after it is only a new wait.
      parts.push(hintFor({ ...state, lastOutcome: null }, clock.now(), touch).text);
    } else if ((spoken.id === 'pull' || spoken.id === 'tight') && hint.id === 'fight') {
      // The pull is over. One word, not the whole lesson again.
      if (state.phase.kind === 'fighting' && allClear(spoken.text, state.phase.holding))
        parts.push('Calm. Reel!');
    } else if (hint.id === 'carry' && spoken.id === 'caught') {
      // "Take it to the bucket" has been said with the catch.
    } else if (hint.id === 'caught') {
      // The catch is already in the news. Say only where it goes.
      if (state.carrying && state.farm.remainingMs) parts.push('Take it to the bucket.');
    } else if (hint.id !== 'hook' && hint.id !== 'pull' && hint.id !== 'tight' && !settling) {
      // The bite and the pull were alerts.
      parts.push(hint.text);
    }
    spoken = hint;
  }
  if (parts.length > 0) app.announce(parts.join(' '));
}

// One loop draws everything. It stops while nobody can see the page.
let looping = false;
const guide = document.querySelector<HTMLDialogElement>('#guide')!;
const visit = document.querySelector<HTMLButtonElement>('#visit')!;
const homeSign = document.querySelector<HTMLButtonElement>('#walk-home')!;
const yardClock = createGameClock(() => performance.now());
const dockPage = document.querySelector<HTMLElement>('.page')!;
let returnedAt: number | null = null;
const yard = createFarm(
  () => state,
  (farm) => {
    const morning = farm.day !== state.farm.day;
    const fresh = initialState(clock.now());
    commit({
      ...state,
      farm,

      ...(morning
        ? {
            crowd: withCrowd(fresh).crowd,
            x: PLACE_X.edge,
            walk: null,
            facing: 1 as const,
            lastOutcome: null,
            lastStow: null,
          }
        : {}),
    });
  },
  () => {
    // The path from home comes out at the end of the pier, ready to cast.
    clock.resume();
    commit(startShift({ ...state, x: PLACE_X.edge, walk: null }, clock.now()));
    if (inScuba(state)) say('Scuba gear on: cast into The Deep Sea!');
    returnedAt = clock.now();
    document.querySelector<HTMLButtonElement>('#action')!.focus({ preventScroll: true });
    startLoop();
  },
  commit,
  yardClock.now,
  () => touch,
  () => sound.cluck(),
);
function visitFarm() {
  if (document.querySelector('dialog[open]') || cannotWalk()) return;
  app.letGo();
  commit(walkHome(state, clock.now()));
}
visit.addEventListener('click', visitFarm);
homeSign.addEventListener('click', visitFarm);
const resetDialog = document.querySelector<HTMLDialogElement>('#reset-confirm')!;
function pauseFor(dialog: HTMLDialogElement) {
  const home = yard.dialog.open;
  const activity = document.querySelector<HTMLDialogElement>(
    '#house[open], #reef-trip[open], #westont[open]',
  );
  if (
    (home && dialog !== guide) ||
    document.querySelector('dialog[open]:not(#farm, #house, #reef-trip, #westont)') ||
    (activity && !activity.querySelector<HTMLElement>('[data-break]')?.getClientRects().length) ||
    document.querySelector('#rotate')!.getClientRects().length
  )
    return;
  if (dialog === guide) {
    guide.querySelector('#guide-heading')!.textContent = home ? 'Taking a break' : 'Fishing break';
    guide.querySelector<HTMLElement>('#home-help')!.hidden = !home || !!activity;
    guide.querySelector<HTMLElement>('#guide-reset')!.hidden =
      home || document.querySelector('#reset')!.getAttribute('aria-disabled') === 'true';
    guide.querySelector<HTMLElement>('#dock-help')!.hidden = home;
    guide.querySelector('#rod-help')!.textContent = touch
      ? 'Longer Rod? Tap near or deep, then tap Cast.'
      : 'Longer Rod? Tap Shift or Space for near. Hold and release for far. P pauses.';
    guide.querySelector('#home-help')!.textContent = touch
      ? 'Tap a button to use it. In the yard, tap the sign to follow the path. Tap Pause to take a break.'
      : 'Walk with the arrows. Hold Shift to run. Press Space to use what’s nearby, or tap its button. Press P to pause or resume.';
    guide.querySelector('#resume')!.textContent = home ? 'Keep playing' : 'Keep fishing';
  }
  if (home) {
    yard.stopWalking();
    yardClock.pause();
  } else {
    app.letGo();
    clock.pause();
  }
  dialog.showModal();
  sound.pause(true);
}
document.addEventListener('click', (event) => {
  if (event.target instanceof Element && event.target.closest('[data-break]')) pauseFor(guide);
});
document.querySelector('#guide-reset')!.addEventListener('click', () => {
  guide.close();
  document.querySelector<HTMLButtonElement>('#reset')!.click();
});
document.querySelector('#yard-pause')!.addEventListener('click', () => pauseFor(guide));
document.querySelector('#pause')!.addEventListener('click', () => pauseFor(guide));
document.addEventListener('keydown', (event) => {
  if (
    changed.open ||
    event.defaultPrevented ||
    (event.target instanceof Element &&
      event.target.closest('input, textarea, select, [contenteditable]')) ||
    event.repeat ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.key.toLowerCase() !== 'p'
  )
    return;
  if (guide.open) guide.close();
  else pauseFor(guide);
});
function paused() {
  return document.hidden || guide.open || resetDialog.open || changed.open;
}
function resumeGame(event: Event) {
  if (paused()) return;
  sound.pause(false);
  yardClock.resume();
  if (yard.dialog.open) {
    const dive = document.querySelector<HTMLButtonElement>('#reef-trip[open] #net');
    if (dive) dive.focus({ preventScroll: true });
    else if (!document.querySelector('#house[open], #westont[open]'))
      yard.dialog.focus({ preventScroll: true });
  } else {
    if (event.target === guide)
      document.querySelector<HTMLButtonElement>('#action')!.focus({ preventScroll: true });
    clock.resume();
  }
  startLoop();
}
guide.addEventListener('close', resumeGame);
resetDialog.addEventListener('close', resumeGame);

function frame(): void {
  if (paused()) {
    looping = false;
    return;
  }
  if (yard.dialog.open) yard.frame(yardClock.now());
  else {
    const now = clock.now();
    if (returnedAt !== null) {
      const progress = (now - returnedAt) / 280;
      if (progress >= 1 || reducedMotion()) {
        dockPage.style.filter = '';
        returnedAt = null;
      } else dockPage.style.filter = `brightness(${0.65 + 0.35 * progress})`;
    }
    commit(tick(state, now));
    render();
  }
  sound.frame(state, clock.now(), !state.farm.remainingMs);
  window.requestAnimationFrame(frame);
}

function startLoop(): void {
  if (looping || document.hidden) return;
  looping = true;
  window.requestAnimationFrame(frame);
}

document.addEventListener('visibilitychange', () => {
  if (changed.open) return;
  if (document.hidden) {
    // Nobody is holding a button on a page nobody can see.
    app.letGo();
    clock.pause();
    yardClock.pause();
    sound.pause(true);
    savePierTime();
  } else {
    if (paused()) return;
    yardClock.resume();
    sound.pause(false);
    if (!yard.dialog.open) clock.resume();
    startLoop();
  }
});

window.addEventListener('pagehide', savePierTime);
function savePierTime() {
  if (!changed.open && state.dayEndsAt !== null) {
    const now = clock.now();
    const current = tick(state, now);
    const final = {
      ...current,
      farm: { ...current.farm, remainingMs: timeLeft(current, now) },
    };
    persist(JSON.stringify(toSave(final)));
  }
}
if (document.hidden) clock.pause();
if (state.onPier) state = startShift(state, clock.now());
else {
  clock.pause();
  // A daylight reload with empty paws ends the pier visit, even if the
  // player ends the day here without ever going back to the dock.
  if (loaded && session.differs(saved)) persist(saved);
  if (session.status === 'newer' || session.status === 'unreadable') {
    const newer = session.status === 'newer';
    changed.querySelector('h2')!.textContent = newer
      ? 'Saved by a newer Fishy'
      : 'Can’t read your save';
    changed.querySelector('p')!.textContent =
      (newer ? 'Try reloading while online. ' : 'Your save is untouched. ') +
      'You may still be unable to save. Reloading ends temporary play and loses its progress.';
    const temporary = changed.querySelector<HTMLButtonElement>('#temporary')!;
    temporary.hidden = false;
    temporary.onclick = () => {
      changed.close();
      showUnsaved();
      yard.open();
      startLoop();
    };
    changed.showModal();
  } else if (!changed.open) {
    if (session.status === 'unavailable') showUnsaved();
    yard.open();
  }
}
render();
startLoop();

// After the page and its files have loaded, so the game never waits on Google.
window.addEventListener('load', () => startAnalytics(window, document));

// Install the game and play it offline. Only the built game has a service
// worker; a browser without one, or that refuses it, plays as before.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
