import { describe, expect, it } from 'vitest';
import { SIGN_SETTLE_MS, type ShownAction } from '../game/rules';
import { createPresses, createWalkHolds, rested } from './presses';

const CAST: ShownAction = { kind: 'cast', ready: true };
const HOOK: ShownAction = { kind: 'hook', ready: true };
const REEL: ShownAction = { kind: 'reel', ready: true };

describe('presses on the main button', () => {
  it('a press that began on Hold to reel reels until it ends', () => {
    const presses = createPresses();
    expect(presses.begin('pointer:1', REEL)).toBe(true);
    expect(presses.reeling()).toBe(true);
    expect(presses.end('pointer:1')).toBe(true);
    expect(presses.reeling()).toBe(false);
  });

  it('a press that began on Hook or Cast never reels, however long it is held', () => {
    const presses = createPresses();
    expect(presses.begin('pointer:1', HOOK)).toBe(false);
    expect(presses.begin('key:Space', CAST)).toBe(false);
    expect(presses.reeling()).toBe(false);
    // The fight has begun and both are still down. Letting go ends no hold.
    expect(presses.end('pointer:1')).toBe(false);
    expect(presses.end('key:Space')).toBe(false);
  });

  it('a press on a button drawn as not ready never reels', () => {
    const presses = createPresses();
    expect(presses.begin('pointer:1', { kind: 'reel', ready: false })).toBe(false);
    expect(presses.reeling()).toBe(false);
  });

  it('presses that overlap cannot swap what they do', () => {
    const presses = createPresses();
    // A finger went down on Hook and stays down into the fight.
    presses.begin('pointer:1', HOOK);
    // A second finger presses Hold to reel.
    expect(presses.begin('pointer:2', REEL)).toBe(true);
    // Lifting the first finger does not end the second finger's hold.
    expect(presses.end('pointer:1')).toBe(false);
    expect(presses.reeling()).toBe(true);
    expect(presses.end('pointer:2')).toBe(true);
  });

  it('with two presses reeling, the hold lasts until both have ended', () => {
    const presses = createPresses();
    presses.begin('pointer:1', REEL);
    presses.begin('key:Space', REEL);
    expect(presses.end('pointer:1')).toBe(false);
    expect(presses.reeling()).toBe(true);
    expect(presses.end('key:Space')).toBe(true);
    // An end with no press behind it ends nothing.
    expect(presses.end('key:Space')).toBe(false);
  });

  it('can end every press of one kind, such as the keys when the focus moves away', () => {
    const presses = createPresses();
    const isKey = (source: string) => source.startsWith('key:');
    presses.begin('key:Space', REEL);
    presses.begin('key:Enter', REEL);
    expect(presses.endWhere(isKey)).toBe(true);
    expect(presses.reeling()).toBe(false);

    presses.begin('key:Space', REEL);
    presses.begin('pointer:1', REEL);
    // The finger is still reeling, so the hold goes on.
    expect(presses.endWhere(isKey)).toBe(false);
    expect(presses.has('pointer:1')).toBe(true);
    expect(presses.endWhere(isKey)).toBe(false);
    expect(presses.endWhere(() => true)).toBe(true);
  });

  it('a press still down when the fight ends does not reel in the next fight', () => {
    const presses = createPresses();
    presses.begin('pointer:1', REEL);
    presses.clear();
    expect(presses.reeling()).toBe(false);
    // The finger finally lifts, in the middle of the next fight.
    presses.begin('pointer:2', REEL);
    expect(presses.end('pointer:1')).toBe(false);
    expect(presses.reeling()).toBe(true);
  });

  it('a source that begins again without ending starts afresh', () => {
    const presses = createPresses();
    presses.begin('pointer:1', REEL);
    // The lift was never reported; the same pointer goes down on Cast.
    expect(presses.begin('pointer:1', CAST)).toBe(false);
    expect(presses.reeling()).toBe(false);
  });
});

