/**
 * The dock round the fishing: walking, the bucket, the customers and what the
 * main button offers in each place.
 */
import { describe, expect, it } from 'vitest';
import {
  SIGN_SETTLE_MS,
  CROWD_ROLLS,
  CUSTOMER_GAP_MS,
  CUSTOMER_LOOKS,
  DOCK_LENGTH,
  FIRST_CUSTOMER_MS,
  ORDERS,
  ORDER_MIX,
  PLACE_X,
  QUEUE_MAX,
  REACH,
  RUN_SPEED,
  WALK_IN_MS,
  WALK_SPEED,
  buy,
  buyHouse,
  canCast,
  canFill,
  canWalk,
  cast,
  catX,
  hook,
  improve,
  initialState,
  press,
  rollCrowd,
  servable,
  serve,
  setRunning,
  shownAction,
  standingAt,
  startShift,
  stow,
  tick,
  walkEnd,
  walkStart,
  walkTo,
  wantedPlace,
  visitingPet,
  type GameState,
  type OrderId,
  type ShownAction,
} from './rules';
import {
  fightWell,
  fresh,
  goTo,
  low,
  rolls,
  seasoned,
  seeded,
  withCustomers,
} from './test-helpers';

/** How long the cat takes to walk `distance` along the dock. */
function msFor(distance: number): number {
  return (distance / WALK_SPEED) * 1000;
}

/** A game with a landed minnow in the cat's paw, at the edge. */
function carryingMinnow(): { state: GameState; now: number } {
  const waiting = cast(fresh(), 0, low);
  if (waiting.phase.kind !== 'waiting') throw new Error('the cast did not start');
  const at = waiting.phase.biteAt + 100;
  return fightWell(hook(waiting, at, low), at);
}

