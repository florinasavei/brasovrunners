import { createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ro from "../../../messages/ro.json";
import { env } from "@/shared/config/env";
import { DomainError } from "@/shared/errors/domain-error";
import { withClientWords } from "../../helpers/client-words";

/**
 * BR-REQ-060-01, BR-REQ-054-01 (§1145) — who gets into «Poze private»: an Administrator, asked again by the page, by the route that takes
 * and hands out every file, and by the two deletions. The store is the one the tests keep in memory.
 */
const state = vi.hoisted(() => ({ role: "ADMIN" as string | null, redirected: "" }));

vi.mock("next-intl/server", async () => (await import("../../helpers/intl-server")).intlServerMock);
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers() }));
vi.mock("@/i18n/navigation", () => {
  type Href = string | { pathname: string; query?: Record<string, string> };
  const address = (href: Href) => (typeof href === "string" ? href : `${href.pathname}${href.query ? `?${new URLSearchParams(href.query)}` : ""}`);
  return {
    getPathname: ({ locale, href }: { locale: string; href: Href }) => `/${locale}${address(href)}`,
    Link: ({ href, children }: { href: Href; children: ReactNode }) => createElement("a", { href: `/ro${address(href)}` }, children),
  };
});
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
  usePathname: () => "/ro/admin/gallery/private",
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (to: string) => {
    state.redirected = to;
    throw new Error("REDIRECT");
  },
}));
vi.mock("@/shared/feedback/confirm-words", () => ({ confirmWords: async () => ({ cancel: "Renunță" }) }));
vi.mock("@/shared/feedback/flash", () => ({ flashOutcome: async () => undefined }));
vi.mock("@/modules/staff-identity/session", () => {
  const requireStaff = async () => {
    if (state.role === null) throw new DomainError("UNAUTHENTICATED", "no session");
    return { id: "staff-1", role: state.role };
  };
  return {
    requireStaff,
    requireStaffCapability: async (may: (role: never) => boolean) => {
      const actor = await requireStaff();
      if (!may(actor.role as never)) throw new DomainError("FORBIDDEN", "not theirs");
      return actor;
    },
  };
});

const { GET, POST } = await import("@/app/api/admin/private-photos/route");
const { default: PrivatePhotosPage } = await import("@/app/[locale]/admin/gallery/private/page");
const { deletePrivateAlbumAction, deletePrivatePhotoAction } = await import("@/app/[locale]/admin/gallery/actions");
const { deletePrivateAlbum, listPrivateAlbums, listPrivatePhotos } = await import("@/modules/media/private-photos");

const at = (query: Record<string, string>) => `https://site.example/api/admin/private-photos?${new URLSearchParams(query)}`;
const photo = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#2255ee" } }).jpeg().toBuffer();
const send = (album: string, name: string, file: Buffer, headers: Record<string, string> = {}) =>
  POST(new Request(at({ album, photo: name }), { method: "POST", body: new Uint8Array(file), headers }));
/** The page as the server sends it, the parts it waits for included. */
const draw = async (album?: string) => {
  const page = await PrivatePhotosPage({ params: Promise.resolve({ locale: "ro" }), searchParams: Promise.resolve(album === undefined ? {} : { album }) });
  const stream = await renderToReadableStream(withClientWords(page, "ro"));
  await stream.allReady;
  return (await new Response(stream).text()).replace(/<style\b[\s\S]*?<\/style>/g, "");
};
const form = (values: Record<string, string>) => Object.entries(values).reduce((data, [name, value]) => (data.append(name, value), data), new FormData());

beforeEach(async () => {
  state.role = "ADMIN";
  state.redirected = "";
  for (const { album } of await listPrivateAlbums()) await deletePrivateAlbum(album);
});

