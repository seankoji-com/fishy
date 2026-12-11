import { describe, expect, it } from 'vitest';
import { MISS_NOTICE_MS, hintFor } from './hints';
import {
  BITE_WINDOW_MS,
  CAST_GUARD_MS,
  cast,
  initialState,
  reel,
  tick,
  type GameState,
} from './rules';

const half = () => 0.5;
const BITE_AT = 2200;

function withState(patch: Partial<GameState>): GameState {
  return { ...initialState(), ...patch };
}

describe('hints', () => {
  it('walks a new player through cast, wait and reel', () => {
    const start = initialState();
    expect(hintFor(start, 0)).toEqual({ id: 'cast', text: 'Tap Cast' });

    const waiting = cast(start, 0, half);
    expect(hintFor(waiting, 100).id).toBe('wait');

    const biting = tick(waiting, BITE_AT);
    expect(hintFor(biting, BITE_AT)).toEqual({ id: 'reel', text: 'Now! Tap Reel!' });

    // Cast is not ready for a moment after a catch, so the hint waits too.
    const at = BITE_AT + 100;
    const caught = reel(biting, at);
    expect(hintFor(caught, at)).toEqual({ id: 'caught', text: 'Got one!' });
    expect(hintFor(caught, at + CAST_GUARD_MS - 1).id).toBe('caught');
    expect(hintFor(caught, at + CAST_GUARD_MS)).toEqual({ id: 'cast', text: 'Tap Cast' });
  });

  it('says so when a fish gets away, then goes back to the next step', () => {
    const waiting = cast(initialState(), 0, half);
    const missedAt = BITE_AT + BITE_WINDOW_MS;
    const missed = tick(waiting, missedAt);
    expect(hintFor(missed, missedAt).id).toBe('missed');
    expect(hintFor(missed, missedAt + MISS_NOTICE_MS - 1).id).toBe('missed');
    expect(hintFor(missed, missedAt + MISS_NOTICE_MS).id).toBe('cast');

    // Casting again straight away keeps the news on screen for a moment.
    const again = cast(missed, missedAt + 50, half);
    expect(hintFor(again, missedAt + 100).id).toBe('missed-wait');
    expect(hintFor(again, missedAt + MISS_NOTICE_MS).id).toBe('wait');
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
