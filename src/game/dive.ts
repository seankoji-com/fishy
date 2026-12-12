import type { GameState } from './rules';

export const ingredients = ['kelp', 'scallop', 'prawn'] as const;
export type Ingredient = (typeof ingredients)[number];
export const buoy = { x: 320, y: 80 };
export const sites = [
  { x: 165, y: 125, item: 'kelp' },
  { x: 475, y: 125, item: 'kelp' },
  { x: 265, y: 215, item: 'scallop' },
  { x: 555, y: 225, item: 'scallop' },
  { x: 85, y: 290, item: 'prawn' },
  { x: 385, y: 300, item: 'prawn' },
] as const;
type Point = typeof buoy;
export interface Dive {
  position: Point;
  swim: { from: Point; start: number; end: number; target: number | 'boat' } | null;
  until: number;
  capacity: number;
  picked: readonly number[];
  result: 'safe' | 'rescued' | null;
}

export function startDive(state: GameState, now: number): Dive | null {
  if (!state.farm.owned.includes('suit') || state.farm.haul !== null || !state.farm.remainingMs)
    return null;
  return {
    position: buoy,
    swim: null,
    until: now + (state.hasRod ? 23000 : 17000),
    capacity: state.hasStall ? 4 : 3,
    picked: [],
    result: null,
  };
}

export function travelMs(from: Point, to: Point) {
  return Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) * 15);
}

// Resolve arrivals before an air deadline, including when a frame spans both.
export function diveAt(d: Dive, now: number): Dive {
  if (d.result) return d;
  const leg = d.swim;
  if (leg && leg.end <= Math.min(now, d.until)) {
    if (leg.target === 'boat') return { ...d, position: buoy, swim: null, result: 'safe' };
    d = { ...d, position: sites[leg.target]!, swim: null, picked: [...d.picked, leg.target] };
  }
  if (now >= d.until) return { ...d, swim: null, result: 'rescued', picked: d.picked.slice(0, 1) };
  if (!d.swim) return d;
  const { target, start, end, from } = d.swim;
  const to = target === 'boat' ? buoy : sites[target]!;
  const t = (now - start) / (end - start);
  return { ...d, position: { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t } };
}

export function swimTo(dive: Dive, target: number | 'boat', now: number): Dive {
  const d = diveAt(dive, now);
  if (d.result || d.swim?.target === 'boat') return d;
  if (
    target !== 'boat' &&
    (!sites[target] || d.picked.includes(target) || d.picked.length >= d.capacity)
  )
    return d;
  const end = now + travelMs(d.position, target === 'boat' ? buoy : sites[target]!);
  return diveAt({ ...d, swim: { from: d.position, start: now, end, target } }, now);
}

export function cargo(d: Dive) {
  return d.picked.map((i) => sites[i]!.item);
}

// A reload at sea counts as a rescue. Only a safe return banks the full haul.
export function saveDive(state: GameState, dive: Dive): GameState {
  const haul = dive.result === 'safe' ? cargo(dive) : cargo(dive).slice(0, 1);
  return { ...state, farm: { ...state.farm, haul } };
}

export function validHaul(value: unknown): value is Ingredient[] | null {
  return (
    value === null ||
    (Array.isArray(value) &&
      value.length <= 4 &&
      value.every(
        (item) => ingredients.includes(item) && value.filter((i) => i === item).length <= 2,
      ))
  );
}

export const menu = [
  { name: 'Kelp rolls', needs: ['kelp', 'scallop'], price: 3 },
  { name: 'Prawn wraps', needs: ['kelp', 'prawn'], price: 4 },
  { name: 'Reef stew', needs: ['scallop', 'prawn'], price: 4 },
] as const;

export function special(day: number) {
  return menu[(day - 1) % menu.length]!;
}

export function dishPrice(day: number, recipe: (typeof menu)[number]) {
  return recipe.price + (recipe === special(day) ? 2 : 0);
}

export function sellHaul(state: GameState): GameState {
  const { farm } = state;
  if (!farm.haul?.length || farm.owned.includes('restaurant') || farm.remainingMs) return state;
  const pays = farm.haul.length;
  return {
    ...state,
    coins: state.coins + pays,
    farm: { ...farm, haul: [], earnings: farm.earnings + pays },
  };
}

export function cook(state: GameState, index: number): GameState {
  const { farm } = state;
  if (!farm.owned.includes('restaurant') || !farm.haul?.length || farm.remainingMs) return state;
  const haul = [...farm.haul];
  const recipe = menu[index];
  let pays = 1;
  if (recipe) {
    for (const item of recipe.needs) {
      const slot = haul.indexOf(item);
      if (slot < 0) return state;
      haul.splice(slot, 1);
    }
    pays = dishPrice(farm.day, recipe);
  } else if (index === menu.length) haul.shift();
  else return state;
  return {
    ...state,
    coins: state.coins + pays,
    farm: { ...farm, haul, earnings: farm.earnings + pays },
  };
}
export const EGG_PRICE = 1;
export const OMELETTE_PRICE = 3;
export function useEgg(state: GameState, action: 'sell' | 'omelette'): GameState {
  const { farm } = state;
  if (!farm.eggs) return state;
  if (action === 'omelette' && (farm.remainingMs || !farm.owned.includes('restaurant')))
    return state;
  const pays = action === 'sell' ? EGG_PRICE : OMELETTE_PRICE;
  return {
    ...state,
    coins: state.coins + pays,
    farm: { ...farm, eggs: farm.eggs - 1, earnings: farm.earnings + pays },
  };
}
