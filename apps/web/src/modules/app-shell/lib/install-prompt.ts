/** Chrome and Edge hand over their install question once, soon after loading; keep it until someone asks to install. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
}

let kept: InstallPromptEvent | null = null;
let done = false;
const listeners = new Set<() => void>();

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    kept = e as InstallPromptEvent;
  });
  window.addEventListener("appinstalled", () => {
    done = true;
    listeners.forEach((l) => l());
  });
}

export function onInstallChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Running as the installed app (or just installed). */
export const isInstalled = () =>
  done || window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

/** Show the browser's own question; false when this browser has none, so the caller explains the steps. */
export async function askToInstall(): Promise<boolean> {
  const event = kept;
  if (!event) return false;
  kept = null; // it can be used once
  return event.prompt().then(() => true, () => false); // refused by the browser: explain instead
}
