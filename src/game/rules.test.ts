import { describe, expect, it } from 'vitest';
import {
  BITE_WINDOW_MS,
  CAST_GUARD_MS,
  FISH_PRICE,
  PURCHASE_COST,
  STALL_ORDER,
  WAIT_MAX_MS,
  WAIT_MIN_MS,
  basketValue,
  buy,
  canBuy,
  canCast,
  canFillOrder,
  cast,
  fillOrder,
  initialState,
  isSpotOpen,
  press,
  reel,
  rollWaitMs,
  selectSpot,
  sellBasket,
  shownAction,
  tick,
  type GameState,
  type Rng,
  type ShownAction,
  type SpotId,
} from './rules';

/** A fixed random source: every wait is the midpoint. */
const half: Rng = () => 0.5;
const MID_WAIT = (WAIT_MIN_MS + WAIT_MAX_MS) / 2;

/** A tiny test driver that keeps the time and counts successful catches. */
function play(start: GameState = initialState()) {
  let state = start;
  let now = 10_000;
  let catches = 0;
  const game = {
    get state() {
      return state;
    },
    get now() {
      return now;
    },
    get catches() {
      return catches;
    },
    wait(ms: number) {
      now += ms;
      state = tick(state, now);
      return game;
    },
    /** Cast, wait for the bite and reel in the middle of the window. */
    catchFish() {
      now += CAST_GUARD_MS;
      const waiting = cast(state, now, half);
      expect(waiting.phase.kind).toBe('waiting');
      now += MID_WAIT + BITE_WINDOW_MS / 2;
      const before = waiting.caught.minnow + waiting.caught.buttonfish;
      state = reel(waiting, now);
      expect(state.caught.minnow + state.caught.buttonfish).toBe(before + 1);
      catches += 1;
      return game;
    },
    /** Cast and let the whole bite window go by. */
    missFish() {
      now += CAST_GUARD_MS;
      state = cast(state, now, half);
      now += MID_WAIT + BITE_WINDOW_MS;
      state = tick(state, now);
      return game;
    },
    sell() {
      state = sellBasket(state);
      return game;
    },
    order() {
      state = fillOrder(state);
      return game;
    },
    buy(item: 'stall' | 'rod') {
      state = buy(state, item);
      return game;
    },
    spot(id: SpotId) {
      state = selectSpot(state, id, now);
      return game;
    },
  };
  return game;
}

describe('prices', () => {
  it('match the issue', () => {
    expect(FISH_PRICE).toEqual({ minnow: 2, buttonfish: 3 });
    expect(PURCHASE_COST).toEqual({ stall: 6, rod: 6 });
    expect(STALL_ORDER).toEqual({ minnows: 2, pays: 6 });
    expect(BITE_WINDOW_MS).toBe(2000);
  });
});

describe('starting out', () => {
  it('starts with nothing, at the near spot, with the deep spot locked', () => {
    const state = initialState();
    expect(state.coins).toBe(0);
    expect(state.basket).toEqual({ minnow: 0, buttonfish: 0 });
    expect(state.hasStall).toBe(false);
    expect(state.hasRod).toBe(false);
    expect(state.spot).toBe('near');
    expect(isSpotOpen(state, 'near')).toBe(true);
    expect(isSpotOpen(state, 'deep')).toBe(false);
  });

  it('earns six coins from the first three minnows', () => {
    const game = play().catchFish().catchFish().catchFish().sell();
    expect(game.state.coins).toBe(6);
    expect(game.catches).toBe(3);
    expect(canBuy(game.state, 'stall')).toBe(true);
    expect(canBuy(game.state, 'rod')).toBe(true);
  });
});

