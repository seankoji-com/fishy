/**
 * Saved progress. Only lasting progress is stored: a line that was in the
 * water is not, and neither are walks or customers. A carried catch always
 * returns to the edge. With empty paws only a night visit resumes there.
 *
 * Storage can be missing, full or blocked (private windows, embedded views).
 * Every access is wrapped, and the game plays the same without it.
 */
import { validDinner } from './dinner';
import { APPLES, BED_COUNT, DAY_MS, newFarm, validFarm, type Farm } from './farm';
import { newKitten, validKitten } from './house';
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
export const SAVE_VERSION = 18;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SaveData {
  readonly farm: Farm;
  readonly westont: GameState['westont'];
  readonly dinner: GameState['dinner'];
  readonly v: number;
  readonly onPier: boolean;
  readonly coins: number;
  readonly dockSpend: number;
  readonly basket: Basket;
  readonly canes: number;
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
    westont: state.westont,
    dinner: state.dinner,
    onPier: state.onPier,
    farm: state.farm,
    coins: state.coins,
    dockSpend: state.dockSpend,
    basket: { ...state.basket },
    canes: state.canes,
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
    typeof raw.v !== 'number' ||
    !Number.isInteger(raw.v) ||
    raw.v < 1 ||
    raw.v > SAVE_VERSION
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
  } else if (raw.v >= 6) {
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
  // Version 14 added pier visits. Version 15 keeps the whole evening in one snapshot.
  if (raw.v < 15)
    farm = {
      ...farm,
      fridge: [],
      storedApples: 0,
      meals: 0,
      insideHouse: false,
      kitten: newKitten(),
    };
  if (raw.v < 17 && farm.kitten && typeof farm.kitten === 'object')
    farm = { ...farm, kitten: { ...farm.kitten, fed: false } };
  // Version 18 moved animals into the barn.
  if (raw.v < 18) farm = { ...farm, animals: [], poo: 0 };
  if (
    typeof farm.insideHouse !== 'boolean' ||
    !validKitten(farm.kitten) ||
    (!farm.house && (farm.insideHouse || farm.kitten.name))
  )
    return null;
  // Only real fish live in the breeding boxes.
  if (farm.boxes.some((box) => box.broods.some((brood) => !isFish(brood.kind)))) return null;
  const canes = raw.v < 15 ? 0 : raw.canes;
  if (!isCount(canes)) return null;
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
  if (raw.v >= 14 && typeof raw.onPier !== 'boolean') return null;
  const onPier = !!carrying || (farm.remainingMs === 0 && raw.v >= 14 && raw.onPier === true);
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
      fish !== 'seal' &&
      (basket[fish] || caught[fish]) &&
      (spotFor(fish) === 'ocean' ? !seaRod : upgrades < 2)
    )
      return null;
  }
  const game: GameState = {
    ...initialState(now),
    onPier,
    farm,
    coins: raw.coins,
    dockSpend,
    basket,
    canes,
    hasStall: raw.hasStall,
    seaRod,
    hasRod: raw.hasRod,
    spot: raw.spot,
    caught,
    ordersFilled: raw.ordersFilled,
    best,
    carrying,
  };
  if (raw.v < 15) return game;
  const { westont } = raw;
  // Version 16 introduced waiter trips. Preserve in-flight deliveries from that version.
  const dinner =
    raw.v === 15 &&
    raw.dinner &&
    typeof raw.dinner === 'object' &&
    'pickup' in raw.dinner &&
    'remainingMs' in raw.dinner
      ? { ...raw.dinner, server: { x: 605, y: 121 }, trip: null }
      : raw.dinner;
  if (westont !== null && westont !== 'room' && westont !== 'path') return null;
  if (farm.insideHouse && (onPier || westont)) return null;
  if (westont && (farm.remainingMs || onPier)) return null;
  if (westont === 'room' && !farm.owned.includes('restaurant')) return null;
  if (!validDinner(dinner, game) || (dinner.status !== 'closed' && westont !== 'room')) return null;
  return { ...game, westont, dinner };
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

type SaveStatus = 'empty' | 'loaded' | 'newer' | 'unreadable' | 'unavailable' | 'changed';

/** Read the game and its comparison text together. Only a successful null read means empty. */
export function openSave(storage: StorageLike | null, now = 0) {
  let status: SaveStatus = 'unavailable';
  let baseline: string | null = null;
  let loaded: GameState | null = null;
  if (storage) {
    try {
      baseline = storage.getItem(SAVE_KEY);
      if (baseline === null) status = 'empty';
      else {
        status = 'unreadable';
        const raw: unknown = JSON.parse(baseline);
        if (
          isRecord(raw) &&
          typeof raw.v === 'number' &&
          Number.isSafeInteger(raw.v) &&
          raw.v > SAVE_VERSION
        )
          status = 'newer';
        else {
          loaded = fromSave(raw, now);
          if (loaded) status = 'loaded';
        }
      }
    } catch {
      // Keep the failure at the step that failed: storage access or decoding.
    }
  }

  // This detects observed changes. Two tabs can still race between getItem and setItem
  // and replace a whole snapshot. Never adopt a different baseline without a reload.
  function current(): boolean {
    if (!storage || (status !== 'empty' && status !== 'loaded')) return false;
    try {
      if (storage.getItem(SAVE_KEY) === baseline) return true;
      status = 'changed';
    } catch {
      status = 'unavailable';
    }
    return false;
  }

  return {
    loaded,
    get status(): SaveStatus {
      return status;
    },
    differs: (snapshot: string) => baseline !== snapshot,
    current,
    write(snapshot: string): boolean {
      if (!storage || !current()) return false;
      try {
        storage.setItem(SAVE_KEY, snapshot);
        baseline = snapshot;
        status = 'loaded';
        return true;
      } catch {
        status = 'unavailable';
        return false;
      }
    },
  };
}

export function loadGame(storage: StorageLike | null, now = 0): GameState | null {
  return openSave(storage, now).loaded;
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
