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
 * 1. The wait. Visitors come to the circle round the bobber one at a time:
 *    fish that only look, fish too small to keep, and things that are not
 *    fish at all. Then, most times, a proper fish bites and the bobber goes
 *    right under. Everything is rolled when the line is cast.
 * 2. The hook. A press during the bite hooks the fish. A press at any other
 *    time scares it off, hooks a tiddler that has to go back, or snags
 *    whatever is drifting by.
 * 3. The fight. Holding the button reels the fish in and loads the line.
 *    The fish pulls in bursts; holding through a pull snaps the line.
 *
 * Round the fishing is the dock. The cat walks along it between three places:
 * the stall at the shore end, the bucket, and the edge over the water. It
 * casts from the edge and brings fish to the bucket or straight to the stall.
 */

import { newDinner, type Dinner } from './dinner';
import { atMirror } from './house';
import type { YardPoint } from './yard';
import {
  crops,
  ROW_SIZE,
  store,
  type Crop,
  type Plot,
  capacity,
  improvements,
  lockedReason,
  layingInterval,
  type Improvement,
  HOUSE_COST,
  upgrade,
  newFarm,
  unpack,
  serveDish,
  sideDish,
  type Farm,
  type Pet,
} from './farm';
export const FISH_PRICE = {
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
} as const;
export type FishId = keyof typeof FISH_PRICE;
export const FISH_IDS = Object.keys(FISH_PRICE) as FishId[];
type OriginalFish = 'minnow' | 'buttonfish';
export const SCHOOLS = {
  ocean: ['jelly', 'catty', 'squid', 'chomper'],
  near: ['minnow', 'mousefish', 'flying', 'parrot', 'teal'],
  deep: ['buttonfish', 'eel', 'barracuda', 'angler', 'royal', 'smiley'],
} as const;
export function isFish(id: unknown): id is FishId {
  return typeof id === 'string' && Object.hasOwn(FISH_PRICE, id);
}
/** The first spot that offers this fish. A seal can also bite at the deep spot. */
export function spotFor(fish: FishId): SpotId {
  if (fish === 'seal') return 'near';
  if (SCHOOLS.ocean.some((id) => id === fish)) return 'ocean';
  return SCHOOLS.near.some((id) => id === fish) ? 'near' : 'deep';
}
function bySpot<T>(near: T, deep: T): Readonly<Record<FishId, T>> {
  return Object.fromEntries(
    FISH_IDS.map((id) => [id, spotFor(id) === 'near' ? near : deep]),
  ) as Record<FishId, T>;
}
export type SpotId = 'near' | 'deep' | 'ocean';
export type PurchaseId = 'stall' | 'rod';
export type PlaceId = 'stall' | 'bucket' | 'edge';
/** What a customer asks for. `pair` is the stall's order: two minnows. */
export type OrderId = FishId | 'pair' | 'cane';

export function takesSide(order: OrderId): boolean {
  return order !== 'cane' && order !== 'seal';
}

/** Returns a number in [0, 1), like Math.random. */
export type Rng = () => number;

/** A span of milliseconds to roll inside: shortest, longest. */
export type Span = readonly [min: number, max: number];

export function purchaseCost(state: GameState) {
  return state.hasStall || state.hasRod ? 6 : 3;
}
export const STALL_ORDER = { minnows: 2, pays: 6 } as const;
export const SPOT_FISH: Readonly<Record<SpotId, FishId>> = {
  ocean: 'jelly',
  near: 'minnow',
  deep: 'buttonfish',
};

/** What each order takes from the bucket and what the customer pays. */
export interface Order {
  /** A giant candy cane comes from its own stock. */
  readonly fish: FishId | null;
  readonly count: number;
  readonly pays: number;
}

export const ORDERS: Readonly<Record<OrderId, Order>> = {
  ...(Object.fromEntries(
    FISH_IDS.map((fish) => [fish, { fish, count: 1, pays: FISH_PRICE[fish] }]),
  ) as Record<FishId, Order>),
  cane: { fish: null, count: 1, pays: 30 },
  pair: { fish: 'minnow', count: STALL_ORDER.minnows, pays: STALL_ORDER.pays },
};

/* ------------------------------------------------------------------ */
/* Tuning: the dock                                                    */
/* ------------------------------------------------------------------ */

/** The dock runs from 0 at the shore end to this at the water end. */
export const DOCK_LENGTH = 100;
/** Where the cat stands to use each place. */
export const PLACE_X: Readonly<Record<PlaceId, number>> = {
  stall: 0,
  bucket: 46,
  edge: DOCK_LENGTH,
};
/** How far the cat walks in a second: the whole dock takes a little over two. */
export const WALK_SPEED = 45;
/** How far the cat runs in a second, with Shift held. */
export const RUN_SPEED = 90;
/**
 * A walk that ends this close to a place finishes at the place, so a player
 * does not have to stop on an exact spot.
 */
export const REACH = 12;

/* ------------------------------------------------------------------ */
/* Tuning: customers                                                   */
/* ------------------------------------------------------------------ */

/** How many customers wait at once. A newcomer waits for a free place. */
export const QUEUE_MAX = 2;
/**
 * From the start of a shift to the first customer stepping onto the dock.
 * Long enough to land a fish first.
 */
export const FIRST_CUSTOMER_MS = 9000;
/** From one customer stepping onto the dock to the next. The stall draws a crowd. */
export const CUSTOMER_GAP_MS: Readonly<Record<'crate' | 'stall', Span>> = {
  crate: [12000, 18000],
  stall: [9000, 14000],
};
/** A customer takes this long to walk up, and cannot be served until then. */
export const WALK_IN_MS = 1600;
/** How many different customers there are to draw. */
export const CUSTOMER_LOOKS = 6;
/**
 * What customers ask for, as shares of the arrivals, by what the player
 * owns. They only ask for fish the player can catch, and only the stall
 * takes the two-minnow order.
 */
export const ORDER_MIX: Readonly<
  Record<'neither' | 'stall' | 'rod' | 'both', ReadonlyArray<readonly [OrderId, number]>>
> = {
  neither: [['minnow', 1]],
  stall: [
    ['pair', 0.6],
    ['minnow', 0.4],
  ],
  rod: [
    ['buttonfish', 0.5],
    ['minnow', 0.5],
  ],
  both: [
    ['pair', 0.4],
    ['buttonfish', 0.35],
    ['minnow', 0.25],
  ],
};
/** Customer rolls kept in the state. Each arrival uses three. */
export const CROWD_ROLLS = 24;

/* ------------------------------------------------------------------ */
/* Tuning: the wait and the hook                                       */
/* ------------------------------------------------------------------ */

/** From the cast to the first visitor, or to the bite if nothing else comes. */
export const FIRST_MOVE_MS: Span = [1500, 2500];
/**
 * What can come to the circle before the bite:
 * - `fish`: a proper fish that looks at the bait and swims off again.
 * - `tiddler`: a fish too small to keep. It nibbles, and may pull the bobber under.
 * - `thing`: not a fish. It drifts through and bumps the bobber.
 */
