import { describe, expect, it } from 'vitest';
import {
  advanceDinner,
  DINNER_MS,
  dinnerAction,
  dinnerMenu,
  dinnerOptions,
  dinnerQueue,
  dinnerSpend,
  guestPosition,
  kitchen,
  newDinner,
  openingReason,
  reception,
  tableSlots,
  validDinner,
  type DinnerAction,
  type DinnerGame,
} from './dinner';

import type { Farm } from './farm';
import { initialState, type Basket } from './rules';

function night(
  minnow: number,
  supplies: Partial<Farm> = {},
  fish: Partial<Basket> = {},
): DinnerGame {
  const game = initialState();
  const farm = {
    ...game.farm,
    house: true,
    owned: ['suit', 'restaurant'] as const,
    remainingMs: 0,
    fridge: [],
    meals: 0,
    ...supplies,
  };
  return { ...game, farm, basket: { minnow, buttonfish: 0, ...fish }, dinner: newDinner() };
}

function resume(game: DinnerGame) {
  const raw = JSON.parse(JSON.stringify(game.dinner));
  expect(validDinner(raw, game), JSON.stringify(raw)).toBe(true);
  return { ...game, dinner: raw } as DinnerGame;
}

function play(game: DinnerGame, ...actions: DinnerAction[]) {
  for (const action of actions) {
    const next = dinnerAction(game, action);
    expect(next, JSON.stringify(action)).not.toBe(game);
    game = resume(next);
  }
  return game;
}

const open = { kind: 'open' } as const;
const seat = { kind: 'seat', id: 1 } as const;
const takeaway = { kind: 'takeaway', id: 3 } as const;
const order = (id: number) => ({ kind: 'order', id }) as const;
const cook = (id: number) => ({ kind: 'cook', id }) as const;
const deliver = (id: number) => ({ kind: 'deliver', id }) as const;

describe('automatic menu', () => {
  it('requires ownership, night and enough separate servings, ignoring today’s haul', () => {
    expect(openingReason({ ...initialState(), dinner: newDinner() })).toMatch(/restaurant/);
    expect(openingReason(night(2, { remainingMs: 1 }))).toMatch(/night/);
    const game = night(0, { fridge: ['kelp', 'scallop', 'prawn'], haul: ['kelp'] });
    expect(dinnerMenu(game).map((p) => [p.name, p.price])).toEqual([
      ['Kelp rolls', 5],
      ['Prawn wraps', 4],
      ['Reef stew', 4],
    ]);
    const refused = play(game, open);
    expect(refused.dinner).toMatchObject({
      status: 'closed',
      message: expect.stringContaining('another kelp'),
    });
    expect(refused.farm).toEqual(game.farm);
    expect(refused.coins).toBe(0);
  });

  it('tries other combinations when the first recipe would strand two prawns', () => {
    const game = night(0, { fridge: ['kelp', 'scallop', 'prawn', 'prawn'], day: 2 });
    const seated = play(game, open, seat);
    expect(seated.dinner.guests.map((g) => g.portion.name)).toEqual(['Prawn wraps', 'Reef stew']);
    expect(dinnerMenu(seated)).toEqual([]);
    const end = advanceDinner(
      play(seated, order(1), cook(1), deliver(1), order(2), cook(2)),
      DINNER_MS,
    );
    expect(end.farm).toMatchObject({ earnings: 6, fridge: ['scallop', 'prawn'], meals: 1 });
    expect(game.farm).toMatchObject({ fridge: ['kelp', 'scallop', 'prawn', 'prawn'] });
  });

  it('prices every named dish, keeps rare catches out of ordinary slots and spends only the delivered portion', () => {
    const game = night(2, { storedApples: 1, melons: 1, capsicums: 1, eggs: 1 }, { eel: 1 });
    expect(Object.fromEntries(dinnerMenu(game).map((p) => [p.name, p.price]))).toEqual({
      Pokebol: 20,
      'Sautéed striped zebra eel': 10,
      Salad: 16,
      'Fish and capsicum': 10,
      Sushi: 10,
      Omelette: 3,
    });
    const served = play(game, open, seat, order(1), cook(1), deliver(1));
    expect(served.farm).toMatchObject({
      storedApples: 0,
      melons: 0,
      capsicums: 0,
      eggs: 1,
      earnings: 20,
    });
    expect(served.basket).toEqual({ minnow: 1, buttonfish: 0, eel: 1 });
    expect(dinnerMenu(night(0, {}, { mousefish: 3, parrot: 2, seal: 1 }))).toEqual([]);
    expect(dinnerMenu(night(0, { bananas: 1, cucumbers: 1 }))[0]?.needs).toEqual([
      'banana',
      'cucumber',
    ]);
    expect(dinnerMenu(night(1, { capsicums: 1 }, { buttonfish: 2 }))[0]?.needs).toEqual([
      'minnow',
      'buttonfish',
      'capsicum',
    ]);
  });

  it('protects Nightmare Fish even when breaking it up would give three sushi', () => {
    const special = { buttonfish: 3, seal: 1, mousefish: 1 };
    expect(openingReason(night(0, {}, special))).toMatch(/Only one/);
    const ready = play(night(1, {}, special), open, seat, order(1), cook(1));
    expect(ready.dinner.guests[0]?.portion).toMatchObject({ name: 'Nightmare Fish', price: 100 });
    expect(advanceDinner(ready, DINNER_MS).basket).toEqual({ minnow: 1, ...special });
    const served = play(ready, deliver(1));
    expect(served.basket).toEqual({ minnow: 1, buttonfish: 0, seal: 0, mousefish: 0 });
    expect(served.coins).toBe(100);
    expect(dinnerAction(served, deliver(1))).toBe(served);
  });
});

