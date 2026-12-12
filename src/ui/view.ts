import { reef } from '../game/reef';
/**
 * What the screen should show for a given state and time. Pure, so the
 * pose rules can be tested without a browser.
 */
import type { Basket, FishId, GameState, OrderId, PlaceId, SpotId } from '../game/rules';
import {
  FIGHT_START,
  HOOK_SETTLE_MS,
  NIBBLE_MS,
  ORDERS,
  PATIENCE_MS,
  SIZE_CM,
  SPOT_FISH,
  catX,
  fightAt,
  isNibbling,
  standingAt,
} from '../game/rules';
import type { CatPose, Mood } from './art';

/** How long the size of a catch stays lettered by the cat. */
export const CAUGHT_SHOW_MS = 2600;
/** How long the broken line and "Snap!" stay up after the line breaks. */
export const SNAP_SHOW_MS = 1400;
/** From this much tension the meter and the button warn the player. */
export const TENSION_WARNING = 0.7;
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
/** Below this share of their patience a customer's bar turns pink. */
export const PATIENCE_WARNING = 0.3;

/**
 * - `casting`: the bobber is in the air.
 * - `waiting`: the bobber rocks on still water.
 * - `nibble`: the bobber twitches. Not a bite.
 * - `biting`: the bobber is right under.
 * - `fighting`: a fish is on the line.
 * - `snapped`: the line has just broken.
 */
export type LineState =
  'none' | 'casting' | 'waiting' | 'nibble' | 'biting' | 'fighting' | 'snapped';

/** One customer as the scene draws it: in the queue, or walking off. */
export interface CustomerView {
  readonly id: number;
  readonly look: number;
  readonly order: OrderId;
  /** 0 at the front of the queue, 1 behind it. Null once the customer has left. */
  readonly slot: number | null;
  /** At the counter, with the order showing. */
  readonly ready: boolean;
  /** Patience left, from 1 down to 0. */
  readonly patience: number;
  readonly mood: Mood;
  /** Walking off with the fish in hand. */
  readonly holding: boolean;
  /** For a customer who has left: how long ago, and whether they were served. */
  readonly leftFor: number;
  readonly served: boolean;
}

export interface SceneView {
  readonly reefLevel: number;
  readonly pose: CatPose;
  /** The fish in the cat's raised paw, in the `caught` pose only. */
  readonly held: FishId | null;
  /** Its size in centimetres, and where that falls from 0 (smallest) to 1 (biggest). */
  readonly heldCm: number;
  readonly heldSize: number;
  /** True for the moment the size of a new catch is lettered by the cat. */
  readonly catchShown: boolean;
  /** True while that catch is one that beat the personal best. */
  readonly newBest: boolean;
  /** True while the catch pops up out of the water. */
  readonly lift: boolean;
  readonly spot: SpotId;
  readonly hasRod: boolean;
  readonly hasStall: boolean;
  readonly basket: Basket;
  /** The fish that show over the rim of the bucket. */
  readonly bucket: readonly FishId[];
  /** The fish dropping into the bucket right now, and when it left the paw. */
  readonly stowing: { readonly fish: FishId; readonly at: number } | null;
  readonly line: LineState;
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
  for (let i = 0; i < basket.buttonfish && shown.length < BUCKET_SHOWN; i += 1) {
    shown.push('buttonfish');
  }
  for (let i = 0; i < basket.minnow && shown.length < BUCKET_SHOWN; i += 1) shown.push('minnow');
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
      patience: ready ? Math.min(Math.max((each.leavesAt - now) / PATIENCE_MS, 0), 1) : 1,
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
      patience: 0,
      mood: served ? 'happy' : 'sad',
      // The fish is in the air for a moment before it is in their hands.
      holding: served && leftFor >= HANDOVER_MS,
      leftFor,
      served,
    });
  }
  return views;
}

