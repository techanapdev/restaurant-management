let audio: AudioContext | null = null;
const listeners = new Set<() => void>();

/** Browsers allow sound only after a touch: call this from one. */
export function unlockChime() {
  try {
    if (!audio) {
      audio = new AudioContext();
      audio.onstatechange = () => listeners.forEach((l) => l());
    }
    if (audio.state !== "running") void audio.resume().catch(() => undefined);
  } catch {
    // No audio on this device: the banner still shows.
  }
}

/** Can this device make the sound now? (For useSyncExternalStore.) */
export const chimeReady = () => audio?.state === "running";
export function onChimeChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Two short rising notes, or an insistent run of them; silent until the screen has been touched once. */
export function playChime(urgent = false) {
  if (!audio || !chimeReady()) return;
  if (urgent) navigator.vibrate?.([200, 100, 200]);
  const { currentTime, destination } = audio;
  for (const [i, frequency] of (urgent ? [880, 1175, 880, 1175, 880, 1175] : [660, 880]).entries()) {
    const at = currentTime + i * 0.18;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(urgent ? 0.6 : 0.3, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
    tone.connect(volume).connect(destination);
    tone.start(at);
    tone.stop(at + 0.32);
  }
}
