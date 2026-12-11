/**
 * What the screen should show for a given state and time. Pure, so the
 * pose rules can be tested without a browser.
 */
import type { Basket, FishId, GameState, SpotId } from '../game/rules';
import { FIGHT_START, NIBBLE_MS, SIZE_CM, SPOT_FISH, fightAt, isNibbling } from '../game/rules';
import type { CatPose } from './art';

/** How long the cat holds a catch up before it goes back to standing. */
export const CAUGHT_SHOW_MS = 2600;
/** How long the broken line and "Snap!" stay up after the line breaks. */
export const SNAP_SHOW_MS = 1400;
/** From this much tension the meter and the button warn the player. */
export const TENSION_WARNING = 0.7;

/**
 * - `waiting`: the bobber rocks on still water.
 * - `nibble`: the bobber twitches. Not a bite.
 * - `biting`: the bobber is right under.
 * - `fighting`: a fish is on the line.
 * - `snapped`: the line has just broken.
 */
export type LineState = 'none' | 'waiting' | 'nibble' | 'biting' | 'fighting' | 'snapped';

export interface SceneView {
  readonly pose: CatPose;
  /** The fish in the cat's raised paw, in the `caught` pose only. */
  readonly held: FishId | null;
  /** Its size in centimetres, and where that falls from 0 (smallest) to 1 (biggest). */
  readonly heldCm: number;
  readonly heldSize: number;
  /** True while the cat shows off a fish that beat the personal best. */
  readonly newBest: boolean;
  readonly spot: SpotId;
  readonly hasRod: boolean;
  readonly hasStall: boolean;
  readonly basket: Basket;
  readonly line: LineState;
  /** The fish on the line, or the one that lives at the selected spot. */
  readonly target: FishId;
}

export function sceneView(state: GameState, now: number): SceneView {
  const phase = state.phase;
  const last = state.lastOutcome;
  const idle = phase.kind === 'idle';
  // The cat shows off a catch for a moment, unless it has already been sold.
  const shown =
    idle && last?.kind === 'caught' && now - last.at < CAUGHT_SHOW_MS && state.basket[last.fish] > 0
      ? last
      : null;
  const snapped =
    idle && last?.kind === 'missed' && last.why === 'snapped' && now - last.at < SNAP_SHOW_MS;

  let pose: CatPose = 'stand';
  let line: LineState = 'none';
  if (phase.kind === 'waiting') {
    pose = 'fish';
    line = isNibbling(phase, now) ? 'nibble' : 'waiting';
  } else if (phase.kind === 'biting') {
    pose = 'alert';
    line = 'biting';
  } else if (phase.kind === 'fighting') {
    pose = fightAt(phase, now).pulling ? 'strain' : 'fight';
    line = 'fighting';
  } else if (shown) {
    pose = 'caught';
  } else if (snapped) {
    pose = 'alert';
    line = 'snapped';
  }

  const [smallest, biggest] = shown ? SIZE_CM[shown.fish] : [0, 1];
  return {
    pose,
    held: shown?.fish ?? null,
    heldCm: shown?.sizeCm ?? 0,
    heldSize: shown ? (shown.sizeCm - smallest) / (biggest - smallest) : 0,
    newBest: shown?.newBest ?? false,
    spot: state.spot,
    hasRod: state.hasRod,
    hasStall: state.hasStall,
    basket: state.basket,
    line,
    target: phase.kind === 'idle' ? SPOT_FISH[state.spot] : phase.fish,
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

/** The words lettered by a catch: "Minnow, 7 cm!". */
export function catchLabel(fish: FishId, sizeCm: number): string {
  const name = FISH_NAME[fish];
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}, ${sizeCm} cm!`;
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
