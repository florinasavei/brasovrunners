import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import EditNoteIcon from "@mui/icons-material/EditNote";
import EventBusyIcon from "@mui/icons-material/EventBusy";
import SentimentDissatisfiedIcon from "@mui/icons-material/SentimentDissatisfied";
import SentimentNeutralIcon from "@mui/icons-material/SentimentNeutral";
import SentimentSatisfiedIcon from "@mui/icons-material/SentimentSatisfied";
import SentimentVeryDissatisfiedIcon from "@mui/icons-material/SentimentVeryDissatisfied";
import SentimentVerySatisfiedIcon from "@mui/icons-material/SentimentVerySatisfied";
import SwapHorizIcon from "@mui/icons-material/SwapHoriz";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import MuiLink from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound, redirect, unstable_rethrow } from "next/navigation";
import type { ComponentType } from "react";
import { CLUB_TIME_ZONE, formatDay } from "@/i18n/dates";
import { getPathname, Link } from "@/i18n/navigation";
import { type Locale, routing } from "@/i18n/routing";
import { feedbackRoads } from "@/modules/feedback/roads";
import {
  aliasRedirect,
  BRANCH_SLUG,
  BRANCH_FIELDS,
  defaultAudience,
  FEEDBACK_AUDIENCES,
  type FeedbackAudience,
  feedbackFieldId,
  FEEDBACK_ERROR_SUMMARY_ID,
  FEEDBACK_LINE_MAX,
  FEEDBACK_QUERY,
  FEEDBACK_TEXT_MAX,
  type FeedbackBranch,
  type FeedbackField,
  effectiveFeedbackSettings,
  namedModeFor,
  offeredBranches,
  parseFeedbackError,
  parseFeedbackErrorFields,
  PICKER_FUTURE_DAYS,
  PICKER_PAST_DAYS,
  pickerOrder,
  RATINGS,
  readFeedbackQuery,
  safetyMessageMayLeaveByGmail,
  safetyMessageSeenByMailboxReaders,
  sentReader,
  STOPPED_REASONS,
  wizardStep,
} from "@/modules/feedback/domain/branches";
import { chipSlug, GENERAL_VALUE, initialChipFor, pickerFilters, pickerKind, type PickerOption } from "@/modules/feedback/domain/event-picker";
import { dayKey } from "@/modules/events/domain/calendar";
import BranchChoice, { BranchGlyphTile } from "@/modules/feedback/ui/BranchChoice";
import FeedbackAddressSync from "@/modules/feedback/ui/FeedbackAddressSync";
import EventPickerFilter from "@/modules/feedback/ui/EventPickerFilter";
import { branchLabelLang } from "@/modules/feedback/ui/branch-glyph";
import IdentityChoice from "@/modules/feedback/ui/IdentityChoice";
import {
  cachedBotCheckSiteKey,
  cachedContactFormReaches,
  cachedFeedbackFormsDescribed,
  cachedFeedbackFormsNamedDescribed,
  cachedFeedbackOffer,
  cachedFeedbackSafetyGmailDescribed,
  cachedPublishedEventsBetween,
} from "@/modules/public-cache/reads";
import { parseInterestSince } from "@/modules/registrations/interest-box";
import { readFormDraft } from "@/modules/registrations/form-draft";
import BotCheck from "@/modules/registrations/ui/BotCheck";
import { BOT_CHECK_ERROR_ATTRIBUTE, BOT_CHECK_SLOT_SX } from "@/modules/registrations/domain/turnstile-widget";
import DayField from "@/modules/training/ui/DayField";
import CheckboxField from "@/shared/ui/CheckboxField";
import SubmitButton from "@/shared/ui/SubmitButton";
import { INLINE_TAP_TARGET, TAP_TARGET } from "@/shared/ui/tap-target";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import { DISCLOSURE_SX, FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import { DENSITY } from "@/theme/density";
import { submitFeedbackAction } from "./actions";
import { SAFETY_PROGRAMME } from "@/theme/brand";

type Search = {
  tip?: string;
  eveniment?: string;
  data?: string;
  filtru?: string;
  sent?: string;
  catre?: string;
  error?: string;
  fields?: string;
  since?: string;
};

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Search>;
};

