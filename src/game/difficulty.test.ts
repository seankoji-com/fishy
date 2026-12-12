/**
 * How hard the fishing is, measured. Each bot plays many casts on a clock and
 * a random source that the test owns, so the rates below are the same on
 * every run. They pin the tuning in `rules.ts`: a careful player lands most
 * fish, a player who never lets go loses the Buttonfish, and a player who
 * strikes whenever the bobber moves, without looking at what moved it, mostly
 * brings up tiddlers and old boots.
 */
import { describe, expect, it } from 'vitest';
import {
  cast,
  initialState,
  press,
  release,
  tick,
  type FightingPhase,
  type FishId,
  type GameState,
  type MissReason,
  type Rng,
  type ShownAction,
  type WaitingPhase,
} from './rules';

const HOOK: ShownAction = { kind: 'hook', ready: true };
const REEL: ShownAction = { kind: 'reel', ready: true };
/** The bots look at the game this often, like a screen drawing 100 frames a second. */
const STEP_MS = 10;
const CASTS = 1000;

/** A small seeded random source (mulberry32). */
function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Bot {
  /** When to press Hook, in game time. */
  hookAt(wait: WaitingPhase, own: Rng): number;
  /** Decide, for one fight, at which times the button is held. */
  plan(fight: FightingPhase, own: Rng): (time: number) => boolean;
}

/** Hold while the fish is calm. Let go `react()` after a pull starts and take hold again `react()` after it ends. */
function holdWhenCalm(react: (own: Rng) => number): Bot['plan'] {
  return (fight, own) => {
    const startAt = fight.hookedAt + react(own);
    const gaps = fight.pulls.map((pull) => ({
      from: pull.from + react(own),
      to: pull.to + react(own),
    }));
    return (time) => time >= startAt && !gaps.some((gap) => time >= gap.from && time < gap.to);
  };
}

/** Hooks 250 ms after the real bite and reacts to every pull in 250 ms. */
const skilled: Bot = {
  hookAt: (wait) => wait.biteAt + 250,
  plan: holdWhenCalm(() => 250),
};

/** Hooks well, then holds the button down for the whole fight. */
const holdsOn: Bot = {
  hookAt: (wait) => wait.biteAt + 250,
  plan: (fight) => (time) => time >= fight.hookedAt + 250,
};

/** When the bobber first moves at all: a bump, a nibble, a tug or the bite. */
function firstMove(wait: WaitingPhase): number {
  const dips = wait.visitors.flatMap((each) => (each.dip ? [each.dip.from] : []));
  return Math.min(...dips, wait.biteAt);
}

/**
 * Watches the bobber and nothing else: strikes 250 ms after it first moves,
 * whatever moved it.
 */
const jumpy: Bot = {
  hookAt: (wait) => firstMove(wait) + 250,
  plan: holdWhenCalm(() => 250),
};

/** When the bobber first goes right under: a tiddler's tug or the bite. */
function firstUnder(wait: WaitingPhase): number {
  const tugs = wait.visitors.flatMap((each) => (each.dip?.how === 'under' ? [each.dip.from] : []));
  return Math.min(...tugs, wait.biteAt);
}

/**
 * Has learnt to wait for the bobber to go under, but does not look at the
 * size of the fish: strikes 250 ms after the first time it goes right under.
 */
const underOnly: Bot = {
  hookAt: (wait) => firstUnder(wait) + 250,
  plan: holdWhenCalm(() => 250),
};

/** A slow hand: every reaction takes 300 to 400 ms. */
const sloppyReaction = (own: Rng) => 300 + own() * 100;
const sloppy: Bot = {
  hookAt: (wait, own) => wait.biteAt + sloppyReaction(own),
  plan: holdWhenCalm(sloppyReaction),
};

type Result = 'caught' | MissReason;

interface Tally {
  readonly casts: number;
  readonly counts: Readonly<Record<Result, number>>;
  /** Mean length of the fights that landed a fish, in seconds. */
  readonly meanFightS: number;
  rate(result: Result): number;
}

