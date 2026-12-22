import { z } from "zod";
import { PIN_MAX, PIN_MIN, PIN_PROBLEM_TH, pinProblem } from "@rm/platform/staff";
import { Id } from "@/lib/schemas";

export const BranchParams = z.object({ branchId: Id });
export const DeviceParams = z.object({ deviceId: Id });
export const StaffParams = z.object({ userId: Id });

/** Roles a manager can hand to PIN staff (the database also checks rank). */
export const PIN_ROLES = [
  { key: "cashier", name: "แคชเชียร์" },
  { key: "waiter", name: "พนักงานเสิร์ฟ" },
  { key: "kitchen", name: "ครัว" },
] as const;
export type PinRoleKey = (typeof PIN_ROLES)[number]["key"];

export const Pin = z
  .string()
  .trim()
  .superRefine((pin, ctx) => {
    const problem = pinProblem(pin);
    if (problem) ctx.addIssue({ code: "custom", message: PIN_PROBLEM_TH[problem] });
  });

export const AddPinStaffBody = z.object({
  name: z.string().trim().min(1).max(60),
  roleKey: z.enum(PIN_ROLES.map((r) => r.key) as [PinRoleKey, ...PinRoleKey[]]),
  pin: Pin,
});
export type AddPinStaffBody = z.infer<typeof AddPinStaffBody>;

export const ResetPinBody = z.object({ pin: Pin });
export const RegisterDeviceBody = z.object({ name: z.string().trim().min(1).max(60) });

/** Checked for length only: a wrong guess must still count against the lockout. */
export const PinLoginBody = z.object({ userId: Id, pin: z.string().regex(new RegExp(`^\\d{${PIN_MIN},${PIN_MAX}}$`)) });
export type PinLoginBody = z.infer<typeof PinLoginBody>;

export interface PinStaff {
  userId: string;
  name: string;
  roleKey: string;
  roleName: string;
  locked: boolean;
}
export interface PosDevice {
  id: string;
  name: string;
  createdAt: string;
  lastSeenAt: string | null;
}
export interface BranchPosAccess {
  staff: PinStaff[];
  devices: PosDevice[];
  /** The device this page is open on, when it is registered here. */
  thisDeviceId: string | null;
}

export interface DeviceStaff {
  deviceName: string;
  branchName: string;
  staff: Array<{ userId: string; name: string; roleName: string; avatarUrl: string | null }>;
}
