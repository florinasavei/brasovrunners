import LoginIcon from "@mui/icons-material/Login";
import Container from "@mui/material/Container";
import Typography from "@mui/material/Typography";
import { getTranslations } from "next-intl/server";
import { getCurrentAccount } from "@/modules/staff-identity/session";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import ButtonLink from "@/shared/ui/ButtonLink";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import { CLUB_SHORT_NAME } from "@/theme/brand";
import { DENSITY } from "@/theme/density";
import NotFound from "../../not-found";

/**
 * No page to read here (§1178), whatever the reason: nobody of that name has one, or it is kept to its owner, or it is the members' and
 * this visitor is signed out. The three read the same, for an address is a name; so a member who is signed out is told what to try.
 */
export default async function RunnerNotFound() {
  if (await getCurrentAccount()) return <NotFound />;
  const t = await getTranslations("RunnerProfile");
  return (
    <Container id="main" component="main" maxWidth="sm" sx={{ py: { xs: DENSITY.pagePadY, sm: 6 } }}>
      <Typography variant="h1" gutterBottom>
        {t("notHere")}
      </Typography>
      <Typography sx={{ mb: 2 }}>{t("notHereHelp", { short: CLUB_SHORT_NAME })}</Typography>
      <ButtonLink href={{ pathname: "/sign-in", query: { to: "members" } }} variant="contained" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }}>
        <LoginIcon aria-hidden="true" sx={glyphSx("medium")} />
        {t("signIn")}
      </ButtonLink>
    </Container>
  );
}
