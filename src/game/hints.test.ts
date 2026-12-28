import { describe, expect, it } from 'vitest';
import {
  CATCH_NOTICE_MS,
  FIGHT_ON,
  FIRST_FIGHT,
  FIRST_WAIT,
  MISS_NOTICE_MS,
  MISS_TEXT,
  NIGHT_HINT,
  NOT_A_FISH,
  PULLING,
  TOO_SMALL,
  WATCHING,
  hintFor,
  missText,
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
import {
  castDice,
  fightWell,
  fresh,
  goTo,
  half,
  low,
  seasoned,
  withCustomers,
} from './test-helpers';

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
    expect(hintFor(waiting, 100)).toEqual({ id: 'wait', text: 'Only hook a big fish that bites!' });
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
    const held = holdStart(fight, pull.from - 100);
    expect(hintFor(held, pull.from)).toEqual({ id: 'pull', text: "It's pulling! Let go!" });
    expect(hintFor(held, pull.to - 1)).toBe(PULLING);
    expect(hintFor(fight, pull.from)).toEqual({ id: 'pull', text: "It's pulling! Wait…" });
    expect(hintFor(fight, pull.to)).toBe(FIRST_FIGHT);
    const landed = fightWell(fight, biteAt + 100);
    expect(hintFor(landed.state, landed.now).text).toContain('giant candy cane');
  });

  it('walks the catch to the bucket and the cat back to the edge', () => {
    const waiting = cast(fresh(), 0, half);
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
    expect(WATCHING.text).toBe('Watch the water…');

    // The hint says the same thing during the bite: the bobber is the signal.
    const biting = tick(waiting, biteAt);
    expect(hintFor(biting, biteAt + 10)).toBe(WATCHING);

    const fight = hook(biting, biteAt + 100, low);
    const pull = fightingPhase(fight).pulls[0] ?? { from: 0, to: 0 };
    expect(hintFor(fight, biteAt + 150)).toBe(FIGHT_ON);
    expect(FIGHT_ON.text).toBe('Hold to reel!');
    expect(hintFor(holdStart(fight, pull.from), pull.from + 10)).toBe(PULLING);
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
      small: 'Too small! Let it go.',
      snag: 'Snagged! That was not a fish.',
      nothing: "Nothing's biting. Cast again.",
    });

    // `half`: one tiddler that nibbles, then the bite.
    const waiting = cast(seasoned(), 0, half);
    const { visitors, biteAt, biteEndsAt } = waitingPhase(waiting);
    const nibbleAt = visitors[0]?.dip?.from ?? 0;

    const spooked = hook(waiting, 1000, low);
    expect(hintFor(spooked, 1000)).toEqual({ id: 'missed', text: 'Too soon! It swam off.' });

    const small = hook(waiting, nibbleAt + 100, low);
    expect(hintFor(small, nibbleAt + 100)).toEqual({ id: 'missed', text: 'Too small! Let it go.' });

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

  it('reports the fight result across sunset before pointing home', () => {
    const waiting = cast(seasoned(), 0, half);
    const at = waitingPhase(waiting).biteAt + 50;
    const fight = { ...hook(waiting, at, low), dayEndsAt: at + 100 };
    const snap = tick(holdStart(fight, at), at + 10_000);
    const escape = tick(fight, at + 60_000);
    for (const state of [snap, escape]) {
      const result = state.lastOutcome!;
      if (result.kind !== 'missed') throw new Error('expected a lost fish');
      expect(result.at).toBeGreaterThan(fight.dayEndsAt);
      expect(hintFor(state, result.at)).toEqual({ id: 'missed', text: missText(result) });
      expect(hintFor(state, result.at + MISS_NOTICE_MS).text).toBe(NIGHT_HINT);
    }
    const landed = fightWell(fight, at);
    const caught = landed.state.lastOutcome!;
    if (caught.kind !== 'caught') throw new Error('expected a catch');
    for (const extra of [{ cane: true }, { pet: 'queen' as const }, {}]) {
      const state = { ...landed.state, lastOutcome: { ...caught, ...extra } };
      expect(hintFor(state, landed.now).id).toBe('caught');
      expect(hintFor(state, landed.now + 4000).text).toBe(NIGHT_HINT);
    }
  });

  it('stops inviting another cast when a no-bite notice crosses sunset', () => {
    const waiting = cast(seasoned(), 0, castDice('minnow', [], false));
    const at = waitingPhase(waiting).biteAt;
    const missed = tick({ ...waiting, dayEndsAt: at + 100 }, at);
    expect(hintFor(missed, at).text).toBe("Nothing's biting. Cast again.");
    const night = tick(missed, at + 100);
    expect(hintFor(night, at + 100).text).toBe(NIGHT_HINT);
    expect(hintFor(night, at + 1000).text).toBe(NIGHT_HINT);
  });

  it('casting again straight after a miss keeps the news on screen for a moment', () => {
    const waiting = cast(seasoned(), 0, low);
    const missedAt = waitingPhase(waiting).biteEndsAt;
    const missed = tick(waiting, missedAt);
    const again = cast(missed, missedAt + 50, low);
    expect(hintFor(again, missedAt + 100)).toEqual({ id: 'missed-wait', text: 'It got away!' });
    expect(hintFor(again, missedAt + MISS_NOTICE_MS)).toBe(WATCHING);
  });

  it('clears retry feedback before either a real bite or a false dunk', () => {
    const missed = hook(cast(seasoned(), 0, low), 500, low);
    const real = cast(missed, 500, low);
    const fake = cast(missed, 500, castDice('minnow', [['tiddler', 0.9]]));
    const bite = waitingPhase(real).biteAt;
    const dunk = waitingPhase(fake).visitors[0]?.dip?.from ?? 0;
    expect(dunk).toBeGreaterThan(500);
    for (const [castState, at] of [
      [real, bite],
      [fake, dunk],
    ] as const) {
      expect(at - 500).toBeLessThan(MISS_NOTICE_MS);
      expect(hintFor(tick(castState, at - 1), at - 1)).toBe(WATCHING);
      expect(hintFor(tick(castState, at), at)).toBe(WATCHING);
    }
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
    expect(hintFor(rodAtNear, 0)).toEqual({ id: 'deep', text: 'Hold Shift or Space for deep!' });
    expect(hintFor(rodAtNear, 0, true).text).toBe('Tap deep, then Cast');
    const rodAtDeep = fresh({ hasRod: true, spot: 'deep' });
    expect(hintFor(rodAtDeep, 0).id).toBe('cast');
    expect(hintFor(rodAtDeep, 0, true).text).toBe('Tap near or deep, then Cast');
  });

  it('sends the cat home for its scuba gear once the Abyssal Coil is bought', () => {
    const coil = fresh({ hasRod: true, hasStall: true, seaRod: true, spot: 'deep' });
    expect(hintFor(coil, 0)).toEqual({ id: 'scuba', text: 'Use the mirror for scuba!' });
    // Away from the edge the dock's own hints come first.
    expect(hintFor({ ...coil, x: PLACE_X.stall }, 0).id).toBe('walk');
    expect(hintFor({ ...coil, spot: 'ocean' }, 0).text).toBe('Cast in The Deep Sea');
    const dived = { ...coil, caught: { ...coil.caught, jelly: 1 } };
    expect(hintFor(dived, 0).id).toBe('cast');
  });

  it('retires the deep hint when the first deep catch is a Zebra Eel', () => {
    const backAtNear = fresh({
      hasRod: true,
      hasStall: true,
      spot: 'near',
      caught: { minnow: 5, buttonfish: 0, eel: 1 },
    });
    expect(hintFor(backAtNear, 0).id).toBe('cast');
    expect(hintFor(backAtNear, 0, true).id).toBe('cast');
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

describe('hints about what comes to the circle', () => {
  const novice = fresh({ caught: { minnow: 1, buttonfish: 0 } });

  it('names what came up on a snag', () => {
    const names = { leaf: 'a leaf', boot: 'a boot', bottle: 'a bottle', crab: 'a crab' } as const;
    (['leaf', 'boot', 'bottle', 'crab'] as const).forEach((thing, index) => {
      const waiting = cast(seasoned(), 0, castDice('minnow', [['thing', (index + 0.5) / 4]]));
      const at = (waitingPhase(waiting).visitors[0]?.from ?? 0) + 100;
      const snagged = hook(waiting, at, low);
      expect(hintFor(snagged, at)).toEqual({ id: 'missed', text: `Snagged ${names[thing]}!` });
      expect(hintFor(snagged, at + MISS_NOTICE_MS).id).toBe('cast');
    });
    // A snag with nothing named still says something.
    expect(missText({ kind: 'missed', at: 0, why: 'snag' })).toBe('Snagged! That was not a fish.');
    expect(missText({ kind: 'missed', at: 0, why: 'spooked' })).toBe(MISS_TEXT.spooked);
  });

  it('says when a cast ran out with no bite', () => {
    const waiting = cast(seasoned(), 0, castDice('minnow', [], false));
    const { biteAt } = waitingPhase(waiting);
    const over = tick(waiting, biteAt);
    expect(hintFor(over, biteAt)).toEqual({ id: 'missed', text: "Nothing's biting. Cast again." });
  });

  it('for the first few casts it names each visitor that is not worth hooking', () => {
    // A novice gets one visitor at most. 0.999: a thing drifts in.
    const drifting = cast(novice, 0, () => 0.999);
    const thing = waitingPhase(drifting).visitors[0];
    expect(thing?.kind).toBe('thing');
    expect(hintFor(drifting, (thing?.from ?? 0) - 1)).toBe(WATCHING);
    expect(hintFor(drifting, thing?.from ?? 0)).toBe(NOT_A_FISH);
    expect(NOT_A_FISH.text).toBe('Not a fish. Leave it!');
    expect(hintFor(drifting, thing?.to ?? 0)).toBe(WATCHING);

    const nibbling = cast(novice, 0, half);
    const tiddler = waitingPhase(nibbling).visitors[0];
    expect(tiddler?.kind).toBe('tiddler');
    expect(hintFor(nibbling, (tiddler?.from ?? 0) + 10)).toBe(TOO_SMALL);
    expect(TOO_SMALL.text).toBe('Too small. Leave it!');

    // A proper fish that only looks gets no warning: it may be the one.
    const looking = cast(novice, 0, castDice('minnow', [['fish']]));
    const looker = waitingPhase(looking).visitors[0];
    expect(looker?.kind).toBe('fish');
    expect(hintFor(looking, (looker?.from ?? 0) + 10)).toBe(WATCHING);
  });

  it('after a few catches the player is left to tell them apart', () => {
    const drifting = cast(seasoned(), 0, castDice('minnow', [['thing']]));
    const thing = waitingPhase(drifting).visitors[0];
    expect(hintFor(drifting, (thing?.from ?? 0) + 10)).toBe(WATCHING);
    const tugging = cast(seasoned(), 0, castDice('minnow', [['tiddler', 0.9]]));
    const tiddler = waitingPhase(tugging).visitors[0];
    expect(hintFor(tugging, (tiddler?.dip?.from ?? 0) + 10)).toBe(WATCHING);
  });

  it('the first bite is announced on the hint, and a first cast has nothing else to announce', () => {
    const waiting = cast(fresh(), 0, () => 0.999);
    expect(waitingPhase(waiting).visitors).toEqual([]);
    expect(hintFor(waiting, 1000).text).toBe('Only hook a big fish that bites!');
  });
});
