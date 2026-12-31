import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { routing } from "@/i18n/routing";
import { publicProfile } from "@/modules/runner-profile/public-page";
import { profileCard } from "@/modules/runner-profile/share-image";

/**
 * The picture under a runner's link (§1180; BR-REQ-038-01), for a page anybody may open and for no other: one kept to the zone, to
 * oneself or stopped answers like one that never was, whoever asks. The address carries the picture's version only so that a messenger
 * that kept an older one asks again; what is drawn is always the page as it is now. Never kept by a cache on the way (`private-paths.ts`).
 */
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ locale: string; address: string; version: string }> }) {
  const { locale, address } = await params;
  const found = hasLocale(routing.locales, locale) ? await publicProfile(getDb(), address, locale) : null;
  if (!found || !hasLocale(routing.locales, locale)) return new Response("Not found", { status: 404 });
  const card = await profileCard(found, locale, await getTranslations({ locale, namespace: "RunnerProfile" }));
  return new Response(new Uint8Array(card), { headers: { "Content-Type": "image/jpeg", "Content-Length": String(card.length) } });
}
