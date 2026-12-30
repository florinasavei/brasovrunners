import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import EditIcon from "@mui/icons-material/Edit";
import GavelIcon from "@mui/icons-material/Gavel";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { isRichTextEmpty, readRichText } from "@/modules/content/rich-text/domain/schema";
import RichText from "@/modules/content/rich-text/ui/RichText";
import { toCalendarEvent } from "@/modules/events/calendar";
import { datedOrNull } from "@/modules/events/domain/dated";
import { EVENT_LINK_KINDS, type EventLinkKind } from "@/modules/events/domain/links";
import { offersByItself } from "@/modules/events/domain/registration-cta";
import { registrationState } from "@/modules/events/domain/registration-window";
import { type Checkpoint, profileMarkers } from "@/modules/event-checkpoints/domain/checkpoint";
import { checkpointFinish, withCutoffClocks } from "@/modules/event-checkpoints/domain/start";
import type { ElevationProfileWords } from "@/modules/routes/elevation/ElevationProfile";
import type { ElevationProfileData } from "@/modules/routes/elevation/parse";
import { hasRouteSection } from "@/modules/events/domain/route-section";
import { isStorageConfigured } from "@/modules/media/storage";
import type { RouteMapWords } from "@/modules/events/ui/EventRoute";
import { googleCalendarUrl, outlookCalendarUrl } from "@/modules/events/ical";
import { instagramFileName } from "@/modules/events/instagram-share";
import type { PublicEventPage } from "@/modules/events/repository";
import { eventPageUrl } from "@/modules/events/share-links";
import DeclarationOffer from "@/modules/group-run-declarations/ui/DeclarationOffer";
import GroupRunSafetyRules from "@/modules/group-run-declarations/ui/GroupRunSafetyRules";
import { confirmationWindow } from "@/modules/registrations/domain/hold-deadlines";
import { windowDeadlineOf } from "@/modules/registrations/domain/unsigned-release";
import type { parseInterestOutcome } from "@/modules/registrations/interest-box";
import type { RsvpOutcome } from "@/modules/rsvp/rsvp-box";
import { RSVP_WHO_ID } from "@/modules/rsvp/rsvp-box";
import RsvpBox from "@/modules/rsvp/ui/RsvpBox";
import RsvpCount, { readRsvpsOf } from "@/modules/rsvp/ui/RsvpCount";
import VolunteerCallout from "@/modules/volunteers/ui/VolunteerCallout";
import RaffleCallout from "@/modules/volunteers/ui/RaffleCallout";
import VolunteersList from "@/modules/volunteers/ui/VolunteersList";
import RegistrationInterestForm from "@/modules/registrations/ui/RegistrationInterestForm";
import RegistrationSteps from "@/modules/registrations/ui/RegistrationSteps";
import type { EventForecast } from "@/modules/weather/domain/forecast";
import type { Deadlines } from "@/modules/deadlines/domain/deadlines";
import { LIVE_SEGMENT } from "@/i18n/live-twin";
import { env } from "@/shared/config/env";
import { FOLD_GLYPH_INLINE_SX, PUBLIC_FOLD_SX } from "@/shared/ui/disclosure";
import OpenFoldFromHash from "@/shared/ui/OpenFoldFromHash";
import { DENSITY } from "@/theme/density";
import { eventCalendarFileUrl } from "./CalendarAddress";
import EventAgeRule from "./EventAgeRule";
import EventCheckpoints from "./EventCheckpoints";
import EventDescription from "./EventDescription";
import EventFacts from "./EventFacts";
import EventLinks from "./EventLinks";
import EventPhotosNotice from "./EventPhotosNotice";
import EventProgramme from "./EventProgramme";
import EventRoute from "./EventRoute";
import GlyphChip from "./GlyphChip";
import { SURFACE_GLYPH, TYPE_GLYPH } from "./glyphs";
import PartnerOverline from "./PartnerOverline";
import RegistrationCta from "./RegistrationCta";
import JoinButtons from "./JoinButtons";
import NextRunCallout, { type NextRun } from "./NextRunCallout";
import type { PreviewDoor } from "./registration-door";
import ShareLinks from "./ShareLinks";
import EventFeedbackButton from "@/modules/feedback/ui/EventFeedbackButton";
import ResultsSection from "@/modules/results/ui/ResultsSection";
import { readEventResultsForPage } from "@/modules/results/public-page";
import { albumsOfEvent } from "@/modules/content/gallery/repository";
import { cachedPublishedAlbums } from "@/modules/public-cache/reads";
import { readOrWhileAway } from "@/modules/resilience/optional-read";
import { readDeclarationDoors } from "@/modules/group-run-declarations/doors";
import AlbumGrid from "@/app/[locale]/gallery/AlbumGrid";
import EventTabs, { type EventTabLinks, EventTabPanel } from "./EventTabs";
import StartList from "./StartList";
import { readStartListCount } from "./start-list-head";

