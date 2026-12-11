/**
 * Game rules for Fishy. Pure and deterministic: every function takes the
 * current state plus the time (and a random source where needed) and returns
 * the next state. Nothing here touches the DOM, timers or storage.
 *
 * An action that is not allowed returns the same state object, so callers and
 * tests can compare by identity.
 */

export type FishId = 'minnow' | 'buttonfish';
export type SpotId = 'near' | 'deep';
export type PurchaseId = 'stall' | 'rod';

/** Returns a number in [0, 1), like Math.random. */
export type Rng = () => number;

export const FISH_PRICE: Readonly<Record<FishId, number>> = { minnow: 2, buttonfish: 3 };
export const PURCHASE_COST: Readonly<Record<PurchaseId, number>> = { stall: 6, rod: 6 };
export const STALL_ORDER = { minnows: 2, pays: 6 } as const;
export const SPOT_FISH: Readonly<Record<SpotId, FishId>> = { near: 'minnow', deep: 'buttonfish' };

/** How long the player has to reel once the bobber dips. */
export const BITE_WINDOW_MS = 2000;
export const WAIT_MIN_MS = 1200;
export const WAIT_MAX_MS = 3200;
/**
 * A second tap that lands just after a catch is a double tap on Reel, not a
 * new cast. Casting is held back for this long after a catch only; a miss can
 * be retried straight away.
 */
export const CAST_GUARD_MS = 350;

export type Phase =
  | { readonly kind: 'idle' }
  | { readonly kind: 'waiting'; readonly castAt: number; readonly biteAt: number }
  | { readonly kind: 'biting'; readonly biteAt: number; readonly endsAt: number };

export type Outcome =
  | { readonly kind: 'caught'; readonly fish: FishId; readonly at: number }
  | { readonly kind: 'missed'; readonly at: number };

export interface Basket {
  readonly minnow: number;
  readonly buttonfish: number;
}

export interface GameState {
  readonly coins: number;
  readonly basket: Basket;
  readonly hasStall: boolean;
  readonly hasRod: boolean;
  /** The spot the next cast goes to. */
  readonly spot: SpotId;
  readonly phase: Phase;
  /** Result of the most recent cast, kept so the screen can show it. */
  readonly lastOutcome: Outcome | null;
  /** Lifetime catch counts, used for hints. */
  readonly caught: Basket;
  readonly ordersFilled: number;
}

export function initialState(): GameState {
  return {
    coins: 0,
    basket: { minnow: 0, buttonfish: 0 },
    hasStall: false,
    hasRod: false,
    spot: 'near',
    phase: { kind: 'idle' },
    lastOutcome: null,
    caught: { minnow: 0, buttonfish: 0 },
    ordersFilled: 0,
  };
}

/** Pick the wait before a bite. `rng` values outside [0, 1) are clamped. */
export function rollWaitMs(rng: Rng): number {
  const raw = rng();
  const roll = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 1) : 0;
  return Math.round(WAIT_MIN_MS + roll * (WAIT_MAX_MS - WAIT_MIN_MS));
}

/**
 * Advance time. A waiting line starts biting at `biteAt`; a bite that is not
 * reeled before `endsAt` is a miss. A miss changes nothing but the phase and
 * `lastOutcome`: the basket and the coins stay as they were.
 */
export function tick(state: GameState, now: number): GameState {
  const phase = state.phase;
  if (phase.kind === 'waiting') {
    if (now < phase.biteAt) return state;
    const endsAt = phase.biteAt + BITE_WINDOW_MS;
    if (now >= endsAt) return miss(state, endsAt);
    return { ...state, phase: { kind: 'biting', biteAt: phase.biteAt, endsAt } };
  }
  if (phase.kind === 'biting' && now >= phase.endsAt) {
    return miss(state, phase.endsAt);
  }
  return state;
}

function miss(state: GameState, at: number): GameState {
  return { ...state, phase: { kind: 'idle' }, lastOutcome: { kind: 'missed', at } };
}

export function canCast(state: GameState, now: number): boolean {
  if (state.phase.kind !== 'idle') return false;
  const last = state.lastOutcome;
  if (last?.kind === 'caught' && now - last.at < CAST_GUARD_MS) return false;
  return true;
}

/** Cast at the selected spot. Only possible when no line is in the water. */
export function cast(state: GameState, now: number, rng: Rng): GameState {
  const current = tick(state, now);
  if (!canCast(current, now)) return current;
  return {
    ...current,
    phase: { kind: 'waiting', castAt: now, biteAt: now + rollWaitMs(rng) },
  };
}