describe("the door of «Poze private» (§1145)", () => {
  it("is shut to everybody but an Administrator, wherever it is tried", async () => {
    const [kept] = [await (await send("Happy Monday", "IMG_1.jpg", await photo(300, 200))).json()];
    for (const role of ["MEMBER", "CONTRIBUTOR", "COPYWRITER", "MODERATOR", "DEV", null]) {
      state.role = role;
      const status = role === null ? 401 : 403;
      expect((await GET(new Request(at(kept)))).status, `${role} reads`).toBe(status);
      expect((await GET(new Request(at({ ...kept, size: "original" })))).status, `${role} downloads`).toBe(status);
      expect((await send("Happy Monday", "IMG_2.jpg", await photo(300, 200))).status, `${role} uploads`).toBe(status);
      if (role !== null) await expect(draw(), `${role} opens the page`).rejects.toThrow("NOT_FOUND");
      await expect(deletePrivatePhotoAction(null, form(kept))).rejects.toThrow("REDIRECT");
      await expect(deletePrivateAlbumAction(null, form(kept))).rejects.toThrow("REDIRECT");
      expect(state.redirected, `${role} deletes`).toMatch(/error=(FORBIDDEN|UNAUTHENTICATED)/);
    }
    expect(await listPrivatePhotos("Happy Monday")).toHaveLength(1);
    state.role = "SUPERADMIN";
    expect((await GET(new Request(at(kept)))).status).toBe(200);
  });

  it("gives back the very bytes that went in, under their name, kept by no cache; and the small copy for the page", async () => {
    const file = await photo(3000, 2000);
    const sent = await send("Happy Monday, iarnă", "Poză de grup.jpg", file);
    expect(sent.status).toBe(201);
    const address = await sent.json();

    const original = await GET(new Request(at({ ...address, size: "original" })));
    expect(Buffer.from(await original.arrayBuffer()).equals(file)).toBe(true);
    expect(Object.fromEntries(original.headers)).toMatchObject({
      "content-type": "image/jpeg",
      "content-length": String(file.byteLength),
      "content-disposition": "inline; filename=\"Poza de grup.jpg\"; filename*=UTF-8''Poz%C4%83%20de%20grup.jpg",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex",
    });
    const preview = await GET(new Request(at(address)));
    expect(preview.headers.get("cache-control")).toBe("private, max-age=3600");
    expect(await sharp(Buffer.from(await preview.arrayBuffer())).metadata()).toMatchObject({ format: "webp", width: 640 });
  });

  it("answers in words a program reads: what is not a photograph, what is too heavy, what is not there", async () => {
    expect((await send("a", "a.jpg", Buffer.from("not a photo"))).status).toBe(400);
    expect((await send("", "a.jpg", await photo(300, 200))).status).toBe(400);
    expect((await send("a", "a.jpg", await photo(300, 200), { "content-length": String(26 * 1024 * 1024) })).status).toBe(413);
    for (const query of [{}, { album: "a" }, { album: "..", photo: "0123456789abcdef-a.jpg" }, { album: "a", photo: "0123456789abcdef-a.jpg" }])
      expect((await GET(new Request(at(query as Record<string, string>)))).status, JSON.stringify(query)).toBe(404);
    expect(await listPrivateAlbums()).toEqual([]);
  });

  it("takes one photograph sent twice once, and two of the same name as two", async () => {
    const one = await photo(300, 200);
    await send("a", "IMG_0001.JPG", one);
    await send("a", "IMG_0001.JPG", one);
    await send("a", "IMG_0001.JPG", await photo(200, 300));
    expect((await listPrivatePhotos("a")).map(({ name, width }) => [name, width])).toEqual(expect.arrayContaining([["IMG_0001.JPG", 300], ["IMG_0001.JPG", 200]]));
    expect(await listPrivatePhotos("a")).toHaveLength(2);
  });
});

