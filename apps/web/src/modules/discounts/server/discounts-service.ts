import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { rows, unwrap } from "@/lib/api/route";
import type { DiscountSettings, LoyaltyBody, PresetBody } from "../schema";

type Db = SupabaseClient<Database>;

/*
 * Brand settings written straight through RLS: presets need promo.manage,
 * the points program member.manage (both at brand level). Applying them to
 * bills goes through database functions (checkout).
 */

export async function getDiscountSettings(
  db: Db, tenantId: string, can: { presets: boolean; loyalty: boolean },
): Promise<DiscountSettings> {
  const [presets, program] = await Promise.all([
    db.from("discount_presets").select("id, name, kind, value, active, sort").eq("tenant_id", tenantId)
      .order("sort").order("name").then(rows),
    db.from("loyalty_programs").select("enabled, baht_per_point, point_value, min_redeem").eq("tenant_id", tenantId).maybeSingle(),
  ]);
  const p = unwrap(program);
  return {
    presets: presets.map((x) => ({ ...x, kind: x.kind as "percent" | "amount", value: Number(x.value) })),
    loyalty: p ? { enabled: p.enabled, bahtPerPoint: Number(p.baht_per_point), pointValue: Number(p.point_value), minRedeem: p.min_redeem } : null,
    canEditPresets: can.presets,
    canEditLoyalty: can.loyalty,
  };
}

export async function createPreset(db: Db, tenantId: string, body: PresetBody) {
  const row = unwrap(await db.from("discount_presets").insert({ tenant_id: tenantId, ...body }).select("id").single());
  if (!row) throw new ApiError(403, "forbidden", "ไม่มีสิทธิ์ตั้งส่วนลด");
  return row;
}

export async function updatePreset(db: Db, presetId: string, body: PresetBody) {
  const row = unwrap(await db.from("discount_presets").update(body).eq("id", presetId).select("id").maybeSingle());
  if (!row) throw ApiError.notFound("ไม่พบส่วนลดนี้");
  return row;
}

/** Bills that used it keep their discount amount. */
export async function deletePreset(db: Db, presetId: string) {
  const row = unwrap(await db.from("discount_presets").delete().eq("id", presetId).select("id").maybeSingle());
  if (!row) throw ApiError.notFound("ไม่พบส่วนลดนี้");
  return row;
}

export async function saveLoyalty(db: Db, tenantId: string, body: LoyaltyBody) {
  unwrap(await db.from("loyalty_programs").upsert({
    tenant_id: tenantId, enabled: body.enabled, baht_per_point: body.bahtPerPoint, point_value: body.pointValue,
    min_redeem: body.minRedeem, updated_at: new Date().toISOString(),
  }));
  return { tenantId };
}
