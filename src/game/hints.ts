import { petNames, capacity } from './farm';
/**
 * The one-line hint shown under the scene. It always names the next useful
 * thing to do, so a child can play without being coached.
 */
import {
  HOOK_SETTLE_MS,
  basketCount,
  canBuy,
  castLevel,
  catchesAt,
  inScuba,
  fightAt,
  fightTuning,
  fightRest,
  servable,
  standingAt,
  timeLeft,
  visitorAt,
  type FightingPhase,
  type GameState,
  type MissReason,
  type Outcome,
  type ThingId,
} from './rules';

export type HintId =
  | 'hook'
  | 'wait'
  | 'missed-wait'
  | 'fight'
  | 'tight'
  | 'pull'
  | 'missed'
  | 'buy'
  | 'deep'
  | 'scuba'
  | 'caught'
  | 'carry'
  | 'stow'
  | 'customer'
  | 'serve'
  | 'stall'
  | 'home'
  | 'walk'
  | 'cast';

export interface Hint {
  readonly id: HintId;
  readonly text: string;
}

/** How long the news of a miss stays up before the next instruction replaces it. */
export const MISS_NOTICE_MS = 2500;
/** Give the same warning as the pink zone of the tension meter. */
export const TENSION_WARNING = 0.7;
/** After a tight release, give the player slack before asking them to reel again. */
export function lineTight(phase: FightingPhase, tension: number): boolean {
  const easing = !phase.holding && phase.tension >= TENSION_WARNING;
  return tension >= (easing ? 0.35 : TENSION_WARNING);
}
/**
 * Whether the end of a warning is news. Pressing again during "Wait…" clears
 * the words before the line has eased, so that press is not told all is calm.
 */
export function allClear(warning: string, holding: boolean): boolean {
  return !(holding && warning.endsWith('Wait…'));
}
/** How long "Got one!" leads the hint after a catch. */
export const CATCH_NOTICE_MS = 2600;

/** The plain hint while the line is in the water. */
export const WATCHING: Hint = { id: 'wait', text: 'Watch the water…' };
/** The first cast explains what to wait for. */
export const FIRST_WAIT: Hint = { id: 'wait', text: 'Only hook a big fish that bites!' };
/** The next few casts name each thing that is not worth hooking as it comes. */
export const NOT_A_FISH: Hint = { id: 'wait', text: 'Not a fish. Leave it!' };
export const TOO_SMALL: Hint = { id: 'wait', text: 'Too small. Leave it!' };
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
  small: 'Too small! Let it go.',
  snag: 'Snagged! That was not a fish.',
  nothing: "Nothing's biting. Cast again.",
};

/** The things that are not fish, as the page names them. */
export const THING_NAME: Readonly<Record<ThingId, string>> = {
  leaf: 'leaf',
  boot: 'boot',
  bottle: 'bottle',
  crab: 'crab',
};

/** What to say about one miss. A snag names what came up: "Snagged a boot!". */
export function missText(outcome: Extract<Outcome, { kind: 'missed' }>): string {
  if (outcome.why === 'snag' && outcome.thing) return `Snagged a ${THING_NAME[outcome.thing]}!`;
  return MISS_TEXT[outcome.why];
}

export const NIGHT_HINT = "It's night. Walk home to rest.";

