import { describe, expect, it } from 'vitest';
import {
  FIGHT_ESCAPE,
  FIGHT_START,
  NIBBLE_MS,
  SIZE_CM,
  cast,
  holdEnd,
  holdStart,
  hook,
  initialState,
  isPulling,
  sellBasket,
  tick,
  type FightingPhase,
  type GameState,
  type WaitingPhase,
} from '../game/rules';
import {
  BUTTONFISH,
  CAT,
  CAT_POSES,
  INK,
  buttonfish,
  cat,
  minnow,
  sketch,
  type CatPose,
} from './art';
import { LETTER_SIZE, SCENE, SPOTS, fishPoint } from './scene';
import {
  CAUGHT_SHOW_MS,
  SNAP_SHOW_MS,
  approachProgress,
  catchLabel,
  describeBasket,
  describeBests,
  fightView,
  sceneView,
} from './view';

const low = () => 0;
const half = () => 0.5;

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

describe("the cat's paws", () => {
  it('covers every pose there is', () => {
    expect([...CAT_POSES].sort()).toEqual(
      ['alert', 'caught', 'fight', 'fish', 'stand', 'strain'].sort(),
    );
  });

  it('standing: both paws rest on the chest and no arm is out', () => {
    const { ink } = cat('stand');
    expect(count(ink, CAT.pawLeft)).toBe(1);
    expect(count(ink, CAT.pawRight)).toBe(1);
    expect(ink).not.toContain(CAT.rodArm);
    expect(ink).not.toContain(CAT.raisedArm);
  });

  it.each<CatPose>(['fish', 'alert', 'fight', 'strain'])(
    '%s: the rod arm is out, so only the other paw stays on the chest',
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

  it('never draws an arm and its paw at the same time, in any pose', () => {
    for (const pose of CAT_POSES) {
      const { ink } = cat(pose, 'minnow');
      const arms = count(ink, CAT.rodArm) + count(ink, CAT.raisedArm);
      const paws = count(ink, CAT.pawLeft) + count(ink, CAT.pawRight);
      expect(arms + paws).toBe(2);
      expect(arms).toBe(pose === 'stand' ? 0 : 1);
    }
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
});

describe('what the scene shows', () => {
  // A seasoned player: `half` gives one nibble before the bite.
  const start: GameState = { ...initialState(), caught: { minnow: 3, buttonfish: 0 } };
  const waiting = cast(start, 0, half);
  const { nibbles, biteAt, biteEndsAt } = waitingPhase(waiting);
  const nibbleAt = nibbles[0] ?? 0;
  const biting = tick(waiting, biteAt);
  const HOOKED = biteAt + 100;
  const fight = hook(biting, HOOKED, low);
  const pull = fightingPhase(fight).pulls[0] ?? { from: 0, to: 0 };
  const landed = fightWell(fight, HOOKED);
  const caughtAt = landed.state.lastOutcome?.at ?? 0;

  it('picks the pose from the state', () => {
    expect(sceneView(start, 0)).toMatchObject({ pose: 'stand', line: 'none' });
    expect(sceneView(waiting, 10)).toMatchObject({ pose: 'fish', line: 'waiting' });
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
    expect(sceneView(waiting, nibbleAt + NIBBLE_MS - 1).line).toBe('nibble');
    expect(sceneView(waiting, nibbleAt + NIBBLE_MS).line).toBe('waiting');
  });

  it('holds the catch up for a moment, with its size, then stands again', () => {
    const view = sceneView(landed.state, caughtAt + CAUGHT_SHOW_MS - 1);
    expect(view).toMatchObject({ pose: 'caught', heldCm: SIZE_CM.minnow[0], heldSize: 0 });
    expect(sceneView(landed.state, caughtAt + CAUGHT_SHOW_MS)).toMatchObject({
      pose: 'stand',
      held: null,
    });
    expect(catchLabel('minnow', 7)).toBe('Minnow, 7 cm!');
    expect(catchLabel('buttonfish', 21)).toBe('Buttonfish, 21 cm!');
  });

  it('marks a catch that beat the personal best', () => {
    const record: GameState = {
      ...landed.state,
      lastOutcome: { kind: 'caught', fish: 'minnow', at: caughtAt, sizeCm: 12, newBest: true },
    };
    expect(sceneView(record, caughtAt + 10)).toMatchObject({
      newBest: true,
      heldCm: 12,
      heldSize: 1,
    });
    expect(sceneView(landed.state, caughtAt + 10).newBest).toBe(false);
  });

  it('puts the catch down once it has been sold', () => {
    const sold = sellBasket(landed.state);
    expect(sceneView(sold, caughtAt + 200)).toMatchObject({ pose: 'stand', held: null });
  });

  it('stands after a fish gets away', () => {
    const missed = tick(biting, biteEndsAt);
    expect(sceneView(missed, biteEndsAt)).toMatchObject({ pose: 'stand', line: 'none' });
  });

  it('shows the broken line for a moment after a snap, with the rod still in the paw', () => {
    const snapped = tick(holdStart(fight, HOOKED), HOOKED + 10_000);
    const at = snapped.lastOutcome?.at ?? 0;
    expect(snapped.lastOutcome).toMatchObject({ why: 'snapped' });
    expect(sceneView(snapped, at)).toMatchObject({ pose: 'alert', line: 'snapped' });
    expect(sceneView(snapped, at + SNAP_SHOW_MS - 1).line).toBe('snapped');
    expect(sceneView(snapped, at + SNAP_SHOW_MS)).toMatchObject({ pose: 'stand', line: 'none' });
    // A new cast replaces it at once.
    expect(sceneView(cast(snapped, at + 50, low), at + 60).line).toBe('waiting');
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

  it('reduced motion: the fish shadow holds still during the wait', () => {
    expect(approachProgress(waiting, 100, true)).toBe(0);
    expect(approachProgress(waiting, nibbleAt + 50, true)).toBe(0);
    expect(approachProgress(waiting, biteAt - 1, true)).toBe(0);
    expect(approachProgress(biting, biteAt, true)).toBe(1);
  });

  it('the fish shadow idles, then darts in for a nibble and for the bite alike', () => {
    expect(approachProgress(start, 0)).toBeNull();
    expect(approachProgress(fight, HOOKED + 10)).toBeNull();
    // Idling, it keeps its distance.
    for (const at of [0, 400, 900, nibbleAt - 400]) {
      expect(approachProgress(waiting, at)).toBeLessThan(0.4);
    }
    // It comes in for the nibble, and goes back out afterwards.
    expect(approachProgress(waiting, nibbleAt)).toBeCloseTo(0.9);
    expect(approachProgress(waiting, nibbleAt + NIBBLE_MS / 2)).toBeCloseTo(0.9);
    expect(approachProgress(waiting, nibbleAt + NIBBLE_MS + 400)).toBeLessThan(0.4);
    // It comes in the same way for the bite: the shadow does not tell them apart.
    const beforeNibble = approachProgress(waiting, nibbleAt - 100) ?? 0;
    const beforeBite = approachProgress(waiting, biteAt - 100) ?? 0;
    expect(beforeNibble).toBeGreaterThan(0.5);
    expect(beforeBite).toBeGreaterThan(0.5);
    expect(approachProgress(waiting, biteAt)).toBeCloseTo(1);
    expect(approachProgress(biting, biteAt + 5)).toBe(1);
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
        expect(point.x).toBeGreaterThan(204);
        expect(point.x).toBeLessThan(SCENE.width - 20);
        expect(point.y).toBeGreaterThan(178);
        expect(point.y).toBeLessThan(SCENE.height - 20);
      }
    }
  });

  it('letters every word at the one size', () => {
    expect(LETTER_SIZE).toBe(17);
    // On a phone 360px wide the scene is 336px across.
    expect((LETTER_SIZE * 336) / SCENE.width).toBeGreaterThanOrEqual(14);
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
