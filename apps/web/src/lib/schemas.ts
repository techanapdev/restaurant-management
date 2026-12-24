import { z } from "zod";

/** Any UUID-shaped id (seed data uses non-RFC test ids, so not z.uuid()). */
export const Id = z.guid();
export const BranchParams = z.object({ branchId: Id });
export const TenantParams = z.object({ tenantId: Id });
/** A Thai phone number, without the spaces and dashes people type. */
export const Phone = z.string().trim().transform((s) => s.replace(/[\s()-]/g, "")).pipe(z.string().regex(/^(0|\+66)[0-9]{8,9}$/, "เบอร์โทรไม่ถูกต้อง"));
