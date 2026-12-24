import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import type { Database } from "@rm/db";
import { pinAccountEmail } from "@rm/platform/staff";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { avatarUrls } from "@/lib/avatars";
import { unwrap } from "@/lib/api/route";
import { newDeviceSecret, readDeviceKey, writeDeviceCookie } from "@/lib/pos-device";
import { beginSession } from "@/lib/session-life";
import { createAdminClient } from "@/lib/supabase/admin";

import type { AddPinStaffBody, BranchPosAccess, DeviceStaff, PinLoginBody } from "../schema";

type Db = SupabaseClient<Database>;

// --- Manager side (signed in; the database checks staff.manage / branch.settings) ---

export async function getBranchPosAccess(db: Db, branchId: string): Promise<BranchPosAccess> {
  const data = unwrap(await db.rpc("branch_pos_access", { p_branch: branchId })) as unknown as Omit<BranchPosAccess, "thisDeviceId">;
  const key = await readDeviceKey();
  return { ...data, thisDeviceId: key && data.devices.some((d) => d.id === key.deviceId) ? key.deviceId : null };
}

/** Register the device making this request, and leave its secret in its cookie. */
export async function registerThisDevice(db: Db, branchId: string, name: string) {
  const { secret, secretHash } = newDeviceSecret();
  const id = unwrap(await db.rpc("register_pos_device", { p_branch: branchId, p_name: name, p_secret_hash: secretHash }));
  if (!id) throw new Error("register_pos_device returned no id");
  await writeDeviceCookie(id, secret);
  return { id };
}

export async function revokeDevice(db: Db, deviceId: string) {
  unwrap(await db.rpc("revoke_pos_device", { p_device: deviceId }));
  return { id: deviceId };
}

/**
 * PIN staff get an internal account (no real email, random password nobody
 * knows). Permission is checked first, so callers who can't add staff never
 * create an account; if the role can't be given the account is removed again.
 */
export async function addPinStaff(db: Db, branchId: string, body: AddPinStaffBody) {
  unwrap(await db.rpc("branch_pos_access", { p_branch: branchId }));
  const admin = createAdminClient();
  const id = randomUUID();
  const { error } = await admin.auth.admin.createUser({
    id,
    email: pinAccountEmail(id),
    email_confirm: true,
    password: randomBytes(32).toString("base64url"),
    user_metadata: { display_name: body.name },
  });
  if (error) throw error;
  const added = await db.rpc("add_pin_staff", { p_branch: branchId, p_user: id, p_role_key: body.roleKey, p_pin: body.pin });
  if (added.error) {
    await admin.auth.admin.deleteUser(id);
    throw added.error;
  }
  return { userId: id };
}

export async function resetPin(db: Db, userId: string, pin: string) {
  unwrap(await db.rpc("reset_staff_pin", { p_user: userId, p_pin: pin }));
  return { userId };
}

export async function removePinStaff(db: Db, userId: string) {
  unwrap(await db.rpc("remove_pin_staff", { p_user: userId }));
  return { userId };
}

// --- Device side (no one signed in; the device cookie is the credential) ---

const NOT_REGISTERED = "เครื่องนี้ยังไม่ได้ลงทะเบียนกับสาขา ให้ผู้จัดการลงทะเบียนก่อน";

/** Who can sign in on this device, or null when it isn't registered. */
export async function getDeviceStaff(): Promise<DeviceStaff | null> {
  const key = await readDeviceKey();
  if (!key) return null;
  const admin = createAdminClient();
  const res = await admin.rpc("pos_device_staff", { p_device: key.deviceId, p_secret_hash: key.secretHash });
  if (res.error) return null;
  const data = res.data as unknown as Omit<DeviceStaff, "staff"> & {
    staff: Array<{ userId: string; name: string; roleName: string; avatarPath: string | null }>;
  };
  const urls = await avatarUrls(admin, data.staff.map((s) => s.avatarPath));
  return {
    deviceName: data.deviceName,
    branchName: data.branchName,
    staff: data.staff.map(({ avatarPath, ...s }) => ({ ...s, avatarUrl: avatarPath ? (urls.get(avatarPath) ?? null) : null })),
  };
}

/** Check a PIN on a registered device. Wrong ones count toward a 5-minute lockout. */
export async function checkPin(body: PinLoginBody) {
  const key = await readDeviceKey();
  if (!key) throw ApiError.forbidden(NOT_REGISTERED);
  const check = unwrap(
    await createAdminClient().rpc("pos_pin_check", { p_device: key.deviceId, p_secret_hash: key.secretHash, p_user: body.userId, p_pin: body.pin }),
  ) as { ok: boolean; attemptsLeft?: number; email?: string; tenantId?: string; branchId?: string };
  if (!check.ok || !check.email) {
    const left = check.attemptsLeft ?? 0;
    throw new ApiError(401, "unauthenticated", left > 0 ? `PIN ไม่ถูกต้อง (ลองได้อีก ${left} ครั้ง)` : "PIN ไม่ถูกต้อง ล็อก 5 นาที");
  }
  return { email: check.email, tenantId: check.tenantId, branchId: check.branchId };
}

/**
 * Check the PIN, then open a normal session for that account on this browser
 * (RLS applies as for any other sign-in).
 */
export async function pinLogin(db: Db, body: PinLoginBody) {
  const { email, tenantId, branchId } = await checkPin(body);
  const link = await createAdminClient().auth.admin.generateLink({ type: "magiclink", email });
  if (link.error) throw link.error;
  const { error } = await db.auth.verifyOtp({ type: "magiclink", token_hash: link.data.properties.hashed_token });
  if (error) throw error;
  // A shared device: signed in for the day only, whatever the role.
  await beginSession(db, "shift");
  return { next: `/t/${tenantId}/b/${branchId}` }; // sends staff on to their own screen
}
