import type { GameState } from './rules';
import type { YardPoint } from './yard';

export const TOYS = ['yarn', 'plush', 'wand'] as const;
export type Toy = (typeof TOYS)[number];
export const toys = {
  yarn: { name: 'Yarn', hearts: 1, trick: 'Roll over' },
  plush: { name: 'Plush Buttonfish', hearts: 3, trick: 'High five' },
  wand: { name: 'Feather wand', hearts: 5, trick: 'Shoulder ride' },
};
export const SNUGGLES = 10;
export const MIRROR = { x: 525, y: 217 };
export function atMirror(at: YardPoint) {
  return Math.hypot(at.x - MIRROR.x, at.y - MIRROR.y) <= 54;
}

export interface Kitten {
  name: string;
  hearts: number;
  fed: boolean;
  played: readonly Toy[];
}

export function newKitten(): Kitten {
  return { name: '', fed: false, hearts: 0, played: [] };
}

export function validKitten(value: unknown): value is Kitten {
  if (!value || typeof value !== 'object') return false;
  const { name, hearts, played, fed } = value as Kitten;
  return (
    typeof fed === 'boolean' &&
    (!fed || !!name) &&
    typeof name === 'string' &&
    name === name.trim() &&
    name.length <= 20 &&
    Number.isSafeInteger(hearts) &&
    hearts >= 0 &&
    (!hearts || !!name) &&
    Array.isArray(played) &&
    played.every((toy) => TOYS.includes(toy)) &&
    played.length <= hearts &&
    new Set(played).size === played.length
  );
}

export function canSnuggle(k: Kitten) {
  return k.fed && k.hearts >= SNUGGLES;
}
export function kittenAtDawn(k: Kitten): Kitten {
  return { ...k, played: [], fed: false, hearts: k.fed ? k.hearts : Math.max(0, k.hearts - 5) };
}
export function nameKitten(kitten: Kitten, input: string): Kitten {
  const name = input.trim();
  return kitten.name || !name || name.length > 20 ? kitten : { ...kitten, name };
}

export function lockedToy(state: GameState, toy: Toy): string {
  if (toy === 'plush' && !state.caught.buttonfish) return 'Catch a Buttonfish first.';
  if (toy === 'wand' && (state.farm.meals ?? 0) < 10) return 'Serve 10 meals at Westont first.';
  return '';
}

export type Play =
  | { toy: 'yarn'; tile: number; target: number; dodges: number }
  | { toy: 'plush'; target: number }
  | { toy: 'wand'; since: number };

export function startPlay(
  state: GameState,
  toy: Toy,
  now: number,
  random: () => number,
): Play | null {
  if (!state.farm.insideHouse || !state.farm.kitten.name || lockedToy(state, toy)) return null;
  switch (toy) {
    case 'yarn':
      return { toy, tile: 1, target: random() < 0.5 ? 0 : 2, dodges: 0 };
    case 'plush':
      return { toy, target: Math.floor(random() * 3) };
    case 'wand':
      return { toy, since: now };
  }
}

// Three tiles, one beat on each. The centre beat is the pounce window.
export function featherTile(play: Extract<Play, { toy: 'wand' }>, now: number) {
  return Math.floor((now - play.since) / 850) % 3;
}

/** Same round for a miss, a new round for another dodge, null on completion. */
export function playTurn(play: Play, tile: number, now: number, random: () => number): Play | null {
  if (!Number.isInteger(tile) || tile < 0 || tile > 2) return play;
  switch (play.toy) {
    case 'plush':
      return tile === play.target ? null : play;
    case 'wand':
      return featherTile(play, now) === 1 ? null : play;
    case 'yarn': {
      // Move the ball away from the kitten. A corner must always have an exit.
      if (tile === play.tile || tile === play.target) return play;
      if (play.dodges === 2) return null;
      return {
        ...play,
        tile,
        dodges: play.dodges + 1,
        target: (tile + 1 + Math.floor(random() * 2)) % 3,
      };
    }
  }
}

export function finishPlay(kitten: Kitten, toy: Toy): Kitten {
  return kitten.played.includes(toy)
    ? kitten
    : { ...kitten, hearts: kitten.hearts + 1, played: [...kitten.played, toy] };
}