describe('arrows held to walk', () => {
  it('walks the way of a held arrow, and stops when it comes up', () => {
    const holds = createWalkHolds();
    expect(holds.direction()).toBeNull();
    holds.begin('key:ArrowLeft', -1);
    expect(holds.direction()).toBe(-1);
    expect(holds.end('key:ArrowLeft')).toBe(true);
    expect(holds.direction()).toBeNull();
  });

  it('the arrow that went down last wins while both are held', () => {
    const holds = createWalkHolds();
    holds.begin('key:ArrowLeft', -1);
    holds.begin('pointer:1', 1);
    expect(holds.direction()).toBe(1);
    // Letting the later one go walks the way of the one still held.
    expect(holds.end('pointer:1')).toBe(true);
    expect(holds.direction()).toBe(-1);
    expect(holds.end('key:ArrowLeft')).toBe(true);
    expect(holds.direction()).toBeNull();
  });

  it('letting go of the earlier arrow leaves the later one walking', () => {
    const holds = createWalkHolds();
    holds.begin('key:ArrowLeft', -1);
    holds.begin('key:ArrowRight', 1);
    expect(holds.end('key:ArrowLeft')).toBe(true);
    expect(holds.direction()).toBe(1);
  });

  it('an arrow that comes up without having gone down changes nothing', () => {
    const holds = createWalkHolds();
    holds.begin('pointer:1', 1);
    expect(holds.end('pointer:2')).toBe(false);
    expect(holds.end('key:ArrowRight')).toBe(false);
    expect(holds.direction()).toBe(1);
  });

  it('a source that goes down again becomes the latest', () => {
    const holds = createWalkHolds();
    holds.begin('key:ArrowLeft', -1);
    holds.begin('key:ArrowRight', 1);
    holds.begin('key:ArrowLeft', -1);
    expect(holds.direction()).toBe(-1);
    // It is still one hold: one lift ends it.
    expect(holds.end('key:ArrowLeft')).toBe(true);
    expect(holds.direction()).toBe(1);
  });

  it('can end the holds of one kind, or all of them at once', () => {
    const holds = createWalkHolds();
    holds.begin('key:ArrowLeft', -1);
    holds.begin('pointer:1', 1);
    expect(holds.endWhere((source) => source.startsWith('key:'))).toBe(true);
    expect(holds.direction()).toBe(1);
    expect(holds.endWhere((source) => source.startsWith('key:'))).toBe(false);
    expect(holds.endWhere(() => true)).toBe(true);
    expect(holds.direction()).toBeNull();
    // With nothing held there is nothing to end.
    expect(holds.endWhere(() => true)).toBe(false);
  });
});

describe('a walk sign on the main button', () => {
  const SIGNS: ShownAction[] = [
    { kind: 'go', ready: true, to: 'edge' },
    { kind: 'home', ready: true },
  ];

  it('is not ready until the button has been left alone for a moment', () => {
    for (const sign of SIGNS) {
      expect(rested(sign, 1000, 1000, false).ready).toBe(false);
      expect(rested(sign, 1000 + SIGN_SETTLE_MS - 1, 1000, false).ready).toBe(false);
      expect(rested(sign, 1000 + SIGN_SETTLE_MS, 1000, false)).toBe(sign);
      expect(rested(sign, 0, Number.NEGATIVE_INFINITY, false)).toBe(sign);
    }
  });

  it('is not ready while another press is still down, however long ago it began', () => {
    for (const sign of SIGNS) expect(rested(sign, 60_000, 1000, true).ready).toBe(false);
  });

  it('leaves every other button as quick as it was', () => {
    const others: ShownAction[] = [
      { kind: 'cast', ready: true },
      { kind: 'hook', ready: true },
      { kind: 'reel', ready: true },
      { kind: 'stow', ready: true },
      { kind: 'sell', ready: true, customer: 1 },
    ];
    for (const shown of others) expect(rested(shown, 1000, 1000, true)).toBe(shown);
  });
});
