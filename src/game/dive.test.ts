import { expect, it } from 'vitest';
import {
  buoy,
  cargo,
  cook,
  diveAt,
  saveDive,
  sellHaul,
  sites,
  startDive,
  swimTo,
  travelMs,
} from './dive';
import { sleep } from './farm';
import { buyHouse, initialState, improve } from './rules';
import { fromSave, toSave } from './save';

const house = buyHouse({ ...initialState(), coins: 4 });
const home = improve({ ...house, coins: 24 }, 'suit');
const beginning = startDive(home, 0)!;

it('unlocks one trip per day and extends air and storage with dock upgrades', () => {
  expect(startDive(initialState(), 0)).toBeNull();
  expect(startDive(house, 0)).toBeNull();
  expect(beginning).toMatchObject({ until: 17000, capacity: 3 });
  expect(startDive({ ...home, hasRod: true, hasStall: true }, 0)).toMatchObject({
    until: 23000,
    capacity: 4,
  });
  const spent = { ...home, farm: { ...home.farm, sales: 1, haul: [] } };
  expect(startDive(spent, 0)).toBeNull();
  expect(startDive({ ...spent, farm: sleep(spent.farm, () => 0) }, 0)).toEqual(beginning);
});

it('reaches the boat on the last breath even on a late frame, otherwise rescues one item', () => {
  const kelp = diveAt(swimTo(beginning, 0, 0), 3000);
  const shells = diveAt(swimTo(kelp, 2, 3000), 6000);
  expect(cargo(shells)).toEqual(['kelp', 'scallop']);
  expect(fromSave(toSave(saveDive(home, shells)))?.farm.haul).toEqual(['kelp']);
  const last = beginning.until - travelMs(sites[2], buoy);
  const returns = swimTo(shells, 'boat', last);
  expect(diveAt(returns, 20000)).toEqual(diveAt(diveAt(returns, last + 500), 17000));
  expect(diveAt(returns, 20000).result).toBe('safe');
  const rescued = diveAt(swimTo(shells, 'boat', last + 1), 20000);
  expect(rescued.result).toBe('rescued');
  expect(cargo(rescued)).toEqual(['kelp']);
  expect(cargo(diveAt(swimTo(beginning, 4, 16000), 25000))).toEqual([]);
});

it('changes course without collecting abandoned sites and respects bag capacity', () => {
  const leg = swimTo(beginning, 0, 0);
  const d = diveAt(swimTo(leg, 2, 600), 4000);
  expect(d.picked).toEqual([2]);
  expect(swimTo(d, 2, 4100)).toBe(d);
  const full = { ...d, picked: [0, 1, 2] };
  expect(swimTo(full, 4, 5000)).toBe(full);
});

it('migrates v6, saves ingredients and pays for each dish just once', () => {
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
  expect(cook(returned, 0)).toBe(returned);
  const sold = sellHaul(returned);
  expect(sold.coins).toBe(3);
  expect(sellHaul(sold)).toBe(sold);
  const ready = improve({ ...returned, coins: 36 }, 'restaurant');
  expect(sellHaul(ready)).toBe(ready);
  const served = cook(ready, 0);
  expect(served.coins).toBe(5);
  expect(served.farm.haul).toEqual(['prawn']);
  expect(cook(served, 0)).toBe(served);
  expect(cook(served, 3).coins).toBe(6);
  expect(cook({ ...ready, farm: { ...ready.farm, remainingMs: 100 } }, 0)).toMatchObject({
    coins: 0,
  });
});
