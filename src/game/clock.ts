/**
 * Game time. It follows a real clock but never jumps: a long gap between
 * readings (a stalled frame, a tab that drew no frames) advances game time by
 * at most `maxStepMs`, and a paused clock does not advance at all. That keeps
 * a bite window from running out while the player cannot see it.
 */
export interface GameClock {
  /** Read the real clock and return the current game time in milliseconds. */
  now(): number;
  pause(): void;
  resume(): void;
  isPaused(): boolean;
}

export const DEFAULT_MAX_STEP_MS = 250;

export function createGameClock(
  readReal: () => number,
  maxStepMs: number = DEFAULT_MAX_STEP_MS,
): GameClock {
  let gameTime = 0;
  let lastReal = readReal();
  let paused = false;

  function now(): number {
    const real = readReal();
    if (!paused) {
      const delta = real - lastReal;
      if (delta > 0) gameTime += Math.min(delta, maxStepMs);
    }
    lastReal = real;
    return gameTime;
  }

  return {
    now,
    pause() {
      if (paused) return;
      // Count the time up to the pause, then stop.
      now();
      paused = true;
    },
    resume() {
      if (!paused) return;
      paused = false;
      lastReal = readReal();
    },
    isPaused: () => paused,
  };
}
