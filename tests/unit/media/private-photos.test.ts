import { createHash } from "node:crypto";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * BR-REQ-054-01 (§1145) — «Poze private»: the club's originals, kept byte for byte in a container on Azure that is open to nobody, under
 * addresses made of an album and a file's own name. Azure is stubbed at `fetch`; its list is written here as its REST reference writes it.
 */
const CONTAINER = "https://account.example/private-photos";
const ENV = {
  APP_ENV: "production",
  STORAGE_MODE: "r2",
  AZURE_PRIVATE_PHOTOS_BASE_URL: CONTAINER as string | undefined,
  AZURE_TENANT_ID: "tenant",
  AZURE_VISITS_READER_CLIENT_ID: "client",
};

async function archiveWith(over: Partial<typeof ENV> = {}) {
  vi.resetModules();
  vi.doMock("@/shared/config/env", () => ({ env: { ...ENV, ...over } }));
  return import("@/modules/media/private-photos");
}

type Asked = { url: string; method: string; headers: Record<string, string>; body?: Buffer };
let asked: Asked[];
let answer: (one: Asked) => Response;

beforeEach(() => {
  asked = [];
  answer = () => new Response(null, { status: 201 });
  vi.stubEnv("IDENTITY_ENDPOINT", "http://identity.example/token");
  vi.stubEnv("IDENTITY_HEADER", "key");
  vi.stubGlobal("fetch", async (url: string | URL, init: RequestInit = {}) => {
    if (String(url).startsWith("http://identity.example")) return Response.json({ access_token: "token" });
    const one = { url: String(url), method: init.method ?? "GET", headers: (init.headers ?? {}) as Record<string, string>, body: init.body ? Buffer.from(init.body as Uint8Array) : undefined };
    asked.push(one);
    return answer(one);
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.doUnmock("@/shared/config/env");
});

/** A photograph held upright: 300 × 200 pixels in the file, 200 × 300 as it is looked at, and the place it was taken in still in it. */
const upright = () =>
  sharp({ create: { width: 300, height: 200, channels: 3, background: "#2255ee" } })
    .withExif({ IFD3: { GPSLatitudeRef: "N" } })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer();
const markOf = (file: Buffer) => createHash("sha256").update(file).digest("hex").slice(0, 16);

describe("the names an address may carry (§1145)", () => {
  it("keeps what a person would write and takes out what an address cannot hold", async () => {
    const { albumNameOf } = await archiveWith();
    expect(albumNameOf("  Happy Monday,\tiarna 2026 – ediția #1 ")).toBe("Happy Monday, iarna 2026 – ediția #1");
    expect(albumNameOf("21/12\\2026")).toBe("21-12-2026");
    expect(albumNameOf("a\u200b\u0000b...")).toBe("a b");
    expect(Array.from(albumNameOf("🏃".repeat(200)) ?? "")).toHaveLength(80);
    for (const nothing of ["", "   ", "..", ". .", "\n", null, undefined]) expect(albumNameOf(nothing), JSON.stringify(nothing)).toBeNull();
    // Tidied once is tidied for good: an address that was given is one that is taken back.
    for (const typed of ["a \u200b b", "x".repeat(79) + " . y", "I\u0302n parc", "🏃".repeat(81)]) {
      const name = albumNameOf(typed);
      expect(albumNameOf(name), JSON.stringify(typed)).toBe(name);
    }
  });

  it("reads and deletes nothing whose address no upload could have given", async () => {
    const { photoAddressOf, fileNameOf } = await archiveWith();
    const mark = "0123456789abcdef";
    const address = photoAddressOf("Happy Monday", `${mark}-IMG 1.jpg`);
    expect(address).toEqual({ album: "Happy Monday", photo: `${mark}-IMG 1.jpg` });
    expect(address && fileNameOf(address)).toBe("IMG 1.jpg");
    const strangers: [string | null, string | null][] = [
      ["..", `${mark}-a.jpg`],
      ["a/b", `${mark}-a.jpg`],
      ["a", `${mark}-../b.jpg`],
      ["a", `${mark}-..`],
      ["a", "IMG.jpg"],
      ["a", `${mark}-`],
      ["", `${mark}-a.jpg`],
      [null, `${mark}-a.jpg`],
      ["a", null],
    ];
    for (const [album, photo] of strangers) expect(photoAddressOf(album, photo), `${album} · ${photo}`).toBeNull();
  });
});

describe("a photograph in Azure's private container (§1145)", () => {
  it("is kept byte for byte under its own name, its pixels beside it, and a small copy without what the camera wrote in it", async () => {
    const { addPrivatePhoto } = await archiveWith();
    const file = await upright();
    const address = await addPrivatePhoto({ album: "Happy Monday, iarnă", fileName: "IMG 1 #2.jpg", file });
    expect(address).toEqual({ album: "Happy Monday, iarnă", photo: `${markOf(file)}-IMG 1 #2.jpg` });

    expect(asked.map((one) => `${one.method} ${one.url}`)).toEqual([
      `PUT ${CONTAINER}/originals/Happy%20Monday%2C%20iarn%C4%83/${markOf(file)}-IMG%201%20%232.jpg`,
      `PUT ${CONTAINER}/previews/Happy%20Monday%2C%20iarn%C4%83/${markOf(file)}-IMG%201%20%232.jpg.webp`,
    ]);
    const [original, preview] = asked;
    expect(original.body?.equals(file), "the bytes that came").toBe(true);
    expect(original.headers).toMatchObject({ authorization: "Bearer token", "content-type": "image/jpeg", "x-ms-meta-width": "200", "x-ms-meta-height": "300", "x-ms-blob-cache-control": "private, no-store" });
    const small = await sharp(preview.body).metadata();
    expect({ format: small.format, width: small.width, height: small.height, exif: small.exif }).toEqual({ format: "webp", width: 200, height: 300, exif: undefined });
  });

  it("refuses what is not a whole photograph, one without a name and one too heavy, before anything is kept", async () => {
    const { addPrivatePhoto } = await archiveWith();
    const file = await upright();
    const heavy = Buffer.concat([file, Buffer.alloc(25 * 1024 * 1024)]);
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"/>');
    for (const [name, bad] of [["cut", file.subarray(0, file.length / 2)], ["empty", Buffer.alloc(0)], ["drawing", svg], ["heavy", heavy]] as const)
      await expect(addPrivatePhoto({ album: "a", fileName: `${name}.jpg`, file: bad }), name).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(addPrivatePhoto({ album: " ", fileName: "a.jpg", file })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(addPrivatePhoto({ album: "a", fileName: "..", file })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(asked).toEqual([]);
  });

  const listed = (key: string, bytes: number, created: string, facts = "<width>4000</width><height>3000</height>") =>
    `<Blob><Name>${key}</Name><Properties><Creation-Time>${created}</Creation-Time><Content-Length>${bytes}</Content-Length><Content-MD5 /></Properties><Metadata>${facts}</Metadata><OrMetadata /></Blob>`;
  const page = (blobs: string, next = "") =>
    new Response(`\ufeff<?xml version="1.0" encoding="utf-8"?><EnumerationResults ContainerName="${CONTAINER}"><Prefix>originals/</Prefix><Blobs>${blobs}</Blobs>${next ? `<NextMarker>${next}</NextMarker>` : "<NextMarker />"}</EnumerationResults>`);

  it("is found again in Azure's list, however many pages it has, the album that grew last first and an album's own in the order of their names", async () => {
    const { listPrivateAlbums, listPrivatePhotos } = await archiveWith();
    answer = ({ url }) =>
      url.includes("marker=")
        ? page(listed("originals/A &amp; B/0123456789abcdef-IMG_10.jpg", 5, "Sun, 27 Dec 2026 10:00:00 GMT") + listed("originals/strays.txt", 1, "Sun, 27 Dec 2026 10:00:00 GMT", ""))
        : page(listed("originals/Vechi/0123456789abcdef-a.jpg", 7, "Tue, 01 Dec 2026 10:00:00 GMT") + listed("originals/A &amp; B/fedcba9876543210-IMG_9.jpg", 6, "Tue, 01 Dec 2026 10:00:00 GMT"), "2!88!next=");
    expect(await listPrivateAlbums()).toEqual([
      { album: "A & B", photos: 2, bytes: 11, lastAdded: new Date("2026-12-27T10:00:00Z") },
      { album: "Vechi", photos: 1, bytes: 7, lastAdded: new Date("2026-12-01T10:00:00Z") },
    ]);
    expect(asked.map((one) => one.url)).toEqual([
      `${CONTAINER}?restype=container&comp=list&include=metadata&prefix=originals%2F`,
      `${CONTAINER}?restype=container&comp=list&include=metadata&prefix=originals%2F&marker=2!88!next%3D`,
    ]);
    expect((await listPrivatePhotos("A & B")).map(({ name, width, height }) => ({ name, width, height })).filter(({ name }) => name.startsWith("IMG"))).toEqual([
      { name: "IMG_9.jpg", width: 4000, height: 3000 },
      { name: "IMG_10.jpg", width: 4000, height: 3000 },
    ]);
    expect(asked[2].url, "one album is asked for by its own name").toContain("prefix=originals%2FA%20%26%20B%2F");
  });

  it("is read as the site itself, and one that is gone is nothing", async () => {
    const { readPrivatePhoto } = await archiveWith();
    const address = { album: "a", photo: "0123456789abcdef-b.jpg" };
    answer = () => new Response("bytes", { headers: { "content-type": "image/jpeg" } });
    expect(await readPrivatePhoto(address, "original")).toEqual({ body: Buffer.from("bytes"), contentType: "image/jpeg" });
    expect(asked[0]).toMatchObject({ url: `${CONTAINER}/originals/a/0123456789abcdef-b.jpg`, headers: { authorization: "Bearer token" } });
    answer = () => new Response(null, { status: 404 });
    expect(await readPrivatePhoto(address, "preview")).toBeNull();
    answer = () => new Response(null, { status: 403, headers: { "x-ms-error-code": "AuthorizationPermissionMismatch" } });
    await expect(readPrivatePhoto(address, "original")).rejects.toThrow(/AuthorizationPermissionMismatch/);
  });

  it("is deleted with its small copy, which goes first so that a deletion cut short is one to press again", async () => {
    const { deletePrivateAlbum, deletePrivatePhoto } = await archiveWith();
    await deletePrivatePhoto({ album: "a", photo: "0123456789abcdef-b.jpg" });
    expect(asked.map((one) => `${one.method} ${one.url}`)).toEqual([`DELETE ${CONTAINER}/previews/a/0123456789abcdef-b.jpg.webp`, `DELETE ${CONTAINER}/originals/a/0123456789abcdef-b.jpg`]);

    asked = [];
    const many = Array.from({ length: 20 }, (_, index) => listed(`originals/a/0123456789abcdef-${index}.jpg`, 1, "Tue, 01 Dec 2026 10:00:00 GMT")).join("");
    answer = ({ method }) => (method === "GET" ? page(many) : new Response(null, { status: 202 }));
    await deletePrivateAlbum("a");
    expect(asked.filter((one) => one.method === "DELETE")).toHaveLength(40);
  });

  it("has no place where its address is missing or the host cannot prove who it is", async () => {
    expect((await archiveWith()).hasPrivatePhotos()).toBe(true);
    const without = await archiveWith({ AZURE_PRIVATE_PHOTOS_BASE_URL: undefined });
    expect(without.hasPrivatePhotos()).toBe(false);
    await expect(without.listPrivateAlbums()).rejects.toThrow(/SETUP\.md/);
    vi.stubEnv("IDENTITY_ENDPOINT", "");
    expect((await archiveWith()).hasPrivatePhotos()).toBe(false);
  });
});