/** Per request: the draft cookie, the step in the address and the outcome of a press. */
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Tell" });
  // The description says a name may be given only where the form takes one (§801): while the notice in force names it.
  const named = (await orNull(() => cachedFeedbackFormsNamedDescribed(new Date()))) === true;
  // A form, not content: kept out of the index, like the pages a link opens.
  return { title: t("title"), description: t(named ? "intro" : "introAnonymous"), robots: { index: false, follow: false } };
}

const fieldId = feedbackFieldId;

const FACES: Readonly<Record<(typeof RATINGS)[number], ComponentType<{ "aria-hidden"?: boolean | "true"; sx?: object }>>> = {
  1: SentimentVeryDissatisfiedIcon,
  2: SentimentDissatisfiedIcon,
  3: SentimentNeutralIcon,
  4: SentimentSatisfiedIcon,
  5: SentimentVerySatisfiedIcon,
};

const DAY_MS = 24 * 60 * 60_000;

/** The start of `now`'s UTC day, so the picker's cached range is one key per day, not one per request. */
function dayStart(at: Date): Date {
  return new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()));
}

/**
 * «Spune-ne ceva» / "Tell us something" (§676; BR-REQ-070-04) — one door from `/contact`, one
 * server-rendered wizard with no client state beyond the form.
 *
 * Step 1 «Despre ce e vorba?» is a `GET` form: one card per branch the club switched on, each around
 * its native radio, and «Continuă» — the branch is `?tip=` in the address, so the back button works.
 * Step 2, every branch's form, opens with «Anonim» / «Cu nume și prenume» and, named, «Cine să afle?»
 * (§678) — while the notice in force names `{{feedbackFormsNamed}}`; anonymous only until then. One branch on is
 * that branch's form straight away; none on, or the privacy notice in force not describing the forms,
 * is a 404 (and no door on `/contact`). Each form posts to `submitFeedbackAction`; a refusal comes
 * back here with the boxes named in `?fields=` and what was typed in the sealed draft (§142), never
 * in the address (AGENTS.md §14.5).
 */
