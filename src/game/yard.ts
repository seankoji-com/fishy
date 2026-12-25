/**
 * The cat walking round the yard at home. Pure, like the dock: a walk is
 * stored as where and when it began and which way the arrows point, and
 * `yardAt` works out where the cat is from the time. The yard uses the units
 * of the drawing, 640 by 400, with the cat's feet as its position.
 *
 * Round the yard are the things the cat can use with Space: the apple tree,
 * the pond, the door of the house, the garden beds, the barn and the eggs in it.
 * Walking off the right-hand edge in the daytime takes the cat to the dock.
 */
import { animalHome, type AnimalId } from './barn';
import { MAX_BOXES, capacity, type Farm } from './farm';

/** Where the cat's feet can go. The fence is along the top. */
export const YARD_BOUNDS = { left: 16, right: 632, top: 202, bottom: 322 } as const;
/** How far the cat walks in a second, and how far it runs with Shift held. */
export const YARD_SPEED = 130;
export const YARD_RUN_SPEED = 260;
/** Walks are worked out in steps this long, so the cat slides round the pond. */
const STEP_MS = 20;
/** Where the cat comes in from the path to the dock, and where it leaves the house. */
export const YARD_ENTRY = { x: 600, y: 292 } as const;
export const YARD_DOOR = { x: 193, y: 208 } as const;
/** How many eggs fit on the barn floor in the drawing. */
export const EGGS_SHOWN = 7;

export interface YardPoint {
  readonly x: number;
  readonly y: number;
}

export type Heading = -1 | 0 | 1;

export interface YardWalk {
  /** Where the cat was when the arrows last changed. */
  readonly from: YardPoint;
  readonly since: number;
  readonly dx: Heading;
  readonly dy: Heading;
  readonly run: boolean;
}

export function standAt(point: YardPoint, now = 0): YardWalk {
  return { from: point, since: now, dx: 0, dy: 0, run: false };
}

interface Ellipse {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
}

function inside(e: Ellipse, p: YardPoint): number {
  return ((p.x - e.cx) / e.rx) ** 2 + ((p.y - e.cy) / e.ry) ** 2;
}

/** The water the cat walks round: the fishbowl, or the pond. */
export function pondShape(farm: Farm): Ellipse {
  const room = capacity(farm);
  if (room === 1) return { cx: 92, cy: 262, rx: 38, ry: 26 };
  if (room === 2) return { cx: 102, cy: 266, rx: 82, ry: 38 };
  return { cx: 104, cy: 268, rx: 102, ry: 42 };
}

/** Where the cat can walk: inside the bounds and outside the obstacles. */
export interface Ground {
  readonly bounds: { left: number; right: number; top: number; bottom: number };
  readonly obstacles: readonly Ellipse[];
}

/** The places the cat walks round at home: the yard, the breeding centre and the barn. */
export type Where = 'yard' | 'centre' | 'barn';

export const CENTRE_BOUNDS = { left: 16, right: 624, top: 214, bottom: 322 } as const;

export const BARN_BOUNDS = { left: 16, right: 624, top: 214, bottom: 322 } as const;

export function groundOf(farm: Farm, where: Where = 'yard'): Ground {
  if (where === 'yard') return { bounds: YARD_BOUNDS, obstacles: [pondShape(farm)] };
  return { bounds: where === 'barn' ? BARN_BOUNDS : CENTRE_BOUNDS, obstacles: [] };
}

function free(ground: Ground, p: YardPoint): boolean {
  return ground.obstacles.every((e) => inside(e, p) >= 1);
}

function clamp(ground: Ground, p: YardPoint): YardPoint {
  const { left, right, top, bottom } = ground.bounds;
  return {
    x: Math.min(Math.max(p.x, left), right),
    y: Math.min(Math.max(p.y, top), bottom),
  };
}

function asGround(where: Farm | Ground): Ground {
  return 'bounds' in where ? where : groundOf(where);
}

