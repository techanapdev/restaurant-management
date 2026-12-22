// Plain values shared by client and server, kept apart from schema.ts so client bundles do not pull in zod.

/** Roles a manager can hand to PIN staff (the database also checks rank). */
export const PIN_ROLES = [
  { key: "cashier", name: "แคชเชียร์" },
  { key: "waiter", name: "พนักงานเสิร์ฟ" },
  { key: "kitchen", name: "ครัว" },
] as const;
export type PinRoleKey = (typeof PIN_ROLES)[number]["key"];
