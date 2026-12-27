import type { Locale } from "@/i18n/routing";
import { absoluteUrl } from "@/modules/events/share-links";

/**
 * The site's own share picture (`app/[locale]/opengraph-image.tsx`, §90), for a page that writes an `openGraph` of its own: Next
 * hands that picture down only to a page that writes none, so «Despre noi» and «Unelte» were shared with no picture (BR-REQ-052-02
 * criterion 8; §1147).
 */
export function siteShareImages(baseUrl: string, locale: Locale): { url: string; width: number; height: number; type: string }[] {
  return [{ url: absoluteUrl(baseUrl, `/${locale}/opengraph-image`), width: 1200, height: 630, type: "image/png" }];
}
