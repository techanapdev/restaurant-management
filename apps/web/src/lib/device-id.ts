import { newId } from "@rm/restaurant";

const KEY = "rm-pos:device-id";

/** Stable id for this device (recorded on orders and on the branch's status page). */
export function deviceId(): string {
  let id = localStorage.getItem(KEY);
  if (!id) {
    id = `pos-${newId()}`;
    localStorage.setItem(KEY, id);
  }
  return id;
}
