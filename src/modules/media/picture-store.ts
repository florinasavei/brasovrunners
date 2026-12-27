/**
 * The two places a new picture may be kept (§1142; the owner, 2026-12-27: «by default it's claudflare but for events pictures and
 * galleries I want to choose between clodflare and azure blob»). Chosen beside the upload, as its quality is; Cloudflare unless said.
 * Where a stored picture is kept is written in its address (`ladder.ts#isAzureKeyPrefix`), so nothing else has to remember it.
 *
 * Imported by the browser: nothing here but words.
 */
export const PICTURE_STORES = ["cloudflare", "azure"] as const;
export type PictureStore = (typeof PICTURE_STORES)[number];
export const DEFAULT_PICTURE_STORE: PictureStore = "cloudflare";

/** Absent is Cloudflare; anything that is not one of the two is refused, not guessed at. */
export function parsePictureStore(value: unknown): PictureStore | null {
  if (value === null || value === undefined || value === "") return DEFAULT_PICTURE_STORE;
  return PICTURE_STORES.find((store) => store === value) ?? null;
}
