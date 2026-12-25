import { describe, expect, it } from 'vitest';
import {
  FIRST_CUSTOMER_MS,
  cast,
  hook,
  initialState,
  startShift,
  tick,
  walkHome,
  type GameState,
} from './rules';
import {
  SAVE_KEY,
  SAVE_VERSION,
  clearSave,
  fromSave,
  loadGame,
  openSave,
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
  dockSpend: 12,
  basket: { minnow: 2, buttonfish: 1 },
  hasStall: true,
  hasRod: true,
  spot: 'deep',
  caught: { minnow: 8, buttonfish: 3 },
  ordersFilled: 2,
  best: { minnow: 11, buttonfish: 24 },
};

describe('saving', () => {
  it('starts the waiter by the kitchen on a version 15 save', () => {
    const save = toSave(progress);
    expect(
      fromSave({ ...save, v: 15, dinner: { ...save.dinner, server: undefined, trip: undefined } })
        ?.dinner,
    ).toEqual(progress.dinner);
  });
  it('gives old saves an empty fridge, then saves the Westont path and ingredients together', () => {
    const old = {
      ...toSave(progress),
      v: 13,
      farm: { ...progress.farm, fridge: undefined, storedApples: undefined, meals: undefined },
    };
    const restored = fromSave(old)!;
    expect(restored.farm).toMatchObject({ fridge: [], storedApples: 0, meals: 0 });
    const save = toSave({
      ...restored,
      westont: 'path',
      farm: {
        ...restored.farm,
        remainingMs: 0,
        house: true,
        owned: ['tree', 'suit', 'restaurant'],
        storedApples: 3,
        fridge: ['kelp', 'kelp', 'kelp', 'prawn', 'prawn'],
      },
    });
    expect(fromSave(save)).toMatchObject({ westont: 'path', farm: save.farm });
    for (const fridge of [['sardine'], null, 2])
      expect(fromSave({ ...save, farm: { ...save.farm, fridge } })).toBeNull();
    expect(fromSave({ ...save, westont: 'beach' })).toBeNull();
    expect(fromSave({ ...save, farm: { ...save.farm, remainingMs: 10 } })).toBeNull();
    expect(fromSave({ ...save, dinner: {} })).toBeNull();
  });

  it('migrates version 13 by the catch in the paw and validates the new flag', () => {
    const old = {
      ...toSave(progress),
      v: 13,
      onPier: undefined,
      farm: { ...progress.farm, remainingMs: 0 },
    };
    expect(fromSave(old)?.onPier).toBe(false);
    expect(fromSave({ ...old, carrying: { fish: 'minnow', sizeCm: 5 } })?.onPier).toBe(true);
    expect(fromSave({ ...old, v: 14 })).toBeNull();
    expect(fromSave({ ...old, v: 14, onPier: 1 })).toBeNull();
    expect(
      fromSave({
        ...old,
        v: 14,
        onPier: true,
        canes: undefined,
        dinner: undefined,
        westont: undefined,
      }),
    ).toMatchObject({ onPier: true, canes: 0, westont: null, dinner: { status: 'closed' } });
    expect(fromSave(toSave(startShift(progress, 0)))?.onPier).toBe(false);
  });

  it('restores night at the edge until departure saves the transfer and home together', () => {
    for (const carrying of [null, { fish: 'minnow' as const, sizeCm: 5 }]) {
      const night = startShift(
        { ...progress, carrying, farm: { ...progress.farm, remainingMs: 0 } },
        0,
      );
      const request = walkHome(night, 0);
      const restored = startShift(fromSave(toSave(request))!, 100);
      expect(restored).toMatchObject({
        onPier: true,
        carrying,
        walk: null,
        x: 100,
        farm: { remainingMs: 0 },
      });
      expect(tick(restored, 60000).crowd.queue).toEqual([]);
      const home = tick(walkHome(restored, 60000), 64000);
      expect(fromSave(toSave(home))).toMatchObject({
        onPier: false,
        westont: 'path',
        carrying: null,
        basket: { minnow: 2 + Number(!!carrying) },
      });
    }
  });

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

  it('does not save a fish that is still on the line', () => {
    const storage = memoryStorage();
    const waiting = cast(progress, 100, () => 0);
    if (waiting.phase.kind !== 'waiting') throw new Error('not waiting');
    const fight = hook(waiting, waiting.phase.biteAt + 10, () => 0);
    expect(fight.phase.kind).toBe('fighting');
    saveGame(storage, fight);
    expect(loadGame(storage)).toEqual(progress);
  });

  it('keeps version 13 progress and validates the new separate cane stock', () => {
    const saved = toSave({ ...progress, canes: 2 });
    expect(fromSave({ ...saved, v: 13, canes: undefined })).toEqual(progress);
    expect(fromSave(saved)?.canes).toBe(2);
    for (const canes of [undefined, -1, 0.5, '1', Number.MAX_SAFE_INTEGER + 1])
      expect(fromSave({ ...saved, canes })).toBeNull();
  });

  it('saves personal bests', () => {
    const storage = memoryStorage();
    saveGame(storage, progress);
    expect(JSON.parse(storage.data.get(SAVE_KEY) ?? '{}')).toMatchObject({
      v: SAVE_VERSION,
      best: { minnow: 11, buttonfish: 24 },
    });
    expect(loadGame(storage)?.best).toEqual({ minnow: 11, buttonfish: 24 });
  });

  it('loads a save from version 1, with no personal bests yet', () => {
    // Exactly what version 1 of the game wrote.
    const v1 = {
      v: 1,
      coins: 7,
      basket: { minnow: 2, buttonfish: 1 },
      hasStall: true,
      hasRod: true,
      spot: 'deep',
      caught: { minnow: 8, buttonfish: 3 },
      ordersFilled: 2,
    };
    const storage = memoryStorage();
    storage.setItem(SAVE_KEY, JSON.stringify(v1));
    const loaded = loadGame(storage);
    expect(loaded).toEqual({ ...progress, best: { minnow: 0, buttonfish: 0 } });
    // A version 1 save that is damaged is still rejected.
    expect(fromSave({ ...v1, coins: -1 })).toBeNull();
    expect(fromSave({ ...v1, hasRod: false })).toBeNull();

    // The next save writes the current version, in the same place.
    if (!loaded) throw new Error('the version 1 save did not load');
    saveGame(storage, loaded);
    expect(JSON.parse(storage.data.get(SAVE_KEY) ?? '{}')).toMatchObject({
      v: SAVE_VERSION,
      coins: 7,
      best: { minnow: 0, buttonfish: 0 },
      carrying: null,
    });
    expect(loadGame(storage)).toEqual(loaded);
  });

  it("loads a save from version 2, with nothing in the cat's paw", () => {
    // Exactly what version 2 of the game wrote.
    const v2 = {
      v: 2,
      coins: 7,
      basket: { minnow: 2, buttonfish: 1 },
      hasStall: true,
      hasRod: true,
      spot: 'deep',
      caught: { minnow: 8, buttonfish: 3 },
      ordersFilled: 2,
      best: { minnow: 11, buttonfish: 24 },
    };
    expect(fromSave(v2)).toEqual(progress);
    expect(fromSave({ ...v2, best: { minnow: 500, buttonfish: 0 } })).toBeNull();
    // A fish in the paw is not part of version 2, so it is not read from one.
    expect(fromSave({ ...v2, carrying: { fish: 'minnow', sizeCm: 7 } })?.carrying).toBeNull();
  });

  it('saves the fish the cat is carrying, and loads it back at the edge of the dock', () => {
    const storage = memoryStorage();
    const carrying: GameState = {
      ...progress,
      carrying: { fish: 'buttonfish', sizeCm: 20 },
      // Half way to the bucket when the page closed.
      x: 70,
      walk: { from: 100, since: 0, to: 46 },
      facing: -1,
    };
    saveGame(storage, carrying);
    const loaded = loadGame(storage);
    expect(loaded).toEqual({
      ...progress,
      onPier: true,
      carrying: { fish: 'buttonfish', sizeCm: 20 },
    });
    expect(loaded?.walk).toBeNull();
  });

  it('does not save the customers: a loaded game starts a new queue', () => {
    const storage = memoryStorage();
    const busy: GameState = {
      ...progress,
      crowd: {
        ...progress.crowd,
        queue: [{ id: 4, look: 1, order: 'pair', readyAt: 900 }],
        nextAt: 5000,
        nextId: 5,
      },
    };
    saveGame(storage, busy);
    expect(loadGame(storage)).toEqual(progress);
    // The first customer comes a few seconds after the game the save starts.
    expect(loadGame(storage, 40_000)?.crowd.nextAt).toBe(40_000 + FIRST_CUSTOMER_MS);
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
    expect(fromSave({ ...good, v: 0 })).toBeNull();
    expect(fromSave({ ...good, v: SAVE_VERSION + 1 })).toBeNull();
    expect(fromSave({ ...good, v: '3' })).toBeNull();
    expect(fromSave({ ...good, coins: -1 })).toBeNull();
    expect(fromSave({ ...good, coins: 1.5 })).toBeNull();
    expect(fromSave({ ...good, coins: '6' })).toBeNull();
    expect(fromSave({ ...good, coins: Number.POSITIVE_INFINITY })).toBeNull();
    expect(fromSave({ ...good, basket: { minnow: 1 } })).toBeNull();
    expect(fromSave({ ...good, hasStall: 'yes' })).toBeNull();
    expect(fromSave({ ...good, spot: 'far' })).toBeNull();
    expect(fromSave({ ...good, ordersFilled: null })).toBeNull();
    // Personal bests: whole centimetres, no bigger than the fish gets, and
    // only for a fish that has been caught.
    expect(fromSave({ ...good, best: undefined })).toBeNull();
    expect(fromSave({ ...good, best: { minnow: 7 } })).toBeNull();
    expect(fromSave({ ...good, best: { minnow: 7.5, buttonfish: 0 } })).toBeNull();
    expect(fromSave({ ...good, best: { minnow: -1, buttonfish: 0 } })).toBeNull();
    expect(fromSave({ ...good, best: { minnow: 500, buttonfish: 0 } })).toBeNull();
    expect(
      fromSave({
        ...good,
        caught: { minnow: 8, buttonfish: 0 },
        best: { minnow: 7, buttonfish: 20 },
      }),
    ).toBeNull();
    // The fish in the paw: a real kind and size, and one that was caught.
    expect(fromSave({ ...good, carrying: undefined })).toBeNull();
    expect(fromSave({ ...good, carrying: { fish: 'shark', sizeCm: 9 } })).toBeNull();
    expect(fromSave({ ...good, carrying: { fish: 'minnow', sizeCm: 99 } })).toBeNull();
    expect(fromSave({ ...good, carrying: { fish: 'minnow', sizeCm: 7.5 } })).toBeNull();
    expect(fromSave({ ...good, carrying: { fish: 'minnow' } })).toBeNull();
    expect(
      fromSave({
        ...good,
        caught: { minnow: 8, buttonfish: 0 },
        best: { minnow: 11, buttonfish: 0 },
        carrying: { fish: 'buttonfish', sizeCm: 20 },
      }),
    ).toBeNull();
    expect(fromSave({ ...good, carrying: { fish: 'minnow', sizeCm: 7 } })?.carrying).toEqual({
      fish: 'minnow',
      sizeCm: 7,
    });
    // The deep spot and Buttonfish need the rod.
    expect(fromSave({ ...good, hasRod: false })).toBeNull();
    expect(
      fromSave({ ...good, hasRod: false, spot: 'near', basket: { minnow: 0, buttonfish: 1 } }),
    ).toBeNull();
  });
});

