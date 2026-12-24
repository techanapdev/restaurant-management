import "server-only";
import type { McpServer } from "@modelcontextprotocol/server";
import { findShopIdea, layOutTables, OPENING_CHECKLIST, SHOP_IDEAS } from "@rm/restaurant";
import type { Scope } from "@rm/platform/oauth";
import { z } from "zod";
import { ApiError } from "@/lib/api/errors";
import { Id } from "@/lib/schemas";
import { SITE } from "@/lib/site";
import type { AiChange } from "../schema";
import { answer } from "./mcp-answer";
import { toldChange } from "./mcp-changes";
import { openRpc } from "./open-api-service";

/*
 * Starting a shop from one sentence: ideas to begin from, what the shop has already, and one proposal
 * with kitchen, dishes, choices and tables that the owner approves as a whole on our page.
 */

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const Price = z.number().min(0).max(1_000_000).multipleOf(0.01);
const Name = (max: number) => z.string().trim().min(1).max(max);
const StationKey = z.string().regex(/^[a-z][a-z0-9_-]{0,19}$/, "a-z, 0-9, _ and -, at most 20");

interface Setup { branches: Array<{ id: string; name: string; tables: string[] }>; without_photo: number }

export function registerSetupTools(server: McpServer, hash: string, shop: { id: string; scopes: readonly Scope[] }) {
  server.registerTool("setup_status", {
    title: "ร้านตั้งถึงไหนแล้ว", annotations: READ_ONLY, inputSchema: z.object({}),
    description: "What the shop has: dishes, dishes without a photo, categories, choices, and per branch the kitchen stations, rooms and tables. Look here before proposing a setup. Photos are added by the owner at photos_at: many at once, matched by file name.",
  }, () => answer(async () => ({ ...(await openRpc<Setup>("api_setup", { p_hash: hash })), photos_at: `${SITE.url}/t/${shop.id}/menu` })));

  server.registerTool("shop_ideas", {
    title: "แนวทางเปิดร้าน", annotations: READ_ONLY,
    inputSchema: z.object({ kind: z.string().max(100).optional().describe("What the owner wants to open, in their words, such as ร้านกะเพรา") }),
    description: "Starting points for a new food shop in Thailand: menu with prices, kitchen stations, choices, tips, and what to arrange with the authorities. Prices are ordinary ones to begin from, not market data: advise checking neighbours and ingredient costs. If the kind is not here, use the closest as a pattern and build your own.",
  }, ({ kind }) => answer(async () => {
    const idea = kind ? findShopIdea(kind) : null;
    return { ...(idea ? { idea } : { kinds: SHOP_IDEAS.map(({ key, name, why }) => ({ key, name, why })) }), checklist: OPENING_CHECKLIST, checklist_note: "ให้ตรวจกับเขตหรือเทศบาลอีกครั้ง ไม่ใช่คำแนะนำทางกฎหมาย" };
  }));

  if (!shop.scopes.includes("setup.write")) return;
  server.registerTool("propose_shop_setup", {
    title: "เสนอตั้งร้าน", annotations: { ...READ_ONLY, readOnlyHint: false, idempotentHint: false },
    description: [
      "Prepare a shop, or the missing parts of one, at one branch: stations, dishes, choices and a room with tables laid out for you. Changes nothing; the owner approves it as a whole at approve_at and can undo it for 7 days.",
      "First ask what you need: kind of food, number of seats or size of the room, who cooks where, price level. Then show the list and ask before proposing.",
    ].join(" "),
    inputSchema: z.object({
      branch_id: Id,
      stations: z.array(z.object({ key: StationKey, name: Name(40) })).max(10).optional().describe("Where food is made; each gets its own kitchen screen"),
      dishes: z.array(z.object({
        name: Name(120), category: Name(60), price: Price, station_key: StationKey.optional(), description: z.string().trim().max(300).optional(),
        takeaway_price: Price.optional(), delivery_price: Price.optional(),
      })).max(150).optional(),
      options: z.array(z.object({
        name: Name(60), min: z.number().int().min(0).max(10), max: z.number().int().min(1).max(20),
        options: z.array(z.object({ name: Name(60), price: z.number().min(0).max(100_000).multipleOf(0.01).describe("Added to the dish") })).min(1).max(30),
        dishes: z.array(Name(120)).min(1).max(150).describe("Names of dishes, new or on the menu"),
      }).refine((o) => o.min <= o.max && o.max <= o.options.length, "min at most max, max at most the number of options")).max(20).optional(),
      room: z.object({
        name: Name(60).default("ในร้าน"), tables: z.array(z.object({ count: z.number().int().min(1).max(100), seats: z.number().int().min(1).max(20), shape: z.enum(["rect", "round", "booth"]).default("rect") })).min(1).max(20),
        width_m: z.number().min(2).max(100).optional().describe("Leave out both sizes to have one worked out"), length_m: z.number().min(2).max(100).optional(),
        kitchen: z.boolean().default(false).describe("Draw a kitchen along the back wall"), cashier: z.boolean().default(true),
      }).optional(),
    }).refine((s) => (s.stations?.length ?? 0) + (s.dishes?.length ?? 0) + (s.options?.length ?? 0) > 0 || s.room, "Nothing to set up"),
  }, ({ branch_id, room, ...rest }) => answer(async () => {
    let plan: object | undefined;
    if (room) {
      const has = await openRpc<Setup>("api_setup", { p_hash: hash });
      const laid = layOutTables(room.tables, {
        width: room.width_m && Math.round(room.width_m * 100), height: room.length_m && Math.round(room.length_m * 100),
        kitchen: room.kitchen, cashier: room.cashier, labels: has.branches.find((b) => b.id === branch_id)?.tables,
      });
      if (!("tables" in laid)) throw new ApiError(422, "rule_violation", `ห้องขนาดนี้วางได้ ${laid.fits} จาก ${laid.of} โต๊ะ โดยเหลือทางเดิน ลดโต๊ะหรือแบ่งเป็นสองพื้นที่`);
      plan = { name: room.name, ...laid };
    }
    return toldChange(shop.id, await openRpc<AiChange>("propose_shop_setup", { p_hash: hash, p_branch: branch_id, p_input: { ...rest, ...(plan && { room: plan }) } }));
  }));
}