export default async function FeedbackPage({ params, searchParams }: Props) {
  const { locale: raw } = await params;
  if (!hasLocale(routing.locales, raw)) notFound();
  const locale: Locale = raw;
  setRequestLocale(locale);

  const search = await searchParams;
  // A link from before Girl Zone's address was `girl-zone` (§772: `?tip=siguranta`, a sent email's, a
  // printed one) lands on the same form at the new address — a GET only, every other word of the query kept.
  const moved = aliasRedirect(getPathname({ locale, href: "/contact/feedback" }), search);
  if (moved) redirect(moved);
  const now = new Date();
  const t = await getTranslations("Tell");

  // Tolerant of an outage like every read on the contact page (§281): no answer is no door.
  const [offered0, described, safetyGmailDescribed, namedDescribedRead] = await Promise.all([
    orNull(() => cachedFeedbackOffer()),
    orNull(() => cachedFeedbackFormsDescribed(now)),
    orNull(() => cachedFeedbackSafetyGmailDescribed(now)),
    orNull(() => cachedFeedbackFormsNamedDescribed(now)),
  ]);
  // Whether the form takes a name at all (§678): the intro and the form's words follow it, so the page never offers one it cannot take (§801).
  const namedDescribed = namedDescribedRead === true;
  // The settings as they act (§772): Girl Zone's road is Gmail only while the notice in force says so, and the words below follow it.
  const offer = offered0 ? effectiveFeedbackSettings(offered0, safetyGmailDescribed === true) : null;
  // By Gmail, the message is in the club's mailbox and its Sent folder: «doar la …» would not be true (§772).
  const safetyByGmail = offer ? safetyMessageSeenByMailboxReaders(offer) : false;
  // Or only when Mailgun is down, by the club's tick: «doar la …» would not be true then either (§778).
  const safetyFallback = offer ? safetyMessageMayLeaveByGmail(offer, safetyGmailDescribed === true, feedbackRoads()) : false;
  // The three ordinary branches only where the SMTP road exists (`CONTACT_FORM_MODE`), as «Scrie-ne» draws no form without one.
  const offered = offer ? offeredBranches(offer, described === true, feedbackRoads()) : [];
  const query = readFeedbackQuery(search);
  const sentBranch = Object.entries(BRANCH_SLUG).find(([, slug]) => slug === search.sent)?.[0] as FeedbackBranch | undefined;
  const step = wizardStep(offered, sentBranch ?? query.branch);
  if (step.kind === "none") notFound();

  const path = getPathname({ locale, href: "/contact/feedback" });
  const contactPath = getPathname({ locale, href: "/contact" });
  const safetyName = offer?.safety.name ?? "";

  // The named mode (§678): only while the notice in force names it, and then whom a named message may reach.
  let identity: Identity | null = null;
  if (step.kind === "form" && offer) {
    const clubFallback = namedDescribed && step.branch === "safety" ? (await orNull(() => cachedContactFormReaches())) === true : false;
    identity = namedModeFor(step.branch, offer, namedDescribed, { ...feedbackRoads(), clubFallback });
  }

  return (
    // `md`, not `sm` (§693; the owner, 2026-10-10: «I need this to be wider»): step 1's four cards, two
    // a row from `sm`, no longer wrap every sentence onto four lines; a phone is unchanged.
    <Container id="main" component="main" maxWidth="md" sx={{ py: { xs: DENSITY.pagePadY, sm: 3 } }}>
      {/* A button with its arrow, a thumb's height (§693; the owner: «the back link to have an icon and be
          bigger»); a plain `<a>`, so the page keeps its one island. Pulled left by its own padding, so the
          arrow lines up with the heading. */}
      <Button
        component="a"
        href={contactPath}
        variant="text"
        data-testid="feedback-back"
        sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX, ml: -1, mb: 1, px: 1, fontSize: "1rem", textTransform: "none" }}
      >
        <ArrowBackIcon aria-hidden="true" sx={glyphSx("medium")} />
        {t("backToContact")}
      </Button>
      <Typography variant="h1" gutterBottom>
        {t("title")}
      </Typography>

      {sentBranch && offered.includes(sentBranch) ? (
        <>
        <Alert severity="success" role="status" data-testid="feedback-sent">
          <AlertTitle>{t("sent.title")}</AlertTitle>
          {/* Who got it (§678): the safety person — her form's own reader, or the one a named message chose — or the club. */}
          {sentReader(sentBranch, search.catre) === "person" ? t(safetyByGmail ? "sent.safetyGmail" : safetyFallback ? "sent.safetyFallback" : "sent.safety", { name: safetyName }) : t("sent.body")}
        </Alert>
        {/* A way on after the send (§693): another message, from the wizard's first step. */}
        <Button
          component="a"
          href={path}
          variant="outlined"
          size="large"
          fullWidth
          data-testid="feedback-send-another"
          sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX, mt: 3 }}
        >
          <EditNoteIcon aria-hidden="true" sx={glyphSx("large")} />
          {t("sendAnother")}
        </Button>
        </>
      ) : step.kind === "choose" ? (
        <ChooseStep branches={step.branches} path={path} query={query} t={t} named={namedDescribed} />
      ) : (
        <BranchForm
          branch={step.branch}
          single={step.single}
          locale={locale}
          search={search}
          query={query}
          now={now}
          safetyName={safetyName}
          safetyByGmail={safetyByGmail}
          safetyFallback={safetyFallback}
          identity={identity}
        />
      )}
    </Container>
  );
}

type T = Awaited<ReturnType<typeof getTranslations<"Tell">>>;

/** The named mode, when the notice in force offers it (§678): whom a named message on this branch may reach. */
type Identity = { audiences: FeedbackAudience[] };

/**
 * Step 1: one card per branch on (`BranchChoice`), and «Continuă» — a `GET`, so `?tip=` is the step;
 * the branch `?tip=` named stays chosen, else the first.
 */
