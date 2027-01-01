import { expect, it } from 'vitest';
import {
  buoy,
  scoop,
  steerDive,
  approachSite,
  cargo,
  diveAt,
  saveDive,
  sellHaul,
  startDive,
  swimTo,
  sprint,
  travelMs,
} from './dive';
import { sleep } from './farm';
import { buyHouse, initialState, improve } from './rules';
import { fromSave, toSave } from './save';

const house = buyHouse({ ...initialState(), coins: 4 });
const home = improve({ ...house, coins: 24 }, 'suit');
const beginning = startDive(home, 0)!;

it('unlocks one trip per day and adds air and a sprint with dock upgrades', () => {
  expect(startDive(initialState(), 0)).toBeNull();
  expect(startDive(house, 0)).toBeNull();
  expect(beginning).toMatchObject({ until: 17000, capacity: 6, sprints: 1 });
  expect(startDive({ ...home, hasRod: true, hasStall: true }, 0)).toMatchObject({
    until: 23000,
    capacity: 6,
    sprints: 2,
  });
  const spent = { ...home, farm: { ...home.farm, sales: 1, haul: [] } };
  expect(startDive(spent, 0)).toBeNull();
  expect(startDive({ ...spent, farm: sleep(spent.farm, () => 0) }, 0)).toEqual(beginning);
});

it('pays for the sea urchin only on safe return and keeps it out of dinner', () => {
  const net = scoop(swimTo(beginning, 6, 0), 5000);
  expect(net.picked).toEqual([6]);
  const reload = fromSave(toSave(saveDive(home, net)))!;
  expect(reload.coins).toBe(home.coins);
  expect(startDive(reload, 0)).toBeNull();
  expect(saveDive(home, diveAt(net, 18000)).coins).toBe(home.coins);
  const safe = saveDive(home, diveAt(swimTo(net, 'boat', 5000), 18000));
  expect(safe.farm.haul).toEqual([]);
  expect(fromSave(toSave(safe))?.coins).toBe(home.coins + 2);
});
it('reaches the boat on the last breath even on a late frame, otherwise loses everything', () => {
  const leg = swimTo(beginning, 0, 0);
  expect(scoop(leg, 500).picked).toEqual([]);
  expect(diveAt(leg, 3000).picked).toEqual([]);
  const kelp = scoop(leg, 3000);
  expect(scoop(kelp, 3001).picked).toEqual([0]);
  const shells = scoop(swimTo(kelp, 2, 3000), 6000);
  expect(cargo(shells)).toEqual(['kelp', 'scallop']);
  expect(fromSave(toSave(saveDive(home, shells)))?.farm.haul).toEqual([]);
  const last = beginning.until - travelMs(approachSite(2), buoy);
  const returns = swimTo(shells, 'boat', last);
  expect(diveAt(returns, 20000)).toEqual(diveAt(diveAt(returns, last + 500), 17000));
  expect(diveAt(returns, 20000).result).toBe('safe');
  const rescued = diveAt(swimTo(shells, 'boat', last + 1), 20000);
  expect(rescued.result).toBe('rescued');
  expect(cargo(rescued)).toEqual([]);
  expect(cargo(diveAt(swimTo(beginning, 4, 16000), 25000))).toEqual([]);
});

it('changes course without collecting abandoned sites and respects bag capacity', () => {
  const leg = swimTo(beginning, 0, 0);
  const d = scoop(swimTo(leg, 2, 600), 4000);
  expect(d.picked).toEqual([2]);
  expect(swimTo(d, 2, 4100)).toBe(d);
  const full = { ...d, picked: [0, 1, 2], capacity: 3 };
  expect(swimTo(full, 4, 5000)).toBe(full);
});