export function hintFor(state: GameState, now: number, touch = false): Hint {
  const last = state.lastOutcome;
  const missed = last?.kind === 'missed' && now - last.at < MISS_NOTICE_MS ? last : null;
  const level = castLevel(state);
  const beginner = level === 'first';
  const phase = state.phase;

  if (phase.kind === 'fighting') {
    const fight = fightAt(phase, now);
    const { style } = fightTuning(phase);
    if (style && fight.pulling) {
      const action = {
        runner: 'Running',
        leaper: 'Jumping',
        sulker: 'It bolted',
        trickster: now >= (phase.pulls[1]?.from ?? Infinity) ? 'Again' : 'Tug',
      }[style];
      return { id: 'pull', text: `${action}! ${phase.holding ? 'Let go!' : 'Wait…'}` };
    }
    if (fight.pulling) return phase.holding ? PULLING : { id: 'pull', text: "It's pulling! Wait…" };
    if (lineTight(phase, fight.tension))
      return { id: 'tight', text: phase.holding ? 'Line tight! Let go!' : 'Line tight! Wait…' };
    if (style === 'runner' && phase.pulls.every((p) => now >= p.to))
      return { id: 'fight', text: "It's tired! Hold to reel." };
    const rest = fightRest(phase, now);
    if (rest === 'heavy') return { id: 'fight', text: 'Heavy! Hold to reel.' };
    if (rest === 'feint') return { id: 'fight', text: 'Tired? Hold to reel.' };
    if (phase.pet) return { id: 'fight', text: `${petNames[phase.pet]}! Hold to reel.` };
    return beginner ? FIRST_FIGHT : FIGHT_ON;
  }
  if (phase.kind === 'biting') {
    // A beginner is told. After the first catch the player reads the bobber.
    return beginner ? { id: 'hook', text: 'Now! Tap Hook!' } : WATCHING;
  }
  if (phase.kind === 'waiting') {
    // A cast straight after a miss keeps the news on screen for a moment.
    if (missed && now - phase.castAt < HOOK_SETTLE_MS)
      return { id: 'missed-wait', text: missText(missed) };
    if (beginner) return FIRST_WAIT;
    // For the first few casts the hint names what is in the circle. After
    // that the player tells a boot from a fish without being told.
    const here = level === 'early' ? visitorAt(phase, now) : null;
    if (here?.kind === 'thing') return NOT_A_FISH;
    if (here?.kind === 'tiddler') return TOO_SMALL;
    return WATCHING;
  }

  const place = standingAt(state);
  if (state.walk?.home) return { id: 'home', text: 'Walking home…' };
  if (last?.kind === 'caught' && last.cane && now - last.at < CATCH_NOTICE_MS && place === 'edge')
    return { id: 'caught', text: 'A giant candy cane too!' };
  if (last?.kind === 'caught' && last.pet && now - last.at < 3500) {
    const size = last.pet === 'whiskerfin' ? `${last.sizeCm} cm ` : '';
    return {
      id: 'caught',
      text: `${size}${petNames[last.pet]} joined your ${capacity(state.farm) === 1 ? 'fishbowl' : 'pond'}!`,
    };
  }
  const night = !timeLeft(state, now);
  // Only the no-bite notice asks the player to cast again.
  if (missed && !(night && missed.why === 'nothing'))
    return { id: 'missed', text: missText(missed) };
  if (night) {
    if (state.carrying && last?.kind === 'caught' && now - last.at < CATCH_NOTICE_MS)
      return { id: 'caught', text: last.newBest ? 'New best!' : 'Got one!' };
    return { id: 'home', text: NIGHT_HINT };
  }
  if (state.carrying) {
    if (place === 'bucket') return { id: 'stow', text: 'Put it in the bucket!' };
    if (servable(state, now))
      return place === 'stall'
        ? { id: 'serve', text: 'Tap Sell!' }
        : { id: 'carry', text: 'Take it to the stall or bucket' };
    const fresh = last?.kind === 'caught' && now - last.at < CATCH_NOTICE_MS;
    if (fresh) {
      const cheer = last.newBest ? 'New best!' : 'Got one!';
      return { id: 'caught', text: `${cheer} Take it to the bucket.` };
    }
    return { id: 'carry', text: 'Take it to the bucket' };
  }

  const stall = canBuy(state, 'stall');
  const rod = canBuy(state, 'rod');
  if (stall && rod) return { id: 'buy', text: 'You can buy something! Pick one.' };
  if (stall) return { id: 'buy', text: 'You can buy the Fish Stall!' };
  if (rod) return { id: 'buy', text: 'You can buy the Longer Rod!' };

  const customer = servable(state, now);
  if (place === 'stall') {
    if (customer) return { id: 'serve', text: 'Tap Sell!' };
    if (!state.canes && basketCount(state.basket) === 0)
      return { id: 'walk', text: 'No fish to sell. Go fishing!' };
    const waiting = state.crowd.queue.some((each) => now >= each.readyAt);
    return waiting
      ? { id: 'stall', text: 'They want other fish.' }
      : { id: 'stall', text: 'Wait for a customer…' };
  }
  if (customer) return { id: 'customer', text: 'A customer! Walk to the stall.' };

  if (state.hasRod && catchesAt(state, 'deep') === 0 && state.spot === 'near') {
    return { id: 'deep', text: touch ? 'Tap deep, then Cast' : 'Hold Shift or Space for deep!' };
  }

  if (place === 'edge') {
    // At the edge, until the first Deep Sea catch: the way there is at home.
    if (state.seaRod && !inScuba(state) && catchesAt(state, 'ocean') === 0) {
      return { id: 'scuba', text: 'Use the mirror for scuba!' };
    }
    if (state.spot === 'ocean') return { id: 'cast', text: 'Cast in The Deep Sea' };
    if (state.hasRod && touch) return { id: 'cast', text: 'Tap near or deep, then Cast' };
    return { id: 'cast', text: state.hasRod ? 'Shift or Space · tap near, hold far' : 'Tap Cast' };
  }
  return { id: 'walk', text: 'Walk to the edge to fish' };
}