/** Play one cast to its end. */
function playCast(
  start: GameState,
  bot: Bot,
  rng: Rng,
  own: Rng,
): { result: Result; fightMs: number } {
  let now = 1000;
  let state = cast(start, now, rng);
  if (state.phase.kind !== 'waiting') throw new Error('the cast did not start');

  now = bot.hookAt(state.phase, own);
  state = press(state, HOOK, now, rng);

  if (state.phase.kind === 'fighting') {
    const hookedAt = state.phase.hookedAt;
    const wantsHold = bot.plan(state.phase, own);
    while (state.phase.kind === 'fighting') {
      now += STEP_MS;
      if (now - hookedAt > 120_000) throw new Error('a fight never ended');
      const want = wantsHold(now);
      if (want !== state.phase.holding) {
        state = want ? press(state, REEL, now, rng) : release(state, now);
      } else {
        state = tick(state, now);
      }
    }
    const outcome = state.lastOutcome;
    if (!outcome) throw new Error('a fight ended with no outcome');
    return {
      result: outcome.kind === 'caught' ? 'caught' : outcome.why,
      fightMs: outcome.at - hookedAt,
    };
  }

  const outcome = state.lastOutcome;
  if (outcome?.kind !== 'missed') throw new Error('a cast ended with no outcome');
  return { result: outcome.why, fightMs: 0 };
}

function experienced(fish: FishId): GameState {
  return {
    ...initialState(),
    hasRod: true,
    spot: fish === 'minnow' ? 'near' : 'deep',
    caught: { minnow: 5, buttonfish: 0 },
  };
}

function play(start: GameState, bot: Bot, seed: number): Tally {
  const counts: Record<Result, number> = {
    caught: 0,
    spooked: 0,
    away: 0,
    snapped: 0,
    escaped: 0,
    small: 0,
    snag: 0,
    nothing: 0,
  };
  let fightMs = 0;
  for (let i = 0; i < CASTS; i += 1) {
    const { result, fightMs: took } = playCast(
      start,
      bot,
      seeded(seed * 100_003 + i),
      seeded(seed * 7919 + i * 31 + 5),
    );
    counts[result] += 1;
    if (result === 'caught') fightMs += took;
  }
  return {
    casts: CASTS,
    counts,
    meanFightS: counts.caught === 0 ? 0 : fightMs / counts.caught / 1000,
    rate: (result) => counts[result] / CASTS,
  };
}

function percent(share: number): string {
  return `${(share * 100).toFixed(1)}%`;
}

function report(name: string, tally: Tally): void {
  const { counts } = tally;
  console.info(
    `${name}: landed ${percent(tally.rate('caught'))}, mean fight ${tally.meanFightS.toFixed(1)} s ` +
      `(too small ${counts.small}, snagged ${counts.snag}, spooked ${counts.spooked}, no bite ${counts.nothing}, ` +
      `away ${counts.away}, snapped ${counts.snapped}, escaped ${counts.escaped} of ${tally.casts})`,
  );
}