function ChooseStep({
  branches,
  path,
  query,
  t,
  named,
}: {
  branches: FeedbackBranch[];
  path: string;
  query: ReturnType<typeof readFeedbackQuery>;
  t: T;
  /** The notice in force lets a name be given: the intro says so; otherwise it says the message is anonymous (§801). */
  named: boolean;
}) {
  const chosen = query.branch && branches.includes(query.branch) ? query.branch : branches[0];
  return (
    <>
      <Typography variant="body1" color="text.secondary" sx={{ mb: 2 }}>
        {t(named ? "intro" : "introAnonymous")}
      </Typography>
      <form method="get" action={path} data-testid="feedback-choose">
        {/* The event, the day and the chip a link chose ride on to the form, unread until it draws. */}
        {query.eventSlug && <input type="hidden" name={FEEDBACK_QUERY.event} value={query.eventSlug} />}
        {query.date && <input type="hidden" name={FEEDBACK_QUERY.date} value={query.date} />}
        {chipSlug(query.chip) && <input type="hidden" name={FEEDBACK_QUERY.chip} value={chipSlug(query.chip) ?? ""} />}
        <BranchChoice branches={branches} chosen={chosen} />
        <Button type="submit" variant="contained" size="large" fullWidth sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX, mt: 3 }}>
          {t("choose.next")}
          <ArrowForwardIcon aria-hidden="true" sx={glyphSx("large")} />
        </Button>
      </form>
    </>
  );
}

