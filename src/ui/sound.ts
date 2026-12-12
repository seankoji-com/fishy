import type { GameState } from '../game/rules';

// Short plucked notes. Only a player gesture can create an audio context.
export function createSound(button: HTMLButtonElement) {
  let audio: AudioContext | undefined;
  let enabled = false;
  function play(notes: number[], length = 0.14) {
    const ctx = audio;
    if (!enabled || !ctx || ctx.state !== 'running') return;
    notes.forEach((hz, i) => {
      const time = ctx.currentTime + i * length * 0.65;
      const note = ctx.createOscillator();
      const gain = ctx.createGain();
      note.frequency.setValueAtTime(hz * 0.85, time);
      note.frequency.exponentialRampToValueAtTime(hz, time + 0.025);
      gain.gain.setValueAtTime(0, time);
      gain.gain.linearRampToValueAtTime(0.055, time + 0.009);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
      note.connect(gain).connect(ctx.destination);
      note.start(time);
      note.stop(time + length);
    });
  }
  function set(on: boolean) {
    enabled = on;
    button.setAttribute('aria-pressed', String(on));
    button.textContent = on ? '♫ On' : '♫ Off';
  }
  set(false);
  button.addEventListener('click', async () => {
    if (button.getAttribute('aria-disabled') === 'true') return;
    if (enabled) return set(false);
    try {
      audio ??= new AudioContext();
      await audio.resume();
      set(true);
      play([523, 784]);
    } catch {
      set(false);
      button.textContent = 'No audio';
      button.setAttribute('aria-disabled', 'true');
    }
  });
  return (prev: GameState, next: GameState) => {
    if (!enabled) return;
    if (next.coins > prev.coins) play([880, 1319], 0.2);
    else if (next.lastStow && next.lastStow !== prev.lastStow) play([440, 220]);
    else if (next.lastOutcome !== prev.lastOutcome && next.lastOutcome)
      play(next.lastOutcome.kind === 'caught' ? [523, 659, 784, 1047] : [294, 196]);
    else if (next.phase.kind !== prev.phase.kind) {
      if (next.phase.kind === 'waiting') play([392, 262]);
      if (next.phase.kind === 'fighting') play([659, 988]);
    } else if (
      next.phase.kind === 'fighting' &&
      prev.phase.kind === 'fighting' &&
      next.phase.holding &&
      !prev.phase.holding
    )
      play([196, 262], 0.07);
  };
}
