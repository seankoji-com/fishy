import '@fontsource/gochi-hand/latin-400.css';
import './styles.css';

import { createGameClock } from './game/clock';
import { WAITING, hintFor, type Hint } from './game/hints';
import {
  PURCHASE_COST,
  STALL_ORDER,
  basketCount,
  buy,
  canBuy,
  canFillOrder,
  fillOrder,
  initialState,
  isSpotOpen,
  owns,
  press,
  selectSpot,
  sellBasket,
  tick,
  type ShownAction,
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

// Screen reader news. What happened is collected in `news` and read out with
// the next hint, in one message, so nothing is said twice.
let news: string[] = [];
let spoken: Hint = hintFor(state, clock.now());

const app = createApp(document, {
  action(shown: ShownAction) {
    commit(press(state, shown, clock.now(), Math.random));
  },
  sell() {
    if (basketCount(state.basket) === 0) return say('Catch a fish first!');
    const before = state.coins;
    commit(sellBasket(state), (next) => gained(before, next, 'Sold your fish'));
  },
  order() {
    if (!canFillOrder(state)) {
      const missing = STALL_ORDER.minnows - state.basket.minnow;
      return say(`The order needs ${missing} more ${missing === 1 ? 'minnow' : 'minnows'}.`);
    }
    const before = state.coins;
    commit(fillOrder(state), (next) => gained(before, next, 'Stall order filled'));
  },
  buy(item: PurchaseId) {
    if (owns(state, item)) return;
    if (!canBuy(state, item)) {
      const short = PURCHASE_COST[item] - state.coins;
      return say(`Save ${short} more ${short === 1 ? 'coin' : 'coins'} first.`);
    }
    commit(buy(state, item), () => {
      news.push(
        item === 'stall'
          ? 'You bought the Fish Stall. It has an order: 2 minnows for 6 coins.'
          : 'You bought the Longer Rod. The deep spot is open.',
      );
    });
    app.showScene();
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
    commit(selectSpot(current, id, now), (next) => {
      if (next.spot === id) news.push(id === 'deep' ? 'Deep spot chosen.' : 'Near spot chosen.');
    });
  },
  reset() {
    clearSave(storage);
    notice = null;
    commit(initialState(), () => news.push('Started over.'));
  },
});

/** Show a short message in place of the hint, and read it out. */
function say(text: string): void {
  notice = { text, until: clock.now() + NOTICE_MS };
  news.push(text);
  render();
}

function gained(coinsBefore: number, next: GameState, what: string): void {
  const amount = next.coins - coinsBefore;
  if (amount <= 0) return;
  app.showGain(amount);
  news.push(`${what}: ${countCoins(amount)}. You have ${countCoins(next.coins)}.`);
}

/**
 * Take a new state: note what happened, save, and redraw. `onChange` runs
 * only if the state really changed, before the redraw.
 */
function commit(next: GameState, onChange?: (next: GameState) => void): void {
  if (next === state) return;
  const previous = state;
  state = next;

  const outcome = next.lastOutcome;
  if (outcome?.kind === 'caught' && outcome !== previous.lastOutcome) {
    news.push(`You caught a ${FISH_NAME[outcome.fish]}!`);
  }
  // A miss needs no news of its own: the hint says "It got away!".
  if (next.phase.kind !== previous.phase.kind) notice = null;
  onChange?.(next);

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
  const hint = hintFor(state, now);
  app.update(state, now, hint, notice?.text ?? null);
  speak(hint);
}

function speak(hint: Hint): void {
  const changed = hint.text !== spoken.text;
  const parts = news;
  news = [];
  if (changed) {
    // A bite lasts two seconds, so it interrupts. Everything else is polite.
    app.alert(hint.id === 'reel' ? hint.text : '');
    // After "It got away!" the plain hint returns; that is not news.
    const settling =
      (spoken.id === 'missed' && hint.id === 'cast') ||
      (spoken.id === 'missed-wait' && hint.id === 'wait');
    if (spoken.id === 'missed' && hint.id === 'missed-wait') {
      // The miss has been said. A cast straight after it is only a new wait.
      parts.push(WAITING.text);
    } else if (hint.id !== 'reel' && hint.id !== 'caught' && !settling) {
      // "Got one!" is left out too: the catch is already in the news.
      parts.push(hint.text);
    }
    spoken = hint;
  }
  if (parts.length > 0) app.announce(parts.join(' '));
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
  app.pressAction();
});

if (document.hidden) clock.pause();
render();
window.requestAnimationFrame(frame);
