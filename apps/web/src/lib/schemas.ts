import { z } from "zod";

/** Any UUID-shaped id (seed data uses non-RFC test ids, so not z.uuid()). */
export const Id = z.guid();
export const BranchParams = z.object({ branchId: Id });
export const TenantParams = z.object({ tenantId: Id });
