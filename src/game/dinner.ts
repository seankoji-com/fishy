import type { GameState } from './rules';
import { nightmare, portions, recipesFor, reserve, spend, stockAt, type Portion } from './menu';

export type DinnerGame = GameState;
export type Position = { readonly x: number; readonly y: number };
export type GuestLook = 'turtle' | 'disco' | number;

export interface Guest {
  readonly id: number;
  readonly look: GuestLook;
  /** Zero-based. A takeaway guest waits at reception. */
  readonly table: number | null;
  readonly chair: 0 | 1;
  /** Reveal only after the guest orders. */
  readonly portion: Portion;
  readonly stage: 'waiting' | 'ordered' | 'cooked' | 'sauce' | 'served';
  readonly order: number | null;
}

export interface Dinner {
  readonly server: Position;
  readonly trip: { start: number; id: number; kind: 'plate' | 'sauce' | 'clear' | 'order' } | null;
  readonly completedDay: number;
  readonly serviceDay: number;
  readonly remainingMs: number;
  readonly status: 'closed' | 'open' | 'soldOut';
  readonly message: string;
  readonly tables: readonly Position[];
  readonly moomoo: boolean;
  readonly squirlez: boolean;
  readonly guests: readonly Guest[];
  readonly nextId: number;
  readonly nextOrder: number;
  readonly carrying: { readonly id: number; readonly kind: 'plate' | 'sauce' } | null;
  /** A cooked plate for Squirlez. */
  readonly pickup: number | null;
}

export type DinnerAction =
  | { kind: 'open' | 'close' }
  | {
      kind: 'clear' | 'seat' | 'takeaway' | 'order' | 'cook' | 'deliver' | 'sauce' | 'decline';
      id: number;
    }
  | { kind: 'hire'; who: 'moomoo' | 'squirlez' }
  | { kind: 'addTable'; at: Position }
  | { kind: 'moveTable'; table: number; at: Position };

export type DinnerOption = Position & { action: DinnerAction; label: string };

export const DINNER_MS = 90_000;
export const reception = { x: 75, y: 220 };
export const kitchen = { x: 370, y: 70 };
export const tableSlots: readonly Position[] = [180, 282].flatMap((y) =>
  [220, 370, 520].map((x) => ({ x, y })),
);
export const dinnerCosts = { table: 3, moomoo: 30, squirlez: 50 };

export function newDinner(): Dinner {
  return {
    server: { x: 605, y: 121 },
    trip: null,
    completedDay: 0,
    serviceDay: 0,
    remainingMs: 0,
    status: 'closed',
    message: '',
    tables: [tableSlots[4]!],
    moomoo: false,
    squirlez: false,
    guests: [],
    nextId: 1,
    nextOrder: 1,
    carrying: null,
    pickup: null,
  };
}

export function guestPosition(dinner: Dinner, guest: Guest): Position {
  if (guest.table === null) return reception;
  const { x, y } = dinner.tables[guest.table]!;
  return { x: x + (guest.chair ? 45 : -45), y };
}

export function serviceSpot(d: Dinner, g: Guest) {
  const { x, y } = guestPosition(d, g);
  return { x: x + (g.chair ? 30 : -30), y: y + 42 };
}
function unpaid(guest: Guest) {
  return guest.stage !== 'sauce' && guest.stage !== 'served';
}

function available(game: DinnerGame) {
  let stock = stockAt(game);
  for (const guest of game.dinner.guests) {
    if (unpaid(guest)) stock = reserve(stock, guest.portion)!;
  }
  return stock;
}

/** Includes all feasible dishes even when they compete for the same food. */
export function dinnerMenu(game: DinnerGame): Portion[] {
  const stock = available(game);
  const dishes = recipesFor(game.farm.day).filter((dish) => reserve(stock, dish));
  return dishes.filter((dish, i) => dishes.findIndex((other) => other.name === dish.name) === i);
}

function look(id: number): GuestLook {
  if (id === 1) return 'turtle';
  if (id === 2) return 'disco';
  return (id - 3) % 6;
}

