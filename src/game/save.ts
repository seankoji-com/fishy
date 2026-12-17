/**
 * Saved progress. Only lasting progress is stored: a line that was in the
 * water is not, and neither are the customers. A reload starts with the cat
 * standing at the edge of the dock, holding its fish if it was carrying one,
 * and with a new queue on the way.
 *
 * Storage can be missing, full or blocked (private windows, embedded views).
 * Every access is wrapped, and the game plays the same without it.
 */
import { APPLES, BED_COUNT, DAY_MS, newFarm, validFarm, type Farm } from './farm';
import {
  SIZE_CM,
  spotFor,
  FISH_IDS,
  isFish,
  initialState,
  type Basket,
  type Catch,
  type FishId,
  type GameState,
  type SpotId,
} from './rules';

/** The key keeps its first name so that saves from version 1 are found. */
export const SAVE_KEY = 'fishy.save.v1';
/**
 * Version 1 had no personal bests, and version 2 had no fish in the cat's
 * paw. Version 3 predates the farm. Version 4 gardens
 * keep their progress and receive the expanded patch.
 */
export const SAVE_VERSION = 13;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SaveData {
  readonly farm: Farm;
  readonly v: number;
  readonly coins: number;
  readonly dockSpend: number;
  readonly basket: Basket;
  readonly hasStall: boolean;
  readonly seaRod: boolean;
  readonly hasRod: boolean;
  readonly spot: SpotId;
  readonly caught: Basket;
  readonly ordersFilled: number;
  /** Biggest fish of each kind, in centimetres. Since version 2. */
  readonly best: Basket;
  /** The landed fish the cat has not put in the bucket yet. Since version 3. */
  readonly carrying: Catch | null;
}

export function toSave(state: GameState): SaveData {
  return {
    v: SAVE_VERSION,
    farm: state.farm,
    coins: state.coins,
    dockSpend: state.dockSpend,
    basket: { ...state.basket },
    hasStall: state.hasStall,
    seaRod: state.seaRod,
    hasRod: state.hasRod,
    spot: state.spot,
    caught: { ...state.caught },
    ordersFilled: state.ordersFilled,
    best: { ...state.best },
    carrying: state.carrying ? { fish: state.carrying.fish, sizeCm: state.carrying.sizeCm } : null,
  };
}

/**
 * Rebuild a state from parsed save data, or null if it is not a valid save.
 * `now` is the game time the restored game starts at.
 */
