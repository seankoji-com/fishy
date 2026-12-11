/**
 * Game rules for Fishy. Pure and deterministic: every function takes the
 * current state plus the time (and a random source where needed) and returns
 * the next state. Nothing here touches the DOM, timers or storage.
 *
 * An action that is not allowed returns the same state object, so callers and
 * tests can compare by identity.
 *
 * A cast goes through three parts:
 *
 * 1. The wait. The bobber twitches at each nibble and goes right under at the
 *    real bite. Everything is rolled when the line is cast.
 * 2. The hook. A press during the bite hooks the fish. A press at any other
 *    time scares it off.
 * 3. The fight. Holding the button reels the fish in and loads the line.
 *    The fish pulls in bursts; holding through a pull snaps the line.
 */

export type FishId = 'minnow' | 'buttonfish';
export type SpotId = 'near' | 'deep';
export type PurchaseId = 'stall' | 'rod';

/** Returns a number in [0, 1), like Math.random. */
export type Rng = () => number;

/** A span of milliseconds to roll inside: shortest, longest. */
export type Span = readonly [min: number, max: number];

export const FISH_PRICE: Readonly<Record<FishId, number>> = { minnow: 2, buttonfish: 3 };
export const PURCHASE_COST: Readonly<Record<PurchaseId, number>> = { stall: 6, rod: 6 };
export const STALL_ORDER = { minnows: 2, pays: 6 } as const;
export const SPOT_FISH: Readonly<Record<SpotId, FishId>> = { near: 'minnow', deep: 'buttonfish' };

/* ------------------------------------------------------------------ */
/* Tuning: the wait and the hook                                       */
/* ------------------------------------------------------------------ */

/** From the cast to the first time the bobber moves at all. */
export const FIRST_MOVE_MS: Span = [1500, 2500];
/** How long one nibble twitches the bobber. */
export const NIBBLE_MS = 400;
/** Still water after a nibble, before the next nibble or the bite. */
export const AFTER_NIBBLE_MS: Span = [500, 1000];
/** The most nibbles before the bite. Each count from 0 up is as likely. */
export const MAX_NIBBLES: Readonly<Record<FishId, number>> = { minnow: 2, buttonfish: 3 };
/** How long the bobber stays under: the time the player has to hook. */
export const HOOK_WINDOW_MS: Readonly<Record<FishId, number>> = { minnow: 1000, buttonfish: 750 };
/** Until the first catch the player gets fewer nibbles and a longer bite. */
export const BEGINNER_MAX_NIBBLES = 1;
export const BEGINNER_HOOK_WINDOW_MS = 1500;
/**
 * The bobber takes this long to land. Hook is not ready until it has, so a
 * double tap on Cast does not scare the fish.
 */
export const HOOK_SETTLE_MS = 400;
/**
 * A second press that lands just after a catch is not a new cast. Casting is
 * held back for this long after a catch only; a miss can be retried at once.
 */
export const CAST_GUARD_MS = 350;

/* ------------------------------------------------------------------ */
/* Tuning: the fight                                                   */
/* ------------------------------------------------------------------ */

/** Where a hooked fish starts, how far it must get to escape. Caught at 0. */
export const FIGHT_START = 100;
export const FIGHT_ESCAPE = 140;
/** Pulls rolled for one fight. After the last one the fish is tired. */
export const PULLS_ROLLED = 16;

export interface FightTuning {
  /** Distance reeled in per second while the button is held and the fish is calm. */
  readonly reelPerS: number;
  /** Distance the fish swims back out per second while the button is up. */
  readonly driftPerS: number;
  /** Distance the fish gains per second during a pull, button up. */
  readonly pullPerS: number;
  /** Distance the fish gains per second during a pull, button held. */
  readonly pullHeldPerS: number;
  /** Tension gained per second while held and calm. Tension snaps at 1. */
  readonly strainPerS: number;
  /** Tension gained per second while held during a pull. */
  readonly pullStrainPerS: number;
  /** Tension lost per second while the button is up. */
  readonly easePerS: number;
  /** From the hook to the first pull. */
  readonly firstPullMs: Span;
  readonly pullMs: Span;
  /** Calm water between two pulls. */
  readonly calmMs: Span;
}