export type VisitorKind = 'fish' | 'tiddler' | 'thing';
/** The things that are not fish. */
export type ThingId = 'leaf' | 'boot' | 'bottle' | 'crab';
export const THINGS: readonly ThingId[] = ['leaf', 'boot', 'bottle', 'crab'];
/** The most visitors before the bite. Each count from 0 up is as likely. */
export const MAX_VISITORS: Readonly<Record<FishId, number>> = bySpot(2, 3);
/** What the visitors are, as shares. */
export const VISITOR_MIX: ReadonlyArray<readonly [VisitorKind, number]> = [
  ['fish', 0.3],
  ['tiddler', 0.35],
  ['thing', 0.35],
];
/** How long each kind of visitor stays in the circle. */
export const VISIT_MS: Readonly<Record<VisitorKind, Span>> = {
  fish: [1500, 2100],
  tiddler: [1200, 1700],
  thing: [1800, 2500],
};
/** Empty water after a visitor, before the next one or the bite. */
export const BETWEEN_VISITS_MS: Span = [600, 1100];
/** How long before the bite the fish that will bite swims in. */
export const APPROACH_MS = 500;
/** How long a nibble twitches the bobber, and how long a drifting thing bumps it. */
export const NIBBLE_MS = 400;
/** Where in its visit a tiddler goes for the bait, as a share of the visit. */
export const TIDDLER_DIP_AT = 0.4;
/** How many tiddlers pull the bobber right under, and for how long. */
export const TIDDLER_UNDER_CHANCE = 0.4;
export const TIDDLER_UNDER_MS = 500;
/** How many of the fish that only look give the bait a nibble on the way. */
export const FISH_SNIFF_CHANCE = 0.5;
/** How many casts end with no bite at all. Not all fish bite. */
export const NO_BITE_CHANCE = 0.06;
export const FOLLOW_MS = 20_000;
export const CANE_CHANCE = 0.02;
/** Share of non-pet bites at regular spots after the introductory catches. */
export const SEAL_CHANCE = 0.03;
/** How long the bobber stays under: the time the player has to hook. */
export const HOOK_WINDOW_MS: Readonly<Record<FishId, number>> = bySpot(2200, 1900);
/** Until the first catch nothing but the fish comes, and it bites for longer. */
export const BEGINNER_HOOK_WINDOW_MS = 3000;
/**
 * The next few casts are still gentle: one visitor at most, a bite every
 * time, and no tiddler pulls the bobber under. From this many catches on a
 * cast gets everything.
 */
export const FULL_CASTS_FROM = 3;
export const EARLY_MAX_VISITORS = 1;
/**
 * After a tiddler or a snag the cat takes this long to let it go. Cast is
 * not ready until it has.
 */
export const RELEASE_MS = 1000;
/**
 * The bobber takes this long to land. Hook is not ready until it has, so a
 * double tap on Cast does not scare the fish.
 */
export const HOOK_SETTLE_MS = 400;
/**
 * How long after a catch, or after sunset, a walk on the main button waits
 * before it can be pressed. A press meant for what the button showed a moment
 * ago must not send the cat off.
 */
export const SIGN_SETTLE_MS = 600;
export const FAR_CAST_MS = 550;

/* ------------------------------------------------------------------ */
/* Tuning: the fight                                                   */
/* ------------------------------------------------------------------ */

/** Where a hooked fish starts, how far it must get to escape. Caught at 0. */
export const FIGHT_START = 100;
export const FIGHT_ESCAPE = 140;
/** Pulls rolled for one fight. After the last one the fish is tired. */
export const PULLS_ROLLED = 16;
export const WIND_UP_MS = 300;
export const HEAVY_REEL_PER_S = 22;

