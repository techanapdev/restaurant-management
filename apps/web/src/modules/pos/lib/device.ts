import { newId } from "@rm/restaurant";

const KEY = "rm-pos:device-id";

/** Stable id for this POS device (recorded on orders for troubleshooting). */
export function deviceId(): string {
  let id = localStorage.getItem(KEY);
  if (!id) {
    id = `pos-${newId()}`;
    localStorage.setItem(KEY, id);
  }
  return id;
}

/** Small JSON cache in localStorage for data the POS needs offline (menu, config). */
export const offlineCache = {
  read<T>(key: string): T | null {
    try {
      const raw = localStorage.getItem(`rm-pos:cache:${key}`);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  },
  write(key: string, value: unknown) {
    try {
      localStorage.setItem(`rm-pos:cache:${key}`, JSON.stringify(value));
    } catch {
      // Storage full or disabled: the POS still works online.
    }
  },
};