function booking(game: DinnerGame) {
  const id = game.dinner.nextId;
  // A pair, a takeaway and a solo diner, then repeat.
  const takeaway = id % 4 === 3;
  const meals = portions(available(game), game.farm.day, id === 1, id % 4 === 1);
  return { takeaway, meals };
}

export function dinnerQueue(game: DinnerGame): GuestLook[] {
  if (game.dinner.status === 'soldOut' || game.dinner.completedDay === game.farm.day) return [];
  return booking(game).meals.map((_, i) => look(game.dinner.nextId + i));
}

export function openingReason(game: DinnerGame): string | null {
  const { dinner, farm } = game;
  if (!farm.owned.includes('restaurant')) return 'Buy the restaurant first.';
  if (farm.remainingMs) return 'Come back at night.';
  if (dinner.status !== 'closed') return 'Dinner has started.';
  if (dinner.completedDay === farm.day) return 'Come back tomorrow.';
  const { meals } = booking(game);
  if (!meals.length)
    return dinner.completedDay ? 'Bring food for one guest.' : 'Bring food for two guests.';
  if (!dinner.completedDay && meals.length < 2) {
    const stock = stockAt(game);
    return stock.kelp && stock.scallop && stock.prawn
      ? 'Only one serving. Bring another kelp for two.'
      : 'Only one serving. Bring a minnow for two.';
  }
  return null;
}

function freeTable(dinner: Dinner) {
  return dinner.tables.findIndex((_, table) => !dinner.guests.some((g) => g.table === table));
}

function receptionOption(game: DinnerGame): DinnerOption | null {
  const { dinner } = game;
  const { takeaway, meals } = booking(game);
  if (!meals.length) return null;
  if (takeaway ? dinner.guests.some((guest) => guest.table === null) : freeTable(dinner) < 0)
    return null;
  return {
    ...reception,
    action: { kind: takeaway ? 'takeaway' : 'seat', id: dinner.nextId },
    label: takeaway ? 'Take takeaway order' : 'Seat ' + meals.length,
  };
}

export function guestLabel(guest: Guest) {
  return guest.table === null
    ? 'Takeaway'
    : 'Table ' + (guest.table + 1) + (guest.chair ? ' right' : ' left');
}

export function finished(d: Dinner, g: Guest) {
  return g.stage === 'served' && d.guests.every((o) => o.table !== g.table || o.stage === 'served');
}
export function serverBusy(d: Dinner, g: Guest) {
  return (
    d.trip?.id === g.id ||
    (d.trip?.kind === 'clear' &&
      d.guests.find((other) => other.id === d.trip?.id)?.table === g.table)
  );
}
function oldestOrder(dinner: Dinner) {
  return dinner.guests
    .filter((guest) => guest.stage === 'ordered')
    .sort((a, b) => a.order! - b.order!)[0];
}

/** Walk Bloop to the option, then dispatch its action. IDs guard against stale presses. */
export function dinnerOptions(game: DinnerGame): DinnerOption[] {
  const { dinner } = game;
  if (dinner.status === 'closed')
    return [{ ...reception, label: 'Open Westont', action: { kind: 'open' } }];
  if (dinner.status === 'soldOut')
    return [{ ...reception, label: 'Close Westont', action: { kind: 'close' } }];
  const options: DinnerOption[] = [];
  const { carrying, pickup, guests } = dinner;
  for (const guest of guests) {
    const { id, stage } = guest;
    if (serverBusy(dinner, guest)) continue;
    const at = guestPosition(dinner, guest);
    const where = guestLabel(guest);
    if (finished(dinner, guest) && !carrying)
      options.push({ ...at, label: 'Clear dishes', action: { kind: 'clear', id } });
    else if (carrying?.id === id) {
      options.unshift({ ...at, label: 'Deliver · ' + where, action: { kind: 'deliver', id } });
    } else if (stage === 'waiting') {
      options.push({ ...at, label: 'Order · ' + where, action: { kind: 'order', id } });
    } else if (stage === 'sauce') {
      if (!carrying)
        options.push({ ...kitchen, label: 'Soy sauce · ' + where, action: { kind: 'sauce', id } });
      options.push({ ...at, label: 'Decline sauce · ' + where, action: { kind: 'decline', id } });
    }
  }
  const next = oldestOrder(dinner);
  if (next && !carrying && (pickup === null || next.table === null)) {
    options.unshift({
      ...kitchen,
      label: 'Cook ' + next.portion.name,
      action: { kind: 'cook', id: next.id },
    });
  }
  const party = receptionOption(game);
  if (party) options.push(party);
  return options;
}

