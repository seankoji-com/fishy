import { describe, expect, it } from 'vitest';
import {
  ANIMAL_BOX,
  animalArt,
  barnPose,
  barnScene,
  carArt,
  farmerArt,
  overTheCat,
  pooArt,
  rainbowArt,
  TRICK_SECONDS,
} from './barn-art';
import { LETTER_SIZE } from './art';
import { landscape } from './homestead';
import { ANIMAL_IDS, ARRIVAL_MS, animalHome } from '../game/barn';
import type { Farm } from '../game/farm';
import { fresh } from '../game/test-helpers';

const farm = (more: Partial<Farm> = {}): Farm => ({
  ...fresh().farm,
  house: true,
  owned: ['barn'],
  ...more,
});

const count = (markup: string, mark: RegExp) => markup.match(mark)?.length ?? 0;
const residents = (markup: string) =>
  [...markup.matchAll(/data-animal="(\w+)"/g)].map((match) => match[1]);

describe('the drawings', () => {
  it.each(ANIMAL_IDS)('draws %s with an icon box round it', (id) => {
    expect(animalArt(id)).toContain('<path');
    expect(animalArt(id)).not.toContain('NaN');
    expect(ANIMAL_BOX[id].split(' ').map(Number).every(Number.isFinite)).toBe(true);
  });

  it('draws the farmer, the car and the poo', () => {
    for (const art of [farmerArt(), carArt(), pooArt()]) {
      expect(art).toContain('<path');
      expect(art).not.toContain('NaN');
    }
  });
});

describe('the rainbow', () => {
  it.each([0, 1, 2, 3, 4, 5, 6])('has one band for each of %i animals', (bands) => {
    const art = rainbowArt(bands);
    expect(count(art, /data-band=/g)).toBe(bands);
    expect(count(art, /data-cloud/g)).toBe(2);
    expect(art.includes('data-rainbow-face')).toBe(bands >= 1 && bands <= 5);
    expect(art.includes('data-outline')).toBe(bands === 0);
  });
});

describe('the barn', () => {
  it('holds only the animals, hens and poo the player has', () => {
    const empty = barnScene(farm());
    expect(residents(empty)).toEqual([]);
    expect(empty).not.toContain('data-chicken');
    expect(empty).not.toContain('data-poo');

    const some = barnScene(farm({ animals: ['grump', 'pig'], chickens: 2, poo: 2 }));
    expect(residents(some).sort()).toEqual(['grump', 'pig']);
    expect(count(some, /data-chicken=/g)).toBe(2);
    expect(count(some, /data-poo=/g)).toBe(2);
    expect(count(some, /data-band=/g)).toBe(2);
  });

  it('letters nothing smaller or larger than the scene lettering', () => {
    const scene = barnScene(farm({ animals: [...ANIMAL_IDS], chickens: 3 }));
    const sizes = [...scene.matchAll(/<text[^>]*?font-size="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(sizes).toHaveLength(count(scene, /<text/g));
    expect(new Set(sizes)).toEqual(new Set([LETTER_SIZE]));
  });
});

describe('movement', () => {
  const moments = [0, 0.1, 0.35, 0.6, 1];

  it.each(ANIMAL_IDS)('%s does a trick when patted, then stops', (id) => {
    const rest = barnPose(id, 0, false);
    const during = barnPose(id, 0, false, { patted: { id, age: 0.4 } });
    expect(during).not.toEqual(rest);
    expect(barnPose(id, 0, false, { patted: { id, age: TRICK_SECONDS } })).toEqual(rest);
  });

  it.each(ANIMAL_IDS)('%s neither bounces nor shakes in calm mode', (id) => {
    const poses = moments.map((age) => barnPose(id, age * 1000, true, { patted: { id, age } }));
    for (const pose of poses) {
      expect(pose.lift).toBe(0);
      expect(pose.tilt).toBe(0);
    }
    // Still a trick: it does not look the same as an animal left alone.
    const shape = (pose: ReturnType<typeof barnPose>) =>
      JSON.stringify([pose.sx, pose.sy, pose.parts]);
    const alone = barnPose(id, 600, true);
    expect(shape(barnPose(id, 600, true, { patted: { id, age: 0.6 } }))).not.toBe(shape(alone));
    // One gentle shape, held: it does not change from moment to moment.
    if (id !== 'grump') {
      expect(new Set(poses.map((p) => JSON.stringify([p.sx, p.sy, p.parts]))).size).toBe(1);
    }
  });

  it.each(ANIMAL_IDS)('%s walks in from the car, without a hop when calm', (id) => {
    const arriving = { id, since: ARRIVAL_MS / 3 };
    const calm = barnPose(id, 0, true, { arriving });
    expect(calm.x).not.toBe(animalHome[id].x);
    expect(calm.lift).toBe(0);
    expect(calm.tilt).toBe(0);
    const lively = barnPose(id, 100, false, { arriving });
    expect(lively.lift).toBeGreaterThan(0);
  });
});

describe('what is drawn over the cat', () => {
  const all = farm({ animals: [...ANIMAL_IDS], poo: 2 });

  it('is whatever stands nearer than the cat', () => {
    expect(overTheCat(262, all, [0, 1], 0, false)).toEqual([
      'barn-poo-0',
      'barn-poo-1',
      'barn-blob',
      'barn-penguin',
      'barn-grump',
      'barn-hearts',
    ]);
    expect(overTheCat(320, all, [0, 1], 0, false)).toEqual(['barn-hearts']);
  });

  it('takes in the animal doing its trick, even level with the cat', () => {
    const patted = { id: 'penguin', age: 0.3 } as const;
    expect(overTheCat(300, all, [], 0, false, { patted })).toEqual([
      'barn-grump',
      'barn-penguin',
      'barn-hearts',
    ]);
  });
});

describe('the yard', () => {
  it('leaves no gap under the barn roof for the rainbow to show through', () => {
    const day = landscape(farm(), false);
    expect(day.indexOf('data-eave')).toBeGreaterThan(day.indexOf('data-barn'));
  });

  it('has a rainbow behind the barn by day once all six are home', () => {
    const all = farm({ animals: [...ANIMAL_IDS] });
    const day = landscape(all, false);
    expect(day.indexOf('data-yard-rainbow')).toBeGreaterThan(-1);
    expect(day.indexOf('data-yard-rainbow')).toBeLessThan(day.indexOf('data-barn'));
    expect(landscape(all, true)).not.toContain('data-yard-rainbow');
    expect(landscape(farm({ animals: ANIMAL_IDS.slice(1) }), false)).not.toContain(
      'data-yard-rainbow',
    );
  });
});