export interface FightTuning {
  readonly style?: 'runner' | 'leaper' | 'sulker' | 'trickster';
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

const BASE_FIGHT: Record<OriginalFish, FightTuning> = {
  minnow: {
    reelPerS: 65,
    driftPerS: 5,
    pullPerS: 16,
    pullHeldPerS: 6,
    strainPerS: 0.16,
    pullStrainPerS: 1.23,
    easePerS: 1.2,
    firstPullMs: [900, 1500],
    pullMs: [700, 750],
    calmMs: [1000, 1700],
  },
  // A heavy fish. Reeling still loads the line during calm stretches,
  // but a player who reacts to the pull now has time to let go.
  buttonfish: {
    reelPerS: 46,
    driftPerS: 6,
    pullPerS: 18,
    pullHeldPerS: 8,
    strainPerS: 0.51,
    pullStrainPerS: 1.03,
    easePerS: 1.4,
    firstPullMs: [800, 1400],
    pullMs: [600, 1000],
    calmMs: [800, 1500],
  },
};

// Long, uneven bursts with enough slack between them to let the line cool.
const SEAL_FIGHT: FightTuning = {
  reelPerS: 38,
  driftPerS: 7,
  pullPerS: 24,
  pullHeldPerS: 11,
  strainPerS: 0.42,
  pullStrainPerS: 1.4,
  easePerS: 1.6,
  firstPullMs: [700, 1600],
  pullMs: [650, 1200],
  calmMs: [900, 1600],
};

function runner(base: FightTuning): FightTuning {
  return {
    ...base,
    style: 'runner',
    firstPullMs: [1150, 1350],
    pullMs: [1450, 1700],
    pullPerS: 10,
    strainPerS: 0.25,
  };
}

function leaper(base: FightTuning): FightTuning {
  return {
    ...base,
    style: 'leaper',
    // Both jumps give the same time to let go before the line snaps.
    pullStrainPerS: 1.03,
    firstPullMs: [700, 950],
    pullMs: [630, 740],
    calmMs: [1150, 1300],
    strainPerS: 0.32,
  };
}

export const FIGHT: Readonly<Record<FishId, FightTuning>> = {
  ...bySpot(BASE_FIGHT.minnow, BASE_FIGHT.buttonfish),
  mousefish: runner(BASE_FIGHT.minnow),
  barracuda: runner(BASE_FIGHT.buttonfish),
  flying: leaper(BASE_FIGHT.minnow),
  eel: leaper(BASE_FIGHT.buttonfish),
  angler: {
    ...BASE_FIGHT.buttonfish,
    style: 'sulker',
    firstPullMs: [1500, 1900],
    pullMs: [850, 1100],
    pullPerS: 10,
    strainPerS: 0.23,
  },
  parrot: {
    ...BASE_FIGHT.minnow,
    style: 'trickster',
    firstPullMs: [700, 900],
    pullMs: [620, 720],
    calmMs: [650, 850],
    strainPerS: 0.2,
  },
  seal: SEAL_FIGHT,
  royal: SEAL_FIGHT,
  smiley: SEAL_FIGHT,
  teal: BASE_FIGHT.minnow,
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
export const SIZE_CM: Readonly<Record<FishId | 'whiskerfin', readonly [min: number, max: number]>> =
  {
    minnow: [5, 12],
    buttonfish: [14, 32],
    mousefish: [8, 16],
    flying: [12, 24],
    parrot: [16, 30],
    eel: [28, 60],
    barracuda: [32, 75],
    angler: [18, 42],
    jelly: [18, 40],
    squid: [30, 75],
    catty: [35, 80],
    chomper: [55, 110],
    seal: [75, 150],
    teal: [10, 22],
    royal: [45, 95],
    smiley: [110, 180],
    whiskerfin: [35, 50],
  };

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */

/** One burst of pulling, in game time. */
export interface Pull {
  readonly from: number;
  readonly to: number;
}

/** What a visitor does to the bobber: bump it, twitch it, or pull it right under. */
export type Dip = 'bump' | 'nibble' | 'under';

/** Something that comes to the circle round the bobber, in game time. */
export interface Visitor {
  readonly prawn?: boolean;
  readonly kind: VisitorKind;
  /** For a thing: which one. Null for a fish. */
  readonly thing: ThingId | null;
  /** When it comes into the circle and when it has left. */
  readonly from: number;
  readonly to: number;
  /** When it moves the bobber and how. Null if it only passes. */
  readonly dip: { readonly how: Dip; readonly from: number; readonly to: number } | null;
}

export interface WaitingPhase {
  /** When the following shadows arrived, for their exit as the bobber flies. */
  readonly followedAt?: number;
  readonly cane?: boolean;
  readonly pet?: Pet;
  readonly kind: 'waiting';
  readonly castAt: number;
  readonly fish: FishId;
  /** Who comes to the circle before the bite, one after another. */
  readonly visitors: readonly Visitor[];
  /** False for a cast where nothing bites. It ends at `biteAt`. */
  readonly bites: boolean;
  readonly biteAt: number;
  readonly biteEndsAt: number;
}

export interface BitingPhase {
  readonly cane?: boolean;
  readonly pet?: Pet;
  readonly kind: 'biting';
  readonly castAt: number;
  readonly fish: FishId;
  readonly biteAt: number;
  readonly endsAt: number;
}

export interface FightingPhase {
  readonly cane?: boolean;
  readonly pet?: Pet;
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
 * - `small`: the player hooked a tiddler, and the cat let it go.
 * - `snag`: the player hooked something that is not a fish.
 * - `nothing`: no fish bit on this cast.
 */
export type MissReason = 'spooked' | 'away' | 'snapped' | 'escaped' | 'small' | 'snag' | 'nothing';

export type Outcome =
  | {
      readonly kind: 'caught';
      readonly cane?: boolean;
      readonly pet?: Pet;
      readonly fish: FishId;
      readonly at: number;
      readonly sizeCm: number;
      /** True when this fish beat an earlier personal best. */
      readonly newBest: boolean;
    }
  | {
      readonly kind: 'missed';
      readonly at: number;
      readonly why: MissReason;
      readonly prawn?: boolean;
      /** For a snag: what came up on the hook. */
      readonly thing?: ThingId;
    };

export type Basket = Readonly<Record<OriginalFish, number> & Partial<Record<FishId, number>>>;

/** A fish out of the water: what the cat carries from the edge to the bucket. */
export interface Catch {
  readonly fish: FishId;
  readonly sizeCm: number;
}

/**
 * A walk in progress. The cat left `from` at `since` and is heading for `to`
 * at `WALK_SPEED`. `catX` works out where it is at any later time, so drawing
 * more or fewer frames cannot change where a walk ends.
 */
export interface Walk {
  readonly from: number;
  readonly since: number;
  readonly to: number;
  /** True while the cat runs at `RUN_SPEED`. */
  readonly run?: boolean;
  /** The home sign was tapped. A plain walk to the stall stops there. */
  readonly home?: boolean;
}

export interface Customer {
  /** Counts up from 1, so the screen can tell customers apart. */
  readonly id: number;
  /** Which of the `CUSTOMER_LOOKS` characters this is. */
  readonly look: number;
  readonly order: OrderId;
  /** When the customer reaches the counter and can be served. */
  readonly readyAt: number;
}

/** A customer who has just gone, kept so the screen can show them leave. */
export interface Departure {
  readonly customer: Customer;
  readonly at: number;
  /** True if they left with their fish. */
  readonly served: boolean;
}

export interface Crowd {
  /** Customers on the dock, first in line first. */
  readonly queue: readonly Customer[];
  /** When the next customer steps onto the dock. Null means nobody is coming. */
  readonly nextAt: number | null;
  readonly nextId: number;
  /**
   * Random numbers rolled ahead of time, used in order and round again from
   * the start. `tick` reads them, so it never needs a random source.
   */
  readonly rolls: readonly number[];
  readonly cursor: number;
  /** The last few customers to leave, most recent last. */
  readonly left: readonly Departure[];
}

export interface GameState {
  readonly dinner: Dinner;
  readonly westont: 'path' | 'room' | null;
  readonly farm: Farm;
  readonly onPier: boolean;
  readonly dayEndsAt: number | null;
  readonly coins: number;
  /** The bucket on the dock: the fish the stall has to sell. */
  readonly basket: Basket;
  readonly canes: number;
  readonly dockSpend: number;
  readonly hasStall: boolean;
  readonly hasRod: boolean;
  readonly seaRod: boolean;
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
  /**
   * Where the cat stands along the dock, from 0 to `DOCK_LENGTH`. During a
   * walk this is where it set off from; use `catX` for where it is now.
   */
  readonly x: number;
  readonly walk: Walk | null;
  /** Which way the cat last walked: -1 towards the shore, 1 towards the water. */
  readonly facing: -1 | 1;
  /** The landed fish in the cat's paw, until it is put in the bucket. */
  readonly carrying: Catch | null;
  /** The last fish put in the bucket, kept so the screen can show it drop. */
  readonly lastStow: { readonly fish: FishId; readonly at: number } | null;
  readonly crowd: Crowd;
}

/**
 * The customer rolls a game starts with. They spread evenly over 0 to 1, so
 * a game that never calls `rollCrowd` still gets a mix of customers.
 */
function startingRolls(): number[] {
  const rolls: number[] = [];
  for (let i = 0; i < CROWD_ROLLS; i += 1) rolls.push((0.37 + i * 0.618034) % 1);
  return rolls;
}

/** A new game, started at game time `now`. The cat stands at the edge. */
export function initialState(now = 0): GameState {
  return {
    dinner: newDinner(),
    westont: null,
    farm: newFarm(),
    onPier: false,
    dayEndsAt: null,
    coins: 0,
    basket: { minnow: 0, buttonfish: 0 },
    canes: 0,
    dockSpend: 0,
    hasStall: false,
    hasRod: false,
    seaRod: false,
    spot: 'near',
    phase: { kind: 'idle' },
    lastOutcome: null,
    caught: { minnow: 0, buttonfish: 0 },
    ordersFilled: 0,
    best: { minnow: 0, buttonfish: 0 },
    x: PLACE_X.edge,
    walk: null,
    facing: 1,
    carrying: null,
    lastStow: null,
    crowd: {
      queue: [],
      nextAt: now + FIRST_CUSTOMER_MS,
      nextId: 1,
      rolls: startingRolls(),
      cursor: 0,
      left: [],
    },
  };
}

/** A player who has not landed a fish yet gets easier casts and fights. */
export function isBeginner(state: GameState): boolean {
  return basketCount(state.caught) === 0;
}

/**
 * How much a cast throws at the player:
 * - `first`: until the first catch. Only the fish comes, and it bites.
 * - `early`: the next few casts. One visitor at most, and a bite every time.
 * - `full`: everything.
 */
export type CastLevel = 'first' | 'early' | 'full';

export function castLevel(state: GameState): CastLevel {
  const catches = basketCount(state.caught);
  return catches === 0 ? 'first' : catches < FULL_CASTS_FROM ? 'early' : 'full';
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
  /** Who comes to the circle, with times in milliseconds after the cast. */
  readonly visitors: readonly Visitor[];
  /** False if no fish bites on this cast. */
  readonly bites: boolean;
  /**
   * When the bobber goes under, in milliseconds after the cast. On a cast
   * with no bite, when the cast runs out.
   */
  readonly biteAfter: number;
  /** How long it stays under. */
  readonly hookWindow: number;
}

function pickKind(share: number): VisitorKind {
  const total = VISITOR_MIX.reduce((sum, [, weight]) => sum + weight, 0);
  let left = share * total;
  for (const [kind, weight] of VISITOR_MIX) {
    if (left < weight) return kind;
    left -= weight;
  }
  return 'thing';
}

/** One visitor who comes into the circle at `from` and stays `lasts`. */
function visitor(
  kind: VisitorKind,
  variety: number,
  from: number,
  lasts: number,
  level: CastLevel,
): Visitor {
  const to = from + lasts;
  const middle = from + Math.round(lasts / 2 - NIBBLE_MS / 2);
  if (kind === 'thing') {
    // It bumps the bobber as it drifts past the middle of the circle.
    const thing =
      THINGS[Math.min(Math.floor(variety * THINGS.length), THINGS.length - 1)] ?? 'leaf';
    return { kind, thing, from, to, dip: { how: 'bump', from: middle, to: middle + NIBBLE_MS } };
  }
  if (kind === 'tiddler') {
    const under = level === 'full' && variety >= 1 - TIDDLER_UNDER_CHANCE;
    const dipAt = from + Math.round(lasts * TIDDLER_DIP_AT);
    return {
      kind,
      ...(variety < 0.3 ? { prawn: true } : {}),
      thing: null,
      from,
      to,
      dip: under
        ? { how: 'under', from: dipAt, to: dipAt + TIDDLER_UNDER_MS }
        : { how: 'nibble', from: dipAt, to: dipAt + NIBBLE_MS },
    };
  }
  const sniffs = variety >= 1 - FISH_SNIFF_CHANCE;
  return {
    kind,
    thing: null,
    from,
    to,
    dip: sniffs ? { how: 'nibble', from: middle, to: middle + NIBBLE_MS } : null,
  };
}

/**
 * Roll the whole wait for one cast: the visitors, then the bite. Every
 * visitor takes the same four rolls (what it is, which one, how long it
 * stays and the gap after it), so a test can line the dice up.
 */
export function rollCast(rng: Rng, fish: FishId, level: CastLevel, followed = false): CastRoll {
  const most = level === 'first' ? 0 : level === 'early' ? EARLY_MAX_VISITORS : MAX_VISITORS[fish];
  const count = Math.min(Math.floor(roll(rng) * (most + 1)), most);
  const visitors: Visitor[] = [];
  let at = rollSpan(rng, FIRST_MOVE_MS);
  for (let i = 0; i < count; i += 1) {
    const kind = pickKind(roll(rng));
    const variety = roll(rng);
    const lasts = rollSpan(rng, VISIT_MS[kind]);
    visitors.push(visitor(kind, variety, at, lasts, level));
    at += lasts + rollSpan(rng, BETWEEN_VISITS_MS);
  }
  // Keep the bite roll in its usual place even when a follower guarantees it.
  const bites = level !== 'full' || roll(rng) < 1 - NO_BITE_CHANCE || followed;
  if (!bites) {
    // The last fish looks, and leaves. The cast runs out when it has gone.
    const lasts = VISIT_MS.fish[0];
    visitors.push(visitor('fish', 0, at, lasts, level));
    at += lasts + BETWEEN_VISITS_MS[0];
  }
  return {
    visitors,
    bites,
    biteAfter: at,
    hookWindow: level === 'first' ? BEGINNER_HOOK_WINDOW_MS : HOOK_WINDOW_MS[fish],
  };
}

/** Roll the size of a fish. Small ones are common and big ones are rare. */
export function rollSizeCm(rng: Rng, fish: keyof typeof SIZE_CM): number {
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
    if (tuning.style === 'runner' || tuning.style === 'sulker') break;
    if (tuning.style === 'trickster' && pulls.length === 2) break;
    at = to + rollSpan(rng, tuning.calmMs);
  }
  return pulls;
}

/* ------------------------------------------------------------------ */
/* The wait                                                            */
/* ------------------------------------------------------------------ */

/** The visitor in the circle at `now`, or null while the water is empty. */
export function visitorAt(phase: Phase, now: number): Visitor | null {
  if (phase.kind !== 'waiting') return null;
  return phase.visitors.find((each) => now >= each.from && now < each.to) ?? null;
}

/**
 * What the bobber is doing at `now`: bumped by something drifting past,
 * twitched by a nibble, or right under. Null while it sits still. A real
 * bite and a tiddler's tug both pull it under: the bobber alone does not say
 * which, the fish in the circle does.
 */
export function dipAt(phase: Phase, now: number): Dip | null {
  if (phase.kind === 'biting') return 'under';
  const dip = visitorAt(phase, now)?.dip;
  return dip && now >= dip.from && now < dip.to ? dip.how : null;
}

function miss(state: GameState, at: number, why: MissReason, thing?: ThingId): GameState {
  return {
    ...state,
    phase: { kind: 'idle' },
    lastOutcome: thing
      ? { kind: 'missed', at, why, thing }
      : {
          kind: 'missed',
          at,
          why,
          ...(why === 'small' && visitorAt(state.phase, at)?.prawn ? { prawn: true } : {}),
        },
  };
}

/* ------------------------------------------------------------------ */
/* The fight                                                           */
/* ------------------------------------------------------------------ */

export function fightTuning(phase: FightingPhase): FightTuning {
  return phase.gentle ? GENTLE_FIGHT : FIGHT[phase.fish];
}

/** The angler digs in until it bolts. The parrot rolls over between its two tugs. */
export function fightRest(phase: FightingPhase, now: number) {
  const { style } = fightTuning(phase);
  const [first, second] = phase.pulls;
  if (style === 'sulker' && first && now < first.from) return 'heavy';
  if (style === 'trickster' && first && second && now >= first.to && now < second.from)
    return 'feint';
  return null;
}

/** A turn or a dive precedes the strain. Negative progress is the wind-up. */
export function fightMove(phase: FightingPhase, now: number) {
  const { style } = fightTuning(phase);
  if (!style) return null;
  const pull = phase.pulls.find((p) => now < p.to);
  if (!pull) return null;
  if (now < pull.from - WIND_UP_MS) return null;
  // Don't warn of a jump when the current reel will land the fish first.
  if (now < pull.from && phase.holding && fightAt(phase, pull.from).end?.kind === 'caught')
    return null;
  const progress = (now - pull.from) / (now < pull.from ? WIND_UP_MS : pull.to - pull.from);
  return { style, progress };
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
      const reel = fightRest(phase, time) === 'heavy' ? HEAVY_REEL_PER_S : tuning.reelPerS;
      distanceRate = pull ? tuning.pullHeldPerS : -reel;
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
  const landed = {
    ...state,
    phase: { kind: 'idle' } as const,
    canes: state.canes + (phase.cane ? 1 : 0),
  };
  const outcome = {
    kind: 'caught' as const,
    fish,
    at,
    sizeCm: phase.sizeCm,
    ...(phase.cane ? { cane: true } : {}),
  };
  // A landed pet lives in the pond and never becomes stock for the stall.
  if (phase.pet) {
    return {
      ...landed,
      farm: { ...state.farm, pets: [...state.farm.pets, phase.pet] },
      lastOutcome: { ...outcome, newBest: false, pet: phase.pet },
    };
  }
  const before = state.best[fish] ?? 0;
  return {
    ...landed,
    carrying: { fish, sizeCm: phase.sizeCm },
    caught: addFish(state.caught, fish, 1),
    best: { ...state.best, [fish]: Math.max(before, phase.sizeCm) },
    lastOutcome: {
      ...outcome,
      // The very first fish of a kind sets the mark; it does not beat one.
      newBest: before > 0 && phase.sizeCm > before,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Time                                                                */
/* ------------------------------------------------------------------ */

/** A shift starts on entering the dock. Time at home is free. */
export function startShift(state: GameState, now: number): GameState {
  if (state.dayEndsAt !== null) return state;
  return tick({ ...state, onPier: true, dayEndsAt: now + state.farm.remainingMs }, now);
}

export function timeLeft(state: GameState, now: number) {
  return state.dayEndsAt === null
    ? state.farm.remainingMs
    : Math.max(0, Math.ceil(state.dayEndsAt - now));
}

/** Sunset closes the queue and unhooked lines. Walking and fights keep going. */
export function tick(state: GameState, now: number): GameState {
  const walk = state.walk;
  const arrival = walk?.home
    ? walk.since + (walk.from * 1000) / (walk.run ? RUN_SPEED : WALK_SPEED)
    : Infinity;
  // Even a late frame charges only the walk, never time spent at home.
  const at = Math.min(now, arrival);
  const end = state.dayEndsAt ?? Infinity;
  const closed = at >= end;
  const lineAt = state.phase.kind === 'fighting' ? at : Math.min(at, end);
  // Customers arriving before a landing cannot order the new catch.
  const landing = state.phase.kind === 'fighting' ? fightAt(state.phase, at).end : null;
  const before =
    landing?.kind === 'caught' ? tickCrowd(state, Math.min(landing.at, end), true) : state;
  let next = tickCrowd(tickLine(before, lineAt), Math.min(at, end), closed);
  if (closed) {
    if (next.phase.kind === 'waiting' || next.phase.kind === 'biting')
      next = { ...next, phase: { kind: 'idle' } };
    if (next.crowd.nextAt !== null || next.crowd.queue.length) {
      const { queue, left } = next.crowd;
      const leaving = queue.map((customer) => ({ customer, at: end, served: false }));
      next = {
        ...next,
        crowd: {
          ...next.crowd,
          queue: [],
          nextAt: null,
          left: [...left, ...leaving].slice(-DEPARTURES_KEPT),
        },
      };
    }
  }
  if (walk?.home && now >= arrival) return leavePier(next, arrival);
  next = tickWalk(next, at);
  if (state.dayEndsAt === null) return next;
  const remainingMs = timeLeft(state, at);
  // Checkpoint the countdown once per second, without writing storage every frame.
  return Math.ceil(remainingMs / 1000) === Math.ceil(next.farm.remainingMs / 1000)
    ? next
    : { ...next, farm: { ...next.farm, remainingMs } };
}

/**
 * A waiting line starts biting at `biteAt`; a bite nobody hooks is a miss.
 * A cast where no fish bites ends there instead. A fight ends when the fish is landed, the line snaps or the fish gets
 * away. A miss changes nothing but the phase and `lastOutcome`: the bucket
 * and the coins stay as they were.
 */
function tickLine(state: GameState, now: number): GameState {
  const phase = state.phase;
  if (phase.kind === 'waiting') {
    if (now < phase.biteAt) return state;
    if (!phase.bites) return miss(state, phase.biteAt, 'nothing');
    if (now >= phase.biteEndsAt) return miss(state, phase.biteEndsAt, 'away');
    return {
      ...state,
      phase: {
        kind: 'biting',
        ...(phase.cane ? { cane: true } : {}),
        ...(phase.pet ? { pet: phase.pet } : {}),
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

/**
 * When the cat has finished letting go of a tiddler or a snag. Before that
 * it cannot cast. Any other time it is free at once.
 */
export function castReadyAt(state: GameState): number {
  const last = state.lastOutcome;
  const letting = last?.kind === 'missed' && (last.why === 'small' || last.why === 'snag');
  return letting ? last.at + RELEASE_MS : Number.NEGATIVE_INFINITY;
}

/**
 * The cat can cast when no line is in the water, its paws are free and it
 * stands at the edge of the dock. With `now`, it must also have finished
 * letting go of whatever the last cast brought up.
 */
export function canCast(state: GameState, now = Number.POSITIVE_INFINITY): boolean {
  return (
    (now === Infinity ? state.farm.remainingMs : timeLeft(state, now)) > 0 &&
    state.phase.kind === 'idle' &&
    state.carrying === null &&
    standingAt(state) === 'edge' &&
    now >= castReadyAt(state)
  );
}

export function catchesAt(state: GameState, spot: SpotId) {
  return SCHOOLS[spot].reduce((sum, id) => sum + (state.caught[id] ?? 0), 0);
}

/**
 * Base shares at the near and deep spots before splitting the common share:
 * the common one first, then two uncommon and one rare. The lightning rod
 * gives each of the uncommon and rare fish `LIGHTNING_BOOST` more.
 */
export const BITE_SHARES = [0.55, 0.2, 0.15, 0.1] as const;
export const LIGHTNING_BOOST = 0.1;

export function biteFish(spot: SpotId, share: number, lightning = false): FishId {
  // Whole percentages, so the edges between fish fall exactly where they should.
  const boost = lightning ? Math.round(LIGHTNING_BOOST * 100) : 0;
  const percent = share * 100;
  if (spot === 'ocean')
    return percent < 45 - 3 * boost
      ? 'jelly'
      : percent < 55 - 2 * boost
        ? 'catty'
        : percent < 85 - boost
          ? 'squid'
          : 'chomper';
  // Share the common fish's range, even with the lightning rod.
  if (spot === 'near' && percent >= 12 && percent < 22) return 'teal';
  if (spot === 'deep' && percent >= 12 && percent < 16) return percent < 14 ? 'royal' : 'smiley';
  let edge = 0;
  for (let i = 0; i < BITE_SHARES.length - 1; i += 1) {
    edge += Math.round((BITE_SHARES[i] ?? 0) * 100) + (i ? boost : -3 * boost);
    if (percent < edge) return SCHOOLS[spot][i] ?? SCHOOLS[spot][0];
  }
  return SCHOOLS[spot][3];
}

// One roll per eligible bite. Collected pets leave their share to ordinary fish.
export function visitingPet(state: GameState, fish: FishId, share: number): Pet | null {
  if (
    !state.farm.house ||
    catchesAt(state, spotFor(fish)) < 2 ||
    state.farm.pets.length >= capacity(state.farm)
  )
    return null;
  let guest: Pet | null = null;
  const expanded = state.hasRod && state.hasStall;
  if (spotFor(fish) === 'near') {
    if (share < 0.09) guest = 'comet';
    else if (expanded && share < 0.15) guest = 'octopus';
  } else if (share < 0.06) guest = 'queen';
  else if (share < 0.14) guest = 'moon';
  else if (share < 0.22) guest = 'whiskerfin';
  else if (expanded && share < 0.28) guest = 'king';
  return guest && !state.farm.pets.includes(guest) ? guest : null;
}

/** A shadow waits briefly for one more cast on this visit. */
export function followerAt(state: GameState, now: number): number | null {
  const last = state.lastOutcome;
  return state.phase.kind === 'idle' &&
    last?.kind === 'caught' &&
    now - last.at < FOLLOW_MS &&
    timeLeft(state, now) > 0
    ? last.at
    : null;
}

/** Cast at the selected spot, from the edge of the dock. */
export function cast(state: GameState, now: number, rng: Rng): GameState {
  const current = tick(state, now);
  if (!canCast(current, now)) return current;
  const fish = SPOT_FISH[current.spot];
  const level = castLevel(current);
  const followedAt = followerAt(current, now);
  const rolled = rollCast(rng, fish, level, followedAt !== null);
  const biteAt = now + rolled.biteAfter;
  const pet =
    current.spot !== 'ocean' &&
    rolled.bites &&
    current.farm.house &&
    catchesAt(current, current.spot) >= 2
      ? visitingPet(current, fish, roll(rng))
      : null;
  // The spot sets the hook window even when a seal takes the bait.
  let target = fish;
  if (rolled.bites && !pet) {
    if (current.spot === 'ocean' || (current.hasStall && current.hasRod))
      target = biteFish(current.spot, roll(rng), current.farm.owned.includes('lightning'));
    if (current.spot !== 'ocean' && level === 'full' && roll(rng) >= 1 - SEAL_CHANCE)
      target = 'seal';
  }
  // Every cast gets one hidden roll. Only land() credits it.
  const cane = roll(rng) < CANE_CHANCE;
  return {
    ...current,
    phase: {
      kind: 'waiting',
      ...(followedAt === null ? {} : { followedAt }),
      ...(cane ? { cane } : {}),
      ...(pet ? { pet } : {}),
      castAt: now,
      fish: target,
      visitors: rolled.visitors.map((each) => ({
        ...each,
        from: now + each.from,
        to: now + each.to,
        dip: each.dip && { ...each.dip, from: now + each.dip.from, to: now + each.dip.to },
      })),
      bites: rolled.bites,
      biteAt,
      biteEndsAt: biteAt + rolled.hookWindow,
    },
  };
}

/**
 * Strike. While a proper fish has the bobber right under, this hooks it and
 * the fight begins. At any other time during the wait the cast is lost:
 *
 * - with something that is not a fish in the circle, the hook snags it;
 * - while a tiddler is at the bait, the hook brings it up and the cat lets
 *   it go;
 * - otherwise the strike scares off whatever fish was about.
 *
 * Before the bobber has landed, and when no line is in the water, it does
 * nothing.
 */
export function hook(state: GameState, now: number, rng: Rng): GameState {
  const current = tick(state, now);
  const phase = current.phase;
  if (phase.kind === 'waiting') {
    if (now - phase.castAt < HOOK_SETTLE_MS) return current;
    const here = visitorAt(phase, now);
    if (here?.kind === 'thing') return miss(current, now, 'snag', here.thing ?? 'leaf');
    if (here?.kind === 'tiddler' && dipAt(phase, now)) return miss(current, now, 'small');
    return miss(current, now, 'spooked');
  }
  if (phase.kind !== 'biting') return current;
  const gentle = isBeginner(current);
  const tuning = gentle ? GENTLE_FIGHT : FIGHT[phase.fish];
  return {
    ...current,
    phase: {
      kind: 'fighting',
      ...(phase.cane ? { cane: true } : {}),
      ...(phase.pet ? { pet: phase.pet } : {}),
      fish: phase.fish,
      hookedAt: now,
      sizeCm: rollSizeCm(rng, phase.pet === 'whiskerfin' ? phase.pet : phase.fish),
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

/**
 * What the one main button offers. It depends on where the cat stands:
 *
 * - `cast`, `hook`, `reel`: fishing, at the edge of the dock.
 * - `stow`: put the fish the cat carries in the bucket, at the bucket.
 * - `sell`: serve a customer, at the stall.
 * - `go`: nothing to do here. The button names the place to walk to, and a
 *   press walks there.
 * - `home`: after sunset. A press walks home.
 */
export type ActionKind = 'cast' | 'hook' | 'reel' | 'stow' | 'sell' | 'go' | 'home';

/** What the main button shows at one moment. */
export interface ShownAction {
  readonly kind: ActionKind;
  /**
   * False while a press does nothing: while the bobber is still landing,
   * while the cat lets go of a tiddler or a snag, while nobody at the stall
   * can be served, and for a `go` or `home` just after a catch or sunset.
   * The page draws the button as unavailable then.
   */
  readonly ready: boolean;
  /** For a ready `sell`: the customer the press serves. */
  readonly customer?: number;
  /** For `go`: the place the cat has to walk to. */
  readonly to?: PlaceId;
}

/**
 * Where the cat is wanted: at the bucket with a fish in its paw, at the
 * stall when a customer can be served, and otherwise at the edge to fish.
 */
export function wantedPlace(state: GameState, now: number): PlaceId {
  if (!timeLeft(state, now) || servable(state, now)) return 'stall';
  return state.carrying ? 'bucket' : 'edge';
}

/** What the main button shows for a state at a time. */
export function shownAction(state: GameState, now: number): ShownAction {
  const phase = state.phase;
  if (phase.kind === 'fighting') return { kind: 'reel', ready: true };
  if (phase.kind === 'waiting' || phase.kind === 'biting') {
    return { kind: 'hook', ready: now - phase.castAt >= HOOK_SETTLE_MS };
  }
  const last = state.lastOutcome;
  const landed = last?.kind === 'caught' && now - last.at < SIGN_SETTLE_MS;
  // After sunset there is nothing left to do on the pier.
  if (!timeLeft(state, now)) {
    const dusk = state.dayEndsAt !== null && now - state.dayEndsAt < SIGN_SETTLE_MS;
    return { kind: 'home', ready: !landed && !dusk };
  }
  const place = standingAt(state);
  const settled = !landed;
  const go = (to: PlaceId): ShownAction => ({ kind: 'go', ready: settled, to });
  if (state.carrying && place !== 'stall') {
    return place === 'bucket' ? { kind: 'stow', ready: true } : go(wantedPlace(state, now));
  }
  if (place === 'stall') {
    const customer = servable(state, now);
    if (customer) return { kind: 'sell', ready: true, customer: customer.id };
    // Nothing left to sell: the next thing is to catch more.
    const empty = !state.carrying && !state.canes && basketCount(state.basket) === 0;
    return empty ? go('edge') : { kind: 'sell', ready: false };
  }
  if (place === 'edge') return { kind: 'cast', ready: canCast(state, now) };
  return go(wantedPlace(state, now));
}

/**
 * The main button went down. `shown` is what the button showed at that
 * moment. The game may have moved on since the button was last drawn, which
 * happens once a frame. The press does what was shown and nothing else:
 *
 * - "Cast" casts. It is not ready while the cat lets go of a tiddler or a
 *   snag.
 * - "Hook!" strikes at `now`: a fish if the bobber is under, a scared fish
 *   if it is not. If the bite has just run out it is a miss, and it does not
 *   also start a new cast.
 * - "Hold to reel" starts reeling, until `release`. If the fight has just
 *   ended it does nothing.
 * - "Put in bucket" puts the carried fish in the bucket.
 * - "Sell" serves the customer the button was drawn for. If that customer
 *   has just left, it does nothing: it does not serve somebody else.
 * - "Walk to the …" walks to the place it named, and "Walk home" walks home.
 * - A button shown as not ready does nothing, even if it has become ready
 *   since. The player presses again once they can see that it is.
 *
 * A press never changes what it does while it is held: one that began on
 * "Hook!" does not start reeling when the fight begins.
 */
export function press(state: GameState, shown: ShownAction, now: number, rng: Rng): GameState {
  // A walk sign that is not ready does nothing at all: the second tap of a
  // double tap on "Walk home" must not stop the walk the first one started.
  if (!shown.ready && (shown.kind === 'go' || shown.kind === 'home')) return tick(state, now);
  state = cancelDeparture(state, now);
  if (!shown.ready) return tick(state, now);
  switch (shown.kind) {
    case 'cast':
      return cast(state, now, rng);
    case 'hook':
      return hook(state, now, rng);
    case 'reel':
      return holdStart(state, now);
    case 'stow':
      return stow(state, now);
    case 'sell':
      return shown.customer === undefined ? tick(state, now) : serve(state, shown.customer, now);
    case 'go':
      return shown.to ? walkTo(state, shown.to, now) : tick(state, now);
    case 'home':
      return walkHome(state, now);
  }
}

/** The press that began on "Hold to reel" ended. */
export function release(state: GameState, now: number): GameState {
  return holdEnd(state, now);
}

function addFish(basket: Basket, fish: FishId, count: number): Basket {
  return { ...basket, [fish]: (basket[fish] ?? 0) + count };
}

/* ------------------------------------------------------------------ */
/* Walking the dock                                                    */
/* ------------------------------------------------------------------ */

/** Where the cat is at `now`, walking or not. */
export function catX(state: GameState, now: number): number {
  const walk = state.walk;
  if (!walk) return state.x;
  const gone = (Math.max(now - walk.since, 0) / 1000) * (walk.run ? RUN_SPEED : WALK_SPEED);
  if (gone >= Math.abs(walk.to - walk.from)) return walk.to;
  return walk.from + Math.sign(walk.to - walk.from) * gone;
}

/** The place at `x` exactly, or null. A walk that ends near a place ends on it. */
function placeAt(x: number): PlaceId | null {
  for (const place of ['stall', 'bucket', 'edge'] as const) {
    if (Math.abs(x - PLACE_X[place]) < 0.001) return place;
  }
  return null;
}

/** The place the cat stands at. Null between places and while it walks. */
export function standingAt(state: GameState): PlaceId | null {
  return state.walk ? null : placeAt(state.x);
}

/** A walk ends when the cat reaches where it was going. */
function tickWalk(state: GameState, now: number): GameState {
  const walk = state.walk;
  if (!walk || catX(state, now) !== walk.to) return state;
  // At the stall the cat turns to its customers, at the edge to the water.
  const place = placeAt(walk.to);
  const facing = place === 'stall' ? -1 : place === 'edge' ? 1 : state.facing;
  return { ...state, x: walk.to, walk: null, facing };
}

/** Stow once, in the same state change that stops the clock at home. */
function leavePier(state: GameState, at: number): GameState {
  const remainingMs = timeLeft(state, at);
  return {
    ...state,
    x: PLACE_X.stall,
    facing: -1,
    walk: null,
    carrying: null,
    basket: state.carrying ? addFish(state.basket, state.carrying.fish, 1) : state.basket,
    farm: { ...(remainingMs ? state.farm : unpack(state.farm)), remainingMs },
    westont: remainingMs ? null : 'path',
    lastOutcome: null,
    dayEndsAt: null,
    onPier: false,
  };
}

export function walkHome(state: GameState, now: number): GameState {
  const current = tick(state, now);
  if (!current.onPier || current.phase.kind !== 'idle' || current.walk?.home) return current;
  const from = catX(current, now);
  if (from === PLACE_X.stall) return leavePier(current, now);
  return {
    ...current,
    x: from,
    facing: -1,
    walk: { from, since: now, to: PLACE_X.stall, home: true },
  };
}

/** A different action stops the requested walk at the cat's current position. */
export function cancelDeparture(state: GameState, now: number): GameState {
  if (!state.walk?.home) return state;
  const current = tick(state, now);
  return current.walk ? { ...current, x: catX(current, now), walk: null } : current;
}

/** The cat walks with its paws free or with a fish, but not with a line out. */
export function canWalk(state: GameState, direction: -1 | 1, now: number): boolean {
  if (state.phase.kind !== 'idle') return false;
  if (direction < 0 && state.onPier) return true;
  return catX(state, now) !== (direction < 0 ? 0 : DOCK_LENGTH);
}

/**
 * Start walking one way and keep going, to the end of the dock or until
 * `walkEnd`. This is a held arrow.
 */
export function walkStart(
  state: GameState,
  direction: -1 | 1,
  now: number,
  run = false,
  fresh = true,
): GameState {
  const current = tick(cancelDeparture(state, now), now);
  if (state.onPier && !current.onPier) return current;
  if (direction < 0 && standingAt(current) === 'stall')
    return fresh ? walkHome(current, now) : current;
  if (!canWalk(current, direction, now)) return current;
  const to = direction < 0 ? 0 : DOCK_LENGTH;
  if (current.walk?.to === to) return setRunning(current, run, now);
  const x = catX(current, now);
  return { ...current, x, walk: { from: x, since: now, to, run }, facing: direction };
}

/**
 * Shift went down or came up. A walk in progress carries on from where the
 * cat is, at the new pace.
 */
export function setRunning(state: GameState, run: boolean, now: number): GameState {
  const current = tick(state, now);
  const walk = current.walk;
  if (!walk || walk.home || !!walk.run === run) return current;
  const x = catX(current, now);
  return { ...current, x, walk: { ...walk, from: x, since: now, run } };
}

/**
 * The arrow came back up. The cat stops where it is, unless a place is
 * within `REACH`: then it takes the last steps to that place.
 */
export function walkEnd(state: GameState, now: number): GameState {
  const current = tick(state, now);
  if (!current.walk || current.walk.home) return current;
  const x = catX(current, now);
  let nearest: PlaceId | null = null;
  for (const place of ['stall', 'bucket', 'edge'] as const) {
    const gap = Math.abs(x - PLACE_X[place]);
    if (gap <= REACH && (nearest === null || gap < Math.abs(x - PLACE_X[nearest]))) nearest = place;
  }
  if (nearest === null) return { ...current, x, walk: null };
  const to = PLACE_X[nearest];
  const run = !!current.walk.run;
  if (to === x) return tickWalk({ ...current, x, walk: { from: x, since: now, to } }, now);
  return { ...current, x, walk: { from: x, since: now, to, run }, facing: to < x ? -1 : 1 };
}

/** Walk to a place and stop there. This is a tap on the place. */
export function walkTo(state: GameState, place: PlaceId, now: number): GameState {
  const current = tick(cancelDeparture(state, now), now);
  if (current.phase.kind !== 'idle' || (state.onPier && !current.onPier)) return current;
  const x = catX(current, now);
  const to = PLACE_X[place];
  if (current.walk?.to === to) return current;
  if (x === to)
    return current.walk
      ? tickWalk({ ...current, x, walk: { from: x, since: now, to } }, now)
      : current;
  return { ...current, x, walk: { from: x, since: now, to }, facing: to < x ? -1 : 1 };
}

/* ------------------------------------------------------------------ */
/* The bucket                                                          */
/* ------------------------------------------------------------------ */

/** Put the carried fish in the bucket. The cat has to stand at the bucket. */
export function stow(state: GameState, now: number): GameState {
  const current = tick(state, now);
  const fish = current.carrying?.fish;
  if (!fish || standingAt(current) !== 'bucket') return current;
  return {
    ...current,
    carrying: null,
    basket: addFish(current.basket, fish, 1),
    lastStow: { fish, at: now },
  };
}

export function kittenFish(basket: Basket) {
  return FISH_IDS.filter((id) => id !== 'seal' && (basket[id] ?? 0) > 0).sort(
    (a, b) => FISH_PRICE[a] - FISH_PRICE[b],
  )[0];
}
export function feedKitten(state: GameState): GameState {
  const { farm, basket } = state;
  const fish = kittenFish(basket);
  if (
    !farm.insideHouse ||
    !farm.kitten.name ||
    farm.kitten.fed ||
    !fish ||
    state.dinner.status !== 'closed'
  )
    return state;
  return {
    ...state,
    basket: addFish(basket, fish, -1),
    farm: { ...farm, kitten: { ...farm.kitten, fed: true } },
  };
}

export function basketCount(basket: Basket): number {
  return FISH_IDS.reduce((sum, id) => sum + (basket[id] ?? 0), 0);
}

/* ------------------------------------------------------------------ */
/* Customers                                                           */
/* ------------------------------------------------------------------ */

/** How many departures the state remembers for the screen. */
const DEPARTURES_KEPT = 3;

/**
 * Roll fresh customers. The page calls this at the start of a game and after
 * the player's presses, so that `tick` never needs a random source. The
 * customer who is already on the way keeps their time.
 */
export function rollCrowd(state: GameState, rng: Rng): GameState {
  const rolls: number[] = [];
  for (let i = 0; i < CROWD_ROLLS; i += 1) rolls.push(roll(rng));
  return { ...state, crowd: { ...state.crowd, rolls, cursor: 0 } };
}

/**
 * A newcomer can claim an unsold cane, then a rare fish in the paw or
 * the most valuable one in the bucket. Existing orders never change.
 */
function specialOrder(state: GameState): FishId | 'cane' | null {
  const claims = state.crowd.queue.filter((each) => each.order === 'cane').length;
  if (state.canes > claims) return 'cane';
  const taken = new Set<OrderId>(state.crowd.queue.map((each) => each.order));
  let best: FishId | null = null;
  for (const id of FISH_IDS) {
    if (id !== 'seal' && (!state.hasRod || !state.hasStall) && spotFor(id) !== 'ocean') continue;
    if (id === 'minnow' || id === 'buttonfish' || taken.has(id)) continue;
    if (state.carrying?.fish === id) return id;
    if (state.basket[id] && (!best || FISH_PRICE[id] > FISH_PRICE[best])) best = id;
  }
  return best;
}

/**
 * What a newcomer asks for, given what the player can catch and sell. A rare
 * fish in stock comes first. Otherwise, where there is a choice, they do not
 * ask for the same thing as the customer ahead of them.
 */
function pickOrder(state: GameState, ahead: OrderId | null, share: number): OrderId {
  const special = specialOrder(state);
  if (special) return special;
  const owned = state.hasStall
    ? state.hasRod
      ? 'both'
      : 'stall'
    : state.hasRod
      ? 'rod'
      : 'neither';
  const all = ORDER_MIX[owned];
  const others = all.filter(([order]) => order !== ahead);
  const options = others.length > 0 ? others : all;
  const total = options.reduce((sum, [, weight]) => sum + weight, 0);
  let left = share * total;
  for (const [order, weight] of options) {
    if (left < weight) return order;
    left -= weight;
  }
  return options[options.length - 1]?.[0] ?? 'minnow';
}

/**
 * After a sale the dock goes quiet for a gap rolled from `CUSTOMER_GAP_MS`,
 * so a player who keeps up gets time to fill the bucket before the next
 * customer. A slow player still finds a line waiting.
 */
function depart(state: GameState, customer: Customer, at: number, served: boolean): Crowd {
  const crowd = state.crowd;
  const [min, max] = CUSTOMER_GAP_MS[state.hasStall ? 'stall' : 'crate'];
  const share = crowd.rolls[crowd.cursor % crowd.rolls.length] ?? 0;
  const quiet = Math.round(min + share * (max - min));
  return {
    ...crowd,
    queue: crowd.queue.filter((each) => each.id !== customer.id),
    nextAt: crowd.nextAt === null ? null : Math.max(crowd.nextAt, at + quiet),
    cursor: (crowd.cursor + 1) % crowd.rolls.length,
    left: [...crowd.left, { customer, at, served }].slice(-DEPARTURES_KEPT),
  };
}

/**
 * A full queue waits indefinitely. Only a sale opens a place. An order is
 * settled when the customer arrives. Surprises must already be in stock
 * because the player cannot choose to catch one.
 */
function tickCrowd(state: GameState, now: number, strictlyBefore = false): GameState {
  let crowd = state.crowd;
  const due = (at: number) => (strictlyBefore ? at < now : at <= now);
  while (crowd.nextAt !== null && due(crowd.nextAt) && crowd.queue.length < QUEUE_MAX) {
    const arriveAt = crowd.nextAt;
    const at = arriveAt;
    const read = (offset: number): number =>
      crowd.rolls[(crowd.cursor + offset) % crowd.rolls.length] ?? 0;
    const [min, max] = CUSTOMER_GAP_MS[state.hasStall ? 'stall' : 'crate'];
    const looks =
      CUSTOMER_LOOKS +
      (state.dinner.completedDay > 0 && state.dinner.completedDay < state.farm.day ? 2 : 0);
    const customer: Customer = {
      id: crowd.nextId,
      // The neighbour from the farm is first in line on opening day.
      look:
        crowd.nextId === 1 && state.farm.day === 1 && state.farm.sales === 0
          ? 3
          : Math.min(Math.floor(read(2) * looks), looks - 1),
      order: pickOrder(
        { ...state, crowd },
        crowd.queue[crowd.queue.length - 1]?.order ?? null,
        read(1),
      ),
      readyAt: at + WALK_IN_MS,
    };
    crowd = {
      ...crowd,
      queue: [...crowd.queue, customer],
      nextAt: at + Math.round(min + read(0) * (max - min)),
      nextId: crowd.nextId + 1,
      cursor: (crowd.cursor + 3) % crowd.rolls.length,
    };
  }
  return crowd === state.crowd ? state : { ...state, crowd };
}

/** True if the paw and bucket together hold what this customer asked for. */
export function canFill(state: GameState, customer: Customer): boolean {
  const order = ORDERS[customer.order];
  if (!order.fish) return state.canes >= order.count;
  return (
    (state.basket[order.fish] ?? 0) + Number(state.carrying?.fish === order.fish) >= order.count
  );
}

/**
 * The customer a press on "Sell" would serve: of those at the counter whose
 * order the bucket can fill, the one who pays most. The first in line wins a
 * tie. Null when nobody can be served.
 */
export function servable(state: GameState, now: number): Customer | null {
  if (!timeLeft(state, now)) return null;
  let best: Customer | null = null;
  for (const customer of state.crowd.queue) {
    if (now < customer.readyAt || !canFill(state, customer)) continue;
    if (best === null || ORDERS[customer.order].pays > ORDERS[best.order].pays) best = customer;
  }
  return best;
}

/**
 * Serve one customer: their fish leave the bucket and their coins come in.
 * The cat has to stand at the stall, and the customer has to be at the
 * counter still.
 */
export function serve(state: GameState, customerId: number, now: number): GameState {
  const current = tick(state, now);
  if (standingAt(current) !== 'stall' || !timeLeft(current, now)) return current;
  const customer = current.crowd.queue.find((each) => each.id === customerId);
  if (!customer || now < customer.readyAt || !canFill(current, customer)) return current;
  const order = ORDERS[customer.order];
  const fromPaw = current.carrying?.fish === order.fish;
  const take = order.count - Number(fromPaw);
  const dish = takesSide(customer.order) ? sideDish(current.farm) : null;
  const pays = order.pays + (dish ? crops[dish].bonus : 0);
  return {
    ...current,
    farm: serveDish(current.farm, pays, dish),
    canes: current.canes - (order.fish ? 0 : take),
    coins: current.coins + pays,
    carrying: fromPaw ? null : current.carrying,
    basket: take && order.fish ? addFish(current.basket, order.fish, -take) : current.basket,
    ordersFilled: current.ordersFilled + (customer.order === 'pair' ? 1 : 0),
    crowd: depart(current, customer, now, true),
  };
}

/* ------------------------------------------------------------------ */
/* Buying                                                              */
/* ------------------------------------------------------------------ */

export function improve(state: GameState, item: Exclude<Improvement, 'chicken'>): GameState;
export function improve(state: GameState, item: Improvement, random: () => number): GameState;
export function improve(state: GameState, item: Improvement, random?: () => number): GameState {
  const { farm, coins } = state;
  const cost = improvements[item].cost;
  if (lockedReason(farm, item) || coins < cost) return state;
  const next = { ...farm, upgradeSpend: farm.upgradeSpend + cost };
  if (item === 'garden') next.plots = [...farm.plots, ...Array<Plot>(ROW_SIZE).fill(null)];
  else if (item === 'chicken') {
    next.chickens++;
    next.layIn = [...farm.layIn, layingInterval(random!)];
  } else next.owned = [...farm.owned, item];
  return { ...state, coins: coins - cost, farm: next };
}

export function pickApple(state: GameState): GameState {
  const { farm } = state;
  if (!farm.owned.includes('tree') || !farm.apples) return state;
  if (farm.owned.includes('restaurant'))
    return {
      ...state,
      farm: { ...farm, apples: farm.apples - 1, storedApples: farm.storedApples + 1 },
    };
  return {
    ...state,
    coins: state.coins + 1,
    farm: { ...farm, apples: farm.apples - 1, earnings: farm.earnings + 1 },
  };
}

export function tend(state: GameState, index: number, seed: Crop): GameState {
  const { farm, coins } = state;
  const plot = farm.plots[index];
  if (plot === undefined || plot?.nights) return state;
  const plots = [...farm.plots];
  if (!plot) {
    const { cost, nights } = crops[seed];
    if (coins < cost) return state;
    plots[index] = { crop: seed, nights };
    return {
      ...state,
      coins: coins - cost,
      farm: { ...farm, plots, seedSpend: farm.seedSpend + cost },
    };
  }
  plots[index] = null;
  // With the restaurant open the crop is kept for Westont; without it, sold.
  const keep = farm.owned.includes('restaurant');
  const { sells, yield: count } = crops[plot.crop];
  const pays = keep ? 0 : sells * count;
  const picked = {
    ...farm,
    plots,
    harvested: farm.harvested + 1,
    earnings: farm.earnings + pays,
  };
  return {
    ...state,
    coins: coins + pays,
    farm: keep ? store(picked, plot.crop, count) : picked,
  };
}

export function buyHouse(state: GameState): GameState {
  const farm = upgrade(state.farm, state.coins);
  return farm === state.farm ? state : { ...state, farm, coins: state.coins - HOUSE_COST };
}

export function owns(state: GameState, item: PurchaseId): boolean {
  return item === 'stall' ? state.hasStall : state.hasRod;
}

export function canBuy(state: GameState, item: PurchaseId): boolean {
  return !owns(state, item) && state.coins >= purchaseCost(state);
}

/**
 * Buy the Fish Stall or the Longer Rod. The rod opens the deep spot and, if
 * no line is in the water, points the next cast at it so the new option is
 * the obvious next thing to try. The near spot stays selectable.
 */
export function buy(state: GameState, item: PurchaseId): GameState {
  if (!canBuy(state, item)) return state;
  const coins = state.coins - purchaseCost(state);
  const dockSpend = state.dockSpend + purchaseCost(state);
  if (item === 'stall') return { ...state, coins, dockSpend, hasStall: true };
  return {
    ...state,
    coins,
    dockSpend,
    hasRod: true,
    spot: state.phase.kind === 'idle' ? 'deep' : state.spot,
  };
}

export const SEA_ROD_COST = 300;
export function buySeaRod(state: GameState): GameState {
  if (!state.hasRod || state.seaRod || state.coins < SEA_ROD_COST) return state;
  return {
    ...state,
    coins: state.coins - SEA_ROD_COST,
    seaRod: true,
  };
}

/** True while the cat wears its scuba gear. The Deep Sea is fished only in it. */
export function inScuba(state: GameState): boolean {
  return state.spot === 'ocean';
}

/**
 * Change gear at the house mirror by day. With it on, the next walk
 * to the pier fishes The Deep Sea; taking it off goes back to the deep spot.
 * Needs the Abyssal Coil, and no line in the water. The dock's clock stands
 * still while the cat is at home, so this takes no time.
 */
export function changeGear(state: GameState, at: YardPoint): GameState {
  if (
    !state.farm.house ||
    !state.farm.insideHouse ||
    !atMirror(at) ||
    !state.farm.remainingMs ||
    !state.seaRod ||
    state.phase.kind !== 'idle'
  )
    return state;
  return { ...state, spot: inScuba(state) ? 'deep' : 'ocean' };
}
export function isSpotOpen(state: GameState, spot: SpotId): boolean {
  return spot === 'ocean' ? state.seaRod : spot === 'near' || state.hasRod;
}

/** Choose where the next cast goes. Not while a line is in the water. */
export function selectSpot(state: GameState, spot: SpotId, now: number): GameState {
  const current = tick(cancelDeparture(state, now), now);
  if (current.phase.kind !== 'idle') return current;
  // The Deep Sea is the scuba gear's: it is put on and taken off at home.
  if (spot === 'ocean' || inScuba(current)) return current;
  if (!isSpotOpen(current, spot) || current.spot === spot) return current;
  return { ...current, spot };
}
