/**
 * The one-line hint shown under the scene. It always names the next useful
 * thing to do, so a child can play without being coached.
 */
import {
  basketCount,
  canBuy,
  fightAt,
  isBeginner,
  servable,
  standingAt,
  type GameState,
  type MissReason,
} from './rules';

export type HintId =
  | 'hook'
  | 'wait'
  | 'missed-wait'
  | 'fight'
  | 'pull'
  | 'missed'
  | 'buy'
  | 'deep'
  | 'caught'
  | 'carry'
  | 'stow'
  | 'customer'
  | 'serve'
  | 'stall'
  | 'walk'
  | 'cast';

export interface Hint {
  readonly id: HintId;
  readonly text: string;
}

/** How long the news of a miss stays up before the next instruction replaces it. */
export const MISS_NOTICE_MS = 2500;
/** How long "Got one!" leads the hint after a catch. */
export const CATCH_NOTICE_MS = 2600;

/** The plain hint while the line is in the water. */
export const WATCHING: Hint = { id: 'wait', text: 'Watch the bobber…' };
/** The first cast explains what to watch for. */
export const FIRST_WAIT: Hint = { id: 'wait', text: 'Wait for it to go right under' };
/** The first fight explains the whole of it in one line. */
export const FIRST_FIGHT: Hint = { id: 'fight', text: 'Hold to reel. Let go when it pulls!' };
export const FIGHT_ON: Hint = { id: 'fight', text: 'Hold to reel!' };
export const PULLING: Hint = { id: 'pull', text: "It's pulling! Let go!" };

/** What to say about a miss. Each one names what to do differently. */
export const MISS_TEXT: Readonly<Record<MissReason, string>> = {
  spooked: 'Too soon! It swam off.',
  away: 'It got away!',
  snapped: 'Snap! Let go when it pulls.',
  escaped: 'It got away! Keep reeling.',
};

export function hintFor(state: GameState, now: number): Hint {
  const last = state.lastOutcome;
  const missed = last?.kind === 'missed' && now - last.at < MISS_NOTICE_MS ? last : null;
  const beginner = isBeginner(state);
  const phase = state.phase;

  if (phase.kind === 'fighting') {
    if (fightAt(phase, now).pulling) return PULLING;
    return beginner ? FIRST_FIGHT : FIGHT_ON;
  }
  if (phase.kind === 'biting') {
    // A beginner is told. After the first catch the player reads the bobber.
    return beginner ? { id: 'hook', text: 'Now! Tap Hook!' } : WATCHING;
  }
  if (phase.kind === 'waiting') {
    // A cast straight after a miss keeps the news on screen for a moment.
    if (missed) return { id: 'missed-wait', text: MISS_TEXT[missed.why] };
    return beginner ? FIRST_WAIT : WATCHING;
  }

  const place = standingAt(state);

  // A fish in the paw comes before everything else: it goes in the bucket.
  if (state.carrying) {
    if (place === 'bucket') return { id: 'stow', text: 'Put it in the bucket!' };
    const fresh = last?.kind === 'caught' && now - last.at < CATCH_NOTICE_MS;
    if (fresh) {
      const cheer = last.newBest ? 'New best!' : 'Got one!';
      return { id: 'caught', text: `${cheer} Take it to the bucket.` };
    }
    return { id: 'carry', text: 'Take it to the bucket' };
  }

  if (missed) return { id: 'missed', text: MISS_TEXT[missed.why] };

  const stall = canBuy(state, 'stall');
  const rod = canBuy(state, 'rod');
  if (stall && rod) return { id: 'buy', text: 'You can buy something! Pick one.' };
  if (stall) return { id: 'buy', text: 'You can buy the Fish Stall!' };
  if (rod) return { id: 'buy', text: 'You can buy the Longer Rod!' };

  const customer = servable(state, now);
  if (place === 'stall') {
    if (customer) return { id: 'serve', text: 'Tap Sell!' };
    if (basketCount(state.basket) === 0)
      return { id: 'walk', text: 'No fish to sell. Go fishing!' };
    const waiting = state.crowd.queue.some((each) => now >= each.readyAt);
    return waiting
      ? { id: 'stall', text: 'They want other fish.' }
      : { id: 'stall', text: 'Wait for a customer…' };
  }
  if (customer) return { id: 'customer', text: 'A customer! Walk to the stall.' };

  if (state.hasRod && state.caught.buttonfish === 0 && state.spot === 'near') {
    return { id: 'deep', text: 'Tap the deep spot!' };
  }

  if (place === 'edge') return { id: 'cast', text: 'Tap Cast' };
  return { id: 'walk', text: 'Walk to the edge to fish' };
}
