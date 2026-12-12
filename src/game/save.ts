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
  initialState,
  type Basket,
  type Catch,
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
export const SAVE_VERSION = 10;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SaveData {
  readonly farm: Farm;
  readonly v: number;
  readonly coins: number;
  readonly basket: Basket;
  readonly hasStall: boolean;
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
    basket: { minnow: state.basket.minnow, buttonfish: state.basket.buttonfish },
    hasStall: state.hasStall,
    hasRod: state.hasRod,
    spot: state.spot,
    caught: { minnow: state.caught.minnow, buttonfish: state.caught.buttonfish },
    ordersFilled: state.ordersFilled,
    best: { minnow: state.best.minnow, buttonfish: state.best.buttonfish },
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
  } else if (raw.v === 6 || raw.v === 7 || raw.v === 8 || raw.v === 9 || raw.v === SAVE_VERSION) {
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
  const basket = readBasket(raw.basket);
  const caught = readBasket(raw.caught);
  const best = raw.v === 1 ? { minnow: 0, buttonfish: 0 } : readBasket(raw.best);
  if (!isCount(raw.coins) || !isCount(raw.ordersFilled) || !basket || !caught || !best) return null;
  if (typeof raw.hasStall !== 'boolean' || typeof raw.hasRod !== 'boolean') return null;
  if (raw.spot !== 'near' && raw.spot !== 'deep') return null;
  // Buttonfish and the deep spot both need the rod; a save that says
  // otherwise has been edited or damaged.
  if (!raw.hasRod && (raw.spot === 'deep' || basket.buttonfish > 0)) return null;
  const carrying = raw.v >= 3 ? readCatch(raw.carrying) : null;
  if (carrying === undefined) return null;
  // A carried fish was caught, and a Buttonfish needs the rod.
  if (carrying && caught[carrying.fish] === 0) return null;
  if (carrying?.fish === 'buttonfish' && !raw.hasRod) return null;
  // A best needs a catch behind it, and no fish is bigger than its kind gets.
  for (const fish of ['minnow', 'buttonfish'] as const) {
    if (best[fish] > SIZE_CM[fish][1] || (best[fish] > 0 && caught[fish] === 0)) return null;
  }
  return {
    ...initialState(now),
    farm,
    coins: raw.coins,
    basket,
    hasStall: raw.hasStall,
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
  if (!isRecord(raw) || (raw.fish !== 'minnow' && raw.fish !== 'buttonfish')) return undefined;
  const [smallest, biggest] = SIZE_CM[raw.fish];
  if (!isCount(raw.sizeCm) || raw.sizeCm < smallest || raw.sizeCm > biggest) return undefined;
  return { fish: raw.fish, sizeCm: raw.sizeCm };
}

function readBasket(raw: unknown): Basket | null {
  if (!isRecord(raw) || !isCount(raw.minnow) || !isCount(raw.buttonfish)) return null;
  return { minnow: raw.minnow, buttonfish: raw.buttonfish };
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
