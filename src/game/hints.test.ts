import { describe, expect, it } from 'vitest';
import {
  FIGHT_ON,
  FIRST_FIGHT,
  FIRST_WAIT,
  MISS_NOTICE_MS,
  MISS_TEXT,
  PULLING,
  WATCHING,
  hintFor,
} from './hints';
import {
  CAST_GUARD_MS,
  cast,
  holdEnd,
  holdStart,
  hook,
  initialState,
  isPulling,
  tick,
  type FightingPhase,
  type GameState,
  type WaitingPhase,
} from './rules';

const low = () => 0;
const half = () => 0.5;

function withState(patch: Partial<GameState>): GameState {
  return { ...initialState(), ...patch };
}

/** A player who has caught fish before. */
function seasoned(patch: Partial<GameState> = {}): GameState {
  return withState({ caught: { minnow: 4, buttonfish: 0 }, ...patch });
}

function waitingPhase(state: GameState): WaitingPhase {
  if (state.phase.kind !== 'waiting') throw new Error('not waiting');
  return state.phase;
}

function fightingPhase(state: GameState): FightingPhase {
  if (state.phase.kind !== 'fighting') throw new Error('not fighting');
  return state.phase;
}

/** Hold while calm, let go while it pulls, until the fight is over. */
function fightWell(start: GameState, from: number): { state: GameState; now: number } {
  let state = start;
  let now = from;
  while (state.phase.kind === 'fighting') {
    now += 10;
    state = isPulling(state.phase, now) ? holdEnd(state, now) : holdStart(state, now);
  }
  return { state, now };
}

