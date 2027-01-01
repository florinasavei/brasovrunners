import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { azureKeyPrefixOf, isAzureKeyPrefix, isLadderKeyPrefix, ladderKeyPrefixOf, pictureSrcSet } from "@/modules/media/ladder";

/**
 * BR-REQ-054-01, BR-REQ-050-03 (§1142, §1186) — a picture kept on Azure, or still on Cloudflare. The address says which, so every reader,
 * writer and deleter of a picture goes to the right place without being told.
 */
const UUID = "3f2a1b4c-0000-4abc-8def-000000000001";
const BUCKET = "https://bucket.example";
const CONTAINER = "https://account.example/pictures";
const r2 = vi.hoisted(() => ({ sent: [] as { name: string; key: string }[] }));

vi.mock("@aws-sdk/client-s3", () => {
  const command = (name: string) =>
    class {
      name = name;
      key: string;
      constructor(input: { Key: string }) {
        this.key = input.Key;
      }
    };
  return {
    PutObjectCommand: command("put"),
    GetObjectCommand: command("get"),
    DeleteObjectCommand: command("delete"),
    S3Client: class {
      async send(command: { name: string; key: string }) {
        r2.sent.push({ name: command.name, key: command.key });
        return {};
      }
    },
  };
});

const ENV = {
  APP_ENV: "production",
  APP_BASE_URL: "https://site.example",
  STORAGE_MODE: "r2",
  R2_BUCKET: "b",
  R2_ENDPOINT: "https://r2.example",
  R2_ACCESS_KEY_ID: "x",
  R2_SECRET_ACCESS_KEY: "x",
  R2_PUBLIC_BASE_URL: BUCKET,
  AZURE_PICTURES_BASE_URL: CONTAINER as string | undefined,
  AZURE_TENANT_ID: "tenant",
  AZURE_VISITS_READER_CLIENT_ID: "client",
};

async function storageWith(over: Partial<typeof ENV> = {}) {
  vi.resetModules();
  vi.doMock("@/shared/config/env", () => ({ env: { ...ENV, ...over } }));
  return import("@/modules/media/storage");
}

type Asked = { url: string; method: string; headers: Record<string, string> };
let asked: Asked[];
let answers: number[];

