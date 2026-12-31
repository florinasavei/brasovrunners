import { randomInt } from "node:crypto";
import { slugFromTitle } from "@/modules/content/events/ui/slug";

/** No letter that reads as another on a phone: no l, o, 0, 1. */
const LETTERS = "abcdefghijkmnpqrstuvwxyz23456789";
const DRAWN = 5;
export const ADDRESS_SHAPE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** `ana-exemplu-k3f9t` (§1176): the name, so a friend sees whose link it is, and five drawn letters, so nobody finds a page by trying names. */
export function newProfileAddress(name: string): string {
  const drawn = Array.from({ length: DRAWN }, () => LETTERS[randomInt(LETTERS.length)]).join("");
  const slug = slugFromTitle(name).slice(0, 60).replace(/-+$/, "");
  return slug ? `${slug}-${drawn}` : drawn;
}
