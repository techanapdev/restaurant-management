import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { MenuButton } from "@rm/platform/line";
import { resolveTheme } from "@rm/platform/tenancy";
import { ApiError } from "@/lib/api/errors";
import { rows, unwrap } from "@/lib/api/route";
import type { TierBody, TiersPage } from "../schema";

type Db = SupabaseClient<Database>;

/* A shop's member levels, written through RLS (promo.manage, brand level). Who is at which is worked out by the database. */

export async function getTiersPage(db: Db, tenantId: string): Promise<TiersPage> {
  const [tiers, menus, line, tenant] = await Promise.all([
    db.from("member_tiers").select("id, name, min_spend, points_multiplier, perks, birthday_promotion_id").eq("tenant_id", tenantId).order("min_spend").then(rows),
    db.from("line_menus").select("id, tier_id, image_path, buttons").eq("tenant_id", tenantId).then(rows),
    db.from("line_settings").select("liff_id, token_set_at").eq("tenant_id", tenantId).maybeSingle(),
    db.from("tenants").select("name, theme, cover_path").eq("id", tenantId).maybeSingle(),
  ]);
  const l = unwrap(line);
  const t = unwrap(tenant);
  if (!t) throw ApiError.notFound("ไม่พบร้าน");
  const theme = resolveTheme(t.theme);
  return {
    tiers: tiers.map((x) => ({
      id: x.id, name: x.name, minSpend: Number(x.min_spend), multiplier: Number(x.points_multiplier), perks: x.perks, birthdayPromotionId: x.birthday_promotion_id,
    })),
    menus: menus.map((m) => ({ id: m.id, tierId: m.tier_id, imagePath: m.image_path, buttons: m.buttons as MenuButton[] })),
    lineReady: Boolean(l?.liff_id && l.token_set_at),
    shop: { name: t.name, coverPath: t.cover_path, color: theme.primary, onColor: theme.primaryForeground },
  };
}

const columns = (b: TierBody) => ({
  name: b.name, min_spend: b.minSpend, points_multiplier: b.multiplier, perks: b.perks || null, birthday_promotion_id: b.birthdayPromotionId,
});
const rule = (message: string) => new ApiError(422, "rule_violation", message);
const TAKEN = "มีระดับที่ใช้ชื่อหรือยอดนี้แล้ว";

export async function createTier(db: Db, tenantId: string, body: TierBody) {
  const { data, error } = await db.from("member_tiers").insert({ tenant_id: tenantId, ...columns(body) }).select("id").single();
  if (error?.code === "23505") throw rule(TAKEN);
  return unwrap({ data, error });
}

export async function updateTier(db: Db, tierId: string, body: TierBody) {
  const { data, error } = await db.from("member_tiers").update(columns(body)).eq("id", tierId).select("id").maybeSingle();
  if (error?.code === "23505") throw rule(TAKEN);
  const row = unwrap({ data, error });
  if (!row) throw ApiError.notFound("ไม่พบระดับนี้");
  return row;
}

/** Refused while a promotion or a LINE menu is for this level: dropping it would open the offer to everyone. */
export async function deleteTier(db: Db, tierId: string) {
  const { data, error } = await db.from("member_tiers").delete().eq("id", tierId).select("id").maybeSingle();
  if (error?.code === "23503") throw rule("ยังมีโปรโมชันหรือเมนู LINE ของระดับนี้ เปลี่ยนหรือลบก่อน แล้วค่อยลบระดับ");
  const row = unwrap({ data, error });
  if (!row) throw ApiError.notFound("ไม่พบระดับนี้");
  return row;
}
