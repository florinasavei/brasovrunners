import { describe, expect, it, vi } from "vitest";
import { createTranslator } from "next-intl";
import ro from "../../../messages/ro.json";
import type { StaffRole } from "@/modules/staff-identity/domain/roles";

const state = vi.hoisted(() => ({ role: "ADMIN" as string, asked: [] as unknown[] }));

vi.mock("@/modules/staff-identity/session", () => ({ requireStaff: async () => ({ id: "staff-1", role: state.role }) }));
vi.mock("next-intl/server", () => ({
  getTranslations: async ({ namespace }: { namespace: string }) => createTranslator({ locale: "ro", messages: ro, namespace: namespace as "Admin" }),
}));
vi.mock("@/modules/seo/search-console", () => ({
  readSeoView: async (_env: unknown, query: unknown) => {
    state.asked.push(query);
    return { ok: true, value: { property: "sc-domain:club.example.org", current: {}, previous: {}, countries: [], rows: [{ key: "alergare", clicks: 4, impressions: 80, ctr: 0.05, position: 3.2, previousClicks: 2 }] } };
  },
}));

const { GET } = await import("@/app/api/admin/seo/export/route");

describe("BR-REQ-060-01 «SEO»'s CSV: the page's gate, asked again", () => {
  for (const role of ["MEMBER", "CONTRIBUTOR", "COPYWRITER", "DEV"] as StaffRole[]) {
    it(`refuses ${role} whatever the link, and asks Google nothing`, async () => {
      state.role = role;
      state.asked = [];
      const answer = await GET(new Request("http://localhost/api/admin/seo/export?by=page"));
      expect(answer.status).toBe(403);
      expect(state.asked).toEqual([]);
    });
  }

  for (const role of ["MODERATOR", "ADMIN", "SUPERADMIN"] as StaffRole[]) {
    it(`hands ${role} the breakdown the address asks for`, async () => {
      state.role = role;
      state.asked = [];
      const answer = await GET(new Request("http://localhost/api/admin/seo/export?by=query&q=alerg&lang=ro"));
      expect(answer.status).toBe(200);
      expect(answer.headers.get("content-type")).toContain("text/csv");
      expect(answer.headers.get("content-disposition")).toContain("seo-cautari-");
      expect(state.asked).toMatchObject([{ by: "query", query: { op: "contains", text: "alerg" } }]);
      const text = await answer.text();
      expect(text).toContain(`${ro.Admin.seo.by.query},${ro.Admin.seo.columns.clicks}`);
      expect(text).toContain("alergare,4,80,5.00,3.20,2");
    });
  }
});
