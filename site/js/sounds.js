// Short sounds, so the eyes can stay on the art while the hand moves.

const TUNES = { down: [[660, 0.05]], kept: [[660, 0.07], [990, 0.12]], again: [[300, 0.12], [220, 0.2]] };
let player = null;
export const sounds = { on: true };

// Browsers stay silent until someone has clicked or typed something.
const wake = () => { try { player ||= new AudioContext(); player.resume(); } catch { /* no sound here */ } };
for (const kind of ['pointerdown', 'keydown']) document.addEventListener(kind, wake, { once: true });

export function play(name) {
  if (!sounds.on) return;
  navigator.vibrate?.(name === 'again' ? [60, 60, 60] : 25);
  if (player?.state !== 'running') return;
  let at = player.currentTime;
  for (const [pitch, long] of TUNES[name]) {
    const tone = player.createOscillator(), loud = player.createGain();
    tone.frequency.value = pitch;
    loud.gain.setValueAtTime(0.12, at);
    loud.gain.exponentialRampToValueAtTime(0.001, at + long);
    tone.connect(loud).connect(player.destination);
    tone.start(at);
    tone.stop(at + long);
    at += long;
  }
}
