import '@fontsource/gochi-hand/latin-400.css';
import './styles.css';

import { createGameClock } from './game/clock';
import { hintFor, type Hint } from './game/hints';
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
  release,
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
  release() {
    commit(release(state, clock.now()));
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
    const best = outcome.newBest ? ' New best!' : '';
    news.push(`You caught a ${FISH_NAME[outcome.fish]}, ${outcome.sizeCm} centimetres.${best}`);
  }
  if (next.phase.kind === 'fighting' && previous.phase.kind !== 'fighting') news.push('Hooked!');
  // A miss needs no news of its own: the hint says what went wrong.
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

/** What cannot wait for a polite moment: the bite, and each pull. */
function urgentNews(hint: Hint): string {
  if (state.phase.kind === 'biting') return 'A bite! Hook it!';
  if (hint.id === 'pull') return 'Pulling! Let go!';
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
      parts.push(hintFor({ ...state, lastOutcome: null }, clock.now()).text);
    } else if (spoken.id === 'pull' && hint.id === 'fight') {
      // The pull is over. One word, not the whole lesson again.
      parts.push('Calm. Reel!');
    } else if (hint.id !== 'hook' && hint.id !== 'pull' && hint.id !== 'caught' && !settling) {
      // The bite and the pull were alerts. "Got one!" is left out too: the
      // catch is already in the news.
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
  if (document.hidden) {
    // Nobody is holding the button on a page nobody can see.
    app.letGo();
    clock.pause();
  } else {
    clock.resume();
  }
});

if (document.hidden) clock.pause();
render();
window.requestAnimationFrame(frame);