/**
 * Reel in. Inside the bite window this catches the fish that lives at the
 * selected spot. Before the bite it does nothing, so an early or double tap
 * costs the player nothing. After the window the bite has already been
 * missed. The page calls this through `press`, which only reels when the
 * button showed Reel.
 */
export function reel(state: GameState, now: number): GameState {
  const current = tick(state, now);
  if (current.phase.kind !== 'biting') return current;
  const fish = SPOT_FISH[current.spot];
  return {
    ...current,
    phase: { kind: 'idle' },
    basket: addFish(current.basket, fish, 1),
    caught: addFish(current.caught, fish, 1),
    lastOutcome: { kind: 'caught', fish, at: now },
  };
}

/** What the one main button offers: Cast, Wait or Reel. */
export type ActionKind = 'cast' | 'wait' | 'reel';

/** What the main button shows at one moment. */
export interface ShownAction {
  readonly kind: ActionKind;
  /**
   * False while a press does nothing: during the wait, and for the short
   * guard after a catch. The page draws the button as unavailable then.
   */
  readonly ready: boolean;
}

/** What the main button shows for a state at a time. */
export function shownAction(state: GameState, now: number): ShownAction {
  if (state.phase.kind === 'biting') return { kind: 'reel', ready: true };
  if (state.phase.kind === 'waiting') return { kind: 'wait', ready: false };
  return { kind: 'cast', ready: canCast(state, now) };
}

/**
 * Press the main button. `shown` is what the button showed when the player
 * began the press. The game may have moved on since: the button is redrawn
 * once a frame, and a finger takes time to come back up. The press does what
 * was shown and nothing else:
 *
 * - "Wait" never catches a fish, even if the bite has begun since.
 * - "Reel" pressed after the window has closed is a miss. It does not also
 *   start a new cast.
 * - A button shown as not ready does nothing, even if it has become ready
 *   since. The player presses again once they can see that it is.
 */
export function press(state: GameState, shown: ShownAction, now: number, rng: Rng): GameState {
  if (shown.ready && shown.kind === 'cast') return cast(state, now, rng);
  if (shown.ready && shown.kind === 'reel') return reel(state, now);
  return tick(state, now);
}

function addFish(basket: Basket, fish: FishId, count: number): Basket {
  return { ...basket, [fish]: basket[fish] + count };
}

export function basketCount(basket: Basket): number {
  return basket.minnow + basket.buttonfish;
}

/** What the whole basket fetches in a regular sale. */
export function basketValue(basket: Basket): number {
  return basket.minnow * FISH_PRICE.minnow + basket.buttonfish * FISH_PRICE.buttonfish;
}

/** Regular sale: every fish in the basket at its listed price. */
export function sellBasket(state: GameState): GameState {
  if (basketCount(state.basket) === 0) return state;
  return {
    ...state,
    coins: state.coins + basketValue(state.basket),
    basket: { minnow: 0, buttonfish: 0 },
  };
}

export function canFillOrder(state: GameState): boolean {
  return state.hasStall && state.basket.minnow >= STALL_ORDER.minnows;
}

/** Stall order: two minnows for six coins. Repeatable; other fish stay put. */
export function fillOrder(state: GameState): GameState {
  if (!canFillOrder(state)) return state;
  return {
    ...state,
    coins: state.coins + STALL_ORDER.pays,
    basket: addFish(state.basket, 'minnow', -STALL_ORDER.minnows),
    ordersFilled: state.ordersFilled + 1,
  };
}

export function owns(state: GameState, item: PurchaseId): boolean {
  return item === 'stall' ? state.hasStall : state.hasRod;
}

export function canBuy(state: GameState, item: PurchaseId): boolean {
  return !owns(state, item) && state.coins >= PURCHASE_COST[item];
}

/**
 * Buy the Fish Stall or the Longer Rod. The rod opens the deep spot and, if
 * no line is in the water, points the next cast at it so the new option is
 * the obvious next thing to try. The near spot stays selectable.
 */
export function buy(state: GameState, item: PurchaseId): GameState {
  if (!canBuy(state, item)) return state;
  const coins = state.coins - PURCHASE_COST[item];
  if (item === 'stall') return { ...state, coins, hasStall: true };
  return {
    ...state,
    coins,
    hasRod: true,
    spot: state.phase.kind === 'idle' ? 'deep' : state.spot,
  };
}

export function isSpotOpen(state: GameState, spot: SpotId): boolean {
  return spot === 'near' || state.hasRod;
}

/** Choose where the next cast goes. Not while a line is in the water. */
export function selectSpot(state: GameState, spot: SpotId, now: number): GameState {
  const current = tick(state, now);
  if (current.phase.kind !== 'idle') return current;
  if (!isSpotOpen(current, spot) || current.spot === spot) return current;
  return { ...current, spot };
}
