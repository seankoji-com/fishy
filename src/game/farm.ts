import { animals, pooAtDawn, validBarn, type AnimalId } from './barn';
import { ingredients, validHaul, type Ingredient } from './dive';
import { kittenAtDawn, newKitten, type Kitten } from './house';

export const petNames = {
  queen: 'Queen Fish',
  octopus: 'One-toothed Octopus',
  king: 'King Chompy-fish',
  comet: 'Cometfin',
  moon: 'Moonray',
  whiskerfin: 'Whiskerfin',
} as const;
export type Pet = keyof typeof petNames;
export function rainy(day: number) {
  return day % 3 === 0;
}
function dailyGrowth(day: number) {
  return rainy(day) ? 2 : 1;
}

export function nightsToHarvest(day: number, growth: number) {
  let nights = 0;
  while (growth > 0) {
    growth -= dailyGrowth(day + nights);
    nights++;
  }
  return nights;
}
export const DAY_MS = 180_000;
export const ROW_SIZE = 4;
export const MAX_CHICKENS = 3;
export const APPLES = 3;
export const improvements = {
  garden: { name: 'Garden row', cost: 6, detail: 'Add 4 growing beds' },
  tree: { name: 'Apple tree', cost: 8, detail: '3 apples each dawn' },
  barn: { name: 'Barn', cost: 10, detail: 'Hens and animals' },
  chicken: { name: 'Chicken', cost: 3, detail: '1 egg every 1–3 days' },
  pond: { name: 'Garden pond', cost: 12, detail: 'Room for 2 rare fish' },
  largePond: { name: 'Large pond', cost: 28, detail: 'Room for all 6 fish' },
  suit: { name: 'Diving suit', cost: 24, detail: 'Dive daily and sell your haul' },
  restaurant: { name: 'Restaurant', cost: 36, detail: 'Cook dinner and earn tips' },
  lightning: { name: 'Lightning rod', cost: 100, detail: '+10% for each rare fish' },
} as const;
export type Improvement = keyof typeof improvements;
export const shopItems = Object.keys(improvements) as Improvement[];
export function capacity(farm: Farm) {
  return farm.owned.includes('largePond') ? 6 : farm.owned.includes('pond') ? 2 : 1;
}
export function lockedReason(farm: Farm, item: Improvement) {
  if (farm.owned.includes(item)) return 'Owned';
  if (!farm.house) return 'Buy the house first';
  if (item === 'garden' && farm.plots.length >= BED_COUNT) return 'Owned';
  if (item === 'chicken') {
    if (!farm.owned.includes('barn')) return 'Buy the barn first';
    if (farm.chickens >= MAX_CHICKENS) return 'Owned';
  }
  if (item === 'largePond' && !farm.owned.includes('pond')) return 'Buy the garden pond first';
  if (item === 'restaurant' && !farm.owned.includes('suit')) return 'Buy the diving suit first';
  return '';
}
export const HOUSE_COST = 4;
export const BED_COUNT = 8;
/**
 * What each crop costs to plant, how many nights it takes, how many come off
 * one bed (`yield`), what each one sells for when picked and what each one
 * adds to a fish sale from a legacy pantry without a restaurant.
 */
