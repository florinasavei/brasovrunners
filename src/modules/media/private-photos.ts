import { createHash } from "node:crypto";
import { deleteBlob, type ListedBlob, listBlobs, putBlob, readBlob } from "@/infrastructure/azure/blobs";
import { azureProof } from "@/infrastructure/azure/identity";
import { env } from "@/shared/config/env";
import { DomainError } from "@/shared/errors/domain-error";
import { describeOriginal } from "./images";
import { MAX_ORIGINAL_BYTES } from "./limits";
import { azureContainer } from "./storage";

/**
 * «Poze private» (§1145): the club's photographs as they came out of the camera or the phone, in albums only its Administrators open
 * (`canKeepPrivatePhotos`), so that a post never again starts from a preview's pixels. The gallery's own pictures are another thing: made
 * light for the public and shown to anybody (`storage.ts`).
 *
 * They are in a container of the club's own on Azure that is open to nobody (`infra/pictures.bicep`, `private`); the site reads it as its
 * identity and hands each file out through `/api/admin/private-photos`, which asks the role every time. There is no table: an album is
 * the first part of its photographs' addresses, so it is there while it has one, and Azure's list is the only truth about what is kept.
 *
 *   originals/<album>/<mark>-<file name>         the bytes that came, with the photograph's pixels beside them
 *   previews/<album>/<mark>-<file name>.webp     the 640-pixel copy the album draws
 *
 * The mark is the beginning of the file's own hash: two cameras' `IMG_0001.JPG` are two photographs, and one sent twice is still one.
 */

/** A photograph's address: its album, and the mark and name it is kept under. */
export type PhotoAddress = { album: string; photo: string };
export type PrivatePhoto = PhotoAddress & { name: string; bytes: number; width: number; height: number; added: Date };
export type PrivateAlbum = { album: string; photos: number; bytes: number; lastAdded: Date };

const LONGEST_ALBUM = 80;
const LONGEST_NAME = 120;
const MARKED = /^[0-9a-f]{16}-(.+)$/;

/** A name as an address may carry it: no slash of either kind, nothing invisible, no dot or space at its end — so none of them is «..». */
function tidy(name: string, longest: number): string {
  const plain = name.normalize("NFC").replace(/[\\/]/g, "-").replace(/[\s\p{C}]+/gu, " ").trim();
  return Array.from(plain).slice(0, longest).join("").replace(/[. ]+$/, "");
}

/** The album a person typed or an address names, or null when nothing is left of it. */
export function albumNameOf(typed: string | null | undefined): string | null {
  return tidy(typed ?? "", LONGEST_ALBUM) || null;
}

/** The photograph a request names, or null when no upload could have given it that address: nothing else in the store is ever read or deleted. */
export function photoAddressOf(album: string | null, photo: string | null): PhotoAddress | null {
  const name = MARKED.exec(photo ?? "")?.[1];
  return album && photo && name && albumNameOf(album) === album && tidy(name, LONGEST_NAME) === name ? { album, photo } : null;
}

/** The name the photograph came with, its mark left out. */
export function fileNameOf({ photo }: PhotoAddress): string {
  return MARKED.exec(photo)?.[1] ?? photo;
}

type Kept = { body: Buffer; contentType: string };
type Store = {
  put(key: string, file: Kept, facts?: Record<string, string>): Promise<void>;
  get(key: string): Promise<Kept | null>;
  list(prefix: string): Promise<ListedBlob[]>;
  delete(key: string): Promise<void>;
};

/** A developer's computer and the tests: in memory, one for every route of the process (`globalThis`, as `storage.ts` says why), and gone with it. */
const inMemory: Map<string, Kept & ListedBlob> = ((globalThis as { __brPrivatePhotos?: Map<string, Kept & ListedBlob> }).__brPrivatePhotos ??= new Map());
const memoryStore: Store = {
  put: async (key, file, facts = {}) => void inMemory.set(key, { ...file, key, bytes: file.body.byteLength, created: new Date(), facts }),
  get: async (key) => inMemory.get(key) ?? null,
  list: async (prefix) => [...inMemory.values()].filter((file) => file.key.startsWith(prefix)),
  delete: async (key) => void inMemory.delete(key),
};

