import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { type BlobContainer, blobUrl, deleteBlob, getBlob, putBlob } from "@/infrastructure/azure/blobs";
import { azureProof } from "@/infrastructure/azure/identity";
import { isRouteGpxKey, routeGpxHeaders } from "@/modules/events/domain/route-gpx";
import { env } from "@/shared/config/env";
import { isAzureKeyPrefix, isLadderKeyPrefix, keyPrefixesOf, LADDER_WIDTHS } from "./ladder";

/**
 * Where a photo's bytes live, behind the four-method adapter of AGENTS.md §17 — three of
 * them; "read metadata" is the database's job here, because the row records the dimensions and
 * size at upload and nothing needs to ask the bucket.
 *
 * Three implementations, chosen by `env.STORAGE_MODE` (derived, `env.ts`):
 *
 *   - `local`: files under `.media/` in the working directory, served back by
 *     `/api/media/[...key]` — a developer's laptop needs no bucket;
 *   - `fake`: a Map in this process, served by the same route — the test suites need no disk;
 *   - `r2`: Cloudflare R2 through its S3 API, read back at `R2_PUBLIC_BASE_URL` — Cloudflare
 *     serves the image, never a function, and egress is free.
 *
 * Since §1142 `r2` has a second place beside it, the club's own container on Azure, and since §1186 every
 * picture is kept there: the key says so (`isAzureKey`), so whoever reads, writes, deletes or draws a
 * picture asks this one store and never has to know. Everything else (a route's GPX, a saved copy of a
 * page) stays in the bucket. `local` and `fake` keep both.
 *
 * `unconfigured` is the fourth state and not an implementation: a deployed environment whose
 * five `R2_*` variables are not all set has no storage, and asking for one is refused with the
 * sentence the organizer needs rather than a stack trace.
 *
 * Keys are opaque and prefixed with the environment (`qa/…`, `production/…`), so two
 * environments can share one bucket without either seeing the other's photos; the objects
 * are the WebP variants of an asset, `<prefix>/web.webp` and `<prefix>/thumb.webp`, and since
 * §414 the ladder's rungs beside them, `<prefix>/<width>w.webp` (`ladder.ts`).
 */

/** `web` (the master), `thumb`, or a rung of the ladder by its width (§414, `ladder.ts`). */
export type StoredVariant = "web" | "thumb" | number;

/**
 * What a put may say beyond the type (§718): how the object is handed to a browser. Only the GPX of
 * «Traseul» sets it — a file to save, `attachment; filename=…` — and only R2 stores it, because R2
 * serves the object itself; `/api/media` gives the same header in the other two modes, read off the
 * key (`events/domain/route-gpx.ts#routeGpxHeaders`).
 */
export type PutOptions = { contentDisposition?: string };

export type Storage = {
  put(key: string, body: Buffer, contentType: string, options?: PutOptions): Promise<void>;
  /**
   * The object's bytes, or `null` when there is none (§281).
   *
   * Added for the last-good-page snapshots, which this application reads back itself rather
   * than handing to a browser: a photo is fetched from Cloudflare's own address and never
   * passes through a function, but a snapshot is consulted on the very request whose database
   * read just failed, and that request must not depend on the public address being reachable
   * from inside the function.
   */
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
  /** The address a browser loads the object from. */
  publicUrl(key: string): string;
};

export class StorageUnavailableError extends Error {
  constructor() {
    super("photo storage is not configured for this environment (SETUP.md §32)");
    this.name = "StorageUnavailableError";
  }
}

/** The object key of one variant of one asset: environment, opaque prefix, variant. */
export function objectKey(keyPrefix: string, variant: StoredVariant): string {
  return `${env.APP_ENV}/${keyPrefix}/${typeof variant === "number" ? `${variant}w` : variant}.webp`;
}

/**
 * Every object an asset may own: the master and the thumbnail, and — for one stored with a
 * ladder (§414) — a key for every rung the ladder has, whether or not this picture was wide
 * enough to get it. Deleting a key that was never written is a no-op on R2, on the disk and in
 * memory, and it spares every caller of a delete from having to know the picture's width.
 *
 * A picture that was moved, to its ladder's address (§430) or to Azure's (§1186), left its files at
 * the old one, because an address may have been copied out of the site: they go when the picture
 * goes, so they are named here too.
 */
export function assetObjectKeys(keyPrefix: string): string[] {
  return keyPrefixesOf(keyPrefix).flatMap((prefix) => {
    const variants: StoredVariant[] = isLadderKeyPrefix(prefix) ? ["web", "thumb", ...LADDER_WIDTHS] : ["web", "thumb"];
    return variants.map((variant) => objectKey(prefix, variant));
  });
}