describe('solo service', () => {
  it('seats the pair, cooks in order taken and distinguishes identical plates through the last millisecond', () => {
    const game = play(night(2), open);
    expect(dinnerQueue(game)).toEqual(['turtle', 'disco']);
    expect(dinnerOptions(game)).toMatchObject([{ ...reception, action: seat }]);
    const seated = play(game, seat);
    expect(seated.dinner.guests.map((g) => [g.look, g.stage])).toEqual([
      ['turtle', 'waiting'],
      ['disco', 'waiting'],
    ]);
    expect(seated.dinner.guests.map((g) => guestPosition(seated.dinner, g))).toEqual([
      { x: 325, y: 282 },
      { x: 415, y: 282 },
    ]);
    const ordered = play(seated, order(2), order(1));
    expect(dinnerOptions(ordered)).toMatchObject([{ ...kitchen, action: cook(2) }]);
    expect(dinnerAction(ordered, cook(1))).toBe(ordered);
    const ready = play(ordered, cook(2));
    expect(dinnerAction(ready, deliver(1))).toBe(ready);
    expect(dinnerAction(ready, cook(1))).toBe(ready);
    const last = play(advanceDinner(ready, DINNER_MS - 1), deliver(2), cook(1));
    expect(last.dinner.guests).toHaveLength(2);
    const end = resume(advanceDinner(last, 1));
    expect(end).toMatchObject({
      coins: 10,
      basket: { minnow: 1 },
      farm: { meals: 1, earnings: 10 },
      dinner: { status: 'closed', completedDay: 1, guests: [], carrying: null },
    });
    expect(dinnerAction(end, deliver(1))).toBe(end);
    expect(openingReason(end)).toMatch(/tomorrow/);
  });

  it('takes a bag order in a full room and pays the extra 20 once at reception', () => {
    const full = play(night(4), open, seat, takeaway);
    expect(dinnerAction(full, { kind: 'seat', id: 4 })).toBe(full);
    const bag = play(full, cook(3));
    expect(dinnerOptions(bag)[0]).toMatchObject({ ...reception, action: deliver(3) });
    const paid = play(bag, deliver(3));
    expect(paid).toMatchObject({
      coins: 30,
      farm: { meals: 1, earnings: 30 },
      basket: { minnow: 3 },
    });
    expect(dinnerAction(paid, deliver(3))).toBe(paid);
    const done = play(
      paid,
      order(1),
      cook(1),
      deliver(1),
      { kind: 'decline', id: 1 },
      order(2),
      cook(2),
      deliver(2),
    );
    expect(done.coins).toBe(50);
    expect(dinnerAction(done, { kind: 'seat', id: 4 })).toBe(done);
    expect(
      play(done, { kind: 'clear', id: 1 }, { kind: 'seat', id: 4 }).dinner.guests,
    ).toHaveLength(1);
  });

  it('adds a coin for sauce, never a second meal, and waits indefinitely for manual closing', () => {
    const meal = play(night(2), open, seat, order(1), cook(1), deliver(1));
    const sauce = play(meal, { kind: 'sauce', id: 1 }, deliver(1));
    expect(sauce.farm).toMatchObject({ meals: 1, earnings: 11 });
    const sold = play(sauce, order(2), cook(2), deliver(2));
    expect(sold.dinner).toMatchObject({
      status: 'soldOut',
      message: expect.stringContaining('Sold out!'),
    });
    expect(sold.coins).toBe(21);
    expect(advanceDinner(sold, DINNER_MS * 2)).toBe(sold);
    const closed = play(sold, { kind: 'close' });
    expect(play(closed, open).dinner.status).toBe('closed');
    const next = { ...closed, farm: { ...closed.farm, day: 2, eggs: 1 } };
    const solo = play(next, open, seat, order(1), cook(1), deliver(1));
    expect(solo.dinner).toMatchObject({ status: 'soldOut', guests: [] });
    expect(solo.farm).toMatchObject({ meals: 3, eggs: 0 });
    expect(solo.coins).toBe(24);
  });
});

