import { describe, expect, it } from 'vitest';
import {
  AFTER_NIBBLE_MS,
  BEGINNER_HOOK_WINDOW_MS,
  BEGINNER_MAX_NIBBLES,
  CAST_GUARD_MS,
  FIGHT,
  FIGHT_ESCAPE,
  FIGHT_START,
  FIRST_MOVE_MS,
  FISH_PRICE,
  GENTLE_FIGHT,
  HOOK_SETTLE_MS,
  HOOK_WINDOW_MS,
  MAX_NIBBLES,
  NIBBLE_MS,
  PULLS_ROLLED,
  PURCHASE_COST,
  SIZE_CM,
  STALL_ORDER,
  basketValue,
  buy,
  canBuy,
  canCast,
  canFillOrder,
  cast,
  fightAt,
  fillOrder,
  holdEnd,
  holdStart,
  hook,
  initialState,
  isBeginner,
  isNibbling,
  isPulling,
  isSpotOpen,
  press,
  release,
  rollCast,
  rollPulls,
  rollSizeCm,
  selectSpot,
  sellBasket,
  shownAction,
  tick,
  type FightingPhase,
  type GameState,
  type Rng,
  type ShownAction,
  type SpotId,
} from './rules';

/** A fixed random source: no nibbles, the shortest waits, the smallest fish. */
const low: Rng = () => 0;
/** A fixed random source: one nibble, every wait at its midpoint. */
const half: Rng = () => 0.5;
/** A random source that plays back a list, then repeats its last value. */
function rolls(...values: number[]): Rng {
  let next = 0;
  return () => values[Math.min(next++, values.length - 1)] ?? 0;
}

const CAST: ShownAction = { kind: 'cast', ready: true };
const HOOK: ShownAction = { kind: 'hook', ready: true };
const REEL: ShownAction = { kind: 'reel', ready: true };

/** With `low` the bobber goes under this long after the cast. */
const BITE = FIRST_MOVE_MS[0];

/** A player who has caught fish before, so nothing is made easy. */
function seasoned(patch: Partial<GameState> = {}): GameState {
  return { ...initialState(), caught: { minnow: 5, buttonfish: 0 }, ...patch };
}

function deep(patch: Partial<GameState> = {}): GameState {
  return seasoned({ hasRod: true, spot: 'deep', ...patch });
}

function fighting(state: GameState): FightingPhase {
  if (state.phase.kind !== 'fighting') throw new Error(`expected a fight, got ${state.phase.kind}`);
  return state.phase;
}

/** Cast at time 0 and hook 100 ms into the bite. */
function hooked(start: GameState, rng: Rng = low): GameState {
  const waiting = cast(start, 0, rng);
  if (waiting.phase.kind !== 'waiting') throw new Error('the cast did not start');
  return hook(waiting, waiting.phase.biteAt + 100, rng);
}

/**
 * Fight the way the hint says: hold while the fish is calm, let go the
 * moment it pulls. Returns the state once the fight is over, and when.
 */
function fightWell(start: GameState, from: number): { state: GameState; now: number } {
  let state = start;
  let now = from;
  while (state.phase.kind === 'fighting') {
    now += 10;
    const calm = !isPulling(state.phase, now);
    state = calm ? holdStart(state, now) : holdEnd(state, now);
  }
  return { state, now };
}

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
    /** Cast, hook the bite and fight the fish in. */
    catchFish(rng: Rng = low) {
      now += CAST_GUARD_MS;
      const waiting = cast(state, now, rng);
      if (waiting.phase.kind !== 'waiting') throw new Error('the cast did not start');
      now = waiting.phase.biteAt + 100;
      const before = waiting.caught.minnow + waiting.caught.buttonfish;
      ({ state, now } = fightWell(hook(waiting, now, rng), now));
      expect(state.lastOutcome?.kind).toBe('caught');
      expect(state.caught.minnow + state.caught.buttonfish).toBe(before + 1);
      catches += 1;
      return game;
    },
    /** Cast and let the whole bite go by. */
    missFish() {
      now += CAST_GUARD_MS;
      state = cast(state, now, low);
      if (state.phase.kind !== 'waiting') throw new Error('the cast did not start');
      now = state.phase.biteEndsAt;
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
  });
});