export const crops = {
  carrot: { name: 'Carrot', nights: 1, cost: 1, sells: 2, bonus: 3, yield: 1 },
  capsicum: { name: 'Capsicum', nights: 2, cost: 2, sells: 3, bonus: 4, yield: 1 },
  melon: { name: 'Melon', nights: 2, cost: 2, sells: 3, bonus: 5, yield: 1 },
  cucumber: { name: 'Cucumber', nights: 3, cost: 3, sells: 5, bonus: 6, yield: 1 },
  // Bananas grow slowly and come in a bunch of six.
  banana: { name: 'Banana', nights: 5, cost: 4, sells: 2, bonus: 2, yield: 6 },
} as const;
export type Crop = keyof typeof crops;
export const CROPS = Object.keys(crops) as Crop[];
/** Where the farm keeps each crop once picked. Carrots and melons came first. */
const STORE = {
  carrot: 'carrots',
  capsicum: 'capsicums',
  melon: 'melons',
  cucumber: 'cucumbers',
  banana: 'bananas',
} as const satisfies Record<Crop, keyof Farm>;
export function inStore(farm: Farm, crop: Crop): number {
  return farm[STORE[crop]] ?? 0;
}
export function store(farm: Farm, crop: Crop, change: number): Farm {
  return { ...farm, [STORE[crop]]: inStore(farm, crop) + change };
}
function stored(farm: Farm): number {
  return CROPS.reduce((sum, crop) => sum + inStore(farm, crop), 0);
}
export type Plot = { crop: Crop; nights: number } | null;
export interface Farm {
  house: boolean;
  insideHouse: boolean;
  kitten: Kitten;
  /** Lifetime meals delivered at Westont, including takeaway. */
  meals: number;
  chickens: number;
  /** Eggs the cat has picked up, ready to sell or cook. */
  eggs: number;
  /** Eggs lying in the barn, waiting to be picked up. Since version 12. */
  laid: number;
  layIn: readonly number[];
  /** Apples on the tree. Picking for Westont moves them to the fridge. */
  apples: number;
  storedApples: number;
  fridge: readonly Ingredient[];
  seedSpend: number;
  owned: readonly Improvement[];
  /** Excludes ponds supplied free to keep pets from older saves. */
  upgradeSpend: number;
  remainingMs: number;
  earnings: number;
  /** null until today's dive, then the ingredients still available for dinner. */
  haul: readonly Ingredient[] | null;
  pets: readonly Pet[];
  /** Older gardens cost nothing to restore and do not add to reef earnings. */
  housePaid?: boolean;
  day: number;
  sales: number;
  harvested: number;
  plots: readonly Plot[];
  carrots: number;
  melons: number;
  /** Since version 12. */
  capsicums: number;
  cucumbers: number;
  bananas: number;
  /** The boxes at the fish breeding centre. Since version 12. */
  boxes: readonly Box[];
  /** The animals living in the barn. Since version 18. */
  animals: readonly AnimalId[];
  /** Poo waiting on the barn floor. Since version 18. */
  poo: number;
}

/** Fish of one kind in a breeding box. */
export interface Brood {
  /** A fish id: see `FISH_IDS` in the rules. */
  readonly kind: string;
  readonly count: number;
  /** Babies born so far. A kind stops at `MAX_BIRTHS` in each box. */
  readonly births: number;
  /** Nights until the next baby, while two or more are together. */
  readonly due: number;
}
export interface Box {
  readonly broods: readonly Brood[];
}

/** A box holds this many fish. */
export const BOX_SIZE = 10;
/** The centre starts with one box and has room for this many. */
export const MAX_BOXES = 8;
export const BOX_COST = 50;
/** Two of a kind in a box have a baby every this many nights. */
export const BREED_NIGHTS = 2;
export const MAX_BIRTHS = 10;

/** The kinds actually in a box now. A box also remembers kinds that have left. */
export function residents(box: Box): readonly Brood[] {
  return box.broods.filter((brood) => brood.count > 0);
}

export function boxCount(box: Box): number {
  return box.broods.reduce((sum, brood) => sum + brood.count, 0);
}

/** A night at the breeding centre: pairs count down, and a baby is born when due. */
export function breedNight(box: Box): Box {
  let room = BOX_SIZE - boxCount(box);
  const broods = box.broods.map((brood) => {
    if (brood.count < 2 || brood.births >= MAX_BIRTHS) return brood;
    if (brood.due > 1) return { ...brood, due: brood.due - 1 };
    if (room <= 0) return { ...brood, due: 1 };
    room -= 1;
    return { ...brood, count: brood.count + 1, births: brood.births + 1, due: BREED_NIGHTS };
  });
  return { broods };
}

/** Put one fish of `kind` in a box. A second of a kind starts a pair. */
export function addToBox(box: Box, kind: string): Box {
  const found = box.broods.find((brood) => brood.kind === kind);
  if (!found) return { broods: [...box.broods, { kind, count: 1, births: 0, due: BREED_NIGHTS }] };
  return {
    broods: box.broods.map((brood) =>
      brood === found
        ? { ...brood, count: brood.count + 1, due: brood.count < 2 ? BREED_NIGHTS : brood.due }
        : brood,
    ),
  };
}

/** Take one fish of `kind` out of a box. A pair split up starts again when it meets. */
export function takeFromBox(box: Box, kind: string): Box {
  return {
    broods: box.broods
      .map((brood) =>
        brood.kind === kind
          ? {
              ...brood,
              count: brood.count - 1,
              due: brood.count - 1 < 2 ? BREED_NIGHTS : brood.due,
            }
          : brood,
      )
      // A box remembers how often a kind has bred there, even once it is empty of them.
      .filter((brood) => brood.count > 0 || brood.births > 0),
  };
}

