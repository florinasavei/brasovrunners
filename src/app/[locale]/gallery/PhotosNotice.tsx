import EmailOutlinedIcon from "@mui/icons-material/EmailOutlined";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Typography from "@mui/material/Typography";
import { getTranslations } from "next-intl/server";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { TAP_TARGET } from "@/shared/ui/tap-target";

/**
 * How to have a photograph taken down (§323), beside the album: above the gallery's albums, beside an album's Google Photos button
 * and after the cards of an event's «Galerie foto». A box with a question for its title and a button since 2026-12-30 (the owner:
 * «vreau să fie nota mai vizibilă, lângă album») — as a grey line it was there and nobody saw it. Photographs are a
 * legitimate-interest processing, so the way to object is said where they are: a message, no reason asked.
 */
export default async function PhotosNotice() {
  const t = await getTranslations("Gallery");
  return (
    <Alert severity="info" role="note" data-testid="photos-notice">
      <AlertTitle component="p" sx={{ fontWeight: 700 }}>
        {t("photosNoticeTitle")}
      </AlertTitle>
      <Typography variant="body2">{t("photosNotice")}</Typography>
      <ButtonLink href="/contact" variant="outlined" size="small" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX, mt: 1 }}>
        <EmailOutlinedIcon aria-hidden="true" sx={glyphSx("small")} />
        {t("photosNoticeButton")}
      </ButtonLink>
    </Alert>
  );
}
