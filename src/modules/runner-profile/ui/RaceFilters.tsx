import TuneIcon from "@mui/icons-material/Tune";
import Box from "@mui/material/Box";
import type { SvgIconProps } from "@mui/material/SvgIcon";
import { getTranslations } from "next-intl/server";
import type { ComponentType, ReactNode } from "react";
import type { Locale } from "@/i18n/routing";
import ChipLink from "@/shared/ui/ChipLink";
import { type Filtered, filterQuery, NO_RACE_FILTER, type RaceChoice, type RaceFilter, raceChoices } from "../domain/filter";

export const ROW_SX = { display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 0.5 } as const;

/** Choices of one kind, under the picture of what they do, which says its name on a hover: two kinds one under the other are told apart. */
export function ChoiceRow({ glyph: Glyph, label, testId, children }: { glyph: ComponentType<SvgIconProps>; label: string; testId: string; children: ReactNode }) {
  return (
    <Box role="group" aria-label={label} sx={{ display: "grid", gridTemplateColumns: "20px minmax(0, 1fr)", columnGap: 1 }} data-testid={testId}>
      <Box component="span" title={label} sx={{ display: "grid", placeItems: "center", height: 44, color: "text.secondary" }}>
        <Glyph aria-hidden="true" sx={{ fontSize: 20 }} />
      </Box>
      <Box sx={ROW_SX}>{children}</Box>
    </Box>
  );
}

/**
 * What narrows a runner's races (§1178), on their page and at their own «Curse alergate» (§1191): every choice a link, so each has an address
 * and works with no script. Of a few races there is nothing to narrow. `byYear`: the years too, where no fold holds them.
 */
export default async function RaceFilters({ races, filter, byYear = false, at, testId, locale }: { races: readonly Filtered[]; filter: RaceFilter; byYear?: boolean; at: (chosen: RaceFilter) => string; testId: string; locale: Locale }) {
  const [t, tEvents] = await Promise.all([getTranslations({ locale, namespace: "RunnerProfile" }), getTranslations({ locale, namespace: "Events" })]);
  const { kinds, distances, best, years } = raceChoices(races, filter);
  const chip = (word: string, { on, count }: RaceChoice, chosen: Partial<RaceFilter>) => (
    <ChipLink key={word} href={at({ ...filter, ...chosen })} label={`${word} · ${count}`} glyph={on ? "done" : undefined} active={on} closeMark={on} keepScroll ariaLabel={on ? `${tEvents("filter.remove")}: ${word}` : undefined} />
  );
  const chips = [
    ...(byYear ? years.map((one) => chip(one.value, one, { year: one.on ? null : one.value })) : []),
    ...kinds.map((one) => chip(one.label.charAt(0).toLocaleUpperCase(locale) + one.label.slice(1), one, { kind: one.on ? null : one.value })),
    ...best.map((one) => chip(t("withBest"), one, { best: !one.on })),
    ...distances.map((one) => chip(tEvents(`filter.distance.${one.value}`), one, { distance: one.on ? null : one.value })),
  ];
  const narrowing = Object.keys(filterQuery(filter)).length > 0;
  if (!narrowing && (races.length <= 3 || chips.length === 0)) return null;
  return (
    <ChoiceRow glyph={TuneIcon} label={t("filters")} testId={testId}>
      {chips}
      {narrowing && <ChipLink href={at(NO_RACE_FILTER)} label={tEvents("filter.clear")} keepScroll />}
    </ChoiceRow>
  );
}