/**
 * What only a page a visitor opens has (§549): the «Anunță-mă» box and how it answered, the
 * signer's own link to a group run's declaration, the start list's page. The preview before saving
 * (§579) has none of them — each reads the public cache or takes an address.
 */
export type EventPageVisit = {
  interestBox: boolean;
  interestOutcome: ReturnType<typeof parseInterestOutcome>;
  /** When the render a corrected address is timed from was made (§146). */
  interestRenderedAt: Date;
  /**
   * «Confirmă prezența» (§811, «Vin!» part 1): whether the page offers the answer — `rsvpOffered`, decided by the page from the one rule — and
   * how the typed form answered (`?vin=`). Absent in the preview before saving (§579): it takes an address and reads the public cache.
   */
  rsvpBox?: boolean;
  rsvpOutcome?: RsvpOutcome | null;
  rsvpRenderedAt?: Date;
  declaratie?: string;
  lista?: string;
  /**
   * «Căutăm voluntari: …» and the button to the volunteers' own page (§768, amending §754): the names of the roles that
   * still need people, in the page's language, or null when that page would answer 404 — the event takes no volunteers,
   * every role is full, or the privacy notice or the volunteer agreement in force does not describe them.
   */
  volunteers?: { roleNames: readonly string[]; clubOnly?: boolean } | null;
  /**
   * «Voluntarii» (§821): the club ticked «Lista voluntarilor e publică pe pagina evenimentului». The card decides the rest itself (the notice in force,
   * who ticked, the thirty days) and draws nothing when it must not; `offerOpen` is whether the volunteers' offer is open, for its one sentence
   * «Echipa de voluntari se formează.». A visit's page only, like the callout.
   */
  volunteersList?: { offerOpen: boolean } | null;
  /** The raffle's sign-up is open (§984): one calm link to its own page. A visit's page only, like the volunteers' callout. */
  raffle?: boolean;
  /** «Următoarea alergare» (§1140): what a passed event's page leads to, decided by the page (`nextAfter`); null while it has not passed or nothing is ahead. */
  nextRun?: NextRun | null;
};

/**
 * The editor's preview before saving (§579): the draft's door, counted without the public cache and
 * drawn disabled (`draftRegistrationDoor`), and the club's deadlines and family switch the five
 * steps are told with, read from the database rather than through the public cache.
 */
export type EventPagePreview = {
  door: PreviewDoor;
  /** And whether the terms in force carry the club's right to refuse (§636), from the database too. */
  steps: { deadlines: Deadlines; familyOpen: boolean; refusalOn: boolean };
};

function TypeGlyph({ type }: { type: keyof typeof TYPE_GLYPH }) {
  const Icon = TYPE_GLYPH[type];
  return <Icon aria-hidden="true" sx={{ fontSize: 18 }} />;
}

function SurfaceGlyph({ surface }: { surface: keyof typeof SURFACE_GLYPH }) {
  const Icon = SURFACE_GLYPH[surface];
  return <Icon aria-hidden="true" sx={{ fontSize: 18 }} />;
}

/**
 * **The event page's body, as a visitor reads it** — moved out of `app/[locale]/events/[slug]/page.tsx`
 * (§579) so the editor's preview before saving draws the page with the very components, in the very
 * order, the page does, from an event the save has not written yet (`content/events/draft-preview.tsx`):
 * one page, two callers, never a second copy that drifts (§187's lesson, where the preview once drew
 * the description five blocks higher than the page).
 *
 * The page reads the event (its cache, its last good copy, a members' session) and hands it here with
 * `visit`; the preview hands the draft with `previewDoor` and no `visit` — so it draws the door
 * disabled, and nothing that reads the public cache or takes an address: no «Anunță-mă», no
 * declaration to sign, no start list.
 */