describe('both purchase orders from zero coins', () => {
  it('Fish Stall first: both purchases after five catches, using the stall order', () => {
    const game = play().catchFish().catchFish().catchFish().sell().buy('stall');
    expect(game.state.hasStall).toBe(true);
    expect(game.state.coins).toBe(0);

    game.catchFish().catchFish().order();
    expect(game.state.coins).toBe(6);
    game.buy('rod');

    expect(game.catches).toBe(5);
    expect(game.state.hasStall).toBe(true);
    expect(game.state.hasRod).toBe(true);
    expect(game.state.coins).toBe(0);
    expect(game.state.basket).toEqual({ minnow: 0, buttonfish: 0 });
  });

  it('Longer Rod first: both purchases after five catches, using the deep spot', () => {
    const game = play().catchFish().catchFish().catchFish().sell().buy('rod');
    expect(game.state.hasRod).toBe(true);
    expect(game.state.coins).toBe(0);
    // The new option is selected for the player.
    expect(game.state.spot).toBe('deep');

    game.catchFish().catchFish();
    expect(game.state.basket).toEqual({ minnow: 0, buttonfish: 2 });
    game.sell();
    expect(game.state.coins).toBe(6);
    game.buy('stall');

    expect(game.catches).toBe(5);
    expect(game.state.hasStall).toBe(true);
    expect(game.state.hasRod).toBe(true);
    expect(game.state.coins).toBe(0);
  });

  it('cannot buy without the coins, or buy the same thing twice', () => {
    const poor = play().catchFish().catchFish().sell();
    expect(poor.state.coins).toBe(4);
    expect(buy(poor.state, 'stall')).toBe(poor.state);
    expect(buy(poor.state, 'rod')).toBe(poor.state);

    const rich = { ...initialState(), coins: 20 };
    const once = buy(rich, 'stall');
    expect(once.coins).toBe(14);
    expect(buy(once, 'stall')).toBe(once);
  });
});

describe('casting and reeling', () => {
  it('waits a random time inside the allowed range', () => {
    expect(rollWaitMs(() => 0)).toBe(WAIT_MIN_MS);
    expect(rollWaitMs(() => 0.999999)).toBeLessThanOrEqual(WAIT_MAX_MS);
    expect(rollWaitMs(() => 0.5)).toBe(MID_WAIT);
    // A broken random source cannot push the wait out of range.
    expect(rollWaitMs(() => -3)).toBe(WAIT_MIN_MS);
    expect(rollWaitMs(() => 7)).toBe(WAIT_MAX_MS);
    expect(rollWaitMs(() => Number.NaN)).toBe(WAIT_MIN_MS);
  });

  it('is deterministic for a given random source and clock', () => {
    const a = cast(initialState(), 1000, () => 0.25);
    const b = cast(initialState(), 1000, () => 0.25);
    expect(a).toEqual(b);
    expect(a.phase).toEqual({ kind: 'waiting', castAt: 1000, biteAt: 1000 + 1700 });
  });

  it('the bobber dips at the bite time and the window lasts two seconds', () => {
    const waiting = cast(initialState(), 0, half);
    expect(tick(waiting, MID_WAIT - 1).phase.kind).toBe('waiting');
    const biting = tick(waiting, MID_WAIT);
    expect(biting.phase).toEqual({
      kind: 'biting',
      biteAt: MID_WAIT,
      endsAt: MID_WAIT + BITE_WINDOW_MS,
    });
    expect(tick(biting, MID_WAIT + BITE_WINDOW_MS - 1).phase.kind).toBe('biting');
    expect(tick(biting, MID_WAIT + BITE_WINDOW_MS).phase.kind).toBe('idle');
  });

  it('catches at the first and the last moment of the window', () => {
    const waiting = cast(initialState(), 0, half);
    expect(reel(waiting, MID_WAIT).basket.minnow).toBe(1);
    expect(reel(waiting, MID_WAIT + BITE_WINDOW_MS - 1).basket.minnow).toBe(1);
  });

  it('reeling before the bite does nothing, so a double tap on Cast is harmless', () => {
    const waiting = cast(initialState(), 0, half);
    expect(reel(waiting, 10)).toBe(waiting);
    expect(cast(waiting, 10, half)).toBe(waiting);
    // The fish can still be caught afterwards.
    expect(reel(waiting, MID_WAIT + 100).basket.minnow).toBe(1);
  });

  it('reeling after the window is a miss, not a catch', () => {
    const waiting = cast(initialState(), 0, half);
    const late = reel(waiting, MID_WAIT + BITE_WINDOW_MS);
    expect(late.basket.minnow).toBe(0);
    expect(late.phase.kind).toBe('idle');
    expect(late.lastOutcome).toEqual({ kind: 'missed', at: MID_WAIT + BITE_WINDOW_MS });
  });

  it('a very late clock reading resolves the cast as one miss', () => {
    const waiting = cast(initialState(), 0, half);
    const later = tick(waiting, 60_000);
    expect(later.phase.kind).toBe('idle');
    expect(later.lastOutcome?.kind).toBe('missed');
    expect(tick(later, 120_000)).toBe(later);
  });

  it('a second tap straight after a catch does not cast again', () => {
    const waiting = cast(initialState(), 0, half);
    const caught = reel(waiting, MID_WAIT + 50);
    const at = MID_WAIT + 50;
    expect(canCast(caught, at + 100)).toBe(false);
    expect(cast(caught, at + 100, half)).toBe(caught);
    expect(reel(caught, at + 100)).toBe(caught);
    expect(cast(caught, at + CAST_GUARD_MS, half).phase.kind).toBe('waiting');
  });
});