describe('hints', () => {
  it('walks a new player through the first cast, the first bite and the first fight', () => {
    const start = initialState();
    expect(hintFor(start, 0)).toEqual({ id: 'cast', text: 'Tap Cast' });

    const waiting = cast(start, 0, low);
    const { biteAt } = waitingPhase(waiting);
    expect(hintFor(waiting, 100)).toEqual({ id: 'wait', text: 'Wait for it to go right under' });
    expect(hintFor(waiting, 100)).toBe(FIRST_WAIT);

    const biting = tick(waiting, biteAt);
    expect(hintFor(biting, biteAt)).toEqual({ id: 'hook', text: 'Now! Tap Hook!' });

    const fight = hook(biting, biteAt + 100, low);
    const pull = fightingPhase(fight).pulls[0] ?? { from: 0, to: 0 };
    expect(hintFor(fight, biteAt + 200)).toEqual({
      id: 'fight',
      text: 'Hold to reel. Let go when it pulls!',
    });
    expect(hintFor(fight, biteAt + 200)).toBe(FIRST_FIGHT);
    expect(hintFor(fight, pull.from)).toEqual({ id: 'pull', text: "It's pulling! Let go!" });
    expect(hintFor(fight, pull.to - 1)).toBe(PULLING);
    expect(hintFor(fight, pull.to)).toBe(FIRST_FIGHT);

    // Cast is not ready for a moment after a catch, so the hint waits too.
    const landed = fightWell(fight, biteAt + 100);
    const at = landed.state.lastOutcome?.at ?? 0;
    expect(hintFor(landed.state, at)).toEqual({ id: 'caught', text: 'Got one!' });
    expect(hintFor(landed.state, at + CAST_GUARD_MS - 1).id).toBe('caught');
    expect(hintFor(landed.state, at + CAST_GUARD_MS)).toEqual({ id: 'cast', text: 'Tap Cast' });
  });

  it('after the first catch the one-line lessons are gone and the bite is not announced', () => {
    const waiting = cast(seasoned(), 0, low);
    const { biteAt } = waitingPhase(waiting);
    expect(hintFor(waiting, 100)).toBe(WATCHING);
    expect(WATCHING.text).toBe('Watch the bobber…');

    // The hint says the same thing during the bite: the bobber is the signal.
    const biting = tick(waiting, biteAt);
    expect(hintFor(biting, biteAt + 10)).toBe(WATCHING);

    const fight = hook(biting, biteAt + 100, low);
    const pull = fightingPhase(fight).pulls[0] ?? { from: 0, to: 0 };
    expect(hintFor(fight, biteAt + 150)).toBe(FIGHT_ON);
    expect(FIGHT_ON.text).toBe('Hold to reel!');
    expect(hintFor(fight, pull.from + 10)).toBe(PULLING);
  });

  it('says "New best!" for a fish that beats the record', () => {
    const state = seasoned({
      basket: { minnow: 0, buttonfish: 0 },
      lastOutcome: { kind: 'caught', fish: 'minnow', at: 1000, sizeCm: 11, newBest: true },
    });
    expect(hintFor(state, 1100)).toEqual({ id: 'caught', text: 'New best!' });
  });

  it('says what went wrong after each kind of miss, then goes back to the next step', () => {
    expect(MISS_TEXT).toEqual({
      spooked: 'Too soon! It swam off.',
      away: 'It got away!',
      snapped: 'Snap! Let go when it pulls.',
      escaped: 'It got away! Keep reeling.',
    });

    const waiting = cast(seasoned(), 0, half);
    const { nibbles, biteAt, biteEndsAt } = waitingPhase(waiting);

    const spooked = hook(waiting, (nibbles[0] ?? 0) + 100, low);
    expect(hintFor(spooked, (nibbles[0] ?? 0) + 100)).toEqual({
      id: 'missed',
      text: 'Too soon! It swam off.',
    });

    const away = tick(waiting, biteEndsAt);
    expect(hintFor(away, biteEndsAt)).toEqual({ id: 'missed', text: 'It got away!' });
    expect(hintFor(away, biteEndsAt + MISS_NOTICE_MS - 1).id).toBe('missed');
    expect(hintFor(away, biteEndsAt + MISS_NOTICE_MS).id).toBe('cast');

    const fight = hook(waiting, biteAt + 50, low);
    const snapped = tick(holdStart(fight, biteAt + 50), biteAt + 10_000);
    expect(hintFor(snapped, snapped.lastOutcome?.at ?? 0).text).toBe('Snap! Let go when it pulls.');

    const escaped = tick(fight, biteAt + 60_000);
    expect(hintFor(escaped, escaped.lastOutcome?.at ?? 0).text).toBe('It got away! Keep reeling.');
  });

  it('casting again straight after a miss keeps the news on screen for a moment', () => {
    const waiting = cast(seasoned(), 0, low);
    const missedAt = waitingPhase(waiting).biteEndsAt;
    const missed = tick(waiting, missedAt);
    const again = cast(missed, missedAt + 50, low);
    expect(hintFor(again, missedAt + 100)).toEqual({ id: 'missed-wait', text: 'It got away!' });
    expect(hintFor(again, missedAt + MISS_NOTICE_MS)).toBe(WATCHING);
  });

  it('prompts a sale when the basket would pay for something', () => {
    expect(hintFor(withState({ basket: { minnow: 2, buttonfish: 0 } }), 0).id).toBe('cast');
    expect(hintFor(withState({ basket: { minnow: 3, buttonfish: 0 } }), 0).id).toBe('sell');
    expect(hintFor(withState({ coins: 4, basket: { minnow: 1, buttonfish: 0 } }), 0).id).toBe(
      'sell',
    );
    expect(
      hintFor(withState({ hasRod: true, spot: 'deep', basket: { minnow: 0, buttonfish: 2 } }), 0)
        .id,
    ).toBe('sell');
  });

  it('points at the purchase choice once it is affordable', () => {
    expect(hintFor(withState({ coins: 6 }), 0)).toEqual({
      id: 'buy',
      text: 'You can buy something! Pick one.',
    });
    expect(hintFor(withState({ coins: 6, hasStall: true }), 0).text).toBe(
      'You can buy the Longer Rod!',
    );
    expect(hintFor(withState({ coins: 6, hasRod: true, spot: 'deep' }), 0).text).toBe(
      'You can buy the Fish Stall!',
    );
  });

  it('points at the new option after each purchase', () => {
    const stall = withState({ hasStall: true, basket: { minnow: 2, buttonfish: 0 } });
    expect(hintFor(stall, 0).id).toBe('order');
    // One minnow is not worth selling when the order pays more.
    expect(hintFor(withState({ hasStall: true, basket: { minnow: 1, buttonfish: 0 } }), 0).id).toBe(
      'cast',
    );

    const rodAtNear = withState({ hasRod: true, spot: 'near' });
    expect(hintFor(rodAtNear, 0).id).toBe('deep');
    const rodAtDeep = withState({ hasRod: true, spot: 'deep' });
    expect(hintFor(rodAtDeep, 0).id).toBe('cast');
  });

  it('with everything bought, suggests a sale once the basket fills up', () => {
    const done = { hasStall: true, hasRod: true, caught: { minnow: 9, buttonfish: 9 } };
    expect(hintFor(withState({ ...done, basket: { minnow: 0, buttonfish: 2 } }), 0).id).toBe(
      'cast',
    );
    expect(hintFor(withState({ ...done, basket: { minnow: 1, buttonfish: 2 } }), 0).id).toBe(
      'sell',
    );
    expect(hintFor(withState({ ...done, basket: { minnow: 2, buttonfish: 0 } }), 0).id).toBe(
      'order',
    );
  });
});
