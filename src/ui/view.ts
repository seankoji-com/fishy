import { rainy, type Pet } from '../game/farm';
/**
 * What the screen should show for a given state and time. Pure, so the
 * pose rules can be tested without a browser.
 */
import { THING_NAME, lineTight } from '../game/hints';
import { reef } from '../game/reef';
import type {
  Basket,
  FishId,
  GameState,
  OrderId,
  PlaceId,
  SpotId,
  ThingId,
  Visitor,
} from '../game/rules';
import {
  APPROACH_MS,
  FIGHT_START,
  HOOK_SETTLE_MS,
  ORDERS,
  takesSide,
  SIZE_CM,
  SPOT_FISH,
  FISH_IDS,
  catX,
  dipAt,
  fightAt,
  fightMove,
  fightTuning,
  fightRest,
  followerAt,
  standingAt,
  visitorAt,
} from '../game/rules';
import type { CatPose, Mood } from './art';

/** How long the size of a catch stays lettered by the cat. */
export const CAUGHT_SHOW_MS = 2600;
/** How long the broken line and "Snap!" stay up after the line breaks. */
export const SNAP_SHOW_MS = 1400;
/** How long the catch takes to pop up into the cat's paw. */
export const LIFT_MS = 350;
/** One step of the cat's walk. */
export const STEP_MS = 150;
/** The cat blinks for `BLINK_MS` at the end of every `BLINK_EVERY_MS`. */
export const BLINK_EVERY_MS = 3700;
export const BLINK_MS = 130;
/** How long a fish takes to drop from the paw into the bucket. */
export const STOW_MS = 260;
/** How long the cat holds its paw out after a sale. */
export const SERVE_SHOW_MS = 600;
/** How long a tossed fish takes to reach its customer. */
export const HANDOVER_MS = 450;
/** How long a customer who has left is still drawn, walking off. */
export const LEAVE_SHOW_MS = 2800;
/** How long a snagged thing dangles from the rod before the cat tosses it back. */
export const SNAG_HANG_MS = 700;
/** How long the rod stays up after a tiddler or a snag has gone back in the water. */
export const RELEASE_SHOW_MS = 1100;

/**
 * - `casting`: the bobber is in the air.
 * - `waiting`: the bobber rocks on still water.
 * - `bump`: something drifting past knocks the bobber. Not a bite.
 * - `nibble`: the bobber twitches. Not a bite.
 * - `dunk`: a tiddler has pulled the bobber right under. It looks like a
 *   bite, and only the size of the fish says it is not one worth hooking.
 * - `biting`: a proper fish has the bobber right under.
 * - `fighting`: a fish is on the line.
 * - `snapped`: the line has just broken.
 * - `snagged`: something that is not a fish dangles from the rod.
 * - `released`: the cat has just let a tiddler go, or tossed a snag back.
 */
export type LineState =
  | 'none'
  | 'casting'
  | 'returning'
  | 'waiting'
  | 'bump'
  | 'nibble'
  | 'dunk'
  | 'biting'
  | 'fighting'
  | 'snapped'
  | 'snagged'
  | 'released';

/** Something in the circle round the bobber, as the scene draws it. */
export interface VisitorView {
  readonly prawn?: boolean;
  readonly visibility?: number;
  readonly pet?: Pet;
  /** A proper fish, a tiddler, or one of the things that are not fish. */
  readonly kind: 'fish' | 'tiddler' | ThingId;
  /**
   * Where it is, with the bobber at (0, 0) and the rim of the ring about 1
   * away. Past 1 it is on its way in or out.
   */
  readonly x: number;
  readonly y: number;
  /** Which way it points: 1 to the right, -1 to the left. */
  readonly facing: -1 | 1;
}

/** One customer as the scene draws it: in the queue, or walking off. */
export interface CustomerView {
  readonly id: number;
  readonly look: number;
  readonly order: OrderId;
  /** 0 at the front of the queue, 1 behind it. Null once the customer has left. */
  readonly slot: number | null;
  /** At the counter, with the order showing. */
  readonly ready: boolean;
  readonly mood: Mood;
  /** Walking off with the fish in hand. */
  readonly holding: boolean;
  /** For a customer who has left: how long ago, and whether they were served. */
  readonly leftFor: number;
  readonly served: boolean;
}

