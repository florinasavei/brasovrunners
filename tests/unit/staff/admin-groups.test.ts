import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ADMIN_GROUP_OF, groupTabs } from "@/modules/staff-identity/domain/admin-groups";
import { ADMIN_SECTIONS, visibleAdminSections } from "@/modules/staff-identity/domain/roles";

let pathname = "/ro/admin/pages/contact";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));
const { default: AdminTabs } = await import("@/modules/staff-identity/ui/AdminTabs");

const itemsOf = (role: "SUPERADMIN" | "CONTRIBUTOR") =>
  visibleAdminSections({ role, permissions: new Set() }).map((section) => ({ section, label: section, href: section === "events" ? "/ro/admin" : `/ro/admin/${section}`, ...(section === "registrations" ? { count: 12 } : {}) }));
const groups = { label: "Categorii", names: { events: "Evenimente", cms: "CMS", legal: "Legal", club: "Club" } };
const draw = (role: "SUPERADMIN" | "CONTRIBUTOR") => renderToStaticMarkup(createElement(AdminTabs, { items: itemsOf(role), groups })).replace(/<style\b[\s\S]*?<\/style>/g, "");
const tabsIn = (html: string) => [...html.matchAll(/<a[^>]*role="tab"[^>]*href="([^"]+)"|<a[^>]*href="([^"]+)"[^>]*role="tab"/g)].map((match) => (match[1] ?? match[2]).split("/").at(-1));

describe("BR-REQ-060-01 the backoffice's menu in categories", () => {
  it("puts every section a role may open in exactly one category, and leaves a short menu as one row", () => {
    const cut = groupTabs(itemsOf("SUPERADMIN"));
    expect(cut?.map((entry) => entry.group)).toEqual(["events", "cms", "legal", "club"]);
    expect(cut?.flatMap((entry) => entry.items.map((item) => item.section)).sort()).toEqual([...ADMIN_SECTIONS].sort());
    expect(Object.keys(ADMIN_GROUP_OF).sort()).toEqual([...ADMIN_SECTIONS].sort());
    expect(groupTabs(itemsOf("CONTRIBUTOR"))).toBeNull();
  });

  it("draws the open category's tabs alone, the category marked, the sign-ups' figure on «Evenimente»", () => {
    pathname = "/ro/admin/pages/contact";
    const html = draw("SUPERADMIN");
    expect(tabsIn(html)).toEqual(["gallery", "pages", "newsletter", "shop", "seo", "prKit"]);
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-current="true"[^>]*>(?:(?!<\/a>).)*CMS/);
    expect(html).toContain(">12<");
    // Tabs, never pill buttons (§360), each with its glyph.
    const row = html.match(/<nav[^>]*data-testid="admin-groups"[\s\S]*?<\/nav>/)![0];
    expect(row).not.toMatch(/MuiButton|<button/);
    expect(row.match(/<svg/g)).toHaveLength(4);
    pathname = "/ro/admin/legal";
    expect(tabsIn(draw("SUPERADMIN"))).toEqual(["declarations", "legal"]);
  });

  it("draws no category for a volunteer", () => {
    pathname = "/ro/admin/checkin";
    expect(draw("CONTRIBUTOR")).not.toContain("admin-groups");
  });
});
