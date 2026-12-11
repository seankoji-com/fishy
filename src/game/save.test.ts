import { describe, expect, it } from 'vitest';
import { cast, initialState, type GameState } from './rules';
import {
  SAVE_KEY,
  clearSave,
  fromSave,
  loadGame,
  saveGame,
  toSave,
  type StorageLike,
} from './save';

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

const brokenStorage: StorageLike = {
  getItem() {
    throw new Error('blocked');
  },
  setItem() {
    throw new Error('quota');
  },
  removeItem() {
    throw new Error('blocked');
  },
};

const progress: GameState = {
  ...initialState(),
  coins: 7,
  basket: { minnow: 2, buttonfish: 1 },
  hasStall: true,
  hasRod: true,
  spot: 'deep',
  caught: { minnow: 8, buttonfish: 3 },
  ordersFilled: 2,
};

describe('saving', () => {
  it('round-trips progress', () => {
    const storage = memoryStorage();
    expect(saveGame(storage, progress)).toBe(true);
    expect(storage.data.has(SAVE_KEY)).toBe(true);
    expect(loadGame(storage)).toEqual(progress);
  });

  it('does not save a line that is in the water', () => {
    const storage = memoryStorage();
    const waiting = cast(progress, 100, () => 0.5);
    saveGame(storage, waiting);
    const loaded = loadGame(storage);
    expect(loaded?.phase).toEqual({ kind: 'idle' });
    expect(loaded?.lastOutcome).toBeNull();
    expect(loaded?.coins).toBe(7);
  });

  it('has nothing to load on a first visit', () => {
    expect(loadGame(memoryStorage())).toBeNull();
  });

  it('clears the save', () => {
    const storage = memoryStorage();
    saveGame(storage, progress);
    expect(clearSave(storage)).toBe(true);
    expect(loadGame(storage)).toBeNull();
  });

  it('works without storage', () => {
    expect(loadGame(null)).toBeNull();
    expect(saveGame(null, progress)).toBe(false);
    expect(clearSave(null)).toBe(false);
  });

  it('survives storage that throws', () => {
    expect(loadGame(brokenStorage)).toBeNull();
    expect(saveGame(brokenStorage, progress)).toBe(false);
    expect(clearSave(brokenStorage)).toBe(false);
  });

  it('ignores a save that is not valid JSON', () => {
    const storage = memoryStorage();
    storage.setItem(SAVE_KEY, '{not json');
    expect(loadGame(storage)).toBeNull();
  });

  it('rejects damaged or edited saves', () => {
    const good = toSave(progress);
    expect(fromSave(good)).toEqual(progress);
    expect(fromSave(null)).toBeNull();
    expect(fromSave('fish')).toBeNull();
    expect(fromSave([])).toBeNull();
    expect(fromSave({ ...good, v: 2 })).toBeNull();
    expect(fromSave({ ...good, coins: -1 })).toBeNull();
    expect(fromSave({ ...good, coins: 1.5 })).toBeNull();
    expect(fromSave({ ...good, coins: '6' })).toBeNull();
    expect(fromSave({ ...good, coins: Number.POSITIVE_INFINITY })).toBeNull();
    expect(fromSave({ ...good, basket: { minnow: 1 } })).toBeNull();
    expect(fromSave({ ...good, hasStall: 'yes' })).toBeNull();
    expect(fromSave({ ...good, spot: 'far' })).toBeNull();
    expect(fromSave({ ...good, ordersFilled: null })).toBeNull();
    // The deep spot and Buttonfish need the rod.
    expect(fromSave({ ...good, hasRod: false })).toBeNull();
    expect(
      fromSave({ ...good, hasRod: false, spot: 'near', basket: { minnow: 0, buttonfish: 1 } }),
    ).toBeNull();
  });
});
