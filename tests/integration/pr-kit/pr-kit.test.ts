import { readFileSync } from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { auditLogs } from "@/db/schema/audit-logs";
import { prKitLogoFiles } from "@/db/schema/pr-kit-logo-files";
import { staffUsers } from "@/db/schema/staff-users";
import { LOGO_FORMATS, logoFileName, logoFiles, logoVariants, posterFileName, STICKER_SHEET_KEYS, stickerFileName } from "@/modules/pr-kit/domain/kit";
import type { StaffRole } from "@/modules/staff-identity/domain/roles";
import type { AdminTab } from "@/modules/staff-identity/ui/AdminTabs";
import { CLUB_HASHTAGS, CLUB_SLUG } from "@/theme/brand";
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";
import { createTestDatabase, resetTables, type TestDatabase } from "../../helpers/db";
import { SYNTHETIC_BLUE, SYNTHETIC_PNG, syntheticLogoFiles, syntheticSvg, zipOf } from "../../helpers/pr-kit-archive";

/**
 * BR-REQ-060-01, §1015 — «PR Kit» (the owner, 2026-11-20: «also put them in the backoffice website and call it "PR Kit" so we
 * can download it at any time»), through the real page, the real shell and the real routes — since §1097 the Organizer's and
 * the Administrators' alone (the owner, 2026-12-09: «Volunteers should not be able to see the PR kit, just the admins and
 * organizers»), with the private logo an Administrator uploads:
 *
 * - «PR Kit» stands in the top bar of the Organizer and the Administrators just before «Ghid», wearing its glyph; the
 *   «Voluntar», the «Redactor» and «Tehnic» have no such tab, no page and no file;
 * - the page lists the kit for the Organizer and for an Administrator alike: six logo tiles with an SVG, a PNG and a PDF each,
 *   the six sticker sheets, the YouTube poster — or, with no `CLUB_YOUTUBE_URL`, the one line saying where it is set — and
 *   the club's colour as hex and RGB; a club member (no staff role) is not found;
 * - every route refuses on the server: no session is `UNAUTHENTICATED` (401), a role that may not or a colleague who owes the
 *   team's undertaking (§1006) `FORBIDDEN` (403) — never a hidden button alone;
 * - every file is an attachment named from the club's slug, `private, no-store`; each PDF is a pdfkit file of one page; the
 *   SVGs and PNGs are the kit's committed files byte for byte; the code stickers print the site's address from
 *   `APP_BASE_URL` without its scheme; the poster's words are the catalogue's in the asked language, and there is no poster
 *   while the club's YouTube address is not set;
 * - an Administrator uploads the designer's archive (never the Organizer): kept whole in the database, its tiles lead the page as
 *   «Logo V2» through the signed-in route, the public logo folds below as «Logo V1 — învechit», and the stickers and the poster
 *   draw it. A made-up archive (`tests/helpers/pr-kit-archive.ts`), never the club's own logo.
 */
const state = vi.hoisted(() => ({
  db: undefined as unknown,
  actor: undefined as unknown,
  refusal: null as null | "UNAUTHENTICATED" | "FORBIDDEN",
  youtube: undefined as string | undefined,
  /** The request's language, as `setRequestLocale` leaves it for a page's `getTranslations("Admin")`. */
  locale: "ro" as "ro" | "en",
}));

