import { expect, test } from 'vitest';
import { initialState, buy, buyHouse } from './rules';
import { reef, reefNews } from './reef';
import { fromSave, toSave } from './save';

test('reef grows through sales, purchases, a pair order and a trophy catch', () => {
  const start = initialState();
  expect(reef(start).level).toBe(0);
  expect(reef({ ...start, coins: 2 }).level).toBe(1);
  const first = buy({ ...start, coins: 6 }, 'rod');
  expect(reef(first).level).toBe(2);
  const both = buy({ ...first, coins: 6 }, 'stall');
  expect(reef(both).level).toBe(3);
  const pair = {
    ...both,
    ordersFilled: 1,
    best: { minnow: 9, buttonfish: 23 },
    caught: { minnow: 5, buttonfish: 2 },
  };
  expect(reef(pair).level).toBe(4);
  const win = { ...pair, best: { ...pair.best, buttonfish: 24 } };
  expect(reef(win).level).toBe(5);
  expect(reefNews(first, both)).toEqual(['A turtle joined the reef!', reef(both).goal]);
  expect(reefNews(first, win)).toEqual([
    'A turtle joined the reef!',
    'The shell opened to reveal a pearl!',
    'The turtle earned a crown!',
    reef(win).goal,
  ]);
  expect(reefNews(win, start)).toEqual([]);
  const loaded = fromSave(toSave(win));
  expect(loaded && reef(loaded).level).toBe(5);
  expect(reef({ ...first, best: win.best, ordersFilled: 1 }).level).toBe(2);
});

test('the house costs four once and keeps reef progress', () => {
  const before = { ...initialState(), coins: 4 };
  const after = buyHouse(before);
  expect(after.coins).toBe(0);
  expect(after.farm.plots).toHaveLength(8);
  expect(reef(after)).toEqual(reef(before));
  const rich = { ...after, coins: 10 };
  expect(buyHouse(rich)).toBe(rich);
});