export interface SceneView {
  readonly miss: Extract<GameState['lastOutcome'], { kind: 'missed' }> | null;
  readonly reefLevel: number;
  readonly pose: CatPose;
  /** The fish in the cat's raised paw, in the `caught` pose only. */
  readonly held: FishId | null;
  /** Its size in centimetres, and where that falls from 0 (smallest) to 1 (biggest). */
  readonly heldCm: number;
  readonly heldSize: number;
  /** True for the moment the size of a new catch is lettered by the cat. */
  readonly catchShown: boolean;
  readonly follower: number | null;
  readonly caneShown: boolean;
  /** Queen arrival progress, or null outside the animation. */
  readonly royal: number | null;
  readonly fightingPet: Pet | null;
  readonly landedPet: Pet | null;
  /** True while that catch is one that beat the personal best. */
  readonly newBest: boolean;
  /** True while the catch pops up out of the water. */
  readonly lift: boolean;
  readonly liftProgress: number;
  readonly raining: boolean;
  readonly spot: SpotId;
  readonly hasRod: boolean;
  readonly seaRod: boolean;
  /** True once the lightning rod is bought. */
  readonly lightning: boolean;
  readonly hasStall: boolean;
  readonly basket: Basket;
  /** The fish that show over the rim of the bucket. */
  readonly bucket: readonly FishId[];
  /** The fish dropping into the bucket right now, and when it left the paw. */
  readonly stowing: { readonly fish: FishId; readonly at: number } | null;
  readonly line: LineState;
  /** What hangs from the rod while the line is `snagged`. */
  readonly snag: ThingId | null;
  /** What is going back in the water right now, and when it left the rod. */
  readonly thrownBack: {
    readonly prawn?: boolean;
    readonly what: 'tiddler' | ThingId;
    readonly at: number;
  } | null;
  /** The fish on the line, or the one that lives at the selected spot. */
  readonly target: FishId;
  /** Where the cat is along the dock, and which way it faces. */
  readonly x: number;
  readonly facing: -1 | 1;
  readonly walking: boolean;
  /** The walk: 0 standing, 1 and 2 for the two steps. */
  readonly step: 0 | 1 | 2;
  readonly blink: boolean;
  /** The place the cat stands at, or null on the way. */
  readonly place: PlaceId | null;
  readonly customers: readonly CustomerView[];
}

/** The most fish that show over the rim of the bucket. */
const BUCKET_SHOWN = 4;

/** Which fish poke out of the bucket: Buttonfish first, they are bigger. */
export function bucketFish(basket: Basket): FishId[] {
  const shown: FishId[] = [];
  for (const id of [...FISH_IDS.slice(1), 'minnow'] as const) {
    for (let i = 0; i < (basket[id] ?? 0) && shown.length < BUCKET_SHOWN; i++) shown.push(id);
  }
  return shown;
}

/** The queue, then the customers who have just left, oldest first. */
export function crowdView(state: GameState, now: number): CustomerView[] {
  const views: CustomerView[] = [];
  state.crowd.queue.forEach((each, slot) => {
    const ready = now >= each.readyAt;
    views.push({
      id: each.id,
      look: each.look,
      order: each.order,
      slot,
      ready,
      mood: 'calm',
      holding: false,
      leftFor: 0,
      served: false,
    });
  });
  for (const { customer, at, served } of state.crowd.left) {
    const leftFor = now - at;
    if (leftFor < 0 || leftFor >= LEAVE_SHOW_MS) continue;
    views.push({
      id: customer.id,
      look: customer.look,
      order: customer.order,
      slot: null,
      ready: false,
      mood: served ? 'happy' : 'sad',
      // The fish is in the air for a moment before it is in their hands.
      holding: served && leftFor >= HANDOVER_MS,
      leftFor,
      served,
    });
  }
  return views;
}