vi.mock("@/db/client", () => ({ getDb: () => state.db }));
vi.mock("next-intl/server", async () => {
  const { intlServerMock } = await import("../../helpers/intl-server");
  return {
    ...intlServerMock,
    setRequestLocale: (locale: "ro" | "en") => {
      state.locale = locale;
    },
    getTranslations: (arg: string | { locale?: string; namespace: string }) =>
      intlServerMock.getTranslations(typeof arg === "string" ? { locale: state.locale, namespace: arg } : arg),
  };
});
vi.mock("@/i18n/navigation", () => ({
  getPathname: ({ locale, href }: { locale: string; href: string | { pathname: string } }) => `/${locale}${typeof href === "string" ? href : href.pathname}`,
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/ro/admin/pr-kit",
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock("@/modules/staff-identity/session", async () => {
  const { DomainError: Refusal } = await import("@/shared/errors/domain-error");
  return {
    DEV_STAFF_COOKIE: "dev-staff",
    requireStaff: async () => {
      if (state.refusal) throw new Refusal(state.refusal, "refused by the test");
      if (!state.actor) throw new Refusal("UNAUTHENTICATED", "no staff session");
      return state.actor;
    },
  };
});
// The deployment's own values: this site's address, and the club's channel only when a test sets it.
vi.mock("@/shared/config/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/config/env")>();
  const env = new Proxy(actual.env, {
    get: (target, key) => (key === "CLUB_YOUTUBE_URL" ? state.youtube : key === "APP_BASE_URL" ? "https://club.example.org" : Reflect.get(target, key)),
  });
  return { ...actual, env };
});

const logoRoute = await import("@/app/api/admin/pr-kit/logo/[file]/route");
const stickersRoute = await import("@/app/api/admin/pr-kit/stickers/[sheet]/route");
const posterRoute = await import("@/app/api/admin/pr-kit/poster/route");
const uploadRoute = await import("@/app/api/admin/pr-kit/logo-archive/route");
const { default: PrKitPage } = await import("@/app/[locale]/admin/pr-kit/page");
const { default: BackofficeShell } = await import("@/modules/staff-identity/ui/BackofficeShell");
const { default: AdminTabs } = await import("@/modules/staff-identity/ui/AdminTabs");

const ROOT = path.resolve(__dirname, "../../..");
/** The roles that open «PR Kit» (§1097), and the backoffice roles that do not. */
const KIT_ROLES: StaffRole[] = ["MODERATOR", "ADMIN", "SUPERADMIN"];
const NOT_KIT_ROLES: StaffRole[] = ["CONTRIBUTOR", "COPYWRITER", "DEV"];
const CHANNEL = "https://www.youtube.com/@example-club";

let db: TestDatabase;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDatabase());
  state.db = db;
});
afterAll(async () => close());
beforeEach(async () => {
  await resetTables(db);
  state.actor = actor("MODERATOR");
  state.refusal = null;
  state.youtube = undefined;
  state.locale = "ro";
});

function actor(role: StaffRole) {
  return { id: "00000000-0000-4000-8000-000000000001", email: `${role.toLowerCase()}@example.test`, displayName: "Vlad", role, permissions: new Set<string>() };
}

const logo = (file: string) => logoRoute.GET(new Request(`http://localhost/api/admin/pr-kit/logo/${file}`), { params: Promise.resolve({ file }) });
const stickers = (sheet: string) => stickersRoute.GET(new Request(`http://localhost/api/admin/pr-kit/stickers/${sheet}`), { params: Promise.resolve({ sheet }) });
const poster = (locale = "ro") => posterRoute.GET(new Request(`http://localhost/api/admin/pr-kit/poster?locale=${locale}`));
const upload = (archive: Buffer | null) => {
  const form = new FormData();
  form.set("locale", "ro");
  if (archive) form.set("archive", new File([new Uint8Array(archive)], "logo.zip", { type: "application/zip" }));
  return uploadRoute.POST(new Request("http://localhost/api/admin/pr-kit/logo-archive", { method: "POST", body: form }));
};

/** A pdfkit file, read as far as a test needs: it starts as a PDF, and its pages are counted by their dictionaries. */
async function pdfOf(response: Response): Promise<{ pages: number; mediaBox: number[]; text: string }> {
  const bytes = Buffer.from(await response.arrayBuffer());
  const text = bytes.toString("latin1");
  expect(text.startsWith("%PDF-")).toBe(true);
  expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
  const mediaBox = (/\/MediaBox \[([^\]]+)\]/.exec(text)?.[1] ?? "").trim().split(/\s+/).map(Number);
  return { pages: text.match(/\/Type \/Page\b(?!s)/g)?.length ?? 0, mediaBox, text };
}