describe('walking the dock', () => {
  it('has the stall at the shore end, the edge at the water end and the bucket between', () => {
    expect(PLACE_X.stall).toBe(0);
    expect(PLACE_X.edge).toBe(DOCK_LENGTH);
    expect(PLACE_X.bucket).toBeGreaterThan(PLACE_X.stall + 2 * REACH);
    expect(PLACE_X.bucket).toBeLessThan(PLACE_X.edge - 2 * REACH);
  });

  it('a held arrow walks at a steady speed', () => {
    const walking = walkStart(fresh(), -1, 1000);
    expect(walking.walk).toEqual({ from: 100, since: 1000, to: 0, run: false });
    expect(walking.facing).toBe(-1);
    expect(standingAt(walking)).toBeNull();
    expect(catX(walking, 1000)).toBe(100);
    expect(catX(walking, 1500)).toBeCloseTo(100 - WALK_SPEED / 2);
    expect(catX(walking, 2000)).toBeCloseTo(100 - WALK_SPEED);
    // A clock that reads early cannot walk the cat backwards.
    expect(catX(walking, 0)).toBe(100);
  });

  it('runs with Shift held, from wherever the cat is when Shift changes', () => {
    expect(RUN_SPEED).toBeGreaterThan(WALK_SPEED);
    const running = walkStart(fresh(), -1, 0, true);
    expect(catX(running, 500)).toBeCloseTo(100 - RUN_SPEED / 2);
    // Shift comes up half a second in: the rest is a walk.
    const walking = setRunning(running, false, 500);
    expect(walking.walk).toEqual({ from: 100 - RUN_SPEED / 2, since: 500, to: 0, run: false });
    expect(catX(walking, 1500)).toBeCloseTo(100 - RUN_SPEED / 2 - WALK_SPEED);
    // And back down again.
    const again = setRunning(walking, true, 1500);
    expect(catX(again, 1600)).toBeCloseTo(100 - RUN_SPEED / 2 - WALK_SPEED - RUN_SPEED / 10);
    // Shift with nobody walking changes nothing, and a held arrow pressed again keeps the pace.
    const still = fresh();
    expect(setRunning(still, true, 0)).toBe(still);
    expect(setRunning(running, true, 100)).toBe(running);
    expect(walkStart(running, -1, 100, true)).toBe(running);
    // A walk that ends near a place takes its last steps at the same pace.
    const ending = walkEnd(running, ((100 - PLACE_X.bucket - 5) / RUN_SPEED) * 1000);
    expect(ending.walk?.run).toBe(true);
    expect(ending.walk?.to).toBe(PLACE_X.bucket);
  });

  it('stops at the end of the dock, where the cat turns to its customers', () => {
    const walking = walkStart(fresh(), -1, 0);
    const before = tick(walking, msFor(100) - 1);
    expect(before).toBe(walking);
    const there = tick(walking, msFor(100) + 1);
    expect(there.walk).toBeNull();
    expect(there.x).toBe(0);
    expect(standingAt(there)).toBe('stall');
    expect(there.facing).toBe(-1);
    // At the trailhead a new press can take the cat home.
    const shift = startShift(there, 3000);
    expect(canWalk(shift, -1, 3000)).toBe(true);
    expect(walkStart(shift, -1, 3000).onPier).toBe(false);
    expect(canWalk(there, 1, 3000)).toBe(true);
  });

  it('at the edge the cat faces the water and cannot walk further out', () => {
    const start = fresh();
    expect(standingAt(start)).toBe('edge');
    expect(canWalk(start, 1, 0)).toBe(false);
    expect(walkStart(start, 1, 0)).toBe(start);
    const back = goTo(goTo(start, 'stall', 0).state, 'edge', 5000);
    expect(back.state.facing).toBe(1);
  });

  it('ends in the same place however often the clock is read', () => {
    const walking = walkStart(fresh(), -1, 0);
    const release = 733;

    let often = walking;
    for (let now = 0; now <= release; now += 7) often = tick(often, now);
    often = walkEnd(often, release);

    const once = walkEnd(walking, release);
    expect(often).toEqual(once);
    expect(once.x).toBeCloseTo(100 - (WALK_SPEED * release) / 1000);
  });

  it('letting go between places stops the cat where it is', () => {
    const stopped = walkEnd(walkStart(fresh(), -1, 0), 500);
    expect(stopped.walk).toBeNull();
    expect(stopped.x).toBeCloseTo(77.5);
    expect(standingAt(stopped)).toBeNull();
    // Letting go again changes nothing.
    expect(walkEnd(stopped, 600)).toBe(stopped);
  });

  it('letting go near a place takes the last steps to it', () => {
    // 55 is nine short of the bucket.
    const letGo = walkEnd(walkStart(fresh(), -1, 0), 1000);
    expect(letGo.x).toBeCloseTo(55);
    expect(letGo.walk?.to).toBe(PLACE_X.bucket);
    const there = tick(letGo, 1000 + msFor(9) + 1);
    expect(standingAt(there)).toBe('bucket');

    // Six past the bucket: the cat turns round for it.
    const past = walkEnd(walkStart(fresh(), -1, 0), msFor(60));
    expect(past.x).toBeCloseTo(40);
    expect(past.walk?.to).toBe(PLACE_X.bucket);
    expect(past.facing).toBe(1);

    // Just outside the reach it stays put.
    const outside = walkEnd(walkStart(fresh(), -1, 0), msFor(54 - REACH - 1));
    expect(outside.walk).toBeNull();
    expect(standingAt(outside)).toBeNull();
  });

  it('letting go exactly on a place stands the cat there', () => {
    const onIt = walkEnd(walkStart(fresh(), -1, 0), msFor(54));
    expect(onIt.walk).toBeNull();
    expect(standingAt(onIt)).toBe('bucket');
  });

  it('the other arrow turns the cat round from where it has got to', () => {
    const left = walkStart(fresh(), -1, 0);
    const right = walkStart(left, 1, 500);
    expect(right.walk).toEqual({ from: 77.5, since: 500, to: 100, run: false });
    expect(right.facing).toBe(1);
    // The same arrow again is the same walk.
    expect(walkStart(right, 1, 600)).toBe(right);
  });

  it('a tap on a place walks there and stops', () => {
    const walking = walkTo(fresh(), 'bucket', 0);
    expect(walking.walk).toEqual({ from: 100, since: 0, to: PLACE_X.bucket });
    expect(walking.facing).toBe(-1);
    // A second tap on the same place is the same walk.
    expect(walkTo(walking, 'bucket', 300)).toBe(walking);
    const there = tick(walking, msFor(54) + 1);
    expect(standingAt(there)).toBe('bucket');
    // A tap on the place the cat stands at does nothing.
    expect(walkTo(there, 'bucket', 5000)).toBe(there);
    // A tap on another place part way changes where the walk ends.
    const turned = walkTo(walking, 'edge', 400);
    expect(turned.walk).toEqual({ from: 82, since: 400, to: 100 });
    expect(turned.facing).toBe(1);
  });

  it('the cat cannot walk while the line is out', () => {
    const waiting = cast(fresh(), 0, low);
    expect(canWalk(waiting, -1, 100)).toBe(false);
    expect(walkStart(waiting, -1, 100)).toBe(waiting);
    expect(walkTo(waiting, 'stall', 100)).toBe(waiting);

    if (waiting.phase.kind !== 'waiting') throw new Error('the cast did not start');
    const fight = hook(waiting, waiting.phase.biteAt + 10, low);
    expect(fight.phase.kind).toBe('fighting');
    expect(walkStart(fight, -1, waiting.phase.biteAt + 20)).toBe(fight);
    expect(walkTo(fight, 'bucket', waiting.phase.biteAt + 20)).toBe(fight);
  });

  it('the cat cannot cast away from the edge, or while it walks', () => {
    const walking = walkStart(fresh(), -1, 0);
    expect(canCast(walking)).toBe(false);
    expect(cast(walking, 100, low)).toBe(walking);
    const atBucket = goTo(fresh(), 'bucket', 0);
    expect(canCast(atBucket.state)).toBe(false);
    expect(cast(atBucket.state, atBucket.now, low)).toBe(atBucket.state);
    const back = goTo(atBucket.state, 'edge', atBucket.now);
    expect(canCast(back.state)).toBe(true);
  });
});