function change(game: DinnerGame, patch: Partial<Dinner>): DinnerGame {
  return { ...game, dinner: { ...game.dinner, ...patch } };
}

// These six sites leave clear aisles between rows, along the kitchen and by the door.
function fits(tables: readonly Position[]) {
  const sites = tables.map((at) => tableSlots.findIndex((p) => p.x === at?.x && p.y === at?.y));
  return !sites.includes(-1) && new Set(sites).size === sites.length;
}

export function dinnerSpend(dinner: Dinner) {
  return (
    (dinner.tables.length - 1) * dinnerCosts.table +
    (dinner.moomoo ? dinnerCosts.moomoo : 0) +
    (dinner.squirlez ? dinnerCosts.squirlez : 0)
  );
}

function prepare(game: DinnerGame, action: DinnerAction): DinnerGame {
  const { dinner, coins } = game;
  if (action.kind === 'open') {
    const message = openingReason(game);
    if (message) return change(game, { message });
    return change(game, {
      status: 'open',
      serviceDay: game.farm.day,
      remainingMs: DINNER_MS,
      message: 'Welcome to Westont!',
    });
  }
  if (!dinner.completedDay) return game;
  if (action.kind === 'hire') {
    const cost = dinnerCosts[action.who];
    if (dinner[action.who] || cost > coins) return game;
    return change(
      { ...game, coins: coins - cost },
      {
        [action.who]: true,
        message:
          action.who === 'moomoo' ? 'Moomoo is at reception.' : 'Squirlez is ready to serve.',
      },
    );
  }
  if (action.kind !== 'moveTable' && action.kind !== 'addTable') return game;
  const tables = [...dinner.tables];
  const cost = action.kind === 'addTable' ? dinnerCosts.table : 0;
  if (cost > coins) return game;
  if (action.kind === 'addTable') tables.push(action.at);
  else {
    if (!tables[action.table]) return game;
    tables[action.table] = action.at;
  }
  if (!fits(tables)) return game;
  return change({ ...game, coins: coins - cost }, { tables, message: 'Table ready.' });
}

function admit(game: DinnerGame) {
  const { dinner } = game;
  const { meals, takeaway } = booking(game);
  const table = takeaway ? null : freeTable(dinner);
  const party = meals.map((portion, i): Guest => {
    const id = dinner.nextId + i;
    return {
      id,
      look: look(id),
      table,
      chair: i ? 1 : 0,
      portion,
      stage: takeaway ? 'ordered' : 'waiting',
      order: takeaway ? dinner.nextOrder : null,
    };
  });
  return change(game, {
    guests: [...dinner.guests, ...party],
    nextId: dinner.nextId + meals.length,
    nextOrder: dinner.nextOrder + Number(takeaway),
    message: takeaway ? 'Takeaway · ' + meals[0]!.name : 'Seated at table ' + (table! + 1) + '.',
  });
}

function updateGuest(
  game: DinnerGame,
  guest: Guest,
  patch: Partial<Guest>,
  changes: Partial<Dinner>,
) {
  let guests = game.dinner.guests.map((g) => (g.id === guest.id ? { ...guest, ...patch } : g));
  if (
    guest.table === null &&
    guests.every((g) => g.table !== guest.table || g.stage === 'served')
  ) {
    guests = guests.filter((g) => g.table !== guest.table);
  }
  return change(game, { ...changes, guests });
}