function expectDownload(response: Response, contentType: string, fileName: string) {
  expect(response.status).toBe(200);
  expect(response.headers.get("Content-Type")).toBe(contentType);
  expect(response.headers.get("Content-Disposition")).toBe(`attachment; filename="${fileName}"; filename*=UTF-8''${fileName}`);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(fileName.startsWith(`${CLUB_SLUG}-`)).toBe(true);
}

/** The words a render draws, caught on their way into pdfkit (it writes an embedded font's text as glyph ids). */
async function wordsDrawn(render: () => Promise<unknown>): Promise<string[]> {
  const words: string[] = [];
  const original = PDFDocument.prototype.text;
  const spy = vi.spyOn(PDFDocument.prototype, "text").mockImplementation(function (this: PDFKit.PDFDocument, ...args: unknown[]) {
    if (typeof args[0] === "string") words.push(args[0]);
    return (original as (...a: unknown[]) => PDFKit.PDFDocument).apply(this, args);
  });
  try {
    await render();
  } finally {
    spy.mockRestore();
  }
  return words;
}

type Props = Record<string, unknown> & { children?: ReactNode };

function elements(node: ReactNode, acc: ReactElement<Props>[] = []): ReactElement<Props>[] {
  if (Array.isArray(node)) {
    for (const child of node) elements(child as ReactNode, acc);
    return acc;
  }
  if (!isValidElement<Props>(node)) return acc;
  acc.push(node);
  elements(node.props.children, acc);
  return acc;
}

async function tabsFor(role: StaffRole): Promise<AdminTab[]> {
  const tree = await BackofficeShell({ locale: "ro", staffUser: { displayName: "Ana", email: "ana@example.test", role }, signOut: async () => {}, children: null });
  const bar = elements(tree).find((element) => element.type === AdminTabs);
  return bar ? (bar.props.items as AdminTab[]) : [];
}

async function pageHtml(locale: "ro" | "en" = "ro", search: { prKitError?: string } = {}): Promise<string> {
  const tree = await PrKitPage({ params: Promise.resolve({ locale }), searchParams: Promise.resolve(search) });
  return renderToStaticMarkup(tree).replace(/<style\b[\s\S]*?<\/style>/g, "");
}

describe("BR-REQ-060-01 §1015 «PR Kit» in the top bar, for the Organizer and the Administrators (§1097)", () => {
  for (const role of KIT_ROLES) {
    it(`${role}: «PR Kit» just before «Ghid», to /admin/pr-kit`, async () => {
      const tabs = await tabsFor(role);
      const sections = tabs.map((tab) => tab.section);
      expect(sections.slice(-2)).toEqual(["prKit", "guide"]);
      expect(tabs.find((tab) => tab.section === "prKit")).toMatchObject({ label: "PR Kit", href: "/ro/admin/pr-kit" });
    });
  }

  for (const role of NOT_KIT_ROLES) {
    it(`${role}: no «PR Kit» in the bar`, async () => {
      expect((await tabsFor(role)).map((tab) => tab.section)).not.toContain("prKit");
    });
  }

  it("a «Voluntar»'s bar is the desk and the guide; the Organizer's tab wears its glyph", async () => {
    expect((await tabsFor("CONTRIBUTOR")).map((tab) => tab.label)).toEqual([ro.Admin.nav.checkin, ro.Admin.nav.guide]);
    const tabs = await tabsFor("MODERATOR");
    const html = renderToStaticMarkup(createElement(AdminTabs, { items: tabs.filter((tab) => tab.section === "prKit") }));
    expect(html).toContain('href="/ro/admin/pr-kit"');
    expect(html).toContain('data-testid="StyleIcon"');
    expect(html).toContain("PR Kit");
  });

  it("a club member has no bar at all", async () => {
    expect(await tabsFor("MEMBER")).toEqual([]);
  });
});

