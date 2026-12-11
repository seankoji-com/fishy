/**
 * The one-line hint shown under the scene. It always names the next useful
 * thing to do, so a child can play without being coached.
 */
import {
  PURCHASE_COST,
  basketCount,
  basketValue,
  canBuy,
  canCast,
  canFillOrder,
  type GameState,
} from './rules';

export type HintId =
  | 'reel'
  | 'wait'
  | 'missed-wait'
  | 'missed'
  | 'buy'
  | 'order'
  | 'sell'
  | 'deep'
  | 'caught'
  | 'cast';

export interface Hint {
  readonly id: HintId;
  readonly text: string;
}

/** How long "It got away!" stays up before the next instruction replaces it. */
export const MISS_NOTICE_MS = 2500;
/** With nothing left to buy, suggest a sale once the basket holds this many. */
const FULL_BASKET = 3;

/** The plain hint while the line is in the water. */
export const WAITING: Hint = { id: 'wait', text: 'Wait for the dip…' };

export function hintFor(state: GameState, now: number): Hint {
  const last = state.lastOutcome;
  const justMissed = last?.kind === 'missed' && now - last.at < MISS_NOTICE_MS;

  if (state.phase.kind === 'biting') return { id: 'reel', text: 'Now! Tap Reel!' };
  if (state.phase.kind === 'waiting') {
    return justMissed ? { id: 'missed-wait', text: 'It got away! Try again…' } : WAITING;
  }

  if (justMissed) return { id: 'missed', text: 'It got away! Cast again.' };

  const stall = canBuy(state, 'stall');
  const rod = canBuy(state, 'rod');
  if (stall && rod) return { id: 'buy', text: 'You can buy something! Pick one.' };
  if (stall) return { id: 'buy', text: 'You can buy the Fish Stall!' };
  if (rod) return { id: 'buy', text: 'You can buy the Longer Rod!' };

  if (canFillOrder(state)) return { id: 'order', text: 'Fill the stall order!' };

  if (basketCount(state.basket) > 0) {
    const nextCost = cheapestUnowned(state);
    const worthSelling =
      nextCost === null
        ? basketCount(state.basket) >= FULL_BASKET
        : state.coins + basketValue(state.basket) >= nextCost;
    if (worthSelling) return { id: 'sell', text: 'Sell your fish!' };
  }

  if (state.hasRod && state.caught.buttonfish === 0 && state.spot === 'near') {
    return { id: 'deep', text: 'Tap the deep spot!' };
  }

  // For a moment after a catch Cast is not ready. Do not ask for it yet.
  if (!canCast(state, now)) return { id: 'caught', text: 'Got one!' };

  return { id: 'cast', text: 'Tap Cast' };
}

function cheapestUnowned(state: GameState): number | null {
  const costs: number[] = [];
  if (!state.hasStall) costs.push(PURCHASE_COST.stall);
  if (!state.hasRod) costs.push(PURCHASE_COST.rod);
  return costs.length === 0 ? null : Math.min(...costs);
}
