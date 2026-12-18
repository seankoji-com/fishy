import { describe, it, expect } from 'vitest';
import { newFarm, sleep } from './farm';
import {
  canSnuggle,
  featherTile,
  finishPlay,
  lockedToy,
  nameKitten,
  newKitten,
  playTurn,
  startPlay,
  toys,
  type Play,
} from './house';
import { feedKitten, initialState } from './rules';
import { fromSave, toSave } from './save';

const k = nameKitten(newKitten(), ' Pickle ');
const home = {
  ...initialState(),
  farm: { ...newFarm(), house: true, insideHouse: true, kitten: k },
};
const dice = () => 0;

describe('the kitten', () => {
  it('keeps the first name, including spaces between words, and refuses a blank name', () => {
    expect(nameKitten(newKitten(), '  ').name).toBe('');
    expect(nameKitten(newKitten(), 'Little Sprout').name).toBe('Little Sprout');
    expect(k.name).toBe('Pickle');
    expect(nameKitten(k, 'Peanut')).toBe(k);
  });

  it('migrates a saved Buttonfish, including one no longer in the bucket', () => {
    const old = toSave({
      ...home,
      hasRod: true,
      dockSpend: 3,
      caught: { minnow: 1, buttonfish: 1 },
    });
    const state = fromSave({
      ...old,
      v: 13,
      farm: { ...old.farm, kitten: undefined, insideHouse: undefined, meals: undefined },
    })!;
    expect(state.farm).toMatchObject({ kitten: newKitten(), insideHouse: false, meals: 0 });
    expect(lockedToy(state, 'plush')).toBe('');
    expect(startPlay(state, 'plush', 0, dice)).toBeNull();
  });

  it('keeps daily hearts on reload, unlocks another toy in the afternoon and resets on sleep only', () => {
    expect(startPlay(home, 'plush', 0, dice)).toBeNull();
    const first = finishPlay(k, 'yarn');
    const restored = fromSave(toSave({ ...home, farm: { ...home.farm, kitten: first } }))!;
    expect(restored.farm.insideHouse).toBe(true);
    expect(restored.farm.kitten).toEqual(first);
    expect(finishPlay(restored.farm.kitten, 'yarn')).toBe(restored.farm.kitten);
    expect(
      startPlay({ ...restored, caught: { minnow: 0, buttonfish: 1 } }, 'plush', 0, dice),
    ).toEqual({ toy: 'plush', target: 0 });
    const afternoon = finishPlay(first, 'plush');
    expect(afternoon.hearts).toBe(2);
    const farm = { ...restored.farm, kitten: { ...afternoon, fed: true } };
    expect(sleep(farm, dice)).toBe(farm);
    const morning = sleep({ ...farm, remainingMs: 0 }, dice);
    expect(morning).toMatchObject({
      insideHouse: false,
      kitten: { name: 'Pickle', hearts: 2, played: [] },
    });
    expect(finishPlay(morning.kitten, 'plush').hearts).toBe(toys.plush.hearts);
  });

  it('feeds once from the bucket, saves the meal and resets it at dawn', () => {
    const state = {
      ...home,
      basket: { minnow: 2, buttonfish: 0 },
      farm: { ...home.farm, kitten: { ...k, hearts: 10 } },
    };
    const fed = feedKitten(state);
    expect(fed.basket.minnow).toBe(1);
    expect(feedKitten(fed)).toBe(fed);
    const restored = fromSave(toSave(fed))!;
    expect(canSnuggle(restored.farm.kitten)).toBe(true);
    const morning = sleep({ ...restored.farm, remainingMs: 0 }, dice);
    expect(morning.kitten).toMatchObject({ hearts: 10, fed: false });
    expect(
      fromSave({ ...toSave(fed), v: 16, farm: { ...fed.farm, kitten: { ...k, fed: undefined } } })
        ?.farm.kitten.fed,
    ).toBe(false);
  });
  it('skips snuggles and loses up to five hearts just once on a hungry night', () => {
    expect(feedKitten(home)).toBe(home);
    for (const hearts of [2, 15]) {
      const kitten = { ...k, hearts };
      expect(canSnuggle(kitten)).toBe(false);
      const morning = sleep({ ...home.farm, kitten, remainingMs: 0 }, dice);
      expect(morning.kitten.hearts).toBe(Math.max(0, hearts - 5));
      expect(sleep(morning, dice)).toBe(morning);
    }
  });
  it('rejects missing or invalid meal counts on current saves', () => {
    const save = toSave(home);
    for (const meals of [undefined, -1, 1.5, null]) {
      expect(fromSave({ ...save, farm: { ...home.farm, meals } })).toBeNull();
    }
  });

  it('rejects damaged progress and a house visit with only a cushion', () => {
    for (const kitten of [
      null,
      { ...k, played: ['yarn', 'yarn'], hearts: 2 },
      { ...k, hearts: -1 },
      { ...k, played: ['mouse'], hearts: 1 },
    ]) {
      expect(fromSave({ ...toSave(home), farm: { ...home.farm, kitten } })).toBeNull();
    }
    expect(fromSave({ ...toSave(home), farm: { ...home.farm, house: false } })).toBeNull();
  });

  it('needs three dodges, one throw at the marked tile or a pounce on the middle beat', () => {
    const yarn = startPlay(home, 'yarn', 0, dice)!;
    expect(playTurn(yarn, 0, 0, dice)).toBe(yarn);
    expect(playTurn(yarn, 1, 0, dice)).toBe(yarn);
    const one = playTurn(yarn, 2, 0, dice)!;
    const two = playTurn(one, 1, 0, dice)!;
    expect(two).toMatchObject({ dodges: 2, target: 2 });
    expect(playTurn(two, 0, 0, dice)).toBeNull();
    const plush: Play = { toy: 'plush', target: 2 };
    expect(playTurn(plush, 1, 0, dice)).toBe(plush);
    expect(playTurn(plush, 2, 0, dice)).toBeNull();
    const served = (meals: number) => ({ ...home, farm: { ...home.farm, meals } });
    expect(startPlay(served(9), 'wand', 100, dice)).toBeNull();
    const wand = startPlay(served(10), 'wand', 100, dice);
    if (wand?.toy !== 'wand') throw Error('wand still locked');
    expect(featherTile(wand, 950)).toBe(1);
    expect(playTurn(wand, 1, 949, dice)).toBe(wand);
    expect(playTurn(wand, 1, 1800, dice)).toBe(wand);
    expect(playTurn(wand, 1, 950, dice)).toBeNull();
  });
});