describe("BR-REQ-060-01 §1015 the «PR Kit» page", () => {
  for (const role of ["MODERATOR", "ADMIN"] as const) {
    it(`${role}: lists the logo in two shapes and three inks, the six sheets, the poster and the colour`, async () => {
      state.actor = actor(role);
      state.youtube = CHANNEL;
      const html = await pageHtml();
      expect(html.match(/data-testid="pr-kit-logo-tile"/g)).toHaveLength(6);
      for (const { shape, ink } of logoVariants()) {
        expect(html).toContain(`src="/brand/kit/${logoFileName(shape, ink, "svg")}"`);
        for (const format of LOGO_FORMATS) expect(html).toContain(`href="/api/admin/pr-kit/logo/${logoFileName(shape, ink, format)}"`);
      }
      // §1046: the two white tiles carry the tick, unticked on arrival — transparent files, the picture on the checkerboard.
      expect(html.match(/data-testid="pr-kit-logo-ground"/g)).toHaveLength(2);
      expect(html.match(/data-ink="white" data-ground="none"/g)).toHaveLength(2);
      expect(html.match(/<label\b/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
      expect(html).toContain(ro.Admin.prKit.logo.onPrimary);
      expect(html).not.toContain("-on-primary");
      expect(html.match(/data-testid="pr-kit-sheet"/g)).toHaveLength(6);
      for (const sheet of STICKER_SHEET_KEYS) expect(html).toContain(`href="/api/admin/pr-kit/stickers/${sheet}"`);
      for (const words of Object.values(ro.Admin.prKit.stickers.sheet)) expect(html).toContain(words);
      expect(html).toContain(ro.Admin.prKit.stickers.codeTo.replace("{address}", "club.example.org"));
      expect(html).toContain('href="/api/admin/pr-kit/poster?locale=ro"');
      expect(html).toContain(ro.Admin.prKit.poster.codeTo.replace("{address}", "youtube.com/@example-club"));
      expect(html).not.toContain('data-testid="pr-kit-poster-unset"');
      expect(html).toContain("HEX #0000FF");
      expect(html).toContain("RGB 0, 0, 255");
      expect(html).toContain(ro.Admin.prKit.colours.paper);
      // Every download is a link a thumb can hit.
      const links = html.match(/<a\b[^>]*href="\/api\/admin\/pr-kit\/[^"]+"[^>]*>/g) ?? [];
      expect(links).toHaveLength(6 * 3 + 6 + 1);
    });
  }

  it("says where the club's YouTube address is set while it is not, and offers no poster", async () => {
    const html = await pageHtml();
    expect(html).toContain('data-testid="pr-kit-poster-unset"');
    expect(html).toContain(ro.Admin.prKit.poster.unset);
    expect(html).not.toContain("/api/admin/pr-kit/poster");
  });

  it("speaks English on the English page", async () => {
    state.youtube = CHANNEL;
    const html = await pageHtml("en");
    expect(html).toContain(en.Admin.prKit.logo.shape.mountains);
    expect(html).toContain('href="/api/admin/pr-kit/poster?locale=en"');
  });

  it("offers the upload to the Administrators alone, and no V1 fold while nothing is uploaded", async () => {
    const organizer = await pageHtml();
    expect(organizer).not.toContain('data-testid="pr-kit-logo-upload"');
    expect(organizer).not.toContain("/api/admin/pr-kit/logo-archive");
    state.actor = actor("ADMIN");
    const admin = await pageHtml();
    expect(admin).toContain('data-testid="pr-kit-logo-upload"');
    expect(admin).toContain('action="/api/admin/pr-kit/logo-archive"');
    expect(admin).toContain(ro.Admin.prKit.logo.upload.title);
    expect(admin).not.toContain('data-testid="pr-kit-logo-v1"');
  });

  it("says why an upload was refused, by the catalogue's words for its code — and nothing for a code it does not know", async () => {
    state.actor = actor("ADMIN");
    expect(await pageHtml("ro", { prKitError: "PR_KIT_ARCHIVE_INCOMPLETE" })).toContain(ro.Admin.errors.PR_KIT_ARCHIVE_INCOMPLETE);
    expect(await pageHtml("ro", { prKitError: "<script>" })).not.toContain("MuiAlert");
  });

  it("is not found for a club member, the «Voluntar», the «Redactor» and «Tehnic», and asks for a staff session before anything", async () => {
    for (const role of ["MEMBER", ...NOT_KIT_ROLES] as const) {
      state.actor = actor(role);
      await expect(pageHtml(), role).rejects.toThrow("NOT_FOUND");
    }
    state.actor = undefined;
    await expect(pageHtml()).rejects.toThrow("no staff session");
  });
});

describe("BR-REQ-060-01 §1015 the routes refuse on the server", () => {
  const every = () => [logo(logoFileName("lockup", "primary", "svg")), logo(logoFileName("mountains", "white", "pdf")), stickers("qr-12"), poster()];

  it("without a staff session: UNAUTHENTICATED, 401", async () => {
    state.actor = undefined;
    state.youtube = CHANNEL;
    for (const response of await Promise.all(every())) {
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "UNAUTHENTICATED" });
    }
  });

  it("for a club member, and for a colleague who still owes the team's undertaking: FORBIDDEN, 403", async () => {
    state.youtube = CHANNEL;
    state.actor = actor("MEMBER");
    for (const response of await Promise.all(every())) {
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: "FORBIDDEN" });
    }
    state.actor = actor("MODERATOR");
    state.refusal = "FORBIDDEN";
    for (const response of await Promise.all(every())) expect(response.status).toBe(403);
  });

  for (const role of NOT_KIT_ROLES) {
    it(`refuses a ${role} every file: FORBIDDEN, 403 (§1097)`, async () => {
      state.actor = actor(role);
      state.youtube = CHANNEL;
      for (const response of await Promise.all(every())) {
        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({ error: "FORBIDDEN" });
      }
    });
  }

  for (const role of KIT_ROLES) {
    it(`lets a ${role} download`, async () => {
      state.actor = actor(role);
      expect((await stickers("logo-24")).status).toBe(200);
      expect((await logo(logoFileName("lockup", "black", "png"))).status).toBe(200);
    });
  }

  it("answers only GET: none of them writes", () => {
    for (const route of [logoRoute, stickersRoute, posterRoute]) expect(Object.keys(route)).toEqual(["GET"]);
  });

  it("finds nothing under any other name", async () => {
    for (const name of ["logo.svg", "..%2F..%2Fclub%2Fclub.json", `${CLUB_SLUG}-logo-red.svg`]) expect((await logo(name)).status).toBe(404);
    for (const sheet of ["qr-99", "", "__proto__"]) expect((await stickers(sheet)).status).toBe(404);
  });
});