export const FIGHT: Readonly<Record<FishId, FightTuning>> = {
  minnow: {
    reelPerS: 50,
    driftPerS: 5,
    pullPerS: 16,
    pullHeldPerS: 6,
    strainPerS: 0.18,
    pullStrainPerS: 1.7,
    easePerS: 1.2,
    firstPullMs: [900, 1500],
    pullMs: [450, 750],
    calmMs: [1000, 1700],
  },
  buttonfish: {
    reelPerS: 46,
    driftPerS: 6,
    pullPerS: 18,
    pullHeldPerS: 8,
    strainPerS: 0.28,
    pullStrainPerS: 1.9,
    easePerS: 1.4,
    firstPullMs: [800, 1400],
    pullMs: [600, 1000],
    calmMs: [800, 1500],
  },
};

/** The fight until the first catch: late, weak pulls a slow hand can ride out. */
export const GENTLE_FIGHT: FightTuning = {
  reelPerS: 46,
  driftPerS: 3,
  pullPerS: 8,
  pullHeldPerS: 3,
  strainPerS: 0.05,
  pullStrainPerS: 0.9,
  easePerS: 1,
  firstPullMs: [1500, 2000],
  pullMs: [600, 800],
  calmMs: [1500, 2200],
};

/** Smallest and biggest fish of each kind, in centimetres. */
export const SIZE_CM: Readonly<Record<FishId, readonly [min: number, max: number]>> = {
  minnow: [5, 12],
  buttonfish: [14, 32],
};

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */

/** One burst of pulling, in game time. */
export interface Pull {
  readonly from: number;
  readonly to: number;
}

export interface WaitingPhase {
  readonly kind: 'waiting';
  readonly castAt: number;
  readonly fish: FishId;
  /** When each nibble starts. Each lasts `NIBBLE_MS`. */
  readonly nibbles: readonly number[];
  readonly biteAt: number;
  readonly biteEndsAt: number;
}

export interface BitingPhase {
  readonly kind: 'biting';
  readonly castAt: number;
  readonly fish: FishId;
  readonly biteAt: number;
  readonly endsAt: number;
}

export interface FightingPhase {
  readonly kind: 'fighting';
  readonly fish: FishId;
  readonly hookedAt: number;
  /** Size of the fish on the line, in centimetres. */
  readonly sizeCm: number;
  /** True for the easy fight a player gets until the first catch. */
  readonly gentle: boolean;
  readonly pulls: readonly Pull[];
  /**
   * The moment the button last went down or came up (or the hook). `distance`
   * and `tension` are the values at that moment; `fightAt` works out the
   * values for any later time, so drawing more or fewer frames cannot change
   * how a fight goes.
   */
  readonly since: number;
  readonly distance: number;
  readonly tension: number;
  readonly holding: boolean;
}

export type Phase = { readonly kind: 'idle' } | WaitingPhase | BitingPhase | FightingPhase;

/**
 * Why a cast came up empty:
 * - `spooked`: the button was pressed before the real bite.
 * - `away`: nobody hooked the bite in time.
 * - `snapped`: the line broke under too much tension.
 * - `escaped`: the fish swam too far out.
 */
export type MissReason = 'spooked' | 'away' | 'snapped' | 'escaped';

export type Outcome =
  | {
      readonly kind: 'caught';
      readonly fish: FishId;
      readonly at: number;
      readonly sizeCm: number;
      /** True when this fish beat an earlier personal best. */
      readonly newBest: boolean;
    }
  | { readonly kind: 'missed'; readonly at: number; readonly why: MissReason };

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
  /** Biggest fish of each kind so far, in centimetres. 0 means none yet. */
  readonly best: Basket;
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
    best: { minnow: 0, buttonfish: 0 },
  };
}

/** A player who has not landed a fish yet gets easier casts and fights. */
export function isBeginner(state: GameState): boolean {
  return state.caught.minnow + state.caught.buttonfish === 0;
}

/* ------------------------------------------------------------------ */
/* Rolling                                                             */
/* ------------------------------------------------------------------ */

/** One roll in [0, 1]. A broken random source cannot push it out of range. */
function roll(rng: Rng): number {
  const raw = rng();
  return Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 1) : 0;
}

