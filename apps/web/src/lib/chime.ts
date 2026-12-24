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

/** notice: something new. urgent: staff have left it too long. call: a customer's number, heard across the room. */
const TUNES = {
  notice: { notes: [660, 880], volume: 0.3, length: 0.3 },
  urgent: { notes: [880, 1175, 880, 1175, 880, 1175], volume: 0.6, length: 0.3 },
  call: { notes: [784, 1047, 1319], volume: 0.7, length: 0.6 },
};

/** Short rising notes; silent until the screen has been touched once. */
export function playChime(tune: keyof typeof TUNES = "notice") {
  if (!audio || !chimeReady()) return;
  const { notes, volume: loud, length } = TUNES[tune];
  if (tune === "urgent") navigator.vibrate?.([200, 100, 200]);
  const { currentTime, destination } = audio;
  for (const [i, frequency] of notes.entries()) {
    const at = currentTime + i * 0.18;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(loud, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + length);
    tone.connect(volume).connect(destination);
    tone.start(at);
    tone.stop(at + length + 0.02);
  }
}
