import './westont.css';
import {
  guestPosition,
  serviceSpot,
  tripMs,
  advanceDinner,
  dinnerAction,
  type DinnerAction,
} from '../game/dinner';
import { unpack } from '../game/farm';
import type { GameState } from '../game/rules';
import { aisle, diningFloor, distance, follow } from '../game/aisles';
import {
  YARD_RUN_SPEED,
  standAt,
  steerYard,
  yardAt,
  type Heading,
  type YardPoint,
} from '../game/yard';
import { drawKitty } from './homestead';
import { squirrel, interior, outside, table } from './westont-art';
import { serviceView, menuBoard, furnitureBoard, plateArt, queueLooks } from './service';

export interface Station {
  id: string;
  label: string;
  at: YardPoint;
  hit: YardPoint;
  width?: number;
  height?: number;
  action: DinnerAction | 'home' | 'door' | 'exit' | 'open';
  reason?: string;
  caption?: string;
  detail?: string;
}

const arrows: Record<string, readonly [Heading, Heading]> = {
  ArrowDown: [0, 1],
  ArrowUp: [0, -1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};

export function createWestont(
  read: () => GameState,
  commit: (next: GameState) => void,
  time: () => number,
  home: () => void,
) {
  const dialog = document.querySelector<HTMLDialogElement>('#westont')!;
  const find = <T extends Element = HTMLElement>(selector: string) =>
    dialog.querySelector<T>(selector)!;
  const panel = find('[data-panel]');
  const tools = find('[data-tools]');
  const stations = find('[data-stations]');
  const use = find<HTMLButtonElement>('#use-station');
  const note = find('footer p');
  const heading = find('header strong');
  const bloop = find<SVGGElement>('[data-bloop]');
  const plate = find<SVGGElement>('[data-plate]');
  const keys = new Set<string>();
  let last = 0;
  let walk = standAt({ x: 0, y: 0 });
  let facing: 1 | -1 = 1;
  let route: { steps: YardPoint[]; station: Station; walkOnly?: boolean } | null = null;
  let targets: Station[] = [];
  let paused = false;
  let selected: number | null = null;
  let current: Station | undefined;
  let layout = '';
  let displayed = '';
  let snapshot: GameState | undefined;
  let view: ReturnType<typeof serviceView>;
  let holdMessage = '';
  let lastX = 0;
  const server = find('[data-server]');
  let serverKey = '';
  let legs: ReturnType<typeof leg>[] = [];
  function leg(from: YardPoint, to: YardPoint) {
    const steps = aisle(ground(), from, to);
    const length = steps.reduce((n, p, i) => n + distance(steps[i - 1] ?? from, p), 0);
    return (fraction: number) => follow(from, steps, (fraction * length * 1000) / YARD_RUN_SPEED);
  }
  const arrivals = new Map<
    number,
    { start: number; path: ReturnType<typeof leg>; end: YardPoint }
  >();
  function seatGuests(game: GameState, now: number, calm: boolean) {
    const d = game.dinner;
    const elapsed = d.remainingMs - (now - last);
    for (const [id, { start, path, end }] of arrivals) {
      const element = dialog.querySelector(`[data-guest="${id}"]`);
      const progress = Math.max(0, (start - elapsed) / 1150);
      if (calm || !element || progress >= 1) {
        element?.removeAttribute('transform');
        arrivals.delete(id);
        continue;
      }
      const at = path(progress);
      element.setAttribute('transform', `translate(${at.x - end.x} ${at.y - end.y})`);
    }
  }
  function drawServer(game: GameState, now: number) {
    const d = game.dinner;
    if (!d.squirlez || d.status === 'closed') {
      server.innerHTML = '';
      serverKey = '';
      return;
    }
    const j = d.trip;
    const g = d.guests.find((g) => g.id === j?.id);
    const source =
      j?.kind === 'plate' ? { x: 340, y: 105 } : j?.kind === 'sauce' ? { x: 476, y: 105 } : null;
    const key = JSON.stringify([d.server, j, d.tables]);
    if (serverKey !== key) {
      serverKey = key;
      legs = [];
      if (g) {
        if (source) legs.push(leg(d.server, source));
        legs.push(leg(source ?? d.server, serviceSpot(d, g)));
      }
      server.innerHTML =
        squirrel(0, 0) +
        '<g data-load transform="translate(17 -20)">' +
        plateArt(source && g ? (j?.kind === 'sauce' ? 'Soy sauce' : g.portion.name) : '') +
        '</g>';
    }
    const progress = j
      ? Math.min(1, Math.max(0, (j.start - d.remainingMs + now - last) / tripMs(j)))
      : 0;
    const carrying = source && progress >= 0.5;
    const at = source
      ? legs[carrying ? 1 : 0]!(progress * 2 - (carrying ? 1 : 0))
      : (legs[0]?.(progress) ?? d.server);
    server.setAttribute('transform', `translate(${at.x} ${at.y})`);
    find('[data-load]').setAttribute(
      'transform',
      carrying
        ? 'translate(17 -20)'
        : source
          ? `translate(${source.x - at.x} ${source.y - at.y - 20})`
          : '',
    );
  }

  function position(now: number) {
    return route ? follow(walk.from, route.steps, now - walk.since) : yardAt(ground(), walk, now);
  }
  function ground() {
    return read().westont === 'room'
      ? diningFloor(read().dinner.tables)
      : { bounds: { left: 40, right: 600, top: 293, bottom: 327 }, obstacles: [] };
  }
  function stop(now: number) {
    keys.clear();
    walk = standAt(position(now), now);
    route = null;
  }
  function steer(now: number) {
    let x = 0,
      y = 0;
    for (const key of keys) {
      const dir = arrows[key];
      if (dir) {
        x += dir[0];
        y += dir[1];
      }
    }
    if (route) {
      walk = standAt(position(now), now);
      route = null;
    }
    walk = steerYard(
      ground(),
      walk,
      Math.sign(x) as Heading,
      Math.sign(y) as Heading,
      keys.has('Shift'),
      now,
    );
  }
  function focus() {
    dialog.focus({ preventScroll: true });
  }
  function showPanel(html: string) {
    stop(time());
    panel.innerHTML = html;
    panel.hidden = false;
    for (const element of [tools, stations, use]) element.inert = true;
    panel.querySelector('button')?.focus({ preventScroll: true });
  }
  function dismiss() {
    panel.hidden = true;
    for (const element of [tools, stations, use]) element.inert = false;
    paused = false;
    last = Math.floor(time());
    focus();
  }
  function pause() {
    paused = true;
    showPanel(
      '<h2>Dinner break</h2><p>The clock is stopped. Take your time!</p><button data-close>Resume dinner</button><button data-break>Settings</button>',
    );
  }
  function visit() {
    const game = read();
    if (game.farm.remainingMs) return;
    commit({ ...game, farm: unpack(game.farm), westont: 'path' });
    open();
  }
  function open(fromDoor = false) {
    const game = read();
    last = Math.floor(time());
    keys.clear();
    route = null;
    arrivals.clear();
    snapshot = undefined;
    current = undefined;
    paused = false;
    selected = null;
    layout = displayed = holdMessage = '';
    walk = standAt(
      game.westont === 'room'
        ? { x: 85, y: 311 }
        : fromDoor
          ? { x: 229, y: 305 }
          : { x: 71, y: 309 },
      last,
    );
    lastX = walk.from.x;
    facing = 1;
    if (!dialog.open) dialog.showModal();
    dismiss();
    draw(last, true);
    if (game.westont === 'path' && !fromDoor) {
      const station = targets.find((t) => t.action === 'door')!;
      route = { steps: [station.at], station, walkOnly: true };
    }
    if (game.dinner.status === 'open') pause();
  }
  function advance(now: number, force = false) {
    const elapsed = Math.floor(now) - last;
    if (paused || elapsed <= 0) return;
    // Check the bell on every frame. Batch only the ordinary countdown writes.
    if (!force && elapsed < Math.min(100, read().dinner.remainingMs)) return;
    last = Math.floor(now);
    const game = read();
    if (game.dinner.status !== 'open') return;
    const next = advanceDinner(game, elapsed);
    commit(next);
    if (next.dinner.message !== game.dinner.message) holdMessage = '';
    if (next.dinner.status !== game.dinner.status) stop(now);
  }
  function perform(action: DinnerAction) {
    const game = read();
    const next = dinnerAction(game, action);
    commit(next);
    if (next.dinner.status !== game.dinner.status) last = Math.floor(time());
    holdMessage = next.dinner.message;
  }
  function act(target: Station) {
    const now = time();
    stop(now);
    const game = read();
    if (target.reason) {
      holdMessage = target.reason;
    } else if (target.action === 'home') {
      commit({ ...game, westont: null });
      dialog.close();
      home();
      return;
    } else if (target.action === 'door' || target.action === 'exit') {
      commit({ ...game, westont: target.action === 'exit' ? 'path' : 'room' });
      open(target.action === 'exit');
      return;
    } else if (target.action === 'open') {
      perform({ kind: 'open' });
    } else perform(target.action);
    focus();
    draw(now, true);
  }
  function arrive(target: Station) {
    // A helper may already have claimed this job during the walk.
    advance(time(), true);
    const latest = serviceView(read()).stations.find((each) => each.id === target.id);
    if (latest && JSON.stringify(latest.action) === JSON.stringify(target.action)) act(latest);
    else holdMessage = 'That job is done. Choose the next one.';
  }
  function approach(target: Station) {
    const now = time();
    advance(now, true);
    stop(now);
    focus();
    holdMessage = '';
    if (distance(walk.from, target.at) < 32) return arrive(target);
    const steps = aisle(ground(), walk.from, target.at);
    if (!steps.length) {
      holdMessage = 'There’s no path there.';
      return;
    }
    route = { steps, station: target };
  }
  function nearby() {
    const now = time();
    advance(now, true);
    if (current && distance(position(now), current.at) < 42) arrive(current);
    else holdMessage = 'Walk closer or tap a guest, the desk or the kitchen.';
  }

  function draw(now: number, calm: boolean) {
    const game = read();
    const d = game.dinner;
    const room = game.westont === 'room';
    const key = JSON.stringify([room, d.tables, d.completedDay, game.farm.day]);
    if (layout !== key) {
      layout = key;
      find('[data-room]').innerHTML = room
        ? interior() + d.tables.map(({ x, y }) => table(x, y)).join('')
        : outside(queueLooks(game));
    }
    if (snapshot !== game) {
      if (snapshot?.dinner.status === 'open' && d.status === 'open') {
        for (const g of d.guests) {
          if (g.id < snapshot.dinner.nextId) continue;
          const end = g.table === null ? { x: 130, y: 303 } : guestPosition(d, g);
          const start = { x: 27 + 44 * g.chair, y: 139 };
          const path = leg(start, { x: end.x, y: end.y + 30 });
          arrivals.set(g.id, {
            start: d.remainingMs,
            end,
            path: (t) =>
              t < 0.85 ? path(t / 0.85) : { x: end.x, y: end.y + (30 * (1 - t)) / 0.15 },
          });
        }
      }
      snapshot = game;
      view = serviceView(game);
    }
    const visible = [view.diners, view.tools, view.plate, JSON.stringify(view.stations)].join('|');
    if (visible !== displayed) {
      displayed = visible;
      targets = view.stations;
      const focused =
        document.activeElement instanceof HTMLElement
          ? document.activeElement.dataset.station
          : undefined;
      const oldTool =
        document.activeElement instanceof HTMLElement
          ? document.activeElement.dataset.tool
          : undefined;
      find('[data-diners]').innerHTML = view.diners;
      plate.innerHTML = plateArt(view.plate);
      if (tools.innerHTML !== view.tools) tools.innerHTML = view.tools;
      stations.replaceChildren(
        ...targets.map((target) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.station = target.id;
          if (target.caption) button.textContent = target.caption;
          button.setAttribute(
            'aria-label',
            (target.detail ?? target.label) + (target.reason ? '. ' + target.reason : ''),
          );
          button.setAttribute('aria-disabled', String(!!target.reason));
          button.style.cssText = `left:${target.hit.x / 6.4}%;top:${target.hit.y / 4}%;width:${(target.width ?? 48) / 6.4}%;height:${(target.height ?? 48) / 4}%`;
          button.onclick = () => approach(target);
          return button;
        }),
      );
      if (focused || oldTool) {
        const replacement = dialog.querySelector<HTMLElement>(
          focused ? `[data-station="${focused}"]` : `[data-tool="${oldTool}"]`,
        );
        if (replacement) replacement.focus({ preventScroll: true });
        else focus();
      }
    }
    seatGuests(game, now, calm);
    drawServer(game, now);
    const at = position(now);
    if (route && at === route.steps.at(-1)) {
      const { station, walkOnly } = route;
      stop(now);
      if (!walkOnly) {
        arrive(station);
        return;
      }
    }
    if (at.x !== lastX) facing = at.x > lastX ? 1 : -1;
    lastX = at.x;
    const moving = !!(route || walk.dx || walk.dy);
    drawKitty(bloop, {
      ...at,
      t: now / 1000,
      size: room ? 0.72 : 1,
      serving: !!view.plate,
      facing,
      step: moving ? (Math.floor(now / 145) % 2 ? 1 : 2) : 0,
      blink: now % 4000 > 3780,
    });
    if (view.plate)
      plate.setAttribute('transform', `translate(${at.x + facing * 25} ${at.y - 36})`);
    current = targets
      .filter((t) => distance(at, t.at) < 42)
      .sort((a, b) => distance(a.at, at) - distance(b.at, at))[0];
    for (const b of stations.querySelectorAll('button')) {
      const active = b.dataset.station === current?.id;
      if (b.getAttribute('aria-current') !== String(active))
        b.setAttribute('aria-current', String(active));
    }
    const text = route?.walkOnly
      ? 'Walking to Westont'
      : route
        ? 'Walking · ' + route.station.label
        : holdMessage || view.message;
    if (note.textContent !== text) note.textContent = text;
    const label = current?.label ?? 'Move closer';
    if (use.textContent !== label) use.textContent = label;
    const unavailable = String(!current || !!current.reason);
    if (use.getAttribute('aria-disabled') !== unavailable)
      use.setAttribute('aria-disabled', unavailable);
    const title =
      d.status === 'open'
        ? `${Math.ceil(d.remainingMs / 1000)}s · ${game.coins} coins`
        : d.status === 'soldOut'
          ? 'Sold out!'
          : `Day ${game.farm.day} · ${game.coins} coins`;
    if (heading.textContent !== title) heading.textContent = title;
    if (dialog.dataset.calm !== String(calm)) dialog.dataset.calm = String(calm);
  }

  function frame(now: number, calm: boolean) {
    if (paused) return;
    advance(now);
    draw(now, calm);
  }
  use.onclick = nearby;
  tools.onclick = (e) => {
    const tool = (e.target as HTMLElement).closest('button')?.dataset.tool;
    if (!tool) return;
    advance(time(), true);
    if (tool === 'pause') pause();
    if (tool === 'menu') showPanel(menuBoard(read()));
    if (tool === 'layout') {
      selected = null;
      showPanel(furnitureBoard(read(), selected, ''));
    }
  };
  panel.onclick = (e) => {
    const button = (e.target as HTMLElement).closest('button');
    if (!button || button.hasAttribute('data-break')) return;
    if (button.hasAttribute('data-close')) return dismiss();
    const { table, action, reason } = button.dataset;
    if (reason) {
      panel.querySelector('[role=status]')!.textContent = reason;
      return;
    }
    if (table !== undefined) selected = selected === Number(table) ? null : Number(table);
    if (action) {
      const edit = JSON.parse(action) as DinnerAction;
      if (
        'at' in edit &&
        Math.hypot((walk.from.x - edit.at.x) / 55, (walk.from.y - edit.at.y) / 27) < 1
      ) {
        panel.querySelector('[role=status]')!.textContent = 'Walk clear of that spot first.';
        return;
      }
      perform(edit);
      selected = null;
    }
    showPanel(furnitureBoard(read(), selected, holdMessage));
  };
  dialog.onclose = () => {
    if (!dialog.open && read().westont) {
      dialog.showModal();
      focus();
    }
  };
  dialog.oncancel = (e) => {
    e.preventDefault();
    if (!panel.hidden) return dismiss();
    advance(time(), true);
    if (read().dinner.status === 'open') return pause();
    const exit = targets.find((t) => t.action === 'home' || t.action === 'exit');
    if (exit) approach(exit);
  };
  dialog.addEventListener('keydown', (e) => {
    if (e.altKey || e.metaKey || e.ctrlKey || !panel.hidden) return;
    if (arrows[e.key] || e.key === 'Shift') {
      e.preventDefault();
      if (e.repeat) return;
      holdMessage = '';
      keys.add(e.key);
      focus();
      steer(time());
    } else if (e.key === ' ' && e.target === dialog) {
      e.preventDefault();
      if (!e.repeat) nearby();
    } else if (e.key.toLowerCase() === 'p' && !e.repeat && read().dinner.status === 'open') {
      e.preventDefault();
      advance(time(), true);
      pause();
    }
  });
  document.addEventListener('keyup', (e) => {
    if (keys.delete(e.key)) steer(time());
  });
  function release() {
    if (dialog.open) {
      advance(time(), true);
      stop(time());
    }
  }
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) release();
  });
  window.addEventListener('pagehide', release);
  return { dialog, visit, open, frame };
}
