import { api } from "@/lib/api/client";
import type { BrandPicture } from "./schema";

export const savePicture = (tenantId: string, picture: BrandPicture, path: string | null) =>
  api<{ tenantId: string }>(`/tenants/${tenantId}/${picture}`, { method: "PUT", body: { path } });
