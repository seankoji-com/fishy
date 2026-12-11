/**
 * What the screen should show for a given state and time. Pure, so the
 * pose rules can be tested without a browser.
 */
import type { ActionKind, Basket, FishId, GameState, SpotId } from '../game/rules';
import { SPOT_FISH, canCast, shownAction } from '../game/rules';
import type { CatPose } from './art';

/** How long the cat holds a catch up before it goes back to standing. */
export const CAUGHT_SHOW_MS = 2200;
/** The bite window fills the last part of the bite meter. */
export const METER_WINDOW_START = 0.6;

export type LineState = 'none' | 'waiting' | 'biting';
export type ActionMode = ActionKind;

export interface SceneView {
  readonly pose: CatPose;
  /** The fish in the cat's raised paw, in the `caught` pose only. */
  readonly held: FishId | null;
  readonly spot: SpotId;
  readonly hasRod: boolean;
  readonly hasStall: boolean;
  readonly basket: Basket;
  readonly line: LineState;
  /** The fish that lives at the selected spot. */
  readonly target: FishId;
}

export function sceneView(state: GameState, now: number): SceneView {
  const phase = state.phase.kind;
  const last = state.lastOutcome;
  // The cat shows off a catch for a moment, unless it has already been sold.
  const held =
    phase === 'idle' &&
    last?.kind === 'caught' &&
    now - last.at < CAUGHT_SHOW_MS &&
    state.basket[last.fish] > 0
      ? last.fish
      : null;
  const pose: CatPose =
    phase === 'waiting' ? 'fish' : phase === 'biting' ? 'alert' : held ? 'caught' : 'stand';
  return {
    pose,
    held,
    spot: state.spot,
    hasRod: state.hasRod,
    hasStall: state.hasStall,
    basket: state.basket,
    line: phase === 'idle' ? 'none' : phase,
    target: SPOT_FISH[state.spot],
  };
}

export interface ActionView {
  readonly mode: ActionMode;
  /** False while a press would do nothing: during the wait, and just after a catch. */
  readonly ready: boolean;
}

/** What the main button shows, and whether pressing it does anything yet. */
export function actionView(state: GameState, now: number): ActionView {
  const mode = shownAction(state);
  const ready = mode === 'reel' || (mode === 'cast' && canCast(state, now));
  return { mode, ready };
}

/** In reduced motion the bite meter moves in this many jumps, not a glide. */
const CALM_METER_STEPS = 4;

/**
 * Position of the marker on the bite meter, 0 to 1. The wait before the bite
 * fills the first part; the bite window fills the highlighted rest.
 *
 * With `calm` set (reduced motion) the marker does not glide. It stays put
 * during the wait, jumps to the window at the bite, and counts the window
 * down in a few steps.
 */
export function meterProgress(state: GameState, now: number, calm = false): number {
  const phase = state.phase;
  if (phase.kind === 'waiting') {
    return calm ? 0 : METER_WINDOW_START * fraction(now, phase.castAt, phase.biteAt);
  }
  if (phase.kind === 'biting') {
    const through = fraction(now, phase.biteAt, phase.endsAt);
    const shown = calm ? Math.floor(through * CALM_METER_STEPS) / CALM_METER_STEPS : through;
    return METER_WINDOW_START + (1 - METER_WINDOW_START) * shown;
  }
  return 0;
}

/**
 * How close the fish shadow is to the bobber: 0 when the line lands, 1 at
 * the bite. Null when no line is in the water. With `calm` set (reduced
 * motion) the shadow holds still during the wait and is at the bobber for
 * the bite.
 */
export function approachProgress(state: GameState, now: number, calm = false): number | null {
  const phase = state.phase;
  if (phase.kind === 'waiting') return calm ? 0 : fraction(now, phase.castAt, phase.biteAt);
  if (phase.kind === 'biting') return 1;
  return null;
}

function fraction(now: number, from: number, to: number): number {
  if (to <= from) return 1;
  return Math.min(Math.max((now - from) / (to - from), 0), 1);
}

export const FISH_NAME: Readonly<Record<FishId, string>> = {
  minnow: 'minnow',
  buttonfish: 'Buttonfish',
};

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

export function countCoins(count: number): string {
  return `${count} ${count === 1 ? 'coin' : 'coins'}`;
}
