import { describe, expect, it } from 'vitest';
import type { ShownAction } from '../game/rules';
import { createPresses } from './presses';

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
