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
  { x: 244, y: 308, item: 'urchin' },
] as const;
type Point = typeof buoy;
export interface Dive {
  position: Point;
  steering: { from: Point; start: number; dx: number; dy: number } | null;
  boostUntil: number;
  swim: {
    from: Point;
    start: number;
    end: number;
    target: number | 'boat';
    boosted?: boolean;
  } | null;
  until: number;
  capacity: number;
  sprints: number;
  picked: readonly number[];
  result: 'safe' | 'rescued' | null;
}

export function startDive(state: GameState, now: number): Dive | null {
  if (!state.farm.owned.includes('suit') || state.farm.haul !== null || !state.farm.remainingMs)
    return null;
  return {
    position: buoy,
    steering: null,
    boostUntil: now,
    swim: null,
    until: now + (state.hasRod ? 23000 : 17000),
    capacity: 6,
    sprints: state.hasStall ? 2 : 1,
    picked: [],
    result: null,
  };
}

export function travelMs(from: Point, to: Point) {
  return Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) * 15);
}

/** Stop with the hoop over the catch, leaving room for Bloop beside it. */
export function approachSite(index: number) {
  const { x, y } = sites[index]!;
  return { x: x - 36, y: y - 4 };
}
export function inReach(d: Dive) {
  if (d.result || d.swim?.target === 'boat' || d.picked.length >= d.capacity) return -1;
  return sites.findIndex((_, i) => {
    const p = approachSite(i);
    return !d.picked.includes(i) && Math.hypot(p.x - d.position.x, p.y - d.position.y) <= 18;
  });
}
export function scoop(dive: Dive, now: number) {
  const d = diveAt(dive, now);
  const i = inReach(d);
  return i < 0 ? d : { ...d, picked: [...d.picked, i], swim: d.swim?.target === i ? null : d.swim };
}

// Resolve arrivals before an air deadline, including when a frame spans both.
export function diveAt(d: Dive, now: number): Dive {
  if (d.result) return d;
  const leg = d.swim;
  if (leg && leg.end <= Math.min(now, d.until)) {
    if (leg.target === 'boat') return { ...d, position: buoy, swim: null, result: 'safe' };
    d = { ...d, position: approachSite(leg.target), swim: null };
  }
  if (now >= d.until) return { ...d, steering: null, swim: null, result: 'rescued', picked: [] };
  if (d.steering) {
    const { from, start, dx, dy } = d.steering;
    const elapsed = Math.max(0, now - start);
    const distance = (elapsed + Math.max(0, Math.min(now, d.boostUntil) - start)) / 15;
    return {
      ...d,
      position: {
        x: Math.max(18, Math.min(583, from.x + dx * distance)),
        y: Math.max(80, Math.min(315, from.y + dy * distance)),
      },
    };
  }
  if (!d.swim) return d;
  const { target, start, end, from } = d.swim;
  const to = target === 'boat' ? buoy : approachSite(target);
  const elapsed = now - start;
  const extra = Math.max(0, Math.min(now, d.boostUntil) - start);
  const t = extra ? Math.min(1, (elapsed + extra) / travelMs(from, to)) : elapsed / (end - start);
  return { ...d, position: { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t } };
}

export function steerDive(dive: Dive, x: number, y: number, now: number): Dive {
  const d = diveAt(dive, now);
  if (d.result || d.swim?.target === 'boat') return d;
  const length = Math.hypot(x, y);
  return {
    ...d,
    swim: null,
    steering: length ? { from: d.position, start: now, dx: x / length, dy: y / length } : null,
  };
}

export function swimMs(d: Dive, to: Point, now: number) {
  const normal = travelMs(d.position, to);
  return Math.ceil(Math.max(normal / 2, normal - Math.max(0, d.boostUntil - now)));
}
export function swimTo(dive: Dive, target: number | 'boat', now: number): Dive {
  const d = diveAt(dive, now);
  if (d.result || d.swim?.target === target || d.swim?.target === 'boat') return d;
  if (
    target !== 'boat' &&
    (!sites[target] || d.picked.includes(target) || d.picked.length >= d.capacity)
  )
    return d;
  const end = now + swimMs(d, target === 'boat' ? buoy : approachSite(target), now);
  return diveAt({ ...d, steering: null, swim: { from: d.position, start: now, end, target } }, now);
}

// A kick speeds up the rest of the current leg, including the return.
export function sprint(dive: Dive, now: number): Dive {
  const d = diveAt(dive, now);
  if (d.result || d.boostUntil > now) return d;
  if (d.steering && d.sprints)
    return {
      ...d,
      sprints: d.sprints - 1,
      boostUntil: now + 2000,
      steering: { ...d.steering, start: now, from: d.position },
    };
  if (!d.swim || d.swim.boosted || !d.sprints) return d;
  return {
    ...d,
    sprints: d.sprints - 1,
    swim: {
      ...d.swim,
      boosted: true,
      from: d.position,
      start: now,
      end: now + Math.ceil((d.swim.end - now) / 2),
    },
  };
}

export function cargo(d: Dive) {
  return d.picked.map((i) => sites[i]!.item).filter((item) => item !== 'urchin');
}

export function urchinReward(dive: Dive) {
  return dive.result === 'safe' && dive.picked.some((i) => sites[i]?.item === 'urchin') ? 2 : 0;
}
// A reload at sea counts as a rescue. Only a safe return banks the full haul.
export function saveDive(state: GameState, dive: Dive): GameState {
  const haul = dive.result === 'safe' ? cargo(dive) : [];
  const bonus = urchinReward(dive);
  return {
    ...state,
    coins: state.coins + bonus,
    farm: { ...state.farm, earnings: state.farm.earnings + bonus, haul },
  };
}

export function validHaul(value: unknown): value is Ingredient[] | null {
  return (
    value === null ||
    (Array.isArray(value) &&
      value.length <= sites.length &&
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

export const EGG_PRICE = 1;
export const OMELETTE_PRICE = 3;
export function sellEgg(state: GameState): GameState {
  const { farm } = state;
  if (!farm.eggs) return state;
  const pays = EGG_PRICE;
  return {
    ...state,
    coins: state.coins + pays,
    farm: { ...farm, eggs: farm.eggs - 1, earnings: farm.earnings + pays },
  };
}
