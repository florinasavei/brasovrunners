import Box from "@mui/material/Box";
import { getTranslations } from "next-intl/server";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { RSVP_BOX_ID } from "@/modules/rsvp/rsvp-box";
import { DENSITY } from "@/theme/density";
import CardDoor from "./CardDoor";

/**
 * «Vin!» and «Semnează declarația» on a run's page (§1094 — the owner, 2026-12-09: «in general I want to make it more obvious to "Join"
 * and sign the declaration»): two buttons where a race's «Înscrie-te» stands, under the facts. «Vin!» leads to the page's own «Vii?»
 * box (`#vin`, the last thing on the page, §836), which opens from the address (`OpenFoldFromHash`); «Semnează declarația» opens the
 * signing page, as the declaration offer's own button in «Condiții de participare» does. Each only while the page offers it, and
 * nothing when neither. The card's own button (`CardDoor`), so the card and the page read alike, and a plain anchor: an in-page
 * `#vin` fires the `hashchange` that opens the box, and no island.
 */
export default async function JoinButtons({ slug, locale, going, declaration }: { slug: string; locale: Locale; going: boolean; declaration: boolean }) {
  if (!going && !declaration) return null;
  const t = await getTranslations("Event");
  const signing = getPathname({ locale, href: { pathname: "/events/[slug]/declaration", params: { slug } } });
  return (
    <Box data-testid="join-buttons" sx={{ display: "flex", flexWrap: "wrap", columnGap: 1, mt: { xs: DENSITY.gapSm, sm: 2 } }}>
      {going && <CardDoor href={`#${RSVP_BOX_ID}`} label={t("rsvp.submit")} glyph="going" button />}
      {declaration && <CardDoor href={signing} label={t("groupRunDeclaration.button")} glyph="declaration" button />}
    </Box>
  );
}