export function fromSave(raw: unknown, now = 0): GameState | null {
  if (
    !isRecord(raw) ||
    (raw.v !== 1 &&
      raw.v !== 2 &&
      raw.v !== 3 &&
      raw.v !== 4 &&
      raw.v !== 5 &&
      raw.v !== 6 &&
      raw.v !== 7 &&
      raw.v !== 8 &&
      raw.v !== 9 &&
      raw.v !== 10 &&
      raw.v !== 11 &&
      raw.v !== 12 &&
      raw.v !== SAVE_VERSION)
  )
    return null;
  let farm = newFarm();
  if (raw.v === 4) {
    if (!validFarm(raw.farm, 4)) return null;
    const old = raw.farm;

    farm = {
      ...old,
      pets: [],
      housePaid: false,
      plots: [...old.plots, ...Array(BED_COUNT - old.plots.length).fill(null)],
    };
  } else if (raw.v === 5) {
    if (!validFarm(raw.farm, 5)) return null;
    const { queen, ...rest } = raw.farm as Farm & { queen: boolean };
    farm = { ...rest, pets: queen ? ['queen'] : [] };
  } else if (
    raw.v === 6 ||
    raw.v === 7 ||
    raw.v === 8 ||
    raw.v === 9 ||
    raw.v === 10 ||
    raw.v === 11 ||
    raw.v === 12 ||
    raw.v === SAVE_VERSION
  ) {
    if (!validFarm(raw.farm, raw.v)) return null;
    farm = raw.farm;
  }
  if (raw.v < 7) farm = { ...farm, haul: null };
  if (raw.v < 8) {
    farm = {
      ...farm,
      remainingMs: farm.sales === 6 ? 0 : DAY_MS,
      upgradeSpend: 0,
      earnings: 0,
      owned: farm.pets.length > 2 ? ['pond', 'largePond'] : farm.pets.length > 1 ? ['pond'] : [],
    };
  }
  if (raw.v < 9) {
    // Earlier upgraded yards included a barn, two chickens and the tree.
    const house = farm.plots.length > 0;
    farm = {
      ...farm,
      house,
      chickens: house ? 2 : 0,
      apples: house ? APPLES : 0,
      seedSpend: 0,
      owned: house ? [...farm.owned, 'barn', 'tree'] : farm.owned,
    };
  }
  if (raw.v < 10) {
    // Stagger existing hens without rolling new dice on every reload.
    farm = { ...farm, eggs: 0, layIn: Array.from({ length: farm.chickens }, (_, i) => i + 1) };
  }
  // Before version 12 eggs went straight into the cat's basket at dawn, and
  // the garden grew only carrots and melons.
  if (raw.v < 12)
    farm = { ...farm, laid: 0, capsicums: 0, cucumbers: 0, bananas: 0, boxes: [{ broods: [] }] };
  // Only real fish live in the breeding boxes.
  if (farm.boxes.some((box) => box.broods.some((brood) => !isFish(brood.kind)))) return null;
  const basket = readBasket(raw.basket);
  const caught = readBasket(raw.caught);
  const best = raw.v === 1 ? { minnow: 0, buttonfish: 0 } : readBasket(raw.best);
  if (!isCount(raw.coins) || !isCount(raw.ordersFilled) || !basket || !caught || !best) return null;
  if (typeof raw.hasStall !== 'boolean' || typeof raw.hasRod !== 'boolean') return null;
  // Older players paid six for each upgrade. Preserve that credit on the reef.
  const upgrades = Number(raw.hasStall) + Number(raw.hasRod);
  const dockSpend = raw.v < 11 ? upgrades * 6 : raw.dockSpend;
  if (
    !isCount(dockSpend) ||
    (dockSpend !== upgrades * 6 && !(upgrades > 0 && dockSpend === upgrades * 6 - 3))
  )
    return null;
  if (upgrades < 2 && farm.pets.some((id) => id === 'king' || id === 'octopus')) return null;
  const seaRod = raw.v < 13 ? false : raw.seaRod;
  if (typeof seaRod !== 'boolean' || (seaRod && !raw.hasRod)) return null;
  if (raw.spot !== 'near' && raw.spot !== 'deep' && !(seaRod && raw.spot === 'ocean')) return null;
  // Buttonfish and the deep spot both need the rod; a save that says
  // otherwise has been edited or damaged.
  if (!raw.hasRod && (raw.spot === 'deep' || basket.buttonfish > 0)) return null;
  const carrying = raw.v >= 3 ? readCatch(raw.carrying) : null;
  if (carrying === undefined) return null;
  // A carried fish was caught, and a Buttonfish needs the rod.
  if (carrying && !caught[carrying.fish]) return null;
  if (carrying?.fish === 'buttonfish' && !raw.hasRod) return null;
  // A fish in a breeding box was caught first, so its kind is in the catch record.
  if (farm.boxes.some((box) => box.broods.some((brood) => !caught[brood.kind as FishId])))
    return null;
  // A best needs a catch behind it, and no fish is bigger than its kind gets.
  for (const fish of FISH_IDS) {
    const size = best[fish] ?? 0;
    if (size > SIZE_CM[fish][1] || (size > 0 && !caught[fish])) return null;
    if (
      fish !== 'minnow' &&
      fish !== 'buttonfish' &&
      (basket[fish] || caught[fish]) &&
      (spotFor(fish) === 'ocean' ? !seaRod : upgrades < 2)
    )
      return null;
  }
  return {
    ...initialState(now),
    farm,
    coins: raw.coins,
    dockSpend,
    basket,
    hasStall: raw.hasStall,
    seaRod,
    hasRod: raw.hasRod,
    spot: raw.spot,
    caught,
    ordersFilled: raw.ordersFilled,
    best,
    carrying,
  };
}

/** The carried fish, null for none, or undefined if the save is damaged. */
function readCatch(raw: unknown): Catch | null | undefined {
  if (raw === null) return null;
  if (!isRecord(raw) || !isFish(raw.fish)) return undefined;
  const [smallest, biggest] = SIZE_CM[raw.fish];
  if (!isCount(raw.sizeCm) || raw.sizeCm < smallest || raw.sizeCm > biggest) return undefined;
  return { fish: raw.fish, sizeCm: raw.sizeCm };
}

function readBasket(raw: unknown): Basket | null {
  if (!isRecord(raw) || !isCount(raw.minnow) || !isCount(raw.buttonfish)) return null;
  const result: { -readonly [K in keyof Basket]: Basket[K] } = {
    minnow: raw.minnow,
    buttonfish: raw.buttonfish,
  };
  for (const id of FISH_IDS) {
    if (!Object.hasOwn(raw, id)) continue;
    const count = raw[id];
    if (!isCount(count)) return null;
    result[id] = count;
  }
  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function loadGame(storage: StorageLike | null, now = 0): GameState | null {
  if (!storage) return null;
  try {
    const text = storage.getItem(SAVE_KEY);
    if (text === null) return null;
    return fromSave(JSON.parse(text), now);
  } catch {
    return null;
  }
}

/** Returns false when the save could not be written. */
export function saveGame(storage: StorageLike | null, state: GameState): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(toSave(state)));
    return true;
  } catch {
    return false;
  }
}

export function clearSave(storage: StorageLike | null): boolean {
  if (!storage) return false;
  try {
    storage.removeItem(SAVE_KEY);
    return true;
  } catch {
    return false;
  }
}