export function sceneView(state: GameState, now: number, fight = fightView(state, now)): SceneView {
  const phase = state.phase;
  const last = state.lastOutcome;
  const idle = phase.kind === 'idle';
  const carrying = idle ? state.carrying : null;
  const fresh = carrying && last?.kind === 'caught' ? last : null;
  const snapped =
    idle && last?.kind === 'missed' && last.why === 'snapped' && now - last.at < SNAP_SHOW_MS;
  const place = standingAt(state);
  const sale = state.crowd.left[state.crowd.left.length - 1];
  const serving =
    place === 'stall' && sale?.served === true && now >= sale.at && now - sale.at < SERVE_SHOW_MS;

  // A tiddler or a snag comes up on the line, and goes back in the water.
  const since = idle && last?.kind === 'missed' && now >= last.at ? now - last.at : -1;
  const small = last?.kind === 'missed' && last.why === 'small' && since >= 0;
  const snagged = last?.kind === 'missed' && last.why === 'snag' && since >= 0 ? last : null;
  const hanging = snagged !== null && since < SNAG_HANG_MS;
  const tossed = snagged !== null && !hanging && since < SNAG_HANG_MS + RELEASE_SHOW_MS;
  const letGo = small && since < RELEASE_SHOW_MS;

  let pose: CatPose = 'stand';
  let line: LineState = 'none';
  if (phase.kind === 'waiting') {
    pose = 'fish';
    const dip = dipAt(phase, now);
    if (now - phase.castAt < HOOK_SETTLE_MS) {
      line = 'casting';
    } else if (dip === 'under') {
      // The cat cannot tell a tiddler's tug from a bite either.
      pose = 'alert';
      line = 'dunk';
    } else {
      line = dip ?? 'waiting';
    }
  } else if (phase.kind === 'biting') {
    pose = 'alert';
    line = 'biting';
  } else if (phase.kind === 'fighting') {
    pose = fight?.pulling ? 'strain' : 'fight';
    line = 'fighting';
  } else if (carrying) {
    pose = 'caught';
  } else if (snapped) {
    pose = 'alert';
    line = 'snapped';
  } else if (hanging) {
    pose = 'alert';
    line = 'snagged';
  } else if (tossed || letGo) {
    pose = 'fish';
    line = 'released';
  } else if (place === 'edge' && since >= 0 && since < 600 && !small && !snagged) {
    pose = 'fish';
    line = 'returning';
  } else if (serving) {
    pose = 'serve';
  }

  const walk = state.walk;
  const walking = walk !== null;
  const stowing =
    state.lastStow && now >= state.lastStow.at && now - state.lastStow.at < STOW_MS
      ? state.lastStow
      : null;
  // While a fish drops into the bucket it does not show over the rim yet.
  const inBucket = stowing
    ? { ...state.basket, [stowing.fish]: Math.max((state.basket[stowing.fish] ?? 0) - 1, 0) }
    : state.basket;

  const [smallest, biggest] = carrying ? SIZE_CM[carrying.fish] : [0, 1];
  const catchShown = fresh !== null && now - fresh.at < CAUGHT_SHOW_MS;
  return {
    miss:
      last?.kind === 'missed' && idle && since >= 0 && since < 900 && !small && !snagged
        ? last
        : null,
    pose,
    held: carrying?.fish ?? null,
    heldCm: carrying?.sizeCm ?? 0,
    heldSize: carrying ? (carrying.sizeCm - smallest) / (biggest - smallest) : 0,
    fightingPet: phase.kind === 'fighting' ? (phase.pet ?? null) : null,
    landedPet: last?.kind === 'caught' ? (last.pet ?? null) : null,
    royal:
      idle && last?.kind === 'caught' && last.pet && now - last.at < 2900
        ? (now - last.at) / 2900
        : null,
    catchShown,
    follower:
      phase.kind === 'waiting' && line === 'casting'
        ? (phase.followedAt ?? null)
        : followerAt(state, now),
    caneShown: idle && last?.kind === 'caught' && !!last.cane && now - last.at < CAUGHT_SHOW_MS,
    newBest: catchShown && (fresh?.newBest ?? false),
    lift: fresh !== null && now - fresh.at < LIFT_MS,
    liftProgress: fresh ? Math.min(1, (now - fresh.at) / LIFT_MS) : 1,
    raining: rainy(state.farm.day) && state.farm.remainingMs > 0,
    spot: state.spot,
    hasRod: state.hasRod,
    seaRod: state.seaRod,
    lightning: state.farm.owned.includes('lightning'),
    hasStall: state.hasStall,
    reefLevel: reef(state).level,
    basket: state.basket,
    bucket: bucketFish(inBucket),
    stowing,
    line,
    snag: line === 'snagged' ? (snagged?.thing ?? 'leaf') : null,
    thrownBack:
      line !== 'released' || !last
        ? null
        : tossed
          ? { what: snagged?.thing ?? 'leaf', at: last.at + SNAG_HANG_MS }
          : {
              what: 'tiddler',
              at: last.at,
              ...(last.kind === 'missed' && last.prawn ? { prawn: true } : {}),
            },
    target: phase.kind === 'idle' ? SPOT_FISH[state.spot] : phase.fish,
    x: catX(state, now),
    facing: state.facing,
    walking,
    step: walk
      ? Math.floor(Math.max(now - walk.since, 0) / (walk.run ? STEP_MS / 2 : STEP_MS)) % 2 === 0
        ? 1
        : 2
      : 0,
    blink: now % BLINK_EVERY_MS >= BLINK_EVERY_MS - BLINK_MS,
    place,
    customers: crowdView(state, now),
  };
}