export function sceneView(state: GameState, now: number): SceneView {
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

  let pose: CatPose = 'stand';
  let line: LineState = 'none';
  if (phase.kind === 'waiting') {
    pose = 'fish';
    line =
      now - phase.castAt < HOOK_SETTLE_MS
        ? 'casting'
        : isNibbling(phase, now)
          ? 'nibble'
          : 'waiting';
  } else if (phase.kind === 'biting') {
    pose = 'alert';
    line = 'biting';
  } else if (phase.kind === 'fighting') {
    pose = fightAt(phase, now).pulling ? 'strain' : 'fight';
    line = 'fighting';
  } else if (carrying) {
    pose = 'caught';
  } else if (snapped) {
    pose = 'alert';
    line = 'snapped';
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
    ? { ...state.basket, [stowing.fish]: Math.max(state.basket[stowing.fish] - 1, 0) }
    : state.basket;

  const [smallest, biggest] = carrying ? SIZE_CM[carrying.fish] : [0, 1];
  const catchShown = fresh !== null && now - fresh.at < CAUGHT_SHOW_MS;
  return {
    pose,
    held: carrying?.fish ?? null,
    heldCm: carrying?.sizeCm ?? 0,
    heldSize: carrying ? (carrying.sizeCm - smallest) / (biggest - smallest) : 0,
    catchShown,
    newBest: catchShown && (fresh?.newBest ?? false),
    lift: fresh !== null && now - fresh.at < LIFT_MS,
    spot: state.spot,
    hasRod: state.hasRod,
    hasStall: state.hasStall,
    reefLevel: reef(state).level,
    basket: state.basket,
    bucket: bucketFish(inBucket),
    stowing,
    line,
    target: phase.kind === 'idle' ? SPOT_FISH[state.spot] : phase.fish,
    x: catX(state, now),
    facing: state.facing,
    walking,
    step: walk ? (Math.floor(Math.max(now - walk.since, 0) / STEP_MS) % 2 === 0 ? 1 : 2) : 0,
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
  return { distance, tension, pulling: reading.pulling, holding: phase.holding };
}

/** How long before a nibble or a bite the fish swims in, and out again after a nibble. */
const DART_MS = 350;
/** How close the fish gets for a nibble. At the bite it is right at the bobber. */
const NIBBLE_CLOSENESS = 0.9;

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

/**
 * How close the fish shadow is to the bobber: 0 far off, 1 at the bobber.
 * Null when there is no shadow to draw.
 *
 * During the wait the fish idles nearby. It darts in for each nibble and
 * for the bite alike, so the shadow says that something is about to happen
 * but not what: the player still has to read the bobber.
 *
 * With `calm` set (reduced motion) the shadow holds still during the wait
 * and is at the bobber for the bite.
 */
export function approachProgress(state: GameState, now: number, calm = false): number | null {
  const phase = state.phase;
  if (phase.kind === 'biting') return 1;
  if (phase.kind !== 'waiting') return null;
  if (calm) return 0;

  // Idling: a slow wander that never comes close.
  const idle = 0.2 + 0.12 * Math.sin((now - phase.castAt) / 700);
  let closeness = idle;
  for (const at of phase.nibbles) {
    const through =
      now < at
        ? smooth((now - (at - DART_MS)) / DART_MS)
        : 1 - smooth((now - (at + NIBBLE_MS)) / DART_MS);
    closeness = Math.max(closeness, idle + (NIBBLE_CLOSENESS - idle) * through);
  }
  const closing = smooth((now - (phase.biteAt - DART_MS)) / DART_MS);
  return Math.max(closeness, idle + (1 - idle) * closing);
}

export const FISH_NAME: Readonly<Record<FishId, string>> = {
  minnow: 'minnow',
  buttonfish: 'Buttonfish',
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
  if (fish === 'buttonfish') return `${count} Buttonfish`;
  return `${count} ${count === 1 ? 'minnow' : 'minnows'}`;
}

export function describeBasket(basket: Basket): string {
  const parts: string[] = [];
  if (basket.minnow > 0) parts.push(countFish('minnow', basket.minnow));
  if (basket.buttonfish > 0) parts.push(countFish('buttonfish', basket.buttonfish));
  return parts.length === 0 ? 'empty' : parts.join(' and ');
}

/** "minnow 9 centimetres and Buttonfish 24 centimetres", or null with no bests yet. */
export function describeBests(best: Basket): string | null {
  const parts: string[] = [];
  if (best.minnow > 0) parts.push(`${FISH_NAME.minnow} ${best.minnow} centimetres`);
  if (best.buttonfish > 0) parts.push(`${FISH_NAME.buttonfish} ${best.buttonfish} centimetres`);
  return parts.length === 0 ? null : parts.join(' and ');
}

export function countCoins(count: number): string {
  return `${count} ${count === 1 ? 'coin' : 'coins'}`;
}

/** "2 minnows for 6 coins". */
export function describeOrder(order: OrderId): string {
  const { fish, count, pays } = ORDERS[order];
  return `${countFish(fish, count)} for ${countCoins(pays)}`;
}

/** The queue in words: "1 customer: 2 minnows for 6 coins." */
export function describeQueue(customers: readonly CustomerView[]): string {
  const waiting = customers.filter((each) => each.slot !== null);
  if (waiting.length === 0) return 'No customers.';
  const orders = waiting.map((each) => describeOrder(each.order)).join('; ');
  return `${waiting.length} ${waiting.length === 1 ? 'customer' : 'customers'}: ${orders}.`;
}