describe('carrying a catch to the bucket', () => {
  it('a landed fish is in the paw, not in the bucket', () => {
    const { state } = carryingMinnow();
    expect(state.carrying).toEqual({ fish: 'minnow', sizeCm: 5 });
    expect(state.basket).toEqual({ minnow: 0, buttonfish: 0 });
    expect(state.caught.minnow).toBe(1);
  });

  it('the cat carries one fish at a time: no cast until it is in the bucket', () => {
    const { state, now } = carryingMinnow();
    expect(standingAt(state)).toBe('edge');
    expect(canCast(state)).toBe(false);
    expect(cast(state, now, low)).toBe(state);
    expect(shownAction(state, now)).toEqual({ kind: 'go', ready: false, to: 'bucket' });
  });

  it('without a buyer the cat can store its catch only at the bucket', () => {
    const { state, now } = carryingMinnow();
    expect(canWalk(state, -1, now)).toBe(true);
    expect(stow(state, now)).toBe(state);

    const walking = walkTo(state, 'bucket', now);
    expect(walking.carrying).toEqual(state.carrying);
    expect(stow(walking, now + 100)).toBe(walking);
    expect(shownAction(walking, now + 100)).toEqual({ kind: 'go', ready: false, to: 'bucket' });

    const atStall = goTo(state, 'stall', now);
    expect(stow(atStall.state, atStall.now)).toBe(atStall.state);
    expect(shownAction(atStall.state, atStall.now)).toEqual({ kind: 'sell', ready: false });
  });

  it('"Put in bucket" at the bucket adds the fish to the stock', () => {
    const carrying = carryingMinnow();
    const { state, now } = goTo(carrying.state, 'bucket', carrying.now);
    const shown = shownAction(state, now);
    expect(shown).toEqual({ kind: 'stow', ready: true });

    const stowed = press(state, shown, now, low);
    expect(stowed.carrying).toBeNull();
    expect(stowed.basket).toEqual({ minnow: 1, buttonfish: 0 });
    expect(stowed.lastStow).toEqual({ fish: 'minnow', at: now });
    // Nothing else moved.
    expect(stowed.coins).toBe(0);
    expect(stowed.caught).toEqual(state.caught);
    // With empty paws the bucket has nothing more to offer.
    expect(shownAction(stowed, now)).toEqual({ kind: 'go', ready: true, to: 'edge' });
    expect(stow(stowed, now + 10)).toBe(stowed);
  });

  it('a second press that began on "Put in bucket" does not add a second fish', () => {
    const carrying = carryingMinnow();
    const { state, now } = goTo(carrying.state, 'bucket', carrying.now);
    const shown = shownAction(state, now);
    const once = press(state, shown, now, low);
    const twice = press(once, shown, now + 5, low);
    expect(twice).toBe(once);
  });

  it('the bucket keeps its fish while the cat fishes on', () => {
    const start = seasoned({ basket: { minnow: 2, buttonfish: 1 } });
    const waiting = cast(start, 0, low);
    if (waiting.phase.kind !== 'waiting') throw new Error('the cast did not start');
    const at = waiting.phase.biteAt + 100;
    const landed = fightWell(hook(waiting, at, low), at);
    const atBucket = goTo(landed.state, 'bucket', landed.now);
    expect(stow(atBucket.state, atBucket.now).basket).toEqual({ minnow: 3, buttonfish: 1 });
  });
});