/** Null where there is no archive: its address is missing, or this host cannot prove who it is (Vercel's spare). */
function store(): Store | null {
  if (env.STORAGE_MODE === "local" || env.STORAGE_MODE === "fake") return memoryStore;
  const container = env.AZURE_PRIVATE_PHOTOS_BASE_URL ? azureContainer(env.AZURE_PRIVATE_PHOTOS_BASE_URL) : null;
  if (!container || !azureProof(null)) return null;
  return {
    put: (key, { body, contentType }, facts) => putBlob(container, key, body, contentType, "private, no-store", facts),
    get: (key) => readBlob(container, key),
    list: (prefix) => listBlobs(container, prefix),
    delete: (key) => deleteBlob(container, key),
  };
}

function opened(): Store {
  const there = store();
  if (!there) throw new Error("the private photographs have no place in this environment (SETUP.md §54)");
  return there;
}

export function hasPrivatePhotos(): boolean {
  return store() !== null;
}

const originalKey = ({ album, photo }: PhotoAddress) => `originals/${album}/${photo}`;
const previewKey = ({ album, photo }: PhotoAddress) => `previews/${album}/${photo}.webp`;

/** One album's photographs, or everybody's, in the order of their names: a phone and a camera both count them as they are taken. */
export async function listPrivatePhotos(album?: string): Promise<PrivatePhoto[]> {
  const files = await opened().list(album === undefined ? "originals/" : `originals/${album}/`);
  const byName = new Intl.Collator("ro", { numeric: true });
  return files
    .flatMap(({ key, bytes, created, facts }) => {
      const [, inAlbum, photo] = key.split("/");
      const address = photoAddressOf(inAlbum, photo);
      return address ? [{ ...address, name: fileNameOf(address), bytes, width: Number(facts.width), height: Number(facts.height), added: created }] : [];
    })
    .sort((one, other) => byName.compare(one.name, other.name));
}

/** The albums there are, the one that grew last first. */
export async function listPrivateAlbums(): Promise<PrivateAlbum[]> {
  const albums = new Map<string, PrivateAlbum>();
  for (const { album, bytes, added } of await listPrivatePhotos()) {
    const so = albums.get(album) ?? { album, photos: 0, bytes: 0, lastAdded: added };
    albums.set(album, { album, photos: so.photos + 1, bytes: so.bytes + bytes, lastAdded: added > so.lastAdded ? added : so.lastAdded });
  }
  return [...albums.values()].sort((one, other) => other.lastAdded.getTime() - one.lastAdded.getTime());
}

/** One photograph in, its bytes untouched. The original is first: whatever fails after it, sending the file again puts right. */
export async function addPrivatePhoto(input: { album: string | null; fileName: string | null; file: Buffer }): Promise<PhotoAddress> {
  const album = albumNameOf(input.album);
  const name = tidy(input.fileName ?? "", LONGEST_NAME);
  if (!album || !name) throw new DomainError("VALIDATION_ERROR", "the album and the photo each need a name");
  if (input.file.byteLength > MAX_ORIGINAL_BYTES) throw new DomainError("VALIDATION_ERROR", "the photo is too heavy");
  const { contentType, width, height, preview } = await describeOriginal(input.file);

  const address = { album, photo: `${createHash("sha256").update(input.file).digest("hex").slice(0, 16)}-${name}` };
  await opened().put(originalKey(address), { body: input.file, contentType }, { width: String(width), height: String(height) });
  await opened().put(previewKey(address), { body: preview, contentType: "image/webp" });
  return address;
}

export async function readPrivatePhoto(address: PhotoAddress, size: "original" | "preview"): Promise<Kept | null> {
  return opened().get(size === "original" ? originalKey(address) : previewKey(address));
}

/** The small copy first: should the second deletion fail, the photograph is still in its album, to be deleted again. */
export async function deletePrivatePhoto(address: PhotoAddress): Promise<void> {
  await opened().delete(previewKey(address));
  await opened().delete(originalKey(address));
}

export async function deletePrivateAlbum(album: string): Promise<void> {
  const photos = await listPrivatePhotos(album);
  for (let from = 0; from < photos.length; from += 8) await Promise.all(photos.slice(from, from + 8).map(deletePrivatePhoto));
}
