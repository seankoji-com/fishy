import { dipAt, type GameState } from '../game/rules';
import type { FightView } from './view';

// Eight bars in C. Zero leaves a rest for the offbeat chords.
const melody = [
  [76, 79, 0, 81, 79, 0, 76, 72],
  [74, 0, 77, 79, 0, 77, 74, 0],
  [72, 76, 79, 0, 84, 83, 81, 0],
  [79, 0, 0, 76, 74, 0, 71, 0],
  [69, 72, 0, 76, 81, 0, 79, 76],
  [77, 0, 81, 84, 0, 81, 77, 0],
  [74, 77, 79, 0, 83, 81, 79, 74],
  [76, 0, 72, 0, 0, 0, 67, 71],
];
const chords = [
  [48, 64, 67],
  [43, 59, 62],
  [45, 60, 64],
  [43, 59, 65],
  [45, 60, 64],
  [41, 57, 60],
  [43, 59, 65],
  [48, 64, 67],
] as const;
const hz = (key: number) => 440 * 2 ** ((key - 69) / 12);

/** Sound the change once, even when a pull runs straight into a tight line. */
export function reelEffect(
  before: FightView | null,
  fight: FightView | null,
): [notes: number[], length: number, bend?: number] | null {
  if (!fight) return null;
  if (fight.cue === 'Let go!' && before?.cue !== fight.cue)
    return [[590 + 220 * fight.tension + (fight.pulling ? 45 : 0)], 0.13, 0.5];
  // Pressing again during Wait can clear the cue without the line easing.
  if (!fight.cue && before?.cue && !fight.holding) return [[330 + 40 * fight.tension], 0.08, 1.6];
  if (!fight.cue && fight.holding && !before?.holding) return [[196, 262], 0.07];
  return null;
}