describe('customers', () => {
  it('pets are rare, specific to their water and never awarded twice', () => {
    const start = buyHouse(
      seasoned({ coins: 4, hasRod: true, caught: { minnow: 4, buttonfish: 2 } }),
    );
    expect(visitingPet(start, 'minnow', 0.04)).toBe('comet');
    expect(visitingPet(start, 'buttonfish', 0.04)).toBe('queen');
    expect(visitingPet(start, 'buttonfish', 0.1)).toBe('moon');
    expect(visitingPet(start, 'buttonfish', 0.4)).toBeNull();
    expect(
      visitingPet({ ...start, farm: { ...start.farm, pets: ['moon'] } }, 'buttonfish', 0.1),
    ).toBeNull();
  });
  it('a large Whiskerfin joins the pond once and leaves Buttonfish records alone', () => {
    const start = buyHouse(
      seasoned({ coins: 4, hasRod: true, spot: 'deep', caught: { minnow: 3, buttonfish: 2 } }),
    );
    expect(visitingPet(start, 'minnow', 0.18)).toBeNull();
    expect(visitingPet(start, 'buttonfish', 0.14)).toBe('whiskerfin');
    expect(visitingPet(start, 'buttonfish', 0.22)).toBeNull();
    const castOut = cast(start, 0, rolls(0, 0, 0, 0.18));
    if (castOut.phase.kind !== 'waiting') throw new Error('unable to cast');
    const at = castOut.phase.biteAt + 100;
    const hooked = hook(castOut, at, rolls(0.999, 0));
    expect(hooked.phase).toMatchObject({ kind: 'fighting', pet: 'whiskerfin', sizeCm: 50 });
    const { state } = fightWell(hooked, at);
    expect(state.farm.pets).toEqual(['whiskerfin']);
    expect(state.best).toEqual(start.best);
    expect(state.caught).toEqual(start.caught);
    expect(visitingPet(state, 'buttonfish', 0.18)).toBeNull();
    expect(visitingPet(state, 'buttonfish', 0.1)).toBeNull();
    const pond = improve({ ...state, coins: 12 }, 'pond');
    expect(visitingPet(pond, 'buttonfish', 0.1)).toBe('moon');
  });
  it('a crowned bite only becomes a pet after a successful fight', () => {
    const start = buyHouse(
      seasoned({ coins: 4, hasRod: true, spot: 'deep', caught: { minnow: 3, buttonfish: 2 } }),
    );
    function deep(state: GameState, now: number) {
      const waiting = cast(state, now, low);
      if (waiting.phase.kind !== 'waiting') throw new Error('unable to cast');
      const at = waiting.phase.biteAt + 100;
      return fightWell(hook(waiting, at, low), at);
    }
    const castOut = cast(start, 0, low);
    if (castOut.phase.kind !== 'waiting') throw new Error('unable to cast');
    const bite = tick(castOut, castOut.phase.biteAt);
    expect(bite.phase).toMatchObject({ kind: 'biting', pet: 'queen' });
    expect(tick(bite, castOut.phase.biteEndsAt).farm.pets.includes('queen')).toBe(false);
    const hooked = hook(bite, castOut.phase.biteAt + 100, low);
    expect(hooked.phase).toMatchObject({ kind: 'fighting', pet: 'queen' });
    expect(hooked.farm.pets.includes('queen')).toBe(false);
    const escaped = tick(hooked, 60000);
    expect(escaped.lastOutcome?.kind).toBe('missed');
    expect(escaped.farm.pets.includes('queen')).toBe(false);
    const queen = deep(escaped, 61000);
    expect(queen.state.farm.pets.includes('queen')).toBe(true);
    expect(queen.state.carrying).toBeNull();
    expect(deep(queen.state, queen.now + 4000).state.carrying?.fish).toBe('buttonfish');
  });
  it('a catch never changes what the waiting customers asked for', () => {
    for (const [basket, orders] of [
      [{ minnow: 1, buttonfish: 0 }, ['minnow', 'buttonfish']],
      [{ minnow: 0, buttonfish: 0 }, ['pair', 'buttonfish']],
    ] as const) {
      const start = withCustomers(seasoned({ hasRod: true, hasStall: true, basket }), 0, ...orders);
      const waiting = cast(start, 0, low);
      if (waiting.phase.kind !== 'waiting') throw new Error('unable to cast');
      const at = waiting.phase.biteAt + 100;
      const landed = fightWell(hook(waiting, at, low), at);
      expect(landed.state.carrying?.fish).toBe('minnow');
      expect(landed.state.crowd.queue.map((c) => c.order)).toEqual(orders);
      const stowed = goTo(landed.state, 'bucket', landed.now);
      const kept = tick(stow(stowed.state, stowed.now), stowed.now + 60_000);
      expect(kept.crowd.queue.map((c) => c.order)).toEqual(orders);
    }
  });

  it('the first customer steps onto the dock a few seconds into the game', () => {
    const start = initialState(1000);
    expect(start.crowd.queue).toEqual([]);
    expect(tick(start, 1000 + FIRST_CUSTOMER_MS - 1)).toBe(start);

    const arrived = tick(start, 1000 + FIRST_CUSTOMER_MS);
    const at = 1000 + FIRST_CUSTOMER_MS;
    expect(arrived.crowd.queue).toHaveLength(1);
    expect(arrived.crowd.queue[0]).toMatchObject({
      id: 1,
      order: 'minnow',
      readyAt: at + WALK_IN_MS,
    });
    expect(arrived.crowd.nextId).toBe(2);
  });

  it('a customer cannot be served until they reach the counter', () => {
    const start = { ...initialState(0), basket: { minnow: 1, buttonfish: 0 }, x: PLACE_X.stall };
    const at = FIRST_CUSTOMER_MS;
    const walkingIn = tick(start, at + WALK_IN_MS - 1);
    expect(servable(walkingIn, at + WALK_IN_MS - 1)).toBeNull();
    expect(shownAction(walkingIn, at + WALK_IN_MS - 1)).toEqual({ kind: 'sell', ready: false });
    expect(serve(walkingIn, 1, at + WALK_IN_MS - 1)).toBe(walkingIn);
    expect(servable(walkingIn, at + WALK_IN_MS)?.id).toBe(1);
  });

  it('the next customer comes after a gap inside the range, sooner once the stall is open', () => {
    for (const [owned, span] of [
      [false, CUSTOMER_GAP_MS.crate],
      [true, CUSTOMER_GAP_MS.stall],
    ] as const) {
      for (let seed = 1; seed <= 30; seed += 1) {
        const start = rollCrowd({ ...initialState(0), hasStall: owned }, seeded(seed));
        const arrived = tick(start, FIRST_CUSTOMER_MS);
        const gap = (arrived.crowd.nextAt ?? 0) - FIRST_CUSTOMER_MS;
        expect(gap).toBeGreaterThanOrEqual(span[0]);
        expect(gap).toBeLessThanOrEqual(span[1]);
      }
    }
    expect(CUSTOMER_GAP_MS.stall[1]).toBeLessThan(CUSTOMER_GAP_MS.crate[1]);
  });

  it('customers wait until served and a third only comes when there is room', () => {
    const waiting = tick(
      { ...initialState(), x: PLACE_X.stall, basket: { minnow: 2, buttonfish: 0 } },
      600_000,
    );
    expect(waiting.crowd.queue.map((c) => c.id)).toEqual([1, 2]);
    expect(waiting.crowd.left).toEqual([]);
    const served = serve(waiting, 1, 600_000);
    expect(served.coins).toBe(1);
    expect(tick(served, 600_000 + CUSTOMER_GAP_MS.crate[0] - 1).crowd.queue).toHaveLength(1);
    const later = tick(served, 600_000 + CUSTOMER_GAP_MS.crate[1]);
    expect(later.crowd.queue).toHaveLength(QUEUE_MAX);
    expect(later.crowd.queue[1]?.readyAt).toBeGreaterThanOrEqual(
      600_000 + CUSTOMER_GAP_MS.crate[0] + WALK_IN_MS,
    );
  });

  it('the queue is the same however often the clock is read', () => {
    const start = rollCrowd(initialState(0), seeded(7));
    let often = start;
    for (let now = 0; now <= 240_000; now += 16) often = tick(often, now);
    const once = tick(start, 240_000);
    expect(often.crowd).toEqual(once.crowd);
    expect(once.crowd.nextId).toBe(3);
  });

  it('tick takes no random source: the rolls are in the state and go round again', () => {
    const start = initialState(0);
    expect(start.crowd.rolls).toHaveLength(CROWD_ROLLS);
    for (const each of start.crowd.rolls) {
      expect(each).toBeGreaterThanOrEqual(0);
      expect(each).toBeLessThan(1);
    }
    expect(tick(start, 600_000)).toEqual(tick(start, 600_000));

    // A full line does not consume any more rolls.
    const later = tick(start, 600_000);
    expect(later.crowd.cursor).toBe(6);
    expect(later.crowd.cursor).toBeLessThan(CROWD_ROLLS);
  });

  it('rollCrowd rolls fresh customers and leaves everything else alone', () => {
    const start = tick(initialState(0), FIRST_CUSTOMER_MS);
    const rolled = rollCrowd(start, seeded(3));
    expect(rolled.crowd.rolls).toHaveLength(CROWD_ROLLS);
    expect(rolled.crowd.rolls).not.toEqual(start.crowd.rolls);
    expect(rolled.crowd.cursor).toBe(0);
    // The customer at the counter and the one on the way keep their times.
    expect(rolled.crowd.queue).toBe(start.crowd.queue);
    expect(rolled.crowd.nextAt).toBe(start.crowd.nextAt);
    expect({ ...rolled, crowd: start.crowd }).toEqual(start);
    // The same dice give the same crowd.
    expect(rollCrowd(start, seeded(3))).toEqual(rolled);
    // A broken random source cannot break the rolls.
    const broken = rollCrowd(start, () => Number.NaN);
    expect(broken.crowd.rolls.every((each) => each === 0)).toBe(true);
    expect(tick(broken, 60_000).crowd.nextId).toBeGreaterThan(2);
  });

  function ordersSeen(owned: Partial<GameState>, seed: number): OrderId[] {
    return Array.from({ length: 100 }, (_, i) =>
      tick(
        rollCrowd({ ...initialState(0), ...owned }, seeded((seed + i) * 93713)),
        30000,
      ).crowd.queue.map((c) => c.order),
    ).flat();
  }

  it('customers only ask for fish the player can catch and sell', () => {
    const neither = ordersSeen({}, 1);
    expect(new Set(neither)).toEqual(new Set(['minnow']));

    const stall = ordersSeen({ hasStall: true }, 2);
    expect(new Set(stall)).toEqual(new Set(['pair', 'minnow']));

    const rod = ordersSeen({ hasRod: true }, 3);
    expect(new Set(rod)).toEqual(new Set(['buttonfish', 'minnow']));

    const both = ordersSeen({ hasStall: true, hasRod: true }, 4);
    expect(new Set(both)).toEqual(new Set(['pair', 'buttonfish', 'minnow']));

    // The table says the same thing.
    expect(ORDER_MIX.neither.map(([order]) => order)).toEqual(['minnow']);
    expect(ORDER_MIX.stall.map(([order]) => order)).not.toContain('buttonfish');
    expect(ORDER_MIX.rod.map(([order]) => order)).not.toContain('pair');
    for (const mix of Object.values(ORDER_MIX)) {
      expect(mix.reduce((sum, [, share]) => sum + share, 0)).toBeCloseTo(1);
    }
  });

  it('where there is a choice, a newcomer does not repeat the order ahead of them', () => {
    for (const owned of [{ hasStall: true }, { hasRod: true }, { hasStall: true, hasRod: true }]) {
      let state = rollCrowd({ ...initialState(0), ...owned }, seeded(11));
      let pairsOfCustomers = 0;
      for (let now = 0; now <= 600_000; now += 500) {
        state = tick(state, now);
        const [front, behind] = state.crowd.queue;
        if (front && behind) {
          pairsOfCustomers += 1;
          expect(behind.order).not.toBe(front.order);
        }
      }
      expect(pairsOfCustomers).toBeGreaterThan(100);
    }
  });

  it('welcomes Turtle Bub and Disco Penguin from the morning after opening night', () => {
    const base = initialState();
    for (const [roll, look] of [
      [0.8, 6],
      [0.95, 7],
    ] as const) {
      const visitor = (day: number, completedDay: number) =>
        tick(
          rollCrowd(
            { ...base, farm: { ...base.farm, day }, dinner: { ...base.dinner, completedDay } },
            () => roll,
          ),
          FIRST_CUSTOMER_MS,
        ).crowd.queue[0]?.look;
      expect(visitor(3, 0)).toBeLessThan(6);
      expect(visitor(3, 3)).toBeLessThan(6);
      expect(visitor(4, 3)).toBe(look);
    }
  });

  it('each customer is one of the characters there are to draw', () => {
    const looks = new Set<number>();
    for (let i = 1; i <= 100; i++) {
      const state = tick(rollCrowd(initialState(0), seeded(i * 93713)), 30000);
      for (const each of state.crowd.queue) looks.add(each.look);
    }
    expect([...looks].sort()).toEqual(Array.from({ length: CUSTOMER_LOOKS }, (_, i) => i));
  });

  it('buying the stall changes who comes next, not who is already waiting', () => {
    const waiting = tick({ ...initialState(0), coins: 6 }, FIRST_CUSTOMER_MS);
    const bought = buy(waiting, 'stall');
    expect(bought.crowd).toBe(waiting.crowd);
    expect(bought.crowd.queue[0]?.order).toBe('minnow');
    // With a minnow customer ahead, the newcomer at the stall wants the pair.
    const next = tick(bought, bought.crowd.nextAt ?? 0);
    expect(next.crowd.queue[1]?.order).toBe('pair');
  });
});

