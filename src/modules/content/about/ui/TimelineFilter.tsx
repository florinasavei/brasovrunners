"use client";

import EventIcon from "@mui/icons-material/Event";
import GroupsIcon from "@mui/icons-material/Groups";
import ViewTimelineIcon from "@mui/icons-material/ViewTimeline";
import Box from "@mui/material/Box";
import { type ReactNode, useState } from "react";
import ChipPress from "@/shared/ui/ChipPress";

/** One filter over «Cronologie»: the id its rows carry, its words, and whose steps it shows — the club's own or an event's. */
export type TimelineFilterOption = { id: string; label: string; kind: "club" | "event" };

/** Each filter's glyph (§521): the group's, an event's; «Toate» wears the whole line's. */
const GLYPH = { club: GroupsIcon, event: EventIcon } as const;

/**
 * «Cronologie»'s filters (§1083): «Toate», then the club's own steps and each event the line names, one at a time. The line is the
 * server's, drawn whole; choosing a filter only hides, by the ids on its rows, the steps of the others and the years left with
 * none, and starts the rail at the first year still shown. With scripts off, the whole line stays.
 */
export function TimelineFilter({
  options,
  all,
  label,
  railStart,
  children,
}: {
  options: readonly TimelineFilterOption[];
  all: string;
  label: string;
  /** Where the rail starts on a year's row: the middle of its point, as on the line's first row. */
  railStart: number;
  children: ReactNode;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const chip = (id: string | null, words: string, kind: TimelineFilterOption["kind"] | null) => (
    <ChipPress key={id ?? ""} icon={kind ? GLYPH[kind] : ViewTimelineIcon} label={words} pressed={chosen === id} onPress={() => setChosen(id)} />
  );
  const hiding = Object.fromEntries(
    options.flatMap(({ id }) => [
      [`&[data-timeline-filter="${id}"] li[data-step-category]:not([data-step-category="${id}"])`, { display: "none" }],
      [`&[data-timeline-filter="${id}"] li[data-year-categories]:not([data-year-categories~="${id}"])`, { display: "none" }],
      [`&[data-timeline-filter="${id}"] li[data-year-categories~="${id}"]:not(li[data-year-categories~="${id}"] ~ li) > [data-year-row]::after`, { top: railStart }],
    ]),
  );
  return (
    <>
      <Box role="group" aria-label={label} data-testid="timeline-filters" sx={{ display: "flex", flexWrap: "wrap", columnGap: 1, mb: 1.5 }}>
        {chip(null, all, null)}
        {options.map((option) => chip(option.id, option.label, option.kind))}
      </Box>
      <Box data-timeline-filter={chosen ?? undefined} sx={hiding}>
        {children}
      </Box>
    </>
  );
}