const moomoo = { kind: 'hire', who: 'moomoo' } as const;
const squirlez = { kind: 'hire', who: 'squirlez' } as const;
const extra = { kind: 'addTable', at: tableSlots[1]! } as const;

function secondNight(minnows: number) {
  const first = advanceDinner(play(night(minnows), open), DINNER_MS);
  return { ...first, coins: 100, farm: { ...first.farm, day: 2 } };
}

describe('expansion', () => {
  it('unlocks after the first shift, charges once per hire or table and keeps aisles clear', () => {
    const start = { ...night(2), coins: 100 };
    for (const action of [moomoo, squirlez, extra]) expect(dinnerAction(start, action)).toBe(start);
    const game = secondNight(2);
    const poor = { ...game, coins: 2 };
    for (const action of [moomoo, squirlez, extra]) expect(dinnerAction(poor, action)).toBe(poor);
    const hired = play(game, moomoo, squirlez, extra);
    expect(hired.coins).toBe(17);
    expect(dinnerSpend(hired.dinner)).toBe(83);
    for (const action of [moomoo, squirlez, extra]) expect(dinnerAction(hired, action)).toBe(hired);
    for (const at of [extra.at, reception, kitchen, { x: 70, y: 320 }, { x: 230, y: 160 }]) {
      expect(dinnerAction(hired, { kind: 'moveTable', table: 0, at })).toBe(hired);
    }
    const moved = play(hired, { kind: 'moveTable', table: 0, at: tableSlots[2]! });
    expect(moved.coins).toBe(17);
    expect(moved.dinner.tables).toEqual([tableSlots[2], extra.at]);
    const busy = play(moved, open);
    expect(dinnerAction(busy, { kind: 'addTable', at: tableSlots[0]! })).toBe(busy);
    const closed = resume(advanceDinner(busy, DINNER_MS));
    expect(closed.dinner.tables).toEqual(moved.dinner.tables);
    expect(dinnerSpend(closed.dinner)).toBe(83);
  });

  it('lets Moomoo seat and take bag orders while Bloop cooks and delivers', () => {
    const game = play(secondNight(6), extra, moomoo, open);
    const seated = resume(advanceDinner(game, 9000));
    expect(seated.dinner.guests.map((g) => [g.id, g.table, g.stage])).toEqual([
      [1, 0, 'waiting'],
      [2, 0, 'waiting'],
      [3, null, 'ordered'],
      [4, 1, 'waiting'],
    ]);
    expect(dinnerAction(seated, seat)).toBe(seated);
    const served = play(seated, cook(3), deliver(3), order(2), cook(2), deliver(2));
    expect(served.farm).toMatchObject({ meals: 2, earnings: 40 });
    expect(advanceDinner(served, 3000).dinner.guests).toHaveLength(3);
  });

  it('lets Squirlez collect plates and serve sauce unless Bloop has already claimed it', () => {
    const start = play(secondNight(2), squirlez, open);
    const seated = play(advanceDinner(start, 3000), seat);
    const ordered = resume(advanceDinner(seated, 6000));
    expect(dinnerAction(ordered, order(1))).toBe(ordered);
    const ready = play(ordered, cook(1));
    expect(ready.dinner).toMatchObject({ pickup: 1, carrying: null });
    expect(dinnerAction(ready, deliver(1))).toBe(ready);
    expect(dinnerAction(ready, cook(2))).toBe(ready);
    const midway = resume(advanceDinner(ready, 1300));
    expect(midway.farm.meals).toBe(0);
    const meal = resume(advanceDinner(midway, 900));
    expect(meal.farm).toMatchObject({ meals: 1, earnings: 10 });
    const helped = resume(advanceDinner(meal, 3000));
    expect(helped.farm.earnings).toBe(11);
    const held = resume(advanceDinner(play(meal, { kind: 'sauce', id: 1 }), 3000));
    expect(held.farm.earnings).toBe(10);
    expect(play(held, deliver(1)).farm.earnings).toBe(11);
    const tooLate = play(advanceDinner(helped, helped.dinner.remainingMs - 1), cook(2));
    expect(advanceDinner(tooLate, 1)).toMatchObject({
      basket: { minnow: 1 },
      farm: { meals: 1, earnings: 11 },
    });
  });

  it('keeps dirty seats reserved until Squirlez arrives and rejects stale clears', () => {
    const start = play(secondNight(4), squirlez, open, seat, takeaway, cook(3), deliver(3));
    const ordered = advanceDinner(start, 2800);
    const first = advanceDinner(play(ordered, cook(1)), 4000);
    const dirty = resume(advanceDinner(play(first, cook(2)), 2200));
    const pending = resume(advanceDinner(dirty, 1399));
    const next = { kind: 'seat', id: 4 } as const;
    expect(dinnerAction(pending, next)).toBe(pending);
    expect(dinnerAction(pending, { kind: 'clear', id: 1 })).toBe(pending);
    const seated = play(advanceDinner(pending, 1), next);
    expect(dinnerAction(seated, { kind: 'clear', id: 1 })).toBe(seated);
    expect(seated.farm.meals).toBe(3);
  });

  it('resolves both staff in time order across a late frame and keeps the takeaway bag in Bloop’s paws', () => {
    const game = play(secondNight(3), moomoo, squirlez, open);
    const first = resume(advanceDinner(game, 3000));
    expect(advanceDinner(advanceDinner(game, 2999), 3001)).toEqual(advanceDinner(game, 6000));
    const seated = resume(advanceDinner(first, 3000));
    const ready = play(seated, cook(1));
    const both = play(advanceDinner(ready, 3000), cook(2), cook(3));
    expect(both.dinner).toMatchObject({ pickup: 2, carrying: { kind: 'plate', id: 3 } });
    const served = resume(advanceDinner(both, 6000));
    expect(served.farm).toMatchObject({ meals: 2, earnings: 21 });
    expect(play(served, deliver(3)).farm).toMatchObject({ meals: 3, earnings: 51 });
    const sold = resume(advanceDinner(play(both, deliver(3)), DINNER_MS));
    expect(sold.dinner).toMatchObject({ status: 'soldOut', remainingMs: DINNER_MS - 12200 });
    expect(sold.farm).toMatchObject({ meals: 3, earnings: 51 });
  });
});

