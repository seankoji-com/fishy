import { sellEgg } from './dive';
import { describe, expect, it } from 'vitest';
import {
  CROPS,
  DAY_MS,
  capacity,
  crops,
  newFarm,
  pickEgg,
  serveDish,
  sideDish,
  sleep,
  type Farm,
} from './farm';
import { fromSave, toSave } from './save';
import { reef } from './reef';
import {
  APPROACH_MS,
  BETWEEN_VISITS_MS,
  BEGINNER_HOOK_WINDOW_MS,
  EARLY_MAX_VISITORS,
  FIGHT,
  FIGHT_ESCAPE,
  FIGHT_START,
  FIRST_CUSTOMER_MS,
  FIRST_MOVE_MS,
  FISH_PRICE,
  GENTLE_FIGHT,
  HOOK_SETTLE_MS,
  HOOK_WINDOW_MS,
  FULL_CASTS_FROM,
  MAX_VISITORS,
  NIBBLE_MS,
  NO_BITE_CHANCE,
  ORDERS,
  PLACE_X,
  SPOT_FISH,
  PULLS_ROLLED,
  purchaseCost,
  biteFish,
  visitingPet,
  basketCount,
  RELEASE_MS,
  SIZE_CM,
  STALL_ORDER,
  THINGS,
  TIDDLER_UNDER_MS,
  VISIT_MS,
  buy,
  buySeaRod,
  changeGear,
  inScuba,
  buyHouse,
  tend,
  pickApple,
  improve,
  startShift,
  walkHome,
  walkStart,
  walkEnd,
  walkTo,
  WALK_SPEED,
  timeLeft,
  catX,
  canWalk,
  canBuy,
  canCast,
  canFill,
  cast,
  castLevel,
  dipAt,
  fightAt,
  fightMove,
  fightRest,
  followerAt,
  holdEnd,
  holdStart,
  hook,
  initialState,
  isBeginner,
  isPulling,
  isSpotOpen,
  owns,
  press,
  release,
  rollCast,
  rollCrowd,
  rollPulls,
  rollSizeCm,
  selectSpot,
  servable,
  serve,
  shownAction,
  standingAt,
  stow,
  tick,
  visitorAt,
  type FightingPhase,
  type GameState,
  type OrderId,
  type PlaceId,
  type PurchaseId,
  type Rng,
  type ShownAction,
  type SpotId,
  type WaitingPhase,
} from './rules';
import {
  castDice,
  fightWell,
  fresh,
  goTo,
  half,
  low,
  rolls,
  seasoned,
  seeded,
  sellTo,
  stowCatch,
  withCustomers,
} from './test-helpers';

const CAST: ShownAction = { kind: 'cast', ready: true };
describe('sunset and the walk home', () => {
  const shift = startShift(initialState(), 0);
  const held = {
    ...shift,
    carrying: { fish: 'minnow' as const, sizeCm: 6 },
    caught: { minnow: 1, buttonfish: 0 },
  };
  const crossing = DAY_MS - 500;
  const casting = cast(shift, crossing, low);
  const biting = cast(shift, DAY_MS - 2000, low);
  const fighting = holdStart(hook(biting, crossing, low), crossing);

  it('closes the queue and unhooked casts at zero, never the pier', () => {
    expect(tick(biting, DAY_MS - 1).phase.kind).toBe('biting');
    expect(hook(biting, DAY_MS, low).phase.kind).toBe('idle');
    expect(cast(shift, DAY_MS, low).phase.kind).toBe('idle');
    const due = { ...shift, crowd: { ...shift.crowd, nextAt: DAY_MS } };
    expect(tick(due, DAY_MS).crowd).toMatchObject({ nextId: 1, nextAt: null, left: [] });
    const night = tick(casting, DAY_MS);
    expect(night.crowd.left.map((each) => each.served)).toEqual([false, false]);
    expect(night.crowd.queue).toEqual([]);
    expect(night.phase.kind).toBe('idle');
    expect(night.onPier).toBe(true);
    expect(tick(night, DAY_MS + 60000)).toBe(night);
  });

  it('gives the same night in small steps and one late frame', () => {
    expect(tick(fighting, DAY_MS).phase.kind).toBe('fighting');
    expect(tick(fighting, DAY_MS + 60000).carrying?.fish).toBe('minnow');
    for (const start of [
      shift,
      casting,
      biting,
      fighting,
      held,
      walkStart(held, -1, crossing),
      walkHome(held, crossing),
    ]) {
      let stepped = start;
      for (let at = crossing; at <= DAY_MS + 5000; at += 10) stepped = tick(stepped, at);
      expect(tick(start, DAY_MS + 60000)).toEqual(stepped);
    }
  });

  it('completes a requested walk through sunset, but leaves an ordinary walker on the pier', () => {
    const going = tick(walkHome(held, crossing), DAY_MS);
    expect(going).toMatchObject({
      onPier: true,
      carrying: held.carrying,
      walk: { home: true },
      farm: { remainingMs: 0 },
    });
    expect(tick(going, DAY_MS + 2000)).toMatchObject({
      onPier: false,
      carrying: null,
      basket: { minnow: 1 },
      farm: { remainingMs: 0 },
    });
    const ordinary = tick(walkTo(held, 'stall', crossing), DAY_MS + 2000);
    expect(ordinary).toMatchObject({ onPier: true, carrying: held.carrying, x: PLACE_X.stall });
  });

  it('reload ends a night fight without awarding a catch or opening another day', () => {
    const saved = toSave(tick(fighting, DAY_MS));
    const restored = startShift(fromSave(saved)!, 0);
    expect(restored).toMatchObject({
      onPier: true,
      phase: { kind: 'idle' },
      carrying: null,
      caught: { minnow: 0 },
      farm: { remainingMs: 0 },
    });
    expect(shownAction(restored, 1000)).toEqual({ kind: 'home', ready: true });
  });

  it('lets the cat walk a minute later and requires a fresh press at the stall', () => {
    const now = DAY_MS + 60000;
    const atStall = tick(walkStart(held, -1, now), now + 3000);
    expect(atStall.onPier).toBe(true);
    expect(canWalk(atStall, -1, now + 3000)).toBe(true);
    expect(shownAction(atStall, now + 3000)).toEqual({ kind: 'home', ready: true });
    expect(walkStart(atStall, -1, now + 3000, false, false)).toBe(atStall);
    const back = tick(walkStart(atStall, 1, now + 3000), now + 6000);
    expect(back.x).toBe(PLACE_X.edge);
    const tapped = tick(walkTo(back, 'stall', now + 6000), now + 9000);
    expect(tapped).toMatchObject({ onPier: true, carrying: held.carrying });
    const home = walkStart(tapped, -1, now + 9000);
    expect(home).toMatchObject({
      onPier: false,
      carrying: null,
      basket: { minnow: 1 },
      dayEndsAt: null,
    });
    expect(walkHome(home, now + 10000)).toBe(home);
  });

  it('charges until arrival or cancellation and rejects requests with a line out', () => {
    expect(walkHome(casting, crossing)).toBe(casting);
    expect(walkHome(fighting, crossing)).toBe(fighting);
    const going = walkHome(held, 100);
    expect(walkEnd(going, 200)).toBe(going);
    const home = tick(going, DAY_MS + 1);
    expect(home.onPier).toBe(false);
    expect(timeLeft(home, DAY_MS + 1)).toBe(
      Math.ceil(DAY_MS - 100 - (PLACE_X.edge * 1000) / WALK_SPEED),
    );
    const reversed = walkStart(going, 1, 1100);
    expect(catX(reversed, 1100)).toBe(PLACE_X.edge - WALK_SPEED);
    for (const stopped of [
      reversed,
      walkTo(going, 'stall', 1100),
      press(going, shownAction(going, 1100), 1100, low),
    ]) {
      expect(tick(stopped, 5000)).toMatchObject({
        onPier: true,
        farm: { remainingMs: DAY_MS - 5000 },
      });
    }
  });
});

