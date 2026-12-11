import { describe, expect, it } from 'vitest';
import {
  CATCH_NOTICE_MS,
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
  PLACE_X,
  cast,
  holdStart,
  hook,
  stow,
  tick,
  walkTo,
  type FightingPhase,
  type GameState,
  type WaitingPhase,
} from './rules';
import { fightWell, fresh, goTo, half, low, seasoned, withCustomers } from './test-helpers';

function waitingPhase(state: GameState): WaitingPhase {
  if (state.phase.kind !== 'waiting') throw new Error('not waiting');
  return state.phase;
}

function fightingPhase(state: GameState): FightingPhase {
  if (state.phase.kind !== 'fighting') throw new Error('not fighting');
  return state.phase;
}

describe('hints', () => {
  it('walks a new player through the first cast, the first bite and the first fight', () => {
    const start = fresh();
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
  });

  it('walks the catch to the bucket and the cat back to the edge', () => {
    const waiting = cast(fresh(), 0, low);
    const { biteAt } = waitingPhase(waiting);
    const landed = fightWell(hook(waiting, biteAt + 100, low), biteAt + 100);
    const at = landed.state.lastOutcome?.at ?? 0;

    // The catch is cheered for a moment, with where to take it.
    expect(hintFor(landed.state, at)).toEqual({
      id: 'caught',
      text: 'Got one! Take it to the bucket.',
    });
    expect(hintFor(landed.state, at + CATCH_NOTICE_MS - 1).id).toBe('caught');
    expect(hintFor(landed.state, at + CATCH_NOTICE_MS)).toEqual({
      id: 'carry',
      text: 'Take it to the bucket',
    });

    // On the way the hint stays the same. At the bucket it names the button.
    const walking = walkTo(landed.state, 'bucket', landed.now);
    expect(hintFor(walking, landed.now + 300).id).toBe('caught');
    const atBucket = goTo(landed.state, 'bucket', landed.now);
    expect(hintFor(atBucket.state, atBucket.now)).toEqual({
      id: 'stow',
      text: 'Put it in the bucket!',
    });

    // With the fish in the bucket, the next thing is the edge again.
    const stowed = stow(atBucket.state, atBucket.now);
    expect(hintFor(stowed, atBucket.now)).toEqual({ id: 'walk', text: 'Walk to the edge to fish' });
    const back = goTo(stowed, 'edge', atBucket.now);
    expect(hintFor(back.state, back.now)).toEqual({ id: 'cast', text: 'Tap Cast' });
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
      carrying: { fish: 'minnow', sizeCm: 11 },
      lastOutcome: { kind: 'caught', fish: 'minnow', at: 1000, sizeCm: 11, newBest: true },
    });
    expect(hintFor(state, 1100)).toEqual({
      id: 'caught',
      text: 'New best! Take it to the bucket.',
    });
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

  it('calls the cat to the stall when a customer can be served', () => {
    const stocked = fresh({ basket: { minnow: 1, buttonfish: 0 } });
    // Fish in the bucket and nobody to sell to: keep fishing.
    expect(hintFor(stocked, 0).id).toBe('cast');

    const customer = withCustomers(stocked, 0, 'minnow');
    expect(hintFor(customer, 0)).toEqual({
      id: 'customer',
      text: 'A customer! Walk to the stall.',
    });
    // A customer the bucket cannot serve is no reason to leave the water.
    expect(hintFor(withCustomers(fresh(), 0, 'minnow'), 0).id).toBe('cast');
    expect(hintFor(withCustomers(fresh({ ...stocked, hasStall: true }), 0, 'pair'), 0).id).toBe(
      'cast',
    );

    const atStall = { ...customer, x: PLACE_X.stall };
    expect(hintFor(atStall, 0)).toEqual({ id: 'serve', text: 'Tap Sell!' });
    // Still walking in: not yet.
    const early = withCustomers(stocked, 500, 'minnow');
    expect(hintFor(early, 0).id).toBe('cast');
  });

  it('says why nothing can be sold while the cat stands at the stall', () => {
    const atStall = fresh({ x: PLACE_X.stall });
    expect(hintFor(atStall, 0)).toEqual({ id: 'walk', text: 'No fish to sell. Go fishing!' });

    const stocked = { ...atStall, basket: { minnow: 1, buttonfish: 0 } };
    expect(hintFor(stocked, 0)).toEqual({ id: 'stall', text: 'Wait for a customer…' });
    expect(hintFor(withCustomers({ ...stocked, hasStall: true }, 0, 'pair'), 0)).toEqual({
      id: 'stall',
      text: 'They want other fish.',
    });
  });

  it('points at the purchase choice once it is affordable', () => {
    expect(hintFor(fresh({ coins: 6 }), 0)).toEqual({
      id: 'buy',
      text: 'You can buy something! Pick one.',
    });
    expect(hintFor(fresh({ coins: 6, hasStall: true }), 0).text).toBe(
      'You can buy the Longer Rod!',
    );
    expect(hintFor(fresh({ coins: 6, hasRod: true, spot: 'deep' }), 0).text).toBe(
      'You can buy the Fish Stall!',
    );
    // Wherever the cat stands: the shop is not on the dock.
    expect(hintFor(fresh({ coins: 6, x: PLACE_X.stall }), 0).id).toBe('buy');
    // A fish in the paw comes first.
    expect(hintFor(fresh({ coins: 6, carrying: { fish: 'minnow', sizeCm: 7 } }), 0).id).toBe(
      'carry',
    );
  });

  it('points at the deep spot after the rod is bought', () => {
    const rodAtNear = fresh({ hasRod: true, spot: 'near' });
    expect(hintFor(rodAtNear, 0)).toEqual({ id: 'deep', text: 'Tap the deep spot!' });
    const rodAtDeep = fresh({ hasRod: true, spot: 'deep' });
    expect(hintFor(rodAtDeep, 0).id).toBe('cast');
  });

  it('away from the edge with nothing else to do, sends the cat back to fish', () => {
    expect(hintFor(fresh({ x: PLACE_X.bucket }), 0)).toEqual({
      id: 'walk',
      text: 'Walk to the edge to fish',
    });
    expect(hintFor(fresh({ x: 70 }), 0).id).toBe('walk');
    expect(hintFor(walkTo(fresh(), 'stall', 0), 500).id).toBe('walk');
  });
});
