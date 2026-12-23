import { route } from "@/lib/api/route";
import { ShopDraftBody } from "@/modules/access/schema";
import { saveShopDraft } from "@/modules/access/server/setup-service";
import { RequestParams } from "@/modules/requests/schema";

/** PUT /api/v1/requests/:requestId/draft — keep what the setup team has filled in so far. Creates and sends nothing. */
export const PUT = route({ params: RequestParams, body: ShopDraftBody }, ({ supabase, params, body }) =>
  saveShopDraft(supabase, params.requestId, body),
);