describe('manning the stall', () => {
  const stocked = (patch: Partial<GameState> = {}): GameState =>
    fresh({ basket: { minnow: 2, buttonfish: 1 }, x: PLACE_X.stall, facing: -1, ...patch });

  it('the cat has to stand at the stall to sell', () => {
    const atEdge = withCustomers(stocked({ x: PLACE_X.edge }), 0, 'minnow');
    const id = atEdge.crowd.queue[0]?.id ?? 0;
    expect(serve(atEdge, id, 100)).toBe(atEdge);
    // The button at the edge is still Cast: selling takes a walk.
    expect(shownAction(atEdge, 100)).toEqual({ kind: 'cast', ready: true });
    expect(wantedPlace(atEdge, 100)).toBe('stall');

    const walking = walkTo(atEdge, 'stall', 100);
    expect(serve(walking, id, 200)).toBe(walking);
    expect(shownAction(walking, 200)).toEqual({ kind: 'go', ready: true, to: 'stall' });

    const there = goTo(atEdge, 'stall', 100);
    expect(serve(there.state, id, there.now).coins).toBe(1);
  });

  it('"Sell" hands over the fish and takes the coins', () => {
    const state = withCustomers(stocked(), 0, 'minnow');
    const customer = state.crowd.queue[0];
    if (!customer) throw new Error('no customer');
    const shown = shownAction(state, 100);
    expect(shown).toEqual({ kind: 'sell', ready: true, customer: customer.id });

    const sold = press(state, shown, 100, low);
    expect(sold.coins).toBe(1);
    expect(sold.basket).toEqual({ minnow: 1, buttonfish: 1 });
    expect(sold.crowd.queue).toEqual([]);
    expect(sold.crowd.left).toEqual([{ customer, at: 100, served: true }]);
    expect(sold.ordersFilled).toBe(0);
    // Nobody left to serve.
    expect(shownAction(sold, 100)).toEqual({ kind: 'sell', ready: false });
  });

  it('each order takes its fish and pays its price', () => {
    const cases: Array<[OrderId, number, GameState['basket']]> = [
      ['minnow', 1, { minnow: 1, buttonfish: 1 }],
      ['buttonfish', 3, { minnow: 2, buttonfish: 0 }],
      ['pair', 6, { minnow: 0, buttonfish: 1 }],
    ];
    for (const [order, pays, left] of cases) {
      const state = withCustomers(stocked({ hasStall: true, hasRod: true }), 0, order);
      const sold = serve(state, state.crowd.queue[0]?.id ?? 0, 50);
      expect(sold.coins).toBe(pays);
      expect(sold.basket).toEqual(left);
      expect(sold.ordersFilled).toBe(order === 'pair' ? 1 : 0);
    }
  });

  it('a customer whose order the bucket cannot fill is not served', () => {
    const state = withCustomers(
      stocked({ basket: { minnow: 1, buttonfish: 0 }, hasStall: true }),
      0,
      'pair',
    );
    const customer = state.crowd.queue[0];
    if (!customer) throw new Error('no customer');
    expect(canFill(state, customer)).toBe(false);
    expect(servable(state, 100)).toBeNull();
    expect(shownAction(state, 100)).toEqual({ kind: 'sell', ready: false });
    expect(serve(state, customer.id, 100)).toBe(state);
    // With nobody to serve, the cat is wanted back at the water.
    expect(wantedPlace(state, 100)).toBe('edge');
  });

  it('with two at the counter, Sell serves the one who pays most', () => {
    const state = withCustomers(stocked({ hasStall: true }), 0, 'minnow', 'pair');
    const [first, second] = state.crowd.queue;
    expect(servable(state, 10)?.id).toBe(second?.id);
    const sold = press(state, shownAction(state, 10), 10, low);
    expect(sold.coins).toBe(6);
    expect(sold.crowd.queue.map((each) => each.id)).toEqual([first?.id]);
    // The bucket is out of minnows now, so the other customer has to wait.
    expect(shownAction(sold, 20)).toEqual({ kind: 'sell', ready: false });
  });

  it('the first in line wins when two pay the same, and a customer who can be served beats one who cannot', () => {
    const same = withCustomers(stocked(), 0, 'minnow', 'minnow');
    expect(servable(same, 10)?.id).toBe(same.crowd.queue[0]?.id);

    const oneFillable = withCustomers(
      stocked({ basket: { minnow: 1, buttonfish: 0 }, hasStall: true }),
      0,
      'pair',
      'minnow',
    );
    expect(servable(oneFillable, 10)?.id).toBe(oneFillable.crowd.queue[1]?.id);
  });

  it('serves directly from a paw, combines a pair and never spends an unrelated catch', () => {
    for (const order of ['minnow', 'pair', 'buttonfish'] as const) {
      const state = withCustomers(
        stocked({
          hasStall: true,
          hasRod: true,
          basket: { minnow: order === 'pair' ? 1 : 0, buttonfish: 1 },
          carrying: { fish: 'minnow', sizeCm: 7 },
        }),
        0,
        order,
      );
      const shown = shownAction(state, 600_000);
      expect(shown).toMatchObject({ kind: 'sell', ready: true });
      const sold = press(state, shown, 600_000, low);
      expect(sold.basket).toEqual({ minnow: 0, buttonfish: order === 'buttonfish' ? 0 : 1 });
      expect(sold.carrying).toEqual(order === 'buttonfish' ? state.carrying : null);
      expect(sold.coins - state.coins).toBe(ORDERS[order].pays);
      expect(press(sold, shown, 600_010, low).coins).toBe(sold.coins);
    }
  });
  it('Sell pressed while it was drawn as not ready does nothing, even once a customer is ready', () => {
    const waiting = withCustomers(stocked(), 500, 'minnow');
    const notYet = shownAction(waiting, 400);
    expect(notYet).toEqual({ kind: 'sell', ready: false });
    const after = press(waiting, notYet, 600, low);
    expect(after).toBe(waiting);
    expect(shownAction(after, 600).ready).toBe(true);
  });

  it('one press sells to one customer', () => {
    const state = withCustomers(stocked(), 0, 'minnow', 'minnow');
    const shown = shownAction(state, 10);
    const once = press(state, shown, 10, low);
    expect(once.coins).toBe(1);
    // The same press again, for the customer who has gone.
    expect(press(once, shown, 15, low)).toBe(once);
  });

  it('after a sale the dock goes quiet for a gap before the next customer', () => {
    for (const hasStall of [false, true]) {
      const [min, max] = CUSTOMER_GAP_MS[hasStall ? 'stall' : 'crate'];
      for (let seed = 1; seed <= 20; seed += 1) {
        const start = rollCrowd(
          { ...initialState(0), hasStall, basket: { minnow: 3, buttonfish: 0 }, x: PLACE_X.stall },
          seeded(seed),
        );
        const first = tick(start, FIRST_CUSTOMER_MS).crowd.queue[0];
        if (!first) throw new Error('nobody came');
        const served = serve(tick(start, first.readyAt), first.id, first.readyAt);
        expect(served.coins).toBeGreaterThan(0);
        expect(served.crowd.queue).toEqual([]);
        const gap = (served.crowd.nextAt ?? 0) - first.readyAt;
        expect(gap).toBeGreaterThanOrEqual(min);
        expect(gap).toBeLessThanOrEqual(max);
        expect(tick(served, first.readyAt + min - 1).crowd.queue).toEqual([]);
        expect(tick(served, first.readyAt + max).crowd.queue[0]?.id).toBe(2);
      }
    }
  });
});

