import { describe, expect, it } from 'vitest';
import {
  DOCK_LENGTH,
  FIGHT_ESCAPE,
  FIGHT_START,
  HOOK_SETTLE_MS,
  PLACE_X,
  RELEASE_MS,
  SIZE_CM,
  THINGS,
  cast,
  holdStart,
  hook,
  release,
  serve,
  stow,
  tick,
  walkStart,
  walkTo,
  type FightingPhase,
  type GameState,
  type WaitingPhase,
} from '../game/rules';
import {
  castDice,
  fightWell,
  fresh,
  goTo,
  half,
  low,
  seasoned,
  stowCatch,
  withCustomers,
} from '../game/test-helpers';
import { actionLabel } from './app';
import {
  BUCKET_SLOTS,
  BUTTONFISH,
  CAT,
  CAT_POSES,
  CUSTOMER_HEIGHT,
  CUSTOMER_NAMES,
  INK,
  bucket,
  buttonfish,
  cat,
  customer,
  minnow,
  orderBubble,
  sketch,
  thing,
  type CatPose,
} from './art';
import {
  BUCKET_X,
  DECK_END,
  FISH_SIZE,
  LETTER_SIZE,
  QUEUE_X,
  SCENE,
  SPOTS,
  TIDDLER_SIZE,
  WATER_Y,
  dockX,
  fishPoint,
  sceneScale,
} from './scene';
import { reelEffect } from './sound';
import {
  BAIT_SPOT,
  BLINK_EVERY_MS,
  BLINK_MS,
  CAUGHT_SHOW_MS,
  HANDOVER_MS,
  LEAVE_SHOW_MS,
  LIFT_MS,
  RELEASE_SHOW_MS,
  SERVE_SHOW_MS,
  SNAG_HANG_MS,
  SNAP_SHOW_MS,
  STEP_MS,
  STOW_MS,
  bucketFish,
  castProgress,
  catchLabel,
  crowdView,
  describeBasket,
  describeBests,
  describeOrder,
  describeQueue,
  fightView,
  sceneView,
  visitorView,
  waterNews,
} from './view';

function count(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

function waitingPhase(state: GameState): WaitingPhase {
  if (state.phase.kind !== 'waiting') throw new Error('not waiting');
  return state.phase;
}

function fightingPhase(state: GameState): FightingPhase {
  if (state.phase.kind !== 'fighting') throw new Error('not fighting');
  return state.phase;
}

describe("the cat's paws", () => {
  it('covers every pose there is', () => {
    expect([...CAT_POSES].sort()).toEqual(
      ['alert', 'caught', 'fight', 'fish', 'serve', 'stand', 'strain'].sort(),
    );
  });

  it('standing: both paws rest on the chest and no arm is out', () => {
    const { ink } = cat('stand');
    expect(count(ink, CAT.pawLeft)).toBe(1);
    expect(count(ink, CAT.pawRight)).toBe(1);
    expect(ink).not.toContain(CAT.rodArm);
    expect(ink).not.toContain(CAT.raisedArm);
  });

  it.each<CatPose>(['fish', 'alert', 'fight', 'strain', 'serve'])(
    '%s: the right arm is out, so only the other paw stays on the chest',
    (pose) => {
      const { ink } = cat(pose);
      expect(count(ink, CAT.rodArm)).toBe(1);
      expect(count(ink, CAT.pawLeft)).toBe(1);
      expect(ink).not.toContain(CAT.pawRight);
      expect(ink).not.toContain(CAT.raisedArm);
    },
  );

  it('caught: the raised arm lifts the fish, so only the other paw stays on the chest', () => {
    for (const held of ['minnow', 'buttonfish'] as const) {
      for (const size of [0, 0.5, 1]) {
        const { ink } = cat('caught', held, size);
        expect(count(ink, CAT.raisedArm)).toBe(1);
        expect(count(ink, CAT.pawLeft)).toBe(1);
        expect(ink).not.toContain(CAT.pawRight);
        expect(ink).not.toContain(CAT.rodArm);
        expect(ink).toContain('data-part="held-fish"');
      }
    }
  });

  it('never draws an arm and its paw at the same time, in any pose, at any step of the walk', () => {
    for (const pose of CAT_POSES) {
      for (const step of [0, 1, 2] as const) {
        for (const blink of [false, true]) {
          const scuba = blink && step !== 1;
          const { ink } = cat(pose, 'minnow', 0.5, { step, blink, lift: step === 1, scuba });
          const arms = count(ink, CAT.rodArm) + count(ink, CAT.raisedArm);
          const paws = count(ink, CAT.pawLeft) + count(ink, CAT.pawRight);
          expect(arms + paws).toBe(2);
          expect(arms).toBe(pose === 'stand' ? 0 : 1);
        }
      }
    }
  });

  it('scuba gear adds a tank, a mask and a snorkel, and uses neither paw', () => {
    for (const pose of CAT_POSES) {
      const plain = cat(pose, 'minnow').ink;
      const { ink, wash } = cat(pose, 'minnow', 0.5, { scuba: true });
      expect(ink).toContain('data-part="tank"');
      expect(ink).toContain('data-part="mask"');
      expect(ink).toContain('data-part="snorkel"');
      expect(wash).toContain('#80DBFF');
      expect(count(ink, CAT.pawLeft)).toBe(count(plain, CAT.pawLeft));
      expect(count(ink, CAT.pawRight)).toBe(count(plain, CAT.pawRight));
      // The tank is behind the body.
      expect(ink.indexOf('data-part="tank"')).toBeLessThan(ink.indexOf('data-part="body"'));
    }
    expect(cat('stand').ink).not.toContain('data-part="mask"');
  });

  it('walking with free paws: both paws stay on the chest while the legs step', () => {
    const standing = cat('stand').ink;
    const left = cat('stand', null, 0.5, { step: 1 }).ink;
    const right = cat('stand', null, 0.5, { step: 2 }).ink;
    for (const ink of [left, right]) {
      expect(count(ink, CAT.pawLeft)).toBe(1);
      expect(count(ink, CAT.pawRight)).toBe(1);
      expect(ink).toContain(CAT.legLeft);
      expect(ink).toContain(CAT.legRight);
    }
    // The two steps are different drawings, and neither is the standing one.
    expect(left).not.toBe(right);
    expect(left).not.toBe(standing);
    expect(standing).not.toContain('data-part="leg-left" transform');
    expect(left).toContain('data-part="leg-left" transform="translate(3 -4)"');
    expect(right).toContain('data-part="leg-right" transform="translate(3 -4)"');
  });

  it('carrying a catch along the dock: the raised arm keeps its paw off the chest', () => {
    for (const step of [1, 2] as const) {
      const { ink } = cat('caught', 'buttonfish', 0.5, { step });
      expect(count(ink, CAT.raisedArm)).toBe(1);
      expect(count(ink, CAT.pawLeft)).toBe(1);
      expect(ink).not.toContain(CAT.pawRight);
      expect(ink).toContain('data-part="held-fish"');
    }
  });

  it('serving: the arm that hands over the fish is not the rod arm by name', () => {
    expect(cat('serve').ink).toContain('data-part="arm-serve"');
    expect(cat('fish').ink).toContain('data-part="arm-rod"');
    expect(cat('serve').ink).toContain(CAT.happyEyes);
  });

  it('blinks with the dot eyes only', () => {
    expect(cat('stand', null, 0.5, { blink: true }).ink).toContain(CAT.blink);
    expect(cat('stand').ink).not.toContain(CAT.blink);
    // Wide eyes at a bite and a happy face do not blink.
    expect(cat('alert', null, 0.5, { blink: true }).ink).not.toContain(CAT.blink);
    expect(cat('caught', 'minnow', 0.5, { blink: true }).ink).not.toContain(CAT.blink);
  });

  it("keeps the drawing's round body, long curved tail and pointy ears in every pose", () => {
    for (const pose of CAT_POSES) {
      const { ink } = cat(pose, 'minnow');
      const earsUp = pose === 'alert' || pose === 'strain';
      expect(ink).toContain(CAT.tail);
      expect(ink).toContain('data-part="body"');
      expect(ink).toContain(CAT.mouth);
      expect(ink).toContain(earsUp ? CAT.earLeftAlert : CAT.earLeft);
    }
  });

  it('fighting: a set brow; straining: eyes screwed shut', () => {
    expect(cat('fight').ink).toContain(CAT.brows);
    expect(cat('fish').ink).not.toContain(CAT.brows);
    expect(cat('strain').ink).toContain(CAT.shutEyes);
    expect(cat('fight').ink).not.toContain(CAT.shutEyes);
  });

  it('holds up a bigger fish bigger', () => {
    const scaleOf = (ink: string) =>
      Number(/data-part="held-fish" transform="[^"]*scale\(([\d.]+)\)/.exec(ink)?.[1]);
    const small = scaleOf(cat('caught', 'minnow', 0).ink);
    const big = scaleOf(cat('caught', 'minnow', 1).ink);
    expect(big).toBeGreaterThan(small);
    // A size out of range cannot blow the fish up.
    expect(scaleOf(cat('caught', 'minnow', 40).ink)).toBe(big);
  });
});