describe('pressing the main button', () => {
  // The button is redrawn once a frame, so a press can arrive after the
  // state has moved on. The press must do what the button showed.
  const waiting = cast(initialState(), 0, half);
  const biting = tick(waiting, MID_WAIT);
  const windowEnd = MID_WAIT + BITE_WINDOW_MS;

  const CAST: ShownAction = { kind: 'cast', ready: true };
  const WAIT: ShownAction = { kind: 'wait', ready: false };
  const REEL: ShownAction = { kind: 'reel', ready: true };

  it('shows Cast, then Wait, then Reel', () => {
    expect(shownAction(initialState(), 0)).toEqual(CAST);
    expect(shownAction(waiting, 10)).toEqual(WAIT);
    expect(shownAction(biting, MID_WAIT)).toEqual(REEL);
  });

  it('shows Cast as not ready for the guard after a catch, and ready at once after a miss', () => {
    const at = MID_WAIT + 10;
    const caught = reel(biting, at);
    expect(shownAction(caught, at)).toEqual({ kind: 'cast', ready: false });
    expect(shownAction(caught, at + CAST_GUARD_MS - 1)).toEqual({ kind: 'cast', ready: false });
    expect(shownAction(caught, at + CAST_GUARD_MS)).toEqual(CAST);
    expect(shownAction(tick(biting, windowEnd), windowEnd)).toEqual(CAST);
  });

  it('Cast casts', () => {
    expect(press(initialState(), CAST, 0, half)).toEqual(waiting);
  });

  it('Wait pressed just as the bite begins shows the bite; it does not catch', () => {
    const after = press(waiting, WAIT, MID_WAIT + 5, half);
    expect(after.phase.kind).toBe('biting');
    expect(after.basket.minnow).toBe(0);
    expect(after.lastOutcome).toBeNull();
    // Now the button shows Reel, and the next press catches.
    expect(press(after, REEL, MID_WAIT + 300, half).basket.minnow).toBe(1);
  });

  it('Wait pressed during the wait changes nothing', () => {
    expect(press(waiting, WAIT, 100, half)).toBe(waiting);
  });

  it('a press that began on Wait and ended after the bite does not catch', () => {
    // The finger went down on "Wait…" and came up 40 ms into the bite, after
    // a frame had already drawn "Reel!".
    const drawn = tick(waiting, MID_WAIT + 20);
    expect(shownAction(drawn, MID_WAIT + 20)).toEqual(REEL);
    const after = press(drawn, WAIT, MID_WAIT + 40, half);
    expect(after).toBe(drawn);
    expect(after.basket.minnow).toBe(0);
  });

  it('Reel inside the window catches', () => {
    expect(press(biting, REEL, windowEnd - 1, half).basket.minnow).toBe(1);
  });

  it('Reel pressed just as the window closes is a miss, and does not cast again', () => {
    for (const late of [windowEnd, windowEnd + 40]) {
      const after = press(biting, REEL, late, half);
      expect(after.phase).toEqual({ kind: 'idle' });
      expect(after.lastOutcome).toEqual({ kind: 'missed', at: windowEnd });
      expect(after.basket.minnow).toBe(0);
    }
  });

  it('a press that began on Reel and ended after the miss was drawn does not cast', () => {
    const drawn = tick(biting, windowEnd + 10);
    expect(shownAction(drawn, windowEnd + 10)).toEqual(CAST);
    expect(press(drawn, REEL, windowEnd + 30, half)).toBe(drawn);
  });

  it('Cast pressed straight after a catch does nothing until the guard has passed', () => {
    const at = MID_WAIT + 50;
    const caught = press(biting, REEL, at, half);
    expect(caught.basket.minnow).toBe(1);
    expect(press(caught, CAST, at + CAST_GUARD_MS - 1, half)).toBe(caught);
    expect(press(caught, CAST, at + CAST_GUARD_MS, half).phase.kind).toBe('waiting');
  });

  it('Cast shown as not ready does nothing, even once the guard has passed', () => {
    // The last frame drew Cast as unavailable. The guard ran out before the
    // next frame, and the press landed in between.
    const at = MID_WAIT + 50;
    const caught = press(biting, REEL, at, half);
    const shown = shownAction(caught, at + 200);
    expect(shown).toEqual({ kind: 'cast', ready: false });
    expect(press(caught, shown, at + CAST_GUARD_MS + 1, half)).toBe(caught);
    // Once it is drawn as ready, it casts.
    const ready = shownAction(caught, at + CAST_GUARD_MS + 1);
    expect(press(caught, ready, at + CAST_GUARD_MS + 2, half).phase.kind).toBe('waiting');
  });

  it('Cast pressed straight after a miss casts at once', () => {
    const missed = press(biting, REEL, windowEnd, half);
    expect(press(missed, CAST, windowEnd, half).phase.kind).toBe('waiting');
  });
});