/** Remove every object of an asset, best effort: the row is already gone (§66 "rows first"). */
export async function deleteAssetObjects(storage: Storage, keyPrefix: string): Promise<void> {
  await Promise.all(assetObjectKeys(keyPrefix).map((key) => storage.delete(key).catch(() => undefined)));
}

const LOCAL_ROOT = path.join(process.cwd(), ".media");

/** Refuses a key that could escape the directory. Keys are ours, but the route echoes them. */
function safeLocalPath(key: string): string {
  const resolved = path.resolve(LOCAL_ROOT, key);
  if (!resolved.startsWith(LOCAL_ROOT + path.sep)) throw new Error(`refusing key ${key}`);
  return resolved;
}

const localStorage: Storage = {
  async get(key) {
    try {
      return await readFile(safeLocalPath(key));
    } catch {
      return null;
    }
  },
  async put(key, body) {
    const file = safeLocalPath(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
  },
  async delete(key) {
    await rm(safeLocalPath(key), { force: true });
  },
  publicUrl(key) {
    return `${env.APP_BASE_URL}/api/media/${key}`;
  },
};

/**
 * One Map per process: the test suites and the end-to-end server each get their own. On
 * `globalThis`, not in module scope, because a production build gives each route its own
 * instance of this module — the album's delete action and `/api/media` would otherwise hold
 * two Maps, and a deleted photo would still be served (the CI failure of 2026-09-17).
 */
const fakeObjects: Map<string, { body: Buffer; contentType: string }> = ((
  globalThis as { __brFakeMedia?: Map<string, { body: Buffer; contentType: string }> }
).__brFakeMedia ??= new Map());

/**
 * A miss in the fake store, read from `.media/` on the disk when the end-to-end server says so
 * (`E2E_FAKE_MEDIA_FROM_DISK`, §430) — a spec's fixture of a file it did not upload.
 * Read-only: a put or a delete touches only the Map, so the disk holds what the spec wrote.
 */
async function fakeObject(key: string): Promise<{ body: Buffer; contentType: string } | null> {
  const stored = fakeObjects.get(key);
  if (stored) return stored;
  if (!env.E2E_FAKE_MEDIA_FROM_DISK) return null;
  try {
    return { body: await readFile(safeLocalPath(key)), contentType: "image/webp" };
  } catch {
    return null;
  }
}

const fakeStorage: Storage = {
  async put(key, body, contentType) {
    fakeObjects.set(key, { body, contentType });
  },
  async get(key) {
    return (await fakeObject(key))?.body ?? null;
  },
  async delete(key) {
    fakeObjects.delete(key);
  },
  publicUrl(key) {
    return `${env.APP_BASE_URL}/api/media/${key}`;
  },
};

/** What `/api/media/[...key]` serves in `local` and `fake` mode. Null when nothing is there. */
export async function readLocalObject(key: string): Promise<{ body: Buffer; contentType: string } | null> {
  if (env.STORAGE_MODE === "fake") return fakeObject(key);
  if (env.STORAGE_MODE === "local") {
    try {
      // The disk keeps no type: a GPX of «Traseul» (§718) is told by its key, everything else is a WebP variant.
      return { body: await readFile(safeLocalPath(key)), contentType: isRouteGpxKey(key) ? routeGpxHeaders(key).contentType : "image/webp" };
    } catch {
      return null;
    }
  }
  return null;
}

/** A year, immutable: the key never changes meaning, and a replaced photo is a new key. */
const FOR_GOOD = "public, max-age=31536000, immutable";

/**
 * How long a file of the bucket is waited for (§1148). The client has no limit of its own, and pages wait for two of these files, a route's
 * profile (§802) and a saved copy (§281): on a connection that died, the wait lasted a quarter of an hour, for everybody at that address.
 */
const R2_READ_PATIENCE_MS = 10_000;

let r2Client: S3Client | undefined;

function r2Storage(): Storage {
  const bucket = env.R2_BUCKET as string;
  const client = (r2Client ??= new S3Client({
    region: "auto",
    endpoint: env.R2_ENDPOINT,
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY_ID as string,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY as string,
    },
  }));
  return {
    async put(key, body, contentType, options) {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          // A GPX downloads under its own name rather than opening as text (§718).
          ...(options?.contentDisposition ? { ContentDisposition: options.contentDisposition } : {}),
          CacheControl: FOR_GOOD,
        }),
      );
    },
    async get(key) {
      try {
        const answer = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }), { abortSignal: AbortSignal.timeout(R2_READ_PATIENCE_MS) });
        const bytes = await answer.Body?.transformToByteArray();
        return bytes ? Buffer.from(bytes) : null;
      } catch {
        // A key that is not there, and a bucket having a bad minute, are the same answer to the
        // caller: there is no last good copy. This is read on the path where the database has
        // already failed, so it must not add a second throw to it.
        return null;
      }
    },
    async delete(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
    publicUrl(key) {
      return `${(env.R2_PUBLIC_BASE_URL as string).replace(/\/$/, "")}/${key}`;
    },
  };
}