describe('Timed days and home upgrades', () => {
  it('serves past six up to the deadline and starts fresh after a quiet day', () => {
    const base = initialState();
    const shift = startShift(
      withCustomers(
        {
          ...base,
          x: PLACE_X.stall,
          basket: { minnow: 1, buttonfish: 0 },
          farm: { ...base.farm, sales: 6 },
        },
        0,
        'minnow',
      ),
      0,
    );
    const seventh = serve(shift, shift.crowd.queue[0]!.id, DAY_MS - 1);
    expect(seventh.farm).toMatchObject({ sales: 7, earnings: 1 });
    expect(fromSave(toSave(seventh))?.farm.sales).toBe(7);
    expect(serve(shift, shift.crowd.queue[0]!.id, DAY_MS).coins).toBe(0);
    const ended = tick(startShift({ ...base, carrying: { fish: 'minnow', sizeCm: 6 } }, 0), DAY_MS);
    expect(ended.basket.minnow).toBe(0);
    expect(ended.carrying?.fish).toBe('minnow');
    expect(sleep(ended.farm, low)).toMatchObject({ day: 2, sales: 0, remainingMs: DAY_MS });
    expect(cast(ended, DAY_MS, low).phase.kind).toBe('idle');
    const saved = fromSave(toSave(tick(startShift(base, 100), 6100)))!;
    expect(startShift(saved, 400).dayEndsAt).toBe(DAY_MS - 6000 + 400);
  });
  it('buys an empty house, two rows and three individual chickens with exact balances', () => {
    const start = { ...initialState(), coins: 35 };
    expect(improve(start, 'tree')).toBe(start);
    const home = buyHouse(start);
    expect(home.farm).toMatchObject({ house: true, plots: [], owned: [], chickens: 0 });
    expect(improve(home, 'chicken', low)).toBe(home);
    const barn = improve(home, 'barn');
    expect(barn.coins).toBe(21);
    expect(improve(barn, 'barn')).toBe(barn);
    const flock = improve(improve(improve(barn, 'chicken', low), 'chicken', low), 'chicken', low);
    expect(flock.coins).toBe(12);
    expect(flock.farm.chickens).toBe(3);
    expect(improve(flock, 'chicken', low)).toBe(flock);
    const row = improve(flock, 'garden');
    expect(row.farm.plots.length).toBe(4);
    const full = improve(row, 'garden');
    expect(full.coins).toBe(0);
    expect(full.farm.plots.length).toBe(8);
    const rich = { ...full, coins: 10 };
    expect(improve(rich, 'garden')).toBe(rich);
    expect(fromSave(toSave(full))).toEqual(full);
    expect(fromSave({ ...toSave(full), farm: { ...full.farm, chickens: 4 } })).toBeNull();
    expect(reef(full)).toEqual(reef(start));
  });
  it('lays independently after one to three nights and only rerolls hens that laid', () => {
    const barn = improve(buyHouse({ ...initialState(), coins: 23 }), 'barn');
    const flock = improve(
      improve(improve(barn, 'chicken', low), 'chicken', () => 0.5),
      'chicken',
      () => 0.99,
    );
    expect(flock.farm.layIn).toEqual([1, 2, 3]);
    const rolls = [0.99, 0.5, 0];
    const dawn = (farm: typeof flock.farm) =>
      sleep({ ...farm, remainingMs: 0 }, () => rolls.shift()!);
    expect(sleep(flock.farm, () => rolls.shift()!)).toBe(flock.farm);
    const first = dawn(flock.farm);
    expect(first).toMatchObject({ eggs: 0, laid: 1, layIn: [3, 1, 2] });
    const saved = fromSave(toSave({ ...flock, farm: first }))!;
    expect(saved.farm).toEqual(first);
    const second = dawn(saved.farm);
    expect(second).toMatchObject({ laid: 2, layIn: [2, 2, 1] });
    const third = dawn(second);
    expect(third).toMatchObject({ laid: 3, layIn: [1, 1, 1] });
    expect(sleep({ ...third, remainingMs: 0 }, low)).toMatchObject({ laid: 6, layIn: [1, 1, 1] });
    const v9 = { ...toSave(flock), v: 9 };
    expect(fromSave(v9)?.farm).toMatchObject({ eggs: 0, laid: 0, layIn: [1, 2, 3] });
    for (const invalid of [
      { layIn: [1, 2] },
      { layIn: [0, 1, 4] },
      { eggs: -1 },
      { laid: -1 },
      { laid: 1.5 },
    ]) {
      expect(fromSave({ ...toSave(flock), farm: { ...first, ...invalid } })).toBeNull();
    }
  });
  it('leaves eggs in the barn until the cat picks them up, one at a time', () => {
    const hen = improve(
      improve(buyHouse({ ...initialState(), coins: 77 }), 'barn'),
      'chicken',
      low,
    );
    const morning = sleep({ ...hen.farm, remainingMs: 0 }, low);
    expect(morning).toMatchObject({ laid: 1, eggs: 0 });
    expect(sellEgg({ ...hen, farm: morning }).farm).toBe(morning);
    const picked = pickEgg(morning);
    expect(picked).toMatchObject({ laid: 0, eggs: 1 });
    expect(pickEgg(picked)).toBe(picked);
    expect(sellEgg({ ...hen, farm: picked })).toMatchObject({ coins: hen.coins + 1 });
    // A version 11 save had no eggs on the floor; its basket of eggs is kept.
    const old: Partial<typeof picked> = { ...picked, eggs: 2 };
    delete old.laid;
    const v11 = fromSave({ ...toSave(hen), v: 11, farm: old });
    expect(v11?.farm).toMatchObject({ eggs: 2, laid: 0 });
    expect(fromSave({ ...toSave(hen), farm: { ...newFarm(), laid: 1 } })).toBeNull();
  });
  it('sells an egg only once without spending dive ingredients', () => {
    const hen = improve(
      improve(buyHouse({ ...initialState(), coins: 77 }), 'barn'),
      'chicken',
      low,
    );
    const ripe = { ...hen, farm: pickEgg(sleep({ ...hen.farm, remainingMs: 0 }, low)) };
    const ready = improve(improve(ripe, 'suit'), 'restaurant');
    const sold = sellEgg(ready);
    expect(sold).toMatchObject({ coins: 1, farm: { eggs: 0, earnings: 1 } });
    expect(sellEgg(sold)).toBe(sold);
    const dinner = { ...ready, farm: { ...ready.farm, remainingMs: 0, haul: ['prawn'] as const } };
    expect(sellEgg(dinner)).toMatchObject({ coins: 1, farm: { eggs: 0, haul: ['prawn'] } });
  });
  it('sells each crop for its seed cost plus one without a restaurant', () => {
    const row = improve(buyHouse({ ...initialState(), coins: 13 }), 'garden');
    const planted = tend(tend(row, 0, 'carrot'), 1, 'melon');
    expect(planted.coins).toBe(0);
    expect(reef(planted)).toEqual(reef(row));
    expect(tend(planted, 2, 'carrot')).toBe(planted);
    const next = { ...planted, farm: sleep({ ...planted.farm, sales: 1 }, low) };
    const picked = tend(next, 0, 'melon');
    expect(picked.coins).toBe(2);
    const sold = tend({ ...picked, farm: sleep({ ...picked.farm, sales: 1 }, low) }, 1, 'carrot');
    expect(sold.coins).toBe(5);
    expect(sold.farm).toMatchObject({ carrots: 0, melons: 0, harvested: 2, earnings: 3 });
  });
  it('rain on day three ripens the banana bunch one night early', () => {
    expect(CROPS).toEqual(['carrot', 'capsicum', 'melon', 'cucumber', 'banana']);
    expect([crops.capsicum.nights, crops.cucumber.nights, crops.banana.nights]).toEqual([2, 3, 5]);
    expect(crops.banana.yield).toBe(6);
    const row = improve(buyHouse({ ...initialState(), coins: 22 }), 'garden');
    let state = tend(tend(tend(row, 0, 'capsicum'), 1, 'cucumber'), 2, 'banana');
    expect(state.coins).toBe(22 - 4 - 6 - 2 - 3 - 4);
    const night = (s: typeof state) => ({ ...s, farm: sleep({ ...s.farm, sales: 1 }, low) });
    const ripeAfter = (s: typeof state) => s.farm.plots.slice(0, 3).map((p) => p?.nights === 0);
    const seen: boolean[][] = [];
    for (let n = 1; n <= 5; n++) {
      state = night(state);
      seen.push(ripeAfter(state));
    }
    expect(seen.map((r) => r.indexOf(true) >= 0 && r)).toEqual([
      false,
      [true, false, false],
      [true, true, false],
      [true, true, true],
      [true, true, true],
    ]);
    // Without a restaurant each picking sells at once: a bunch of bananas for 12 coins.
    const sold = tend(state, 2, 'carrot');
    expect(sold.coins - state.coins).toBe(12);
    expect(sold.farm).toMatchObject({ bananas: 0, harvested: 1 });
    expect(tend(state, 0, 'carrot').coins - state.coins).toBe(crops.capsicum.sells);
    expect(tend(state, 1, 'carrot').coins - state.coins).toBe(crops.cucumber.sells);
    // With one they are kept: all six bananas, and nothing goes with a pier sale.
    const kitchen = { ...state, farm: { ...state.farm, owned: ['suit', 'restaurant'] as const } };
    const kept = tend(tend(tend(kitchen, 2, 'carrot'), 1, 'carrot'), 0, 'carrot');
    expect(kept.coins).toBe(kitchen.coins);
    expect(kept.farm).toMatchObject({ bananas: 6, cucumbers: 1, capsicums: 1, harvested: 3 });
    expect(sideDish(kept.farm)).toBeNull();
    const served = serveDish(serveDish(kept.farm));
    expect(served).toMatchObject({ cucumbers: 1, capsicums: 1, bananas: 6 });
    expect(sideDish(served)).toBeNull();
    expect(fromSave(toSave({ ...kept, farm: served }))?.farm).toEqual(served);
    // A save from before version 12 cannot hold the new crops, and gets none.
    const v11 = { ...toSave(row), v: 11, farm: { ...row.farm } } as { farm: Partial<Farm> };
    delete v11.farm.bananas;
    expect(fromSave({ ...v11, v: 11 })?.farm).toMatchObject({ bananas: 0, cucumbers: 0 });
    const bad = { ...row.farm, plots: [{ crop: 'banana', nights: 0 }, null, null, null] };
    expect(fromSave({ ...toSave(row), v: 11, farm: bad })).toBeNull();
    expect(fromSave({ ...toSave(row), farm: { ...row.farm, bananas: 7 } })).toBeNull();
  });
  it('sells one apple per pick and refills the tree only at dawn', () => {
    const tree = improve(buyHouse({ ...initialState(), coins: 12 }), 'tree');
    expect(pickApple(tree)).toBe(tree);
    const ripe = { ...tree, farm: sleep({ ...tree.farm, sales: 1 }, low) };
    const one = pickApple(ripe);
    expect(fromSave(toSave(one))).toEqual(one);
    const stocked = pickApple(improve(improve({ ...ripe, coins: 60 }, 'suit'), 'restaurant'));
    expect(stocked.coins).toBe(0);
    expect(stocked.farm).toMatchObject({ apples: 2, storedApples: 1 });
    expect(sleep({ ...stocked.farm, remainingMs: 0 }, low)).toMatchObject({
      apples: 3,
      storedApples: 1,
    });
    const bare = pickApple(pickApple(one));
    expect(bare.coins).toBe(3);
    expect(bare.farm.earnings).toBe(3);
    expect(pickApple(bare)).toBe(bare);
    expect(sleep({ ...bare.farm, sales: 1 }, low).apples).toBe(3);
  });
  it('preserves an upgraded version 8 yard and its balance', () => {
    const save = {
      ...toSave(initialState()),
      v: 8,
      coins: 11,
      farm: {
        ...initialState().farm,
        plots: Array(8).fill(null),
        housePaid: true,
        owned: ['suit'],
        upgradeSpend: 24,
      },
    };
    const restored = fromSave(save)!;
    expect(restored.farm).toMatchObject({
      house: true,
      owned: ['suit', 'barn', 'tree'],
      chickens: 2,
      apples: 3,
      upgradeSpend: 24,
    });
    expect(restored.coins).toBe(11);
    expect(fromSave(toSave(restored))).toEqual(restored);
  });
  it('charges once, enforces dependencies and restores paid upgrades', () => {
    const base = buyHouse({ ...initialState(), coins: 104 });
    expect(capacity(base.farm)).toBe(1);
    expect(improve(base, 'largePond')).toBe(base);
    expect(improve(base, 'restaurant')).toBe(base);
    expect(improve({ ...base, coins: 23 }, 'suit').coins).toBe(23);
    const pond = improve(base, 'pond');
    expect(pond.coins).toBe(88);
    expect(capacity(pond.farm)).toBe(2);
    expect(improve(pond, 'pond')).toBe(pond);
    const full = improve(improve(improve(pond, 'largePond'), 'suit'), 'restaurant');
    expect(full.coins).toBe(0);
    expect(capacity(full.farm)).toBe(6);
    expect(reef(full)).toEqual(reef(base));
    expect(fromSave(toSave(full))).toEqual(full);
    const old = {
      ...toSave(base),
      v: 7,
      farm: { ...base.farm, plots: Array(8).fill(null), pets: ['moon', 'comet', 'queen'] },
    };
    expect(fromSave(old)?.farm.owned).toEqual(['pond', 'largePond', 'barn', 'tree']);
    expect(fromSave(old)?.farm.upgradeSpend).toBe(0);
    expect(fromSave({ ...old, v: 8 })).toBeNull();
  });
});
const HOOK: ShownAction = { kind: 'hook', ready: true };
const REEL: ShownAction = { kind: 'reel', ready: true };

/** With `low` the bobber goes under this long after the cast. */
const BITE = FIRST_MOVE_MS[0];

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
 * A tiny test driver that keeps the time and counts successful catches. No
 * customers come by themselves: `sell` puts them at the counter.
 */
