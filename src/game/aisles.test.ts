import { it, expect } from 'vitest';
import { tableSlots } from './dinner';
import { aisle, diningFloor, follow } from './aisles';

it('reaches both sides of every table without crossing the desk or a table', () => {
  const tables = tableSlots;
  const floor = diningFloor(tables);
  const from = { x: 65, y: 310 };
  for (const to of [
    { x: 340, y: 105 },
    ...tables.flatMap(({ x, y }) => [1, -1].map((side) => ({ x: x + side * 45, y: y + 34 }))),
  ]) {
    const path = aisle(floor, from, to);
    expect(follow(from, path, 4000)).toEqual(to);
    for (let ms = 0; ms <= 4000; ms += 25) {
      const at = follow(from, path, ms);
      for (const { cx, cy, rx, ry } of floor.obstacles)
        if (Math.hypot((at.x - cx) / rx, (at.y - cy) / ry) < 1)
          throw new Error('Crossed furniture');
    }
  }
  expect(aisle(floor, from, tables[0]!)).toEqual([]);
});