function rollSpan(rng: Rng, [min, max]: Span): number {
  return Math.round(min + roll(rng) * (max - min));
}

export interface CastRoll {
  /** When each nibble starts, in milliseconds after the cast. */
  readonly nibbles: readonly number[];
  /** When the bobber goes under, in milliseconds after the cast. */
  readonly biteAfter: number;
  /** How long it stays under. */
  readonly hookWindow: number;
}

/** Roll the whole wait for one cast: the nibbles, then the bite. */
export function rollCast(rng: Rng, fish: FishId, beginner: boolean): CastRoll {
  const most = beginner ? BEGINNER_MAX_NIBBLES : MAX_NIBBLES[fish];
  const count = Math.min(Math.floor(roll(rng) * (most + 1)), most);
  const nibbles: number[] = [];
  let at = rollSpan(rng, FIRST_MOVE_MS);
  for (let i = 0; i < count; i += 1) {
    nibbles.push(at);
    at += NIBBLE_MS + rollSpan(rng, AFTER_NIBBLE_MS);
  }
  return {
    nibbles,
    biteAfter: at,
    hookWindow: beginner ? BEGINNER_HOOK_WINDOW_MS : HOOK_WINDOW_MS[fish],
  };
}

/** Roll the size of a fish. Small ones are common and big ones are rare. */
export function rollSizeCm(rng: Rng, fish: FishId): number {
  const [min, max] = SIZE_CM[fish];
  const luck = roll(rng);
  return Math.round(min + luck * luck * (max - min));
}

/** Roll when the fish pulls: times after the hook, in order, never touching. */
export function rollPulls(rng: Rng, tuning: FightTuning, hookedAt: number): Pull[] {
  const pulls: Pull[] = [];
  let at = hookedAt + rollSpan(rng, tuning.firstPullMs);
  for (let i = 0; i < PULLS_ROLLED; i += 1) {
    const to = at + rollSpan(rng, tuning.pullMs);
    pulls.push({ from: at, to });
    at = to + rollSpan(rng, tuning.calmMs);
  }
  return pulls;
}

/* ------------------------------------------------------------------ */
/* The wait                                                            */
/* ------------------------------------------------------------------ */

/** True while a nibble is twitching the bobber. */
export function isNibbling(phase: Phase, now: number): boolean {
  if (phase.kind !== 'waiting') return false;
  return phase.nibbles.some((at) => now >= at && now < at + NIBBLE_MS);
}

function miss(state: GameState, at: number, why: MissReason): GameState {
  return { ...state, phase: { kind: 'idle' }, lastOutcome: { kind: 'missed', at, why } };
}

/* ------------------------------------------------------------------ */
/* The fight                                                           */
/* ------------------------------------------------------------------ */

export function fightTuning(phase: FightingPhase): FightTuning {
  return phase.gentle ? GENTLE_FIGHT : FIGHT[phase.fish];
}

export type FightEnd = 'caught' | 'snapped' | 'escaped';

export interface FightReading {
  /** How far out the fish is: `FIGHT_START` at the hook, 0 at the dock. */
  readonly distance: number;
  /** How loaded the line is, 0 to 1. */
  readonly tension: number;
  /** True while the fish is pulling. */
  readonly pulling: boolean;
  /** Set once the fight is over, with the moment it ended. */
  readonly end: { readonly kind: FightEnd; readonly at: number } | null;
}

/** True if the fish is pulling at `time`. */
export function isPulling(phase: FightingPhase, time: number): boolean {
  return phase.pulls.some((pull) => time >= pull.from && time < pull.to);
}

/**
 * Where a fight stands at `now`. Between two changes of the button and the
 * fish's mood everything moves at a steady rate, so this walks from the last
 * button change to `now` one steady stretch at a time and stops at the exact
 * moment the fish is landed, the line snaps or the fish gets away.
 */
