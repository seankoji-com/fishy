import { describe, expect, it } from 'vitest';
import { createGameClock } from './clock';
import { castDice, fightWell, low, seasoned } from './test-helpers';
import { BEGINNER_HOOK_WINDOW_MS, cast, fightAt, hook, initialState, tick } from './rules';

function fakeReal(start = 5000) {
  let value = start;
  return {
    read: () => value,
    advance(ms: number) {
      value += ms;
    },
  };
}

describe('game clock', () => {
  it('starts at zero and follows the real clock', () => {
    const real = fakeReal();
    const clock = createGameClock(real.read, 250);
    expect(clock.now()).toBe(0);
    real.advance(16);
    expect(clock.now()).toBe(16);
    real.advance(100);
    expect(clock.now()).toBe(116);
  });

  it('never jumps by more than the largest step', () => {
    const real = fakeReal();
    const clock = createGameClock(real.read, 250);
    real.advance(60_000);
    expect(clock.now()).toBe(250);
    real.advance(10);
    expect(clock.now()).toBe(260);
  });

  it('does not run backwards if the real clock does', () => {
    const real = fakeReal();
    const clock = createGameClock(real.read, 250);
    real.advance(100);
    expect(clock.now()).toBe(100);
    real.advance(-500);
    expect(clock.now()).toBe(100);
    real.advance(20);
    expect(clock.now()).toBe(120);
  });

  it('stands still while paused', () => {
    const real = fakeReal();
    const clock = createGameClock(real.read, 250);
    real.advance(100);
    clock.pause();
    expect(clock.isPaused()).toBe(true);
    real.advance(90_000);
    expect(clock.now()).toBe(100);
    clock.resume();
    expect(clock.isPaused()).toBe(false);
    expect(clock.now()).toBe(100);
    real.advance(30);
    expect(clock.now()).toBe(130);
  });

  it('a hidden tab does not use up the bite window', () => {
    const real = fakeReal();
    const clock = createGameClock(real.read, 250);
    let state = cast(initialState(), clock.now(), () => 0);
    // Step through the wait in frames until the bobber dips.
    while (state.phase.kind === 'waiting') {
      real.advance(16);
      state = tick(state, clock.now());
    }
    expect(state.phase.kind).toBe('biting');

    // The player switches tabs for a minute, with a bite on the line.
    clock.pause();
    real.advance(60_000);
    clock.resume();
    state = tick(state, clock.now());
    expect(state.phase.kind).toBe('biting');

    // Back on the page there is still nearly the whole window left.
    const resumedAt = clock.now();
    while (clock.now() - resumedAt < BEGINNER_HOOK_WINDOW_MS - 100) {
      real.advance(16);
      state = tick(state, clock.now());
    }
    expect(state.phase.kind).toBe('biting');
    state = hook(state, clock.now(), () => 0);
    expect(state.phase.kind).toBe('fighting');
  });

  it('pauses a seal fight without exposing or rerolling its cane', () => {
    const real = fakeReal();
    const clock = createGameClock(real.read);
    const wait = cast(
      seasoned(),
      clock.now(),
      castDice('minnow', [], true, { seal: 0.99, cane: 0 }),
    );
    if (wait.phase.kind !== 'waiting') throw new Error('missing cast');
    while (clock.now() < wait.phase.biteAt) real.advance(100);
    const fight = hook(wait, clock.now(), low);
    expect(fight.phase).toMatchObject({ kind: 'fighting', fish: 'seal' });
    clock.pause();
    real.advance(60_000);
    clock.resume();
    expect(tick(fight, clock.now())).toBe(fight);
    expect(fight.canes).toBe(0);
    expect(fightWell(fight, clock.now()).state).toMatchObject({
      carrying: { fish: 'seal' },
      canes: 1,
    });
  });

  it('a hidden tab does not let a hooked fish swim away', () => {
    const real = fakeReal();
    const clock = createGameClock(real.read, 250);
    let state = cast(initialState(), clock.now(), () => 0);
    while (state.phase.kind === 'waiting') {
      real.advance(16);
      state = tick(state, clock.now());
    }
    state = hook(state, clock.now(), () => 0);
    if (state.phase.kind !== 'fighting') throw new Error('not fighting');
    const before = fightAt(state.phase, clock.now()).distance;

    clock.pause();
    real.advance(60_000);
    clock.resume();
    state = tick(state, clock.now());
    if (state.phase.kind !== 'fighting') throw new Error('the fight ended while hidden');
    expect(fightAt(state.phase, clock.now()).distance).toBe(before);
  });
});