export function createSound(effects: HTMLButtonElement, music: HTMLButtonElement) {
  let ctx: AudioContext | undefined;
  const channels = new Map<HTMLButtonElement, GainNode>();
  let beat = 0,
    nextBeat = 0,
    dipped = false;
  let muted = false;
  const active = (button: HTMLButtonElement) => button.getAttribute('aria-pressed') === 'true';
  function set(button: HTMLButtonElement, on: boolean) {
    const channel = channels.get(button);
    if (channel) channel.gain.value = on ? 1 : 0;
    button.setAttribute('aria-pressed', String(on));
    button.textContent = (button === music ? 'Music' : 'FX') + (on ? ' On' : ' Off');
  }
  function unlock() {
    if (muted || document.hidden || (!active(music) && !active(effects))) return;
    try {
      if (!ctx) {
        ctx = new AudioContext();
        for (const button of [effects, music]) {
          const channel = ctx.createGain();
          channel.gain.value = active(button) ? 1 : 0;
          channel.connect(ctx.destination);
          channels.set(button, channel);
        }
      }
      if (ctx.state !== 'running') void ctx.resume().catch(unavailable);
    } catch {
      unavailable();
    }
  }
  function unavailable() {
    for (const button of [effects, music]) {
      set(button, false);
      button.textContent = 'No audio';
      button.setAttribute('aria-disabled', 'true');
    }
  }
  for (const button of [effects, music]) {
    let enabled = true;
    try {
      enabled = localStorage.getItem('fishy.' + button.id) !== 'off';
    } catch {
      /* private browsing */
    }
    set(button, enabled);
    button.onclick = () => {
      if (button.getAttribute('aria-disabled') === 'true') return;
      set(button, !active(button));
      try {
        localStorage.setItem('fishy.' + button.id, active(button) ? 'on' : 'off');
      } catch {
        /* session only */
      }
    };
  }
  for (const event of ['pointerdown', 'pointerup', 'keydown'])
    document.addEventListener(event, unlock, { capture: true });
  function note(
    type: OscillatorType,
    frequency: number,
    at: number,
    length: number,
    volume: number,
    start = frequency,
    channel = music,
  ) {
    if (!ctx) return;
    const voice = ctx.createOscillator(),
      gain = ctx.createGain();
    voice.type = type;
    voice.frequency.setValueAtTime(start, at);
    voice.frequency.exponentialRampToValueAtTime(frequency, at + Math.min(0.045, length / 2));
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.007);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    voice.connect(gain).connect(channels.get(channel)!);
    voice.start(at);
    voice.stop(at + length);
  }
  function effect(notes: number[], length = 0.16, bend = 0.85) {
    if (!ctx || muted || !active(effects)) return;
    const at = ctx.currentTime;
    notes.forEach((f, i) =>
      note('sine', f, at + i * length * 0.6, length, 0.07, f * bend, effects),
    );
  }
  let previous: FightView | null = null;
  function reel(fight: FightView | null) {
    const cue = reelEffect(previous, fight);
    previous = fight;
    if (cue) effect(...cue);
  }
  /** A hen's "bok-bok": two short reedy notes, a little different each time. */
  function cluck() {
    if (!ctx || muted || !active(effects) || ctx.state !== 'running') return;
    const at = ctx.currentTime;
    const pitch = 560 + Math.random() * 160;
    note('square', pitch, at, 0.07, 0.025, pitch * 1.5, effects);
    note('square', pitch * 0.82, at + 0.11, 0.09, 0.025, pitch * 1.3, effects);
  }
  function frame(state: GameState, now: number, night: boolean) {
    // A tiny fish can dunk the float too. Both dunks sound identical.
    const under = dipAt(state.phase, now) === 'under';
    if (under && !dipped) effect([740, 988], 0.12);
    dipped = under;
    if (!ctx || ctx.state !== 'running' || muted || !active(music)) return;
    const time = ctx.currentTime;
    if (nextBeat < time) nextBeat = time;
    while (nextBeat < time + 0.1) {
      const bar = Math.floor(beat / 8),
        step = beat % 8;
      const [bass, third, fifth] = chords[bar]!;
      const key = melody[bar]![step]!;
      const volume = state.phase.kind === 'idle' ? 1 : 0.44;
      if (key)
        note(
          night ? 'sine' : 'square',
          hz(key - (night ? 12 : 0)),
          nextBeat,
          0.28,
          volume * (night ? 0.025 : 0.012),
        );
      if (step % 2 === 0)
        note('triangle', hz(bass + (step === 4 ? 7 : 0)), nextBeat, 0.28, 0.042 * volume);
      if (!night && step % 4 === 2) {
        for (const k of [third, fifth]) note('triangle', hz(k), nextBeat, 0.14, 0.023 * volume);
        note('sine', 90, nextBeat, 0.08, 0.032 * volume, 215);
      }
      beat = (beat + 1) % 64;
      nextBeat += night ? 0.355 : 0.245;
    }
  }
  function pause(value: boolean) {
    muted = value;
    if (value) {
      if (ctx) void ctx.suspend().catch(() => {});
    } else if (ctx) unlock();
  }
  function change(prev: GameState, next: GameState) {
    if (next.farm.day > prev.farm.day) effect([392, 523, 659, 784]);
    else if (next.farm.harvested > prev.farm.harvested) effect([587, 880, 1175], 0.12);
    else if (
      next.farm.plots !== prev.farm.plots &&
      next.farm.plots.some((p, i) => p && !prev.farm.plots[i])
    )
      effect([245, 392], 0.09, 0.55);
    else if (next.coins > prev.coins) effect([880, 1319], 0.2);
    else if (next.lastStow && next.lastStow !== prev.lastStow) effect([440, 220], 0.14, 1.7);
    else if (next.lastOutcome !== prev.lastOutcome && next.lastOutcome)
      effect(next.lastOutcome.kind === 'caught' ? [523, 659, 784, 1047] : [294, 196]);
    else if (next.phase.kind !== prev.phase.kind) {
      if (next.phase.kind === 'waiting') effect([392, 262], 0.15, 1.8);
      if (next.phase.kind === 'fighting') effect([659, 988]);
    }
  }
  return { frame, change, pause, cluck, reel };
}