function validBox(box: unknown): box is Box {
  if (!box || typeof box !== 'object' || !Array.isArray((box as Box).broods)) return false;
  const broods = (box as Box).broods;
  const whole = (n: unknown, max: number, min = 0) =>
    Number.isSafeInteger(n) && (n as number) >= min && (n as number) <= max;
  return (
    broods.every(
      (b) =>
        !!b &&
        typeof b.kind === 'string' &&
        whole(b.count, BOX_SIZE, whole(b.births, MAX_BIRTHS, 1) ? 0 : 1) &&
        whole(b.births, MAX_BIRTHS) &&
        whole(b.due, BREED_NIGHTS, 1),
    ) &&
    new Set(broods.map((b) => b.kind)).size === broods.length &&
    boxCount(box as Box) <= BOX_SIZE
  );
}

export function newFarm(): Farm {
  return {
    house: false,
    insideHouse: false,
    kitten: newKitten(),
    meals: 0,
    chickens: 0,
    eggs: 0,
    laid: 0,
    layIn: [],
    apples: 0,
    storedApples: 0,
    fridge: [],
    seedSpend: 0,
    owned: [],
    upgradeSpend: 0,
    remainingMs: DAY_MS,
    earnings: 0,
    haul: null,
    pets: [],
    day: 1,
    sales: 0,
    harvested: 0,
    plots: [],
    carrots: 0,
    melons: 0,
    capsicums: 0,
    cucumbers: 0,
    bananas: 0,
    boxes: [{ broods: [] }],
    animals: [],
    poo: 0,
  };
}

export function upgrade(farm: Farm, coins: number): Farm {
  if (farm.house || coins < HOUSE_COST) return farm;
  return { ...farm, housePaid: true, house: true };
}

export function endDay(farm: Farm): Farm {
  return farm.sales && farm.remainingMs ? { ...farm, remainingMs: 0 } : farm;
}

export function layingInterval(random: () => number) {
  return 1 + Math.floor(random() * 3);
}

/** Unpack once, keeping today's empty bag until the next morning. */
export function unpack(farm: Farm): Farm {
  if (!farm.owned.includes('restaurant') || !farm.haul?.length) return farm;
  return { ...farm, fridge: [...farm.fridge, ...farm.haul], haul: [] };
}

export function sleep(farm: Farm, random: () => number): Farm {
  if (!farm.sales && farm.remainingMs > 0) return farm;
  return {
    ...unpack(farm),
    day: farm.day + 1,
    insideHouse: false,
    kitten: kittenAtDawn(farm.kitten),
    laid: farm.laid + farm.layIn.filter((days) => days === 1).length,
    layIn: farm.layIn.map((days) => (days === 1 ? layingInterval(random) : days - 1)),
    apples: farm.owned.includes('tree') ? APPLES : 0,
    remainingMs: DAY_MS,
    earnings: 0,
    haul: null,
    sales: 0,
    plots: farm.plots.map(
      (p) => p && { ...p, nights: Math.max(0, p.nights - dailyGrowth(farm.day)) },
    ),
    boxes: farm.boxes.map(breedNight),
    poo: pooAtDawn(farm),
  };
}

/** Pick up one egg from the barn floor. */
export function pickEgg(farm: Farm): Farm {
  if (!farm.laid) return farm;
  return { ...farm, laid: farm.laid - 1, eggs: farm.eggs + 1 };
}

/** The side dish that goes with the next fish sale: the one that adds most. */
export function sideDish(farm: Farm): Crop | null {
  if (farm.owned.includes('restaurant')) return null;
  let best: Crop | null = null;
  for (const crop of CROPS)
    if (inStore(farm, crop) && (!best || crops[crop].bonus > crops[best].bonus)) best = crop;
  return best;
}

export function serveDish(farm: Farm, pays = 0, side = sideDish(farm)): Farm {
  const served = { ...farm, sales: farm.sales + 1, earnings: farm.earnings + pays };
  return side ? store(served, side, -1) : served;
}