describe('fish drawings', () => {
  it('the Buttonfish has its wavy tail, hanging fin, scale marks and dot eye', () => {
    const { ink, wash } = buttonfish();
    expect(ink).toContain(BUTTONFISH.tail);
    expect(ink).toContain(BUTTONFISH.fin);
    expect(count(ink, 'q-4,3 0,6')).toBe(BUTTONFISH.scales.length);
    expect(ink).toContain('<circle class="k" cx="30" cy="-4" r="3.4"/>');
    expect(wash).toContain('#FFB45C');
  });

  it('the minnow is a different, smaller fish', () => {
    expect(minnow().ink).not.toBe(buttonfish().ink);
    expect(minnow().wash).toContain('#A8EBC8');
  });
});

describe('customers, their orders and the bucket', () => {
  it('each of the eight customers has a different drawing', () => {
    expect(CUSTOMER_NAMES).toEqual([
      'duck',
      'frog',
      'rabbit',
      'cow',
      'octopus',
      'jellyfish',
      'Turtle Bub',
      'Disco Penguin',
    ]);
    expect(CUSTOMER_HEIGHT).toHaveLength(CUSTOMER_NAMES.length);
    const drawings = CUSTOMER_NAMES.map((_, look) => customer(look).ink);
    expect(new Set(drawings).size).toBe(CUSTOMER_NAMES.length);
    for (const ink of drawings) {
      expect(ink).toContain('data-part="body"');
      expect(ink).toContain('data-part="head"');
    }
    // A look past the end still draws somebody.
    expect(customer(9).ink).toBe(customer(1).ink);
  });

  it('a customer shows how the visit went', () => {
    for (const look of CUSTOMER_NAMES.keys()) {
      const calm = customer(look, 'calm').ink;
      const happy = customer(look, 'happy').ink;
      const sad = customer(look, 'sad').ink;
      expect(new Set([calm, happy, sad]).size).toBe(3);
      expect(sad).toContain('data-part="brows"');
      expect(calm).not.toContain('data-part="brows"');
    }
  });

  it('a served customer walks off with what they bought', () => {
    expect(customer(0).ink).not.toContain('data-part="bought"');
    const one = customer(0, 'happy', 'minnow');
    const two = customer(0, 'happy', 'pair');
    const big = customer(0, 'happy', 'buttonfish');
    expect(one.ink).toContain('data-part="bought"');
    expect(count(two.wash, '#A8EBC8')).toBe(count(one.wash, '#A8EBC8') + 1);
    expect(big.wash).toContain('#FFB45C');
  });

  it('the order bubble draws one fish for each fish wanted, without a timer', () => {
    expect(count(orderBubble('minnow').ink, 'data-part="wanted"')).toBe(1);
    expect(count(orderBubble('pair').ink, 'data-part="wanted"')).toBe(2);
    expect(count(orderBubble('buttonfish').ink, 'data-part="wanted"')).toBe(1);
    expect(orderBubble('buttonfish').ink).toContain(BUTTONFISH.tail);
    expect(orderBubble('pair').ink).not.toContain(BUTTONFISH.tail);
    for (const order of ['minnow', 'pair', 'buttonfish'] as const) {
      expect(count(orderBubble(order).ink, 'data-part="patience"')).toBe(0);
      // No words: the order is read from the pictures.
      expect(orderBubble(order).ink).not.toContain('<text');
    }
  });

  it('the bucket holds water, with heads and tails coming up out of it and spray kept hidden', () => {
    const full = bucket(['buttonfish', 'minnow', 'minnow']);
    expect(full.ink).toContain('data-part="water"');
    expect(full.ink).toContain('data-slosh');
    expect(bucket([]).ink).not.toContain('data-slosh');
    // Heads, with an eye, take turns with tails.
    expect(count(full.ink, 'class="k"')).toBe(2);
    expect(count(full.ink, 'data-splash opacity="0"')).toBe(1);
    expect(count(full.wash, 'data-splash opacity="0"')).toBe(1);
    // The fish come after the bucket, so they are in front of its water.
    expect(full.ink.indexOf('data-flop')).toBeGreaterThan(full.ink.indexOf('data-part="water"'));
  });

  it('the bucket shows a tail for each fish, up to four', () => {
    expect(count(bucket([]).ink, 'data-flop')).toBe(0);
    expect(count(bucket(['minnow']).ink, 'data-flop')).toBe(1);
    expect(count(bucket(['buttonfish', 'minnow', 'minnow']).ink, 'data-flop')).toBe(3);
    const many = bucket(['minnow', 'minnow', 'minnow', 'minnow', 'minnow', 'minnow']);
    expect(count(many.ink, 'data-flop')).toBe(BUCKET_SLOTS.length);
    expect(bucket(['buttonfish']).wash).toContain('#FFB45C');
    expect(bucket(['minnow']).wash).toContain('#A8EBC8');
  });

  it('picks which fish show over the rim', () => {
    expect(bucketFish({ minnow: 0, buttonfish: 0 })).toEqual([]);
    expect(bucketFish({ minnow: 2, buttonfish: 1 })).toEqual(['buttonfish', 'minnow', 'minnow']);
    expect(bucketFish({ minnow: 9, buttonfish: 0 })).toHaveLength(4);
    expect(bucketFish({ minnow: 9, buttonfish: 9 })).toEqual(Array(4).fill('buttonfish'));
  });
});

