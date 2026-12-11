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
 */
import type { ShownAction } from '../game/rules';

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