function deliver(game: DinnerGame, guest: Guest, staff: boolean): DinnerGame {
  const sauce = guest.stage === 'sauce';
  const takeaway = guest.table === null;
  const pay = sauce ? 1 : guest.portion.price + (takeaway ? 20 : 0);
  const { farm, basket } = sauce ? game : spend(game, guest.portion);
  const paid = {
    ...game,
    basket,
    coins: game.coins + pay,
    farm: { ...farm, earnings: farm.earnings + pay },
  };
  const asks = !sauce && !takeaway && guest.id % 4 === 1;
  const next = updateGuest(
    paid,
    guest,
    { stage: asks ? 'sauce' : 'served' },
    {
      message: asks ? 'Thanks, Bloop! Soy sauce, please.' : 'Thanks, Bloop!',
      carrying: staff ? game.dinner.carrying : null,
      pickup: staff && !sauce ? null : game.dinner.pickup,
    },
  );
  if (next.dinner.guests.some(unpaid) || dinnerMenu(next).length) return next;
  return change(next, {
    status: 'soldOut',
    trip: null,
    guests: [],
    carrying: null,
    message: 'Thanks, Bloop! Sold out!',
  });
}

function closeDinner(game: DinnerGame) {
  const { tables, moomoo, squirlez } = game.dinner;
  return change(game, {
    ...newDinner(),
    tables,
    moomoo,
    squirlez,
    completedDay: game.farm.day,
    message: 'Westont is closed.',
  });
}

export function dinnerAction(game: DinnerGame, action: DinnerAction): DinnerGame {
  const { dinner } = game;
  if (dinner.status === 'closed') return prepare(game, action);
  if (dinner.status === 'soldOut') return action.kind === 'close' ? closeDinner(game) : game;
  if (!('id' in action)) return game;
  if (
    !dinnerOptions(game).some(
      (option) =>
        'id' in option.action &&
        option.action.kind === action.kind &&
        option.action.id === action.id,
    )
  )
    return game;
  const { id } = action;
  if (action.kind === 'seat' || action.kind === 'takeaway') return admit(game);
  const guest = dinner.guests.find((g) => g.id === id)!;
  switch (action.kind) {
    case 'clear':
      return change(game, {
        guests: dinner.guests.filter((g) => g.table !== guest.table),
        message: 'Table cleared.',
      });
    case 'order':
      return updateGuest(
        game,
        guest,
        { stage: 'ordered', order: dinner.nextOrder },
        {
          nextOrder: dinner.nextOrder + 1,
          message: guestLabel(guest) + ' · ' + guest.portion.name,
        },
      );
    case 'cook': {
      const pickup = dinner.squirlez && guest.table !== null;
      return updateGuest(
        game,
        guest,
        { stage: 'cooked' },
        {
          carrying: pickup ? null : { kind: 'plate', id },
          pickup: pickup ? id : dinner.pickup,
          message: (pickup ? 'Ready for Squirlez · ' : 'Deliver · ') + guestLabel(guest),
        },
      );
    }
    case 'deliver':
      return deliver(game, guest, false);
    case 'sauce':
      return change(game, {
        carrying: { kind: 'sauce', id },
        message: 'Soy sauce · ' + guestLabel(guest),
      });
    case 'decline':
      return updateGuest(game, guest, { stage: 'served' }, { message: 'No sauce today.' });
    default:
      return game;
  }
}