describe('things that are not fish', () => {
  it('there is a drawing for each one, and each is its own shape', () => {
    expect(THINGS).toEqual(['leaf', 'boot', 'bottle', 'crab']);
    const drawings = THINGS.map((id) => thing(id));
    expect(new Set(drawings.map((each) => each.ink)).size).toBe(THINGS.length);
    for (const id of THINGS) {
      const { ink, wash } = thing(id);
      expect(ink).toContain(`data-part="${id}"`);
      // An outline that hides what is behind it, and some highlighter.
      expect(ink).toContain('class="p"');
      expect(wash).toContain('fill=');
      // No words: the shape says what it is.
      expect(ink).not.toContain('<text');
    }
  });

  it('a tiddler is drawn well under half the size of either proper fish', () => {
    // The minnow's shadow is 43 long and the Buttonfish's 72.
    const tiddler = 43 * TIDDLER_SIZE;
    expect(tiddler).toBeLessThan(43 * FISH_SIZE.minnow * 0.5);
    expect(tiddler).toBeLessThan(72 * FISH_SIZE.buttonfish * 0.5);
  });

  it('none of them is drawn like a fish', () => {
    for (const id of THINGS) {
      const { ink } = thing(id);
      expect(ink).not.toContain(BUTTONFISH.tail);
      expect(ink).not.toBe(minnow().ink);
      expect(ink).not.toBe(buttonfish().ink);
    }
  });
});

describe('sketch', () => {
  it('draws black ink first and the highlighter offset on top', () => {
    const svg = sketch(minnow(), { at: 'translate(10 20) scale(2)', scale: 2 });
    expect(INK).toBe('#18181B');
    expect(svg.indexOf('class="ink"')).toBeLessThan(svg.indexOf('class="wash"'));
    expect(svg).toContain('filter="url(#wob)"');
    expect(svg).toContain('stroke-width="1.3"');
    expect(svg).toContain('<g class="wash" transform="translate(3 2)">');
  });

  it('can leave the wobble off for things that move', () => {
    expect(sketch(minnow(), { filter: '' })).not.toContain('filter=');
  });

  it('a mirrored drawing keeps its highlighter right and down of the outline', () => {
    const svg = sketch(minnow(), { at: 'scale(0.85)', scale: 0.85, mirror: true });
    expect(count(svg, 'transform="scale(0.85) scale(-1 1)"')).toBe(2);
    expect(svg).toContain('<g class="wash" transform="translate(3 2)">');
    expect(sketch(minnow(), { mirror: true })).toContain('transform="scale(-1 1)"');
  });
});