it('migrates v6, sells a haul once or saves it for another dinner', () => {
  const save = toSave(home);
  const old = {
    ...save,
    v: 6,
    farm: { ...save.farm, plots: Array(8).fill(null), haul: undefined },
  };
  expect(fromSave(old)).toEqual({
    ...house,
    farm: {
      ...house.farm,
      plots: old.farm.plots,
      owned: ['barn', 'tree'],
      apples: 3,
      chickens: 2,
      layIn: [1, 2],
    },
  });
  for (const haul of [['eel'], ['kelp', 'kelp', 'kelp'], false])
    expect(fromSave({ ...save, farm: { ...save.farm, haul } })).toBeNull();
  const returned = fromSave({
    ...save,
    farm: { ...save.farm, remainingMs: 0, sales: 1, haul: ['kelp', 'scallop', 'prawn'] },
  })!;
  const sold = sellHaul(returned);
  expect(sold.coins).toBe(3);
  expect(sellHaul(sold)).toBe(sold);
  const ready = improve({ ...returned, coins: 36 }, 'restaurant');
  expect(sellHaul(ready)).toBe(ready);
  const morning = sleep(ready.farm, () => 0);
  expect(morning.fridge).toEqual(['kelp', 'scallop', 'prawn']);
  expect(startDive({ ...ready, farm: morning }, 0)).toEqual(beginning);
  expect(sleep({ ...morning, remainingMs: 0, haul: ['kelp'] }, () => 0).fridge).toEqual([
    'kelp',
    'scallop',
    'prawn',
    'kelp',
  ]);
});
it('can spend a kick on the return to save a haul without jumping', () => {
  const d = scoop(swimTo(beginning, 4, 0), 6000);
  const back = swimTo(d, 'boat', 14000);
  expect(diveAt(back, 18000).result).toBe('rescued');
  const fast = sprint(back, 14500);
  expect(fast.position).toEqual(diveAt(back, 14500).position);
  expect(sprint(fast, 14600)).toEqual(diveAt(fast, 14600));
  expect(saveDive(home, diveAt(fast, 18000)).farm.haul).toEqual(['prawn']);
});
it('allows a six-item haul and one sprint per leg even with two charges', () => {
  const d = startDive({ ...home, hasRod: true, hasStall: true }, 0)!;
  let now = 0;
  let diver = d;
  for (const target of [0, 4, 2, 5, 3, 1, 'boat'] as const) {
    diver = swimTo(diver, target, now);
    if (diver.sprints) {
      diver = sprint(diver, now);
      expect(sprint(diver, now)).toEqual(diver);
      expect(swimTo(diver, target, now)).toEqual(diver);
    }
    now = diver.swim!.end;
    diver = scoop(diver, now);
  }
  expect(diver.result).toBe('safe');
  expect(fromSave(toSave(saveDive(home, diver)))?.farm.haul).toHaveLength(6);
});
it('steers diagonally at swimming speed, turns without jumping and stops at the reef edges', () => {
  const moving = steerDive(beginning, 1, 1, 0);
  const at = diveAt(moving, 1500).position;
  expect(Math.hypot(at.x - buoy.x, at.y - buoy.y)).toBeCloseTo(100);
  const turned = steerDive(moving, -1, 0, 1500);
  expect(turned.position).toEqual(at);
  const stopped = steerDive(turned, 0, 0, 1800);
  expect(diveAt(stopped, 3000).position.x).toBeCloseTo(at.x - 20);
  const fast = sprint(steerDive(stopped, -1, 0, 3000), 3000);
  expect(diveAt(fast, 5250).position.x).toBeCloseTo(at.x - 20 - 4250 / 15);
  expect(diveAt(fast, 12000).position.x).toBe(18);
});
it('keeps the remaining sprint when turning back to the boat', () => {
  const moving = steerDive(beginning, 0, 1, 0);
  const back = swimTo(sprint(moving, 3000), 'boat', 3100);
  expect(back.swim!.end).toBe(4700);
  expect(diveAt(back, 3900).position.y).toBeCloseTo(buoy.y + 1600 / 15);
  expect(diveAt(back, 4700).result).toBe('safe');
});
