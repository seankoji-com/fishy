import { type Ground, type YardPoint, YARD_RUN_SPEED } from './yard';

export function diningFloor(tables: readonly YardPoint[]): Ground {
  return {
    bounds: { left: 25, right: 615, top: 101, bottom: 330 },
    obstacles: [
      { cx: 73, cy: 201, rx: 58, ry: 32 },
      ...tables.map(({ x, y }) => ({ cx: x, cy: y, rx: 55, ry: 27 })),
    ],
  };
}
export const distance = (a: YardPoint, b: YardPoint) => Math.hypot(a.x - b.x, a.y - b.y);

function clear(ground: Ground, a: YardPoint, b: YardPoint) {
  // Closest point on the segment to each obstacle, in unit-circle coordinates.
  return ground.obstacles.every(({ cx, cy, rx, ry }) => {
    const x = (a.x - cx) / rx,
      y = (a.y - cy) / ry,
      dx = (b.x - a.x) / rx,
      dy = (b.y - a.y) / ry;
    const t = Math.max(0, Math.min(1, -(x * dx + y * dy) / (dx * dx + dy * dy) || 0));
    return Math.hypot(x + t * dx, y + t * dy) >= 1;
  });
}

/** Find a route round the furniture on a tap. Skip bends with a clear line of sight. */
export function aisle(ground: Ground, from: YardPoint, to: YardPoint): YardPoint[] {
  const { left, right, top, bottom } = ground.bounds;
  if (clear(ground, from, to)) return [to];
  const queue = [from];
  const parent = new Map<YardPoint, YardPoint>();
  const seen = new Set<number>();
  for (const point of queue) {
    if (clear(ground, point, to)) {
      const path = [to];
      let end = to;
      for (let p: YardPoint | undefined = point; p; p = parent.get(p)) {
        const prev = parent.get(p);
        if (prev && !clear(ground, prev, end)) {
          path.unshift(p);
          end = p;
        }
      }
      return path;
    }
    for (const [dx, dy] of [
      [0, 1],
      [1, 0],
      [0, -1],
      [-1, 0],
    ] as const) {
      const x = point.x + dx * 10,
        y = point.y + dy * 10;
      const id = Math.round(y) * 1000 + Math.round(x);
      if (
        x < left ||
        x > right ||
        y < top ||
        y > bottom ||
        seen.has(id) ||
        !clear(ground, point, { x, y })
      )
        continue;
      const next = { x, y };
      parent.set(next, point);
      seen.add(id);
      queue.push(next);
    }
  }
  return [];
}

export function follow(from: YardPoint, path: readonly YardPoint[], elapsed: number) {
  let left = (Math.max(0, elapsed) * YARD_RUN_SPEED) / 1000;
  for (const to of path) {
    const length = distance(from, to);
    if (length > left) {
      return {
        x: from.x + ((to.x - from.x) * left) / length,
        y: from.y + ((to.y - from.y) * left) / length,
      };
    }
    from = to;
    left -= length;
  }
  return from;
}