function dispatch(d: Dinner): Dinner['trip'] {
  if (!d.squirlez) return null;
  const start = d.remainingMs;
  if (d.pickup !== null) return { kind: 'plate', id: d.pickup, start };
  const sauce = d.guests.find((g) => g.stage === 'sauce' && g.id !== d.carrying?.id);
  if (sauce) return { kind: 'sauce', id: sauce.id, start };
  const dirty = d.guests.find((g) => finished(d, g));
  if (dirty) return { kind: 'clear', id: dirty.id, start };
  const order = d.guests.find((g) => g.stage === 'waiting');
  return order ? { kind: 'order', id: order.id, start } : null;
}
export function tripMs(trip: NonNullable<Dinner['trip']>) {
  return trip.kind === 'plate' ? 2200 : trip.kind === 'sauce' ? 1800 : 1400;
}
const STAFF_MS = 3000;
export function advanceDinner(game: DinnerGame, elapsedMs: number): DinnerGame {
  const { dinner } = game;
  if (dinner.status !== 'open' || !Number.isFinite(elapsedMs) || elapsedMs <= 0) return game;
  const left = dinner.remainingMs - elapsedMs;
  while (game.dinner.remainingMs > left) {
    const d = game.dinner;
    const trip = d.trip ?? dispatch(d);
    const staff = d.moomoo ? (Math.ceil(d.remainingMs / STAFF_MS) - 1) * STAFF_MS : -Infinity;
    const arrival = trip ? trip.start - tripMs(trip) : -Infinity;
    const remainingMs = Math.max(left, staff, arrival);
    if (remainingMs <= 0) return closeDinner(game);
    game = change(game, { remainingMs, trip });
    if (trip && remainingMs === arrival) {
      const g = d.guests.find((g) => g.id === trip.id)!;
      game = change(game, { server: serviceSpot(d, g), trip: null });
      if (trip.kind === 'clear')
        game = change(game, {
          guests: d.guests.filter((o) => o.table !== g.table),
          message: 'Squirlez cleared the table.',
        });
      else if (trip.kind === 'order') game = dinnerAction(game, { kind: 'order', id: g.id });
      else game = deliver(game, g, true);
    }
    if (game.dinner.status === 'open' && remainingMs === staff) {
      const option = receptionOption(game);
      if (option) game = dinnerAction(game, option.action);
    }
    if (game.dinner.status === 'soldOut') return game;
  }
  return game;
}

function positive(n: number) {
  return Number.isSafeInteger(n) && n > 0;
}

function matches(portion: Portion, recipes: Portion[]) {
  return recipes.some(
    (dish) =>
      dish.name === portion?.name &&
      dish.price === portion.price &&
      Array.isArray(portion.needs) &&
      dish.needs.length === portion.needs.length &&
      dish.needs.every((food, i) => food === portion.needs[i]),
  );
}

/** The same plate can't be in two paws or both paid and still reserved. */
function validOrders(dinner: Dinner, game: GameState) {
  const { guests, carrying, pickup, nextId, nextOrder, tables, squirlez } = dinner;
  const recipes = recipesFor(game.farm.day);
  let stock = stockAt(game);
  const orders = new Set<number>();
  let previous = 0;
  let waiting = 0;
  let paid = nextId - 1;
  let held = false;
  let ready = false;
  for (const guest of guests) {
    if (
      !guest ||
      !positive(guest.id) ||
      guest.id <= previous ||
      guest.id >= nextId ||
      guest.look !== look(guest.id) ||
      !matches(guest.portion, recipes)
    )
      return false;
    const { id, stage, table, chair, order } = guest;
    previous = id;
    if (table === null) {
      if (id % 4 !== 3 || chair !== 0 || stage === 'waiting' || !unpaid(guest)) return false;
    } else if (
      !Number.isInteger(table) ||
      !tables[table] ||
      id % 4 === 3 ||
      chair !== Number(id % 4 === 2)
    )
      return false;
    if (stage === 'waiting') {
      if (order !== null) return false;
      waiting++;
    } else {
      if (
        !['ordered', 'cooked', 'sauce', 'served'].includes(stage) ||
        order === null ||
        !positive(order) ||
        order >= nextOrder ||
        orders.has(order)
      )
        return false;
      orders.add(order);
    }
    if (unpaid(guest)) {
      if (id === 1 && guest.portion.name !== nightmare.name && reserve(stock, nightmare))
        return false;
      const left = reserve(stock, guest.portion);
      if (!left) return false;
      stock = left;
      paid--;
    }
    if (stage === 'sauce' && id % 4 !== 1) return false;
    if (stage === 'cooked') {
      if (squirlez && table !== null) {
        if (id !== pickup) return false;
        ready = true;
      } else if (carrying?.id !== id || carrying.kind !== 'plate') return false;
    }
    if (carrying?.id === id) {
      if (
        id === pickup ||
        !(
          (stage === 'sauce' && carrying.kind === 'sauce') ||
          (stage === 'cooked' && carrying.kind === 'plate')
        )
      )
        return false;
      held = true;
    }
  }
  if (
    held !== (carrying !== null) ||
    ready !== (pickup !== null) ||
    nextOrder !== nextId - waiting ||
    paid > game.farm.meals ||
    guests.filter((g) => g.table === null).length > 1
  )
    return false;
  for (let table = 0; table < tables.length; table++) {
    const party = guests.filter((g) => g.table === table);
    if (!party.length) continue;
    const [first, second] = party;
    if (
      party.length > 2 ||
      first!.chair !== 0 ||
      (!second && first!.id % 4 === 1 && nextId !== first!.id + 1) ||
      (second && (second.chair !== 1 || second.id !== first!.id + 1))
    )
      return false;
  }
  const pending = oldestOrder(dinner);
  if (
    pending &&
    guests.some((g) => g.stage !== 'ordered' && g.order !== null && g.order > pending.order!)
  )
    return false;
  const hasFood = recipes.some((dish) => reserve(stock, dish));
  // A pair can shrink to one only on a later night with just one meal left.
  if (nextId % 4 === 2 && (hasFood || (nextId === 2 && !dinner.completedDay))) return false;
  if (dinner.status === 'soldOut') return !guests.length && paid > 0 && !hasFood;
  if (nextId === 1 && !dinner.completedDay)
    return portions(stock, game.farm.day, true, true).length === 2;
  return guests.some(unpaid) || hasFood;
}

