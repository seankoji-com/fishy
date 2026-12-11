/**
 * Helpers shared by the unit tests. Nothing in the game imports this file.
 */
import {
  PATIENCE_MS,
  PLACE_X,
  WALK_SPEED,
  catX,
  holdEnd,
  holdStart,
  initialState,
  isPulling,
  serve,
  standingAt,
  stow,
  tick,
  walkTo,
  type Customer,
  type GameState,
  type OrderId,
  type PlaceId,
  type Rng,
} from './rules';

/** A fixed random source: no nibbles, the shortest waits, the smallest fish. */
export const low: Rng = () => 0;
/** A fixed random source: one nibble, every wait at its midpoint. */
export const half: Rng = () => 0.5;

/** A random source that plays back a list, then repeats its last value. */
export function rolls(...values: number[]): Rng {
  let next = 0;
  return () => values[Math.min(next++, values.length - 1)] ?? 0;
}

/** A seeded random source (mulberry32), for tests that play many games. */
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/**
 * The same game with nobody on the way to the stall. Customers come and go
 * with the clock, which changes the state; tests about the fishing alone
 * keep them out.
 */
export function quiet(state: GameState): GameState {
  return { ...state, crowd: { ...state.crowd, queue: [], nextAt: null } };
}

/** A new game with no customers coming. */
export function fresh(patch: Partial<GameState> = {}): GameState {
  return { ...quiet(initialState()), ...patch };
}

/** A player who has caught fish before, so nothing is made easy. */
export function seasoned(patch: Partial<GameState> = {}): GameState {
  return fresh({ caught: { minnow: 5, buttonfish: 0 }, ...patch });
}

/**
 * Fight the way the hint says: hold while the fish is calm, let go the
 * moment it pulls. Returns the state once the fight is over, and when.
 */
export function fightWell(start: GameState, from: number): { state: GameState; now: number } {
  let state = start;
  let now = from;
  while (state.phase.kind === 'fighting') {
    now += 10;
    const calm = !isPulling(state.phase, now);
    state = calm ? holdStart(state, now) : holdEnd(state, now);
  }
  return { state, now };
}

/** How long the cat takes to walk from where it is to a place. */
export function walkMs(state: GameState, place: PlaceId, now: number): number {
  return Math.ceil((Math.abs(PLACE_X[place] - catX(state, now)) / WALK_SPEED) * 1000);
}

/** Walk to a place and arrive. */
export function goTo(
  start: GameState,
  place: PlaceId,
  from: number,
): { state: GameState; now: number } {
  const walking = walkTo(start, place, from);
  const now = from + walkMs(walking, place, from);
  const state = tick(walking, now);
  if (standingAt(state) !== place) throw new Error(`the cat did not reach the ${place}`);
  return { state, now };
}

/** Carry the fish in the cat's paw to the bucket, put it in and walk back to the edge. */
export function stowCatch(start: GameState, from: number): { state: GameState; now: number } {
  if (!start.carrying) throw new Error('the cat is not carrying a fish');
  const atBucket = goTo(start, 'bucket', from);
  return goTo(stow(atBucket.state, atBucket.now), 'edge', atBucket.now);
}

/** Put customers at the counter, ready to be served, in place of the queue. */
export function withCustomers(state: GameState, now: number, ...orders: OrderId[]): GameState {
  const queue: Customer[] = orders.map((order, index) => ({
    id: state.crowd.nextId + index,
    look: index % 3,
    order,
    readyAt: now,
    leavesAt: now + PATIENCE_MS,
  }));
  return {
    ...state,
    crowd: { ...state.crowd, queue, nextId: state.crowd.nextId + orders.length },
  };
}

/**
 * Walk to the stall, serve one customer for each order, and walk back to the
 * edge. The customers are put at the counter for the purpose.
 */
export function sellTo(
  start: GameState,
  from: number,
  ...orders: OrderId[]
): { state: GameState; now: number } {
  let { state, now } = goTo(start, 'stall', from);
  for (const order of orders) {
    state = withCustomers(state, now, order);
    const customer = state.crowd.queue[0];
    if (!customer) throw new Error('no customer');
    const served = serve(state, customer.id, now);
    if (served.coins === state.coins) throw new Error(`could not serve a ${order} order`);
    state = served;
    now += 100;
  }
  return goTo(state, 'edge', now);
}
