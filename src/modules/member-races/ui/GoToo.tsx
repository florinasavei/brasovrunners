import AddIcon from "@mui/icons-material/Add";
import ButtonLink from "@/shared/ui/ButtonLink";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import type { RaceWords } from "../words";

/** «Merg și eu»: the race's boxes, filled in with what it is. */
export default function GoToo({ query, race, t }: { query: Record<string, string>; race: string; t: RaceWords }) {
  return (
    <ButtonLink href={{ pathname: "/members-area/races", query }} variant="outlined" aria-label={t("goTooNamed", { race })} sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }}>
      <AddIcon aria-hidden="true" sx={glyphSx("medium")} />
      {t("goToo")}
    </ButtonLink>
  );
}
