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
 * How good a box is for a new fish of `kind`: lower is better, null when the
 * box is full. A fish goes where it can breed: to a lone fish of its kind
 * first, then to more of its kind. The first of a kind goes where there is
 * room for its partner too, an empty box before a shared one, so the next
 * fish of the kind can join it. A box where the kind has used up its births
 * comes last.
 */
function placeRank(box: Box, kind: FishId): number | null {
  const free = BOX_SIZE - boxCount(box);
  if (free <= 0) return null;
  const brood = box.broods.find((b) => b.kind === kind);
  const live = brood?.count ?? 0;
  const fertile = (brood?.births ?? 0) < MAX_BIRTHS;
  if (fertile && live === 1) return 0;
  if (fertile && live > 1) return 1;
  if (fertile && free >= 2) return boxCount(box) === 0 ? 2 : 3;
  if (fertile) return 4;
  return boxCount(box) === 0 ? 5 : 6;
}

/** The box a new fish of `kind` goes in: the best ranked, the first of equals. Null when all are full. */
export function boxFor(boxes: readonly Box[], kind: FishId): number | null {
  let best: number | null = null;
  let bestRank = Number.POSITIVE_INFINITY;
  boxes.forEach((box, index) => {
    const rank = placeRank(box, kind);
    if (rank !== null && rank < bestRank) {
      best = index;
      bestRank = rank;
    }
  });
  return best;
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