/** In reduced motion the tension meter moves in this many jumps, not a glide. */
const CALM_TENSION_STEPS = 10;
/** In reduced motion the fish comes in by this many jumps. */
const CALM_DISTANCE_STEPS = 8;

/** The moving parts of a fight, read once a frame. */
export interface FightView {
  readonly styled: boolean;
  readonly rest: ReturnType<typeof fightRest>;
  readonly move: ReturnType<typeof fightMove>;
  readonly cue: 'Let go!' | 'Wait…' | null;
  /** How far out the fish is: `FIGHT_START` at the hook, 0 at the dock. */
  readonly distance: number;
  /** How loaded the line is, 0 to 1. */
  readonly tension: number;
  readonly pulling: boolean;
  readonly holding: boolean;
}

/**
 * The fight as the screen shows it, or null when no fish is on the line.
 * With `calm` set (reduced motion) the fish and the meter move in steps.
 */
export function fightView(state: GameState, now: number, calm = false): FightView | null {
  const phase = state.phase;
  if (phase.kind !== 'fighting') return null;
  const reading = fightAt(phase, now);
  const distance = calm
    ? (Math.ceil((reading.distance / FIGHT_START) * CALM_DISTANCE_STEPS) / CALM_DISTANCE_STEPS) *
      FIGHT_START
    : reading.distance;
  const tension = calm
    ? Math.floor(reading.tension * CALM_TENSION_STEPS) / CALM_TENSION_STEPS
    : reading.tension;
  const { holding } = phase;
  const warning = reading.pulling || lineTight(phase, reading.tension);
  return {
    move: fightMove(phase, now),
    styled: !!fightTuning(phase).style,
    rest: fightRest(phase, now),
    distance,
    tension,
    pulling: reading.pulling,
    holding,
    cue: warning ? (holding ? 'Let go!' : 'Wait…') : null,
  };
}

function smooth(t: number): number {
  const clamped = Math.min(Math.max(t, 0), 1);
  return clamped * clamped * (3 - 2 * clamped);
}

/**
 * How far the bobber has flown from the rod to the water, 0 to 1, while the
 * cast is in the air. Null at any other time. With `calm` set (reduced
 * motion) the bobber is at the water at once.
 */
export function castProgress(state: GameState, now: number, calm = false): number | null {
  const phase = state.phase;
  if (phase.kind !== 'waiting') return null;
  const through = (now - phase.castAt) / HOOK_SETTLE_MS;
  if (through >= 1) return null;
  return calm ? 1 : Math.max(through, 0);
}

interface Spot {
  readonly x: number;
  readonly y: number;
}

/** Well outside the ring, where visitors come from and go back to. */
const FAR: Spot = { x: 2.8, y: 2.1 };
/**
 * At the bait: nose to the bobber, body out to one side and a little below
 * it, clear of the splash, so the player can see how big the fish is while
 * the bobber is under. A tiddler is
 * shorter, so it sits closer in.
 */
export const BAIT_SPOT: Readonly<Record<'fish' | 'tiddler', Spot>> = {
  fish: { x: 0.55, y: 0.55 },
  tiddler: { x: 0.35, y: 0.6 },
};
/** Where a fish that only looks starts and ends its turn round the bobber. */
const ORBIT: Spot = { x: 0.85, y: 0 };
/** Where a tiddler hangs back before it goes for the bait. */
const HANG_BACK: Spot = { x: 0.95, y: -0.3 };