export function validFarm(value: unknown, legacy: number = 12): value is Farm {
  if (!value || typeof value !== 'object') return false;
  const f = value as Farm;
  if (
    legacy >= 15 &&
    (!Array.isArray(f.fridge) ||
      !f.fridge.every((item) => ingredients.includes(item)) ||
      ![f.storedApples, f.meals].every((n) => Number.isSafeInteger(n) && n >= 0))
  )
    return false;
  const home = legacy >= 9 ? f.house : Array.isArray(f.plots) && f.plots.length > 0;
  if (
    ![f.day, f.sales, f.harvested, f.carrots, f.melons].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) ||
    !f.day ||
    (legacy < 8 && f.sales > 6) ||
    (legacy < 12 && f.carrots + f.melons > f.harvested) ||
    (legacy >= 12 &&
      (![f.capsicums, f.cucumbers, f.bananas].every((n) => Number.isSafeInteger(n) && n >= 0) ||
        stored(f) > f.harvested * crops.banana.yield ||
        !Array.isArray(f.boxes) ||
        f.boxes.length < 1 ||
        f.boxes.length > MAX_BOXES ||
        !f.boxes.every(validBox))) ||
    !Array.isArray(f.plots) ||
    (legacy >= 7 && (!validHaul(f.haul) || (f.haul !== null && !home))) ||
    (legacy === 4
      ? f.plots.length !== (f.harvested >= 6 ? 4 : 3)
      : (legacy === 5
          ? typeof (value as { queen?: unknown }).queen !== 'boolean'
          : !Array.isArray(f.pets) ||
            new Set(f.pets).size !== f.pets.length ||
            f.pets.some((id) => !Object.hasOwn(petNames, id))) ||
        (f.housePaid !== undefined &&
          (typeof f.housePaid !== 'boolean' || (f.housePaid && !home))) ||
        (f.plots.length !== BED_COUNT &&
          f.plots.length !== 0 &&
          !(legacy >= 9 && f.plots.length === ROW_SIZE)) ||
        (!f.plots.length && !!f.harvested) ||
        (!home &&
          (f.plots.length || (legacy === 5 ? (value as { queen: boolean }).queen : f.pets.length))))
  )
    return false;
  if (
    legacy >= 9 &&
    (typeof f.house !== 'boolean' ||
      !Array.isArray(f.owned) ||
      !Number.isSafeInteger(f.chickens) ||
      f.chickens < 0 ||
      f.chickens > (f.owned.includes('barn') ? MAX_CHICKENS : 0) ||
      !Number.isSafeInteger(f.apples) ||
      f.apples < 0 ||
      f.apples > (f.owned.includes('tree') ? APPLES : 0) ||
      !Number.isSafeInteger(f.seedSpend) ||
      f.seedSpend < 0 ||
      (f.seedSpend && !f.plots.length))
  )
    return false;
  if (
    legacy >= 10 &&
    (!Number.isSafeInteger(f.eggs) ||
      f.eggs < 0 ||
      (f.eggs > 0 && !f.chickens) ||
      !Array.isArray(f.layIn) ||
      f.layIn.length !== f.chickens ||
      f.layIn.some((days) => !Number.isInteger(days) || days < 1 || days > 3))
  )
    return false;
  if (legacy >= 12 && (!Number.isSafeInteger(f.laid) || f.laid < 0 || (f.laid > 0 && !f.chickens)))
    return false;
  if (legacy >= 18 && !validBarn(f)) return false;
  if (
    legacy >= 8 &&
    (!Number.isSafeInteger(f.remainingMs) ||
      f.remainingMs < 0 ||
      f.remainingMs > DAY_MS ||
      !Number.isSafeInteger(f.earnings) ||
      f.earnings < 0 ||
      !Array.isArray(f.owned) ||
      new Set(f.owned).size !== f.owned.length ||
      f.owned.some(
        (id) =>
          !shopItems.includes(id) ||
          id === 'garden' ||
          id === 'chicken' ||
          (legacy < 9 && (id === 'tree' || id === 'barn')),
      ) ||
      !Number.isSafeInteger(f.upgradeSpend) ||
      f.upgradeSpend < 0 ||
      f.upgradeSpend >
        f.owned.reduce((sum: number, id: Improvement) => sum + improvements[id].cost, 0) +
          (legacy >= 9
            ? f.chickens * improvements.chicken.cost +
              (f.plots.length / ROW_SIZE) * improvements.garden.cost
            : 0) +
          (legacy >= 12 ? (f.boxes.length - 1) * BOX_COST : 0) +
          (legacy >= 18 ? f.animals.reduce((sum, id) => sum + animals[id].cost, 0) : 0) ||
      (f.owned.length && !home) ||
      (f.owned.includes('largePond') && !f.owned.includes('pond')) ||
      (f.owned.includes('restaurant') && !f.owned.includes('suit')) ||
      f.pets.length > capacity(f))
  )
    return false;
  return f.plots.every(
    (p: Plot) =>
      p === null ||
      (!!p &&
        (legacy >= 12 ? CROPS.includes(p.crop) : p.crop === 'carrot' || p.crop === 'melon') &&
        Number.isInteger(p.nights) &&
        p.nights >= 0 &&
        p.nights <= crops[p.crop].nights),
  );
}
