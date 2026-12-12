export const petNames = { queen: 'Queen Fish', comet: 'Cometfin', moon: 'Moonray' } as const;
export type Pet = keyof typeof petNames;
export const DAY_SALES = 6;
export const HOUSE_COST = 4;
export const BED_COUNT = 8;
export const crops = {
  carrot: { nights: 1, bonus: 1 },
  melon: { nights: 2, bonus: 3 },
} as const;
export type Crop = keyof typeof crops;
export type Plot = { crop: Crop; nights: number } | null;
export interface Farm {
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
  return { pets: [], day: 1, sales: 0, harvested: 0, plots: [], carrots: 0, melons: 0 };
}

export function upgrade(farm: Farm, coins: number): Farm {
  if (farm.plots.length || coins < HOUSE_COST) return farm;
  return { ...farm, housePaid: true, plots: Array<Plot>(BED_COUNT).fill(null) };
}

export function tend(farm: Farm, index: number, seed: Crop): Farm {
  const plot = farm.plots[index];
  if (plot === undefined || plot?.nights) return farm;
  const plots = [...farm.plots];
  if (!plot) {
    plots[index] = { crop: seed, nights: crops[seed].nights };
    return { ...farm, plots };
  }
  plots[index] = null;
  const harvested = farm.harvested + 1;

  return {
    ...farm,
    plots,
    harvested,
    carrots: farm.carrots + Number(plot.crop === 'carrot'),
    melons: farm.melons + Number(plot.crop === 'melon'),
  };
}

export function sleep(farm: Farm): Farm {
  if (!farm.sales) return farm;
  return {
    ...farm,
    day: farm.day + 1,
    sales: 0,
    plots: farm.plots.map((p) => p && { ...p, nights: Math.max(0, p.nights - 1) }),
  };
}

export function sideDish(farm: Farm): Crop | null {
  return farm.melons ? 'melon' : farm.carrots ? 'carrot' : null;
}

export function serveDish(farm: Farm): Farm {
  const side = sideDish(farm);
  return {
    ...farm,
    sales: Math.min(DAY_SALES, farm.sales + 1),
    carrots: farm.carrots - Number(side === 'carrot'),
    melons: farm.melons - Number(side === 'melon'),
  };
}

export function validFarm(value: unknown, legacy: number = 6): value is Farm {
  if (!value || typeof value !== 'object') return false;
  const f = value as Farm;
  if (
    ![f.day, f.sales, f.harvested, f.carrots, f.melons].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) ||
    !f.day ||
    f.sales > DAY_SALES ||
    f.carrots + f.melons > f.harvested ||
    !Array.isArray(f.plots) ||
    (legacy === 4
      ? f.plots.length !== (f.harvested >= 6 ? 4 : 3)
      : (legacy === 5
          ? typeof (value as { queen?: unknown }).queen !== 'boolean'
          : !Array.isArray(f.pets) ||
            new Set(f.pets).size !== f.pets.length ||
            f.pets.some((id) => !Object.hasOwn(petNames, id))) ||
        (f.housePaid !== undefined &&
          (typeof f.housePaid !== 'boolean' || (f.housePaid && !f.plots.length))) ||
        (f.plots.length !== BED_COUNT &&
          (f.plots.length !== 0 ||
            !!f.harvested ||
            (legacy === 5 ? (value as { queen?: unknown }).queen : f.pets.length))))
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
