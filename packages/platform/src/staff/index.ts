/**
 * Staff PINs for signing in to a registered branch device. Mirrors
 * app.check_pin in the database, which has the final say.
 */
export const PIN_MIN = 4;
export const PIN_MAX = 6;

export type PinProblem = "format" | "weak";

/** Why a PIN can't be used, or null when it can. */
export function pinProblem(pin: string): PinProblem | null {
  if (!new RegExp(`^\\d{${PIN_MIN},${PIN_MAX}}$`).test(pin)) return "format";
  if (/^(\d)\1+$/.test(pin)) return "weak";
  if ("0123456789".includes(pin) || "9876543210".includes(pin)) return "weak";
  return null;
}

export const PIN_PROBLEM_TH: Record<PinProblem, string> = {
  format: `PIN ต้องเป็นตัวเลข ${PIN_MIN}-${PIN_MAX} หลัก`,
  weak: "PIN เดาง่ายเกินไป (เลขซ้ำหรือเรียงกัน)",
};

/** Internal sign-in address for a PIN-only account; never a real mailbox. */
export const pinAccountEmail = (userId: string) => `pin-${userId}@pin.local`;
export const isPinAccountEmail = (email: string | null | undefined) => !!email && /^pin-[0-9a-f-]{36}@pin\.local$/.test(email);