describe("the page «Poze private» (§1145)", () => {
  it("lists the albums, each a link to its own photographs, and offers a new one", async () => {
    expect(await draw()).toContain(ro.Admin.privatePhotos.empty);
    await send("A & B", "a.jpg", await photo(300, 200));
    const html = await draw();
    expect(html).toContain("/ro/admin/gallery/private?album=A+%26+B");
    expect(html).toContain(ro.Admin.privatePhotos.albumName);
    expect(html).toContain(ro.Admin.gallery.upload);
  });

  it("draws an album's photographs with what each is, the download of the original, and a mark on the ones too small for a post", async () => {
    await send("a", "mare.jpg", await photo(2400, 1600));
    await send("a", "mica.jpg", await photo(1072, 804));
    const html = await draw("a");
    const tiles = html.split('data-testid="private-photo"').slice(1);
    expect(tiles).toHaveLength(2);
    expect(tiles[0]).toContain("2400 × 1600 px");
    expect(tiles[0]).not.toContain(ro.Admin.privatePhotos.small);
    expect(tiles[1]).toContain("1072 × 804 px");
    expect(tiles[1]).toContain(ro.Admin.privatePhotos.small);
    expect(tiles[1]).toMatch(/<a[^>]*href="\/api\/admin\/private-photos\?album=a&amp;photo=[0-9a-f]{16}-mica\.jpg&amp;size=original"[^>]*download="mica\.jpg"/);
    // The page asks for the small copies alone: an original is fetched when somebody wants it.
    expect(html.match(/<img[^>]*>/g)?.every((img) => !img.includes("size=original"))).toBe(true);
  });

  it("is a 404 for a name no album can have", async () => {
    await expect(draw("a/b")).rejects.toThrow("NOT_FOUND");
    await expect(draw("")).rejects.toThrow("NOT_FOUND");
  });

  it("goes back to the album after a photograph is deleted, and to the list after the album is", async () => {
    const kept = await (await send("Iarnă 1", "a.jpg", await photo(300, 200))).json();
    await send("Iarnă 1", "b.jpg", await photo(200, 300));
    await expect(deletePrivatePhotoAction(null, form({ ...kept, uiLocale: "ro" }))).rejects.toThrow("REDIRECT");
    expect(state.redirected).toBe("/ro/admin/gallery/private?album=Iarn%C4%83+1&saved=photoRemoved#admin-alert");
    expect(await listPrivatePhotos("Iarnă 1")).toHaveLength(1);
    await expect(deletePrivateAlbumAction(null, form({ album: "Iarnă 1", uiLocale: "en" }))).rejects.toThrow("REDIRECT");
    expect(state.redirected).toBe("/en/admin/gallery/private?saved=privateAlbumDeleted#admin-alert");
    expect(await listPrivateAlbums()).toEqual([]);
  });
});

describe("where the archive cannot be read (§1145)", () => {
  const was = { ...env };
  afterEach(() => {
    Object.assign(env, was);
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("says that it is not set up where it has no address, and takes nothing", async () => {
    Object.assign(env, { STORAGE_MODE: "r2", AZURE_PRIVATE_PHOTOS_BASE_URL: undefined });
    const html = await draw();
    expect(html).toContain(ro.Admin.privatePhotos.notReady);
    expect(html).not.toContain(ro.Admin.gallery.upload);
    expect((await send("a", "a.jpg", await photo(300, 200))).status).toBe(503);
  });

  it("says that Azure did not answer, the reason in the log alone", async () => {
    Object.assign(env, { STORAGE_MODE: "r2", AZURE_PRIVATE_PHOTOS_BASE_URL: "https://account.example/private-photos", AZURE_TENANT_ID: "tenant", AZURE_VISITS_READER_CLIENT_ID: "client" });
    vi.stubEnv("IDENTITY_ENDPOINT", "http://identity.example/token");
    vi.stubEnv("IDENTITY_HEADER", "key");
    vi.stubGlobal("fetch", async () => {
      throw new Error("no road to Azure");
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const album of [undefined, "a"]) {
      const html = await draw(album);
      expect(html).toContain(ro.Admin.privatePhotos.unread);
      expect(html).not.toContain("no road to Azure");
    }
    expect(log).toHaveBeenCalledTimes(2);
  });
});
