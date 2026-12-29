import { azureProof, azureToken } from "./identity";

/**
 * Pictures written to and deleted from the club's own Azure Blob Storage (§1142), with no password and no library: two requests of its
 * REST interface, signed with a token of the site's own identity (`identity.ts`), which may write in this one container and nowhere else.
 *
 * Reading asks for no token: the container's files are public one by one, as the bucket's are, and nobody can list them. So a host that
 * carries no identity of its own (Vercel's spare) still shows every picture, and only cannot take a new one.
 *
 * The club's private photographs (§1145) are in a container of their own that is open to nobody: `readBlob` and `listBlobs` ask as the site.
 */
export type BlobContainer = {
  /** `https://<account>.<Azure's host>/<container>`, from `AZURE_PICTURES_BASE_URL` or `AZURE_PRIVATE_PHOTOS_BASE_URL`: no host of Azure's is written here. */
  base: string;
  tenant: string;
  clientId: string;
};

const RESOURCE = "https://storage.azure.com";
const VERSION = "2023-11-03";
/** A token is good for an hour at least when it is given; the site asks again well before. */
const TOKEN_MS = 5 * 60_000;
const PATIENCE_MS = 30_000;

let kept: { token: string; clientId: string; until: number } | null = null;

export class AzureBlobError extends Error {
  constructor(what: string, reason: string) {
    super(`Azure Blob Storage did not ${what} (${reason})`);
    this.name = "AzureBlobError";
  }
}

async function token(container: BlobContainer, what: string, signal: AbortSignal, fetchImpl: typeof fetch): Promise<string> {
  if (kept && kept.clientId === container.clientId && Date.now() < kept.until) return kept.token;
  const proof = azureProof(null);
  if (!proof) throw new AzureBlobError(what, "no-identity");
  const answer = await azureToken({ tenant: container.tenant, clientId: container.clientId, resource: RESOURCE, proof, signal, fetchImpl });
  if (!answer.ok) throw new AzureBlobError(what, answer.reason);
  kept = { token: answer.token, clientId: container.clientId, until: Date.now() + TOKEN_MS };
  return answer.token;
}

const withoutSlash = (base: string) => base.replace(/\/+$/, "");

/** Each part of the key as an address writes it: a private photograph keeps the name it came with, spaces and accents included (§1145). */
export function blobUrl(base: string, key: string): string {
  return `${withoutSlash(base)}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

/** One signed request; asked once more with a new token when Azure says that the kept one is over. */
async function signed(container: BlobContainer, url: string, what: string, init: { method: string; headers?: Record<string, string>; body?: BodyInit }, fetchImpl: typeof fetch): Promise<Response> {
  const signal = AbortSignal.timeout(PATIENCE_MS);
  const ask = async () =>
    fetchImpl(url, {
      ...init,
      headers: {
        ...init.headers,
        authorization: `Bearer ${await token(container, what, signal, fetchImpl)}`,
        "x-ms-version": VERSION,
        "x-ms-date": new Date().toUTCString(),
      },
      signal,
    });
  const first = await ask();
  if (first.status !== 401) return first;
  kept = null;
  return ask();
}

/** Azure's own word for a refusal (`AuthorizationPermissionMismatch`), or the status. */
const reasonOf = (answer: Response) => answer.headers.get("x-ms-error-code") ?? String(answer.status);

/** `facts`: a few words or figures kept beside the file, which `listBlobs` gives back. */
export async function putBlob(container: BlobContainer, key: string, body: Buffer, contentType: string, cacheControl: string, facts: Record<string, string> = {}, fetchImpl: typeof fetch = fetch): Promise<void> {
  const answer = await signed(
    container,
    blobUrl(container.base, key),
    "take a picture",
    {
      method: "PUT",
      headers: {
        "x-ms-blob-type": "BlockBlob",
        "content-type": contentType,
        "x-ms-blob-cache-control": cacheControl,
        ...Object.fromEntries(Object.entries(facts).map(([name, value]) => [`x-ms-meta-${name}`, value])),
      },
      body: new Uint8Array(body),
    },
    fetchImpl,
  );
  if (!answer.ok) throw new AzureBlobError("take a picture", reasonOf(answer));
}

/** A file that is not there is as deleted as one that was. */
export async function deleteBlob(container: BlobContainer, key: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  const answer = await signed(container, blobUrl(container.base, key), "delete a picture", { method: "DELETE" }, fetchImpl);
  if (!answer.ok && answer.status !== 404) throw new AzureBlobError("delete a picture", reasonOf(answer));
}

/** Read as a visitor's browser does; null when there is none or Azure does not answer, as the bucket's own read says it. */
export async function getBlob(base: string, key: string, fetchImpl: typeof fetch = fetch): Promise<Buffer | null> {
  try {
    const answer = await fetchImpl(blobUrl(base, key), { signal: AbortSignal.timeout(PATIENCE_MS) });
    return answer.ok ? Buffer.from(await answer.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** A file of a private container, read as the site itself (§1145); null when there is none. */
export async function readBlob(container: BlobContainer, key: string, fetchImpl: typeof fetch = fetch): Promise<{ body: Buffer; contentType: string } | null> {
  const answer = await signed(container, blobUrl(container.base, key), "give a picture", { method: "GET" }, fetchImpl);
  if (answer.status === 404) return null;
  if (!answer.ok) throw new AzureBlobError("give a picture", reasonOf(answer));
  return { body: Buffer.from(await answer.arrayBuffer()), contentType: answer.headers.get("content-type") ?? "application/octet-stream" };
}

export type ListedBlob = { key: string; bytes: number; created: Date; facts: Record<string, string> };

const ENTITIES: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'", "&amp;": "&" };
/** What stands in one element of Azure's list, as it was before it was written into it; empty when the element is not there. */
const inside = (xml: string, element: string) =>
  (new RegExp(`<${element}>([^<]*)</${element}>`).exec(xml)?.[1] ?? "").replace(/&(lt|gt|quot|apos|amp);/g, (entity) => ENTITIES[entity]);

/** Every file whose key begins so (§1145), however many they are: Azure names five thousand at a time and says where to go on from. */
export async function listBlobs(container: BlobContainer, prefix: string, fetchImpl: typeof fetch = fetch): Promise<ListedBlob[]> {
  const found: ListedBlob[] = [];
  let next = "";
  do {
    const url = `${withoutSlash(container.base)}?restype=container&comp=list&include=metadata&prefix=${encodeURIComponent(prefix)}${next && `&marker=${encodeURIComponent(next)}`}`;
    const answer = await signed(container, url, "list its pictures", { method: "GET" }, fetchImpl);
    if (!answer.ok) throw new AzureBlobError("list its pictures", reasonOf(answer));
    const xml = await answer.text();
    for (const [, blob] of xml.matchAll(/<Blob>([\s\S]*?)<\/Blob>/g)) {
      const facts = /<Metadata>([\s\S]*?)<\/Metadata>/.exec(blob)?.[1] ?? "";
      found.push({
        key: inside(blob, "Name"),
        bytes: Number(inside(blob, "Content-Length")),
        created: new Date(inside(blob, "Creation-Time")),
        facts: Object.fromEntries([...facts.matchAll(/<(\w+)>/g)].map(([, name]) => [name, inside(facts, name)])),
      });
    }
    next = inside(xml, "NextMarker");
  } while (next);
  return found;
}

/** For the tests: forgets the kept token. */
export function forgetBlobToken(): void {
  kept = null;
}
