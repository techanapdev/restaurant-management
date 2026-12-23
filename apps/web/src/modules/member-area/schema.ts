import { z } from "zod";
import type { PostKind } from "@rm/platform/line";
import { Id } from "@/lib/schemas";

export const TenantParams = z.object({ tenantId: Id });
export const RewardParams = z.object({ rewardId: Id });
export const PostParams = z.object({ postId: Id });

const Points = z.number().int().min(1, "อย่างน้อย 1 แต้ม").max(1_000_000);
const Stock = z.number().int().min(0).max(1_000_000).nullable();
export const NewRewardBody = z.object({ promotionId: Id, points: Points, stock: Stock, active: z.boolean() });
export const RewardBody = NewRewardBody.omit({ promotionId: true });
export type NewRewardBody = z.infer<typeof NewRewardBody>;
export type RewardBody = z.infer<typeof RewardBody>;

export const PostBody = z.object({
  kind: z.enum(["news", "menu", "perk"]),
  title: z.string().trim().min(1, "ใส่หัวข้อ").max(80),
  body: z.string().trim().max(500).nullable(),
  /** The dish of a "menu" post: its photo and price are shown. */
  menuItemId: Id.nullable(),
  endsAt: z.iso.datetime({ offset: true }).nullable(),
  active: z.boolean(),
}).transform((p) => ({ ...p, menuItemId: p.kind === "menu" ? p.menuItemId : null }));
export type PostBody = z.input<typeof PostBody>;
export const SendBody = z.object({ retryFailed: z.boolean().default(false) });

export interface Reward extends RewardBody { id: string; promotionId: string; redeemed: number }
export interface MemberPost {
  id: string; kind: PostKind; title: string; body: string | null; menuItemId: string | null;
  endsAt: string | null; active: boolean; createdAt: string;
}
export interface MemberAreaPage { rewards: Reward[]; posts: MemberPost[]; menuItems: Array<{ id: string; name: string }> }
