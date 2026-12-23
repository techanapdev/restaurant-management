import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RICH_MENU, richMenuBody } from "@rm/platform/line";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import { removePublicImage } from "@/lib/images/storage";
import { createRichMenu, deleteRichMenu, setDefaultRichMenu } from "@/lib/line/api";
import { syncMenus } from "@/lib/line/menus";
import { createAdminClient } from "@/lib/supabase/admin";
import type { MenuBody, MenuSync } from "../schema";

type Db = SupabaseClient<Database>;
type Admin = ReturnType<typeof createAdminClient>;

/*
 * Rich menus in the shop's own LINE. Each change first proves, as the signed-in user, that they manage this
 * shop's promotions; only then is the token read (service role).
 */

async function manager(db: Db, tenantId: string): Promise<{ admin: Admin; token: string | null }> {
  if (!unwrap(await db.rpc("can_manage_promotions", { p_tenant: tenantId }))) throw ApiError.forbidden();
  const admin = createAdminClient();
  return { admin, token: unwrap(await admin.rpc("line_message_token", { p_tenant: tenantId })) };
}

/** Make or replace the menu of a level (or everyone's). LINE menus cannot be edited, so a new one takes over and the old goes. */
export async function saveMenu(db: Db, tenantId: string, body: MenuBody) {
  const { token } = await manager(db, tenantId);
  if (!new RegExp(`^${tenantId}/line-menu/[A-Za-z0-9_-]{1,70}\\.jpg$`).test(body.imagePath)) throw new ApiError(422, "rule_violation", "รูปเมนูไม่ถูกต้อง");
  const [line, tier, picture] = await Promise.all([
    db.from("line_settings").select("liff_id").eq("tenant_id", tenantId).maybeSingle(),
    body.tierId ? db.from("member_tiers").select("name").eq("tenant_id", tenantId).eq("id", body.tierId).maybeSingle() : null,
    db.storage.from("menu-images").download(body.imagePath),
  ]);
  const liffId = unwrap(line)?.liff_id;
  if (!token || !liffId) throw new ApiError(422, "rule_violation", "เชื่อม LINE ให้ครบทั้ง LIFF และ Messaging API ก่อนทำเมนู");
  const name = tier ? unwrap(tier)?.name : "ทุกคน";
  if (!name) throw ApiError.notFound("ไม่พบระดับนี้");
  if (!picture.data || picture.data.size > RICH_MENU.maxBytes) throw new ApiError(422, "rule_violation", "รูปเมนูไม่ถูกต้อง");

  const mine = db.from("line_menus").select("rich_menu_id, image_path").eq("tenant_id", tenantId);
  const old = unwrap(await (body.tierId ? mine.eq("tier_id", body.tierId) : mine.is("tier_id", null)).maybeSingle());
  const id = await createRichMenu(token, richMenuBody(liffId, name, body.buttons), picture.data);
  try {
    if (!body.tierId && !(await setDefaultRichMenu(token, id))) throw new ApiError(502, "unavailable", "LINE ไม่รับเมนูนี้ ลองอีกครั้ง");
    const row = unwrap(await db.from("line_menus").upsert(
      { tenant_id: tenantId, tier_id: body.tierId, rich_menu_id: id, image_path: body.imagePath, buttons: body.buttons, updated_at: new Date().toISOString() },
      { onConflict: "tenant_id,tier_id" }).select("id").single());
    if (!row) throw ApiError.forbidden();
    if (old) await Promise.all([dropOld(token, old.rich_menu_id), old.image_path !== body.imagePath && removePublicImage(db, old.image_path, "line_menu_cleanup_failed")]);
    return row;
  } catch (err) {
    await deleteRichMenu(token, id);
    if (old && !body.tierId) await setDefaultRichMenu(token, old.rich_menu_id);
    throw err;
  }
}

async function dropOld(token: string, id: string) {
  if (!(await deleteRichMenu(token, id))) console.error(JSON.stringify({ level: "warn", event: "line_menu_delete_failed" }));
}

/** Take a menu away; members get the shop's usual one at the next sync. */
export async function deleteMenu(db: Db, menuId: string) {
  const menu = unwrap(await db.from("line_menus").select("id, tenant_id, tier_id, rich_menu_id, image_path").eq("id", menuId).maybeSingle());
  if (!menu) throw ApiError.notFound("ไม่พบเมนูนี้");
  const { token } = await manager(db, menu.tenant_id);
  // Without a token there is nothing we can ask LINE; the row still goes.
  if (token) {
    const gone = (menu.tier_id !== null || (await setDefaultRichMenu(token, null))) && (await deleteRichMenu(token, menu.rich_menu_id));
    if (!gone) throw new ApiError(502, "unavailable", "ลบเมนูใน LINE ไม่สำเร็จ ลองอีกครั้ง");
  }
  unwrap(await db.from("line_menus").delete().eq("id", menu.id));
  await removePublicImage(db, menu.image_path, "line_menu_cleanup_failed");
  return { id: menu.id };
}

/** One round of giving members the menu of their level. */
export async function runSync(db: Db, tenantId: string): Promise<MenuSync> {
  const { admin } = await manager(db, tenantId);
  return syncMenus(admin, tenantId);
}
