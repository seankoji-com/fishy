/**
 * Who is holding the main button down, and what each press began on.
 *
 * A press does what the button showed when it began, for as long as it lasts.
 * Only a press that began on a ready "Hold to reel" reels. A finger that went
 * down on "Hook!" and is still down when the fight starts does not, and
 * neither does a key held since "Cast".
 *
 * Every pointer (a mouse, each finger) and every key is its own source, so
 * presses that overlap cannot swap what they do: letting go of one press
 * never ends, or starts, the hold of another.
 *
 * The arrows that walk the cat are held the same way, and `createWalkHolds`
 * keeps their book.
 */
import { SIGN_SETTLE_MS, type ShownAction } from '../game/rules';

/**
 * A walk on the main button waits until the button has been left alone. The
 * second tap of a double tap, and a finger still hammering, would otherwise
 * land on a sign that has only just turned up under it and send the cat off.
 * `pressedAt` is when a press on the main button last began or ended, and
 * `held` is true while one is still down. Until then the sign is not ready.
 * Ask both when drawing the button and when a press begins, as a second press
 * can land before the next frame.
 */
export function rested(
  shown: ShownAction,
  now: number,
  pressedAt: number,
  held: boolean,
): ShownAction {
  const walks = shown.kind === 'go' || shown.kind === 'home';
  const busy = held || now - pressedAt < SIGN_SETTLE_MS;
  return walks && shown.ready && busy ? { ...shown, ready: false } : shown;
}

export interface Presses {
  /**
   * A press began on `source` while the button showed `shown`. Returns true
   * if this press reels for as long as it is held.
   */
  begin(source: string, shown: ShownAction): boolean;
  /**
   * The press from `source` ended. Returns true if that was the last press
   * reeling, so the hold is over.
   */
  end(source: string): boolean;
  /** End every press whose source matches. Returns true if the hold is over. */
  endWhere(matches: (source: string) => boolean): boolean;
  /** True if `source` is reeling. */
  has(source: string): boolean;
  /** True while any press is reeling. */
  reeling(): boolean;
  /**
   * The fight is over. Presses that are still down have done their work: they
   * will not reel in the next fight.
   */
  clear(): void;
}

export function createPresses(): Presses {
  /** The presses that began on a ready "Hold to reel" and are still down. */
  const reelers = new Set<string>();

  return {
    begin(source, shown) {
      // A source that begins again without having ended starts afresh.
      reelers.delete(source);
      if (shown.kind !== 'reel' || !shown.ready) return false;
      reelers.add(source);
      return true;
    },
    end(source) {
      return reelers.delete(source) && reelers.size === 0;
    },
    endWhere(matches) {
      let ended = false;
      for (const source of [...reelers]) {
        if (matches(source)) ended = reelers.delete(source) || ended;
      }
      return ended && reelers.size === 0;
    },
    has: (source) => reelers.has(source),
    reeling: () => reelers.size > 0,
    clear() {
      reelers.clear();
    },
  };
}

/** Towards the shore, or towards the water. */
export type Direction = -1 | 1;

/**
 * The arrows held down to walk: the two arrow keys, the two buttons on the
 * page, and any finger on either. The cat walks the way of the arrow that
 * went down last and is still down. When that one comes up it turns to walk
 * the way of an arrow that is still held, and it stops when none is.
 */
export interface WalkHolds {
  /** An arrow went down on `source`. */
  begin(source: string, direction: Direction): void;
  /** The arrow on `source` came up. Returns false if it was not held. */
  end(source: string): boolean;
  /** End every hold whose source matches. Returns true if any ended. */
  endWhere(matches: (source: string) => boolean): boolean;
  /** The way the cat should walk now, or null to stand still. */
  direction(): Direction | null;
}

export function createWalkHolds(): WalkHolds {
  /** The arrows that are down, the one that went down last at the end. */
  const held = new Map<string, Direction>();

  return {
    begin(source, direction) {
      held.delete(source);
      held.set(source, direction);
    },
    end: (source) => held.delete(source),
    endWhere(matches) {
      let ended = false;
      for (const source of [...held.keys()]) {
        if (matches(source)) ended = held.delete(source) || ended;
      }
      return ended;
    },
    direction() {
      let last: Direction | null = null;
      for (const direction of held.values()) last = direction;
      return last;
    },
  };
}