export function fightAt(phase: FightingPhase, now: number): FightReading {
  const tuning = fightTuning(phase);
  let time = phase.since;
  let distance = phase.distance;
  let tension = phase.tension;

  while (time < now) {
    const pull = phase.pulls.find((each) => time >= each.from && time < each.to);
    const next = pull ? pull.to : (phase.pulls.find((each) => each.from > time)?.from ?? now);
    const until = Math.min(next, now);
    const seconds = (until - time) / 1000;

    let distanceRate: number;
    let tensionRate: number;
    if (phase.holding) {
      distanceRate = pull ? tuning.pullHeldPerS : -tuning.reelPerS;
      tensionRate = pull ? tuning.pullStrainPerS : tuning.strainPerS;
    } else {
      distanceRate = pull ? tuning.pullPerS : tuning.driftPerS;
      tensionRate = -tuning.easePerS;
    }

    // The first thing to happen in this stretch ends the fight. A fish that
    // reaches the dock in the same instant the line would snap is caught.
    let endsIn = Number.POSITIVE_INFINITY;
    let kind: FightEnd | null = null;
    if (distanceRate < 0 && distance / -distanceRate <= seconds) {
      endsIn = distance / -distanceRate;
      kind = 'caught';
    }
    if (distanceRate > 0 && (FIGHT_ESCAPE - distance) / distanceRate <= seconds) {
      endsIn = (FIGHT_ESCAPE - distance) / distanceRate;
      kind = 'escaped';
    }
    if (tensionRate > 0 && (1 - tension) / tensionRate <= seconds) {
      const snapsIn = (1 - tension) / tensionRate;
      if (snapsIn < endsIn) {
        endsIn = snapsIn;
        kind = 'snapped';
      }
    }
    if (kind) {
      const at = time + endsIn * 1000;
      return {
        distance: kind === 'caught' ? 0 : distance + distanceRate * endsIn,
        tension: kind === 'snapped' ? 1 : Math.max(tension + tensionRate * endsIn, 0),
        pulling: pull !== undefined,
        end: { kind, at },
      };
    }

    distance += distanceRate * seconds;
    tension = Math.max(tension + tensionRate * seconds, 0);
    time = until;
  }

  return { distance, tension, pulling: isPulling(phase, now), end: null };
}