describe("§1015 the files", () => {
  for (const sheet of STICKER_SHEET_KEYS) {
    it(`«${sheet}»: a one-page A4 PDF named by its count`, async () => {
      const response = await stickers(sheet);
      expectDownload(response, "application/pdf", stickerFileName(sheet));
      const pdf = await pdfOf(response);
      expect(pdf.pages).toBe(1);
      expect(pdf.mediaBox.map((value) => Math.round(value))).toEqual([0, 0, 595, 842]);
      // The logo as paths and the codes as squares: no picture pasted in.
      expect(pdf.text).not.toContain("/Subtype /Image");
    });
  }

  it("prints this site's address under every code, from APP_BASE_URL without its scheme", async () => {
    for (const [sheet, count] of [
      ["qr-12", 12],
      ["qr-24", 24],
    ] as const) {
      const words = await wordsDrawn(() => stickers(sheet).then((response) => response.arrayBuffer()));
      expect(words).toEqual(Array.from({ length: count }, () => "club.example.org"));
    }
    // The logo sheets carry no words at all.
    expect(await wordsDrawn(() => stickers("logo-40").then((response) => response.arrayBuffer()))).toEqual([]);
  });

  for (const { shape, ink, ground } of logoFiles()) {
    it(`the ${shape} in ${ink}${ground === "primary" ? " on the club's colour" : ""}: the kit's SVG and PNG as committed, and a vector PDF of the SVG's size`, async () => {
      const svgName = logoFileName(shape, ink, "svg", undefined, ground);
      const svg = await logo(svgName);
      expectDownload(svg, "image/svg+xml", svgName);
      expect(Buffer.from(await svg.arrayBuffer()).equals(readFileSync(path.join(ROOT, "public/brand/kit", svgName)))).toBe(true);
      const pngName = logoFileName(shape, ink, "png", undefined, ground);
      const png = await logo(pngName);
      expectDownload(png, "image/png", pngName);
      expect(Buffer.from(await png.arrayBuffer()).equals(readFileSync(path.join(ROOT, "public/brand/kit", pngName)))).toBe(true);
      const pdfName = logoFileName(shape, ink, "pdf", undefined, ground);
      const rects = vi.spyOn(PDFDocument.prototype, "rect");
      const response = await logo(pdfName);
      // §1046: on the club's colour the whole page is filled first; transparent, nothing but the logo is drawn.
      const filled = rects.mock.calls.map((call) => call.map(Number));
      rects.mockRestore();
      if (ground === "primary") {
        expect(filled).toHaveLength(1);
        expect(filled[0].slice(0, 2)).toEqual([0, 0]);
        expect(response.status).toBe(200);
      } else {
        expect(filled).toEqual([]);
      }
      expectDownload(response, "application/pdf", pdfName);
      const pdf = await pdfOf(response);
      expect(pdf.pages).toBe(1);
      // The page is the SVG's own size: 200 mm wide, as tall as its frame.
      const size = /width="([\d.]+)mm" height="([\d.]+)mm"/.exec(readFileSync(path.join(ROOT, "public/brand/kit", svgName), "utf8"));
      expect(pdf.mediaBox[2]).toBeCloseTo((Number(size?.[1]) * 72) / 25.4, 2);
      expect(pdf.mediaBox[3]).toBeCloseTo((Number(size?.[2]) * 72) / 25.4, 2);
      // Drawn, not pasted: no picture in it.
      expect(pdf.text).not.toContain("/Subtype /Image");
    });
  }

  it("draws no poster while the club's YouTube address is not set", async () => {
    const response = await poster();
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "NOT_FOUND" });
  });

  for (const locale of ["ro", "en"] as const) {
    it(`draws the poster in ${locale}: one A4 page, the catalogue's words, the channel's address and the club's hashtags`, async () => {
      state.youtube = CHANNEL;
      const response = await poster(locale);
      expectDownload(response, "application/pdf", posterFileName(locale));
      const pdf = await pdfOf(response);
      expect(pdf.pages).toBe(1);
      expect(pdf.mediaBox.map((value) => Math.round(value))).toEqual([0, 0, 595, 842]);
      expect(pdf.text).not.toContain("/Subtype /Image");
      const words = (locale === "ro" ? ro : en).Admin.prKit.poster;
      const drawn = await wordsDrawn(() => poster(locale).then((again) => again.arrayBuffer()));
      for (const word of [words.kicker, words.brand, words.tab, words.scan, "youtube.com/@example-club", CLUB_HASHTAGS.join(" · ")]) expect(drawn).toContain(word);
      // The lead, in as many lines as it wraps to, says the catalogue's sentence whole.
      expect(drawn.filter((run) => words.lead.includes(run)).join(" ")).toBe(words.lead);
    });
  }

  it("refuses a language the site does not speak", async () => {
    state.youtube = CHANNEL;
    expect((await poster("fr")).status).toBe(400);
  });
});

