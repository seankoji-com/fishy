/**
 * The animals in the barn, what they cost, where they stand and the poo the
 * grumpy one leaves. Pure, like the rest of the game. This file takes only
 * types from the farm and the rules, because the farm takes values from here.
 */
import type { Farm } from './farm';
import type { GameState } from './rules';

export type AnimalId = 'blob' | 'pig' | 'penguin' | 'lobster' | 'grump' | 'turtle';

export const animals = {
  blob: { name: 'Pink Blob', cost: 8 },
  pig: { name: 'Pig', cost: 10 },
  penguin: { name: 'Penguin', cost: 12 },
  lobster: { name: 'Lobster', cost: 14 },
  grump: { name: 'Grumpy', cost: 16 },
  turtle: { name: 'Gem Turtle', cost: 20 },
} as const satisfies Record<AnimalId, { name: string; cost: number }>;

export const ANIMAL_IDS: readonly AnimalId[] = [
  'blob',
  'pig',
  'penguin',
  'lobster',
  'grump',
  'turtle',
];

/** The most poo that waits on the barn floor. */
export const MAX_POO = 3;

/** "the Pig", or just "Grumpy": that one is a name and takes no "the". */
export function theAnimal(id: AnimalId): string {
  return id === 'grump' ? animals.grump.name : `the ${animals[id].name}`;
}

/** Why an animal cannot be bought, apart from the price. Empty when it can. */
export function animalLocked(farm: Farm, id: AnimalId): string {
  if (farm.animals.includes(id)) return 'Owned';
  if (!farm.owned.includes('barn')) return 'Buy the barn first';
  return '';
}

export function buyAnimal(state: GameState, id: AnimalId): GameState {
  const { farm, coins } = state;
  const { cost } = animals[id];
  if (animalLocked(farm, id) || coins < cost) return state;
  return {
    ...state,
    coins: coins - cost,
    farm: {
      ...farm,
      animals: [...farm.animals, id],
      upgradeSpend: farm.upgradeSpend + cost,
    },
  };
}

/** How much poo there is after one more night. */
export function pooAtDawn(farm: Farm): number {
  return farm.animals.includes('grump') ? Math.min(MAX_POO, farm.poo + 1) : farm.poo;
}

/** The growing bed with the most nights left, the first of a tie, or null. */
export function growingBed(farm: Farm): number | null {
  let best: number | null = null;
  let most = 0;
  farm.plots.forEach((plot, index) => {
    if (plot && plot.nights > most) {
      best = index;
      most = plot.nights;
    }
  });
  return best;
}

/** Scoop one poo onto the garden, so that a growing bed is a night sooner. */
export function scoopPoo(farm: Farm): Farm {
  const bed = growingBed(farm);
  if (!farm.poo || bed === null) return farm;
  return {
    ...farm,
    poo: farm.poo - 1,
    plots: farm.plots.map((plot, index) =>
      plot && index === bed ? { ...plot, nights: plot.nights - 1 } : plot,
    ),
  };
}

/** Whether the animals and the poo in a save make sense. */
export function validBarn(farm: Farm): boolean {
  const { animals: kept, poo, owned } = farm;
  return (
    Array.isArray(kept) &&
    kept.every((id) => ANIMAL_IDS.includes(id)) &&
    new Set(kept).size === kept.length &&
    (!kept.length || (Array.isArray(owned) && owned.includes('barn'))) &&
    Number.isSafeInteger(poo) &&
    poo >= 0 &&
    poo <= MAX_POO &&
    (!poo || kept.includes('grump'))
  );
}

interface Point {
  readonly x: number;
  readonly y: number;
}

/** Where each animal's feet are in the barn. */
export const animalHome: Record<AnimalId, Point> = {
  blob: { x: 160, y: 300 },
  pig: { x: 410, y: 226 },
  penguin: { x: 400, y: 300 },
  lobster: { x: 170, y: 226 },
  grump: { x: 285, y: 306 },
  turtle: { x: 300, y: 214 },
};

export interface AnimalPose {
  /** The feet. */
  readonly x: number;
  readonly y: number;
  readonly facing: -1 | 1;
  readonly walking: boolean;
}

/** How far an animal potters to either side of home. */
const POTTER = 14;
const STROLL_MS = 2600;
const REST_MS = 2200;

/** One round of pottering. `from` and `to` are shares of `POTTER`. */
const ROUND = [
  { ms: REST_MS, from: 0, to: 0, facing: 1 },
  { ms: STROLL_MS, from: 0, to: 1, facing: 1 },
  { ms: REST_MS, from: 1, to: 1, facing: 1 },
  { ms: STROLL_MS * 2, from: 1, to: -1, facing: -1 },
  { ms: REST_MS, from: -1, to: -1, facing: -1 },
  { ms: STROLL_MS, from: -1, to: 0, facing: 1 },
] as const;
const ROUND_MS = ROUND.reduce((sum, leg) => sum + leg.ms, 0);
/** Keeps the animals out of step with each other. */
const APART_MS = 1900;

/** Where an animal is at `ms`. With reduced motion it potters half as fast. */
export function animalAt(id: AnimalId, ms: number, calm: boolean): AnimalPose {
  const home = animalHome[id];
  const time = (calm ? ms / 2 : ms) + ANIMAL_IDS.indexOf(id) * APART_MS;
  let left = ((time % ROUND_MS) + ROUND_MS) % ROUND_MS;
  for (const leg of ROUND) {
    if (left < leg.ms) {
      const share = leg.from + ((leg.to - leg.from) * left) / leg.ms;
      return {
        x: home.x + POTTER * share,
        y: home.y,
        facing: leg.facing,
        walking: leg.from !== leg.to,
      };
    }
    left -= leg.ms;
  }
  return { ...home, facing: 1, walking: false };
}

/** How long a new animal takes to walk from the car to its place. */
export const ARRIVAL_MS = 1500;
/** Where a new animal climbs out of the car. */
const CAR_DOOR: Point = { x: 540, y: 212 };

/**
 * A new animal on its way home, `since` milliseconds after it climbed out of
 * the car, or null once it is there. `ms` is the time now, as `animalAt()`
 * takes it: the walk heads for wherever the pottering will be when it ends, so
 * the two join with no jump. It walks the same way with reduced motion: the
 * drawing leaves out the hop and the bob.
 */
export function arrivalAt(
  id: AnimalId,
  since: number,
  calm: boolean,
  ms: number,
): AnimalPose | null {
  if (since >= ARRIVAL_MS) return null;
  const end = animalAt(id, ms - since + ARRIVAL_MS, calm);
  const share = Math.max(0, since) / ARRIVAL_MS;
  return {
    x: CAR_DOOR.x + (end.x - CAR_DOOR.x) * share,
    y: CAR_DOOR.y + (end.y - CAR_DOOR.y) * share,
    facing: end.x < CAR_DOOR.x ? -1 : 1,
    walking: true,
  };
}

const POO: readonly [Point, Point, Point] = [
  { x: 321, y: 295 },
  { x: 349, y: 295 },
  { x: 335, y: 275 },
];

/** Where each poo lies, beside the grumpy one. */
export function pooAt(index: number): Point {
  return POO[index] ?? POO[0];
}
