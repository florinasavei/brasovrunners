import { prepareImageUpload } from "./browser-shrink";

/** What came of sending one: kept and waiting for the save that puts it somewhere, or why not. */
export type SentPicture = { assetId: string; webUrl: string } | "failed" | "tooMany";

/** A member's picture (§1176, §1196), from their browser: shrunk there as every picture of the site is, then sent at once. One that no save puts anywhere is swept. */
export async function sendMemberPicture(file: File): Promise<SentPicture> {
  try {
    const prepared = await prepareImageUpload(file);
    const body = new FormData();
    body.append("file", prepared.blob, "picture.webp");
    const response = await fetch("/api/members/race-picture", { method: "POST", body });
    if (response.status === 429) return "tooMany";
    if (!response.ok) return "failed";
    const { assetId, src } = (await response.json()) as { assetId: string; src: string };
    return { assetId, webUrl: src };
  } catch {
    return "failed";
  }
}
