import type { GameState } from '../game/rules';
import {
  dinnerCosts,
  tableSlots,
  dinnerOptions,
  dinnerQueue,
  dinnerMenu,
  openingReason,
  guestLabel,
  guestPosition,
  finished,
  serverBusy,
  type GuestLook,
  type DinnerAction,
} from '../game/dinner';
import { stockAt } from '../game/menu';
import { CUSTOMER_NAMES } from './art';
import type { Station } from './westont';
import {
  guest,
  emptyPlate,
  bubble,
  moomoo,
  takeawayBag,
  foodPicture,
  lettering,
} from './westont-art';

export function plateArt(food: string) {
  if (!food) return '';
  if (food === 'Takeaway') return takeawayBag();
  return `<ellipse class="ink" cy="9" rx="18" ry="5" stroke-width="2" style="fill:var(--paper)"/>${foodPicture(food)}`;
}

function stock(game: GameState) {
  return (
    Object.entries(stockAt(game))
      .filter(([, n]) => n > 0)
      .map(([item, n]) => n + '× ' + item)
      .join(' · ') || 'Empty'
  );
}

export function queueLooks(game: GameState) {
  return game.farm.owned.includes('restaurant') ? dinnerQueue(game).map(look) : [];
}
function approach(game: GameState, reason: string) {
  const stations: Station[] = [
    {
      id: 'home',
      label: 'Walk home',
      caption: '← Farm',
      hit: { x: 71, y: 291 },
      width: 96,
      at: { x: 71, y: 309 },
      action: 'home',
    },
    {
      id: 'door',
      label: 'Go inside',
      hit: { x: 223, y: 216 },
      width: 78,
      height: 96,
      at: { x: 229, y: 305 },
      action: 'door',
      reason: game.dinner.completedDay && game.dinner.completedDay !== game.farm.day ? '' : reason,
    },
  ];
  return {
    plate: '',
    diners: '',
    stations,
    tools: game.farm.owned.includes('restaurant')
      ? '<button data-tool="menu">Menu &amp; fridge</button>'
      : '',
    // A player passing by needs the way home more than the price of a restaurant.
    message: !game.farm.owned.includes('restaurant')
      ? 'Westont isn’t yours yet. Tap ← Farm to go home.'
      : reason || 'Welcome to Westont! Go inside to open for dinner.',
  };
}

const exit: Station = {
  id: 'exit',
  label: 'Leave',
  hit: { x: 45, y: 298 },
  at: { x: 64, y: 302 },
  action: 'exit',
};
const reception = { hit: { x: 75, y: 207 }, at: { x: 90, y: 245 }, width: 92, height: 56 };
const kitchen = { hit: { x: 340, y: 74 }, at: { x: 340, y: 105 }, width: 176, height: 56 };

function beforeService(game: GameState) {
  const closed = game.dinner.completedDay === game.farm.day;
  const stations: Station[] = [exit];
  if (!closed)
    stations.push({
      ...reception,
      id: 'open',
      label: 'Open doors',
      action: 'open',
      reason: openingReason(game) ?? undefined,
    });
  const tools =
    '<button data-tool="menu">Menu &amp; fridge</button>' +
    (game.dinner.completedDay && !closed
      ? '<button data-tool="layout">Tables &amp; staff</button>'
      : '');
  return {
    plate: '',
    diners: closed
      ? ''
      : lettering(75, 160, 'Open doors') +
        queueLooks(game)
          .map((id, i) => guest(id, 27 + i * 44, 139, 0.75))
          .join(''),
    stations,
    tools,
    message: closed
      ? game.dinner.message
      : (openingReason(game) ?? 'Visit the desk to open the doors. You’ll have 90 seconds!'),
  };
}

function look(id: GuestLook) {
  return id === 'turtle' ? 6 : id === 'disco' ? 7 : id;
}

export function menuBoard(game: GameState) {
  return `<h2>Tonight’s menu</h2><p>Bucket &amp; fridge · ${stock(game)}</p>
    <div class="menu">${dinnerMenu(game)
      .map(
        (dish) =>
          `<div data-ready="true">${dish.name} · ${dish.price}<small>${dish.needs.join(' + ')}</small></div>`,
      )
      .join('')}</div>
    <p>${openingReason(game) ?? 'Prices in coins · Takeaway adds 20 · Soy sauce adds 1'}</p>
    <button data-close>Back</button>`;
}

function option(action: DinnerAction, label: string, reason = '') {
  return `<button data-action='${JSON.stringify(action)}' data-reason="${reason}" aria-disabled="${!!reason}">${label}</button>`;
}
export function furnitureBoard(game: GameState, selected: number | null, message: string) {
  const { dinner, coins } = game;
  const hires = (['moomoo', 'squirlez'] as const).map((who, i) => {
    const name = i ? 'Squirlez · Waiter' : 'Moomoo · Reception';
    const cost = dinnerCosts[who];
    return option(
      { kind: 'hire', who },
      name + ' · ' + (dinner[who] ? 'Hired' : cost + ' coins'),
      dinner[who]
        ? 'Already hired.'
        : coins < cost
          ? 'Save ' + (cost - coins) + ' more coins.'
          : '',
    );
  });
  const slots = tableSlots.map((at) => {
    const table = dinner.tables.findIndex((t) => t.x === at.x && t.y === at.y);
    if (table >= 0)
      return `<button data-table="${table}" aria-pressed="${table === selected}">Table ${table + 1}</button>`;
    return selected !== null
      ? option({ kind: 'moveTable', table: selected, at }, 'Move here')
      : option(
          { kind: 'addTable', at },
          '+ Table · 3 coins',
          coins < dinnerCosts.table ? 'Save 3 coins first.' : '',
        );
  });
  return `<h2>Tables &amp; staff · ${coins} coins</h2><p>Choose a table, then an empty spot to move it for free.</p>
    <div class="layout">${slots.join('')}</div>${hires.join('')}
    <p role="status">${message || 'Squirlez takes orders, serves meals and clears tables.'}</p>
    <button data-close>Done</button>`;
}