function play(start: GameState = fresh()) {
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
    /** Cast, hook the bite, fight the fish in, put it in the bucket and walk back. */
    catchFish(rng: Rng = low) {
      const waiting = cast(state, now, rng);
      if (waiting.phase.kind !== 'waiting') throw new Error('the cast did not start');
      now = waiting.phase.biteAt + 100;
      const before = waiting.caught.minnow + waiting.caught.buttonfish;
      ({ state, now } = fightWell(hook(waiting, now, rng), now));
      expect(state.lastOutcome?.kind).toBe('caught');
      expect(state.caught.minnow + state.caught.buttonfish).toBe(before + 1);
      catches += 1;
      ({ state, now } = stowCatch(state, now));
      return game;
    },
    /** Cast and let the whole bite go by. */
    missFish() {
      state = cast(state, now, low);
      if (state.phase.kind !== 'waiting') throw new Error('the cast did not start');
      now = state.phase.biteEndsAt;
      state = tick(state, now);
      return game;
    },
    /** Walk to the stall, serve one customer for each order, and walk back. */
    sell(...orders: OrderId[]) {
      ({ state, now } = sellTo(state, now, ...orders));
      return game;
    },
    buy(item: PurchaseId) {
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

/**
 * A whole game against the customers as they really come, played sensibly:
 * fish until the bucket is worth the next purchase, then stand at the stall
 * and sell. A sale is sensible when it gets full value, so with the stall
 * open the minnows are kept for the two-minnow order.
 */
function playRoute(first: PurchaseId, seed: number) {
  const rng = seeded(seed);
  const second: PurchaseId = first === 'stall' ? 'rod' : 'stall';
  let state = rollCrowd(initialState(0), rng);
  let now = 0;
  let catches = 0;
  const walk = (place: PlaceId): void => {
    ({ state, now } = goTo(state, place, now));
  };
  /** What the bucket fetches from customers who pay full value. */
  const worth = (): number =>
    state.basket.buttonfish * FISH_PRICE.buttonfish +
    (state.hasStall
      ? Math.floor(state.basket.minnow / STALL_ORDER.minnows) * STALL_ORDER.pays
      : state.basket.minnow * FISH_PRICE.minnow);
  const sensible = (order: OrderId): boolean => order !== 'minnow' || !state.hasStall;

  while (!(owns(state, 'stall') && owns(state, 'rod'))) {
    if (now > 600_000) throw new Error('the game took more than ten minutes');
    const next = owns(state, first) ? second : first;
    if (canBuy(state, next)) {
      state = buy(state, next);
      continue;
    }
    if (state.coins + worth() < purchaseCost(state)) {
      // Fish: cast, hook a quarter of a second into the bite, fight, stow.
      if (standingAt(state) !== 'edge') walk('edge');
      // Keep the original twenty routes, including each wait, pull and customer.
      // Replay the wait with neutral surprise rolls so these measure ordinary earnings.
      const dice: number[] = [];
      rollCast(
        () => {
          const value = rng();
          dice.push(value);
          return value;
        },
        SPOT_FISH[state.spot],
        castLevel(state),
      );
      state = rollCrowd(cast(state, now, rolls(...dice, 0.5)), rng);
      if (state.phase.kind !== 'waiting') throw new Error('the cast did not start');
      now = state.phase.biteAt + 250;
      ({ state, now } = fightWell(hook(state, now, rng), now));
      if (state.lastOutcome?.kind !== 'caught') continue;
      catches += 1;
      walk('bucket');
      state = stow(state, now);
      continue;
    }
    // Sell: wait at the stall for a customer who pays full value.
    if (standingAt(state) !== 'stall') walk('stall');
    const shown = shownAction(state, now);
    const customer = state.crowd.queue.find((each) => each.id === shown.customer);
    if (shown.kind === 'sell' && shown.ready && customer && sensible(customer.order)) {
      state = press(state, shown, now, rng);
    } else {
      now += 100;
      state = tick(state, now);
    }
  }
  return { state, catches, now };
}

describe('prices', () => {
  it('unlocks The Deep Sea once for 300 coins and keeps version 12 saves', () => {
    const start = fresh({ coins: 303 });
    expect(buySeaRod(start)).toBe(start);
    const longer = buy(start, 'rod');
    const poor = { ...longer, coins: 299 };
    expect(buySeaRod(poor)).toBe(poor);
    expect(selectSpot(poor, 'ocean', 0).spot).toBe('deep');
    const paid = buySeaRod(longer);
    expect(paid.coins).toBe(0);
    const saved = toSave({ ...paid, caught: { ...paid.caught, jelly: 1 } });
    expect(fromSave(saved)?.caught.jelly).toBe(1);
    expect(fromSave({ ...saved, spot: 'near', seaRod: false })).toBeNull();
    expect(buySeaRod(paid)).toBe(paid);
    // The coil does not take the cat to sea: the scuba gear at home does.
    expect(paid.spot).toBe('deep');
    expect(selectSpot(paid, 'ocean', 0)).toBe(paid);
    const mirror = { x: 525, y: 217 };
    expect(changeGear(paid, mirror)).toBe(paid);
    const home = { ...paid, farm: { ...paid.farm, house: true, insideHouse: true } };
    expect(changeGear({ ...home, seaRod: false }, mirror).spot).toBe('deep');
    expect(changeGear(home, { x: 420, y: 217 })).toBe(home);
    const dark = { ...home, farm: { ...home.farm, remainingMs: 0 } };
    expect(changeGear(dark, mirror)).toBe(dark);
    const suited = changeGear(home, mirror);
    expect(inScuba(suited)).toBe(true);
    expect(suited.spot).toBe('ocean');
    expect(selectSpot(suited, 'near', 0).spot).toBe('ocean');
    expect(fromSave(toSave(suited))?.spot).toBe('ocean');
    expect(changeGear(suited, mirror).spot).toBe('deep');
    const casting = cast(suited, 0, castDice('jelly', []));
    expect(casting.phase.kind).toBe('waiting');
    expect(changeGear(casting, mirror).spot).toBe('ocean');
    expect(fromSave({ ...toSave(poor), v: 12, seaRod: undefined })?.seaRod).toBe(false);
    expect([0, 0.45, 0.55, 0.85].map((x) => biteFish('ocean', x))).toEqual([
      'jelly',
      'catty',
      'squid',
      'chomper',
    ]);
  });

  it('prices every species and both dock purchases', () => {
    expect(FISH_PRICE).toEqual({
      minnow: 1,
      buttonfish: 3,
      mousefish: 2,
      flying: 3,
      parrot: 4,
      eel: 3,
      barracuda: 4,
      angler: 5,
      jelly: 6,
      squid: 8,
      catty: 10,
      chomper: 12,
      seal: 20,
      teal: 2,
      royal: 25,
      smiley: 25,
    });
    expect(purchaseCost(initialState())).toBe(3);
    expect(purchaseCost({ ...initialState(), hasRod: true })).toBe(6);
    expect(STALL_ORDER).toEqual({ minnows: 2, pays: 6 });
  });
});

describe('starting out', () => {
  it('starts with nothing, at the edge of the dock, with the deep spot locked', () => {
    const state = initialState();
    expect(state.coins).toBe(0);
    expect(state.basket).toEqual({ minnow: 0, buttonfish: 0 });
    expect(state.best).toEqual({ minnow: 0, buttonfish: 0 });
    expect(state.hasStall).toBe(false);
    expect(state.hasRod).toBe(false);
    expect(state.spot).toBe('near');
    expect(state.carrying).toBeNull();
    expect(standingAt(state)).toBe('edge');
    expect(isSpotOpen(state, 'near')).toBe(true);
    expect(isSpotOpen(state, 'deep')).toBe(false);
  });

  it('earns three coins from the first three minnows', () => {
    const game = play().catchFish().catchFish().catchFish().sell('minnow', 'minnow', 'minnow');
    expect(game.state.coins).toBe(3);
    expect(game.catches).toBe(3);
    expect(canBuy(game.state, 'stall')).toBe(true);
    expect(canBuy(game.state, 'rod')).toBe(true);
  });
});

describe('both purchase orders from zero coins', () => {
  it('Fish Stall first: both purchases after five catches, using the stall order', () => {
    const game = play()
      .catchFish()
      .catchFish()
      .catchFish()
      .sell('minnow', 'minnow', 'minnow')
      .buy('stall');
    expect(game.state.hasStall).toBe(true);
    expect(game.state.coins).toBe(0);

    game.catchFish().catchFish().sell('pair');
    expect(game.state.coins).toBe(6);
    game.buy('rod');

    expect(game.catches).toBe(5);
    expect(game.state.hasStall).toBe(true);
    expect(game.state.hasRod).toBe(true);
    expect(game.state.coins).toBe(0);
    expect(game.state.basket).toEqual({ minnow: 0, buttonfish: 0 });
  });

  it('Longer Rod first: both purchases after five catches, using the deep spot', () => {
    const game = play()
      .catchFish()
      .catchFish()
      .catchFish()
      .sell('minnow', 'minnow', 'minnow')
      .buy('rod');
    expect(game.state.hasRod).toBe(true);
    expect(game.state.coins).toBe(0);
    // The new option is selected for the player.
    expect(game.state.spot).toBe('deep');

    game.catchFish().catchFish();
    expect(game.state.basket).toEqual({ minnow: 0, buttonfish: 2 });
    game.sell('buttonfish', 'buttonfish');
    expect(game.state.coins).toBe(6);
    game.buy('stall');

    expect(game.catches).toBe(5);
    expect(game.state.hasStall).toBe(true);
    expect(game.state.hasRod).toBe(true);
    expect(game.state.coins).toBe(0);
  });

  // The two tests above put each customer at the counter. These two play
  // against the customers as they really come, for many different games.
  const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];

  it('Fish Stall first, with customers as they come: still five catches', () => {
    const times: number[] = [];
    for (const seed of SEEDS) {
      const game = playRoute('stall', seed);
      expect(game.catches).toBe(5);
      expect(game.state).toMatchObject({ hasStall: true, hasRod: true, coins: 0, ordersFilled: 1 });
      expect(game.state.basket).toEqual({ minnow: 0, buttonfish: 0 });
      times.push(game.now);
    }
    // The whole game, waiting for customers included, fits in five minutes.
    expect(Math.max(...times)).toBeLessThan(300_000);
    console.info(`stall first: ${report(times)}`);
  });

  it('Longer Rod first, with customers as they come: still five catches', () => {
    const times: number[] = [];
    for (const seed of SEEDS) {
      const game = playRoute('rod', seed);
      expect(game.catches).toBe(5);
      expect(game.state).toMatchObject({ hasStall: true, hasRod: true, coins: 0, ordersFilled: 0 });
      expect(game.state.caught).toEqual({ minnow: 3, buttonfish: 2 });
      times.push(game.now);
    }
    expect(Math.max(...times)).toBeLessThan(300_000);
    console.info(`rod first: ${report(times)}`);
  });

  function report(times: number[]): string {
    const seconds = times.map((ms) => Math.round(ms / 1000)).sort((a, b) => a - b);
    const middle = seconds[Math.floor(seconds.length / 2)] ?? 0;
    return `both purchases in ${seconds[0]} to ${seconds[seconds.length - 1]} s, median ${middle} s, over ${seconds.length} games`;
  }

  it('cannot buy without the coins, or buy the same thing twice', () => {
    const poor = play().catchFish().catchFish().sell('minnow', 'minnow');
    expect(poor.state.coins).toBe(2);
    expect(buy(poor.state, 'stall')).toBe(poor.state);
    expect(buy(poor.state, 'rod')).toBe(poor.state);

    const rich = fresh({ coins: 20 });
    const once = buy(rich, 'stall');
    expect(once.coins).toBe(17);
    expect(buy(once, 'stall')).toBe(once);
  });
});

/** The wait of a cast made at time 0. */
function waitOf(start: GameState, rng: Rng): WaitingPhase {
  const waiting = cast(start, 0, rng);
  if (waiting.phase.kind !== 'waiting') throw new Error('the cast did not start');
  return waiting.phase;
}

describe('the wait', () => {
  it('with the lowest rolls nothing comes but the bite', () => {
    expect(rollCast(low, 'minnow', 'full')).toEqual({
      visitors: [],
      bites: true,
      biteAfter: FIRST_MOVE_MS[0],
      hookWindow: HOOK_WINDOW_MS.minnow,
    });
  });

  it('the highest rolls give the most visitors, the longest stays and no bite', () => {
    const longest = rollCast(() => 0.999999, 'buttonfish', 'full');
    // Three things drift through, then a fish looks and leaves.
    expect(longest.visitors).toHaveLength(MAX_VISITORS.buttonfish + 1);
    expect(longest.visitors.map((each) => each.kind)).toEqual(['thing', 'thing', 'thing', 'fish']);
    expect(longest.visitors[0]?.from).toBe(FIRST_MOVE_MS[1]);
    expect(longest.bites).toBe(false);
    expect(longest.biteAfter).toBe(
      FIRST_MOVE_MS[1] +
        MAX_VISITORS.buttonfish * (VISIT_MS.thing[1] + BETWEEN_VISITS_MS[1]) +
        VISIT_MS.fish[0] +
        BETWEEN_VISITS_MS[0],
    );
    expect(longest.hookWindow).toBe(HOOK_WINDOW_MS.buttonfish);
    expect(rollCast(() => 0.9, 'minnow', 'full').visitors).toHaveLength(MAX_VISITORS.minnow);
  });

  it('a minnow cast has fewer visitors and a longer bite than a Buttonfish cast', () => {
    expect(MAX_VISITORS.minnow).toBeLessThan(MAX_VISITORS.buttonfish);
    expect(HOOK_WINDOW_MS.minnow).toBeGreaterThan(HOOK_WINDOW_MS.buttonfish);
  });

  it('visitors come one at a time, with empty water between them and before the bite', () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 200; seed += 1) {
      const rolled = rollCast(seeded(seed), 'buttonfish', 'full');
      let free = FIRST_MOVE_MS[0];
      for (const each of rolled.visitors) {
        kinds.add(each.kind);
        expect(each.from).toBeGreaterThanOrEqual(free);
        const [shortest, longest] = VISIT_MS[each.kind];
        expect(each.to - each.from).toBeGreaterThanOrEqual(shortest);
        expect(each.to - each.from).toBeLessThanOrEqual(longest);
        // Whatever it does to the bobber, it does while it is in the circle.
        if (each.dip) {
          expect(each.dip.from).toBeGreaterThan(each.from);
          expect(each.dip.to).toBeLessThan(each.to);
          expect(each.dip.to).toBeGreaterThan(each.dip.from);
        }
        free = each.to + BETWEEN_VISITS_MS[0];
      }
      expect(rolled.biteAfter).toBeGreaterThanOrEqual(free);
      const last = rolled.visitors[rolled.visitors.length - 1];
      if (last) expect(rolled.biteAfter - last.to).toBeLessThanOrEqual(BETWEEN_VISITS_MS[1]);
    }
    expect(kinds).toEqual(new Set(['fish', 'tiddler', 'thing']));
    // The fish that bites has time to swim in after the last visitor has gone.
    expect(BETWEEN_VISITS_MS[0]).toBeGreaterThanOrEqual(APPROACH_MS);
    expect(FIRST_MOVE_MS[0] - APPROACH_MS).toBeGreaterThanOrEqual(HOOK_SETTLE_MS);
  });

  it('a broken random source cannot push the wait out of range', () => {
    for (const bad of [-3, 7, Number.NaN, Number.POSITIVE_INFINITY]) {
      const rolled = rollCast(() => bad, 'buttonfish', 'full');
      expect(rolled.visitors.length).toBeLessThanOrEqual(MAX_VISITORS.buttonfish + 1);
      expect(rolled.biteAfter).toBeGreaterThanOrEqual(FIRST_MOVE_MS[0]);
      expect(rolled.biteAfter).toBeLessThanOrEqual(
        FIRST_MOVE_MS[1] +
          MAX_VISITORS.buttonfish * (VISIT_MS.thing[1] + BETWEEN_VISITS_MS[1]) +
          VISIT_MS.fish[0] +
          BETWEEN_VISITS_MS[0],
      );
    }
  });

  it('a cast rolls the whole wait up front', () => {
    const waiting = cast(seasoned(), 1000, half);
    // `half` gives one tiddler, in the middle of every range. It nibbles two
    // fifths of the way through its visit. Then the middle gap, then the bite.
    const from = 1000 + (FIRST_MOVE_MS[0] + FIRST_MOVE_MS[1]) / 2;
    const lasts = (VISIT_MS.tiddler[0] + VISIT_MS.tiddler[1]) / 2;
    const nibbleAt = from + lasts * 0.4;
    const biteAt = from + lasts + (BETWEEN_VISITS_MS[0] + BETWEEN_VISITS_MS[1]) / 2;
    expect(waiting.phase).toEqual({
      kind: 'waiting',
      castAt: 1000,
      fish: 'minnow',
      visitors: [
        {
          kind: 'tiddler',
          thing: null,
          from,
          to: from + lasts,
          dip: { how: 'nibble', from: nibbleAt, to: nibbleAt + NIBBLE_MS },
        },
      ],
      bites: true,
      biteAt,
      biteEndsAt: biteAt + HOOK_WINDOW_MS.minnow,
    });
  });

  it('the same dice give the same visitors', () => {
    for (const seed of [3, 14, 159]) {
      expect(cast(deep(), 500, seeded(seed))).toEqual(cast(deep(), 500, seeded(seed)));
    }
    expect(waitOf(deep(), seeded(3))).not.toEqual(waitOf(deep(), seeded(4)));
  });

  it('a thing that is not a fish drifts through and bumps the bobber half way', () => {
    THINGS.forEach((thing, index) => {
      const variety = (index + 0.5) / THINGS.length;
      const wait = waitOf(seasoned(), castDice('minnow', [['thing', variety]]));
      const [only] = wait.visitors;
      const from = FIRST_MOVE_MS[0];
      const middle = from + VISIT_MS.thing[0] / 2;
      expect(only).toEqual({
        kind: 'thing',
        thing,
        from,
        to: from + VISIT_MS.thing[0],
        dip: { how: 'bump', from: middle - NIBBLE_MS / 2, to: middle + NIBBLE_MS / 2 },
      });
    });
    expect(THINGS).toEqual(['leaf', 'boot', 'bottle', 'crab']);
  });

  it('a tiddler nibbles, and some pull the bobber right under', () => {
    const nibbler = waitOf(seasoned(), castDice('minnow', [['tiddler', 0.59]])).visitors[0];
    expect(nibbler?.kind).toBe('tiddler');
    expect(nibbler?.dip?.how).toBe('nibble');
    expect((nibbler?.dip?.to ?? 0) - (nibbler?.dip?.from ?? 0)).toBe(NIBBLE_MS);

    const tugger = waitOf(seasoned(), castDice('minnow', [['tiddler', 0.6]])).visitors[0];
    expect(tugger?.dip?.how).toBe('under');
    expect((tugger?.dip?.to ?? 0) - (tugger?.dip?.from ?? 0)).toBe(TIDDLER_UNDER_MS);
    // It goes for the bait two fifths of the way through its visit.
    expect(tugger?.dip?.from).toBe(FIRST_MOVE_MS[0] + VISIT_MS.tiddler[0] * 0.4);
  });

  it('not all fish bite: some circle and swim off, with or without a sniff at the bait', () => {
    const looks = waitOf(seasoned(), castDice('minnow', [['fish', 0.49]])).visitors[0];
    expect(looks).toMatchObject({ kind: 'fish', thing: null, dip: null });
    const sniffs = waitOf(seasoned(), castDice('minnow', [['fish', 0.5]])).visitors[0];
    expect(sniffs?.dip?.how).toBe('nibble');
  });

  it('the bobber says what is at the bait, and the state does not change until the bite', () => {
    const waiting = cast(seasoned(), 0, castDice('minnow', [['thing'], ['tiddler', 0.9]]));
    const wait = waiting.phase;
    if (wait.kind !== 'waiting') throw new Error('not waiting');
    const [thing, tiddler] = wait.visitors;
    if (!thing?.dip || !tiddler?.dip) throw new Error('the visitors did not come');

    expect(visitorAt(wait, thing.from - 1)).toBeNull();
    expect(visitorAt(wait, thing.from)).toBe(thing);
    expect(visitorAt(wait, thing.to - 1)).toBe(thing);
    expect(visitorAt(wait, thing.to)).toBeNull();
    expect(visitorAt(wait, tiddler.from)).toBe(tiddler);

    expect(dipAt(wait, thing.from)).toBeNull();
    expect(dipAt(wait, thing.dip.from)).toBe('bump');
    expect(dipAt(wait, thing.dip.to - 1)).toBe('bump');
    expect(dipAt(wait, thing.dip.to)).toBeNull();
    expect(dipAt(wait, tiddler.dip.from)).toBe('under');
    expect(dipAt(wait, tiddler.dip.to)).toBeNull();

    // Visitors are not bites: the state stays as it is.
    expect(tick(waiting, thing.dip.from + 10)).toBe(waiting);
    expect(tick(waiting, tiddler.dip.from + 10)).toBe(waiting);
    expect(tick(waiting, wait.biteAt - 1)).toBe(waiting);

    const biting = tick(waiting, wait.biteAt);
    expect(biting.phase).toEqual({
      kind: 'biting',
      castAt: 0,
      fish: 'minnow',
      biteAt: wait.biteAt,
      endsAt: wait.biteEndsAt,
    });
    expect(dipAt(biting.phase, wait.biteAt)).toBe('under');
    expect(visitorAt(biting.phase, wait.biteAt)).toBeNull();
    expect(tick(biting, wait.biteEndsAt - 1)).toBe(biting);
    expect(tick(biting, wait.biteEndsAt).phase.kind).toBe('idle');
  });

  it('the follower gives the next cast a bite without changing a tiddler or spending the catch', () => {
    const landed = fightWell(hooked(seasoned()), BITE + 100);
    const { state, now } = stowCatch(landed.state, landed.now);
    expect(followerAt(state, now)).toBe(landed.state.lastOutcome?.at);
    const at = state.lastOutcome?.at ?? -1;
    expect(followerAt(state, at + 19_999)).toBe(at);
    expect(followerAt(state, at + 20_000)).toBeNull();
    const dice = () => castDice('minnow', [['tiddler', 0.9]], false);
    const ordinary = cast({ ...state, lastOutcome: null }, now, dice());
    const next = cast(state, now, dice());
    if (next.phase.kind !== 'waiting' || ordinary.phase.kind !== 'waiting')
      throw new Error('expected casts');
    expect(ordinary.phase.bites).toBe(false);
    expect(next.phase.bites).toBe(true);
    expect(next.phase.visitors).toEqual(ordinary.phase.visitors.slice(0, 1));
    expect(followerAt(next, now)).toBeNull();
    expect(next.basket).toEqual(state.basket);
    expect(tick(next, next.phase.biteAt).phase.kind).toBe('biting');
    const missed = tick(next, next.phase.biteEndsAt);
    expect(cast(missed, next.phase.biteEndsAt, dice()).phase).toMatchObject({ bites: false });
    expect(followerAt({ ...state, dayEndsAt: now }, now)).toBeNull();
    const home = walkHome({ ...state, onPier: true, x: PLACE_X.stall }, now);
    expect(followerAt(home, now)).toBeNull();
  });

  it('on some casts no fish bites, and the cast runs out', () => {
    const waiting = cast(seasoned(), 0, castDice('minnow', [['thing']], false));
    const wait = waiting.phase;
    if (wait.kind !== 'waiting') throw new Error('not waiting');
    expect(wait.bites).toBe(false);
    // After the thing, a fish comes to look and swims off without a nibble.
    expect(wait.visitors.map((each) => each.kind)).toEqual(['thing', 'fish']);
    const looker = wait.visitors[1];
    expect(looker?.dip).toBeNull();
    expect(wait.biteAt).toBe((looker?.to ?? 0) + BETWEEN_VISITS_MS[0]);

    expect(tick(waiting, wait.biteAt - 1)).toBe(waiting);
    const over = tick(waiting, wait.biteAt);
    expect(over.phase).toEqual({ kind: 'idle' });
    expect(over.lastOutcome).toEqual({ kind: 'missed', at: wait.biteAt, why: 'nothing' });
    // A late clock reading gives the same miss, and nothing bites afterwards.
    expect(tick(waiting, wait.biteAt + 60_000)).toEqual(over);
    // The player can cast again at once.
    expect(canCast(over, wait.biteAt)).toBe(true);
  });

  it('most casts end in a bite', () => {
    let none = 0;
    for (let seed = 1; seed <= 2000; seed += 1) {
      if (!rollCast(seeded(seed), 'minnow', 'full').bites) none += 1;
    }
    expect(none / 2000).toBeGreaterThan(NO_BITE_CHANCE / 2);
    expect(none / 2000).toBeLessThan(NO_BITE_CHANCE * 1.5);
  });

  it('until the first catch nothing comes but the fish, and it bites for longer', () => {
    const start = fresh();
    expect(isBeginner(start)).toBe(true);
    expect(isBeginner(seasoned())).toBe(false);
    expect(castLevel(start)).toBe('first');

    for (const always of [0, 0.5, 0.999999]) {
      const rolled = rollCast(() => always, 'minnow', 'first');
      expect(rolled.visitors).toEqual([]);
      expect(rolled.bites).toBe(true);
      expect(rolled.hookWindow).toBe(BEGINNER_HOOK_WINDOW_MS);
    }
    expect(BEGINNER_HOOK_WINDOW_MS).toBeGreaterThan(HOOK_WINDOW_MS.minnow);

    const waiting = cast(start, 0, low);
    expect(waiting.phase).toMatchObject({
      visitors: [],
      biteAt: BITE,
      biteEndsAt: BITE + BEGINNER_HOOK_WINDOW_MS,
    });
  });

  it('the next few casts are gentle: one visitor at most, never a tug, always a bite', () => {
    const one = fresh({ caught: { minnow: 1, buttonfish: 0 } });
    const two = fresh({ caught: { minnow: 1, buttonfish: 1 } });
    const three = fresh({ caught: { minnow: 2, buttonfish: 1 } });
    expect(castLevel(one)).toBe('early');
    expect(castLevel(two)).toBe('early');
    expect(castLevel(three)).toBe('full');
    expect(FULL_CASTS_FROM).toBe(3);

    let visited = 0;
    for (let seed = 1; seed <= 300; seed += 1) {
      const rolled = rollCast(seeded(seed), 'buttonfish', 'early');
      expect(rolled.visitors.length).toBeLessThanOrEqual(EARLY_MAX_VISITORS);
      expect(rolled.bites).toBe(true);
      expect(rolled.hookWindow).toBe(HOOK_WINDOW_MS.buttonfish);
      for (const each of rolled.visitors) expect(each.dip?.how).not.toBe('under');
      visited += rolled.visitors.length;
    }
    // Visitors do come, so the player meets them before the casts get busy.
    expect(visited).toBeGreaterThan(100);
    // The level comes from the catches, so a cast picks it up by itself.
    expect(waitOf(one, () => 0.999999).visitors).toHaveLength(1);
    expect(waitOf(three, () => 0.9).visitors).toHaveLength(MAX_VISITORS.minnow);
  });
});

