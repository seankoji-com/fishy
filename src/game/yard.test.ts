import { describe, expect, it } from 'vitest';
import { ANIMAL_IDS, MAX_POO, animalHome, pooAt } from './barn';
import { newFarm, type Farm } from './farm';
import {
  BARN_BOUNDS,
  BARN_DOOR,
  BARN_FRONT,
  FARMER_STAND,
  barnSpots,
  groundOf,
  onPortal,
  type YardPoint,
  YARD_BOUNDS,
  YARD_DOOR,
  YARD_ENTRY,
  YARD_RUN_SPEED,
  YARD_SPEED,
  atYardExit,
  bedCentre,
  pondShape,
  spotAt,
  standAt,
  steerYard,
  yardAt,
  yardSpots,
} from './yard';

const home: Farm = {
  ...newFarm(),
  house: true,
  owned: ['tree', 'barn', 'pond', 'largePond'],
  chickens: 2,
  layIn: [1, 2],
  plots: Array(8).fill(null),
};

describe('walking round the yard', () => {
  it('walks at a steady pace, runs twice as fast and works out the same at any frame rate', () => {
    const start = standAt(YARD_ENTRY, 1000);
    const left = steerYard(home, start, -1, 0, false, 1000);
    expect(yardAt(home, left, 2000).x).toBeCloseTo(YARD_ENTRY.x - YARD_SPEED);
    expect(yardAt(home, left, 2000).y).toBe(YARD_ENTRY.y);
    const running = steerYard(home, start, -1, 0, true, 1000);
    expect(yardAt(home, running, 1500).x).toBeCloseTo(YARD_ENTRY.x - YARD_RUN_SPEED / 2);
    // Reading the clock often, re-steering the same way each frame, ends in the same place.
    let often = left;
    for (let now = 1000; now <= 2000; now += 16) often = steerYard(home, often, -1, 0, false, now);
    expect(yardAt(home, often, 2000).x).toBeCloseTo(yardAt(home, left, 2000).x, 5);
    // A clock that reads early does not walk the cat backwards.
    expect(yardAt(home, left, 0)).toEqual(YARD_ENTRY);
  });

  it('a diagonal goes no faster than a straight walk', () => {
    const start = standAt({ x: 400, y: 260 }, 0);
    const diagonal = steerYard(home, start, -1, -1, false, 0);
    const at = yardAt(home, diagonal, 200);
    expect(Math.hypot(400 - at.x, 260 - at.y)).toBeCloseTo((YARD_SPEED * 200) / 1000, 0);
  });

  it('stops at the fence and the bottom and walks round the pond, not across it', () => {
    const up = steerYard(home, standAt({ x: 400, y: 260 }), 0, -1, false, 0);
    expect(yardAt(home, up, 10_000).y).toBe(YARD_BOUNDS.top);
    const down = steerYard(home, standAt({ x: 400, y: 260 }), 0, 1, false, 0);
    expect(yardAt(home, down, 10_000).y).toBe(YARD_BOUNDS.bottom);
    const pond = pondShape(home);
    const west = steerYard(home, standAt({ x: 300, y: pond.cy }), -1, 0, false, 0);
    const stopped = yardAt(home, west, 10_000);
    expect(stopped.x).toBeGreaterThan(pond.cx + pond.rx - 2);
    // Heading up and left slides along the bank instead of sticking.
    const slide = steerYard(home, standAt({ x: 300, y: pond.cy }), -1, -1, false, 0);
    expect(yardAt(home, slide, 10_000)).toEqual({ x: YARD_BOUNDS.left, y: YARD_BOUNDS.top });
  });

  it('leaves for the dock off the right-hand edge', () => {
    const right = steerYard(home, standAt(YARD_ENTRY), 1, 0, false, 0);
    expect(atYardExit(yardAt(home, right, 100))).toBe(false);
    expect(atYardExit(yardAt(home, right, 1000))).toBe(true);
  });
});