describe('what the scene shows', () => {
  // A seasoned player: `half` gives one tiddler that nibbles before the bite.
  const start: GameState = fresh({ caught: { minnow: 3, buttonfish: 0 } });
  const waiting = cast(start, 0, half);
  const { visitors, biteAt, biteEndsAt } = waitingPhase(waiting);
  const nibble = visitors[0]?.dip ?? { from: 0, to: 0 };
  const nibbleAt = nibble.from;
  const biting = tick(waiting, biteAt);
  const HOOKED = biteAt + 100;
  const fight = hook(biting, HOOKED, low);
  const pull = fightingPhase(fight).pulls[0] ?? { from: 0, to: 0 };
  const landed = fightWell(fight, HOOKED);
  const caughtAt = landed.state.lastOutcome?.at ?? 0;

  it('keeps the following shadows only through the flight of the next cast', () => {
    const { state, now } = stowCatch(landed.state, landed.now);
    const next = cast(state, now, half);
    expect(sceneView(waiting, 0).follower).toBeNull();
    expect(sceneView(next, now + 200).follower).toBe(caughtAt);
    expect(castProgress(next, now + 200)).toBe(0.5);
    expect(castProgress(next, now, true)).toBe(1);
    expect(sceneView(next, now + HOOK_SETTLE_MS).follower).toBeNull();
  });

  it('picks the pose from the state', () => {
    expect(sceneView(start, 0)).toMatchObject({ pose: 'stand', line: 'none' });
    expect(sceneView(waiting, 10)).toMatchObject({ pose: 'fish', line: 'casting' });
    expect(sceneView(waiting, HOOK_SETTLE_MS)).toMatchObject({ pose: 'fish', line: 'waiting' });
    expect(sceneView(biting, biteAt)).toMatchObject({ pose: 'alert', line: 'biting' });
    expect(sceneView(fight, HOOKED + 10)).toMatchObject({ pose: 'fight', line: 'fighting' });
    expect(sceneView(fight, pull.from + 10)).toMatchObject({ pose: 'strain', line: 'fighting' });
    expect(sceneView(fight, pull.to + 10)).toMatchObject({ pose: 'fight', line: 'fighting' });
    expect(sceneView(landed.state, caughtAt)).toMatchObject({
      pose: 'caught',
      held: 'minnow',
      line: 'none',
    });
  });

  it('a nibble twitches the bobber and leaves the cat as it was', () => {
    expect(sceneView(waiting, nibbleAt - 1)).toMatchObject({ pose: 'fish', line: 'waiting' });
    expect(sceneView(waiting, nibbleAt)).toMatchObject({ pose: 'fish', line: 'nibble' });
    expect(sceneView(waiting, nibble.to - 1).line).toBe('nibble');
    expect(sceneView(waiting, nibble.to).line).toBe('waiting');
  });

  it('the bobber flies out for a moment after the cast, then sits on the water', () => {
    expect(castProgress(start, 0)).toBeNull();
    expect(castProgress(waiting, 0)).toBe(0);
    expect(castProgress(waiting, HOOK_SETTLE_MS / 2)).toBeCloseTo(0.5);
    expect(castProgress(waiting, HOOK_SETTLE_MS)).toBeNull();
    expect(castProgress(biting, biteAt)).toBeNull();
    // Reduced motion: it is on the water at once.
    expect(castProgress(waiting, 10, true)).toBe(1);
  });

  it('letters the size of a catch for a moment, and keeps the fish held up until the bucket', () => {
    const view = sceneView(landed.state, caughtAt + CAUGHT_SHOW_MS - 1);
    expect(view).toMatchObject({
      pose: 'caught',
      held: 'minnow',
      heldCm: SIZE_CM.minnow[0],
      heldSize: 0,
      catchShown: true,
    });
    // The words go; the fish stays in the paw.
    expect(sceneView(landed.state, caughtAt + CAUGHT_SHOW_MS)).toMatchObject({
      pose: 'caught',
      held: 'minnow',
      catchShown: false,
    });
    expect(sceneView(landed.state, caughtAt + 60_000).pose).toBe('caught');
    expect(catchLabel('minnow', 7)).toEqual(['Minnow', '7 cm!']);
    expect(catchLabel('buttonfish', 21)).toEqual(['Buttonfish', '21 cm!']);
  });

  it('the catch pops up out of the water', () => {
    expect(sceneView(landed.state, caughtAt).lift).toBe(true);
    expect(sceneView(landed.state, caughtAt + LIFT_MS - 1).lift).toBe(true);
    expect(sceneView(landed.state, caughtAt + LIFT_MS).lift).toBe(false);
  });

  it('marks a catch that beat the personal best', () => {
    const record: GameState = {
      ...landed.state,
      carrying: { fish: 'minnow', sizeCm: 12 },
      lastOutcome: { kind: 'caught', fish: 'minnow', at: caughtAt, sizeCm: 12, newBest: true },
    };
    expect(sceneView(record, caughtAt + 10)).toMatchObject({
      newBest: true,
      heldCm: 12,
      heldSize: 1,
    });
    expect(sceneView(landed.state, caughtAt + 10).newBest).toBe(false);
    // "New best!" goes with the rest of the lettering.
    expect(sceneView(record, caughtAt + CAUGHT_SHOW_MS).newBest).toBe(false);
  });

  it('carries the catch along the dock, one paw on the chest', () => {
    const walking = walkTo(landed.state, 'bucket', landed.now);
    const view = sceneView(walking, landed.now + 200);
    expect(view).toMatchObject({ pose: 'caught', held: 'minnow', walking: true, facing: -1 });
    expect(view.step).not.toBe(0);
    expect(view.place).toBeNull();
    expect(view.x).toBeLessThan(PLACE_X.edge);
  });

  it('puts the catch down once it is in the bucket', () => {
    const atBucket = goTo(landed.state, 'bucket', landed.now);
    expect(sceneView(atBucket.state, atBucket.now)).toMatchObject({
      pose: 'caught',
      place: 'bucket',
      walking: false,
      step: 0,
    });
    const stowed = stow(atBucket.state, atBucket.now);
    const dropping = sceneView(stowed, atBucket.now + 10);
    expect(dropping).toMatchObject({ pose: 'stand', held: null, catchShown: false });
    // The fish is in the air for a moment before it shows over the rim.
    expect(dropping.stowing).toEqual({ fish: 'minnow', at: atBucket.now });
    expect(dropping.bucket).toEqual([]);
    expect(dropping.basket.minnow).toBe(1);
    const settled = sceneView(stowed, atBucket.now + STOW_MS);
    expect(settled.stowing).toBeNull();
    expect(settled.bucket).toEqual(['minnow']);
  });

  it('walks in two steps, facing the way it goes', () => {
    const walking = walkStart(start, -1, 1000);
    expect(sceneView(start, 1000)).toMatchObject({ walking: false, step: 0, facing: 1 });
    expect(sceneView(walking, 1000)).toMatchObject({ walking: true, step: 1, facing: -1 });
    expect(sceneView(walking, 1000 + STEP_MS).step).toBe(2);
    expect(sceneView(walking, 1000 + 2 * STEP_MS).step).toBe(1);
    expect(sceneView(walking, 1000 + STEP_MS).pose).toBe('stand');
    // It gets somewhere.
    expect(sceneView(walking, 2000).x).toBeLessThan(sceneView(walking, 1500).x);
  });

  it('blinks now and then', () => {
    expect(sceneView(start, 0).blink).toBe(false);
    expect(sceneView(start, BLINK_EVERY_MS - BLINK_MS - 1).blink).toBe(false);
    expect(sceneView(start, BLINK_EVERY_MS - BLINK_MS).blink).toBe(true);
    expect(sceneView(start, BLINK_EVERY_MS - 1).blink).toBe(true);
    expect(sceneView(start, BLINK_EVERY_MS).blink).toBe(false);
    expect(sceneView(start, BLINK_EVERY_MS * 2 - 1).blink).toBe(true);
  });

  it('pulls the empty line back before standing after a fish gets away', () => {
    const missed = tick(biting, biteEndsAt);
    expect(sceneView(missed, biteEndsAt)).toMatchObject({ pose: 'fish', line: 'returning' });
    expect(sceneView(missed, biteEndsAt + 600)).toMatchObject({ pose: 'stand', line: 'none' });
  });

  it('shows the broken line for a moment after a snap, with the rod still in the paw', () => {
    const snapped = tick(holdStart(fight, HOOKED), HOOKED + 10_000);
    const at = snapped.lastOutcome?.at ?? 0;
    expect(snapped.lastOutcome).toMatchObject({ why: 'snapped' });
    expect(sceneView(snapped, at)).toMatchObject({ pose: 'alert', line: 'snapped' });
    expect(sceneView(snapped, at + SNAP_SHOW_MS - 1).line).toBe('snapped');
    expect(sceneView(snapped, at + SNAP_SHOW_MS)).toMatchObject({ pose: 'stand', line: 'none' });
    // A new cast replaces it at once.
    expect(sceneView(cast(snapped, at + 50, low), at + 60).line).toBe('casting');
  });

  it('shows the fish that lives at the selected spot, and the one on the line', () => {
    const deep: GameState = { ...start, hasRod: true, spot: 'deep' };
    expect(sceneView(start, 0).target).toBe('minnow');
    expect(sceneView(deep, 0).target).toBe('buttonfish');
    expect(sceneView(fight, HOOKED + 10).target).toBe('minnow');
  });

  it('reads the fight for the meter, the rod and the fish', () => {
    expect(fightView(start, 0)).toBeNull();
    expect(fightView(waiting, 10)).toBeNull();
    expect(fightView(fight, HOOKED)).toEqual({
      move: null,
      styled: false,
      rest: null,
      cue: null,
      distance: FIGHT_START,
      tension: 0,
      pulling: false,
      holding: false,
    });
    const held = holdStart(fight, HOOKED);
    const later = fightView(held, HOOKED + 500);
    expect(later?.holding).toBe(true);
    expect(later?.distance).toBeLessThan(FIGHT_START);
    expect(later?.tension).toBeGreaterThan(0);
    expect(fightView(held, pull.from + 10)?.pulling).toBe(true);
  });

  it('shows exactly when to release, wait and reel again, including in reduced motion', () => {
    const held = holdStart(fight, HOOKED);
    const loose = release(held, pull.from + 100);
    for (const calm of [false, true]) {
      expect(fightView(held, pull.from - 1, calm)?.cue).toBeNull();
      expect(fightView(held, pull.from, calm)?.cue).toBe('Let go!');
      expect(fightView(loose, pull.from + 100, calm)?.cue).toBe('Wait…');
      expect(fightView(loose, pull.to, calm)?.cue).toBeNull();
      const tight = { ...held, phase: { ...fightingPhase(held), tension: 0.7 } };
      expect(fightView(tight, HOOKED, calm)).toMatchObject({ cue: 'Let go!', pulling: false });
      const easing = release(tight, HOOKED);
      expect(fightView(easing, HOOKED + 250, calm)?.cue).toBe('Wait…');
      expect(fightView(easing, HOOKED + 300, calm)?.cue).toBeNull();
      const early = { ...held, phase: { ...fightingPhase(held), tension: 0.6 } };
      expect(fightView(release(early, HOOKED), HOOKED, calm)?.cue).toBeNull();
    }
  });

  it('plays the reel sound instead of the all-clear on an early re-press', () => {
    const tight = { ...fight, phase: { ...fightingPhase(fight), holding: true, tension: 0.705 } };
    const loose = release(tight, HOOKED);
    const wait = fightView(loose, HOOKED + 50);
    expect(wait?.cue).toBe('Wait…');
    const pressed = holdStart(loose, HOOKED + 50);
    expect(reelEffect(wait, fightView(pressed, HOOKED + 50))).toEqual([[196, 262], 0.07]);
  });

  it('gives the all-clear to a player who held right through a pull', () => {
    const held = holdStart(fight, pull.to - 100);
    const warning = fightView(held, pull.to - 1);
    const after = fightView(held, pull.to);
    expect(warning).toMatchObject({ cue: 'Let go!', holding: true });
    expect(after).toMatchObject({ cue: null, holding: true });
    expect(reelEffect(warning, after)?.[2]).toBeGreaterThan(1);
  });

  it('sounds the warning and recovery once each and stays quiet when a fight ends', () => {
    const held = holdStart(fight, HOOKED);
    const loose = release(held, pull.from + 100);
    const warning = fightView(held, pull.from);
    const wait = fightView(loose, pull.from + 100);
    expect(reelEffect(fightView(held, pull.from - 1), warning)?.[2]).toBeLessThan(1);
    expect(reelEffect(warning, fightView(held, pull.from + 50))).toBeNull();
    expect(reelEffect(warning, wait)).toBeNull();
    expect(reelEffect(wait, fightView(loose, pull.to))?.[2]).toBeGreaterThan(1);
    expect(reelEffect(warning, null)).toBeNull();
  });

  it('reduced motion: the fish and the meter move in steps, they do not glide', () => {
    const held = holdStart(fight, HOOKED);
    const a = fightView(held, HOOKED + 300, true);
    const b = fightView(held, HOOKED + 330, true);
    expect(a).toEqual(b);
    // The steps still arrive: the state has to show.
    const c = fightView(held, HOOKED + 800, true);
    expect(c?.distance).toBeLessThan(a?.distance ?? 0);
    expect((c?.distance ?? 0) % (FIGHT_START / 8)).toBe(0);
    expect(Number.isInteger((c?.tension ?? 0) * 10)).toBe(true);
  });

  it('the fish that will bite swims in just before it does, and is at the bait for the bite', () => {
    expect(visitorView(start, 0)).toBeNull();
    expect(visitorView(fight, HOOKED + 10)).toBeNull();
    // Empty water between the tiddler leaving and the fish coming.
    expect(visitorView(waiting, (visitors[0]?.to ?? 0) + 10)).toBeNull();
    const coming = visitorView(waiting, biteAt - 250);
    expect(coming?.kind).toBe('fish');
    expect(coming?.x).toBeGreaterThan(0.3);
    const there = visitorView(waiting, biteAt - 1);
    expect(there?.x).toBeCloseTo(BAIT_SPOT.fish.x, 1);
    expect(visitorView(biting, biteAt + 5)).toEqual({
      kind: 'fish',
      ...BAIT_SPOT.fish,
      facing: -1,
    });
  });

  it('a tiddler darts in, hangs back, goes for the bait and darts off', () => {
    const tiddler = visitors[0];
    if (!tiddler) throw new Error('no tiddler came');
    const at = (time: number) => visitorView(waiting, time);
    expect(at(tiddler.from)?.kind).toBe('tiddler');
    expect(at(tiddler.from)?.x).toBeGreaterThan(1.2);
    // Hanging back, it stays put.
    expect(at(tiddler.from + 250)).toEqual(at(tiddler.from + 300));
    expect(at(tiddler.from + 250)?.x).toBeCloseTo(0.95);
    // At the bait while it nibbles.
    expect(at(nibbleAt + 10)).toMatchObject(BAIT_SPOT.tiddler);
    expect(at(nibble.to - 1)).toMatchObject(BAIT_SPOT.tiddler);
    // Then it is off, and gone.
    expect(at(tiddler.to - 1)?.x).toBeGreaterThan(1.2);
    expect(at(tiddler.to)).toBeNull();
  });

  it('a fish that only looks goes once round the bobber, closer if it sniffs the bait', () => {
    for (const variety of [0, 0.9]) {
      const looking = cast(seasoned(), 0, castDice('minnow', [['fish', variety]]));
      const looker = waitingPhase(looking).visitors[0];
      if (!looker) throw new Error('no fish came');
      const lasts = looker.to - looker.from;
      const at = (share: number) => visitorView(looking, looker.from + lasts * share);
      expect(at(0)?.kind).toBe('fish');
      expect(at(0)?.x).toBeCloseTo(2.8);
      expect(at(0)?.visibility).toBe(0);
      expect(at(0.2)?.visibility).toBe(1);
      // Half way round it is on the far side of the bobber, facing the way it swims.
      const half = at(0.5);
      expect(half?.x).toBeLessThan(0);
      expect(half?.x).toBeCloseTo(looker.dip ? -0.25 : -0.85);
      // It goes round: above the bobber on the way out, below on the way back.
      expect(Math.sign(at(0.35)?.y ?? 0)).toBe(-Math.sign(at(0.65)?.y ?? 0));
      expect(at(0.3)?.facing).toBe(-1);
      expect(at(0.7)?.facing).toBe(1);
      expect(at(0.999)?.x).toBeGreaterThan(1.4);
      // The cat does not react, and the line is as it was.
      expect(sceneView(looking, looker.from + lasts * 0.3)).toMatchObject({
        pose: 'fish',
        line: 'waiting',
      });
    }
  });

  it('a thing that is not a fish drifts straight through, over the bobber, and bumps it', () => {
    THINGS.forEach((id, index) => {
      const drifting = cast(seasoned(), 0, castDice('minnow', [['thing', (index + 0.5) / 4]]));
      const drifter = waitingPhase(drifting).visitors[0];
      if (!drifter?.dip) throw new Error('nothing drifted in');
      const lasts = drifter.to - drifter.from;
      const at = (share: number) => visitorView(drifting, drifter.from + lasts * share);
      expect(at(0)).toMatchObject({ kind: id, x: 1.3 });
      expect(at(0.25)?.x).toBeGreaterThan(at(0.5)?.x ?? 9);
      expect(at(0.5)?.x).toBeCloseTo(0.1);
      expect(at(0.999)?.x).toBeLessThan(-1);
      expect(sceneView(drifting, drifter.dip.from)).toMatchObject({ pose: 'fish', line: 'bump' });
      expect(sceneView(drifting, drifter.dip.to).line).toBe('waiting');
    });
  });

  it("a tiddler's tug looks like a bite on the bobber and on the cat: only the fish differs", () => {
    const tugging = cast(seasoned(), 0, castDice('minnow', [['tiddler', 0.9]]));
    const wait = waitingPhase(tugging);
    const tug = wait.visitors[0]?.dip ?? { from: 0, to: 0 };
    expect(sceneView(tugging, tug.from)).toMatchObject({ pose: 'alert', line: 'dunk' });
    expect(sceneView(tugging, tug.to)).toMatchObject({ pose: 'fish', line: 'waiting' });
    expect(visitorView(tugging, tug.from + 10)).toMatchObject({
      kind: 'tiddler',
      ...BAIT_SPOT.tiddler,
    });
    // The real bite: the same pose, the same bobber, a different fish.
    const bite = tick(tugging, wait.biteAt);
    expect(sceneView(bite, wait.biteAt)).toMatchObject({ pose: 'alert', line: 'biting' });
    expect(visitorView(bite, wait.biteAt)).toMatchObject({ kind: 'fish', ...BAIT_SPOT.fish });
    // Both have the nose at the bobber and the body out to the side, where
    // the splash does not hide how big they are.
    expect(BAIT_SPOT.fish.x).toBeGreaterThan(BAIT_SPOT.tiddler.x);
    expect(BAIT_SPOT.tiddler.x).toBeGreaterThan(0.2);
  });

  it('reduced motion: visitors hold still off to one side and are at the bait when they move the bobber', () => {
    const tiddler = visitors[0];
    if (!tiddler) throw new Error('no tiddler came');
    expect(visitorView(waiting, tiddler.from + 100, true)).toEqual(
      visitorView(waiting, tiddler.from + 500, true),
    );
    expect(visitorView(waiting, tiddler.from + 100, true)).toMatchObject({
      kind: 'tiddler',
      x: 0.95,
    });
    expect(visitorView(waiting, nibbleAt + 10, true)).toMatchObject(BAIT_SPOT.tiddler);
    expect(visitorView(waiting, biteAt - 300, true)).toEqual(
      visitorView(waiting, biteAt - 1, true),
    );
    expect(visitorView(biting, biteAt, true)).toMatchObject({ kind: 'fish', ...BAIT_SPOT.fish });

    const looking = cast(seasoned(), 0, castDice('minnow', [['fish', 0]]));
    const looker = waitingPhase(looking).visitors[0];
    expect(visitorView(looking, (looker?.from ?? 0) + 200, true)).toEqual(
      visitorView(looking, (looker?.from ?? 0) + 1200, true),
    );
    // A thing still drifts through: that is how the player sees it come and go.
    const drifting = cast(seasoned(), 0, castDice('minnow', [['thing']]));
    const drifter = waitingPhase(drifting).visitors[0];
    expect(visitorView(drifting, (drifter?.from ?? 0) + 200, true)?.x).toBeGreaterThan(
      visitorView(drifting, (drifter?.from ?? 0) + 1200, true)?.x ?? 9,
    );
  });

  it('tells a screen reader who has come to the circle, once each', () => {
    expect(waterNews(start, 0)).toBeNull();
    expect(waterNews(waiting, 1000)).toBeNull();
    const tiddler = visitors[0];
    const first = waterNews(waiting, tiddler?.from ?? 0);
    expect(first?.text).toBe('A tiny fish nibbles.');
    // The same words for the whole visit: nothing new to say.
    expect(waterNews(waiting, nibbleAt + 10)).toEqual(first);
    expect(waterNews(waiting, (tiddler?.to ?? 0) - 1)).toEqual(first);
    expect(waterNews(waiting, tiddler?.to ?? 0)).toBeNull();
    // The bite is an alert of its own, not news.
    expect(waterNews(biting, biteAt)).toBeNull();

    const tugging = cast(seasoned(), 0, castDice('minnow', [['tiddler', 0.9]]));
    const tug = waitingPhase(tugging).visitors[0]?.dip ?? { from: 0, to: 0 };
    const before = waterNews(tugging, tug.from - 1);
    const during = waterNews(tugging, tug.from);
    expect(before?.text).toBe('A tiny fish nibbles.');
    expect(during?.text).toBe('A tiny fish tugs the bobber under. Leave it.');
    expect(during?.key).not.toBe(before?.key);

    const looking = cast(seasoned(), 0, castDice('minnow', [['fish']]));
    expect(waterNews(looking, 1600)?.text).toBe('A fish is circling.');
    const texts = THINGS.map((_, index) => {
      const drifting = cast(seasoned(), 0, castDice('minnow', [['thing', (index + 0.5) / 4]]));
      return waterNews(drifting, 1600)?.text;
    });
    expect(texts).toEqual([
      'A leaf drifts in.',
      'A boot drifts in.',
      'A bottle drifts in.',
      'A crab pokes up.',
    ]);
    // Two visitors on one cast have different keys, so both are said.
    const two = cast(seasoned(), 0, castDice('minnow', [['thing'], ['thing']]));
    const [a, b] = waitingPhase(two).visitors;
    expect(waterNews(two, a?.from ?? 0)?.key).not.toBe(waterNews(two, b?.from ?? 0)?.key);
  });

  it('a snag hangs from the rod for a moment, then the cat throws it back', () => {
    const drifting = cast(seasoned(), 0, castDice('minnow', [['thing', 0.3]]));
    const at = (waitingPhase(drifting).visitors[0]?.from ?? 0) + 200;
    const snagged = hook(drifting, at, low);
    expect(snagged.lastOutcome).toMatchObject({ why: 'snag', thing: 'boot' });

    expect(sceneView(snagged, at)).toMatchObject({
      pose: 'alert',
      line: 'snagged',
      snag: 'boot',
      thrownBack: null,
    });
    expect(sceneView(snagged, at + SNAG_HANG_MS - 1).line).toBe('snagged');
    expect(sceneView(snagged, at + SNAG_HANG_MS)).toMatchObject({
      pose: 'fish',
      line: 'released',
      snag: null,
      thrownBack: { what: 'boot', at: at + SNAG_HANG_MS },
    });
    expect(sceneView(snagged, at + SNAG_HANG_MS + RELEASE_SHOW_MS - 1).line).toBe('released');
    expect(sceneView(snagged, at + SNAG_HANG_MS + RELEASE_SHOW_MS)).toMatchObject({
      pose: 'stand',
      line: 'none',
      thrownBack: null,
    });
    // The thing is on its way back before Cast is ready again.
    expect(SNAG_HANG_MS).toBeLessThanOrEqual(RELEASE_MS);
    // A new cast replaces it.
    expect(sceneView(cast(snagged, at + RELEASE_MS, low), at + RELEASE_MS + 10).line).toBe(
      'casting',
    );
  });

  it('a tiddler comes up on the hook and goes straight back in the water', () => {
    const small = hook(waiting, nibbleAt + 100, low);
    const at = nibbleAt + 100;
    expect(small.lastOutcome).toMatchObject({ why: 'small' });
    expect(sceneView(small, at)).toMatchObject({
      pose: 'fish',
      line: 'released',
      snag: null,
      held: null,
      thrownBack: { what: 'tiddler', at },
    });
    expect(sceneView(small, at + RELEASE_SHOW_MS - 1).line).toBe('released');
    expect(sceneView(small, at + RELEASE_SHOW_MS)).toMatchObject({ pose: 'stand', line: 'none' });
  });

  it('one paw stays on the chest through a snag and a release: the other holds the rod', () => {
    const small = hook(waiting, nibbleAt + 100, low);
    const drifting = cast(seasoned(), 0, castDice('minnow', [['thing']]));
    const snagged = hook(drifting, 1700, low);
    const poses = [
      sceneView(small, nibbleAt + 110).pose,
      sceneView(snagged, 1710).pose,
      sceneView(snagged, 1700 + SNAG_HANG_MS + 10).pose,
    ];
    expect(poses).toEqual(['fish', 'alert', 'fish']);
    for (const pose of poses) {
      const { ink } = cat(pose);
      expect(count(ink, CAT.rodArm)).toBe(1);
      expect(count(ink, CAT.pawLeft)).toBe(1);
      expect(ink).not.toContain(CAT.pawRight);
    }
  });

  it('a cast where nothing bites leaves the cat standing, with nothing on the line', () => {
    const empty = cast(seasoned(), 0, castDice('minnow', [], false));
    const { biteAt: endsAt } = waitingPhase(empty);
    const over = tick(empty, endsAt);
    expect(sceneView(over, endsAt)).toMatchObject({ line: 'returning', thrownBack: null });
    expect(sceneView(over, endsAt + 600)).toMatchObject({
      pose: 'stand',
      line: 'none',
      thrownBack: null,
    });
  });

  it('draws the fish closer to the dock as it is reeled in, and keeps it on the paper', () => {
    for (const spot of ['near', 'deep'] as const) {
      const hooked = fishPoint(spot, FIGHT_START);
      expect(hooked).toEqual({ x: SPOTS[spot].x, y: SPOTS[spot].y });
      const halfway = fishPoint(spot, FIGHT_START / 2);
      const landedAt = fishPoint(spot, 0);
      const away = fishPoint(spot, FIGHT_ESCAPE);
      expect(halfway.x).toBeLessThan(hooked.x);
      expect(landedAt.x).toBeLessThan(halfway.x);
      expect(away.x).toBeGreaterThan(hooked.x);
      // A distance out of range is held at the ends.
      expect(fishPoint(spot, -20)).toEqual(landedAt);
      expect(fishPoint(spot, FIGHT_ESCAPE * 3)).toEqual(away);
      for (const point of [hooked, halfway, landedAt, away]) {
        // Past the end of the planks: the fish stays in the water.
        expect(point.x).toBeGreaterThan(DECK_END);
        expect(point.x).toBeLessThan(SCENE.width - 20);
        expect(point.y).toBeGreaterThan(WATER_Y);
        expect(point.y).toBeLessThan(SCENE.height - 20);
      }
    }
  });

  it('letters every word at the one size: 16px or more on a tablet, never under 14px', () => {
    expect(LETTER_SIZE).toBe(15.5);
    // The drawing is as big as fits: all the width or all the height.
    expect(sceneScale(1280, 800)).toBe(2);
    expect(sceneScale(1024, 768)).toBe(1.6);
    expect(sceneScale(1920, 1080)).toBe(2.7);
    // The screens the game is made for: a tablet on its side, and a desktop.
    for (const [width, height] of [
      [1024, 768],
      [1180, 820],
      [1366, 1024],
      [1280, 800],
      [1440, 900],
      [1920, 1080],
    ] as const) {
      expect(LETTER_SIZE * sceneScale(width, height)).toBeGreaterThanOrEqual(16);
    }
    // The smallest screens it supports: a phone on its side.
    for (const [width, height] of [
      [844, 390],
      [667, 375],
    ] as const) {
      expect(LETTER_SIZE * sceneScale(width, height)).toBeGreaterThanOrEqual(14);
    }
  });

  it('is drawn wide, for a screen on its side', () => {
    expect(SCENE).toEqual({ width: 640, height: 400 });
    expect(SCENE.width / SCENE.height).toBe(1.6);
    // The dock takes two thirds of the width and the water the rest.
    expect(DECK_END / SCENE.width).toBeGreaterThan(0.6);
    expect(DECK_END / SCENE.width).toBeLessThan(0.72);
    // Sky above the dock for the hint and the shop, water below for the controls.
    expect(WATER_Y).toBeGreaterThan(SCENE.height / 2);
    expect(SCENE.height - (SPOTS.deep.y + SPOTS.deep.ry)).toBeGreaterThan(90);
  });

  it('lays the dock out left to right: queue, stall, bucket, edge, water', () => {
    const [front = 0, behind = 0] = QUEUE_X;
    expect(behind).toBeLessThan(front);
    expect(front).toBeLessThan(dockX(PLACE_X.stall));
    expect(dockX(PLACE_X.stall)).toBeLessThan(dockX(PLACE_X.bucket));
    expect(dockX(PLACE_X.bucket)).toBeLessThan(BUCKET_X);
    expect(BUCKET_X).toBeLessThan(dockX(PLACE_X.edge));
    expect(dockX(PLACE_X.edge)).toBeLessThan(SPOTS.near.x - SPOTS.near.rx);
    expect(SPOTS.deep.x + SPOTS.deep.rx).toBeLessThan(SCENE.width);
    // A place off the end of the dock is held at the end.
    expect(dockX(-50)).toBe(dockX(0));
    expect(dockX(900)).toBe(dockX(DOCK_LENGTH));
  });

  it('names what the main button does in each place', () => {
    expect(actionLabel({ kind: 'cast', ready: true })).toBe('Cast');
    expect(actionLabel({ kind: 'hook', ready: true })).toBe('Hook!');
    expect(actionLabel({ kind: 'reel', ready: true })).toBe('Hold to reel');
    expect(actionLabel({ kind: 'stow', ready: true })).toBe('Put in bucket');
    expect(actionLabel({ kind: 'sell', ready: true, customer: 3 })).toBe('Sell');
    expect(actionLabel({ kind: 'sell', ready: false })).toBe('Sell');
    expect(actionLabel({ kind: 'go', ready: false, to: 'edge' })).toBe('Walk to the edge');
    expect(actionLabel({ kind: 'go', ready: false, to: 'bucket' })).toBe('Walk to the bucket');
    expect(actionLabel({ kind: 'go', ready: false, to: 'stall' })).toBe('Walk to the stall');
  });

  it('describes orders and the queue in words', () => {
    expect(describeOrder('minnow')).toBe('1 minnow for 1 coin');
    expect(describeOrder('buttonfish')).toBe('1 Buttonfish for 3 coins');
    expect(describeOrder('pair')).toBe('2 minnows for 6 coins');
    expect(describeQueue([])).toBe('No customers.');
    const one = withCustomers(fresh(), 0, 'minnow');
    expect(describeQueue(crowdView(one, 10))).toBe('1 customer: 1 minnow for 1 coin.');
    const two = withCustomers(fresh({ hasStall: true }), 0, 'pair', 'minnow');
    expect(describeQueue(crowdView(two, 10))).toBe(
      '2 customers: 2 minnows for 6 coins; 1 minnow for 1 coin.',
    );
  });

  it('describes the basket and the personal bests in words', () => {
    expect(describeBasket({ minnow: 0, buttonfish: 0 })).toBe('empty');
    expect(describeBasket({ minnow: 1, buttonfish: 0 })).toBe('1 minnow');
    expect(describeBasket({ minnow: 2, buttonfish: 1 })).toBe('2 minnows and 1 Buttonfish');
    expect(describeBests({ minnow: 0, buttonfish: 0 })).toBeNull();
    expect(describeBests({ minnow: 9, buttonfish: 0 })).toBe('minnow 9 centimetres');
    expect(describeBests({ minnow: 9, buttonfish: 24 })).toBe(
      'minnow 9 centimetres and Buttonfish 24 centimetres',
    );
  });
});

