import type { AdminSection } from "./roles";

/**
 * The backoffice bar's categories (`DECISIONS.md`, «The backoffice's menu in four categories»; the owner, 2026-12-30: «vreau sa fac categorii, CMS, legal, etc, sunt prea multe tabs si
 * nu ma inteleg nimic»): the categories on a first row, the open one's sections as the tabs under it. A section's category is
 * where it stands and nothing else — who may open it is `visibleAdminSections`.
 */
export const ADMIN_GROUPS = ["events", "cms", "legal", "club"] as const;
export type AdminGroup = (typeof ADMIN_GROUPS)[number];

export const ADMIN_GROUP_OF: Record<AdminSection, AdminGroup> = {
  events: "events",
  registrations: "events",
  volunteers: "events",
  checkin: "events",
  pages: "cms",
  gallery: "cms",
  newsletter: "cms",
  shop: "cms",
  seo: "cms",
  prKit: "cms",
  legal: "legal",
  declarations: "legal",
  staff: "club",
  tasks: "club",
  settings: "club",
  guide: "club",
};

/** Up to this many sections stay one plain row: a volunteer's desk and guide need no category to be found in. */
export const UNGROUPED_MAX = 6;

/** The bar cut into its categories, in their order, the empty ones left out; null while one row is enough. */
export function groupTabs<T extends { section: AdminSection }>(items: readonly T[]): { group: AdminGroup; items: T[] }[] | null {
  if (items.length <= UNGROUPED_MAX) return null;
  return ADMIN_GROUPS.map((group) => ({ group, items: items.filter((item) => ADMIN_GROUP_OF[item.section] === group) })).filter((entry) => entry.items.length > 0);
}
