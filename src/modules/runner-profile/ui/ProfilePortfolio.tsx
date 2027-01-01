import SportsScoreIcon from "@mui/icons-material/SportsScore";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { getTranslations } from "next-intl/server";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import ChipLink from "@/shared/ui/ChipLink";
import { FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import { filterQuery, narrowed, type RaceFilter, readRaceFilter } from "../domain/filter";
import type { ProfileRace } from "../repository";
import { yearOf } from "../words";
import ProfileYear from "./ProfileYear";
import RaceFilters, { ROW_SX } from "./RaceFilters";

/**
 * «Portofoliu de curse» (§1178; the owner, 2026-12-31: «vreau tree view pe ani și filtre», «să fie gen portofoliu curse»): the races by
 * year, each year a fold, as pictures or as a list, and what narrows them. Every choice is a link: the page has an address for each, can
 * be sent as it stands, and works with no script.
 */
export default async function ProfilePortfolio({ races, query, address, editable, locale }: { races: readonly ProfileRace[]; query: { [name: string]: string | string[] | undefined } | undefined; address: string; editable: boolean; locale: Locale }) {
  const t = await getTranslations({ locale, namespace: "RunnerProfile" });
  const filter = readRaceFilter(query, races);
  const list = query?.view === "list";
  const at = (chosen: RaceFilter, asList: boolean) => getPathname({ locale, href: { pathname: "/runners/[address]", params: { address }, query: { ...(asList ? { view: "list" } : {}), ...filterQuery(chosen) } } });

  const shown = narrowed(races, filter);
  const years = [...new Set(shown.map(yearOf))];
  const narrowing = Object.keys(filterQuery(filter)).length > 0;
  return (
    <section aria-labelledby="profile-races" data-testid="profile-portfolio">
      <Box sx={{ ...ROW_SX, justifyContent: "space-between" }}>
        <Typography id="profile-races" variant="h2" sx={{ fontSize: "1.25rem", display: "flex", alignItems: "center", gap: 1 }}>
          <SportsScoreIcon aria-hidden="true" sx={{ ...FOLD_GLYPH_SX, color: "secondary.main" }} />
          {t("portfolio")}
        </Typography>
        <Box role="group" aria-label={`${t("pictures")} / ${t("list")}`} sx={ROW_SX}>
          <ChipLink href={at(filter, false)} label={t("pictures")} glyph="album" active={!list} current={list ? undefined : "page"} keepScroll />
          <ChipLink href={at(filter, true)} label={t("list")} glyph="view:list" active={list} current={list ? "page" : undefined} keepScroll />
        </Box>
      </Box>
      <RaceFilters races={races} filter={filter} at={(chosen) => at(chosen, list)} testId="profile-filters" locale={locale} />
      {years.length === 0 && (
        <Typography role="status" color="text.secondary">
          {t("noneLeft")}
        </Typography>
      )}
      {years.map((year, index) => (
        <ProfileYear key={year} year={year} races={shown.filter((race) => yearOf(race) === year)} all={races} open={index === 0 || narrowing} first={index === 0} list={list} editable={editable} locale={locale} t={t} />
      ))}
    </section>
  );
}