/** One branch's form, posted to the action; a refusal's boxes and words come back from the draft. */
async function BranchForm({
  branch,
  single,
  locale,
  search,
  query,
  now,
  safetyName,
  safetyByGmail,
  safetyFallback,
  identity,
}: {
  branch: FeedbackBranch;
  single: boolean;
  locale: Locale;
  search: Search;
  query: ReturnType<typeof readFeedbackQuery>;
  now: Date;
  safetyName: string;
  safetyByGmail: boolean;
  safetyFallback: boolean;
  identity: Identity | null;
}) {
  const t = await getTranslations("Tell");
  const error = parseFeedbackError(search.error);
  const rejected = parseFeedbackErrorFields(search.fields);
  const invalid = new Set<FeedbackField>(rejected);
  const draft = error ? await readFormDraft() : null;
  const kept = (name: string): string | undefined => draft?.[name];
  const siteKey = await orNull(() => cachedBotCheckSiteKey());
  // The corrected form is timed from the render it corrects (§146's `since`); a first render from now.
  const renderedAt = (error ? parseInterestSince(search.since, now) : null) ?? now;
  const fields = BRANCH_FIELDS[branch];

  // The picker (§676): published events of every kind, the last 90 days and the next 30, the held ones first.
  const withEvent = fields.includes("event");
  const withDate = fields.includes("date");
  const from = new Date(dayStart(now).getTime() - PICKER_PAST_DAYS * DAY_MS);
  const to = new Date(dayStart(now).getTime() + (PICKER_FUTURE_DAYS + 1) * DAY_MS);
  const events = withEvent ? pickerOrder((await orNull(() => cachedPublishedEventsBetween(locale, from, to))) ?? [], now) : [];
  // A slug the club does not publish simply leaves «Altceva» selected — no 404, no error.
  const chosenEvent = kept("event") ?? (query.eventSlug && events.some((event) => event.slug === query.eventSlug) ? query.eventSlug : "");
  const ratingTyped = kept("rating") ?? "";
  const reasonsTyped = new Set((kept("reasons") ?? "").split(",").filter(Boolean));
  // The reasons' fold opens on arrival only when a refusal brought something back into it (`fold.ts`'s «refused»).
  const reasonsOpen = reasonsTyped.size > 0 || Boolean(kept("reasonOther")) || invalid.has("reasons") || invalid.has("reasonOther");
  // «Anonim» unless the refused post had chosen the name (§678), and its «Cine să afle?».
  const named = identity !== null && kept("identity") === "named";
  const audienceKept = FEEDBACK_AUDIENCES.find((answer) => answer === kept("audience"));

  const box = (name: FeedbackField, help?: string) => ({
    id: fieldId(name),
    name,
    error: invalid.has(name),
    helperText: invalid.has(name) ? t("errors.field") : help,
    defaultValue: kept(name) ?? "",
  });
  // The picker's rows as plain data (§680): «Altceva» first, then the events, each with its kind and its
  // day — the native select draws them, and the filtering island receives them as they are.
  const pickerOptions: PickerOption[] = withEvent
    ? [
        { value: GENERAL_VALUE, label: t("eventGeneral"), kind: "other", day: null, when: null },
        ...events.map((event) => {
          const timeZone = event.timezone ?? CLUB_TIME_ZONE;
          return {
            value: event.slug,
            label: event.title,
            kind: pickerKind(event.type),
            day: event.startsAt ? dayKey(event.startsAt, timeZone) : null,
            when: event.startsAt ? formatDay(event.startsAt, { locale, timeZone, style: "short", position: "continues" }) : null,
          };
        }),
      ]
    : [];
  // The native select, exactly as before: what a browser without JavaScript posts, and what the island stands in for.
  const nativePicker = (
    <TextField
      {...box("event")}
      defaultValue={chosenEvent}
      select
      label={t("event")}
      fullWidth
      slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
    >
      {pickerOptions.map((option) => (
        <option key={option.value || "general"} value={option.value}>
          {option.when ? `${option.label} — ${option.when}` : option.label}
        </option>
      ))}
    </TextField>
  );
  // The chip yields to an event it would hide, and is «Toate» whenever the chips are not drawn (§716).
  const chip = initialChipFor(pickerOptions, chosenEvent, query.chip);
  // What «Schimbă tipul mesajului» carries to the other branch: this form's own choice where it has the picker —
  // the event the list holds, the chip after it yielded — and the address's words as they came, unread, where it
  // has none (a suggestion has no picker, and a slug the other form may read must not be lost on the way).
  const carriedEvent = withEvent ? chosenEvent : query.eventSlug;
  const carriedChip = withEvent ? chip : query.chip;
  const otherBranches = single
    ? null
    : getPathname({
        locale,
        href: {
          pathname: "/contact/feedback",
          query: {
            ...(carriedEvent ? { [FEEDBACK_QUERY.event]: carriedEvent } : {}),
            ...(query.date ? { [FEEDBACK_QUERY.date]: query.date } : {}),
            ...(chipSlug(carriedChip) ? { [FEEDBACK_QUERY.chip]: chipSlug(carriedChip) } : {}),
          },
        },
      });

  return (
    <>
      {/* The glyph the visitor chose on step 1, beside the branch's name. */}
      {/* The glyph and the name on the left; «Schimbă tipul mesajului» on the right, or under them on a
          narrow phone (§693; the owner, of the old «Alt tip de mesaj» under the send button: «not clear what
          it does, not clearly visible»). Only when there is another branch to go to. */}
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 2, rowGap: 1, mb: 1 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
          <BranchGlyphTile branch={branch} />
          <Typography variant="h2" lang={branchLabelLang(branch, locale)} sx={{ fontSize: "1.35rem", m: 0 }}>
            {t(`branches.${branch}.label`, { safetyName: SAFETY_PROGRAMME[locale] })}
          </Typography>
        </Box>
        {otherBranches && (
          <Button
            component="a"
            href={otherBranches}
            variant="outlined"
            data-testid="feedback-other-branches"
            data-feedback-switch=""
            sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX, ml: { sm: "auto" }, textTransform: "none" }}
          >
            <SwapHorizIcon aria-hidden="true" sx={glyphSx("medium")} />
            {t("otherBranches")}
          </Button>
        )}
      </Box>
      {branch === "safety" ? (
        // Above the form, in the person's language (§676): who reads it, and that the site keeps it only until it leaves —
        // and, when a named report may go to the club instead (§678), that the sender chooses then.
        <Alert severity="info" icon={false} sx={{ mb: 2 }} data-testid="feedback-safety-reader">
          {t(`safety.${identity?.audiences.includes("club") ? "readerChoice" : "reader"}${safetyByGmail ? "Gmail" : safetyFallback ? "Fallback" : ""}`, { name: safetyName })}
        </Alert>
      ) : (
        <Typography variant="body1" color="text.secondary" sx={{ mb: 2 }}>
          {t(`branches.${branch}.intro`)}
        </Typography>
      )}

      {error && (
        <Alert severity="error" id={FEEDBACK_ERROR_SUMMARY_ID} role="alert" tabIndex={-1} sx={{ mb: 2 }}>
          <AlertTitle>{t("errors.title")}</AlertTitle>
          {error === "VALIDATION_ERROR" && rejected.length > 0 ? (
            <>
              {t("errors.fieldsIntro")}
              <Box component="ul" sx={{ m: 0, mt: 1, pl: 3 }}>
                {rejected.map((name) => (
                  <li key={name}>
                    <MuiLink href={`#${fieldId(name)}`}>{t(`fieldNames.${name}`)}</MuiLink>
                  </li>
                ))}
              </Box>
            </>
          ) : error === "LIMITED" ? (
            t("errors.limited")
          ) : error === "UNAVAILABLE" ? (
            t("errors.unavailable")
          ) : (
            t("errors.generic")
          )}
        </Alert>
      )}

      <form action={submitFeedbackAction} id="feedback-form" data-testid={`feedback-form-${BRANCH_SLUG[branch]}`}>
        {/* The event and the day picked go into the address (§716), so the link can be shared with them chosen —
            only on a form that has one of the two boxes; a suggestion has neither, and its address stays as it came. */}
        {(withEvent || withDate) && <FeedbackAddressSync formId="feedback-form" />}
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="branch" value={branch} />
        {/* Bots fill every field; a human never sees or fills this one. */}
        <input
          type="text"
          name="honeypot"
          autoComplete="off"
          tabIndex={-1}
          aria-hidden="true"
          style={{ position: "absolute", left: "-9999px", width: 1, height: 1 }}
        />
        <input type="hidden" name="renderedAt" value={renderedAt.toISOString()} />
        <Stack spacing={2}>
          {/*
            The very first thing (§678): anonymous, the default, or with one's name — only while the notice
            in force says a name may be given; until then the form is anonymous only, with no way back.
          */}
          {!identity && (
            // Anonymous only (the notice in force does not yet name a name, §678): no radios, so one line says it, in the radio's own words (§801).
            <Typography variant="body1" data-testid="feedback-anonymous-only">
              {t("identity.anonymous")} — {t("identity.anonymousHint")}
            </Typography>
          )}
          {identity && (
            <IdentityChoice
              withPhone={fields.includes("contact")}
              named={named}
              invalid={invalid}
              kept={kept}
              safetyName={safetyName}
              safetyByGmail={safetyByGmail}
              safetyFallback={safetyFallback}
              audiences={identity.audiences}
              audience={audienceKept && identity.audiences.includes(audienceKept) ? audienceKept : defaultAudience(branch)}
            />
          )}
          {withEvent &&
            (pickerFilters(pickerOptions) ? (
              // A long list (§680): the island takes the select's place once it runs, and posts the same `event`.
              <EventPickerFilter
                id={fieldId("event")}
                name="event"
                options={pickerOptions}
                selected={chosenEvent}
                initialChip={chip}
                error={invalid.has("event")}
                helperText={invalid.has("event") ? t("errors.field") : undefined}
                words={{
                  label: t("event"),
                  search: t("eventFilter.search"),
                  noMatch: t("eventFilter.noMatch"),
                  open: t("eventFilter.open"),
                  close: t("eventFilter.close"),
                  kinds: t("eventFilter.kinds"),
                  chips: { all: t("eventFilter.chips.all"), special: t("eventFilter.chips.special"), group: t("eventFilter.chips.group") },
                }}
              >
                {nativePicker}
              </EventPickerFilter>
            ) : (
              nativePicker
            ))}
          {withDate && (
            <DayField
              id={fieldId("date")}
              name="date"
              required={false}
              label={t("date")}
              help={t("dateHelp")}
              refusal={invalid.has("date") ? t("errors.field") : undefined}
              defaultValue={kept("date") ?? query.date ?? ""}
              locale={locale}
            />
          )}
          {fields.includes("rating") && (
            <Box component="fieldset" id={fieldId("rating")} sx={{ border: 0, m: 0, p: 0 }}>
              <Typography component="legend" variant="body1" sx={{ mb: 1 }}>
                {t("rating.legend")}
              </Typography>
              {/* Five columns at every width (§693): at 320 pixels the five faces wrapped four and one;
                  a label longer than its column («Foarte bine») takes a second line instead. */}
              <Box sx={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: 0.75, maxWidth: 480 }}>
                {RATINGS.map((rating) => {
                  const Face = FACES[rating];
                  return (
                    <Box
                      key={rating}
                      component="label"
                      sx={{
                        ...TAP_TARGET,
                        minWidth: 0,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 0.25,
                        px: 0.25,
                        py: 0.5,
                        textAlign: "center",
                        border: 1,
                        borderColor: "divider",
                        borderRadius: 1,
                        cursor: "pointer",
                        "&:has(input:checked)": { borderColor: "primary.main", bgcolor: "action.selected" },
                        "&:has(input:focus-visible)": { outline: 2, outlineColor: "primary.main", outlineStyle: "solid" },
                      }}
                    >
                      <input
                        type="radio"
                        name="rating"
                        value={String(rating)}
                        defaultChecked={ratingTyped === String(rating)}
                        style={{ position: "absolute", opacity: 0, width: 1, height: 1 }}
                      />
                      <Face aria-hidden="true" sx={{ fontSize: 28 }} />
                      <Typography component="span" variant="caption" sx={{ lineHeight: 1.2, overflowWrap: "anywhere" }}>
                        {t(`rating.faces.${rating}`)}
                      </Typography>
                    </Box>
                  );
                })}
              </Box>
            </Box>
          )}
          <TextField
            {...box("message", t(`messageHelp.${branch}`, { max: String(FEEDBACK_TEXT_MAX) }))}
            label={t(`message.${branch}`)}
            required
            multiline
            minRows={5}
            fullWidth
            slotProps={{ htmlInput: { maxLength: FEEDBACK_TEXT_MAX } }}
          />
          {/*
            «Dacă nu mai vii, ne spui de ce?» folded (§693): six boxes and a line are for the few who stopped
            coming, and open they were half the form on a phone. A native `<details>`, no island; it opens by
            itself when a refusal brought back a tick or a word in it, or named one of its boxes.
          */}
          {fields.includes("reasons") && (
            <Box
              component="details"
              open={reasonsOpen || undefined}
              data-testid="feedback-reasons"
              sx={DISCLOSURE_SX}
            >
              <summary>
                <EventBusyIcon aria-hidden="true" sx={FOLD_GLYPH_SX} />
                {t("reasons.legend")}
              </summary>
              <Stack spacing={2} sx={{ mt: 1 }}>
                <Box component="fieldset" id={fieldId("reasons")} sx={{ border: 0, m: 0, p: 0, minWidth: 0 }}>
                  <Typography component="legend" variant="body2" color="text.secondary">
                    {t("reasons.help")}
                  </Typography>
                  {STOPPED_REASONS.map((reason) => (
                    <Box key={reason}>
                      <CheckboxField name="reasons" value={reason} defaultChecked={reasonsTyped.has(reason)}>
                        {t(`reasons.items.${reason}`)}
                      </CheckboxField>
                    </Box>
                  ))}
                </Box>
                {fields.includes("reasonOther") && (
                  <TextField {...box("reasonOther")} label={t("reasonOther")} fullWidth slotProps={{ htmlInput: { maxLength: FEEDBACK_LINE_MAX } }} />
                )}
              </Stack>
            </Box>
          )}
          {fields.includes("reasonOther") && !fields.includes("reasons") && (
            <TextField {...box("reasonOther")} label={t("reasonOther")} fullWidth slotProps={{ htmlInput: { maxLength: FEEDBACK_LINE_MAX } }} />
          )}
          {fields.includes("whereWhen") && (
            <TextField {...box("whereWhen")} label={t("safety.whereWhen")} fullWidth slotProps={{ htmlInput: { maxLength: FEEDBACK_LINE_MAX } }} />
          )}

          {/* Cloudflare Turnstile, when the club switched it on (§97); the render's own time resets it (§185). */}
          {siteKey && (
            <Box id={fieldId("captcha")} sx={BOT_CHECK_SLOT_SX}>
              <BotCheck siteKey={siteKey} locale={locale} attempt={now.toISOString()} notice />
              {invalid.has("captcha") && (
                <Typography variant="body2" color="error" sx={{ mt: 1 }} {...{ [BOT_CHECK_ERROR_ATTRIBUTE]: "true" }}>
                  {t("errors.captcha")}
                </Typography>
              )}
            </Box>
          )}

          <Typography variant="body2" color="text.secondary">
            {branch === "safety" ? t("privacySafety") : t("privacy")}{" "}
            <Link href="/legal/privacy" style={INLINE_TAP_TARGET}>
              {t("privacyLinkLabel")}
            </Link>
          </Typography>

          <SubmitButton label={t("submit")} pendingLabel={t("submitting")} runner incompleteHint={t("incompleteHint")} size="large" fullWidth />
        </Stack>
      </form>

    </>
  );
}

/** One read that may simply not answer (§281): `null` is a state every caller here has a rendering for. */
async function orNull<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (error) {
    unstable_rethrow(error);
    console.error("[feedback] a lookup did not answer; the page stands without it");
    return null;
  }
}
