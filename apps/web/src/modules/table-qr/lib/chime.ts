let audio: AudioContext | null = null;

/** Browsers allow sound only after a touch: call this from one. */
export function unlockChime() {
  try {
    audio ??= new AudioContext();
    if (audio.state !== "running") void audio.resume().catch(() => undefined);
  } catch {
    // No audio on this device: the banner still shows.
  }
}

/** Two short rising notes; silent until the screen has been touched once. */
export function playChime() {
  if (audio?.state !== "running") return;
  [660, 880].forEach((frequency, i) => {
    const at = audio!.currentTime + i * 0.18;
    const tone = audio!.createOscillator();
    const volume = audio!.createGain();
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(0.3, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
    tone.connect(volume).connect(audio!.destination);
    tone.start(at);
    tone.stop(at + 0.32);
  });
}