describe('what the main button offers in each place', () => {
  const GO_EDGE: ShownAction = { kind: 'go', ready: true, to: 'edge' };

  it('at the edge with free paws it is Cast', () => {
    expect(shownAction(fresh(), 0)).toEqual({ kind: 'cast', ready: true });
  });

  it('between places it names where the cat is wanted, and a press walks there', () => {
    const between = fresh({ x: 70 });
    expect(shownAction(between, 0)).toEqual(GO_EDGE);
    const walking = press(between, GO_EDGE, 10, low);
    expect(walking.walk).toMatchObject({ from: 70, to: PLACE_X.edge });
    // A second press on the same sign does not start the walk again.
    expect(press(walking, GO_EDGE, 20, low)).toBe(walking);
    expect(standingAt(tick(walking, 10_000))).toBe('edge');

    const withCustomer = withCustomers(
      fresh({ x: 70, basket: { minnow: 1, buttonfish: 0 } }),
      0,
      'minnow',
    );
    expect(shownAction(withCustomer, 10)).toEqual({ kind: 'go', ready: true, to: 'stall' });
    expect(shownAction({ ...withCustomer, carrying: { fish: 'minnow', sizeCm: 6 } }, 10)).toEqual({
      kind: 'go',
      ready: true,
      to: 'stall',
    });
  });

  it('at the bucket with free paws the way is back to the edge', () => {
    const atBucket = fresh({ x: PLACE_X.bucket });
    expect(shownAction(atBucket, 0)).toEqual(GO_EDGE);
  });

  it('just after a catch a press meant for the reel does not walk away', () => {
    const { state, now } = carryingMinnow();
    const caughtAt = state.lastOutcome!.at;
    const shown = shownAction(state, now);
    expect(shown).toEqual({ kind: 'go', ready: false, to: 'bucket' });
    const after = press(state, shown, now + 10, low);
    expect(after).toBe(state);
    expect(after.walk).toBeNull();
    expect(shownAction(state, caughtAt + SIGN_SETTLE_MS - 1).ready).toBe(false);

    const later = shownAction(state, caughtAt + SIGN_SETTLE_MS);
    expect(later).toEqual({ kind: 'go', ready: true, to: 'bucket' });
    const walking = press(state, later, caughtAt + SIGN_SETTLE_MS, low);
    expect(walking.walk?.to).toBe(PLACE_X.bucket);
    expect(walking.carrying).toEqual(state.carrying);
  });

  it('at the stall with nothing to sell it walks back to fish', () => {
    const atStall = fresh({ x: PLACE_X.stall });
    expect(shownAction(atStall, 0)).toEqual(GO_EDGE);
    expect(press(atStall, GO_EDGE, 10, low).walk?.to).toBe(PLACE_X.edge);
    // With a fish in the bucket the stall waits for someone to want it.
    const stocked = fresh({ x: PLACE_X.stall, basket: { minnow: 1, buttonfish: 0 } });
    expect(shownAction(stocked, 0)).toEqual({ kind: 'sell', ready: false });
  });

  it('at sunset a press already on its way does not walk home', () => {
    const shift = startShift(fresh(), 0);
    const dusk = shift.dayEndsAt!;
    expect(shownAction(shift, dusk).ready).toBe(false);
    expect(shownAction(shift, dusk + SIGN_SETTLE_MS - 1)).toEqual({ kind: 'home', ready: false });
    expect(shownAction(shift, dusk + SIGN_SETTLE_MS)).toEqual({ kind: 'home', ready: true });
  });

  /** A cat on the pier at night, `x` along the dock. */
  function nightAt(x: number): GameState {
    const dark = fresh({ x });
    return startShift({ ...dark, farm: { ...dark.farm, remainingMs: 0 } }, 0);
  }

  it('a second tap on a walk sign that is not ready leaves the walk home going', () => {
    const night = nightAt(PLACE_X.edge);
    const walking = press(night, { kind: 'home', ready: true }, 10, low);
    expect(walking.walk?.home).toBe(true);
    const again = press(walking, { kind: 'home', ready: false }, 20, low);
    expect(again).toBe(walking);
  });

  it('after sunset it walks home from anywhere on the pier', () => {
    for (const x of [PLACE_X.stall, PLACE_X.bucket, 70, PLACE_X.edge]) {
      const night = nightAt(x);
      expect(night.onPier).toBe(true);
      const shown = shownAction(night, SIGN_SETTLE_MS);
      expect(shown).toEqual({ kind: 'home', ready: true });
      const later = tick(press(night, shown, SIGN_SETTLE_MS, low), 10_000);
      expect(later.onPier).toBe(false);
    }
  });

  it('a press that began on Cast while the cat stood at the edge does not cast from the dock', () => {
    const start = fresh();
    const shown = shownAction(start, 0);
    const walking = walkStart(start, -1, 5);
    const after = press(walking, shown, 10, low);
    expect(after).toBe(walking);
    expect(after.phase.kind).toBe('idle');
  });

  it('a press that began on "Put in bucket" after the cat walked on does nothing', () => {
    const carrying = carryingMinnow();
    const { state, now } = goTo(carrying.state, 'bucket', carrying.now);
    const shown = shownAction(state, now);
    const walking = walkStart(state, 1, now + 5);
    const after = press(walking, shown, now + 10, low);
    expect(after).toBe(walking);
    expect(after.carrying).not.toBeNull();
  });

  it('the fishing buttons come first while the line is out', () => {
    const waiting = withCustomers(
      cast(fresh({ basket: { minnow: 1, buttonfish: 0 } }), 0, low),
      0,
      'minnow',
    );
    expect(shownAction(waiting, 1000).kind).toBe('hook');
  });
});