describe('missing a bite', () => {
  it('keeps the basket and the coins, and lets the player cast again at once', () => {
    const game = play().catchFish().catchFish().sell().catchFish();
    const before = game.state;
    expect(before.coins).toBe(4);
    expect(before.basket).toEqual({ minnow: 1, buttonfish: 0 });

    game.missFish();
    const after = game.state;
    expect(after.lastOutcome?.kind).toBe('missed');
    expect(after.phase.kind).toBe('idle');
    expect(after.coins).toBe(before.coins);
    expect(after.basket).toEqual(before.basket);
    expect(after.caught).toEqual(before.caught);
    expect(after.hasStall).toBe(before.hasStall);
    expect(after.hasRod).toBe(before.hasRod);

    // No waiting period after a miss: the very same instant works.
    expect(canCast(after, game.now)).toBe(true);
    expect(cast(after, game.now, half).phase.kind).toBe('waiting');
  });
});

describe('Fish Stall', () => {
  const withStall = () => play({ ...initialState(), coins: 6 }).buy('stall');

  it('has no order before the stall is bought', () => {
    const game = play().catchFish().catchFish();
    expect(canFillOrder(game.state)).toBe(false);
    expect(fillOrder(game.state)).toBe(game.state);
  });

  it('pays six coins for two minnows, again and again', () => {
    const game = withStall();
    expect(game.state.coins).toBe(0);
    game.catchFish().catchFish().order();
    expect(game.state.coins).toBe(6);
    expect(game.state.basket.minnow).toBe(0);
    expect(game.state.ordersFilled).toBe(1);

    game.catchFish().catchFish().order();
    expect(game.state.coins).toBe(12);
    expect(game.state.ordersFilled).toBe(2);

    game.catchFish().catchFish().order();
    expect(game.state.coins).toBe(18);
    expect(game.state.ordersFilled).toBe(3);
  });

  it('needs two minnows for an order', () => {
    const game = withStall().catchFish();
    expect(canFillOrder(game.state)).toBe(false);
    expect(fillOrder(game.state)).toBe(game.state);
  });

  it('takes only two minnows and leaves the rest of the basket', () => {
    const state: GameState = {
      ...initialState(),
      hasStall: true,
      hasRod: true,
      basket: { minnow: 3, buttonfish: 2 },
    };
    const after = fillOrder(state);
    expect(after.coins).toBe(6);
    expect(after.basket).toEqual({ minnow: 1, buttonfish: 2 });
  });

  it('regular sales still work once the stall is open', () => {
    const game = withStall().catchFish().sell();
    expect(game.state.coins).toBe(2);
    game.catchFish().catchFish().catchFish().sell();
    expect(game.state.coins).toBe(8);
    expect(game.state.ordersFilled).toBe(0);
  });
});

