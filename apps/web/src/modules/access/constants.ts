// Plain values shared by client and server (no zod here: client bundles stay small).

/** What a setup-team access can work as. Never the owner; the database refuses that too. */
export const SUPPORT_ROLES = ["brand_manager", "branch_manager"] as const;
export type SupportRole = (typeof SUPPORT_ROLES)[number];

export const SUPPORT_ROLE_OPTIONS: Array<{ value: SupportRole; label: string }> = [
  { value: "brand_manager", label: "ผู้จัดการแบรนด์: ตั้งค่าได้ทั้งร้าน" },
  { value: "branch_manager", label: "ผู้จัดการสาขา: งานประจำสาขา ทุกสาขา" },
];

export const SUPPORT_DAYS = [1, 7, 30] as const;
export const SUPPORT_DAY_OPTIONS = SUPPORT_DAYS.map((d) => ({ value: String(d), label: `${d} วัน` }));