export function serviceView(game: GameState) {
  const d = game.dinner;
  if (game.westont === 'path') return approach(game, openingReason(game) ?? '');
  if (d.status === 'closed') return beforeService(game);
  const stations: Station[] = [];
  const waiting = dinnerQueue(game);
  let diners = waiting.map((id, i) => guest(look(id), 27 + 44 * i, 139, 0.75)).join('');
  const options = dinnerOptions(game);
  const desk = options.find(
    (o) =>
      ['seat', 'takeaway', 'close'].includes(o.action.kind) ||
      (o.action.kind === 'deliver' &&
        d.guests.find((g) => g.id === d.carrying?.id)?.table === null),
  );
  if (desk)
    stations.push({
      ...reception,
      id: 'desk',
      label: desk.label,
      action: desk.action,
      detail: desk.label + ' at reception',
    });
  const order = options.find((o) => o.action.kind === 'cook');
  if (order)
    stations.push({
      ...kitchen,
      id: 'kitchen',
      action: order.action,
      label: 'Cook',
      detail: order.label,
    });
  const soy = options.find((o) => o.action.kind === 'sauce');
  if (soy)
    stations.push({
      id: 'soy',
      hit: { x: 476, y: 75 },
      at: { x: 476, y: 105 },
      caption: 'Soy',
      width: 66,
      action: soy.action,
      label: 'Soy sauce',
      detail: soy.label,
    });
  if (d.moomoo) diners += moomoo(123, 180);
  if (d.pickup !== null && d.trip?.kind !== 'plate') {
    const plate = d.guests.find((g) => g.id === d.pickup)!;
    diners += `<g transform="translate(340 85)">${plateArt(plate.portion.name)}</g>`;
  }
  if (desk) {
    const word =
      desk.action.kind === 'deliver'
        ? 'Give bag'
        : desk.action.kind === 'takeaway'
          ? 'Takeaway'
          : desk.action.kind === 'close'
            ? 'Close'
            : desk.label;
    diners += lettering(55, 159, word);
  }
  if (d.status === 'open')
    diners += d.tables.map(({ x, y }, i) => lettering(x, y + 29, 'Table ' + (i + 1))).join('');
  if (order) diners += lettering(344, 47, order.label);
  if (d.status === 'soldOut') diners += lettering(325, 190, 'Sold out! Close at the desk.');
  let plate = '';
  for (const g of d.guests) {
    const toGo = g.table === null;
    const { x, y } = toGo ? { x: 130, y: 303 } : guestPosition(d, g);
    const food = g.stage === 'sauce' ? 'Soy sauce' : g.portion.name;
    const name = CUSTOMER_NAMES[look(g.look)];
    const target = d.carrying?.id === g.id;
    if (target) {
      plate = toGo ? 'Takeaway' : food;
      diners += `<ellipse cx="${x}" cy="${y + 4}" rx="25" ry="10" fill="var(--yellow)" stroke="var(--ink)" stroke-width="2" stroke-dasharray="4 3"/>`;
    }
    const dirty = finished(d, g);
    const dishX = x + (g.chair ? -29 : 29);
    if (dirty) {
      diners += emptyPlate(dishX, y - 13);
      if (!g.chair) diners += lettering(x + 45, y - 47, 'Clear');
    } else {
      if (g.stage === 'served' || g.stage === 'sauce')
        diners += `<g transform="translate(${dishX} ${y - 20}) scale(.7)">${plateArt(g.portion.name)}</g>`;
      diners +=
        `<g data-guest="${g.id}">` +
        guest(look(g.look), x, y, 0.71, g.stage === 'served' || g.stage === 'sauce', !!g.chair);
      if (g.stage === 'waiting') diners += lettering(x, y - 48, '?');
      else if (g.stage !== 'served') diners += bubble(x, y - 60, food);
      diners += '</g>';
    }
    if (toGo || (dirty && g.chair)) continue;
    const action = options.find(
      (o) =>
        'id' in o.action &&
        o.action.id === g.id &&
        ['clear', 'deliver', 'order', 'decline'].includes(o.action.kind),
    );
    const label = dirty
      ? 'Clear dishes'
      : target
        ? 'Deliver'
        : g.stage === 'sauce'
          ? 'No sauce'
          : g.stage === 'waiting'
            ? 'Take order'
            : g.stage === 'served'
              ? 'Served'
              : 'Waiting';
    stations.push({
      id: `seat-${g.table}-${g.chair}`,
      label,
      hit: { x: dirty ? x + 45 : x, y: y - 19 },
      width: dirty ? 82 : 48,
      at: { x, y: y + 34 },
      detail: `${label} · ${name} · ${guestLabel(g)}` + (g.stage === 'waiting' ? '' : ' · ' + food),
      action: action?.action ?? { kind: 'order', id: g.id },
      reason: action
        ? ''
        : serverBusy(d, g)
          ? 'Squirlez is on the way.'
          : dirty
            ? 'Deliver what you’re holding first.'
            : g.stage === 'served'
              ? 'Already served.'
              : g.stage === 'cooked'
                ? 'Plate ready for Squirlez.'
                : 'Cook at the kitchen.',
    });
  }
  return {
    stations,
    diners,
    plate,
    tools: d.status === 'open' ? '<button data-tool="pause">Pause</button>' : '',
    message: d.message,
  };
}