describe('the barn', () => {
  const full: Farm = { ...home, animals: [...ANIMAL_IDS], poo: 1 };
  const inBarn = (farm: Farm, point: YardPoint) => spotAt(farm, point, 'barn');

  it('has its own ground and no portal', () => {
    expect(groundOf(full, 'barn')).toEqual({ bounds: BARN_BOUNDS, obstacles: [] });
    for (let x = BARN_BOUNDS.left; x <= BARN_BOUNDS.right; x += 4)
      for (let y = BARN_BOUNDS.top; y <= BARN_BOUNDS.bottom; y += 4)
        expect(onPortal({ x, y }, 'barn')).toBe(false);
  });

  it('finds the mat, the farmer, each animal and the poo', () => {
    expect(inBarn(full, BARN_DOOR)).toEqual({ kind: 'barn-exit' });
    expect(inBarn(full, { x: 488, y: 220 })).toEqual({ kind: 'farmer' });
    // Beside the farmer and below the car, where a tap on them leaves the cat.
    expect(inBarn(full, FARMER_STAND)).toEqual({ kind: 'farmer' });
    expect(FARMER_STAND).toEqual({ x: 532, y: 262 });
    for (const id of ANIMAL_IDS)
      expect(inBarn(full, animalHome[id])).toEqual({ kind: 'animal', id });
    for (let index = 0; index < MAX_POO; index += 1)
      expect(inBarn(full, pooAt(index))).toEqual({ kind: 'poo' });
    expect(inBarn(full, { x: 580, y: 300 })).toBeNull();
  });

  it('offers no animal that is not at home, and no poo when the floor is clean', () => {
    for (const id of ANIMAL_IDS) expect(inBarn(home, animalHome[id])).toBeNull();
    expect(inBarn(home, pooAt(0))).toBeNull();
    const pigOnly: Farm = { ...home, animals: ['pig'] };
    expect(barnSpots(pigOnly).map((each) => each.spot)).toEqual([
      { kind: 'barn-exit' },
      { kind: 'farmer' },
      { kind: 'farmer' },
      { kind: 'animal', id: 'pig' },
    ]);
  });

  it('every spot can be reached on foot', () => {
    for (const placed of barnSpots(full)) {
      const { left, right, top, bottom } = BARN_BOUNDS;
      let reached = false;
      for (let x = left; x <= right && !reached; x += 4)
        for (let y = top; y <= bottom && !reached; y += 4)
          reached = JSON.stringify(inBarn(full, { x, y })) === JSON.stringify(placed.spot);
      expect(reached, JSON.stringify(placed.spot)).toBe(true);
    }
  });

  it('is entered from the front of the barn unless eggs are lying there', () => {
    expect(spotAt(home, BARN_FRONT)).toEqual({ kind: 'barn' });
    expect(spotAt({ ...home, laid: 2 }, BARN_FRONT)).toEqual({ kind: 'eggs' });
    expect(spotAt({ ...home, chickens: 0, layIn: [] }, BARN_FRONT)).toEqual({ kind: 'barn' });
    expect(spotAt(newFarm(), BARN_FRONT)).toBeNull();
  });
});

describe('things to use in the yard', () => {
  it('finds the spot in reach, and nothing in open grass', () => {
    expect(spotAt(home, YARD_DOOR)).toEqual({ kind: 'door' });
    expect(spotAt(home, { x: 52, y: 210 })).toEqual({ kind: 'tree' });
    // Under the far side of the tree, the pond below is out of reach.
    expect(spotAt(home, { x: 117, y: YARD_BOUNDS.top })).toEqual({ kind: 'tree' });
    const pond = pondShape(home);
    expect(spotAt(home, { x: pond.cx + pond.rx + 10, y: pond.cy })).toEqual({ kind: 'pond' });
    expect(spotAt(home, { x: 470, y: YARD_BOUNDS.top })).toEqual({ kind: 'barn' });
    expect(spotAt({ ...home, laid: 1 }, { x: 470, y: YARD_BOUNDS.top })).toEqual({ kind: 'eggs' });
    for (let index = 0; index < 8; index += 1) {
      const bed = bedCentre(index);
      expect(spotAt(home, { x: bed.x, y: bed.y + 19 })).toEqual({ kind: 'bed', index });
    }
    expect(spotAt(home, { x: 260, y: 320 })).toBeNull();
  });

  it('only offers what the yard has', () => {
    const bare = newFarm();
    expect(yardSpots(bare).map((each) => each.spot.kind)).toEqual(['pond', 'door']);
    expect(spotAt(bare, { x: 52, y: 210 })).not.toEqual({ kind: 'tree' });
    expect(spotAt(bare, { x: 470, y: YARD_BOUNDS.top })).toBeNull();
  });

  it('every spot can be reached on foot', () => {
    const pond = pondShape(home);
    const wet = (x: number, y: number) =>
      ((x - pond.cx) / pond.rx) ** 2 + ((y - pond.cy) / pond.ry) ** 2 < 1;
    for (const placed of yardSpots(home)) {
      const { left, right, top, bottom } = YARD_BOUNDS;
      let reached = false;
      for (let x = left; x <= right && !reached; x += 4)
        for (let y = top; y <= bottom && !reached; y += 4) {
          if (wet(x, y)) continue;
          const spot = spotAt(home, { x, y });
          reached = JSON.stringify(spot) === JSON.stringify(placed.spot);
        }
      expect(reached, JSON.stringify(placed.spot)).toBe(true);
    }
  });
});