export function validDinner(raw: unknown, game: GameState): raw is Dinner {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const d = raw as Dinner;
  if (
    !Number.isFinite(d.server?.x) ||
    !Number.isFinite(d.server?.y) ||
    d.server.x < 25 ||
    d.server.x > 615 ||
    d.server.y < 101 ||
    d.server.y > 330
  )
    return false;
  if (d.trip !== null) {
    const j = d.trip;
    if (
      !j ||
      !d.squirlez ||
      d.status !== 'open' ||
      !Array.isArray(d.guests) ||
      !Number.isFinite(j.start) ||
      j.start > DINNER_MS ||
      j.start < d.remainingMs ||
      j.start - d.remainingMs >= tripMs(j)
    )
      return false;
    const g = d.guests.find((g) => g?.id === j.id);
    if (
      !g ||
      g.table === null ||
      !(j.kind === 'plate'
        ? d.pickup === g.id
        : j.kind === 'order'
          ? g.stage === 'waiting'
          : j.kind === 'clear'
            ? d.guests.every((o) => o && (o.table !== g.table || o.stage === 'served'))
            : j.kind === 'sauce' && g.stage === 'sauce' && d.carrying?.id !== g.id)
    )
      return false;
  }
  if (
    !Number.isSafeInteger(d.completedDay) ||
    d.completedDay < 0 ||
    d.completedDay > game.farm.day ||
    typeof d.message !== 'string' ||
    typeof d.moomoo !== 'boolean' ||
    typeof d.squirlez !== 'boolean' ||
    !Array.isArray(d.tables) ||
    !d.tables.length ||
    d.tables.length > tableSlots.length ||
    !fits(d.tables) ||
    (!d.completedDay &&
      (dinnerSpend(d) ||
        d.tables[0]!.x !== tableSlots[4]!.x ||
        d.tables[0]!.y !== tableSlots[4]!.y)) ||
    (d.completedDay && !game.farm.owned.includes('restaurant')) ||
    !Array.isArray(d.guests) ||
    d.guests.length > d.tables.length * 2 + 1 ||
    !positive(d.nextId) ||
    !positive(d.nextOrder)
  )
    return false;
  if (d.status === 'closed')
    return (
      d.serviceDay === 0 &&
      d.remainingMs === 0 &&
      !d.guests.length &&
      d.nextId === 1 &&
      d.nextOrder === 1 &&
      d.carrying === null &&
      d.pickup === null
    );
  return (
    (d.status === 'open' || d.status === 'soldOut') &&
    game.farm.owned.includes('restaurant') &&
    game.farm.remainingMs === 0 &&
    d.serviceDay === game.farm.day &&
    d.completedDay < d.serviceDay &&
    Number.isFinite(d.remainingMs) &&
    d.remainingMs > 0 &&
    d.remainingMs <= DINNER_MS &&
    validOrders(d, game)
  );
}
