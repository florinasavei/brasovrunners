import type { Locale } from "@/i18n/routing";
import { offeredGroupRunDeclarationKey } from "@/modules/legal-documents/domain/keys";
import { cachedCurrentApprovedDocument } from "@/modules/public-cache/reads";
import { signingOpen } from "./domain";

/** What a card needs to know of an event to say «Semnează declarația» (§1094): the public read's own columns. */
export type DeclarationDoorEvent = {
  id: string;
  type: string;
  surface: string | null;
  offersGroupRunDeclaration: boolean;
  eventStatus: string;
  startsAt: Date | null;
};

/**
 * «Semnează declarația» outside the event's page (§1094 — the owner, 2026-12-09: «in general I want to make it more obvious to "Join"
 * and sign the declaration»): the events whose page draws the signing button now, by `DeclarationOffer`'s rule (§393) — the organizer
 * offered it, the run can still be signed for, and its kind of text and the privacy notice are both approved and in force in this
 * language. Read once for a page, never per card: the texts through the cached reads the page itself uses, one per kind, and nothing
 * at all while no event offers one. The rows are public ones, so published is the read's own guarantee.
 */
export async function readDeclarationDoors(events: readonly DeclarationDoorEvent[], locale: Locale, now: Date): Promise<ReadonlySet<string>> {
  const offered = events.flatMap((event) => {
    const key = offeredGroupRunDeclarationKey(event);
    const startsAt = event.startsAt;
    return key && startsAt && signingOpen({ ...event, startsAt, editorialStatus: "PUBLISHED" }, now) ? [{ id: event.id, key }] : [];
  });
  if (offered.length === 0) return new Set();
  // The signature takes an address and an identity document: no privacy notice in force, no button anywhere (§393).
  if (!(await cachedCurrentApprovedDocument("PRIVACY_NOTICE", locale, now))) return new Set();
  const kinds = [...new Set(offered.map((entry) => entry.key))];
  const inForce = await Promise.all(kinds.map(async (key) => ((await cachedCurrentApprovedDocument(key, locale, now)) ? key : null)));
  const approved = new Set(inForce.filter((key) => key !== null));
  return new Set(offered.filter((entry) => approved.has(entry.key)).map((entry) => entry.id));
}
