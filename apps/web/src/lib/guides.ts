import type { Guide, GuideScreen } from "@rm/platform/guides";

/**
 * Where each guide screen lives, so the help center, the search bar and the tour tips link to the same
 * places. A link with `?tour=<guide id>` opens the screen with that guide's tips running.
 */
export const TOUR_PARAM = "tour";

export interface ShopPlace {
  tenantId: string;
  /** Screens of one branch need it; shop-wide ones (the menu) don't. */
  branchId?: string;
}

/** The screen's address, or null when it needs more than a shop and branch (a table's checkout). */
export function screenHref(screen: GuideScreen, { tenantId, branchId }: ShopPlace): string | null {
  if (screen === "menu-items") return `/t/${tenantId}/menu/items`;
  if (!branchId || screen === "checkout") return null;
  return `/t/${tenantId}/b/${branchId}/${screen}`;
}

/** A link that opens the guide's first reachable screen with its tips running. */
export function guideStartHref(guide: Guide, place: ShopPlace): string | null {
  for (const step of guide.steps) {
    const href = screenHref(step.screen, place);
    if (href) return `${href}?${TOUR_PARAM}=${encodeURIComponent(guide.id)}`;
  }
  return null;
}
