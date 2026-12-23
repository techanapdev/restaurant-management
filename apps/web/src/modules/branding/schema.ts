import { z } from "zod";
import { Id } from "@/lib/schemas";

export const TenantParams = z.object({ tenantId: Id });
/** A picture already uploaded to Storage; null removes it. */
export const PictureBody = z.object({ path: z.string().max(200).nullable() });

export type BrandPicture = "logo" | "cover";
export interface Branding { logoPath: string | null; coverPath: string | null }
