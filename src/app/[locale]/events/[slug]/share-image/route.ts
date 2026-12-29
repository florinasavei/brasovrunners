import { contentDisposition } from "@/shared/http/content-disposition";
import { getTranslations } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { eventShareImage } from "@/modules/events/share-image";
import { eventBySlugWithLastGood } from "@/modules/resilience/event-copy";
import { drawnInTurn } from "@/shared/drawn-in-turn";

/**
 * The event's picture as a file to save (`DECISIONS.md` §90): square, because Instagram takes no link and a post there is a picture
 * somebody uploads by hand; the wide one is the Open Graph picture itself. Public, like the event: it shows nothing the page does
 * not, and reads the same cached row (§333).
 *
 * Drawn once and kept, like the Open Graph one (§1129, amending §549): static, made on its first request, and a save of the event
 * expires it through the row's tag. It was drawn per request with an hour in the CDN, for a `?shape=` nothing links to; on Azure no
 * CDN stands in front, and every download took the server's one processor eight seconds. A literal, as Next requires:
 * `PUBLIC_PAGE_CEILING_SECONDS` (a test holds them together).
 */
export const dynamic = "force-static";
export const revalidate = 86400;

/** Made on its first request, never at build: no event is known before the database is asked (§549). */
export function generateStaticParams(): { locale: string; slug: string }[] {
  return [];
}

export async function GET(_request: Request, { params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  const known = routing.locales.find((candidate) => candidate === locale);
  const event = known ? await eventBySlugWithLastGood(known, slug) : undefined;
  if (!known || !event) return new Response("Not found", { status: 404 });
  const t = await getTranslations({ locale: known, namespace: "Event" });
  const image = await drawnInTurn(() => eventShareImage(event, known, "square", {
    type: t(`type.${event.type}`),
    cancelled: t("cancelled"),
    locationToBeAnnounced: t("locationToBeAnnounced"),
    dateToBeAnnounced: t("dateToBeAnnounced"),
    timeToBeAnnounced: t("timeToBeAnnounced"),
    t: (key, values) => t(key, values),
  }));
  // No Cache-Control of its own (§549): Next writes the static response's, and a save expires the kept copy.
  image.headers.set("Content-Disposition", contentDisposition("attachment", `${slug}-square.png`, "event"));
  return image;
}
