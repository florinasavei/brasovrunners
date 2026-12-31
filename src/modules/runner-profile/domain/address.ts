import { slugFromTitle } from "@/modules/content/events/ui/slug";

export const ADDRESS_SHAPE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** `ana-exemplu` (§1178; the owner: «nu-mi place că am acest sufix la nume»): the name and nothing else. The next one of the same name is `ana-exemplu-2`. */
export function nameAddress(name: string, nth = 1): string {
  const slug = slugFromTitle(name).slice(0, 60).replace(/-+$/, "") || "alergator";
  return nth === 1 ? slug : `${slug}-${nth}`;
}

/** On its first day an address ended in five drawn letters, `ana-exemplu-k3f9t` (§1176): the name in such a one, or null. No name ends in a digit, so none is taken for it. */
export function withoutDrawnLetters(address: string): string | null {
  return /^(.+)-(?=[a-z]*[2-9])[a-kmnp-z2-9]{5}$/.exec(address)?.[1] ?? null;
}