describe('the barn in a save', () => {
  const stocked = {
    ...progress,
    farm: {
      ...progress.farm,
      house: true,
      owned: ['barn' as const],
      upgradeSpend: 10 + 16 + 8,
      animals: ['grump' as const, 'blob' as const],
      poo: 2,
    },
  };

  it('keeps the animals and the poo', () => {
    const storage = memoryStorage();
    expect(saveGame(storage, stocked)).toBe(true);
    expect(loadGame(storage)).toEqual(stocked);
  });

  it('gives a version 17 save an empty barn and no poo', () => {
    const save = toSave(stocked);
    const farm = { ...save.farm, upgradeSpend: 10, animals: undefined, poo: undefined };
    expect(fromSave({ ...save, v: 17, farm })?.farm).toMatchObject({ animals: [], poo: 0 });
    // Version 17 had no animals, so what they cost cannot be part of its spending.
    expect(fromSave({ ...save, v: 17, farm: { ...farm, upgradeSpend: 11 } })).toBeNull();
  });

  it.each<[string, object]>([
    ['no list of animals', { animals: undefined }],
    ['animals that are not a list', { animals: 'pig' }],
    ['an unknown animal', { animals: ['grump', 'dragon'] }],
    ['the same animal twice', { animals: ['grump', 'grump'] }],
    ['animals without the barn', { owned: [], upgradeSpend: 0 }],
    ['no poo count', { poo: undefined }],
    ['poo below nothing', { poo: -1 }],
    ['half a poo', { poo: 0.5 }],
    ['too much poo', { poo: 4 }],
    ['poo without the grump', { animals: ['blob'], upgradeSpend: 18 }],
    ['more spent than the animals cost', { upgradeSpend: 35 }],
  ])('refuses a save with %s', (_, damage) => {
    const save = toSave(stocked);
    expect(fromSave(save)).not.toBeNull();
    expect(fromSave({ ...save, farm: { ...save.farm, ...damage } })).toBeNull();
  });
});

