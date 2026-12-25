import { describe, expect, it } from 'vitest';
import {
  ANIMAL_IDS,
  ARRIVAL_MS,
  MAX_POO,
  animalAt,
  animalHome,
  animalLocked,
  animals,
  arrivalAt,
  buyAnimal,
  growingBed,
  pooAt,
  pooAtDawn,
  scoopPoo,
  theAnimal,
  validBarn,
} from './barn';
import { improvements, newFarm, sleep, type Farm, type Plot } from './farm';
import { initialState, type GameState } from './rules';
import { BARN_BOUNDS } from './yard';

const barn: Farm = { ...newFarm(), house: true, owned: ['barn'], upgradeSpend: 10 };
const shopper = (coins: number, farm = barn): GameState => ({ ...initialState(), coins, farm });

describe('buying animals', () => {
  it('sells six animals at their prices', () => {
    expect(ANIMAL_IDS.map((id) => [animals[id].name, animals[id].cost])).toEqual([
      ['Pink Blob', 8],
      ['Pig', 10],
      ['Penguin', 12],
      ['Lobster', 14],
      ['Grumpy', 16],
      ['Gem Turtle', 20],
    ]);
  });

  it('takes the price of an exact balance, keeps the animal and counts what was spent', () => {
    for (const id of ANIMAL_IDS) {
      const bought = buyAnimal(shopper(animals[id].cost), id);
      expect(bought.coins).toBe(0);
      expect(bought.farm.animals).toEqual([id]);
      expect(bought.farm.upgradeSpend).toBe(10 + animals[id].cost);
      expect(validBarn(bought.farm)).toBe(true);
    }
  });

  it('refuses without the barn, without the coins or twice', () => {
    const noBarn = shopper(100, newFarm());
    expect(animalLocked(noBarn.farm, 'pig')).toBe('Buy the barn first');
    expect(buyAnimal(noBarn, 'pig')).toBe(noBarn);
    const poor = shopper(animals.pig.cost - 1);
    expect(animalLocked(poor.farm, 'pig')).toBe('');
    expect(buyAnimal(poor, 'pig')).toBe(poor);
    const owner = shopper(100, { ...barn, animals: ['pig'] });
    expect(animalLocked(owner.farm, 'pig')).toBe('Owned');
    expect(buyAnimal(owner, 'pig')).toBe(owner);
  });
});

const bed = (nights: number): Plot => ({ crop: 'banana', nights });

describe('poo', () => {
  const grumpy: Farm = { ...barn, animals: ['grump'] };
  const night = (farm: Farm) => sleep({ ...farm, remainingMs: 0 }, () => 0);

  it('gets one more each night from the grump, up to the most', () => {
    let farm = grumpy;
    for (const poo of [1, 2, MAX_POO, MAX_POO]) {
      farm = night(farm);
      expect(farm.poo).toBe(poo);
    }
    expect(pooAtDawn(farm)).toBe(MAX_POO);
  });

  it('never appears without the grump', () => {
    const others: Farm = { ...barn, animals: ['blob', 'pig', 'penguin', 'lobster', 'turtle'] };
    expect(pooAtDawn(others)).toBe(0);
    expect(night(others).poo).toBe(0);
  });

  it('brings the longest growing bed a night sooner', () => {
    const farm: Farm = { ...grumpy, poo: 2, plots: [null, bed(1), bed(4), bed(0)] };
    expect(growingBed(farm)).toBe(2);
    const scooped = scoopPoo(farm);
    expect(scooped.poo).toBe(1);
    expect(scooped.plots).toEqual([null, bed(1), bed(3), bed(0)]);
  });

  it('takes the first bed on a tie', () => {
    const farm: Farm = { ...grumpy, poo: 1, plots: [bed(1), bed(3), bed(3)] };
    expect(growingBed(farm)).toBe(1);
    expect(scoopPoo(farm).plots).toEqual([bed(1), bed(2), bed(3)]);
  });

  it('stays with nothing growing, and there is nothing to scoop from a clean floor', () => {
    for (const plots of [[], [null, bed(0)]]) {
      const farm: Farm = { ...grumpy, poo: 1, plots };
      expect(growingBed(farm)).toBeNull();
      expect(scoopPoo(farm)).toBe(farm);
    }
    const clean: Farm = { ...grumpy, plots: [bed(2)] };
    expect(scoopPoo(clean)).toBe(clean);
  });
});

describe('where the animals are', () => {
  const times = Array.from({ length: 700 }, (_, i) => i * 97);

  it('potters along the ground near home, the same way for the same time', () => {
    for (const id of ANIMAL_IDS)
      for (const calm of [false, true]) {
        const home = animalHome[id];
        const seen = new Set<boolean>();
        let last = animalAt(id, 0, calm);
        for (const ms of times) {
          const at = animalAt(id, ms, calm);
          expect(at).toEqual(animalAt(id, ms, calm));
          expect(at.y).toBe(home.y);
          expect(Math.abs(at.x - home.x)).toBeLessThanOrEqual(14);
          // Slowly: under a unit between readings a tenth of a second apart.
          expect(Math.abs(at.x - last.x)).toBeLessThan(1);
          seen.add(at.walking);
          last = at;
        }
        expect(seen).toEqual(new Set([true, false]));
      }
  });

  it('keeps every home and poo on the barn floor', () => {
    for (const { x, y } of [...Object.values(animalHome), pooAt(0), pooAt(1), pooAt(2)]) {
      expect(x).toBeGreaterThanOrEqual(BARN_BOUNDS.left);
      expect(x).toBeLessThanOrEqual(BARN_BOUNDS.right);
      expect(y).toBeGreaterThanOrEqual(BARN_BOUNDS.top);
      expect(y).toBeLessThanOrEqual(BARN_BOUNDS.bottom);
    }
  });

  it('walks a new animal from the car to its home', () => {
    for (const id of ANIMAL_IDS)
      for (const calm of [false, true]) {
        expect(arrivalAt(id, 0, calm, 0)).toEqual({ x: 540, y: 212, facing: -1, walking: true });
        const end = arrivalAt(id, ARRIVAL_MS - 1, calm, ARRIVAL_MS - 1);
        expect(Math.abs((end?.x ?? 0) - animalHome[id].x)).toBeLessThanOrEqual(15);
        expect(end?.y).toBeCloseTo(animalHome[id].y, 0);
        expect(arrivalAt(id, ARRIVAL_MS, calm, ARRIVAL_MS)).toBeNull();
      }
  });

  it('ends the walk where the pottering is, with no jump', () => {
    const FRAME = 16;
    for (const id of ANIMAL_IDS)
      for (const calm of [false, true])
        for (let bought = 0; bought < 34_000; bought += 137) {
          const last = arrivalAt(id, ARRIVAL_MS - FRAME, calm, bought + ARRIVAL_MS - FRAME);
          const next = animalAt(id, bought + ARRIVAL_MS, calm);
          const home = animalHome[id];
          const step = (Math.hypot(540 - home.x, 212 - home.y) + 14) * (FRAME / ARRIVAL_MS);
          expect(Math.hypot(next.x - last!.x, next.y - last!.y)).toBeLessThanOrEqual(step + 0.1);
        }
  });
});

describe('what the animals are called', () => {
  it('puts no "the" in front of Grumpy', () => {
    expect(theAnimal('grump')).toBe('Grumpy');
    expect(theAnimal('pig')).toBe('the Pig');
  });

  it('says in the shop that the barn takes animals', () => {
    expect(improvements.barn.detail).toMatch(/animals/);
  });
});
