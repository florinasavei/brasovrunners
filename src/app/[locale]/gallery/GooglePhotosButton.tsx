import type { ButtonProps } from "@mui/material/Button";
import { GLYPHS } from "@/modules/events/ui/glyphs";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { TAP_TARGET } from "@/shared/ui/tap-target";

const AlbumIcon = GLYPHS.album;

type Props = {
  href: string;
  /** «Vezi pozele pe Google Photos». */
  words: string;
  /** The album's title, where several of these stand on one page: a screen reader hears which one it is on. */
  album?: string;
} & Pick<ButtonProps, "variant" | "size" | "fullWidth">;

/** An album's photos where they live, in a new tab (§1050): on the album's own page and, since §1150, on its card. */
export default function GooglePhotosButton({ href, words, album, ...look }: Props) {
  return (
    <ButtonLink
      href={href as never}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={album && `${words}: ${album}`}
      {...look}
      sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }}
      data-testid="album-external-link"
    >
      <AlbumIcon aria-hidden="true" sx={glyphSx("medium")} />
      {words}
    </ButtonLink>
  );
}
