import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { getTranslations } from "next-intl/server";
import { formatDay, formatTime } from "@/i18n/dates";
import type { Locale } from "@/i18n/routing";
import ArrowButtonLink from "@/shared/ui/ArrowButtonLink";
import { DENSITY } from "@/theme/density";
import { RUN_TYPES } from "../domain/event-type";
import type { PublicEvent } from "../repository";

/** What the box says of the next one: its kind, its name, its address and its start. */
export type NextRun = Pick<PublicEvent, "type" | "title" | "slug" | "startsAt" | "timezone">;

/**
 * «Următoarea alergare» at the top of a passed event's page (§1140; the owner, 2026-12-25, choosing it from a drawing): the day and
 * the hour, the name, and one button to its page. A weekly run's lasting address and every shared link of a past date open on a page
 * that says when the club runs next, where they said only that it was over. Which one it is, the page decides (`nextAfter`); an event
 * that is no run — a coffee's own next date — says «Următorul eveniment». The frame is the calendar's next-event panel's.
 *
 * A section with a name and no heading: it stands above the page's own `h1`.
 */
export default async function NextRunCallout({ event, locale }: { event: NextRun; locale: Locale }) {
  const t = await getTranslations("Event");
  const kind = RUN_TYPES.has(event.type) ? "run" : "event";
  const when = { locale, timeZone: event.timezone };
  return (
    <Box
      component="section"
      aria-label={t(`next.${kind}.title`)}
      data-testid="next-run"
      sx={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 1.5,
        p: 2,
        mb: { xs: DENSITY.sectionGap, sm: 3 },
        border: 1,
        borderColor: "divider",
        borderRadius: "16px",
        bgcolor: "background.paper",
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" color="text.secondary">
          {t(`next.${kind}.title`)}
        </Typography>
        <Typography variant="body1" sx={{ fontWeight: 700 }}>
          {formatDay(event.startsAt, when)} · {formatTime(event.startsAt, when)}
        </Typography>
        <Typography variant="body1" sx={{ overflowWrap: "anywhere" }}>
          {event.title}
        </Typography>
      </Box>
      <ArrowButtonLink href={{ pathname: "/events/[slug]", params: { slug: event.slug } }} label={t(`next.${kind}.open`)} data-testid="next-run-open" />
    </Box>
  );
}
