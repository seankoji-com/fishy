import { describe, expect, it } from 'vitest';
import {
  BITE_WINDOW_MS,
  CAST_GUARD_MS,
  cast,
  initialState,
  reel,
  sellBasket,
  tick,
  type GameState,
} from '../game/rules';
import { BUTTONFISH, CAT, INK, buttonfish, cat, minnow, sketch, type CatPose } from './art';
import {
  CAUGHT_SHOW_MS,
  METER_WINDOW_START,
  actionView,
  approachProgress,
  describeBasket,
  meterProgress,
  sceneView,
} from './view';

const half = () => 0.5;
const BITE_AT = 2200;

function count(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

describe("the cat's paws", () => {
  it('standing: both paws rest on the chest and no arm is out', () => {
    const { ink } = cat('stand');
    expect(count(ink, CAT.pawLeft)).toBe(1);
    expect(count(ink, CAT.pawRight)).toBe(1);
    expect(ink).not.toContain(CAT.rodArm);
    expect(ink).not.toContain(CAT.raisedArm);
  });

  it.each<CatPose>(['fish', 'alert'])(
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
      const { ink } = cat('caught', held);
      expect(count(ink, CAT.raisedArm)).toBe(1);
      expect(count(ink, CAT.pawLeft)).toBe(1);
      expect(ink).not.toContain(CAT.pawRight);
      expect(ink).not.toContain(CAT.rodArm);
      expect(ink).toContain('data-part="held-fish"');
    }
  });

  it('never draws an arm and its paw at the same time', () => {
    for (const pose of ['stand', 'fish', 'alert', 'caught'] as const) {
      const { ink } = cat(pose, 'minnow');
      const arms = count(ink, CAT.rodArm) + count(ink, CAT.raisedArm);
      const paws = count(ink, CAT.pawLeft) + count(ink, CAT.pawRight);
      expect(arms + paws).toBe(2);
    }
  });

  it("keeps the drawing's round body, long curved tail and pointy ears in every pose", () => {
    for (const pose of ['stand', 'fish', 'alert', 'caught'] as const) {
      const { ink } = cat(pose, 'minnow');
      expect(ink).toContain(CAT.tail);
      expect(ink).toContain('data-part="body"');
      expect(ink).toContain(CAT.mouth);
      expect(ink).toContain(pose === 'alert' ? CAT.earLeftAlert : CAT.earLeft);
    }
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
  const start = initialState();
  const waiting = cast(start, 0, half);
  const biting = tick(waiting, BITE_AT);
  const caught = reel(biting, BITE_AT + 100);

  it('picks the pose from the state', () => {
    expect(sceneView(start, 0).pose).toBe('stand');
    expect(sceneView(waiting, 10).pose).toBe('fish');
    expect(sceneView(biting, BITE_AT).pose).toBe('alert');
    expect(sceneView(caught, BITE_AT + 100)).toMatchObject({ pose: 'caught', held: 'minnow' });
  });

  it('holds the catch up for a moment, then stands again', () => {
    const at = BITE_AT + 100;
    expect(sceneView(caught, at + CAUGHT_SHOW_MS - 1).pose).toBe('caught');
    expect(sceneView(caught, at + CAUGHT_SHOW_MS)).toMatchObject({ pose: 'stand', held: null });
  });

  it('puts the catch down once it has been sold', () => {
    const sold = sellBasket(caught);
    expect(sceneView(sold, BITE_AT + 200)).toMatchObject({ pose: 'stand', held: null });
  });

  it('stands after a miss', () => {
    const missed = tick(biting, BITE_AT + BITE_WINDOW_MS);
    expect(sceneView(missed, BITE_AT + BITE_WINDOW_MS)).toMatchObject({
      pose: 'stand',
      line: 'none',
    });
  });

  it('shows the fish that lives at the selected spot', () => {
    const deep: GameState = { ...start, hasRod: true, spot: 'deep' };
    expect(sceneView(start, 0).target).toBe('minnow');
    expect(sceneView(deep, 0).target).toBe('buttonfish');
  });

  it('names the button for the phase, and says when a press would do nothing', () => {
    expect(actionView(start, 0)).toEqual({ mode: 'cast', ready: true });
    expect(actionView(waiting, 10)).toEqual({ mode: 'wait', ready: false });
    expect(actionView(biting, BITE_AT)).toEqual({ mode: 'reel', ready: true });
    // Just after a catch Cast is held back, so a double tap on Reel is safe.
    const at = BITE_AT + 100;
    expect(actionView(caught, at + CAST_GUARD_MS - 1)).toEqual({ mode: 'cast', ready: false });
    expect(actionView(caught, at + CAST_GUARD_MS)).toEqual({ mode: 'cast', ready: true });
    // After a miss Cast is ready at once.
    const missedAt = BITE_AT + BITE_WINDOW_MS;
    expect(actionView(tick(biting, missedAt), missedAt)).toEqual({ mode: 'cast', ready: true });
  });

  it('reduced motion: the meter and the fish shadow jump, they do not glide', () => {
    expect(meterProgress(waiting, BITE_AT / 2, true)).toBe(0);
    expect(meterProgress(waiting, BITE_AT - 1, true)).toBe(0);
    expect(meterProgress(biting, BITE_AT, true)).toBeCloseTo(METER_WINDOW_START);
    expect(meterProgress(biting, BITE_AT + 400, true)).toBeCloseTo(METER_WINDOW_START);
    expect(meterProgress(biting, BITE_AT + 500, true)).toBeCloseTo(METER_WINDOW_START + 0.1);
    expect(meterProgress(biting, BITE_AT + 1999, true)).toBeCloseTo(METER_WINDOW_START + 0.3);
    expect(approachProgress(waiting, BITE_AT / 2, true)).toBe(0);
    expect(approachProgress(waiting, BITE_AT - 1, true)).toBe(0);
    expect(approachProgress(biting, BITE_AT, true)).toBe(1);
  });

  it('runs the bite meter up to the window, then through it', () => {
    expect(meterProgress(start, 0)).toBe(0);
    expect(meterProgress(waiting, 0)).toBe(0);
    expect(meterProgress(waiting, BITE_AT / 2)).toBeCloseTo(METER_WINDOW_START / 2);
    expect(meterProgress(biting, BITE_AT)).toBeCloseTo(METER_WINDOW_START);
    expect(meterProgress(biting, BITE_AT + BITE_WINDOW_MS / 2)).toBeCloseTo(
      (1 + METER_WINDOW_START) / 2,
    );
    expect(meterProgress(biting, BITE_AT + BITE_WINDOW_MS * 2)).toBe(1);
  });

  it('brings the fish shadow in during the wait', () => {
    expect(approachProgress(start, 0)).toBeNull();
    expect(approachProgress(waiting, 0)).toBe(0);
    expect(approachProgress(waiting, BITE_AT / 2)).toBeCloseTo(0.5);
    expect(approachProgress(biting, BITE_AT + 5)).toBe(1);
  });

  it('describes the basket in words', () => {
    expect(describeBasket({ minnow: 0, buttonfish: 0 })).toBe('empty');
    expect(describeBasket({ minnow: 1, buttonfish: 0 })).toBe('1 minnow');
    expect(describeBasket({ minnow: 2, buttonfish: 1 })).toBe('2 minnows and 1 Buttonfish');
  });
});
