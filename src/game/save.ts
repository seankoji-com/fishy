/**
 * Saved progress. Only lasting progress is stored: a line that was in the
 * water is not, so a reload always starts with the cat standing on the dock.
 *
 * Storage can be missing, full or blocked (private windows, embedded views).
 * Every access is wrapped, and the game plays the same without it.
 */
import { SIZE_CM, initialState, type Basket, type GameState, type SpotId } from './rules';

/** The key keeps its first name so that saves from version 1 are found. */
export const SAVE_KEY = 'fishy.save.v1';
/**
 * Version 1 had no personal bests. A version 1 save still loads, with no
 * bests yet; it is written back as version 2 the next time the game saves.
 */
export const SAVE_VERSION = 2;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SaveData {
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
}

export function toSave(state: GameState): SaveData {
  return {
    v: SAVE_VERSION,
    coins: state.coins,
    basket: { minnow: state.basket.minnow, buttonfish: state.basket.buttonfish },
    hasStall: state.hasStall,
    hasRod: state.hasRod,
    spot: state.spot,
    caught: { minnow: state.caught.minnow, buttonfish: state.caught.buttonfish },
    ordersFilled: state.ordersFilled,
    best: { minnow: state.best.minnow, buttonfish: state.best.buttonfish },
  };
}

/** Rebuild a state from parsed save data, or null if it is not a valid save. */
export function fromSave(raw: unknown): GameState | null {
  if (!isRecord(raw) || (raw.v !== 1 && raw.v !== SAVE_VERSION)) return null;
  const basket = readBasket(raw.basket);
  const caught = readBasket(raw.caught);
  const best = raw.v === 1 ? { minnow: 0, buttonfish: 0 } : readBasket(raw.best);
  if (!isCount(raw.coins) || !isCount(raw.ordersFilled) || !basket || !caught || !best) return null;
  if (typeof raw.hasStall !== 'boolean' || typeof raw.hasRod !== 'boolean') return null;
  if (raw.spot !== 'near' && raw.spot !== 'deep') return null;
  // Buttonfish and the deep spot both need the rod; a save that says
  // otherwise has been edited or damaged.
  if (!raw.hasRod && (raw.spot === 'deep' || basket.buttonfish > 0)) return null;
  // A best needs a catch behind it, and no fish is bigger than its kind gets.
  for (const fish of ['minnow', 'buttonfish'] as const) {
    if (best[fish] > SIZE_CM[fish][1] || (best[fish] > 0 && caught[fish] === 0)) return null;
  }
  return {
    ...initialState(),
    coins: raw.coins,
    basket,
    hasStall: raw.hasStall,
    hasRod: raw.hasRod,
    spot: raw.spot,
    caught,
    ordersFilled: raw.ordersFilled,
    best,
  };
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

export function loadGame(storage: StorageLike | null): GameState | null {
  if (!storage) return null;
  try {
    const text = storage.getItem(SAVE_KEY);
    if (text === null) return null;
    return fromSave(JSON.parse(text));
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