describe('Guarded saves', () => {
  const text = JSON.stringify(toSave(initialState()));
  function fixture(raw: string | null) {
    const storage = memoryStorage();
    if (raw !== null) storage.data.set(SAVE_KEY, raw);
    const writes: string[] = [];
    storage.setItem = (key, value) => {
      writes.push(value);
      storage.data.set(key, value);
    };
    storage.removeItem = () => {
      throw new Error('Never delete before writing');
    };
    return { storage, writes };
  }

  it('only treats an absent key as a new game and tracks successful writes', () => {
    const { storage, writes } = fixture(null);
    const session = openSave(storage);
    expect(session.status).toBe('empty');
    expect(session.write(text)).toBe(true);
    expect(session.current()).toBe(true);
    expect(session.differs(text)).toBe(false);
    expect(writes).toEqual([text]);
    expect(openSave(storage).loaded).toEqual(initialState());
  });

  it.each([
    '',
    '  {bad 🐟',
    'null',
    '{"v":18}',
    '{"v":17.5}',
    '{"v":1e309}',
    '{"v":9007199254740992}',
    '{"v":19}',
  ])('protects rejected text %j', (raw) => {
    const { storage, writes } = fixture(raw);
    const session = openSave(storage);
    expect(session.status).toBe(raw === '{"v":19}' ? 'newer' : 'unreadable');
    expect(session.write(text)).toBe(false);
    expect(storage.getItem(SAVE_KEY)).toBe(raw);
    storage.data.set(SAVE_KEY, text);
    expect(session.write(text)).toBe(false);
    expect(writes).toEqual([]);
    expect(openSave(storage).status).toBe('loaded');
  });

  it.each([null, text])('blocks a failed initial read or recheck until reload (%#)', (raw) => {
    for (const at of [1, 2]) {
      const { storage, writes } = fixture(raw);
      let reads = 0;
      storage.getItem = (key) => {
        if (++reads === at) throw new Error('blocked');
        return storage.data.get(key) ?? null;
      };
      const session = openSave(storage);
      expect(reads).toBe(1);
      expect(session.write(text)).toBe(false);
      expect(session.current()).toBe(false);
      expect(session.write(text)).toBe(false);
      expect(session.status).toBe('unavailable');
      expect(writes).toEqual([]);
      expect(storage.getItem(SAVE_KEY)).toBe(raw);
      expect(openSave(storage).status).toBe(raw === null ? 'empty' : 'loaded');
    }
  });

  it('does not normalize over a replacement or a removal, even if the old text returns', () => {
    for (const replacement of [null, text]) {
      const original = ' ' + text;
      const { storage, writes } = fixture(original);
      const session = openSave(storage);
      expect(session.loaded).toEqual(initialState());
      if (replacement === null) storage.data.clear();
      else storage.data.set(SAVE_KEY, replacement);
      expect(session.write(text)).toBe(false);
      expect(session.status).toBe('changed');
      storage.data.set(SAVE_KEY, original);
      expect(session.write(text)).toBe(false);
      expect(writes).toEqual([]);
    }
  });

  it('normalizes an older valid save only against its original text', () => {
    const game = toSave(initialState());
    const { storage, writes } = fixture(JSON.stringify({ ...game, v: 11 }, null, 2));
    const session = openSave(storage);
    expect(session.loaded).toEqual(initialState());
    expect(session.differs(text)).toBe(true);
    expect(session.write(text)).toBe(true);
    expect(writes).toEqual([text]);
    expect(openSave(storage).loaded).toEqual(initialState());
  });

  it('keeps the last successful snapshot on quota failure', () => {
    const { storage } = fixture(null);
    const session = openSave(storage);
    expect(session.write(text)).toBe(true);
    let attempts = 0;
    storage.setItem = () => {
      attempts++;
      throw new Error('full');
    };
    expect(session.write(' ' + text)).toBe(false);
    expect(session.differs(text)).toBe(false);
    expect(session.write(text)).toBe(false);
    expect(attempts).toBe(1);
    expect(storage.getItem(SAVE_KEY)).toBe(text);
  });
});