function between(a: Spot, b: Spot, share: number): Spot {
  const t = smooth(share);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** Where a visitor is, `share` of the way through its visit. */
function visitorSpot(visitor: Visitor, share: number): Spot {
  const lasts = visitor.to - visitor.from;
  if (visitor.kind === 'thing') {
    // It drifts straight through, over the bobber half way.
    return { x: 1.3 - 2.4 * share, y: -0.25 + 0.5 * share };
  }
  if (visitor.kind === 'fish') {
    if (share < 0.2) return between(FAR, ORBIT, share / 0.2);
    if (share > 0.8) return between(ORBIT, FAR, (share - 0.8) / 0.2);
    // Once round the bobber. A fish that sniffs the bait closes in half way.
    const angle = ((share - 0.2) / 0.6) * 2 * Math.PI;
    const radius = ORBIT.x - (visitor.dip ? 0.6 : 0) * Math.sin(angle / 2) ** 2;
    return { x: radius * Math.cos(angle), y: 0.75 * radius * Math.sin(angle) };
  }
  // A tiddler darts in, hangs back, goes for the bait and darts off.
  const goesAt = visitor.dip ? (visitor.dip.from - visitor.from) / lasts : 0.4;
  const leavesAt = visitor.dip ? (visitor.dip.to - visitor.from) / lasts : 0.7;
  if (share < 0.12) return between(FAR, HANG_BACK, share / 0.12);
  if (share < goesAt - 0.1) return HANG_BACK;
  const bait = BAIT_SPOT.tiddler;
  if (share < goesAt) return between(HANG_BACK, bait, (share - (goesAt - 0.1)) / 0.1);
  if (share < leavesAt) return bait;
  return between(bait, { x: FAR.x, y: -0.2 }, (share - leavesAt) / (1 - leavesAt));
}

/**
 * What is in the circle round the bobber, and where. Null while the water
 * is empty.
 *
 * A proper fish and a tiddler are both shadows, and a tiddler pulls the
 * bobber under just as a bite does: the player has to see which one is at
 * the bait. With `calm` set (reduced motion) a fish does not circle: it
 * holds off to one side and is at the bait when it moves the bobber.
 */
export function visitorView(state: GameState, now: number, calm = false): VisitorView | null {
  const phase = state.phase;
  if (phase.kind === 'biting')
    return {
      kind: 'fish',
      ...(phase.pet ? { pet: phase.pet } : {}),
      ...BAIT_SPOT.fish,
      facing: -1,
    };
  if (phase.kind !== 'waiting') return null;

  const here = visitorAt(phase, now);
  if (!here) {
    // The fish that will bite swims in just before it does.
    const through = (now - (phase.biteAt - APPROACH_MS)) / APPROACH_MS;
    if (!phase.bites || through < 0) return null;
    return {
      kind: 'fish',
      ...(phase.pet ? { pet: phase.pet } : {}),
      ...(calm ? ORBIT : between(FAR, BAIT_SPOT.fish, through)),
      visibility: calm ? 1 : Math.min(1, through * 2),
      facing: -1,
    };
  }

  const share = (now - here.from) / (here.to - here.from);
  if (here.kind === 'thing') {
    return { kind: here.thing ?? 'leaf', ...visitorSpot(here, share), facing: 1 };
  }
  const kind = here.kind;
  const species = here.prawn ? { prawn: true } : {};
  if (calm) {
    const atBait = here.dip !== null && now >= here.dip.from && now < here.dip.to;
    return {
      kind,
      ...species,
      ...(atBait ? BAIT_SPOT[kind] : kind === 'fish' ? ORBIT : HANG_BACK),
      facing: -1,
    };
  }
  const at = visitorSpot(here, share);
  const next = visitorSpot(here, Math.min(share + 0.01, 1));
  // It points the way it swims, and towards the bait while it stays put.
  const facing = next.x > at.x + 0.0001 ? 1 : -1;
  return { kind, ...species, ...at, facing, visibility: Math.min(1, share * 7, (1 - share) * 7) };
}

/**
 * What a screen reader user is told about the circle, with a key that
 * changes when there is something new to say: one short line as each
 * visitor comes, and one more if a tiddler pulls the bobber under. The real
 * bite is not here: it is an alert.
 */
export function waterNews(state: GameState, now: number): { key: string; text: string } | null {
  const phase = state.phase;
  const here = visitorAt(phase, now);
  if (phase.kind !== 'waiting' || !here) return null;
  const key = `${phase.castAt}:${here.from}`;
  if (here.kind === 'thing') {
    const name = THING_NAME[here.thing ?? 'leaf'];
    return { key, text: here.thing === 'crab' ? 'A crab pokes up.' : `A ${name} drifts in.` };
  }
  if (here.kind === 'fish') return { key, text: 'A fish is circling.' };
  if (here.prawn) return { key, text: 'A tiny prawn nibbles. Too small to keep.' };
  const tugging = here.dip?.how === 'under' && now >= here.dip.from;
  return tugging
    ? { key: `${key}:under`, text: 'A tiny fish tugs the bobber under. Leave it.' }
    : { key, text: 'A tiny fish nibbles.' };
}

export const FISH_NAME: Readonly<Record<FishId, string>> = {
  minnow: 'minnow',
  buttonfish: 'Buttonfish',
  teal: 'Ripplefin',
  royal: 'Legendary Crownfish',
  smiley: 'Legendary Smiley',
  seal: 'chunky-rabid seal',
  mousefish: 'Sharp-nose Mousefish',
  flying: 'Flying Fish',
  parrot: 'Parrotfish',
  eel: 'Zebra Eel',
  barracuda: 'Striped Barracuda',
  angler: 'Anglerfish',
  jelly: 'Ghost Jelly',
  squid: 'Deep Sea Squid',
  catty: 'Deepsea Catty-fish',
  chomper: 'Spotty Moonlight Chomper',
};

export const PLACE_NAME: Readonly<Record<PlaceId, string>> = {
  stall: 'stall',
  bucket: 'bucket',
  edge: 'edge',
};

/** The words lettered by a catch, one line each: "Minnow", "7 cm!". */
export function catchLabel(fish: FishId, sizeCm: number): [name: string, size: string] {
  const name = FISH_NAME[fish];
  return [`${name.charAt(0).toUpperCase()}${name.slice(1)}`, `${sizeCm} cm!`];
}

/** "1 minnow", "2 minnows", "3 Buttonfish". */
export function countFish(fish: FishId, count: number): string {
  const plural =
    count !== 1 && (fish === 'minnow' || fish === 'eel' || fish === 'barracuda' || fish === 'seal');
  return `${count} ${FISH_NAME[fish]}${plural ? 's' : ''}`;
}

export function describeBasket(basket: Basket): string {
  const parts: string[] = [];
  for (const id of FISH_IDS) {
    const n = basket[id];
    if (n) parts.push(countFish(id, n));
  }
  return parts.length === 0 ? 'empty' : parts.join(' and ');
}

/** "minnow 9 centimetres and Buttonfish 24 centimetres", or null with no bests yet. */
export function describeBests(best: Basket): string | null {
  const parts: string[] = [];
  for (const id of FISH_IDS) if (best[id]) parts.push(`${FISH_NAME[id]} ${best[id]} centimetres`);
  return parts.length === 0 ? null : parts.join(' and ');
}

export function countCoins(count: number): string {
  return `${count} ${count === 1 ? 'coin' : 'coins'}`;
}

/** "2 minnows for 6 coins". */
export function describeOrder(order: OrderId, bonus = 0): string {
  const { fish, count, pays } = ORDERS[order];
  const item = fish ? countFish(fish, count) : '1 giant candy cane';
  return `${item} for ${countCoins(pays + (takesSide(order) ? bonus : 0))}`;
}

/** The queue in words: "1 customer: 2 minnows for 6 coins." */
export function describeQueue(customers: readonly CustomerView[], bonus = 0): string {
  const waiting = customers.filter((each) => each.slot !== null);
  if (waiting.length === 0) return 'No customers.';
  const orders = waiting.map((each) => describeOrder(each.order, bonus)).join('; ');
  return `${waiting.length} ${waiting.length === 1 ? 'customer' : 'customers'}: ${orders}.`;
}