describe('starting out', () => {
  it('starts with nothing, at the near spot, with the deep spot locked', () => {
    const state = initialState();
    expect(state.coins).toBe(0);
    expect(state.basket).toEqual({ minnow: 0, buttonfish: 0 });
    expect(state.best).toEqual({ minnow: 0, buttonfish: 0 });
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

describe('the wait', () => {
  it('rolls the nibbles and the bite inside the allowed ranges', () => {
    expect(rollCast(low, 'minnow', false)).toEqual({
      nibbles: [],
      biteAfter: FIRST_MOVE_MS[0],
      hookWindow: HOOK_WINDOW_MS.minnow,
    });
    // The most nibbles and the longest gaps give the longest wait.
    const longest = rollCast(() => 0.999999, 'buttonfish', false);
    expect(longest.nibbles).toHaveLength(MAX_NIBBLES.buttonfish);
    expect(longest.nibbles[0]).toBe(FIRST_MOVE_MS[1]);
    expect(longest.biteAfter).toBe(
      FIRST_MOVE_MS[1] + MAX_NIBBLES.buttonfish * (NIBBLE_MS + AFTER_NIBBLE_MS[1]),
    );
    expect(longest.hookWindow).toBe(HOOK_WINDOW_MS.buttonfish);
    expect(rollCast(() => 0.999999, 'minnow', false).nibbles).toHaveLength(MAX_NIBBLES.minnow);
  });

  it('a minnow nibbles less and bites for longer than a Buttonfish', () => {
    expect(MAX_NIBBLES.minnow).toBeLessThan(MAX_NIBBLES.buttonfish);
    expect(HOOK_WINDOW_MS.minnow).toBeGreaterThan(HOOK_WINDOW_MS.buttonfish);
  });

  it('leaves still water between a nibble and whatever comes next', () => {
    const rolled = rollCast(rolls(0.999, 0.3, 0, 1, 0.5), 'buttonfish', false);
    const events = [...rolled.nibbles, rolled.biteAfter];
    for (let i = 1; i < events.length; i += 1) {
      const gap = (events[i] ?? 0) - (events[i - 1] ?? 0) - NIBBLE_MS;
      expect(gap).toBeGreaterThanOrEqual(AFTER_NIBBLE_MS[0]);
      expect(gap).toBeLessThanOrEqual(AFTER_NIBBLE_MS[1]);
    }
  });

  it('a broken random source cannot push the wait out of range', () => {
    for (const bad of [-3, 7, Number.NaN, Number.POSITIVE_INFINITY]) {
      const rolled = rollCast(() => bad, 'buttonfish', false);
      expect(rolled.nibbles.length).toBeLessThanOrEqual(MAX_NIBBLES.buttonfish);
      expect(rolled.biteAfter).toBeGreaterThanOrEqual(FIRST_MOVE_MS[0]);
      expect(rolled.biteAfter).toBeLessThanOrEqual(
        FIRST_MOVE_MS[1] + MAX_NIBBLES.buttonfish * (NIBBLE_MS + AFTER_NIBBLE_MS[1]),
      );
    }
  });

  it('a cast rolls the whole wait up front', () => {
    const waiting = cast(seasoned(), 1000, half);
    // `half` gives one nibble at the middle of the first range, then the
    // middle gap, then the bite.
    const nibbleAt = 1000 + (FIRST_MOVE_MS[0] + FIRST_MOVE_MS[1]) / 2;
    const biteAt = nibbleAt + NIBBLE_MS + (AFTER_NIBBLE_MS[0] + AFTER_NIBBLE_MS[1]) / 2;
    expect(waiting.phase).toEqual({
      kind: 'waiting',
      castAt: 1000,
      fish: 'minnow',
      nibbles: [nibbleAt],
      biteAt,
      biteEndsAt: biteAt + HOOK_WINDOW_MS.minnow,
    });
  });

  it('the bobber twitches for each nibble and goes under at the bite', () => {
    const waiting = cast(seasoned(), 0, half);
    if (waiting.phase.kind !== 'waiting') throw new Error('not waiting');
    const { nibbles, biteAt, biteEndsAt } = waiting.phase;
    const nibbleAt = nibbles[0] ?? 0;

    expect(isNibbling(waiting.phase, nibbleAt - 1)).toBe(false);
    expect(isNibbling(waiting.phase, nibbleAt)).toBe(true);
    expect(isNibbling(waiting.phase, nibbleAt + NIBBLE_MS - 1)).toBe(true);
    expect(isNibbling(waiting.phase, nibbleAt + NIBBLE_MS)).toBe(false);
    // A nibble is not a bite: the state does not change.
    expect(tick(waiting, nibbleAt + 10)).toBe(waiting);

    expect(tick(waiting, biteAt - 1)).toBe(waiting);
    const biting = tick(waiting, biteAt);
    expect(biting.phase).toEqual({
      kind: 'biting',
      castAt: 0,
      fish: 'minnow',
      biteAt,
      endsAt: biteEndsAt,
    });
    expect(tick(biting, biteEndsAt - 1)).toBe(biting);
    expect(tick(biting, biteEndsAt).phase.kind).toBe('idle');
  });

  it('until the first catch the player gets fewer nibbles and a longer bite', () => {
    const start = initialState();
    expect(isBeginner(start)).toBe(true);
    expect(isBeginner(seasoned())).toBe(false);

    const rolled = rollCast(() => 0.999999, 'minnow', true);
    expect(rolled.nibbles).toHaveLength(BEGINNER_MAX_NIBBLES);
    expect(rolled.hookWindow).toBe(BEGINNER_HOOK_WINDOW_MS);
    expect(BEGINNER_HOOK_WINDOW_MS).toBeGreaterThan(HOOK_WINDOW_MS.minnow);

    const waiting = cast(start, 0, low);
    expect(waiting.phase).toMatchObject({
      biteAt: BITE,
      biteEndsAt: BITE + BEGINNER_HOOK_WINDOW_MS,
    });
  });
});

describe('hooking', () => {
  const waiting = cast(seasoned(), 0, half);
  if (waiting.phase.kind !== 'waiting') throw new Error('not waiting');
  const { nibbles, biteAt, biteEndsAt } = waiting.phase;
  const nibbleAt = nibbles[0] ?? 0;

  it('a strike while the bobber is under hooks the fish and starts the fight', () => {
    for (const at of [biteAt, biteAt + 400, biteEndsAt - 1]) {
      const after = hook(waiting, at, low);
      expect(after.phase).toMatchObject({
        kind: 'fighting',
        fish: 'minnow',
        hookedAt: at,
        since: at,
        distance: FIGHT_START,
        tension: 0,
        holding: false,
        gentle: false,
      });
      // Hooking is not catching: nothing is in the basket yet.
      expect(after.basket.minnow).toBe(0);
      expect(after.lastOutcome).toBeNull();
    }
  });

  it('a strike before anything has happened scares the fish off', () => {
    const after = hook(waiting, 1000, low);
    expect(after.phase).toEqual({ kind: 'idle' });
    expect(after.lastOutcome).toEqual({ kind: 'missed', at: 1000, why: 'spooked' });
  });

  it('a strike at a nibble scares the fish off', () => {
    const after = hook(waiting, nibbleAt + 150, low);
    expect(after.phase).toEqual({ kind: 'idle' });
    expect(after.lastOutcome).toEqual({ kind: 'missed', at: nibbleAt + 150, why: 'spooked' });
  });

  it('a strike between the nibble and the bite scares the fish off', () => {
    const after = hook(waiting, biteAt - 1, low);
    expect(after.lastOutcome).toEqual({ kind: 'missed', at: biteAt - 1, why: 'spooked' });
  });

  it('with no strike the bite runs out and the fish gets away', () => {
    const after = tick(waiting, biteEndsAt);
    expect(after.phase).toEqual({ kind: 'idle' });
    expect(after.lastOutcome).toEqual({ kind: 'missed', at: biteEndsAt, why: 'away' });
  });

  it('a strike after the bite has run out is a miss, not a hook', () => {
    const late = hook(waiting, biteEndsAt, low);
    expect(late.phase.kind).toBe('idle');
    expect(late.lastOutcome).toEqual({ kind: 'missed', at: biteEndsAt, why: 'away' });
  });

  it('a very late clock reading resolves the cast as one miss', () => {
    const later = tick(waiting, 60_000);
    expect(later.phase.kind).toBe('idle');
    expect(later.lastOutcome).toEqual({ kind: 'missed', at: biteEndsAt, why: 'away' });
    expect(tick(later, 120_000)).toBe(later);
  });

  it('a double tap on Cast does not scare the fish: Hook waits for the bobber to land', () => {
    expect(hook(waiting, HOOK_SETTLE_MS - 1, low)).toBe(waiting);
    expect(cast(waiting, 10, low)).toBe(waiting);
    // The fish can still be hooked afterwards.
    expect(hook(waiting, biteAt + 10, low).phase.kind).toBe('fighting');
  });

  it('a strike with no line in the water does nothing', () => {
    const idle = seasoned();
    expect(hook(idle, 100, low)).toBe(idle);
  });

  it('a second strike during the fight does nothing', () => {
    const fight = hook(waiting, biteAt + 10, low);
    expect(hook(fight, biteAt + 20, low)).toBe(fight);
  });

  it('rolls the size and the pulls at the hook', () => {
    const small = fighting(hook(waiting, biteAt, low));
    expect(small.sizeCm).toBe(SIZE_CM.minnow[0]);
    expect(small.pulls).toHaveLength(PULLS_ROLLED);
    expect(small.pulls[0]).toEqual({
      from: biteAt + FIGHT.minnow.firstPullMs[0],
      to: biteAt + FIGHT.minnow.firstPullMs[0] + FIGHT.minnow.pullMs[0],
    });
    const big = fighting(hook(waiting, biteAt, () => 0.999999));
    expect(big.sizeCm).toBe(SIZE_CM.minnow[1]);
  });
});

describe('fish sizes and pulls', () => {
  it('sizes stay inside the range for the fish, and big ones are rare', () => {
    for (const fish of ['minnow', 'buttonfish'] as const) {
      const [min, max] = SIZE_CM[fish];
      expect(rollSizeCm(low, fish)).toBe(min);
      expect(rollSizeCm(() => 0.999999, fish)).toBe(max);
      expect(rollSizeCm(half, fish)).toBeLessThan((min + max) / 2);
      expect(rollSizeCm(() => Number.NaN, fish)).toBe(min);
    }
  });

  it('pulls come in order with calm water between them', () => {
    const pulls = rollPulls(rolls(0.2, 0.9, 0.1, 0.5, 0.7, 0.3), FIGHT.buttonfish, 5000);
    expect(pulls).toHaveLength(PULLS_ROLLED);
    expect(pulls[0]?.from).toBeGreaterThanOrEqual(5000 + FIGHT.buttonfish.firstPullMs[0]);
    for (let i = 0; i < pulls.length; i += 1) {
      const pull = pulls[i];
      const next = pulls[i + 1];
      if (!pull) continue;
      expect(pull.to - pull.from).toBeGreaterThanOrEqual(FIGHT.buttonfish.pullMs[0]);
      expect(pull.to - pull.from).toBeLessThanOrEqual(FIGHT.buttonfish.pullMs[1]);
      if (next) expect(next.from - pull.to).toBeGreaterThanOrEqual(FIGHT.buttonfish.calmMs[0]);
    }
  });

  it('a Buttonfish pulls harder and more often than a minnow', () => {
    expect(FIGHT.buttonfish.pullStrainPerS).toBeGreaterThan(FIGHT.minnow.pullStrainPerS);
    expect(FIGHT.buttonfish.calmMs[1]).toBeLessThan(FIGHT.minnow.calmMs[1]);
    expect(FIGHT.buttonfish.pullMs[1]).toBeGreaterThan(FIGHT.minnow.pullMs[1]);
    expect(GENTLE_FIGHT.pullStrainPerS).toBeLessThan(FIGHT.minnow.pullStrainPerS);
    expect(GENTLE_FIGHT.firstPullMs[0]).toBeGreaterThanOrEqual(FIGHT.minnow.firstPullMs[1]);
  });
});

describe('the fight', () => {
  // A Buttonfish hooked at HOOKED, with every roll at its lowest: it pulls
  // from 800 to 1400 ms after the hook, rests for 800 ms, and pulls again.
  const start = hooked(deep());
  const HOOKED = fighting(start).hookedAt;
  const tuning = FIGHT.buttonfish;
  const firstPull = fighting(start).pulls[0] ?? { from: 0, to: 0 };

  it('starts out at the far end with a slack line and the button up', () => {
    expect(fightAt(fighting(start), HOOKED)).toEqual({
      distance: FIGHT_START,
      tension: 0,
      pulling: false,
      end: null,
    });
    expect(firstPull).toEqual({ from: HOOKED + 800, to: HOOKED + 1400 });
  });

  it('holding reels the fish in and loads the line', () => {
    const held = holdStart(start, HOOKED);
    expect(fighting(held).holding).toBe(true);
    const reading = fightAt(fighting(held), HOOKED + 500);
    expect(reading.distance).toBeCloseTo(FIGHT_START - tuning.reelPerS * 0.5);
    expect(reading.tension).toBeCloseTo(tuning.strainPerS * 0.5);
    expect(reading.pulling).toBe(false);
  });

  it('letting go eases the line and lets the fish swim back out slowly', () => {
    const held = holdStart(start, HOOKED);
    const let_go = holdEnd(held, HOOKED + 500);
    expect(fighting(let_go)).toMatchObject({ holding: false, since: HOOKED + 500 });
    const reading = fightAt(fighting(let_go), HOOKED + 600);
    expect(reading.distance).toBeCloseTo(
      FIGHT_START - tuning.reelPerS * 0.5 + tuning.driftPerS * 0.1,
    );
    expect(reading.tension).toBeCloseTo(tuning.strainPerS * 0.5 - tuning.easePerS * 0.1);
    // A slack line stays slack: tension does not go below nothing.
    expect(fightAt(fighting(let_go), HOOKED + 790).tension).toBe(0);
  });

  it('during a pull the line loads much faster and the fish gains ground', () => {
    const held = holdStart(start, firstPull.from);
    const reading = fightAt(fighting(held), firstPull.from + 200);
    expect(reading.pulling).toBe(true);
    expect(reading.tension).toBeCloseTo(tuning.pullStrainPerS * 0.2);
    expect(reading.distance).toBeGreaterThan(fightAt(fighting(held), firstPull.from).distance);
    expect(tuning.pullStrainPerS).toBeGreaterThan(tuning.strainPerS * 4);

    // With the button up the fish runs further, but the line is safe.
    const loose = fightAt(fighting(start), firstPull.from + 200);
    expect(loose.pulling).toBe(true);
    expect(loose.tension).toBe(0);
    expect(loose.distance).toBeGreaterThan(reading.distance);
  });

  it('holding through a pull snaps the line when tension reaches 1', () => {
    const held = holdStart(start, HOOKED);
    const tensionAtPull = tuning.strainPerS * 0.8;
    const snapAt = firstPull.from + ((1 - tensionAtPull) / tuning.pullStrainPerS) * 1000;

    const before = tick(held, snapAt - 1);
    expect(before).toBe(held);
    expect(fightAt(fighting(held), snapAt - 1).tension).toBeLessThan(1);

    const after = tick(held, snapAt + 1);
    expect(after.phase).toEqual({ kind: 'idle' });
    expect(after.lastOutcome?.kind).toBe('missed');
    expect(after.lastOutcome).toMatchObject({ why: 'snapped' });
    expect(after.lastOutcome?.at).toBeCloseTo(snapAt);
    expect(after.basket).toEqual(start.basket);
  });

  it('a fish nobody reels swims out of reach and gets away', () => {
    // Calm 800 ms, pull 600 ms, calm 800 ms, pull 600 ms, calm 800 ms, then
    // the third pull carries it over the line.
    const drift = tuning.driftPerS * 0.8;
    const run = tuning.pullPerS * 0.6;
    const left = FIGHT_ESCAPE - FIGHT_START - 3 * drift - 2 * run;
    const escapeAt = HOOKED + 3 * 800 + 2 * 600 + (left / tuning.pullPerS) * 1000;

    expect(tick(start, escapeAt - 1)).toBe(start);
    expect(fightAt(fighting(start), escapeAt - 1).distance).toBeLessThan(FIGHT_ESCAPE);
    const after = tick(start, escapeAt + 1);
    expect(after.phase).toEqual({ kind: 'idle' });
    expect(after.lastOutcome).toMatchObject({ kind: 'missed', why: 'escaped' });
    expect(after.lastOutcome?.at).toBeCloseTo(escapeAt);
  });

  it('reeling the fish all the way in catches it, with its size', () => {
    const { state, now } = fightWell(start, HOOKED);
    expect(state.phase).toEqual({ kind: 'idle' });
    expect(state.basket).toEqual({ minnow: 0, buttonfish: 1 });
    expect(state.caught.buttonfish).toBe(1);
    expect(state.lastOutcome).toMatchObject({
      kind: 'caught',
      fish: 'buttonfish',
      sizeCm: SIZE_CM.buttonfish[0],
      newBest: false,
    });
    expect(state.lastOutcome?.at).toBeLessThanOrEqual(now);
    expect(state.best.buttonfish).toBe(SIZE_CM.buttonfish[0]);
    // A good fight with a Buttonfish takes a few seconds, not an instant.
    expect(now - HOOKED).toBeGreaterThan(3000);
  });

  it('the catch lands at the exact moment the fish reaches the dock', () => {
    // A first fish, held from the hook: 1500 ms calm, a 600 ms pull that a
    // beginner can hold through, then calm until it is in.
    const first = hooked(initialState());
    const at = fighting(first).hookedAt;
    expect(fighting(first).gentle).toBe(true);
    const held = holdStart(first, at);
    const afterCalm = FIGHT_START - GENTLE_FIGHT.reelPerS * 1.5;
    const afterPull = afterCalm + GENTLE_FIGHT.pullHeldPerS * 0.6;
    const landAt = at + 2100 + (afterPull / GENTLE_FIGHT.reelPerS) * 1000;

    expect(tick(held, landAt - 1)).toBe(held);
    const landed = tick(held, landAt + 1);
    expect(landed.lastOutcome).toMatchObject({ kind: 'caught', fish: 'minnow' });
    expect(landed.lastOutcome?.at).toBeCloseTo(landAt);
  });

  it('goes the same way however often the clock is read', () => {
    // One player, two screens: one draws a frame every 7 ms, the other only
    // looks when the button changes.
    const moves: Array<[number, 'down' | 'up']> = [
      [HOOKED + 120, 'down'],
      [HOOKED + 850, 'up'],
      [HOOKED + 1420, 'down'],
      [HOOKED + 2250, 'up'],
      [HOOKED + 2820, 'down'],
      [HOOKED + 3650, 'up'],
      [HOOKED + 4220, 'down'],
    ];
    const run = (frameMs: number | null) => {
      let state = start;
      let now = HOOKED;
      for (const [at, move] of [...moves, [HOOKED + 20_000, 'up'] as [number, 'up']]) {
        if (frameMs !== null) {
          while (now + frameMs < at) {
            now += frameMs;
            state = tick(state, now);
          }
        }
        now = at;
        state = move === 'down' ? holdStart(state, at) : holdEnd(state, at);
      }
      return state;
    };
    const smooth = run(7);
    const sparse = run(null);
    expect(smooth.lastOutcome?.kind).toBe('caught');
    expect(smooth.lastOutcome).toEqual(sparse.lastOutcome);
    expect(smooth).toEqual(sparse);
  });

  it('once the pulls run out the fish is tired and comes in', () => {
    const phase = fighting(start);
    const last = phase.pulls[phase.pulls.length - 1];
    expect(isPulling(phase, (last?.to ?? 0) + 1)).toBe(false);
    // Reeled to within a whisker and left alone, it drifts; held, it lands.
    const tired: GameState = {
      ...start,
      phase: { ...phase, since: (last?.to ?? 0) + 10, distance: 20, tension: 0, holding: true },
    };
    expect(tick(tired, (last?.to ?? 0) + 2000).lastOutcome?.kind).toBe('caught');
  });

  it('holding twice, or letting go twice, changes nothing', () => {
    const held = holdStart(start, HOOKED + 100);
    expect(holdStart(held, HOOKED + 200)).toBe(held);
    expect(holdEnd(start, HOOKED + 100)).toBe(start);
    const idle = seasoned();
    expect(holdStart(idle, 5)).toBe(idle);
    expect(holdEnd(idle, 5)).toBe(idle);
  });

  it('the first fight is gentle, and the next one is not', () => {
    const first = hooked(initialState());
    expect(fighting(first)).toMatchObject({ gentle: true, fish: 'minnow' });
    expect(fighting(first).pulls[0]?.from).toBe(
      fighting(first).hookedAt + GENTLE_FIGHT.firstPullMs[0],
    );
    const { state } = fightWell(first, fighting(first).hookedAt);
    expect(state.caught.minnow).toBe(1);
    expect(fighting(hooked({ ...state, lastOutcome: null })).gentle).toBe(false);
    // A beginner who loses the first fish still gets the gentle fight.
    const lost = tick(first, 60_000);
    expect(lost.lastOutcome).toMatchObject({ kind: 'missed', why: 'escaped' });
    expect(fighting(hooked({ ...lost, lastOutcome: null })).gentle).toBe(true);
  });
});

describe('personal bests', () => {
  /** Catch one minnow whose size roll is `luck`. */
  function catchSized(state: GameState, luck: number): GameState {
    // Rolls, in order: the nibble count, the first movement, then at the
    // hook the size, then the pulls.
    const waiting = cast({ ...state, lastOutcome: null }, 0, low);
    const fight = hook(waiting, BITE + 100, rolls(luck, 0));
    return fightWell(fight, BITE + 100).state;
  }

  it('the first fish of a kind sets the mark without beating one', () => {
    const first = catchSized(seasoned(), 0.5);
    expect(first.best.minnow).toBe(7);
    expect(first.lastOutcome).toMatchObject({ kind: 'caught', sizeCm: 7, newBest: false });
  });

  it('a bigger fish is a new best; a smaller or equal one is not', () => {
    const first = catchSized(seasoned(), 0.5);
    const bigger = catchSized(first, 0.9);
    expect(bigger.lastOutcome).toMatchObject({ sizeCm: 11, newBest: true });
    expect(bigger.best.minnow).toBe(11);

    const smaller = catchSized(bigger, 0.2);
    expect(smaller.lastOutcome).toMatchObject({ sizeCm: 5, newBest: false });
    expect(smaller.best.minnow).toBe(11);

    const same = catchSized(bigger, 0.9);
    expect(same.lastOutcome).toMatchObject({ sizeCm: 11, newBest: false });
  });

  it('each kind of fish keeps its own best, and size does not change the price', () => {
    const minnowFirst = catchSized(seasoned({ hasRod: true }), 0.999);
    const atDeep = selectSpot(minnowFirst, 'deep', 100_000);
    const both = catchSized(atDeep, 0);
    expect(both.best).toEqual({ minnow: SIZE_CM.minnow[1], buttonfish: SIZE_CM.buttonfish[0] });
    expect(sellBasket(both).coins).toBe(FISH_PRICE.minnow + FISH_PRICE.buttonfish);
  });
});

describe('the same game twice', () => {
  /** Play a fixed script against a seeded random source. */
  function replay(): GameState[] {
    let seed = 42;
    const rng: Rng = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed / 2_147_483_648;
    };
    const states: GameState[] = [];
    let state = seasoned({ hasRod: true });
    let now = 0;
    for (let i = 0; i < 12; i += 1) {
      now += 1000;
      state = selectSpot(state, i % 2 === 0 ? 'near' : 'deep', now);
      state = press(state, CAST, now, rng);
      if (state.phase.kind !== 'waiting') throw new Error('the cast did not start');
      // Every third cast strikes at the first movement; the rest wait.
      now =
        i % 3 === 0
          ? (state.phase.nibbles[0] ?? state.phase.biteAt) + 200
          : state.phase.biteAt + 200;
      state = press(state, HOOK, now, rng);
      // Reel in bursts of 900 ms with 500 ms rests, whatever the fish does.
      while (state.phase.kind === 'fighting') {
        state = press(state, REEL, now, rng);
        now += 900;
        state = release(state, now);
        now += 500;
        state = tick(state, now);
      }
      states.push(state);
    }
    return states;
  }

  it('is deterministic for a given random source and clock', () => {
    const first = replay();
    const second = replay();
    expect(second).toEqual(first);
    // The script is rough enough to see every kind of ending.
    const endings = new Set(
      first.map((state) =>
        state.lastOutcome?.kind === 'missed' ? state.lastOutcome.why : state.lastOutcome?.kind,
      ),
    );
    expect(endings.has('caught')).toBe(true);
    expect(endings.has('spooked')).toBe(true);
    expect(endings.has('snapped')).toBe(true);
  });
});

describe('pressing the main button', () => {
  // The button is redrawn once a frame, so a press can arrive after the
  // state has moved on. The press must do what the button showed.
  const waiting = cast(seasoned(), 0, low);
  const biting = tick(waiting, BITE);
  const windowEnd = BITE + HOOK_WINDOW_MS.minnow;
  const fight = hook(biting, BITE + 100, low);
  const HOOKED = BITE + 100;
  const caught = fightWell(fight, HOOKED);

  it('shows Cast, then Hook, then Reel', () => {
    expect(shownAction(seasoned(), 0)).toEqual(CAST);
    expect(shownAction(waiting, HOOK_SETTLE_MS)).toEqual(HOOK);
    expect(shownAction(biting, BITE)).toEqual(HOOK);
    expect(shownAction(fight, HOOKED)).toEqual(REEL);
    expect(shownAction(caught.state, caught.now + CAST_GUARD_MS)).toEqual(CAST);
  });

  it('shows Hook as not ready until the bobber has landed', () => {
    expect(shownAction(waiting, 0)).toEqual({ kind: 'hook', ready: false });
    expect(shownAction(waiting, HOOK_SETTLE_MS - 1)).toEqual({ kind: 'hook', ready: false });
    expect(shownAction(waiting, HOOK_SETTLE_MS)).toEqual(HOOK);
  });

  it('the bite does not change the button: the player has to read the bobber', () => {
    expect(shownAction(biting, BITE + 10)).toEqual(shownAction(waiting, BITE - 10));
  });

  it('shows Cast as not ready for the guard after a catch, and ready at once after a miss', () => {
    const at = caught.state.lastOutcome?.at ?? 0;
    expect(shownAction(caught.state, at)).toEqual({ kind: 'cast', ready: false });
    expect(shownAction(caught.state, at + CAST_GUARD_MS - 1)).toEqual({
      kind: 'cast',
      ready: false,
    });
    expect(shownAction(caught.state, at + CAST_GUARD_MS)).toEqual(CAST);
    expect(shownAction(tick(biting, windowEnd), windowEnd)).toEqual(CAST);
  });

  it('Cast casts', () => {
    expect(press(seasoned(), CAST, 0, low)).toEqual(waiting);
  });

  it('Hook pressed during the wait scares the fish off', () => {
    const after = press(waiting, HOOK, BITE - 200, low);
    expect(after.lastOutcome).toEqual({ kind: 'missed', at: BITE - 200, why: 'spooked' });
  });

  it('Hook pressed while it was drawn as not ready does nothing, even once the bobber has landed', () => {
    const shown = shownAction(waiting, HOOK_SETTLE_MS - 20);
    expect(shown.ready).toBe(false);
    expect(press(waiting, shown, HOOK_SETTLE_MS + 5, low)).toBe(waiting);
  });

  it('Hook pressed just as the bite begins hooks the fish, with no frame in between', () => {
    // The last frame drew the wait. The bobber went under 5 ms ago.
    const after = press(waiting, HOOK, BITE + 5, low);
    expect(after.phase).toMatchObject({ kind: 'fighting', hookedAt: BITE + 5 });
  });

  it('Hook inside the bite hooks; it does not catch', () => {
    const after = press(biting, HOOK, windowEnd - 1, low);
    expect(after.phase.kind).toBe('fighting');
    expect(after.basket.minnow).toBe(0);
  });

  it('Hook pressed just as the bite runs out is a miss, and does not cast again', () => {
    for (const late of [windowEnd, windowEnd + 40]) {
      const after = press(biting, HOOK, late, low);
      expect(after.phase).toEqual({ kind: 'idle' });
      expect(after.lastOutcome).toEqual({ kind: 'missed', at: windowEnd, why: 'away' });
      expect(after.basket.minnow).toBe(0);
    }
  });

  it('a press that began on Hook after the miss was drawn does not cast', () => {
    const drawn = tick(biting, windowEnd + 10);
    expect(shownAction(drawn, windowEnd + 10)).toEqual(CAST);
    expect(press(drawn, HOOK, windowEnd + 30, low)).toBe(drawn);
  });

  it('the press that hooks the fish does not also reel', () => {
    const after = press(biting, HOOK, BITE + 100, low);
    expect(fighting(after).holding).toBe(false);
    // A second press on Hook, before the button was redrawn, does nothing.
    expect(press(after, HOOK, BITE + 140, low)).toBe(after);
    // Only letting go of a press that began on Reel ends a hold.
    expect(release(after, BITE + 200)).toBe(after);
  });

  it('Reel holds from the press until the release', () => {
    const held = press(fight, REEL, HOOKED + 50, low);
    expect(fighting(held)).toMatchObject({ holding: true, since: HOOKED + 50 });
    const let_go = release(held, HOOKED + 450);
    expect(fighting(let_go)).toMatchObject({ holding: false, since: HOOKED + 450 });
    // 50 ms of drift before the press, then 400 ms of reeling.
    expect(fighting(let_go).distance).toBeCloseTo(
      FIGHT_START + FIGHT.minnow.driftPerS * 0.05 - FIGHT.minnow.reelPerS * 0.4,
    );
  });

  it('Reel pressed just after the fight ended does nothing, and does not cast', () => {
    // Snapped: holding from the hook through the first pull.
    const held = press(fight, REEL, HOOKED, low);
    const snapped = tick(held, HOOKED + 5000);
    expect(snapped.lastOutcome).toMatchObject({ why: 'snapped' });
    const snapAt = snapped.lastOutcome?.at ?? 0;
    // The last frame still drew "Hold to reel"; the press lands after the snap.
    const after = press(held, REEL, snapAt + 10, low);
    expect(after.phase).toEqual({ kind: 'idle' });
    expect(after.lastOutcome).toMatchObject({ kind: 'missed', why: 'snapped' });
    // Letting go afterwards changes nothing either.
    expect(release(after, snapAt + 60)).toBe(after);
  });

  it('Cast pressed straight after a catch does nothing until the guard has passed', () => {
    const at = caught.state.lastOutcome?.at ?? 0;
    expect(caught.state.basket.minnow).toBe(1);
    expect(canCast(caught.state, at + 100)).toBe(false);
    expect(press(caught.state, CAST, at + CAST_GUARD_MS - 1, low)).toBe(caught.state);
    expect(press(caught.state, CAST, at + CAST_GUARD_MS, low).phase.kind).toBe('waiting');
  });

  it('Cast shown as not ready does nothing, even once the guard has passed', () => {
    // The last frame drew Cast as unavailable. The guard ran out before the
    // next frame, and the press landed in between.
    const at = caught.state.lastOutcome?.at ?? 0;
    const shown = shownAction(caught.state, at + 200);
    expect(shown).toEqual({ kind: 'cast', ready: false });
    expect(press(caught.state, shown, at + CAST_GUARD_MS + 1, low)).toBe(caught.state);
    // Once it is drawn as ready, it casts.
    const ready = shownAction(caught.state, at + CAST_GUARD_MS + 1);
    expect(press(caught.state, ready, at + CAST_GUARD_MS + 2, low).phase.kind).toBe('waiting');
  });

  it('Cast pressed straight after a miss casts at once', () => {
    for (const missed of [
      press(biting, HOOK, windowEnd, low),
      press(waiting, HOOK, BITE - 300, low),
      tick(press(fight, REEL, HOOKED, low), HOOKED + 5000),
    ]) {
      const at = missed.lastOutcome?.at ?? 0;
      expect(missed.lastOutcome?.kind).toBe('missed');
      expect(press(missed, CAST, at, low).phase.kind).toBe('waiting');
    }
  });

  it('a press that began on Cast, with the fight drawn since, neither hooks nor reels', () => {
    expect(press(biting, CAST, BITE + 10, low)).toBe(biting);
    expect(press(fight, CAST, HOOKED + 10, low)).toBe(fight);
  });
});

describe('missing a fish', () => {
  /** A basket and some coins to lose, if a miss took anything. */
  const before = play().catchFish().catchFish().sell().catchFish().state;

  function expectNothingLost(after: GameState): void {
    expect(after.lastOutcome?.kind).toBe('missed');
    expect(after.phase.kind).toBe('idle');
    expect(after.coins).toBe(before.coins);
    expect(after.basket).toEqual(before.basket);
    expect(after.caught).toEqual(before.caught);
    expect(after.best).toEqual(before.best);
    expect(after.hasStall).toBe(before.hasStall);
    expect(after.hasRod).toBe(before.hasRod);
    // No waiting period after a miss: the very same instant works.
    const at = after.lastOutcome?.at ?? 0;
    expect(canCast(after, at)).toBe(true);
    expect(cast(after, at, low).phase.kind).toBe('waiting');
  }

  const waiting = cast(before, 100_000, half);
  if (waiting.phase.kind !== 'waiting') throw new Error('not waiting');
  const { nibbles, biteAt, biteEndsAt } = waiting.phase;

  it('starts from four coins and one minnow', () => {
    expect(before.coins).toBe(4);
    expect(before.basket).toEqual({ minnow: 1, buttonfish: 0 });
  });

  it('a spooked fish keeps the basket and the coins', () => {
    expectNothingLost(hook(waiting, (nibbles[0] ?? 0) + 100, low));
  });

  it('a bite nobody hooked keeps the basket and the coins', () => {
    expectNothingLost(tick(waiting, biteEndsAt));
  });

  it('a snapped line keeps the basket and the coins', () => {
    const held = holdStart(hook(waiting, biteAt + 50, low), biteAt + 50);
    const after = tick(held, biteAt + 10_000);
    expect(after.lastOutcome).toMatchObject({ why: 'snapped' });
    expectNothingLost(after);
  });

  it('a fish that got away keeps the basket and the coins', () => {
    const after = tick(hook(waiting, biteAt + 50, low), biteAt + 60_000);
    expect(after.lastOutcome).toMatchObject({ why: 'escaped' });
    expectNothingLost(after);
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
    const waiting = cast({ ...initialState(), coins: 6 }, 0, low);
    const bought = buy(waiting, 'rod');
    expect(bought.hasRod).toBe(true);
    expect(bought.spot).toBe('near');
    const { state } = fightWell(hook(bought, BITE + 10, low), BITE + 10);
    expect(state.basket).toEqual({ minnow: 1, buttonfish: 0 });
  });

  it('the spot cannot change while a line is in the water or a fish is on it', () => {
    const waiting = cast(seasoned({ hasRod: true }), 0, low);
    expect(selectSpot(waiting, 'deep', 10)).toBe(waiting);
    const fight = hook(waiting, BITE + 10, low);
    expect(selectSpot(fight, 'deep', BITE + 20)).toBe(fight);
  });
});

describe('selling', () => {
  it('an empty basket sells for nothing and changes nothing', () => {
    const state = initialState();
    expect(sellBasket(state)).toBe(state);
  });

  it('selling and buying do not disturb a cast or a fight in progress', () => {
    const start: GameState = { ...initialState(), basket: { minnow: 3, buttonfish: 0 } };
    const waiting = cast(start, 0, low);
    const sold = sellBasket(waiting);
    expect(sold.coins).toBe(6);
    expect(sold.phase).toBe(waiting.phase);
    const bought = buy(sold, 'stall');
    expect(bought.phase).toBe(waiting.phase);

    const fight = hook(bought, BITE + 10, low);
    const { state } = fightWell(fight, BITE + 10);
    expect(state.basket.minnow).toBe(1);
  });
});