/**
 * Whether a key is a picture's kept on Azure (§1142): `<environment>/<prefix>/<file>`. A film's poster (`yt-<id>`, §403) carries no mark,
 * for its address is made from the film's: it is there wherever the club has its container (§1186).
 */
function isAzureKey(key: string): boolean {
  const prefix = key.split("/")[1] ?? "";
  return isAzureKeyPrefix(prefix) || (prefix.startsWith("yt-") && azureContainer() !== null);
}

/** A container of the club's on Azure and who may write in it, or null while a variable is missing: the public pictures' (`SETUP.md` §53) unless another's address is given. */
export function azureContainer(base = env.AZURE_PICTURES_BASE_URL): BlobContainer | null {
  const { AZURE_TENANT_ID: tenant, AZURE_VISITS_READER_CLIENT_ID: clientId } = env;
  return base && tenant && clientId ? { base, tenant, clientId } : null;
}

/** Cloudflare's bucket and, for the keys that say so, Azure's container (§1142). */
function twoStores(): Storage {
  const r2 = r2Storage();
  const writable = () => {
    const container = azureContainer();
    if (!container) throw new StorageUnavailableError();
    return container;
  };
  return {
    put: async (key, body, contentType, options) =>
      isAzureKey(key) ? putBlob(writable(), key, body, contentType, FOR_GOOD) : r2.put(key, body, contentType, options),
    get: async (key) => {
      if (!isAzureKey(key)) return r2.get(key);
      return env.AZURE_PICTURES_BASE_URL ? getBlob(env.AZURE_PICTURES_BASE_URL, key) : null;
    },
    delete: async (key) => (isAzureKey(key) ? deleteBlob(writable(), key) : r2.delete(key)),
    // With the variable gone, an address that answers «no such file» and never a page that throws.
    publicUrl: (key) => (isAzureKey(key) && env.AZURE_PICTURES_BASE_URL ? blobUrl(env.AZURE_PICTURES_BASE_URL, key) : r2.publicUrl(key)),
  };
}

/**
 * Whether this site keeps its pictures on Azure (§1142, §1186): the container is known and this host can prove who it is by itself. Vercel's
 * spare cannot, so it shows Azure's pictures and takes none. A developer's disk and the tests' memory stand in for both places.
 */
export function isAzureStoreReady(): boolean {
  if (env.STORAGE_MODE === "local" || env.STORAGE_MODE === "fake") return true;
  return env.STORAGE_MODE === "r2" && azureContainer() !== null && azureProof(null) !== null;
}

/** Where a new picture goes, by the place's own name, for whoever uploads one (§1186; the owner: «fii mai explicit, Azure Blob sau Cloudflare»). */
export const pictureStoreName = (): string => (isAzureStoreReady() ? "Azure Blob" : "Cloudflare");

export function getStorage(): Storage {
  switch (env.STORAGE_MODE) {
    case "local":
      return localStorage;
    case "fake":
      return fakeStorage;
    case "r2":
      return twoStores();
    case "unconfigured":
      throw new StorageUnavailableError();
  }
}

/**
 * The address a *body* carries for a stored variant (`rich-text/domain/schema.ts`): the
 * store's own https address on R2, and a site-relative `/api/media/…` path in `local` and
 * `fake` mode — a body is served from this site, so the path is right, and the schema accepts
 * exactly those two shapes and no other (a `http://localhost` absolute would be refused).
 */
export function bodyImageSrc(key: string): string {
  const url = getStorage().publicUrl(key);
  return url.startsWith("https://") ? url : new URL(url).pathname;
}

/**
 * The host a browser reads pictures from (§436, the network check): the bucket's public address on
 * R2 — Cloudflare serves them, never a function (§66) — with Azure's beside it where the club has a
 * container there (§1142), and this site in every other mode.
 */
export function publicPictureHost(): string {
  const bases = env.STORAGE_MODE === "r2" ? [env.R2_PUBLIC_BASE_URL, env.AZURE_PICTURES_BASE_URL].filter((base) => base !== undefined) : [];
  return (bases.length > 0 ? bases : [env.APP_BASE_URL]).map((base) => new URL(base).host).join(", ");
}

/** For the task board and the uploader's empty state: can this environment take a photo? */
export function isStorageConfigured(): boolean {
  return env.STORAGE_MODE !== "unconfigured";
}