function land(state: GameState, phase: FightingPhase, at: number): GameState {
  const fish = phase.fish;
  const before = state.best[fish];
  return {
    ...state,
    phase: { kind: 'idle' },
    basket: addFish(state.basket, fish, 1),
    caught: addFish(state.caught, fish, 1),
    best: { ...state.best, [fish]: Math.max(before, phase.sizeCm) },
    lastOutcome: {
      kind: 'caught',
      fish,
      at,
      sizeCm: phase.sizeCm,
      // The very first fish of a kind sets the mark; it does not beat one.
      newBest: before > 0 && phase.sizeCm > before,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Time                                                                */
/* ------------------------------------------------------------------ */

/**
 * Advance time. A waiting line starts biting at `biteAt`; a bite nobody
 * hooks is a miss. A fight ends when the fish is landed, the line snaps or
 * the fish gets away. A miss changes nothing but the phase and
 * `lastOutcome`: the basket and the coins stay as they were.
 *
 * Nothing here is random: the cast and the hook rolled everything already.
 */
export function tick(state: GameState, now: number): GameState {
  const phase = state.phase;
  if (phase.kind === 'waiting') {
    if (now < phase.biteAt) return state;
    if (now >= phase.biteEndsAt) return miss(state, phase.biteEndsAt, 'away');
    return {
      ...state,
      phase: {
        kind: 'biting',
        castAt: phase.castAt,
        fish: phase.fish,
        biteAt: phase.biteAt,
        endsAt: phase.biteEndsAt,
      },
    };
  }
  if (phase.kind === 'biting') {
    return now >= phase.endsAt ? miss(state, phase.endsAt, 'away') : state;
  }
  if (phase.kind === 'fighting') {
    const end = fightAt(phase, now).end;
    if (!end) return state;
    if (end.kind === 'caught') return land(state, phase, end.at);
    return miss(state, end.at, end.kind);
  }
  return state;
}

/* ------------------------------------------------------------------ */
/* Cast, hook, reel                                                    */
/* ------------------------------------------------------------------ */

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
  const fish = SPOT_FISH[current.spot];
  const rolled = rollCast(rng, fish, isBeginner(current));
  const biteAt = now + rolled.biteAfter;
  return {
    ...current,
    phase: {
      kind: 'waiting',
      castAt: now,
      fish,
      nibbles: rolled.nibbles.map((after) => now + after),
      biteAt,
      biteEndsAt: biteAt + rolled.hookWindow,
    },
  };
}

/**
 * Strike. While the bobber is right under, this hooks the fish and the fight
 * begins. During the wait, nibbles included, it scares the fish off. Before
 * the bobber has landed, and when no line is in the water, it does nothing.
 */
export function hook(state: GameState, now: number, rng: Rng): GameState {
  const current = tick(state, now);
  const phase = current.phase;
  if (phase.kind === 'waiting') {
    if (now - phase.castAt < HOOK_SETTLE_MS) return current;
    return miss(current, now, 'spooked');
  }
  if (phase.kind !== 'biting') return current;
  const gentle = isBeginner(current);
  const tuning = gentle ? GENTLE_FIGHT : FIGHT[phase.fish];
  return {
    ...current,
    phase: {
      kind: 'fighting',
      fish: phase.fish,
      hookedAt: now,
      sizeCm: rollSizeCm(rng, phase.fish),
      gentle,
      pulls: rollPulls(rng, tuning, now),
      since: now,
      distance: FIGHT_START,
      tension: 0,
      holding: false,
    },
  };
}

function setHolding(state: GameState, now: number, holding: boolean): GameState {
  const current = tick(state, now);
  const phase = current.phase;
  if (phase.kind !== 'fighting' || phase.holding === holding) return current;
  const reading = fightAt(phase, now);
  return {
    ...current,
    phase: {
      ...phase,
      since: now,
      distance: reading.distance,
      tension: reading.tension,
      holding,
    },
  };
}

/** The button went down during a fight: start reeling. */
export function holdStart(state: GameState, now: number): GameState {
  return setHolding(state, now, true);
}

/** The button came back up: stop reeling and let the line ease. */
export function holdEnd(state: GameState, now: number): GameState {
  return setHolding(state, now, false);
}

/** What the one main button offers: Cast, Hook or (hold to) Reel. */
export type ActionKind = 'cast' | 'hook' | 'reel';

/** What the main button shows at one moment. */
export interface ShownAction {
  readonly kind: ActionKind;
  /**
   * False while a press does nothing: for the short guard after a catch, and
   * while the bobber is still landing. The page draws the button as
   * unavailable then.
   */
  readonly ready: boolean;
}

/** What the main button shows for a state at a time. */
export function shownAction(state: GameState, now: number): ShownAction {
  const phase = state.phase;
  if (phase.kind === 'fighting') return { kind: 'reel', ready: true };
  if (phase.kind === 'waiting' || phase.kind === 'biting') {
    return { kind: 'hook', ready: now - phase.castAt >= HOOK_SETTLE_MS };
  }
  return { kind: 'cast', ready: canCast(state, now) };
}

/**
 * The main button went down. `shown` is what the button showed at that
 * moment. The game may have moved on since the button was last drawn, which
 * happens once a frame. The press does what was shown and nothing else:
 *
 * - "Cast" casts.
 * - "Hook!" strikes at `now`: a fish if the bobber is under, a scared fish
 *   if it is not. If the bite has just run out it is a miss, and it does not
 *   also start a new cast.
 * - "Hold to reel" starts reeling, until `release`. If the fight has just
 *   ended it does nothing.
 * - A button shown as not ready does nothing, even if it has become ready
 *   since. The player presses again once they can see that it is.
 *
 * A press never changes what it does while it is held: one that began on
 * "Hook!" does not start reeling when the fight begins.
 */
export function press(state: GameState, shown: ShownAction, now: number, rng: Rng): GameState {
  if (shown.ready && shown.kind === 'cast') return cast(state, now, rng);
  if (shown.ready && shown.kind === 'hook') return hook(state, now, rng);
  if (shown.ready && shown.kind === 'reel') return holdStart(state, now);
  return tick(state, now);
}

/** The press that began on "Hold to reel" ended. */
export function release(state: GameState, now: number): GameState {
  return holdEnd(state, now);
}

function addFish(basket: Basket, fish: FishId, count: number): Basket {
  return { ...basket, [fish]: basket[fish] + count };
}

/* ------------------------------------------------------------------ */
/* Selling and buying                                                  */
/* ------------------------------------------------------------------ */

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
