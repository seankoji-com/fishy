import { describe, it, expect } from 'vitest';
import { initialState, serve, PLACE_X } from './rules';
import { newFarm, sleep, tend, serveDish, validFarm, HOUSE_GOAL } from './farm';
import { toSave, fromSave } from './save';

describe('Farm days', () => {
  it('keeps a seed in its bed until it grows, and requires a sale to sleep', () => {
    const planted = tend(tend(newFarm(), 0, 'carrot'), 1, 'melon');
    expect(sleep(planted)).toBe(planted);
    expect(tend(planted, 0, 'melon')).toBe(planted);
    expect(tend(planted, 3, 'melon')).toBe(planted);
    const morning = sleep(serveDish(planted));
    expect(morning.day).toBe(2);
    expect(morning.sales).toBe(0);
    expect(tend(morning, 1, 'carrot')).toBe(morning);
    const ripe = sleep(serveDish(morning));
    expect(ripe.plots.map((p) => p?.nights)).toEqual([0, 0, undefined]);
    const picked = tend(tend(ripe, 0, 'melon'), 1, 'carrot');
    expect(picked).toMatchObject({
      carrots: 1,
      melons: 1,
      harvested: 2,
      plots: [null, null, null],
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
          leavesAt: 60000,
        })),
      },
    };
    expect(serve(waiting, 3, 0)).toBe(waiting);
    const closed = { ...waiting, farm: { ...waiting.farm, sales: 6 } };
    expect(serve(closed, 1, 0)).toBe(closed);
    const first = serve(waiting, 1, 0);
    expect(first.coins).toBe(5);
    expect(first.farm).toMatchObject({ carrots: 1, melons: 0, sales: 1 });
    const second = serve(first, 2, 1);
    expect(second.coins).toBe(8);
    expect(second.farm).toMatchObject({ carrots: 0, melons: 0, sales: 2 });
  });
  it('unlocks a fourth bed only once and keeps the crop across reloads', () => {
    let f = newFarm();
    for (let i = 0; i < HOUSE_GOAL + 1; i++) {
      f = tend(sleep(serveDish(tend(f, 0, 'carrot'))), 0, 'carrot');
      expect(f.plots).toHaveLength(i + 1 >= HOUSE_GOAL ? 4 : 3);
    }
    const farm = tend(f, 3, 'melon');
    const save = toSave({ ...initialState(), farm });
    expect(fromSave(save)?.farm).toEqual(farm);
    expect(fromSave({ ...save, farm: { ...farm, melons: -1 } })).toBeNull();
    expect(validFarm({ ...newFarm(), plots: [null, null, { crop: 'melon', nights: 3 }] })).toBe(
      false,
    );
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