/** Where the cat is at `now`. It stops at the edges and slides round the pond. */
export function yardAt(on: Farm | Ground, walk: YardWalk, now: number): YardPoint {
  const ground = asGround(on);
  let at = clamp(ground, walk.from);
  if (!walk.dx && !walk.dy) return at;
  const speed = walk.run ? YARD_RUN_SPEED : YARD_SPEED;
  const scale = walk.dx && walk.dy ? Math.SQRT1_2 : 1;
  const elapsed = Math.max(0, now - walk.since);
  const steps = Math.ceil(elapsed / STEP_MS);
  for (let i = 0; i < steps; i += 1) {
    const ms = Math.min(STEP_MS, elapsed - i * STEP_MS);
    const d = (speed * scale * ms) / 1000;
    const before = at;
    const across = clamp(ground, { x: at.x + walk.dx * d, y: at.y });
    if (free(ground, across)) at = across;
    const down = clamp(ground, { x: at.x, y: at.y + walk.dy * d });
    if (free(ground, down)) at = down;
    if (at.x === before.x && at.y === before.y) break;
  }
  return at;
}

/** The arrows or Shift changed. The cat carries on from where it is. */
export function steerYard(
  on: Farm | Ground,
  walk: YardWalk,
  dx: Heading,
  dy: Heading,
  run: boolean,
  now: number,
): YardWalk {
  if (walk.dx === dx && walk.dy === dy && walk.run === run) return walk;
  return { from: yardAt(on, walk, now), since: now, dx, dy, run };
}

/** True when the cat has walked off along the path to the dock. */
export function atYardExit(point: YardPoint): boolean {
  return point.x >= YARD_BOUNDS.right;
}

export type YardSpot =
  | { readonly kind: 'tree' }
  | { readonly kind: 'pond' }
  | { readonly kind: 'door' }
  | { readonly kind: 'eggs' }
  | { readonly kind: 'bag' }
  | { readonly kind: 'bed'; readonly index: number }
  | { readonly kind: 'box'; readonly index: number }
  | { readonly kind: 'buy-box' }
  | { readonly kind: 'barn' }
  | { readonly kind: 'barn-exit' }
  | { readonly kind: 'farmer' }
  | { readonly kind: 'animal'; readonly id: AnimalId }
  | { readonly kind: 'poo' };

/** Once the breeding centre is open: the bag and the portal, on the path below the door. */
export const YARD_BAG = { x: 262, y: 210 } as const;
export const YARD_PORTAL = { x: 262, y: 300 } as const;
/** In the centre: the portal home, and where the cat steps off it. */
export const CENTRE_PORTAL = { x: 86, y: 296 } as const;
export const CENTRE_ARRIVAL = { x: 150, y: 296 } as const;
/** Where the cat steps off the yard portal on the way home. */
export const YARD_ARRIVAL = { x: 262, y: 262 } as const;

/** The doormat inside the barn: the way out, and where the cat comes in. */
export const BARN_DOOR = { x: 52, y: 300 } as const;
/** Where the cat stands in the yard in front of the barn. */
export const BARN_FRONT = { x: 468, y: 204 } as const;

/** Where a tap on the farmer walks the cat: beside them, so they stay in sight. */
export const FARMER_STAND = { x: 532, y: 262 } as const;

/** True with the cat's feet on a portal. The barn has none. */
export function onPortal(point: YardPoint, where: Where): boolean {
  if (where === 'barn') return false;
  const portal = where === 'yard' ? YARD_PORTAL : CENTRE_PORTAL;
  return inside({ cx: portal.x, cy: portal.y, rx: 24, ry: 12 }, point) < 1;
}

/** Where breeding box `index` stands in the centre: the middle of its front, on the ground. */
export function boxSlot(index: number): YardPoint {
  return { x: 66 + index * 72, y: 200 };
}

/** A spot, where the cat stands to use it and how far from there it can reach. */
export interface PlacedSpot {
  readonly spot: YardSpot;
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
}

/** The middle of each garden bed's soil, in the drawing. */
export function bedCentre(index: number): YardPoint {
  const column = index % 4;
  const row = Math.floor(index / 4);
  return { x: 300.8 + 83.2 * (column + 0.5), y: 213 + 56 * row };
}