export default async function EventPageView({
  event,
  locale,
  slug,
  now,
  weather,
  membersOnly,
  editHref = null,
  visit,
  preview,
  checkpoints = [],
  elevation = null,
}: {
  event: PublicEventPage;
  /** The route's checkpoints (§757), read by the caller through the public cache; none draws no section. */
  checkpoints?: readonly Checkpoint[];
  /** The route's elevation profile (§802), read by the caller from the GPX (the public cache's `cachedRouteElevation`); null draws no chart. */
  elevation?: ElevationProfileData | null;
  locale: "ro" | "en";
  slug: string;
  now: Date;
  /** The forecast for the start (§402), read by the caller; null outside the seven days. */
  weather: EventForecast | null;
  /** A members' event read for a members' session (§552). */
  membersOnly: boolean;
  /** The staff edit button's address (§135), the live twin's alone. */
  editHref?: string | null;
  visit?: EventPageVisit;
  /** The preview before saving (§579): what the page otherwise reads from the public cache. */
  preview?: EventPagePreview;
}) {
  const previewDoor = preview?.door;
  const t = await getTranslations("Event");
  const replacedBySlug = event.replacedBySlug;
  // Each kind of link's own word in this language (§332), for the route section and "Linkuri și fișiere" alike.
  const linkKindLabels = Object.fromEntries(EVENT_LINK_KINDS.map((kind) => [kind, t(`links.kinds.${kind}`)])) as Record<EventLinkKind, string>;
  const dated = datedOrNull(event);
  // The one entry the file, the feed and the calendar row's add links all read (§107, §159).
  /*
    «Vin! → <page>#vin» and «N vin până acum» in the add links' description (§815, §822): from the one read of the answers the page makes
    — the box below is handed the same (`rsvps`), so there is no second read — and only where the page draws the box (`visit.rsvpBox`, the
    one rule `rsvpOffered`, decided by the page): not in the preview, not on a members' event, not once the start has passed, not while
    the database is away (`null`). Then the entry carries the count exactly as the `.ics` file and the feed do, and the Google and Outlook
    links, which read the same entry, say the same thing.
  */
  const rsvpsRead = visit?.rsvpBox && !membersOnly ? await readRsvpsOf(event.id) : undefined;
  // «Vin!» and «Semnează declarația» at the top (§1094): the box's own condition, and the declaration offer's (none while away). Not
  // for a visit from the signer's own link (§523): the offer below says what that link's declaration is, and whether to sign again.
  const joinGoing = Boolean(visit?.rsvpBox && !membersOnly);
  const joinDeclaration =
    dated !== null &&
    visit !== undefined &&
    !visit.declaratie &&
    (await readOrWhileAway(() => readDeclarationDoors([dated], locale, now), new Set<string>())).has(dated.id);
  const coming = rsvpsRead ? new Map([[event.id, rsvpsRead.count]]) : undefined;
  const calendarEntry = dated ? toCalendarEvent(dated, locale, now, coming ? { coming } : {}) : null;
  /*
    «N vin · vezi cine» in the facts (§825; the owner, 2026-10-19: «„Cine vine" trebuie să fie mai vizibil»): the number the fold with the names
    has on its bar, and the fold's own anchor. On a turn-up event the box offers: the page's one read of the answers above (`rsvpsRead`, the
    same the box and the calendar links are handed) — nothing while the database is away (`null`) or nobody has confirmed. Otherwise on a race
    whose public list is drawn (the very condition of the `StartList` below): the list's own title number (`readStartListCount`, the one
    function the list reads its headline from — never a count of its own), `null` where the numbers are kept private. Only for an event still
    to be held (scheduled, its start ahead: the reading `rsvpOffered` gives the turn-up branch and the weather row's `goingAhead` gives the
    facts) — a cancelled or past race keeps its list but says no «N vin». Never in the preview before saving, nor on a members' event.
  */
  const whoComes = visit?.rsvpBox && !membersOnly
    ? rsvpsRead && rsvpsRead.count > 0
      ? { count: rsvpsRead.count, members: rsvpsRead.members ?? 0, href: `#${RSVP_WHO_ID}` }
      : null
    : dated && !membersOnly && visit && event.eventStatus === "SCHEDULED" && dated.startsAt.getTime() > now.getTime()
      ? await readStartListCount(dated).then((count) => (count !== null && count > 0 ? { count, href: "#start-list-title" } : null))
      : null;
  /*
    The tabs (§1049): «Clasament» once the published results have a row — the section's own read (`readEventResultsForPage`, the public
    cache, so the section below reads it again for nothing) —, «Galerie foto» with a published album of this event or of another date of
    its series (§1144, `albumsOfEvent`: the gallery's own cached list, filtered here). A visit's page only, never a members' event (§552) or the preview before saving (§579); while the
    database is away, neither.
  */
  const resultsTab =
    dated && !membersOnly && visit ? ((await readOrWhileAway(() => readEventResultsForPage(dated, now), null))?.rows.length ?? 0) > 0 : false;
  const albums = visit && !membersOnly ? albumsOfEvent(await readOrWhileAway(() => cachedPublishedAlbums(locale), []), event) : [];
  const tabs: EventTabLinks = [
    { key: "descriere", label: t("tabs.descriere") },
    ...(resultsTab ? [{ key: "clasament" as const, label: t("tabs.clasament") }] : []),
    ...(albums.length > 0 ? [{ key: "galerie" as const, label: t("tabs.galerie") }] : []),
  ];
  return (
    <>
      <Stack direction="row" spacing={2} sx={{ mb: { xs: DENSITY.gapSm, sm: 2 }, alignItems: "center", justifyContent: "space-between" }}>
        <Typography variant="body2">
          {/* A left arrow before the words, and a pencil in the staff edit button (§469). */}
          <Link href="/events" style={{ display: "inline-flex", alignItems: "center", gap: 4, minHeight: 44 }}>
            <ArrowBackIcon aria-hidden="true" data-testid="back-arrow" sx={{ fontSize: 18 }} />
            {t("backToEvents")}
          </Link>
        </Typography>
        {editHref && (
          <Button component="a" href={editHref} variant="outlined" size="small" sx={{ minHeight: 44, gap: 1 }}>
            <EditIcon aria-hidden="true" data-testid="edit-glyph" sx={{ fontSize: 18 }} />
            {t("editInBackoffice")}
          </Button>
        )}
      </Stack>

      {/* Stated in words, not only by colour — BR-REQ-070-03 criterion 3. */}
      {event.eventStatus === "CANCELLED" && (
        <Alert severity="error" sx={{ mb: { xs: DENSITY.gapSm, sm: 3 } }}>
          {t("cancelledNotice")}
          {/* «Înlocuit de» (§1094): the event held in its place, one press away — published in this language, or not said. */}
          {replacedBySlug && event.replacedByTitle && (
            <>
              {" "}
              {t.rich("replacedNotice", {
                title: event.replacedByTitle,
                link: (chunks) => <Link href={{ pathname: "/events/[slug]", params: { slug: replacedBySlug } }}>{chunks}</Link>,
              })}
            </>
          )}
        </Alert>
      )}
      {/* The race is over (§82): said in words, and registration hides itself below. */}
      {event.eventStatus === "COMPLETED" && (
        <Alert severity="info" sx={{ mb: { xs: DENSITY.gapSm, sm: 3 } }}>
          {t("completedNotice")}
        </Alert>
      )}
      {/* «Următoarea alergare» (§1140): on a passed event's page, first: the reader came too late for this one. */}
      {visit?.nextRun && <NextRunCallout event={visit.nextRun} locale={locale} />}
      {/* «Spune-ne cum a fost» once it is over (§676), under the line that says so; a visit's page only —
          the preview before saving reads no public cache. Never on a members' event (§552): the form's
          picker and title are public, so it would open on «Altceva» and the club would lose the event. */}
      {visit && !membersOnly && <EventFeedbackButton event={{ ...event, slug }} locale={locale} now={now} />}

      {/* What it is, and — when the club has said — what it is run on (`DECISIONS.md` §61),
          each with its glyph (§112); the words stay, the glyphs decorate. Then, for an event held
          with a partner, the handshake and the generic "Colaborare" / "Partnership"
          marker (§367, amended §375, §379) — the marker the listing card and the calendar wear, which
          never names a partner. The line wraps rather than overflowing a phone, and the small "·"
          before the marker stays at the end of the line it follows. */}
      <Typography variant="overline" color="text.secondary" sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 0.75, rowGap: 0 }}>
        <TypeGlyph type={event.type} />
        {t(`type.${event.type}`)}
        {event.surface && (
          <>
            <span aria-hidden="true">·</span>
            <SurfaceGlyph surface={event.surface} />
            {t(`surface.${event.surface}`)}
          </>
        )}
        <PartnerOverline event={event} />
      </Typography>
      {/* An edition apart (§168): the same badge the card and the hero wear, above the
          title where the overline already says what kind of event this is. */}
      {(event.isSpecial || membersOnly) && (
        <Box sx={{ mt: 1, display: "flex", flexWrap: "wrap", gap: 0.5 }}>
          {event.isSpecial && <GlyphChip glyph="special" color="secondary" label={t("special")} />}
          {/* For the members alone (§552): said on the page the member opened, never elsewhere. */}
          {membersOnly && <GlyphChip glyph="membersOnly" color="primary" label={t("membersOnly")} />}
        </Box>
      )}

      <Typography variant="h1" gutterBottom>
        {event.title}
      </Typography>

      {/* «Clasament» (§809) under the title while it has no row yet: nothing to see — at most the silent clock that refreshes the page
          while the race runs (§985). Once it has rows it is the «Clasament» tab below (§1049). */}
      {dated && !membersOnly && visit && !resultsTab && <ResultsSection event={dated} />}

      {/*
        «Descriere | Clasament | Galerie foto» (§1049; the owner, 2026-11-22: «aici vreau așa: tab-uri: Descriere, Clasament și Galerie
        Foto»): everything below the title is «Descriere», the tab the page opens on; «Clasament» only once the published results have
        a row, «Galerie foto» only with a published album of this event or of its series (§1144) — the album's card, a link to its page. With the description
        alone there is no row of tabs and the page is as it was.
      */}
      <EventTabs tabs={tabs}>
        <EventTabPanel tab="descriere" tabs={tabs} label={t("tabs.label")}>
          {/* The description, in the slot the editor's order implies (§187): the long one when it has
              words, the summary otherwise, and then a wordless long description's picture. Shared
              with the preview so the two cannot show it in different places. */}
          <EventDescription bodyJson={event.bodyJson} excerptJson={event.excerptJson} excerpt={event.excerpt} />

          <Divider sx={{ my: { xs: DENSITY.gapSm, sm: 3 } }} />
          {/* The page's own facts (§168, §356): grouped by question, the route and the cost as pills,
              the address under the place. */}
          <EventFacts event={event} now={now} stacked weather={weather} whoComes={whoComes} />

          {/* The photographs notice and the group run's self-declaration were here, under the facts;
              since §498 they sit in «Condiții de participare», with the rules, after the programme. */}

          {/* The way in to the registration lifecycle, or the sentence saying why there is none. */}
          {/* In the preview before saving (§579) the draft's door, its button disabled. */}
          <RegistrationCta event={event} now={now} previewDoor={previewDoor} />
          {/* «Vin!» and «Semnează declarația» where a race's «Înscrie-te» stands (§1094): a run with no registration offers them here. */}
          <JoinButtons slug={slug} locale={locale} going={joinGoing} declaration={joinDeclaration} />

          {/* «Cine vine (N)» of a race (§32, §250; moved up by §825 — the owner, 2026-10-19: «am citit în „zig-zag" și am sărit peste secțiune»): the public
              list, right under the registration card — it was under «Condiții de participare», near the bottom. (A turn-up event's two bars are the last thing on the page, since 2026-10-20.)
              Nothing at all unless this event publishes one (BR-REQ-039-01); nobody registers before the date is announced (§533), so an undated
              event has no list; nor a members' event (§552), where the public list would be a public disclosure on a page that is not public; nor
              the preview (§579): the list reads the public cache, and a draft has nobody on it. */}
          {dated && !membersOnly && visit && <StartList event={dated} page={visit.lista} />}

          {/* «Căutăm voluntari: …» and «Vreau să fiu voluntar» (§754, §768), right under «Cine vine» (the owner, 2026-11-03: «ar trebui
              să fie mai sus un pic, fix sub cine vine»; it was after the programme): one line and one button to the volunteers' own
              page — the form is no longer here. A visit's page only, and only where that page would answer 200 (the page decides,
              from the one read both share) — the preview before saving reads no public cache and takes no name. */}
          {visit?.volunteers && !membersOnly && <VolunteerCallout slug={slug} roleNames={visit.volunteers.roleNames} clubOnly={visit.volunteers.clubOnly === true} />}

          {/* «Înscrie-te la tombolă» (§984): one calm link while the raffle's sign-up is open — the page decides, from the one gate. */}
          {visit?.raffle && !membersOnly && <RaffleCallout slug={slug} />}

          {/* «Voluntarii» (§821), right after: a fold closed on arrival like «Condiții de participare», the names and roles of the confirmed volunteers who
              ticked «Vreau să apar pe lista publică a voluntarilor» — only where the club made the list public and the notice in force describes it (the card
              asks, from the public cache, and draws nothing otherwise). A visit's page only; never on a members' event, never in the preview before saving. */}
          {visit?.volunteersList && !membersOnly && (
            <VolunteersList eventId={event.id} locale={locale} startsAt={event.startsAt} offerOpen={visit.volunteersList.offerOpen} now={now} />
          )}

          {/* "Tell me when registration opens" (§146), under the date, only while the window is ahead
              and the notice that describes it is approved. A corrected address is timed from the
              render the person is correcting, not from the redirect. */}
          {visit?.interestBox && (
            <RegistrationInterestForm
              locale={locale}
              slug={slug}
              renderedAt={visit.interestRenderedAt}
              outcome={visit.interestOutcome}
            />
          )}

          {/* The whole journey in five steps, folded — for the person deciding whether to press (§91). */}
          {event.registrationMode === "INTERNAL" && registrationState(event, now) === "OPEN" && (
            <Box sx={{ mt: { xs: DENSITY.gapSm, sm: 2 } }}>
              <RegistrationSteps
                folded
                reminderHoursBefore={event.reminderHoursBefore}
                // The waiting list's step speaks of a full event, places counted (`0`): the organizers' words while none reaches the line by itself (§908).
                byItself={offersByItself(event, 0)}
                settings={preview?.steps}
                window={
                  (() => {
                    // "Confirm a week before" only while that week is ahead (§104).
                    const w = dated && confirmationWindow(dated);
                    return dated && w && w.opensAt.getTime() > now.getTime()
                      ? {
                          opensDays: event.confirmationOpensDaysBefore,
                          deadlineDays: event.confirmationDeadlineDaysBefore,
                          // «Eliberează singur locurile nesemnate la termen» (§914): the unsigned place goes at the deadline.
                          releases: event.releasesUnsignedAtDeadline === true && windowDeadlineOf(dated) !== null,
                        }
                      : null;
                  })()
                }
              />
            </Box>
          )}

          {/* Facebook and WhatsApp take the link; Instagram takes the picture (§90). */}
          <Box sx={{ mt: { xs: DENSITY.gapSm, sm: 2 } }}>
            <ShareLinks
              url={eventPageUrl(env.APP_BASE_URL, locale, slug)}
              title={event.title}
              imageHref={`/${locale}/events/${slug}/share-image`}
              fileName={instagramFileName(slug)}
              // A members' event is not shared (§552): its link opens for members, its pictures for nobody.
              shareable={!membersOnly}
              calendar={
                dated && calendarEntry ? {
                  // A members' file is the twin's, per request (§552): the static one reads the public row alone.
                  icsHref: membersOnly ? `/${locale}/${LIVE_SEGMENT}/events/${slug}/calendar.ics` : `/${locale}/events/${slug}/calendar.ics`,
                  // The event's own five doors (§767): Google's and the two Outlooks' add links, built from `calendarEntry`.
                  googleUrl: googleCalendarUrl(calendarEntry, { locale, t }),
                  outlookUrl: outlookCalendarUrl(calendarEntry, { locale, t }, "personal"),
                  outlookWorkUrl: outlookCalendarUrl(calendarEntry, { locale, t }, "work"),
                  // The file's address to copy (§674): not for a members' event, whose file opens only with a member's session.
                  fileAddress: membersOnly ? undefined : eventCalendarFileUrl(env.APP_BASE_URL, locale, slug),
                } : undefined
              }
            />
          </Box>

          {/* The address is not repeated here: it is the second line of "Unde" in the facts above
              (§356), under the place's name, which is the one link to the map. */}

          {/* "Traseul" (§387), under `#route`: the route / training description with the route's own
              links first — the route link, the GPX, the map. The facts' route row points here. Not
              between the facts and the registration button, which stays where a phone finds it; the
              first section after them. Nothing at all when this language has no description. */}
          <EventRoute
            descriptionJson={event.routeDescriptionJson}
            links={event.links}
            routeUrl={event.routeUrl}
            routeMaps={event.routeMaps}
            routeGpx={event.routeGpx}
            locale={locale}
            heading={t("routeSection")}
            openRouteLabel={t("openRoute")}
            kindLabels={linkKindLabels}
            mapWords={t.raw("routeMaps") as RouteMapWords}
            profile={
              // «Arată profilul traseului pe pagină» (§802, §805): the chart needs the club's tick as well as a GPX that parses.
              elevation && event.showRouteProfile !== false
                ? {
                    data: elevation,
                    // The route's length as the club typed it: the chart spans it, so a pin's kilometre and the line agree.
                    distanceMeters: event.distanceMeters ?? null,
                    markers: profileMarkers(checkpoints, locale),
                    words: t.raw("profile") as ElevationProfileWords,
                  }
                : null
            }
          />

          {/* «Puncte pe traseu» (§757), under `#checkpoints`: right under the route's maps, the kilometre,
              what there is and the cut-off of each point, and the finish when the event has a time limit.
              Nothing at all when the club has put none. */}
          <EventCheckpoints
            checkpoints={withCutoffClocks(checkpoints, dated)}
            finish={dated ? checkpointFinish(dated) : { km: null, limit: null, minutes: null }}
            locale={locale}
          />

          {/* "Linkuri și fișiere" (§332), under `#links`: right after the route's facts and the map,
              because most of them are the route again — the GPX, a map — and before the programme.
              With a route section, the GPX and the map are drawn there instead (§387). Nothing at all
              when the event has none left to show. */}
          <EventLinks
            links={event.links}
            locale={locale}
            heading={t("links.heading")}
            kindLabels={linkKindLabels}
            routeSection={hasRouteSection(event, isStorageConfigured())}
          />

          {/* The programme (§96, §117), under `#schedule`: the timed rows, then the text. */}
          <EventProgramme scheduleItems={event.scheduleItems} scheduleJson={event.scheduleJson} timeZone={event.timezone} heading={t("schedule")} />

          {/*
            «Condiții de participare» / "Participation rules" (§498; the owner, 2026-09-27): the
            rules, the minimum age (§505), the photographs notice and a group run's self-declaration, in that order, under one
            fold, closed on arrival, right after the programme. Every event page has one: the photographs notice
            is on all of them (§421), so the fold is never empty.

            A native `<details>` in the start list's outlined shape (`StartList`), working without
            JavaScript; its title is a real `h2` inside the `<summary>`, so it stays in a screen
            reader's list of headings while the fold is shut (§336), and the parts under it are
            `h3`s. The emails, the calendar entry and the registration form link `#rules`, and a group
            run's page is reached at `#declaratie`: a full navigation to either opens the fold through
            the browser's own ancestor-details reveal, and `OpenFoldFromHash` (§336, the backoffice's
            island, mounted here too) opens it for the browsers that do not and for the registration
            form's client-side link, which never runs that algorithm.
          */}
          <Box component="section" aria-labelledby="conditions-title" sx={{ mt: { xs: DENSITY.sectionGap, sm: 4 } }}>
            <Box
              component="details"
              id="conditions"
              data-testid="conditions-fold"
              sx={PUBLIC_FOLD_SX}
            >
              <Box component="summary">
                <Typography component="h2" id="conditions-title" variant="h2" sx={{ fontSize: "1.25rem" }}>
                  <GavelIcon aria-hidden sx={FOLD_GLYPH_INLINE_SX} />
                  {t("conditions.heading")}
                </Typography>
              </Box>

              {/* The rules (§96), under `#rules` — the anchor the emails and the declaration point at. */}
              {!isRichTextEmpty(readRichText(event.rulesJson)) && (
                <Box component="section" id="rules" aria-labelledby="rules-title" sx={{ mt: 1 }}>
                  <Typography component="h3" id="rules-title" variant="h3" sx={{ fontSize: "1.0625rem", mb: 1 }}>
                    {t("rules")}
                  </Typography>
                  <RichText body={event.rulesJson} />
                </Box>
              )}

              {/* The minimum age (§505; §329, §410): set in the editor's «Regulamentul» for every type,
                  so it is read here with the rules rather than as a row of the facts. Nothing for no
                  minimum where nobody registers here. */}
              <EventAgeRule event={event} />

              {/* A group run's safety rules (§556): the essentials the optional declaration names, for
                  everybody who comes, signed or not — above the declaration. Nothing on any other type. */}
              <GroupRunSafetyRules event={event} />

              {/* Photographs are a legitimate-interest processing, so every event page — not only the
                  gallery — says how to object (§323; the photographs amendment's item 6). */}
              <EventPhotosNotice />

              {/* A group run's self-declaration (§393), at `#declaratie`, last: only where the
                  organizer offered it and the club has approved the text of its surface. */}
              {/* `?declaratie=` is the signer's own link from their copy (§523): «Ai semnat deja…», read only from it. */}
              {/* Nothing to sign for while the date is to be announced (§533). */}
              {/* Not in the preview before saving (§579): the offer reads the approved texts through the public cache. */}
              {dated && visit && <DeclarationOffer event={dated} locale={locale} slug={slug} now={now} viewToken={visit.declaratie} />}
            </Box>
            <OpenFoldFromHash />
          </Box>

          {/* «Clasament» (§809, race results part 2), under `#clasament`, after the participation rules (the start list is above, since §825): a race's published results, and
              nothing at all — no heading, no «în curând» — unless the Administrator published them, the notice and the terms in force
              describe them, the race has started and the public list's period is not over — or, past it, the notice keeps the ranking by
              race number (§1153) — (`readEventResultsForPage`). The same three
              conditions as the list above, and not in the preview before saving (§579): a draft has no results, and the section reads
              the public cache. Nor a members' event (§552): the results are a public disclosure, and this page is not public. */}
          {/* «Clasament» moved up, right under the title (§1031). */}

          {/* «Confirmă prezența» (§811) and «Cine vine (N)» — `#vin` and `#cine-vine`, two closed bars together, the LAST thing on the
              event page (§825 amended; the owner, 2026-10-20: «adică trebuie să fie ultima chestie de pe site»): after the route, the checkpoints,
              the links, the programme, the volunteers, «Condiții de participare» and the results, whatever the event fills in — just before the
              footer. Only while the page decided the answer is offered (`rsvpOffered`), and never in the preview before saving (§579) or on a
              members' event (§552). Both are handed the one read. The facts' «N vin · vezi cine» and the calendar and email links reach them by
              their anchors, wherever they stand. */}
          {visit?.rsvpBox && !membersOnly && (
            <>
              <RsvpBox locale={locale} slug={slug} eventId={event.id} renderedAt={visit.rsvpRenderedAt ?? now} outcome={visit.rsvpOutcome ?? null} rsvps={rsvpsRead} declaration={joinDeclaration} />
              <RsvpCount eventId={event.id} rsvps={rsvpsRead} />
            </>
          )}
        </EventTabPanel>
        {dated && resultsTab && (
          <EventTabPanel tab="clasament" tabs={tabs} label={t("tabs.label")}>
            <ResultsSection event={dated} inTab />
          </EventTabPanel>
        )}
        {albums.length > 0 && (
          <EventTabPanel tab="galerie" tabs={tabs} label={t("tabs.label")}>
            <AlbumGrid albums={Promise.resolve(albums)} notice />
          </EventTabPanel>
        )}
      </EventTabs>
    </>
  );
}
