/**
 * The fish breeding centre. It opens once the cat has caught `BREEDING_AT`
 * fish. A bag in the yard sends fish from the dock bucket to the centre, a
 * portal takes the cat there, and two fish of a kind in one box have a baby
 * every few nights (see `breedNight` in the farm). Babies go back to the
 * bucket to be sold.
 */
import {
  BOX_COST,
  BOX_SIZE,
  MAX_BIRTHS,
  MAX_BOXES,
  addToBox,
  boxCount,
  takeFromBox,
  type Box,
} from './farm';
import { FISH_IDS, basketCount, isFish, type Basket, type FishId, type GameState } from './rules';

/** Lifetime catches that open the breeding centre. */
export const BREEDING_AT = 100;

export function breedingOpen(state: GameState): boolean {
  return basketCount(state.caught) >= BREEDING_AT;
}

/**
 * The box a new fish of `kind` goes in, first match wins: one where it makes
 * a pair that can still breed, one with more of its kind that can still
 * breed, an empty box where its kind has not used up its births, any box
 * where its kind has not used them up, then any empty box and any box with
 * room. A box where its kind is used up only takes it when nothing else can.
 * Null when every box is full.
 */
export function boxFor(boxes: readonly Box[], kind: FishId): number | null {
  const room = (box: Box) => boxCount(box) < BOX_SIZE;
  const brood = (box: Box) => box.broods.find((b) => b.kind === kind);
  const fertile = (box: Box) => (brood(box)?.births ?? 0) < MAX_BIRTHS;
  const preferences: ReadonlyArray<(box: Box) => boolean> = [
    (box) => brood(box)?.count === 1 && fertile(box),
    (box) => (brood(box)?.count ?? 0) > 0 && fertile(box),
    (box) => boxCount(box) === 0 && fertile(box),
    (box) => fertile(box),
    (box) => boxCount(box) === 0,
    () => true,
  ];
  for (const prefer of preferences) {
    const index = boxes.findIndex((box) => room(box) && prefer(box));
    if (index >= 0) return index;
  }
  return null;
}

function addFish(basket: Basket, fish: FishId, count: number): Basket {
  return { ...basket, [fish]: (basket[fish] ?? 0) + count };
}

/** The kinds of fish in the bucket that the bag can send, most valuable last. */
export function baggable(state: GameState): FishId[] {
  return FISH_IDS.filter((id) => (state.basket[id] ?? 0) > 0);
}

/** Put one fish from the bucket in the bag. It turns up in a box at the centre. */
export function bagFish(state: GameState, kind: FishId): GameState {
  if (!breedingOpen(state) || !(state.basket[kind] ?? 0)) return state;
  const index = boxFor(state.farm.boxes, kind);
  if (index === null) return state;
  return {
    ...state,
    basket: addFish(state.basket, kind, -1),
    farm: {
      ...state.farm,
      boxes: state.farm.boxes.map((box, i) => (i === index ? addToBox(box, kind) : box)),
    },
  };
}

/** Take one fish out of a box and send it to the bucket on the dock, to sell. */
export function takeFish(state: GameState, index: number, kind: string): GameState {
  const box = state.farm.boxes[index];
  if (!box || !isFish(kind) || !box.broods.some((b) => b.kind === kind && b.count > 0))
    return state;
  return {
    ...state,
    basket: addFish(state.basket, kind, 1),
    farm: {
      ...state.farm,
      boxes: state.farm.boxes.map((each, i) => (i === index ? takeFromBox(each, kind) : each)),
    },
  };
}

export function canBuyBox(state: GameState): boolean {
  return breedingOpen(state) && state.farm.boxes.length < MAX_BOXES && state.coins >= BOX_COST;
}

export function buyBox(state: GameState): GameState {
  if (!canBuyBox(state)) return state;
  return {
    ...state,
    coins: state.coins - BOX_COST,
    farm: {
      ...state.farm,
      upgradeSpend: state.farm.upgradeSpend + BOX_COST,
      boxes: [...state.farm.boxes, { broods: [] }],
    },
  };
}