describe("BR-REQ-060-01 §1097 the private logo: uploaded by an Administrator, kept in the database, handed out behind the door", () => {
  /** The Administrator, as a row the kept files and the trail name. */
  async function signInAdmin(role: StaffRole = "ADMIN") {
    const [row] = await db.insert(staffUsers).values({ email: `${role.toLowerCase()}@example.test`, displayName: "Ana", role }).returning();
    state.actor = { ...actor(role), id: row.id };
    return row;
  }

  const kept = () => db.select({ fileName: prKitLogoFiles.fileName, version: prKitLogoFiles.version }).from(prKitLogoFiles);
  const keptName = (shape: string, colour: string, format: string) => `example-club-v2-${shape}-${colour}-2026-12-03-1706.${format}`;

  it("keeps the sixteen files, comes back to the kit, and writes one trail row — a second upload replaces them", async () => {
    const admin = await signInAdmin();
    const first = await upload(zipOf(syntheticLogoFiles()));
    expect(first.status).toBe(303);
    expect(first.headers.get("Location")).toBe("/ro/admin/pr-kit#logo");
    expect(await kept()).toHaveLength(16);
    const second = await upload(zipOf(syntheticLogoFiles(), 0));
    expect(second.status).toBe(303);
    expect(await kept()).toHaveLength(16);
    const trail = await db.select().from(auditLogs).where(eq(auditLogs.actorStaffUserId, admin.id));
    expect(trail.map((row) => row.action)).toEqual(["pr_kit.logo_uploaded", "pr_kit.logo_replaced"]);
    expect(trail[0].metadataJson).toMatchObject({ version: "v2", files: 16 });
  });

  it("refuses the Organizer and every other role on the server, and writes nothing", async () => {
    for (const role of ["MODERATOR", ...NOT_KIT_ROLES] as const) {
      state.actor = actor(role);
      const response = await upload(zipOf(syntheticLogoFiles()));
      expect(response.status, role).toBe(403);
    }
    state.actor = undefined;
    expect((await upload(zipOf(syntheticLogoFiles()))).status).toBe(401);
    expect(await kept()).toHaveLength(0);
  });

  it("comes back with the refusal's code when the archive is not one, is incomplete or carries a script, and keeps nothing", async () => {
    await signInAdmin();
    const files = syntheticLogoFiles();
    const scripted = files.map((file, index) => (index === 0 ? { ...file, bytes: Buffer.from('<svg viewBox="0 0 1 1"><script>alert(1)</script></svg>') } : file));
    for (const [archive, code] of [
      [null, "PR_KIT_ARCHIVE_EMPTY"],
      [Buffer.from("not a zip"), "PR_KIT_ARCHIVE_NOT_ZIP"],
      [zipOf(files.slice(2)), "PR_KIT_ARCHIVE_INCOMPLETE"],
      [zipOf(scripted), "PR_KIT_ARCHIVE_UNSAFE"],
    ] as const) {
      const response = await upload(archive);
      expect(response.status, code).toBe(303);
      expect(response.headers.get("Location")).toBe(`/ro/admin/pr-kit?prKitError=${code}#logo`);
      expect(ro.Admin.errors[code]).toBeTruthy();
      expect(en.Admin.errors[code]).toBeTruthy();
    }
    expect(await kept()).toHaveLength(0);
  });

  it("leads the page with «Logo V2» through the signed-in route, folds the public logo as «Logo V1 — învechit», and shows its blue", async () => {
    await signInAdmin();
    await upload(zipOf(syntheticLogoFiles()));
    state.actor = actor("MODERATOR");
    const html = await pageHtml();
    expect(html).toContain(ro.Admin.prKit.logo.titleVersion.replace("{version}", "V2"));
    expect(html).toContain(ro.Admin.prKit.logo.privateIntro);
    expect(html).toContain('data-testid="pr-kit-logo-v1"');
    expect(html).toContain(ro.Admin.prKit.logo.v1Title);
    // Six tiles of each: the uploaded ones lead, by their kept names through the route — never a public address.
    expect(html.match(/data-testid="pr-kit-logo-tile"/g)).toHaveLength(12);
    for (const shape of ["logo-full", "alergatori-munte"]) {
      for (const colour of ["albastru", "alb", "negru"]) {
        expect(html).toContain(`src="/api/admin/pr-kit/logo/${keptName(shape, colour, "svg")}"`);
        for (const format of ["svg", "png", "pdf"]) expect(html).toContain(`href="/api/admin/pr-kit/logo/${keptName(shape, colour, format)}"`);
      }
    }
    expect(html).not.toMatch(/\/brand\/kit\/[^"]*v2/);
    expect(html).toContain(ro.Admin.prKit.colours.uploaded.replace("{version}", "V2"));
    expect(html).toContain(`HEX ${SYNTHETIC_BLUE.toUpperCase()}`);
    // The Organizer downloads; the Administrator alone replaces.
    expect(html).not.toContain('data-testid="pr-kit-logo-upload"');
  });

  it("hands out a kept file exactly as uploaded, and a PDF drawn from its SVG — the white-on-blue one on its own ground", async () => {
    await signInAdmin();
    await upload(zipOf(syntheticLogoFiles()));
    state.actor = actor("MODERATOR");
    const svgName = keptName("logo-full", "albastru", "svg");
    const svg = await logo(svgName);
    expect(svg.status).toBe(200);
    expect(svg.headers.get("Content-Type")).toBe("image/svg+xml");
    expect(svg.headers.get("Content-Disposition")).toContain("attachment");
    expect(svg.headers.get("Cache-Control")).toBe("private, no-store");
    expect(svg.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(await svg.text()).toBe(syntheticSvg("albastru"));
    const png = await logo(keptName("alergatori-munte", "negru", "png"));
    expect(Buffer.from(await png.arrayBuffer()).equals(SYNTHETIC_PNG)).toBe(true);
    const rects = vi.spyOn(PDFDocument.prototype, "rect");
    const fills = vi.spyOn(PDFDocument.prototype, "fill");
    const onBlue = await logo(keptName("logo-full", "fundal-albastru", "pdf"));
    const grounds = rects.mock.calls.map((call) => call.map(Number).slice(0, 2));
    const colours = fills.mock.calls.map((call) => call[0]);
    rects.mockRestore();
    fills.mockRestore();
    expect(onBlue.status).toBe(200);
    expect(onBlue.headers.get("Content-Type")).toBe("application/pdf");
    expect(grounds).toEqual([[0, 0]]);
    expect(colours[0]).toBe(SYNTHETIC_BLUE);
    expect(colours).toContain("#ffffff");
    const pdf = await pdfOf(onBlue);
    expect(pdf.pages).toBe(1);
    expect(pdf.text).not.toContain("/Subtype /Image");
    for (const name of [keptName("logo-full", "rosu", "pdf"), keptName("logo-full", "albastru", "png").replace(".png", ".gif"), "..%2F.env"]) expect((await logo(name)).status).toBe(404);
  });

  it("refuses the kept files to every role that does not open the kit", async () => {
    await signInAdmin();
    await upload(zipOf(syntheticLogoFiles()));
    for (const role of ["MEMBER", ...NOT_KIT_ROLES] as const) {
      state.actor = actor(role);
      expect((await logo(keptName("logo-full", "albastru", "svg"))).status, role).toBe(403);
    }
  });

  it("draws the stickers and the poster from it: its blue, its ground, its own lines", async () => {
    await signInAdmin();
    await upload(zipOf(syntheticLogoFiles()));
    state.youtube = CHANNEL;
    const fills = vi.spyOn(PDFDocument.prototype, "fill");
    const strokes = vi.spyOn(PDFDocument.prototype, "stroke");
    try {
      await (await stickers("logo-12-primary")).arrayBuffer();
      const onGround = fills.mock.calls.map((call) => call[0]);
      // The sheet's ground is the uploaded blue, and the white logo's own black line stays black.
      expect(onGround[0]).toBe(SYNTHETIC_BLUE);
      expect(strokes.mock.calls.map((call) => call[0])).toContain("#000000");
      fills.mockClear();
      await (await stickers("qr-12")).arrayBuffer();
      expect(fills.mock.calls.map((call) => call[0])).toContain(SYNTHETIC_BLUE);
      fills.mockClear();
      await (await poster()).arrayBuffer();
      expect(fills.mock.calls.map((call) => call[0])).toContain(SYNTHETIC_BLUE);
    } finally {
      fills.mockRestore();
      strokes.mockRestore();
    }
  });
});