beforeEach(() => {
  r2.sent = [];
  asked = [];
  answers = [];
  vi.stubEnv("IDENTITY_ENDPOINT", "http://identity.example/token");
  vi.stubEnv("IDENTITY_HEADER", "key");
  vi.stubGlobal("fetch", async (url: string | URL, init: RequestInit = {}) => {
    asked.push({ url: String(url), method: init.method ?? "GET", headers: (init.headers ?? {}) as Record<string, string> });
    if (String(url).startsWith("http://identity.example")) return Response.json({ access_token: `t${asked.length}` });
    return new Response("bytes", { status: answers.shift() ?? 201 });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.doUnmock("@/shared/config/env");
});

const toAzure = () => asked.filter((one) => one.url.startsWith(CONTAINER));

describe("the mark in a picture's address (§1142)", () => {
  it("is one no picture stored before can carry, and keeps the ladder", () => {
    const azure = azureKeyPrefixOf(UUID);
    expect(isAzureKeyPrefix(azure)).toBe(true);
    expect(isLadderKeyPrefix(azure)).toBe(true);
    for (const old of [UUID, ladderKeyPrefixOf(UUID), "yt-dQw4w9WgXcQ"]) expect(isAzureKeyPrefix(old), old).toBe(false);
    expect(pictureSrcSet(`${CONTAINER}/production/${azure}/web.webp`, 1000)).toContain(`${CONTAINER}/production/${azure}/480w.webp 480w`);
  });
});

describe("one store that knows two places (§1142)", () => {
  it("writes, draws and deletes each picture where its address says", async () => {
    const { deleteAssetObjects, getStorage, objectKey } = await storageWith();
    const here = objectKey(ladderKeyPrefixOf(UUID), "web");
    const there = objectKey(azureKeyPrefixOf(UUID), "web");
    const store = getStorage();
    expect(store.publicUrl(here)).toBe(`${BUCKET}/${here}`);
    expect(store.publicUrl(there)).toBe(`${CONTAINER}/${there}`);

    await store.put(here, Buffer.from("a"), "image/webp");
    expect(r2.sent).toEqual([{ name: "put", key: here }]);
    expect(asked).toEqual([]);

    await store.put(there, Buffer.from("a"), "image/webp");
    expect(r2.sent).toHaveLength(1);
    const [put] = toAzure();
    expect(put).toMatchObject({ method: "PUT", url: `${CONTAINER}/${there}` });
    expect(put.headers).toMatchObject({ authorization: "Bearer t1", "x-ms-blob-type": "BlockBlob", "content-type": "image/webp", "x-ms-blob-cache-control": "public, max-age=31536000, immutable" });

    // It may have been moved from the bucket, where its old files stay as long as it does (§1186).
    await deleteAssetObjects(store, azureKeyPrefixOf(UUID));
    expect(r2.sent.filter((one) => one.name === "delete").map((one) => one.key)).toEqual(expect.arrayContaining([here, objectKey(UUID, "thumb")]));
    expect(toAzure().filter((one) => one.method === "DELETE").length).toBeGreaterThan(2);
    expect(asked.filter((one) => one.url.startsWith("http://identity")), "one token for them all").toHaveLength(1);
  });

  it("asks for a new token once when Azure says the kept one is over, and says why it was refused", async () => {
    const { getStorage, objectKey } = await storageWith();
    const key = objectKey(azureKeyPrefixOf(UUID), "web");
    answers = [401, 201];
    await getStorage().put(key, Buffer.from("a"), "image/webp");
    expect(toAzure().map((one) => one.headers.authorization)).toEqual(["Bearer t1", "Bearer t3"]);
    answers = [403];
    await expect(getStorage().put(key, Buffer.from("a"), "image/webp")).rejects.toThrow(/403/);
    answers = [404];
    await expect(getStorage().delete(key)).resolves.toBeUndefined();
  });

  it("keeps a film's poster on Azure too, wherever the club has its container (§1186)", async () => {
    const { getStorage, objectKey } = await storageWith();
    const poster = objectKey("yt-dQw4w9WgXcQ", "web");
    expect(getStorage().publicUrl(poster)).toBe(`${CONTAINER}/${poster}`);
    await getStorage().put(poster, Buffer.from("a"), "image/webp");
    expect(toAzure()).toHaveLength(1);
    expect((await storageWith({ AZURE_PICTURES_BASE_URL: undefined })).getStorage().publicUrl(poster)).toBe(`${BUCKET}/${poster}`);
  });

  it("keeps pictures on Azure only where the container is known and the host can prove who it is", async () => {
    expect((await storageWith()).isAzureStoreReady()).toBe(true);
    expect((await storageWith({ AZURE_PICTURES_BASE_URL: undefined })).isAzureStoreReady()).toBe(false);
    // And an album says which, by its name.
    expect([(await storageWith()).pictureStoreName(), (await storageWith({ AZURE_PICTURES_BASE_URL: undefined })).pictureStoreName()]).toEqual(["Azure Blob", "Cloudflare"]);
    expect((await storageWith({ STORAGE_MODE: "unconfigured" })).isAzureStoreReady()).toBe(false);
    vi.stubEnv("IDENTITY_ENDPOINT", "");
    const spare = await storageWith();
    expect(spare.isAzureStoreReady()).toBe(false);
    // The spare still draws what is there.
    expect(spare.getStorage().publicUrl(spare.objectKey(azureKeyPrefixOf(UUID), "web"))).toContain(CONTAINER);
  });

  it("never throws while a page is drawn, the container's address gone", async () => {
    const { getStorage, objectKey } = await storageWith({ AZURE_PICTURES_BASE_URL: undefined });
    const key = objectKey(azureKeyPrefixOf(UUID), "web");
    expect(getStorage().publicUrl(key)).toBe(`${BUCKET}/${key}`);
    expect(await getStorage().get(key)).toBeNull();
  });

  it("names both hosts for a network that has to let them through (§436)", async () => {
    expect((await storageWith()).publicPictureHost()).toBe("bucket.example, account.example");
  });
});
