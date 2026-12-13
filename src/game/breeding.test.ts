import { describe, expect, it } from 'vitest';
import {
  BREEDING_AT,
  bagFish,
  boxFor,
  breedingOpen,
  buyBox,
  canBuyBox,
  takeFish,
} from './breeding';
import {
  BOX_COST,
  BOX_SIZE,
  BREED_NIGHTS,
  MAX_BIRTHS,
  MAX_BOXES,
  boxCount,
  sleep,
  type Box,
} from './farm';
import { initialState, type GameState } from './rules';
import { fromSave, toSave } from './save';

const veteran = (extra: Partial<GameState> = {}): GameState => ({
  ...initialState(),
  hasStall: true,
  hasRod: true,
  dockSpend: 12,
  caught: { minnow: 60, buttonfish: 39, parrot: 1 },
  basket: { minnow: 3, buttonfish: 0, parrot: 2 },
  ...extra,
});
const night = (state: GameState): GameState => ({
  ...state,
  farm: sleep({ ...state.farm, remainingMs: 0, sales: 1 }, () => 0),
});
const kinds = (box: Box | undefined) => box?.broods.map((b) => [b.kind, b.count]);

describe('the fish breeding centre', () => {
  it('opens after a hundred catches', () => {
    expect(BREEDING_AT).toBe(100);
    const almost = veteran({ caught: { minnow: 60, buttonfish: 39 } });
    expect(breedingOpen(almost)).toBe(false);
    expect(bagFish(almost, 'minnow')).toBe(almost);
    expect(breedingOpen(veteran())).toBe(true);
  });

  it('the bag sends a fish from the bucket to a box, keeping pairs together', () => {
    const one = bagFish(veteran(), 'parrot');
    expect(one.basket.parrot).toBe(1);
    expect(kinds(one.farm.boxes[0])).toEqual([['parrot', 1]]);
    const two = bagFish(bagFish(one, 'parrot'), 'minnow');
    expect(two.basket).toMatchObject({ parrot: 0, minnow: 2 });
    expect(kinds(two.farm.boxes[0])).toEqual([
      ['parrot', 2],
      ['minnow', 1],
    ]);
    // Nothing left of a kind in the bucket: nothing to send.
    expect(bagFish(two, 'parrot')).toBe(two);
    expect(fromSave(toSave(two))?.farm.boxes).toEqual(two.farm.boxes);
  });

  it('two of a kind have a baby every two nights, up to ten', () => {
    let state = bagFish(bagFish(veteran(), 'parrot'), 'parrot');
    const counts: number[] = [];
    for (let n = 0; n < 4; n++) {
      state = night(state);
      counts.push(state.farm.boxes[0]?.broods[0]?.count ?? 0);
    }
    expect(BREED_NIGHTS).toBe(2);
    expect(counts).toEqual([2, 3, 3, 4]);
    // A single fish never breeds.
    let lonely = bagFish(veteran(), 'minnow');
    for (let n = 0; n < 6; n++) lonely = night(lonely);
    expect(kinds(lonely.farm.boxes[0])).toEqual([['minnow', 1]]);
    // Ten births is the most, and a full box has no room for more.
    const done: Box = { broods: [{ kind: 'parrot', count: 3, births: MAX_BIRTHS, due: 1 }] };
    const full: Box = { broods: [{ kind: 'eel', count: BOX_SIZE, births: 0, due: 1 }] };
    const after = night(veteran({ farm: { ...initialState().farm, boxes: [done, full] } }));
    expect(after.farm.boxes).toEqual([done, full]);
  });

  it('taking a fish out sends it to the bucket to sell', () => {
    const bred = bagFish(bagFish(veteran(), 'parrot'), 'parrot');
    const out = takeFish(bred, 0, 'parrot');
    expect(out.basket.parrot).toBe(1);
    expect(kinds(out.farm.boxes[0])).toEqual([['parrot', 1]]);
    const empty = takeFish(out, 0, 'parrot');
    expect(empty.farm.boxes[0]?.broods).toEqual([]);
    expect(takeFish(empty, 0, 'parrot')).toBe(empty);
    expect(takeFish(empty, 5, 'parrot')).toBe(empty);
  });

  it('a box remembers ten births even after every fish of that kind has left', () => {
    const capped: Box = { broods: [{ kind: 'parrot', count: 2, births: MAX_BIRTHS, due: 1 }] };
    const state = veteran({
      basket: { minnow: 0, buttonfish: 0 },
      farm: { ...initialState().farm, boxes: [capped] },
    });
    const emptied = takeFish(takeFish(state, 0, 'parrot'), 0, 'parrot');
    expect(emptied.basket.parrot).toBe(2);
    expect(emptied.farm.boxes[0]?.broods).toEqual([
      { kind: 'parrot', count: 0, births: MAX_BIRTHS, due: BREED_NIGHTS },
    ]);
    expect(takeFish(emptied, 0, 'parrot')).toBe(emptied);
    expect(fromSave(toSave(emptied))?.farm.boxes).toEqual(emptied.farm.boxes);
    // The same pair goes back in the bag and still has no more babies.
    let back = bagFish(bagFish(emptied, 'parrot'), 'parrot');
    expect(back.farm.boxes[0]?.broods).toEqual([
      { kind: 'parrot', count: 2, births: MAX_BIRTHS, due: BREED_NIGHTS },
    ]);
    for (let n = 0; n < 6; n++) back = night(back);
    expect(back.farm.boxes[0]?.broods[0]?.count).toBe(2);
  });

  it('a nearly full box does not split a pair when another has room for both', () => {
    const nine: Box = { broods: [{ kind: 'minnow', count: 9, births: 0, due: 2 }] };
    const roomy: Box = { broods: [{ kind: 'buttonfish', count: 1, births: 0, due: 2 }] };
    const pair = bagFish(
      bagFish(veteran({ farm: { ...initialState().farm, boxes: [nine, roomy] } }), 'parrot'),
      'parrot',
    );
    expect(kinds(pair.farm.boxes[0])).toEqual([['minnow', 9]]);
    expect(kinds(pair.farm.boxes[1])).toEqual([
      ['buttonfish', 1],
      ['parrot', 2],
    ]);
  });

  it('over many random centres, a pair is never split when a box can breed them both', () => {
    let seed = 7;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
    for (let trial = 0; trial < 2000; trial++) {
      const boxes: Box[] = Array.from({ length: 1 + Math.floor(random() * 4) }, () => {
        let room = BOX_SIZE;
        const broods = (['minnow', 'parrot'] as const).flatMap((kind) => {
          if (random() < 0.4) return [];
          const births = kind === 'parrot' ? pick([0, 3, MAX_BIRTHS]) : 0;
          // Parrots start with no live fish, so each trial sends the first of a pair.
          const count = kind === 'parrot' ? 0 : Math.floor(random() * (room + 1));
          room -= count;
          if (!count && !births) return [];
          return [{ kind, count, births, due: 2 }];
        });
        return { broods };
      });
      const fertileRoom = (box: Box, free: number) =>
        BOX_SIZE - boxCount(box) >= free &&
        (box.broods.find((b) => b.kind === 'parrot')?.births ?? 0) < MAX_BIRTHS;
      const start = veteran({ farm: { ...initialState().farm, boxes } });
      const after = bagFish(bagFish(start, 'parrot'), 'parrot');
      const homes = after.farm.boxes
        .map((box, i) => [i, box.broods.find((b) => b.kind === 'parrot')?.count ?? 0] as const)
        .filter(([, count]) => count > 0);
      const where = JSON.stringify({ boxes, homes });
      if (boxes.some((box) => fertileRoom(box, 2))) {
        // Both parrots share one box where they can breed.
        expect(homes, where).toHaveLength(1);
        expect(homes[0]?.[1], where).toBe(2);
        expect(fertileRoom(boxes[homes[0]![0]]!, 2), where).toBe(true);
      } else if (boxes.some((box) => fertileRoom(box, 1))) {
        // No box can take both: the first still goes where parrots can breed.
        const first = bagFish(start, 'parrot');
        const at = first.farm.boxes.findIndex(
          (box) => (box.broods.find((b) => b.kind === 'parrot')?.count ?? 0) > 0,
        );
        expect(fertileRoom(boxes[at]!, 1), where).toBe(true);
      }
    }
  });

  it('starts with one box and sells more for 50 coins each, up to eight', () => {
    expect(initialState().farm.boxes).toHaveLength(1);
    let state = veteran({ coins: BOX_COST * 8 });
    expect(canBuyBox(veteran({ coins: BOX_COST - 1 }))).toBe(false);
    while (canBuyBox(state)) state = buyBox(state);
    expect(state.farm.boxes).toHaveLength(MAX_BOXES);
    expect(state.coins).toBe(BOX_COST);
    expect(fromSave(toSave(state))?.farm.boxes).toHaveLength(MAX_BOXES);
  });

  it('fills a box up, then moves on to the next', () => {
    const fullBox: Box = { broods: [{ kind: 'minnow', count: BOX_SIZE, births: 0, due: 1 }] };
    expect(boxFor([fullBox], 'minnow')).toBeNull();
    expect(boxFor([fullBox, { broods: [] }], 'minnow')).toBe(1);
    const lone: Box = { broods: [{ kind: 'eel', count: 1, births: 0, due: 2 }] };
    expect(boxFor([{ broods: [] }, lone], 'eel')).toBe(1);
  });

  it('sends a fish to live company that can still breed, not to a box that only remembers its kind', () => {
    const history: Box = { broods: [{ kind: 'parrot', count: 0, births: MAX_BIRTHS, due: 2 }] };
    const live: Box = { broods: [{ kind: 'parrot', count: 2, births: 0, due: 2 }] };
    expect(boxFor([history, { broods: [] }, live], 'parrot')).toBe(2);
    // With no company, an empty box where parrots can still breed beats the used-up one.
    expect(boxFor([history, { broods: [] }], 'parrot')).toBe(1);
    // A lone parrot that has used up its births is no pair worth making.
    const spent: Box = { broods: [{ kind: 'parrot', count: 1, births: MAX_BIRTHS, due: 2 }] };
    expect(boxFor([spent, { broods: [] }], 'parrot')).toBe(1);
    // Only used-up boxes left: the fish still goes somewhere with room.
    expect(boxFor([history], 'parrot')).toBe(0);
    // A shared box where parrots can still breed beats an empty used-up one,
    // and the second of a pair follows the first there.
    const shared: Box = {
      broods: [
        { kind: 'minnow', count: 1, births: 0, due: 2 },
        { kind: 'parrot', count: 0, births: 1, due: 2 },
      ],
    };
    const emptySpent: Box = { broods: [{ kind: 'parrot', count: 0, births: MAX_BIRTHS, due: 2 }] };
    const pair = bagFish(
      bagFish(veteran({ farm: { ...initialState().farm, boxes: [shared, emptySpent] } }), 'parrot'),
      'parrot',
    );
    expect(kinds(pair.farm.boxes[0])).toEqual([
      ['minnow', 1],
      ['parrot', 2],
    ]);
    expect(kinds(pair.farm.boxes[1])).toEqual([['parrot', 0]]);
  });

  it('a save with something other than fish in a box does not load', () => {
    const state = veteran();
    const saved = toSave(state);
    const bad = { broods: [{ kind: 'boot', count: 1, births: 0, due: 2 }] };
    expect(fromSave({ ...saved, farm: { ...saved.farm, boxes: [bad] } })).toBeNull();
    expect(fromSave({ ...saved, farm: { ...saved.farm, boxes: [] } })).toBeNull();
    // A birth count that is not a number is refused, not thrown over.
    const odd = {
      broods: [{ kind: 'minnow', count: 1, births: { valueOf: 0, toString: 0 }, due: 2 }],
    };
    expect(() => fromSave({ ...saved, farm: { ...saved.farm, boxes: [odd] } })).not.toThrow();
    expect(fromSave({ ...saved, farm: { ...saved.farm, boxes: [odd] } })).toBeNull();
    // A fish in a box must be a kind the cat has caught.
    const eel = { broods: [{ kind: 'eel', count: 1, births: 0, due: 2 }] };
    expect(fromSave({ ...saved, farm: { ...saved.farm, boxes: [eel] } })).toBeNull();
    const caught = { ...saved, caught: { ...saved.caught, eel: 1 } };
    expect(fromSave({ ...caught, farm: { ...saved.farm, boxes: [eel] } })).not.toBeNull();
    // Without both dock upgrades there are no rare fish to have caught.
    const early = { ...caught, hasStall: false, hasRod: false, dockSpend: 0 };
    expect(fromSave({ ...early, farm: { ...saved.farm, boxes: [eel] } })).toBeNull();
  });
});