describe('paused saves', () => {
  it('rejects malformed service, impossible parties, forged prices and oversubscribed stock', () => {
    const game = play(night(2), open, seat, order(1), cook(1));
    const d = game.dinner;
    const first = d.guests[0]!;
    const second = d.guests[1]!;
    for (const raw of [
      null,
      {},
      [],
      { ...d, tables: [null] },
      { ...d, tables: [...d.tables, ...d.tables] },
      { ...d, serviceDay: 2 },
      { ...d, status: 'soldOut' },
      { ...d, remainingMs: 0 },
      { ...d, remainingMs: Infinity },
      { ...d, moomoo: true },
      { ...d, completedDay: 1 },
      { ...d, carrying: null },
      { ...d, pickup: 1 },
      { ...d, carrying: { kind: 'plate', id: 2 } },
      { ...d, guests: [null] },
      { ...d, guests: [first], nextId: 2 },
      { ...d, guests: [first, first] },
      { ...d, guests: [first, { ...second, chair: 0 }] },
      { ...d, guests: [first, { ...second, table: 4 }] },
      { ...d, guests: [first, { ...second, stage: 'ordered', order: 1 }] },
      { ...d, guests: [first, { ...second, portion: { ...second.portion, price: 100 } }] },
      { ...d, guests: [first, { ...second, portion: { ...second.portion, needs: [] } }] },
    ])
      expect(validDinner(raw, game), JSON.stringify(raw)).toBe(false);
    expect(validDinner(d, night(1))).toBe(false);
    expect(validDinner(d, night(2, {}, { seal: 1, mousefish: 1, buttonfish: 3 }))).toBe(false);
    expect(validDinner(d, night(2, { remainingMs: 1 }))).toBe(false);
    expect(validDinner(d, night(2, { owned: [] }))).toBe(false);
    expect(validDinner(newDinner(), initialState())).toBe(true);
  });
});