/** Where each egg lies on the barn floor. */
export function eggAt(index: number): YardPoint {
  return { x: 424 + (index % EGGS_SHOWN) * 15, y: 170 - (index % 2) * 4 };
}

/** The things in the breeding centre: each box, and the next slot to buy. */
export function centreSpots(farm: Farm): PlacedSpot[] {
  const spots: PlacedSpot[] = farm.boxes.map((_, index) => ({
    spot: { kind: 'box', index },
    ...boxSlot(index),
    y: boxSlot(index).y + 16,
    rx: 36,
    ry: 26,
  }));
  if (farm.boxes.length < MAX_BOXES) {
    const slot = boxSlot(farm.boxes.length);
    spots.push({ spot: { kind: 'buy-box' }, x: slot.x, y: slot.y + 16, rx: 36, ry: 26 });
  }
  return spots;
}

/** The things in the barn: the mat, the farmer, the animals at home and any poo. */
export function barnSpots(farm: Farm): PlacedSpot[] {
  const spots: PlacedSpot[] = [
    { spot: { kind: 'barn-exit' }, ...BARN_DOOR, rx: 36, ry: 24 },
    // In front of the farmer, and where a tap on them leaves the cat.
    { spot: { kind: 'farmer' }, x: 488, y: 228, rx: 36, ry: 24 },
    { spot: { kind: 'farmer' }, ...FARMER_STAND, rx: 36, ry: 24 },
  ];
  for (const id of farm.animals)
    spots.push({ spot: { kind: 'animal', id }, ...animalHome[id], rx: 40, ry: 26 });
  if (farm.poo) spots.push({ spot: { kind: 'poo' }, x: 335, y: 290, rx: 30, ry: 18 });
  return spots;
}

/** The things in the yard. `open` adds the bag once the breeding centre is open. */
export function yardSpots(farm: Farm, open = false): PlacedSpot[] {
  const spots: PlacedSpot[] = [];
  if (open) spots.push({ spot: { kind: 'bag' }, x: YARD_BAG.x, y: YARD_BAG.y + 4, rx: 30, ry: 22 });
  if (farm.owned.includes('tree'))
    spots.push({ spot: { kind: 'tree' }, x: 62, y: 206, rx: 62, ry: 30 });
  const pond = pondShape(farm);
  spots.push({
    spot: { kind: 'pond' },
    x: pond.cx,
    y: pond.cy,
    rx: pond.rx + 28,
    ry: pond.ry + 18,
  });
  spots.push({ spot: { kind: 'door' }, x: YARD_DOOR.x, y: YARD_DOOR.y, rx: 38, ry: 30 });
  // In front of the barn: eggs lying there come first, and otherwise the way in.
  const enter = farm.owned.includes('barn') && !farm.laid;
  if (enter || farm.chickens)
    spots.push({ spot: { kind: enter ? 'barn' : 'eggs' }, x: 468, y: 202, rx: 72, ry: 16 });
  farm.plots.forEach((_, index) => {
    const centre = bedCentre(index);
    spots.push({ spot: { kind: 'bed', index }, x: centre.x, y: centre.y + 19, rx: 42, ry: 28 });
  });
  return spots;
}

/** The spot the cat can use from `point`: the nearest one in reach, or null. */
export function spotAt(
  farm: Farm,
  point: YardPoint,
  where: Where = 'yard',
  open = false,
): YardSpot | null {
  let best: PlacedSpot | null = null;
  let bestScore = 1;
  const spots =
    where === 'yard'
      ? yardSpots(farm, open)
      : where === 'barn'
        ? barnSpots(farm)
        : centreSpots(farm);
  for (const placed of spots) {
    const score = inside({ cx: placed.x, cy: placed.y, rx: placed.rx, ry: placed.ry }, point);
    if (score < bestScore) {
      best = placed;
      bestScore = score;
    }
  }
  return best?.spot ?? null;
}
