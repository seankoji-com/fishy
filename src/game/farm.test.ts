import { reef } from './reef';
import { describe, it, expect } from 'vitest';
import { initialState, serve, PLACE_X, buyHouse, improve, tend } from './rules';
import { nightsToHarvest, newFarm, sleep, serveDish, validFarm, upgrade } from './farm';
import { toSave, fromSave } from './save';

describe('Farm days', () => {
  it('counts rainy nights in the harvest forecast', () => {
    expect(nightsToHarvest(1, 5)).toBe(4);
    expect(nightsToHarvest(3, 2)).toBe(1);
    expect(nightsToHarvest(3, 0)).toBe(0);
  });
  it('keeps a seed in its bed until it grows, and requires a sale to sleep', () => {
    const house = buyHouse({ ...initialState(), coins: 100 });
    const garden = improve(
      improve(improve(improve(house, 'garden'), 'garden'), 'suit'),
      'restaurant',
    );
    const planted = tend(tend(garden, 0, 'carrot'), 1, 'melon').farm;
    expect(sleep(planted, () => 0)).toBe(planted);
    expect(tend({ ...garden, farm: planted }, 0, 'melon').farm).toBe(planted);
    expect(tend({ ...garden, farm: planted }, 8, 'melon').farm).toBe(planted);
    const morning = sleep(serveDish(planted), () => 0);
    expect(morning.day).toBe(2);
    expect(morning.sales).toBe(0);
    expect(tend({ ...garden, farm: morning }, 1, 'carrot').farm).toBe(morning);
    const ripe = sleep(serveDish(morning), () => 0);
    expect(ripe.plots.map((p) => p?.nights)).toEqual([0, 0, ...Array(6).fill(undefined)]);
    const picked = tend(tend({ ...garden, farm: ripe }, 0, 'melon'), 1, 'carrot').farm;
    expect(picked).toMatchObject({
      carrots: 1,
      melons: 1,
      harvested: 2,
      plots: Array(8).fill(null),
    });
  });
  it('a cow buys fish with one side, and no produce is lost on a failed sale', () => {
    const state = initialState();
    const waiting = {
      ...state,
      x: PLACE_X.stall,
      basket: { minnow: 2, buttonfish: 0 },
      farm: { ...newFarm(), harvested: 2, melons: 1, carrots: 1 },
      crowd: {
        ...state.crowd,
        queue: [1, 2].map((id) => ({
          id,
          order: 'minnow' as const,
          look: 3,
          readyAt: 0,
        })),
      },
    };
    expect(serve(waiting, 3, 0)).toBe(waiting);
    const closed = { ...waiting, farm: { ...waiting.farm, remainingMs: 0 } };
    expect(serve(closed, 1, 0)).toBe(closed);
    const first = serve(waiting, 1, 0);
    expect(first.coins).toBe(6);
    expect(first.farm).toMatchObject({ carrots: 1, melons: 0, sales: 1 });
    const second = serve(first, 2, 1);
    expect(second.coins).toBe(10);
    expect(second.farm).toMatchObject({ carrots: 0, melons: 0, sales: 2 });
  });
  it('saves the second paid row and rejects malformed crops', () => {
    const cottage = newFarm();
    const start = initialState();
    expect(tend(start, 0, 'melon')).toBe(start);
    expect(upgrade(cottage, 3)).toBe(cottage);
    const f = upgrade(cottage, 4);
    expect(f.plots).toHaveLength(0);
    expect(upgrade(f, 4)).toBe(f);
    const farm = tend(
      improve(improve({ ...start, coins: 20, farm: f }, 'garden'), 'garden'),
      7,
      'melon',
    ).farm;
    const save = toSave({ ...initialState(), farm });
    expect(fromSave(save)?.farm).toEqual(farm);
    expect(fromSave({ ...save, farm: { ...farm, melons: -1 } })).toBeNull();
    expect(validFarm({ ...newFarm(), plots: [null, null, { crop: 'melon', nights: 3 }] })).toBe(
      false,
    );
  });
  it('keeps planted crops, stock and existing house upgrades from v4', () => {
    const old = {
      day: 3,
      sales: 2,
      carrots: 1,
      melons: 0,
      harvested: 1,
      plots: [null, { crop: 'melon', nights: 1 }, null],
    };
    const loaded = fromSave({ ...toSave(initialState()), v: 4, farm: old });
    expect(loaded?.farm.plots).toHaveLength(8);
    expect(loaded?.farm.plots[1]).toEqual(old.plots[1]);
    expect(loaded?.farm.carrots).toBe(1);
  });
  it('keeps even unused v4 beds without crediting a house purchase', () => {
    const before = initialState();
    const restored = fromSave({
      ...toSave(before),
      v: 4,
      farm: { day: 1, sales: 0, carrots: 0, melons: 0, harvested: 0, plots: [null, null, null] },
    });
    expect(restored?.farm.plots).toHaveLength(8);
    expect(restored && reef(restored)).toEqual(reef(before));
  });
  it('restores a v5 Queen and rejects duplicate or unknown pets', () => {
    const old = {
      ...toSave(initialState()),
      v: 5,
      farm: { ...upgrade(newFarm(), 4), plots: Array(8).fill(null), pets: undefined, queen: true },
    };
    expect(fromSave(old)?.farm.pets).toEqual(['queen']);
    expect(fromSave({ ...old, farm: { ...old.farm, queen: false } })?.farm.pets).toEqual([]);
    for (const pets of [['moon', 'moon'], ['eel']])
      expect(validFarm({ ...old.farm, pets })).toBe(false);
  });
  it('keeps a carried catch when migrating version 3', () => {
    const carried = { fish: 'minnow' as const, sizeCm: 8 };
    const v3 = {
      ...toSave(initialState()),
      farm: undefined,
      v: 3,
      carrying: carried,
      caught: { minnow: 1, buttonfish: 0 },
    };
    expect(fromSave(v3)).toMatchObject({ carrying: carried, farm: newFarm() });
  });
});