describe('what the scene shows of the customers', () => {
  const stocked = fresh({ basket: { minnow: 2, buttonfish: 0 }, x: PLACE_X.stall, facing: -1 });

  it('a customer walks in, then waits at the counter with the order showing', () => {
    const coming = withCustomers(stocked, 1000, 'minnow');
    expect(crowdView(coming, 500)).toMatchObject([
      { slot: 0, ready: false, mood: 'calm', holding: false },
    ]);
    expect(crowdView(coming, 1000)).toMatchObject([{ slot: 0, ready: true }]);
  });

  it('the queue keeps its order: first in line first', () => {
    const two = withCustomers({ ...stocked, hasStall: true }, 0, 'pair', 'minnow');
    expect(crowdView(two, 10).map((each) => [each.slot, each.order])).toEqual([
      [0, 'pair'],
      [1, 'minnow'],
    ]);
  });

  it('a served customer catches the fish, then walks off happy with it', () => {
    const waiting = withCustomers(stocked, 0, 'minnow');
    const id = waiting.crowd.queue[0]?.id ?? 0;
    const sold = serve(waiting, id, 1000);
    expect(sold.coins).toBe(1);

    expect(crowdView(sold, 1000)).toMatchObject([
      { id, slot: null, served: true, mood: 'happy', holding: false, leftFor: 0 },
    ]);
    expect(crowdView(sold, 1000 + HANDOVER_MS)[0]).toMatchObject({ holding: true });
    expect(crowdView(sold, 1000 + LEAVE_SHOW_MS - 1)).toHaveLength(1);
    expect(crowdView(sold, 1000 + LEAVE_SHOW_MS)).toEqual([]);

    // The cat holds its paw out for a moment after the sale.
    expect(sceneView(sold, 1000).pose).toBe('serve');
    expect(sceneView(sold, 1000 + SERVE_SHOW_MS - 1).pose).toBe('serve');
    expect(sceneView(sold, 1000 + SERVE_SHOW_MS).pose).toBe('stand');
  });

  it('a long wait does not make a customer sad', () => {
    const waiting = withCustomers(stocked, 0, 'minnow');
    expect(crowdView(tick(waiting, 600_000), 600_000)[0]).toMatchObject({ slot: 0, mood: 'calm' });
  });
  it('shows the cat where it stands', () => {
    expect(sceneView(stocked, 0)).toMatchObject({ place: 'stall', x: 0, facing: -1 });
    expect(sceneView(fresh(), 0)).toMatchObject({ place: 'edge', x: DOCK_LENGTH, facing: 1 });
  });
});