describe('Longer Rod', () => {
  const withRod = () => play({ ...initialState(), coins: 6 }).buy('rod');

  it('the deep spot cannot be chosen without the rod', () => {
    const state = initialState();
    expect(selectSpot(state, 'deep', 0)).toBe(state);
  });

  it('opens the deep spot, where the cat catches Buttonfish', () => {
    const game = withRod();
    expect(isSpotOpen(game.state, 'deep')).toBe(true);
    expect(game.state.spot).toBe('deep');
    game.catchFish();
    expect(game.state.basket).toEqual({ minnow: 0, buttonfish: 1 });
    expect(game.state.lastOutcome).toMatchObject({ kind: 'caught', fish: 'buttonfish' });
  });

  it('a Buttonfish sells for three coins', () => {
    const game = withRod().catchFish().sell();
    expect(game.state.coins).toBe(3);
    expect(basketValue({ minnow: 0, buttonfish: 1 })).toBe(3);
    expect(basketValue({ minnow: 2, buttonfish: 3 })).toBe(13);
  });

  it('the near spot stays available and still gives minnows', () => {
    const game = withRod();
    expect(isSpotOpen(game.state, 'near')).toBe(true);
    game.spot('near');
    expect(game.state.spot).toBe('near');
    game.catchFish();
    expect(game.state.basket).toEqual({ minnow: 1, buttonfish: 0 });
    game.spot('deep').catchFish();
    expect(game.state.basket).toEqual({ minnow: 1, buttonfish: 1 });
  });

  it('bought while a line is in the water, it leaves that cast alone', () => {
    const waiting = cast({ ...initialState(), coins: 6 }, 0, half);
    const bought = buy(waiting, 'rod');
    expect(bought.hasRod).toBe(true);
    expect(bought.spot).toBe('near');
    expect(reel(bought, MID_WAIT + 10).basket).toEqual({ minnow: 1, buttonfish: 0 });
  });

  it('the spot cannot change while a line is in the water', () => {
    const waiting = cast({ ...initialState(), hasRod: true }, 0, half);
    expect(selectSpot(waiting, 'deep', 10)).toBe(waiting);
  });
});

describe('selling', () => {
  it('an empty basket sells for nothing and changes nothing', () => {
    const state = initialState();
    expect(sellBasket(state)).toBe(state);
  });

  it('selling and buying do not disturb a cast in progress', () => {
    const start: GameState = { ...initialState(), basket: { minnow: 3, buttonfish: 0 } };
    const waiting = cast(start, 0, half);
    const sold = sellBasket(waiting);
    expect(sold.coins).toBe(6);
    expect(sold.phase).toBe(waiting.phase);
    const bought = buy(sold, 'stall');
    expect(bought.phase).toBe(waiting.phase);
    expect(reel(bought, MID_WAIT + 10).basket.minnow).toBe(1);
  });
});
