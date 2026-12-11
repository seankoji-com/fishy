import '@fontsource/gochi-hand/latin-400.css';
import './styles.css';

import { createGameClock } from './game/clock';
import {
  PURCHASE_COST,
  STALL_ORDER,
  basketCount,
  buy,
  canBuy,
  canFillOrder,
  cast,
  fillOrder,
  initialState,
  isSpotOpen,
  owns,
  reel,
  selectSpot,
  sellBasket,
  tick,
  type GameState,
  type PurchaseId,
  type SpotId,
} from './game/rules';
import { clearSave, loadGame, saveGame, toSave, type StorageLike } from './game/save';
import { createApp } from './ui/app';
import { FISH_NAME, countCoins } from './ui/view';

/** How long a notice ("Catch a fish first!") stays in place of the hint. */
const NOTICE_MS = 2200;

function findStorage(): StorageLike | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const storage = findStorage();
const clock = createGameClock(() => performance.now());

let state: GameState = loadGame(storage) ?? initialState();
let saved = JSON.stringify(toSave(state));
let notice: { text: string; until: number } | null = null;

const app = createApp(document, {
  action: primaryAction,
  sell() {
    if (basketCount(state.basket) === 0) return say('Catch a fish first!');
    const before = state.coins;
    commit(sellBasket(state));
    gained(before, 'Sold your fish');
  },
  order() {
    if (!canFillOrder(state)) {
      const missing = STALL_ORDER.minnows - state.basket.minnow;
      return say(`The order needs ${missing} more ${missing === 1 ? 'minnow' : 'minnows'}.`);
    }
    const before = state.coins;
    commit(fillOrder(state));
    gained(before, 'Stall order filled');
  },
  buy(item: PurchaseId) {
    if (owns(state, item)) return;
    if (!canBuy(state, item)) {
      return say(`Save ${PURCHASE_COST[item] - state.coins} more coins first.`);
    }
    commit(buy(state, item));
    app.showScene();
    app.announce(
      item === 'stall'
        ? 'You bought the Fish Stall. It has an order: 2 minnows for 6 coins.'
        : 'You bought the Longer Rod. The deep spot is open.',
    );
  },
  spot(id: SpotId) {
    if (!isSpotOpen(state, id)) return say('The Longer Rod opens the deep spot.');
    const now = clock.now();
    const current = tick(state, now);
    if (current.phase.kind !== 'idle') {
      commit(current);
      if (current.spot !== id) say('Finish this cast first.');
      return;
    }
    commit(selectSpot(current, id, now));
  },
  reset() {
    clearSave(storage);
    notice = null;
    commit(initialState());
    app.announce('Started over.');
  },
});

function primaryAction(): void {
  const now = clock.now();
  const before = tick(state, now);
  const after = before.phase.kind === 'idle' ? cast(before, now, Math.random) : reel(before, now);
  commit(after);
}

function say(text: string): void {
  notice = { text, until: clock.now() + NOTICE_MS };
  app.announce(text);
  render();
}

function gained(coinsBefore: number, what: string): void {
  const amount = state.coins - coinsBefore;
  if (amount <= 0) return;
  app.showGain(amount);
  app.announce(`${what}: ${countCoins(amount)}. You have ${countCoins(state.coins)}.`);
}

/** Take a new state: announce what the cast came to, save, and redraw. */
function commit(next: GameState): void {
  if (next === state) return;
  const previous = state;
  state = next;

  const outcome = next.lastOutcome;
  if (outcome && outcome !== previous.lastOutcome) {
    app.announce(
      outcome.kind === 'caught'
        ? `You caught a ${FISH_NAME[outcome.fish]}!`
        : 'It got away. Cast again.',
    );
  }
  if (next.phase.kind !== previous.phase.kind) notice = null;

  const snapshot = JSON.stringify(toSave(next));
  if (snapshot !== saved) {
    saved = snapshot;
    saveGame(storage, next);
  }
  render();
}

function render(): void {
  const now = clock.now();
  if (notice && now >= notice.until) notice = null;
  app.update(state, now, notice?.text ?? null);
}

function frame(): void {
  commit(tick(state, clock.now()));
  render();
  window.requestAnimationFrame(frame);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) clock.pause();
  else clock.resume();
});

// Space or Enter anywhere on the page casts and reels, unless a control has
// the focus, in which case the key belongs to that control.
document.addEventListener('keydown', (event) => {
  if (event.key !== ' ' && event.key !== 'Enter') return;
  const target = event.target instanceof Element ? event.target : null;
  const onControl = target?.closest('button, a, input, select, textarea, [tabindex]') ?? null;
  if (event.repeat) {
    // Holding a key down must not fish by itself.
    if (!onControl || onControl instanceof HTMLButtonElement) event.preventDefault();
    return;
  }
  if (onControl || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  primaryAction();
});

if (document.hidden) clock.pause();
render();
window.requestAnimationFrame(frame);