describe('difficulty, measured with bots', () => {
  it('a skilled player lands at least 90% of minnows', () => {
    const tally = play(experienced('minnow'), skilled, 1);
    report('skilled, minnow', tally);
    expect(tally.rate('caught')).toBeGreaterThanOrEqual(0.9);
    // A decent fight with a minnow takes three to five seconds.
    expect(tally.meanFightS).toBeGreaterThanOrEqual(3);
    expect(tally.meanFightS).toBeLessThanOrEqual(5);
    // The only casts this player loses are the ones where nothing bites.
    expect(tally.counts.small + tally.counts.snag + tally.counts.spooked).toBe(0);
    expect(tally.rate('nothing')).toBeGreaterThan(0);
    expect(tally.rate('nothing')).toBeLessThanOrEqual(0.1);
  });

  it('a skilled player lands 75% to 95% of Buttonfish, in a longer fight, and loses some', () => {
    const tally = play(experienced('buttonfish'), skilled, 2);
    report('skilled, Buttonfish', tally);
    expect(tally.rate('caught')).toBeGreaterThanOrEqual(0.75);
    expect(tally.rate('caught')).toBeLessThanOrEqual(0.95);
    // Even this player feels the strain: a few fights in a hundred end in a
    // snapped line, on top of the casts where nothing bit.
    const fights = tally.casts - tally.counts.nothing;
    expect(tally.counts.snapped / fights).toBeGreaterThanOrEqual(0.02);
    expect(tally.counts.snapped / fights).toBeLessThanOrEqual(0.12);
    expect(tally.meanFightS).toBeGreaterThanOrEqual(5);
    expect(tally.meanFightS).toBeLessThanOrEqual(8);
  });

  it('holding the button the whole time lands at most 20% of Buttonfish', () => {
    const tally = play(experienced('buttonfish'), holdsOn, 3);
    report('holds on, Buttonfish', tally);
    expect(tally.rate('caught')).toBeLessThanOrEqual(0.2);
    expect(tally.counts.snapped).toBeGreaterThan(tally.counts.caught);
  });

  it('holding the whole time is no way to catch minnows either', () => {
    const tally = play(experienced('minnow'), holdsOn, 4);
    report('holds on, minnow', tally);
    expect(tally.rate('caught')).toBeLessThanOrEqual(0.5);
  });

  it('striking at any movement of the bobber lands at most 40% of fish', () => {
    for (const fish of ['minnow', 'buttonfish'] as const) {
      const tally = play(experienced(fish), jumpy, 5);
      report(`any bobber movement, ${fish}`, tally);
      expect(tally.rate('caught')).toBeLessThanOrEqual(0.4);
      // What comes up instead is mostly tiddlers and things that are not fish.
      const junk = tally.counts.small + tally.counts.snag;
      expect(junk).toBeGreaterThan(tally.counts.spooked);
      expect(junk / tally.casts).toBeGreaterThanOrEqual(0.4);
    }
  });

  it('waiting for the bobber to go under, without looking at the fish, still loses casts to tiddlers', () => {
    const careful = play(experienced('buttonfish'), skilled, 12);
    const blind = play(experienced('buttonfish'), underOnly, 12);
    report('bobber under only, Buttonfish', blind);
    expect(blind.counts.small).toBeGreaterThan(100);
    expect(blind.rate('caught')).toBeLessThan(careful.rate('caught') - 0.1);
  });

  it('a player who never reels loses the fish', () => {
    const idle: Bot = { hookAt: (wait) => wait.biteAt + 250, plan: () => () => false };
    const tally = play(experienced('buttonfish'), idle, 6);
    report('never reels, Buttonfish', tally);
    // Every fish that bit got away.
    expect(tally.counts.escaped + tally.counts.nothing).toBe(tally.casts);
    expect(tally.counts.caught).toBe(0);
  });

  it('the first fight is gentle: a slow hand lands at least 90%', () => {
    const tally = play(initialState(), sloppy, 7);
    report('slow hand, first fight', tally);
    expect(tally.rate('caught')).toBeGreaterThanOrEqual(0.9);
  });

  it('the first fight forgives a player who never lets go', () => {
    const tally = play(initialState(), holdsOn, 8);
    report('holds on, first fight', tally);
    expect(tally.rate('caught')).toBeGreaterThanOrEqual(0.9);
  });

  it('reports how a slow hand does once the fights are real', () => {
    const minnows = play(experienced('minnow'), sloppy, 9);
    const buttonfish = play(experienced('buttonfish'), sloppy, 10);
    report('slow hand, minnow', minnows);
    report('slow hand, Buttonfish', buttonfish);
    // A slow hand still lands most minnows, and finds the Buttonfish harder,
    // but not out of reach.
    expect(minnows.rate('caught')).toBeGreaterThanOrEqual(0.6);
    expect(buttonfish.rate('caught')).toBeLessThan(minnows.rate('caught'));
    expect(buttonfish.rate('caught')).toBeGreaterThanOrEqual(0.4);
  });

  it('plays the same game twice from the same seed', () => {
    const a = play(experienced('buttonfish'), skilled, 11);
    const b = play(experienced('buttonfish'), skilled, 11);
    expect(a.counts).toEqual(b.counts);
    expect(a.meanFightS).toBe(b.meanFightS);
  });
});
