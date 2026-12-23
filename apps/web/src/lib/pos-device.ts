import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { DEVICE_COOKIE as COOKIE } from "./device-cookie";

/**
 * A branch-registered device (iPad, POS terminal) carries `<deviceId>.<secret>`
 * in an httpOnly cookie. The database keeps only the secret's SHA-256, so a
 * leaked table can't be replayed and page scripts can never read the secret.
 */
const MAX_AGE = 400 * 24 * 60 * 60; // the most browsers keep a cookie

export interface DeviceKey {
  deviceId: string;
  secretHash: string;
}

export const hashDeviceSecret = (secret: string) => createHash("sha256").update(secret).digest("hex");

/** A fresh secret and its hash; the secret goes only into the cookie. */
export function newDeviceSecret() {
  const secret = randomBytes(32).toString("base64url");
  return { secret, secretHash: hashDeviceSecret(secret) };
}

export async function readDeviceKey(): Promise<DeviceKey | null> {
  const raw = (await cookies()).get(COOKIE)?.value ?? "";
  const m = /^([0-9a-f-]{36})\.([A-Za-z0-9_-]{43})$/.exec(raw);
  return m ? { deviceId: m[1], secretHash: hashDeviceSecret(m[2]) } : null;
}

export async function writeDeviceCookie(deviceId: string, secret: string) {
  (await cookies()).set(COOKIE, `${deviceId}.${secret}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function clearDeviceCookie() {
  (await cookies()).delete(COOKIE);
}
