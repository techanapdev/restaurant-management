import { route } from "@/lib/api/route";
import { ModifierGroupBody, ModifierGroupParams } from "@/modules/menu/schema";
import { archiveModifierGroup, updateModifierGroup } from "@/modules/menu/server/modifier-service";

/** PUT /api/v1/modifier-groups/:groupId — save the whole group (options left out are switched off). */
export const PUT = route({ params: ModifierGroupParams, body: ModifierGroupBody }, ({ supabase, params, body }) =>
  updateModifierGroup(supabase, params.groupId, body),
);

/** DELETE /api/v1/modifier-groups/:groupId — stop offering it (old orders keep their snapshot). */
export const DELETE = route({ params: ModifierGroupParams }, ({ supabase, params }) => archiveModifierGroup(supabase, params.groupId));
