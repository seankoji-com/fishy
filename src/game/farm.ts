import { validHaul, type Ingredient } from './dive';

export const petNames = {
  queen: 'Queen Fish',
  octopus: 'One-toothed Octopus',
  king: 'King Chompy-fish',
  comet: 'Cometfin',
  moon: 'Moonray',
  whiskerfin: 'Whiskerfin',
} as const;
export type Pet = keyof typeof petNames;
export const DAY_MS = 180_000;
export const ROW_SIZE = 4;
export const MAX_CHICKENS = 3;
export const APPLES = 3;
export const improvements = {
  garden: { name: 'Garden row', cost: 6, detail: 'Add 4 growing beds' },
  tree: { name: 'Apple tree', cost: 8, detail: '3 apples each dawn' },
  barn: { name: 'Barn', cost: 10, detail: 'Room for 3 chickens' },
  chicken: { name: 'Chicken', cost: 3, detail: '1 egg every 1–3 days' },
  pond: { name: 'Garden pond', cost: 12, detail: 'Room for 2 rare fish' },
  largePond: { name: 'Large pond', cost: 28, detail: 'Room for all 6 fish' },
  suit: { name: 'Diving suit', cost: 24, detail: 'Dive daily and sell your haul' },
  restaurant: { name: 'Restaurant', cost: 36, detail: 'Cook dinner and earn tips' },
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
export const crops = {
  carrot: { nights: 1, cost: 1, bonus: 3 },
  melon: { nights: 2, cost: 2, bonus: 5 },
} as const;
export type Crop = keyof typeof crops;
export type Plot = { crop: Crop; nights: number } | null;
export interface Farm {
  house: boolean;
  chickens: number;
  eggs: number;
  layIn: readonly number[];
  apples: number;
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
}

export function newFarm(): Farm {
  return {
    house: false,
    chickens: 0,
    eggs: 0,
    layIn: [],
    apples: 0,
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

export function sleep(farm: Farm, random: () => number): Farm {
  if (!farm.sales && farm.remainingMs > 0) return farm;
  return {
    ...farm,
    day: farm.day + 1,
    eggs: farm.eggs + farm.layIn.filter((days) => days === 1).length,
    layIn: farm.layIn.map((days) => (days === 1 ? layingInterval(random) : days - 1)),
    apples: farm.owned.includes('tree') ? APPLES : 0,
    remainingMs: DAY_MS,
    earnings: 0,
    haul: null,
    sales: 0,
    plots: farm.plots.map((p) => p && { ...p, nights: Math.max(0, p.nights - 1) }),
  };
}

export function sideDish(farm: Farm): Crop | null {
  return farm.melons ? 'melon' : farm.carrots ? 'carrot' : null;
}

export function serveDish(farm: Farm, pays = 0): Farm {
  const side = sideDish(farm);
  return {
    ...farm,
    sales: farm.sales + 1,
    earnings: farm.earnings + pays,
    carrots: farm.carrots - Number(side === 'carrot'),
    melons: farm.melons - Number(side === 'melon'),
  };
}

export function validFarm(value: unknown, legacy: number = 10): value is Farm {
  if (!value || typeof value !== 'object') return false;
  const f = value as Farm;
  const home = legacy >= 9 ? f.house : Array.isArray(f.plots) && f.plots.length > 0;
  if (
    ![f.day, f.sales, f.harvested, f.carrots, f.melons].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) ||
    !f.day ||
    (legacy < 8 && f.sales > 6) ||
    f.carrots + f.melons > f.harvested ||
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
            : 0) ||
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
        (p.crop === 'carrot' || p.crop === 'melon') &&
        Number.isInteger(p.nights) &&
        p.nights >= 0 &&
        p.nights <= crops[p.crop].nights),
  );
}