describe('hooking', () => {
  // `half`: one tiddler that nibbles, then the bite.
  const waiting = cast(seasoned(), 0, half);
  if (waiting.phase.kind !== 'waiting') throw new Error('not waiting');
  const { visitors, biteAt, biteEndsAt } = waiting.phase;
  const tiddler = visitors[0];
  const nibbleAt = tiddler?.dip?.from ?? 0;

  it('a strike while a proper fish has the bobber under hooks it and starts the fight', () => {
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
      // Hooking is not catching: the cat has nothing in its paw yet.
      expect(after.carrying).toBeNull();
      expect(after.basket.minnow).toBe(0);
      expect(after.lastOutcome).toBeNull();
    }
  });

  it('a strike before anything has come scares the fish off', () => {
    const after = hook(waiting, 1000, low);
    expect(after.phase).toEqual({ kind: 'idle' });
    expect(after.lastOutcome).toEqual({ kind: 'missed', at: 1000, why: 'spooked' });
  });

  it("a strike at a tiddler's nibble hooks the tiddler: too small", () => {
    const after = hook(waiting, nibbleAt + 150, low);
    expect(after.phase).toEqual({ kind: 'idle' });
    expect(after.lastOutcome).toEqual({ kind: 'missed', at: nibbleAt + 150, why: 'small' });
    // Nothing was caught.
    expect(after.carrying).toBeNull();
    expect(after.caught).toEqual(waiting.caught);
  });

  it('a strike while the tiddler is only near scares it off', () => {
    const before = hook(waiting, (tiddler?.from ?? 0) + 50, low);
    expect(before.lastOutcome).toMatchObject({ why: 'spooked' });
    const after = hook(waiting, (tiddler?.dip?.to ?? 0) + 50, low);
    expect(after.lastOutcome).toMatchObject({ why: 'spooked' });
  });

  it('lets a nibbling prawn go without adding a catch', () => {
    const waiting = cast(seasoned(), 0, castDice('minnow', [['tiddler', 0.1]]));
    if (waiting.phase.kind !== 'waiting') throw Error('expected a cast');
    const visitor = waiting.phase.visitors[0]!;
    expect(visitor).toMatchObject({ prawn: true, dip: { how: 'nibble' } });
    const after = hook(waiting, visitor.dip!.from, low);
    expect(after.lastOutcome).toMatchObject({ why: 'small', prawn: true });
    expect(after.caught).toEqual(waiting.caught);
  });
  it('a tiddler that pulls the bobber right under is still too small', () => {
    const tugged = cast(seasoned(), 0, castDice('minnow', [['tiddler', 0.9]]));
    const dip = waitOf(seasoned(), castDice('minnow', [['tiddler', 0.9]])).visitors[0]?.dip;
    expect(dip?.how).toBe('under');
    const after = hook(tugged, (dip?.from ?? 0) + 100, low);
    expect(after.phase).toEqual({ kind: 'idle' });
    expect(after.lastOutcome).toEqual({ kind: 'missed', at: (dip?.from ?? 0) + 100, why: 'small' });
  });

  it('a strike with a thing in the circle snags it, whatever the bobber is doing', () => {
    THINGS.forEach((thing, index) => {
      const dice = () => castDice('minnow', [['thing', (index + 0.5) / THINGS.length]]);
      const start = cast(seasoned(), 0, dice());
      const drifting = waitOf(seasoned(), dice()).visitors[0];
      if (!drifting?.dip) throw new Error('nothing drifted in');
      for (const at of [drifting.from, drifting.dip.from + 10, drifting.to - 1]) {
        const after = hook(start, at, low);
        expect(after.phase).toEqual({ kind: 'idle' });
        expect(after.lastOutcome).toEqual({ kind: 'missed', at, why: 'snag', thing });
      }
      // Once it has drifted out, a strike only scares the fish.
      expect(hook(start, drifting.to, low).lastOutcome).toMatchObject({ why: 'spooked' });
    });
  });

  it('a strike at a fish that only looks scares it off, sniff or no sniff', () => {
    for (const variety of [0, 0.9]) {
      const dice = () => castDice('minnow', [['fish', variety]]);
      const start = cast(seasoned(), 0, dice());
      const looker = waitOf(seasoned(), dice()).visitors[0];
      const at = looker?.dip ? looker.dip.from + 10 : (looker?.from ?? 0) + 700;
      expect(hook(start, at, low).lastOutcome).toEqual({ kind: 'missed', at, why: 'spooked' });
    }
  });

  it('a strike while the fish that will bite swims in is too soon', () => {
    const after = hook(waiting, biteAt - 1, low);
    expect(after.lastOutcome).toEqual({ kind: 'missed', at: biteAt - 1, why: 'spooked' });
  });

  it('a tiddler and a snag keep the bucket and the coins, and count as no catch', () => {
    const rich = seasoned({ coins: 4, basket: { minnow: 1, buttonfish: 0 } });
    const small = hook(cast(rich, 0, half), nibbleAt + 10, low);
    const snag = hook(cast(rich, 0, castDice('minnow', [['thing']])), FIRST_MOVE_MS[0] + 10, low);
    for (const after of [small, snag]) {
      expect(after.coins).toBe(4);
      expect(after.basket).toEqual(rich.basket);
      expect(after.caught).toEqual(rich.caught);
      expect(after.best).toEqual(rich.best);
      expect(after.carrying).toBeNull();
    }
    expect(snag.lastOutcome).toMatchObject({ why: 'snag', thing: 'leaf' });
  });

  it('the cat takes a moment to let a tiddler or a snag go before it can cast again', () => {
    const small = hook(waiting, nibbleAt + 10, low);
    const at = nibbleAt + 10;
    expect(canCast(small, at)).toBe(false);
    expect(shownAction(small, at)).toEqual({ kind: 'cast', ready: false });
    expect(shownAction(small, at + RELEASE_MS - 1)).toEqual({ kind: 'cast', ready: false });
    expect(cast(small, at + RELEASE_MS - 1, low)).toBe(small);
    expect(press(small, CAST, at + RELEASE_MS - 1, low)).toBe(small);
    expect(shownAction(small, at + RELEASE_MS)).toEqual({ kind: 'cast', ready: true });
    expect(cast(small, at + RELEASE_MS, low).phase.kind).toBe('waiting');

    const snag = hook(cast(seasoned(), 0, castDice('minnow', [['thing']])), 1600, low);
    expect(canCast(snag, 1600 + RELEASE_MS - 1)).toBe(false);
    expect(canCast(snag, 1600 + RELEASE_MS)).toBe(true);

    // After any other miss Cast is ready at once.
    const spooked = hook(waiting, 1000, low);
    expect(shownAction(spooked, 1000)).toEqual({ kind: 'cast', ready: true });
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

  it.each([
    ['near', 0.6, 'mousefish', 'runner'],
    ['deep', 0.8, 'barracuda', 'runner'],
    ['near', 0.8, 'flying', 'leaper'],
    ['deep', 0.6, 'eel', 'leaper'],
  ] as const)('%s %s signals the pull before the line loads', (spot, share, fish, style) => {
    const phase = fighting(
      hooked(seasoned({ hasRod: true, hasStall: true, spot }), rolls(0, 0, 0, share, 0, 0.5)),
    );
    expect(phase.fish).toBe(fish);
    const first = phase.pulls[0]!;
    expect(fightMove(phase, first.from - 301)).toBeNull();
    expect(fightMove(phase, first.from - 150)).toEqual({ style, progress: -0.5 });
    expect(fightAt(phase, first.from - 1).pulling).toBe(false);
    expect(fightMove(phase, first.from)).toEqual({ style, progress: 0 });
    expect(fightAt(phase, first.from).pulling).toBe(true);
    expect(fightMove(phase, first.to)).toBeNull();
    expect(phase.pulls).toHaveLength(style === 'runner' ? 1 : PULLS_ROLLED);
    const close = { ...phase, holding: true, since: first.from - 300, distance: 10 };
    expect(fightMove(close, close.since)).toBeNull();
    expect(fightAt(close, first.from).end?.kind).toBe('caught');
    if (style === 'runner') {
      const start = { ...phase, since: phase.hookedAt + 400, holding: true };
      const since = first.from + 400;
      const { distance, tension } = fightAt(start, since);
      const released = { ...phase, since, distance, tension };
      expect(fightAt(released, first.to + 400).distance).toBeLessThan(FIGHT_START);
    }
    expect(fightAt({ ...phase, holding: true }, first.to + 3000).end?.kind).toBe('snapped');
  });

  it.each(['mousefish', 'barracuda', 'flying', 'eel', 'parrot', 'angler'] as const)(
    'a late release still gives a fair chance against %s',
    (fish) => {
      const dice = seeded(7);
      const hands = seeded(11);
      const reaction = () => 600 + hands() * 100;
      const start = fighting(hooked(seasoned()));
      let landed = 0;
      for (let cast = 0; cast < 1000; cast++) {
        const pulls = rollPulls(dice, FIGHT[fish], 0);
        let phase: FightingPhase = { ...start, fish, pulls, hookedAt: 0, since: 0 };
        const changes = [
          reaction(),
          ...pulls.flatMap((p) => [p.from + reaction(), p.to + reaction()]),
        ];
        for (const time of [...changes, changes[changes.length - 1]! + 10000]) {
          const since = Math.ceil(time / 10) * 10;
          const reading = fightAt(phase, since);
          if (reading.end) {
            if (reading.end.kind === 'caught') landed++;
            break;
          }
          phase = {
            ...phase,
            since,
            holding: !phase.holding,
            distance: reading.distance,
            tension: reading.tension,
          };
        }
      }
      expect(landed).toBeGreaterThanOrEqual(600);
    },
  );

  it('the angler is dead weight only before its one burst, even over a late frame', () => {
    const phase = fighting(hooked(deep({ hasStall: true }), rolls(0, 0, 0, 0.95, 0, 0.5)));
    expect(phase.fish).toBe('angler');
    expect(phase.pulls).toHaveLength(1);
    const { from, to } = phase.pulls[0]!;
    expect(fightRest(phase, from - 1)).toBe('heavy');
    expect(fightMove(phase, from - 150)?.style).toBe('sulker');
    expect(fightRest(phase, from)).toBeNull();
    const held = { ...phase, holding: true };
    const at = fightAt(held, from);
    expect(at.distance).toBeCloseTo(FIGHT_START - (22 * (from - phase.hookedAt)) / 1000);
    const since = from + 400;
    const slow = { ...held, since: phase.hookedAt + 400 };
    const { distance, tension } = fightAt(slow, since);
    const released = { ...phase, since, distance, tension };
    expect(fightAt(released, to + 400).distance).toBeLessThan(FIGHT_START - 10);
    expect(fightAt(held, to).end?.kind).toBe('snapped');
    const tired = { ...phase, since: to, holding: true };
    expect(fightAt(tired, to + 500).distance).toBeCloseTo(FIGHT_START - FIGHT.angler.reelPerS / 2);
  });

  it('the parrot rests between two real pulls, with a warning before the second', () => {
    const phase = fighting(
      hooked(seasoned({ hasRod: true, hasStall: true }), rolls(0, 0, 0, 0.95, 0, 0.5)),
    );
    expect(phase.fish).toBe('parrot');
    expect(phase.pulls).toHaveLength(2);
    const first = phase.pulls[0]!,
      second = phase.pulls[1]!;
    expect(fightRest(phase, first.to)).toBe('feint');
    expect(fightAt(phase, second.from - 1).pulling).toBe(false);
    expect(fightMove(phase, second.from - 150)).toEqual({ style: 'trickster', progress: -0.5 });
    expect(fightRest(phase, second.from)).toBeNull();
    expect(fightAt(phase, second.from).pulling).toBe(true);
    expect(fightRest(phase, second.to)).toBeNull();
    expect(fightAt({ ...phase, holding: true }, second.to).end?.kind).toBe('snapped');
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
    expect(SIZE_CM.whiskerfin[0]).toBeGreaterThan(SIZE_CM.buttonfish[1]);
    for (const fish of ['minnow', 'buttonfish', 'whiskerfin'] as const) {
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

  it('a Buttonfish is heavier on the line and pulls longer and more often than a minnow', () => {
    // Reeling it loads the line three times as fast, pull or no pull.
    expect(FIGHT.minnow.reelPerS).toBeGreaterThan(FIGHT.buttonfish.reelPerS * 1.35);
    expect(FIGHT.buttonfish.strainPerS).toBeGreaterThan(FIGHT.minnow.strainPerS * 3);
    // A pull still loads the line faster than calm water does, for both.
    expect(FIGHT.buttonfish.pullStrainPerS).toBeGreaterThan(FIGHT.buttonfish.strainPerS * 2);
    expect(FIGHT.minnow.pullStrainPerS).toBeGreaterThan(FIGHT.minnow.strainPerS * 2);
    // A player taking 400 ms to respond to each change has time to let go.
    const longestCalm = (FIGHT.buttonfish.calmMs[1] - 250) / 1000;
    expect(
      longestCalm * FIGHT.buttonfish.strainPerS + 0.25 * FIGHT.buttonfish.pullStrainPerS,
    ).toBeLessThan(1);
    expect(1.1 * FIGHT.buttonfish.strainPerS + 0.4 * FIGHT.buttonfish.pullStrainPerS).toBeLessThan(
      1,
    );
    expect(HOOK_WINDOW_MS).toEqual({
      minnow: 2200,
      mousefish: 2200,
      parrot: 2200,
      flying: 2200,
      buttonfish: 1900,
      eel: 1900,
      barracuda: 1900,
      angler: 1900,
      jelly: 1900,
      squid: 1900,
      catty: 1900,
      chomper: 1900,
      seal: 2200,
      teal: 2200,
      royal: 1900,
      smiley: 1900,
    });
    expect(BEGINNER_HOOK_WINDOW_MS).toBe(3000);
    // A minnow leaves plenty.
    expect(
      ((FIGHT.minnow.calmMs[1] - 250) / 1000) * FIGHT.minnow.strainPerS +
        0.25 * FIGHT.minnow.pullStrainPerS,
    ).toBeLessThan(0.75);
    expect(FIGHT.buttonfish.pullPerS).toBeGreaterThan(FIGHT.minnow.pullPerS);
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

  it('during a pull the line loads faster and the fish gains ground', () => {
    const held = holdStart(start, firstPull.from);
    const reading = fightAt(fighting(held), firstPull.from + 200);
    expect(reading.pulling).toBe(true);
    expect(reading.tension).toBeCloseTo(tuning.pullStrainPerS * 0.2);
    expect(reading.distance).toBeGreaterThan(fightAt(fighting(held), firstPull.from).distance);
    expect(tuning.pullStrainPerS).toBeGreaterThan(tuning.strainPerS * 2);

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
    // The fish is in the cat's paw. It is not in the bucket yet.
    expect(state.carrying).toEqual({ fish: 'buttonfish', sizeCm: SIZE_CM.buttonfish[0] });
    expect(state.basket).toEqual({ minnow: 0, buttonfish: 0 });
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
    const first = hooked(fresh());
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
    const first = hooked(fresh());
    expect(fighting(first)).toMatchObject({ gentle: true, fish: 'minnow' });
    expect(fighting(first).pulls[0]?.from).toBe(
      fighting(first).hookedAt + GENTLE_FIGHT.firstPullMs[0],
    );
    const { state } = fightWell(first, fighting(first).hookedAt);
    expect(state.caught.minnow).toBe(1);
    expect(fighting(hooked({ ...state, carrying: null })).gentle).toBe(false);
    // A beginner who loses the first fish still gets the gentle fight.
    const lost = tick(first, 60_000);
    expect(lost.lastOutcome).toMatchObject({ kind: 'missed', why: 'escaped' });
    expect(fighting(hooked(lost)).gentle).toBe(true);
  });
});

describe('personal bests', () => {
  /** Catch one minnow whose size roll is `luck`. */
  function catchSized(state: GameState, luck: number): GameState {
    // Rolls, in order: the nibble count, the first movement, then at the
    // hook the size, then the pulls.
    const waiting = cast({ ...state, carrying: null }, 0, low);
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

  it('each kind of fish keeps its own best', () => {
    const minnowFirst = catchSized(seasoned({ hasRod: true }), 0.999);
    const atDeep = selectSpot(minnowFirst, 'deep', 100_000);
    const both = catchSized(atDeep, 0);
    expect(both.best).toEqual({ minnow: SIZE_CM.minnow[1], buttonfish: SIZE_CM.buttonfish[0] });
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
    // Customers come and go all the while, from rolls of their own.
    let state = rollCrowd(
      { ...initialState(0), caught: { minnow: 5, buttonfish: 0 }, hasRod: true },
      seeded(7),
    );
    let now = 0;
    for (let i = 0; i < 12; i += 1) {
      now += 1000;
      state = selectSpot(state, i % 2 === 0 ? 'near' : 'deep', now);
      state = press(state, CAST, now, rng);
      if (state.phase.kind !== 'waiting') throw new Error('the cast did not start');
      // Every third cast strikes at the first movement; the rest wait.
      now =
        i % 3 === 0
          ? (state.phase.visitors[0]?.from ?? state.phase.biteAt) + 200
          : state.phase.biteAt + 200;
      state = press(state, HOOK, now, rng);
      // Hold through a pull every fourth cast, otherwise reel in bursts.
      while (state.phase.kind === 'fighting') {
        state = press(state, REEL, now, rng);
        now += i % 4 === 1 ? 3000 : 900;
        state = release(state, now);
        now += 500;
        state = tick(state, now);
      }
      // A landed fish goes in the bucket before the next cast.
      if (state.carrying) ({ state, now } = stowCatch(state, now));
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

  it('shows Cast, then Hook, then Reel, then the way to the bucket', () => {
    expect(shownAction(seasoned(), 0)).toEqual(CAST);
    expect(shownAction(waiting, HOOK_SETTLE_MS)).toEqual(HOOK);
    expect(shownAction(biting, BITE)).toEqual(HOOK);
    expect(shownAction(fight, HOOKED)).toEqual(REEL);
    expect(shownAction(caught.state, caught.now)).toEqual({
      kind: 'go',
      ready: false,
      to: 'bucket',
    });
  });

  it('shows Hook as not ready until the bobber has landed', () => {
    expect(shownAction(waiting, 0)).toEqual({ kind: 'hook', ready: false });
    expect(shownAction(waiting, HOOK_SETTLE_MS - 1)).toEqual({ kind: 'hook', ready: false });
    expect(shownAction(waiting, HOOK_SETTLE_MS)).toEqual(HOOK);
  });

  it('the bite does not change the button: the player has to read the bobber', () => {
    expect(shownAction(biting, BITE + 10)).toEqual(shownAction(waiting, BITE - 10));
  });

  it('after a miss Cast is ready at once', () => {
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

  it('Cast pressed straight after a catch does nothing: the cat has a fish in its paw', () => {
    const at = caught.state.lastOutcome?.at ?? 0;
    expect(caught.state.carrying).toEqual({ fish: 'minnow', sizeCm: SIZE_CM.minnow[0] });
    expect(caught.state.basket.minnow).toBe(0);
    expect(canCast(caught.state)).toBe(false);
    expect(press(caught.state, CAST, at + 10, low)).toBe(caught.state);
    expect(press(caught.state, CAST, at + 5000, low)).toBe(caught.state);
  });

  it('the way to the bucket is drawn as not ready, and pressing it does nothing', () => {
    const shown = shownAction(caught.state, caught.now);
    expect(shown.ready).toBe(false);
    expect(press(caught.state, shown, caught.now + 10, low)).toBe(caught.state);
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
  const before = play().catchFish().catchFish().sell('minnow', 'minnow').catchFish().state;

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
    expect(canCast(after)).toBe(true);
    expect(cast(after, at, low).phase.kind).toBe('waiting');
  }

  const waiting = cast(before, 100_000, half);
  if (waiting.phase.kind !== 'waiting') throw new Error('not waiting');
  const { biteAt, biteEndsAt } = waiting.phase;

  it('starts from two coins and one minnow', () => {
    expect(before.coins).toBe(2);
    expect(before.basket).toEqual({ minnow: 1, buttonfish: 0 });
  });

  it('a spooked fish keeps the basket and the coins', () => {
    const after = hook(waiting, 101_000, low);
    expect(after.lastOutcome).toMatchObject({ why: 'spooked' });
    expectNothingLost(after);
  });

  it('a cast where nothing bites keeps the basket and the coins', () => {
    const empty = cast(before, 100_000, castDice('minnow', [], false));
    const after = tick(empty, 130_000);
    expect(after.lastOutcome).toMatchObject({ why: 'nothing' });
    expectNothingLost(after);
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
  const withStall = () => play(fresh({ coins: 3 })).buy('stall');

  it('nobody orders two minnows before the stall is bought', () => {
    // Every share of the roll a newcomer could get, with and without the rod.
    for (const hasRod of [false, true]) {
      for (const share of [0, 0.2, 0.45, 0.7, 0.999]) {
        const start = { ...initialState(), hasRod };
        const arrived = tick(
          { ...start, crowd: { ...start.crowd, rolls: [share], cursor: 0 } },
          FIRST_CUSTOMER_MS,
        );
        expect(arrived.crowd.queue).toHaveLength(1);
        expect(arrived.crowd.queue[0]?.order).not.toBe('pair');
      }
    }
  });

  it('pays six coins for two minnows, again and again', () => {
    const game = withStall();
    expect(game.state.coins).toBe(0);
    game.catchFish().catchFish().sell('pair');
    expect(game.state.coins).toBe(6);
    expect(game.state.basket.minnow).toBe(0);
    expect(game.state.ordersFilled).toBe(1);

    game.catchFish().catchFish().sell('pair');
    expect(game.state.coins).toBe(12);
    expect(game.state.ordersFilled).toBe(2);

    game.catchFish().catchFish().sell('pair');
    expect(game.state.coins).toBe(18);
    expect(game.state.ordersFilled).toBe(3);
  });

  it('needs two minnows for an order', () => {
    const game = withStall().catchFish();
    const atStall = goTo(game.state, 'stall', game.now);
    const waiting = withCustomers(atStall.state, atStall.now, 'pair');
    const customer = waiting.crowd.queue[0];
    if (!customer) throw new Error('no customer');
    expect(canFill(waiting, customer)).toBe(false);
    expect(servable(waiting, atStall.now)).toBeNull();
    expect(serve(waiting, customer.id, atStall.now)).toBe(waiting);
  });

  it('takes only two minnows and leaves the rest of the bucket', () => {
    const state = withCustomers(
      fresh({
        hasStall: true,
        hasRod: true,
        basket: { minnow: 3, buttonfish: 2 },
        x: PLACE_X.stall,
      }),
      0,
      'pair',
    );
    const after = serve(state, state.crowd.queue[0]?.id ?? 0, 0);
    expect(after.coins).toBe(6);
    expect(after.basket).toEqual({ minnow: 1, buttonfish: 2 });
  });

  it('single fish still sell at the listed price once the stall is open', () => {
    const game = withStall().catchFish().sell('minnow');
    expect(game.state.coins).toBe(1);
    game.catchFish().catchFish().catchFish().sell('minnow', 'minnow', 'minnow');
    expect(game.state.coins).toBe(4);
    expect(game.state.ordersFilled).toBe(0);
  });
});

describe('Longer Rod', () => {
  const withRod = () => play(fresh({ coins: 3 })).buy('rod');

  it('the deep spot cannot be chosen without the rod', () => {
    const state = fresh();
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
    const game = withRod().catchFish().sell('buttonfish');
    expect(game.state.coins).toBe(3);
    expect(ORDERS.buttonfish).toEqual({ fish: 'buttonfish', count: 1, pays: 3 });
    expect(ORDERS.minnow).toEqual({ fish: 'minnow', count: 1, pays: 1 });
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
    const waiting = cast(fresh({ coins: 6 }), 0, low);
    const bought = buy(waiting, 'rod');
    expect(bought.hasRod).toBe(true);
    expect(bought.spot).toBe('near');
    const { state } = fightWell(hook(bought, BITE + 10, low), BITE + 10);
    expect(state.carrying?.fish).toBe('minnow');
  });

  it('the spot cannot change while a line is in the water or a fish is on it', () => {
    const waiting = cast(seasoned({ hasRod: true }), 0, low);
    expect(selectSpot(waiting, 'deep', 10)).toBe(waiting);
    const fight = hook(waiting, BITE + 10, low);
    expect(selectSpot(fight, 'deep', BITE + 20)).toBe(fight);
  });
});

describe('selling', () => {
  it('nobody can be served from an empty bucket', () => {
    const state = withCustomers(fresh({ x: PLACE_X.stall }), 0, 'minnow');
    expect(servable(state, 0)).toBeNull();
    expect(serve(state, state.crowd.queue[0]?.id ?? 0, 0)).toBe(state);
  });

  it('buying does not disturb a cast or a fight in progress', () => {
    const waiting = cast(fresh({ coins: 6 }), 0, low);
    const bought = buy(waiting, 'stall');
    expect(bought.coins).toBe(3);
    expect(bought.phase).toBe(waiting.phase);

    const fight = hook(bought, BITE + 10, low);
    const { state } = fightWell(fight, BITE + 10);
    expect(state.carrying?.fish).toBe('minnow');
  });
});

describe('surprise catches', () => {
  it('leaves the lesson alone, then offers the seal with either regular hook window', () => {
    for (const n of [0, 1, 2]) {
      const start = fresh({ caught: { minnow: n, buttonfish: 0 } });
      expect(cast(start, 0, rolls(0, 0, 0.999)).phase).toMatchObject({ fish: 'minnow' });
    }
    for (const start of [seasoned(), deep()]) {
      const ordinary = SPOT_FISH[start.spot];
      const wait = waitOf(start, castDice(ordinary, [], true, { seal: 0.99 }));
      expect(wait.fish).toBe('seal');
      expect(wait.biteEndsAt - wait.biteAt).toBe(HOOK_WINDOW_MS[ordinary]);
    }
    const upgraded = seasoned({ hasRod: true, hasStall: true, spot: 'deep' });
    expect(
      waitOf(upgraded, castDice('buttonfish', [], true, { species: 0.9, seal: 0.99 })).fish,
    ).toBe('seal');
    const sea = seasoned({ spot: 'ocean', hasRod: true, seaRod: true });
    const wait = waitOf(sea, castDice('jelly', [], true, { species: 0.999 }));
    expect(wait.fish).toBe('chomper');
  });

  it('rolls separate strong pulls and a longer, replayable starter-rod fight', () => {
    const line = cast(seasoned(), 0, castDice('minnow', [], true, { seal: 0.99 }));
    const start = hook(line, BITE, seeded(8));
    const phase = fighting(start);
    expect(phase.fish).toBe('seal');
    expect(FIGHT.seal.pullPerS).toBeGreaterThan(FIGHT.buttonfish.pullPerS);
    expect(FIGHT.seal.pullStrainPerS).toBeGreaterThan(FIGHT.buttonfish.pullStrainPerS);
    expect(new Set(phase.pulls.map((p) => p.to - p.from)).size).toBeGreaterThan(1);
    for (const [i, pull] of phase.pulls.entries()) {
      expect(pull.from).toBeGreaterThan(phase.pulls[i - 1]?.to ?? BITE);
    }
    const fine = fightWell(start, BITE);
    const heavy = fightWell(
      hook(cast(deep(), 0, castDice('buttonfish', [])), BITE, seeded(8)),
      BITE,
    );
    expect(heavy.state.carrying?.fish).toBe('buttonfish');
    expect(fine.state.carrying?.fish).toBe('seal');
    expect(fine.now).toBeGreaterThan(heavy.now);
    // The same inputs, drawing only at changes of the button and a single late frame.
    let sparse = holdStart(start, BITE + 10);
    for (const pull of phase.pulls) {
      if (pull.from >= fine.now) break;
      sparse = holdEnd(sparse, Math.ceil(pull.from / 10) * 10);
      sparse = holdStart(sparse, Math.ceil(pull.to / 10) * 10);
    }
    expect(tick(sparse, fine.now + 10_000)).toEqual(fine.state);
    expect(tick(holdStart(start, BITE), BITE + 30_000).lastOutcome).toMatchObject({
      why: 'snapped',
    });
  });

  it('credits a hidden roll below 2% only on landing, including in The Deep Sea', () => {
    for (const start of [
      seasoned(),
      seasoned({ spot: 'ocean', hasRod: true, seaRod: true, dockSpend: 3 }),
    ]) {
      for (const cane of [0.01999, 0.02, 0.02001]) {
        const expected = Number(cane < 0.02);
        const dice = castDice(SPOT_FISH[start.spot], [], true, { cane });
        const fight = hooked(start, dice);
        expect(fight.canes).toBe(0);
        expect(fromSave(toSave(fight))?.canes).toBe(0);
        const { state, now } = fightWell(fight, BITE + 100);
        expect(state.canes).toBe(expected);
        expect(state.carrying?.fish).toBe(SPOT_FISH[start.spot]);
        expect(basketCount(state.caught)).toBe(basketCount(start.caught) + 1);
        expect(state.coins).toBe(0);
        expect(tick(state, now + 10_000).canes).toBe(expected);
        expect(fromSave(toSave(state))).toMatchObject({
          canes: expected,
          carrying: state.carrying,
          lastOutcome: null,
        });
      }
    }
  });

  it('loses the hidden cane on a miss, a snapped line or an escape', () => {
    const start = seasoned({ canes: 1 });
    const line = cast(start, 0, castDice('minnow', [], true, { cane: 0 }));
    const fight = hook(line, BITE, low);
    const noBite = cast(start, 0, castDice('minnow', [], false, { cane: 0 }));
    for (const miss of [
      hook(line, 1000, low),
      tick(noBite, 60_000),
      tick(line, 60_000),
      tick(fight, 60_000),
      tick(holdStart(fight, BITE), 60_000),
    ]) {
      expect(miss.lastOutcome?.kind).toBe('missed');
      expect(miss.canes).toBe(1);
      expect(miss.caught).toEqual(start.caught);
    }
  });

  it('keeps a starter seal and cane through reload, then sells each once at its fixed price', () => {
    const fight = hooked(seasoned(), castDice('minnow', [], true, { seal: 0.99, cane: 0 }));
    const { state } = fightWell(fight, BITE + 100);
    const loaded = fromSave(toSave(state));
    if (!loaded) throw new Error('lost starter catch');
    const bucket = stowCatch(loaded, 0).state;
    const morning = sleep({ ...bucket.farm, remainingMs: 0 }, low);
    const restored = fromSave(toSave({ ...bucket, farm: morning }));
    expect(restored).toMatchObject({ farm: { day: 2 }, canes: 1, basket: { seal: 1 } });
    expect(basketCount(bucket.basket)).toBe(1);
    expect(loaded.best.seal).toBe(state.carrying?.sizeCm);
    const stocked = {
      ...loaded,
      x: PLACE_X.stall,
      farm: {
        ...loaded.farm,
        house: true,
        plots: [null, null, null, null],
        carrots: 1,
        harvested: 1,
      },
    };
    const waiting = tick(stocked, 45_000);
    expect(waiting.crowd.queue.map((c) => c.order)).toEqual(['cane', 'seal']);
    const sold = serve(waiting, 1, 45_000);
    expect(sold).toMatchObject({
      coins: 30,
      canes: 0,
      carrying: state.carrying,
      farm: { carrots: 1 },
    });
    expect(serve(sold, 1, 45_000)).toBe(sold);
    const done = serve(sold, 2, 45_000);
    expect(done).toMatchObject({
      coins: 50,
      canes: 0,
      carrying: null,
      farm: { carrots: 1, sales: 2, earnings: 50 },
    });
    expect(fromSave(toSave(done))?.canes).toBe(0);
  });

  it('reserves canes only for new arrivals at or after the landing, even on a late frame', () => {
    const fight = hooked(fresh(), low);
    const holding = holdStart(fight, BITE + 100);
    const end = fightAt(fighting(holding), 60_000).end;
    if (end?.kind !== 'caught') throw new Error('expected a landed fish');
    for (const offset of [-1, 0, 1]) {
      const start = { ...holding, crowd: { ...initialState().crowd, nextAt: end.at + offset } };
      const late = tick(start, 45_000);
      expect(late).toEqual(tick(tick(tick(start, end.at - 1), end.at), 45_000));
      expect(late.crowd.queue.map((c) => c.order)).toEqual(
        offset < 0 ? ['minnow', 'cane'] : ['cane', 'minnow'],
      );
      const regular = serve({ ...late, x: PLACE_X.stall }, offset < 0 ? 1 : 2, 45_000);
      expect(regular).toMatchObject({ coins: 1, canes: 1, carrying: null });
    }
    const two = tick({ ...initialState(), canes: 2 }, 45_000);
    expect(two.crowd.queue.map((c) => c.order)).toEqual(['cane', 'cane']);
    const empty = withCustomers(fresh({ x: PLACE_X.stall }), 0, 'cane');
    expect(serve(empty, 1, 0)).toBe(empty);
  });
});

describe('fish after both dock upgrades', () => {
  const start = seasoned({ hasStall: true, hasRod: true, dockSpend: 9 });
  it('the lightning rod costs 100 coins and adds 10% to each uncommon and rare fish', () => {
    const share = (lightning: boolean) => {
      const counts = { minnow: 0, mousefish: 0, flying: 0, parrot: 0, teal: 0 } as Record<
        string,
        number
      >;
      for (let i = 0; i < 1000; i++) counts[biteFish('near', (i + 0.5) / 1000, lightning)]! += 1;
      return Object.values(counts).map((n) => n / 1000);
    };
    expect(share(false)).toEqual([0.45, 0.2, 0.15, 0.1, 0.1]);
    expect(share(true)).toEqual([0.15, 0.3, 0.25, 0.2, 0.1]);
    const home = buyHouse({ ...start, coins: 104 });
    expect(improve({ ...home, coins: 99 }, 'lightning').farm.owned).not.toContain('lightning');
    const charged = improve(home, 'lightning');
    expect(charged.coins).toBe(home.coins - 100);
    expect(charged.farm.owned).toContain('lightning');
    expect(fromSave(toSave(charged))?.farm.owned).toContain('lightning');
    // The same roll that would be a minnow brings a Mousefish on the lightning rod.
    const plain = cast({ ...home, spot: 'near' }, 0, rolls(0, 0, 0, 0.5));
    const lit = cast({ ...charged, spot: 'near' }, 0, rolls(0, 0, 0, 0.5));
    expect(plain.phase).toMatchObject({ fish: 'minnow' });
    expect(lit.phase).toMatchObject({ fish: 'mousefish' });
  });
  it('keeps the original catch until the second purchase, then shares the spot', () => {
    for (const [spot, ids] of [
      ['near', ['minnow', 'mousefish', 'flying', 'parrot']],
      ['deep', ['buttonfish', 'eel', 'barracuda', 'angler']],
    ] as const) {
      for (const n of [0, 0.549, 0.55, 0.749, 0.75, 0.899, 0.9, 0.999]) {
        const i = Number(n >= 0.55) + Number(n >= 0.75) + Number(n >= 0.9);
        expect(biteFish(spot, n)).toBe(ids[i]);
      }
      expect(
        cast({ ...start, spot, hasStall: false }, 0, rolls(0, 0, 0, 0.94)).phase,
      ).toMatchObject({ fish: ids[0] });
    }
  });
  it('keeps a new catch, resells it from the bucket after reload and records its own best', () => {
    for (const [spot, share, id, price] of [
      ['near', 0.18, 'teal', 2],
      ['deep', 0.13, 'royal', 25],
      ['deep', 0.15, 'smiley', 25],
      ['near', 0.55, 'mousefish', 2],
      ['near', 0.75, 'flying', 3],
      ['near', 0.9, 'parrot', 4],
      ['deep', 0.55, 'eel', 3],
      ['deep', 0.75, 'barracuda', 4],
      ['deep', 0.9, 'angler', 5],
    ] as const) {
      const castOut = cast({ ...start, spot }, 0, rolls(0, 0, 0, share));
      if (castOut.phase.kind !== 'waiting') throw new Error('expected cast');
      const now = castOut.phase.biteAt + 100;
      const landed = fightWell(hook(castOut, now, low), now);
      expect(landed.state.carrying).toEqual({ fish: id, sizeCm: SIZE_CM[id][0] });
      expect(landed.state.best[id]).toBe(SIZE_CM[id][0]);
      expect(landed.state.best.buttonfish).toBe(0);
      const held = fromSave(toSave(landed.state));
      if (!held) throw new Error('lost catch');
      const atBucket = goTo(held, 'bucket', 0);
      const saved = fromSave(toSave(stow(atBucket.state, atBucket.now)));
      if (!saved) throw new Error('lost stock');
      expect(basketCount(saved.basket)).toBe(1);
      const open = tick({ ...saved, x: PLACE_X.stall }, 40000);
      expect(open.crowd.queue[0]?.order).toBe(id);
      const sold = serve(open, open.crowd.queue[0]!.id, 40000);
      expect(sold.coins).toBe(price);
      expect(basketCount(sold.basket)).toBe(0);
      expect(sold.caught[id]).toBe(1);
    }
  });
  it('asks a newcomer for the paw before the most valuable special, and a catch changes no order', () => {
    const stock = {
      ...start,
      crowd: initialState().crowd,
      basket: { minnow: 0, buttonfish: 0, angler: 1, parrot: 1 },
    };
    // The first asks for the dearest rare fish, the next for another nobody has asked for.
    expect(tick(stock, 40000).crowd.queue.map((c) => c.order)).toEqual(['angler', 'parrot']);
    expect(
      tick({ ...stock, carrying: { fish: 'eel', sizeCm: 35 } }, 40000).crowd.queue.map(
        (c) => c.order,
      ),
    ).toEqual(['eel', 'angler']);
    // One rare fish is asked for once; the next newcomer wants an ordinary fish.
    const one = { ...stock, basket: { minnow: 0, buttonfish: 0, parrot: 1 } };
    const line2 = tick(one, 40000).crowd.queue.map((c) => c.order);
    expect(line2[0]).toBe('parrot');
    expect(['pair', 'buttonfish', 'minnow']).toContain(line2[1]);
    const full = withCustomers(start, 0, 'pair', 'buttonfish');
    const line = cast(full, 0, rolls(0, 0, 0, 0.75));
    const landed = fightWell(hook(line, 1600, low), 1600).state;
    expect(landed.carrying?.fish).toBe('flying');
    expect(landed.crowd.queue.map((c) => c.order)).toEqual(['pair', 'buttonfish']);
  });
  it('a customer who arrives before a fish is landed cannot order it, however late the frame', () => {
    const line = cast(
      { ...start, crowd: { ...start.crowd, nextAt: null } },
      0,
      rolls(0, 0, 0, 0.9),
    );
    if (line.phase.kind !== 'waiting') throw new Error('expected cast');
    let fight = hook(line, line.phase.biteAt + 100, low);
    let now = line.phase.biteAt + 100;
    // Fight until the next step would land the fish.
    for (;;) {
      if (fight.phase.kind !== 'fighting') throw new Error('landed too soon');
      const ahead = fightAt(fight.phase, now + 10).end;
      if (ahead) break;
      now += 10;
      fight = isPulling(fight.phase, now) ? holdEnd(fight, now) : holdStart(fight, now);
    }
    if (fight.phase.kind !== 'fighting') throw new Error('not fighting');
    const landsAt = fightAt(fight.phase, now + 10).end?.at ?? 0;
    expect(fight.phase.fish).toBe('parrot');
    // A customer steps on just before the parrot comes out of the water.
    const due = { ...fight, crowd: { ...fight.crowd, nextAt: landsAt - 1 } };
    const late = tick(due, landsAt + 5);
    const prompt = tick(tick(due, landsAt - 1), landsAt + 5);
    expect(late.carrying?.fish).toBe('parrot');
    expect(late.crowd.queue.map((c) => c.order)).toEqual(prompt.crowd.queue.map((c) => c.order));
    expect(late.crowd.queue[0]?.order).not.toBe('parrot');
  });
  it('counts each species at its own spot and takes each legend home once', () => {
    const home = {
      ...start,
      farm: { ...start.farm, house: true, owned: ['pond', 'largePond'] as const },
      caught: { minnow: 1, buttonfish: 1, parrot: 1, eel: 1 },
    };
    for (const [spot, base, share, pet] of [
      ['near', 'minnow', 0.09, 'octopus'],
      ['deep', 'buttonfish', 0.22, 'king'],
    ] as const) {
      expect(visitingPet({ ...home, hasStall: false }, base, share)).toBeNull();
      expect(
        visitingPet({ ...home, caught: { minnow: 1, buttonfish: 1 } }, base, share),
      ).toBeNull();
      expect(visitingPet(home, base, share)).toBe(pet);
      expect(visitingPet(home, base, spot === 'near' ? 0.15 : 0.28)).toBeNull();
      const line = cast({ ...home, spot }, 0, rolls(0, 0, 0, share));
      const landed = fightWell(hook(line, 1600, low), 1600).state;
      expect(landed.farm.pets).toEqual([pet]);
      expect(landed.carrying).toBeNull();
      expect(landed.caught).toEqual(home.caught);
      expect(visitingPet(landed, base, share)).toBeNull();
      expect(fromSave(toSave(landed))?.farm.pets).toEqual([pet]);
    }
  });
  it('keeps the old price paid on version 10 saves and credits the new first purchase once', () => {
    const first = buy(fresh({ coins: 3 }), 'rod');
    expect(reef(first)).toEqual({ level: 1, goal: 'Seahorse · 3/6 earned' });
    expect(fromSave(toSave(first))?.dockSpend).toBe(3);
    const old = { ...toSave(first), v: 10, dockSpend: undefined };
    const restored = fromSave(old);
    expect(restored?.dockSpend).toBe(6);
    expect(restored && reef(restored).level).toBe(2);
    expect(fromSave({ ...toSave(start), basket: { ...start.basket, eel: -1 } })).toBeNull();
  });
});
