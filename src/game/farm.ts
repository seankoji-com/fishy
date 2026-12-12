export const DAY_SALES = 6;
export const HOUSE_GOAL = 6;
export const crops = {
  carrot: { nights: 1, bonus: 1 },
  melon: { nights: 2, bonus: 3 },
} as const;
export type Crop = keyof typeof crops;
export type Plot = { crop: Crop; nights: number } | null;
export interface Farm {
  day: number;
  sales: number;
  harvested: number;
  plots: readonly Plot[];
  carrots: number;
  melons: number;
}

export function newFarm(): Farm {
  return { day: 1, sales: 0, harvested: 0, plots: [null, null, null], carrots: 0, melons: 0 };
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
  if (harvested === HOUSE_GOAL) plots.push(null);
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

export function validFarm(value: unknown): value is Farm {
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
    f.plots.length !== (f.harvested >= HOUSE_GOAL ? 4 : 3)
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
