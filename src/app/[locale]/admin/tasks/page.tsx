import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import { and, eq, gte, lte } from "drizzle-orm";
import { getDb } from "@/db/client";
import { events, eventTranslations } from "@/db/schema/events";
import { registrations } from "@/db/schema/registrations";
import { countRequests } from "@/modules/membership/repository";
import { countBackofficeStaff } from "@/modules/staff-identity/repository";
import { CLUB_TIME_ZONE, formatCalendarDay, formatDay, ZONE_WORDS } from "@/i18n/dates";
import { routing } from "@/i18n/routing";
import { listPublishedEvents, listUndatedPublishedEvents } from "@/modules/events/repository";
import { checkJobHealth } from "@/modules/jobs/health";
import { ROADS } from "@/modules/notifications/domain/road-failover";
import { checkEmailHealth } from "@/modules/notifications/health";
import { countLostRelayMessages } from "@/modules/notifications/relay-view";
import { readRoadStates, roadRings } from "@/modules/notifications/road-status";
import {
  findCurrentApprovedDocument,
  noticeDescribesEventInvitations,
  noticeDescribesListNumbers,
  noticeDescribesResults,
  noticeDescribesRsvp,
  noticeDescribesRsvpAsk,
  noticeDescribesRsvpAskAnswerers,
  noticeDescribesRsvpMember,
  noticeDescribesListSocials,
  noticeDescribesGmailFallback,
  noticeDescribesAdRsvp,
  noticeDescribesSiteVisits,
  noticeDescribesPromotionalMaterials,
  noticeDescribesPromotionalMaterialsShared,
  noticeDescribesListStates,
  noticeDescribesNewsletter,
  noticeDescribesFeedbackForms,
  noticeDescribesFeedbackFormsNamed,
  noticeDescribesFeedbackSafetyGmail,
  noticeDescribesRelayQueue,
  noticeDescribesRaffle,
  raffleRulesInForce,
  noticeDescribesMembersShop,
  noticeDescribesVolunteers,
  noticeDescribesVolunteerAgreement,
  noticeDescribesVolunteerProfile,
  noticeDescribesVolunteersList,
  volunteerMinorsOpen,
  noticeDescribesTeamPage,
  termsDescribeRefusal,
  termsDescribeResults,
  volunteerAgreementInForce,
  volunteerAgreementNamesRoleChoices,
  raceDeclarationsCurrent,
  groupRunDeclarationsNameMinor,
  groupRunDeclarationsSeriesCurrent,
} from "@/modules/legal-documents/repository";
import { teamAgreementInForce } from "@/modules/staff-identity/team-agreement";
import { branchesSwitchedOn } from "@/modules/feedback/domain/branches";
import { readFeedbackSettings } from "@/modules/feedback/settings";
import { countVisibleProducts } from "@/modules/content/shop/repository";
import { readRsvpAskAudienceSetting } from "@/modules/rsvp/ask-audience";
import { asksAnswerers } from "@/modules/rsvp/domain/ask-audience";
import { countRsvpEvents } from "@/modules/rsvp/rsvp";
import { insightsOf } from "@/modules/site-visits/application-insights";
import { countVolunteersListEvents } from "@/modules/volunteers/public-list";
import { countVolunteeringEvents } from "@/modules/volunteers/volunteers";
import { countRaffleSignUpEvents } from "@/modules/volunteers/raffle-roster";
import {
  countTasks,
  filterTasks,
  isTaskKind,
  isTaskOwner,
  ownerTasks,
  sortTasks,
  TASK_KINDS,
  TASK_OWNERS,
  type TaskState,
} from "@/modules/diagnostics/owner-tasks";
import { defaultTaskPanel, resolveTaskPanel, TASK_PANELS, type TaskPanel } from "@/modules/diagnostics/domain/task-panels";
import { readClubTodo } from "@/modules/club-todo/club-todo";
import { canEditClubTodo, openClubTodoCount, resolveClubTodoOwner } from "@/modules/club-todo/domain/club-todo";
import ClubTodoPanel from "@/modules/club-todo/ui/ClubTodoPanel";
import { dayIn } from "@/modules/registrations/domain/age";
import { renderRepoDoc } from "@/modules/diagnostics/repo-docs";
import RepoDocHtml from "@/modules/diagnostics/ui/RepoDocHtml";
import { checkInviteKey } from "@/modules/diagnostics/invite-key";
import { countOlderPictures } from "@/modules/media/older-pictures";
import { isStorageConfigured } from "@/modules/media/storage";
import OlderPicturesPanel from "@/modules/media/ui/OlderPicturesPanel";
import { readBotCheck } from "@/modules/registrations/bot-check";
import { probeTurnstileSecret } from "@/modules/registrations/turnstile";
import { moneyDecisions } from "@/modules/diagnostics/platform-plans";
import { readEmailPlan } from "@/modules/notifications/email-plan";
import { aRaceHasRun, readRaceDaySettings } from "@/modules/diagnostics/race-day-settings";
import { TASK_TARGETS } from "@/modules/diagnostics/domain/task-targets";
import TaskTargetLink from "@/modules/diagnostics/ui/TaskTargetLink";
import { runsOnAzure } from "@/modules/diagnostics/azure-credit";
import { readNeonConsumption } from "@/modules/diagnostics/neon";
import { domainRenewal } from "@/modules/diagnostics/domain/domain-renewal";
import { readNeonBudget } from "@/modules/diagnostics/neon-budget";
import { isTranslationConfigured } from "@/infrastructure/translate/translator";
import { readTranslationCredit } from "@/modules/translate/credit";
import { readEmailVolumeToday } from "@/modules/notifications/volume";
import { contactFormReaches } from "@/modules/contact/delivery";
import { readContactRecipients } from "@/modules/contact/recipients";
import { canManageClubSettings, canManageRegistrations } from "@/modules/staff-identity/domain/roles";
import { requireStaff } from "@/modules/staff-identity/session";
import { env } from "@/shared/config/env";
import { minutesPhrase } from "@/modules/deadlines/domain/duration-words";
import { PINGER_CADENCE_MINUTES } from "@/modules/jobs/quiet-hours";
import { countNotRevivedWaiting, readUnreachableWindows } from "@/modules/jobs/unreachable-windows";
import { unreachableWindowState } from "@/modules/registrations/domain/outage-grace";
import { getPathname } from "@/i18n/navigation";
import { countForm } from "@/i18n/count-form";
import { readClubNotices } from "@/modules/notifications/club-notices";
import { readClubMailboxRejections } from "@/modules/notifications/club-mailbox-rejections";
import { clubMailboxesToFix } from "@/modules/notifications/domain/club-mailbox-rejections";
import { readDeliveryEvidence } from "@/modules/notifications/delivery-evidence";
import { countNeedingEmailActionByEvent } from "@/modules/registrations/email-state";
import TasksSubNav from "@/modules/diagnostics/ui/TasksSubNav";
import ChipLink from "@/shared/ui/ChipLink";
import Panel from "@/shared/ui/Panel";
import { PANEL_GLYPHS } from "@/shared/ui/panel-glyphs";
import { FACTS_SX, LINE_SX, PENCIL_SX, ROW_SX, SUMMARY_SX } from "@/shared/ui/row-fold";
import StatusChip from "@/shared/ui/StatusChip";
import { CLUB_NAME, CLUB_SHORT_NAME, CLUB_SLUG, SAFETY_PROGRAMME } from "@/theme/brand";

type Props = {
  params: Promise<{ locale: string }>;
  /** `?owner=club&kind=account` — the two filters (§150); anything else reads as "all". */
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const dynamic = "force-dynamic";

/**
 * A Server Action runs in the function of the page it is posted from, so this is also the older
 * pictures' button's ceiling (§430): a press starts no new picture after twelve seconds
 * (`OLDER_PICTURES_BUDGET_MS`) and ends within about twenty; the upload routes' own sixty is the
 * room a slow last picture finishes in.
 */
export const maxDuration = 60;

/**
 * The panels this screen is divided into (§265; the owner: "partea de configurare ar trebui să
 * aibă subtaburi, pt status, general, mailuri, captcha, etc") — the set and the gate live in
 * `modules/diagnostics/domain/task-panels.ts` now, so the role boundary is one pure function
 * rather than something read off this page's markup.
 *
 * What was owed, the anti-bot switch and the cost table were one scroll of about seven hundred
 * lines, so "where do I turn the captcha off" meant passing the whole checklist and the price of
 * every service on the way. Five panels, then three since §516, which moved «Anti-robot» and
 * «Costuri» to «Setări» → «Anti-robot» and «Costuri» (their old `?panel=` answers 308 there):
 *
 * - `club` — «Club»: what is still owed, read from the system, with its filters, and the
 *   decisions still open. It was `todo`, «De făcut», until §438, and it is still where a bare
 *   `/admin/tasks` lands for the Administrator and the Superadministrator. A row whose work is a
 *   screen of this backoffice links to it, the card opened by the `#` (`task-targets.ts`, §516).
 * - `todo` — «De făcut»: the club's own checklist, typed and ticked by hand (§438,
 *   `modules/club-todo`), for every role from the Redactor up.
 * - `app` — `docs/QUEUE.md`, the dispatcher's own work queue, read-only (§368, §397).
 *
 * A query parameter, not three routes: each panel needs the same session and the same reading of
 * the system (`describeTasks`), so three routes would be three copies of this page's head.
 */

/** A row's fold wears the «?» of help (§521), by name from the panels' registry: it opens onto how, never onto boxes to edit. */
const HowIcon = PANEL_GLYPHS.help;

/** A line with nothing to open (`TodoLine`'s reader's line): the words and the facts, no glyph column. */
const READ_LINE_SX = { ...LINE_SX, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "minmax(0, 1fr) auto" }, gridTemplateAreas: { xs: '"words" "facts"', sm: '"words facts"' } } as const;

/** The groups of rows still owed, in the order `sortTasks` puts them: each under its own heading. */
const PENDING_GROUPS = ["blocking", "broken", "open"] as const satisfies readonly TaskState[];

/** The colour is the whole message for somebody scanning: red stops a registration today. */
const STATE_COLOR: Record<TaskState, "error" | "warning" | "success"> = {
  blocking: "error",
  // Set up and not working (§288): red like blocking, because it needs a hand today.
  broken: "error",
  open: "warning",
  done: "success",
};

/**
 * What is still owed — for the people who owe it.
 *
 * `/devs` is for whoever reads a status enum; this is for the club. What it costs was the second
 * half of this page until §516 moved it, whole, to «Setări» → «Costuri» (§479): a setting and its
 * price are not something owed. Here stay the rows, the open money questions beneath them, and a
 * link from each row to the screen where it is done.
 *
 * Every line is derived from what this deployment reports, never from a checklist somebody has to
 * remember to tick (`AGENTS.md` §1.2).
 */
export default async function AdminTasksPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  // The filters, checked against the closed sets: a typed value nobody offered is "all".
  const query = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const panelRaw = first(query.panel);
  const ownerRaw = first(query.owner);
  const kindRaw = first(query.kind);
  const filter = {
    owner: isTaskOwner(ownerRaw) ? ownerRaw : undefined,
    kind: isTaskKind(kindRaw) ? kindRaw : undefined,
  };

  const actor = await requireStaff();
  const isOps = canManageRegistrations(actor.role);

  // Strings, because that is what the sub-nav takes (§265), and `getPathname` is a server
  // function so this is the only side of the boundary that can build them.
  const tasksPath = getPathname({ locale, href: "/admin/tasks" });
  const devsPath = getPathname({ locale, href: "/devs" });

  /**
   * `resolveTaskPanel` (`modules/diagnostics/domain/task-panels.ts`) is the one gate: `null`
   * means a panel this role may not see. `layout.tsx` has already refused any role that may
   * open no panel here at all — a real 404, decided before `loading.tsx`'s Suspense boundary
   * can flush a 200 (see its own comment). This page can still be asked, by a typed address,
   * for a panel the *admitted* role may not see (Tehnic asking for `?panel=club`), and a
   * `notFound()` thrown from here is exactly the 200-with-not-found-body that guard exists to
   * avoid — so a mismatch here lands on that role's own default panel instead.
   */
  // «Club» is the bare address (the owner, 2026-09-26: "by default I need to be on the «Club»
  // tab"); every other panel names itself, so a link to one keeps working as it always did.
  const panelHref = (name: TaskPanel) => (name === "club" ? tasksPath : `${tasksPath}?panel=${name}`);
  const landing = defaultTaskPanel(actor.role);
  // `layout.tsx` has already refused a role with no panel here; this is the type's own guard.
  if (landing === null) notFound();
  const requestedPanel = resolveTaskPanel(actor.role, panelRaw);
  const panel: TaskPanel = requestedPanel ?? landing;
  if (panelRaw !== undefined && requestedPanel === null) {
    redirect(panelHref(landing));
  }

  const t = await getTranslations("Admin.tasks");
  /*
    The club's checklist (§438), read on every panel: its open count is in the «De făcut» tab's
    label, which every panel's sub-navigation carries — one small row, the list itself.
  */
  const clubTodo = await readClubTodo(getDb());
  const openTodo = openClubTodoCount(clubTodo.items);
  // «Club», «De făcut», then «Sistem» (the link to `/devs`) and «Aplicația» after it (§397);
  // «Anti-robot» and «Costuri» are «Setări» tabs since §516. Each role sees the panels its own
  // gates open (`task-panels.ts`). The row, with a glyph before each tab (§318 as amended), is
  // `TasksSubNav`, drawn once per panel below from these props.
  const subNav = {
    role: actor.role,
    active: panel,
    openTodo,
    panelHref: Object.fromEntries(TASK_PANELS.map((name) => [name, panelHref(name)])) as Record<TaskPanel, string>,
    devsPath,
  };

  /**
   * «De făcut»: the club's own checklist (§438). Like «Aplicația», it needs none of the system
   * reading below, so it answers on its own — the whole of this page for a Redactor or an
   * Organizer, who may open nothing else here.
   */
  if (panel === "todo") {
    const tErrors = await getTranslations("Admin.errors");
    const errorCode = first(query.error);
    const errorKnown = typeof errorCode === "string" && /^[A-Z_]{1,64}$/.test(errorCode) && tErrors.has(errorCode);
    return (
      <Stack spacing={3} sx={{ py: { xs: 2, sm: 3 } }}>
        <Box>
          <Typography variant="h2" sx={{ fontSize: "1.25rem" }} gutterBottom>
            {t("title")}
          </Typography>
        </Box>
        <TasksSubNav {...subNav} />
        <ClubTodoPanel
          locale={locale}
          items={clubTodo.items}
          mayEdit={canEditClubTodo(actor.role)}
          owner={resolveClubTodoOwner(clubTodo.items, first(query.for))}
          today={dayIn(new Date(), CLUB_TIME_ZONE)}
          error={errorKnown ? tErrors(errorCode) : undefined}
        />
      </Stack>
    );
  }

  /**
   * The app tab: `docs/QUEUE.md`, rendered read-only through the same renderer `/devs/docs`
   * uses (`repo-docs.ts`, `DECISIONS.md` §88, §397). It needs none of the club's registration
   * or money data below, so it answers on its own — the only path a Tehnic-only session ever
   * reaches, and the lightest one for an Administrator who just wants to read the queue.
   *
   * The lead line is one sentence in the reader's own language — the "multi-lingual, always"
   * rule (§352) is about text the club types, not this screen's own words, and every other
   * lead line in the backoffice is one language. The document itself stays in the one language
   * it is written in (English, the dispatcher's own working language); the line above it says
   * so, in the reader's language, and never prints the other one beside it.
   */
  if (panel === "app") {
    const doc = await renderRepoDoc("QUEUE");
    return (
      <Stack spacing={3} sx={{ py: { xs: 2, sm: 3 } }}>
        <Box>
          <Typography variant="h2" sx={{ fontSize: "1.25rem" }} gutterBottom>
            {t("title")}
          </Typography>
        </Box>
        <TasksSubNav {...subNav} />
        {doc ? (
          <>
            <Typography variant="body2" color="text.secondary">
              {t("app.lead")}
            </Typography>
            <RepoDocHtml html={doc.html} />
          </>
        ) : (
          <Typography variant="body2" color="text.secondary">
            {t("app.missing")}
          </Typography>
        )}
      </Stack>
    );
  }

  if (!isOps) notFound();

  const db = getDb();
  const now = new Date();

  // The anti-bot switch (§254), for its row: switched on «Setări» → «Anti-robot» since §516.
  const botCheck = await readBotCheck(db);
  // Whether the configured secret works, not merely whether it is set (§420, finding (10)'s
  // health half) — cached fifteen minutes, same as `/api/health`.
  const botCheckHealth = await probeTurnstileSecret();
  const privacyNotice = await findCurrentApprovedDocument(db, "PRIVACY_NOTICE", locale, now);
  // The month's budget as the governor reads it (§447) — Neon's API through the shared reading,
  // never the database — for the health checks' thresholds and the "Bugetul lunii" card.
  const budget = await readNeonBudget(now);
  const jobs = await Promise.all([
    checkJobHealth(db, "email-outbox", now, budget.effects.jobFloorMinutes),
    checkJobHealth(db, "registration-maintenance", now, budget.effects.jobFloorMinutes),
  ]);
  // The listing's own queries, so "published" here means exactly what a visitor sees — the dated
  // events and those whose date is to be announced (§533), which the listing shows in a section.
  const published = [...(await listPublishedEvents(db, locale)), ...(await listUndatedPublishedEvents(db, locale))];
  const publishedEventCount = published.length;
  /**
   * Is any published event announcing a fee? `events.cost_type = 'PAID'`.
   *
   * Not "does this site take money" — it takes none and has no payment integration. Vercel's
   * fair-use list is wider than that: "advertising the sale of a product or service" is on it,
   * and an event page stating a mandatory entry fee is arguably exactly that, whoever collects
   * the money and wherever. Their explicit carve-out is donations, not non-profit status, so
   * the club being an NGO does not settle it (`DECISIONS.md` §50).
   */
  const hasPaidEvent = published.some((event) => event.costType === "PAID");
  /**
   * The events whose downloaded lists and printed sheets are due for the shredder (§323): seven
   * to thirty days after the start, and only those that took at least one real registration
   * here — an event with none (or only TEST rows, §30) left nothing on anybody's laptop. A title
   * once, however many dates of a series fall in the window (review finding).
   *
   * Whatever the event's publication state now (§324): a race unpublished or archived after
   * race day left its exports and sheets behind all the same.
   */
  const day = 24 * 60 * 60_000;
  const shredderRows = await db
    .selectDistinct({ eventId: events.id, title: eventTranslations.title })
    .from(events)
    .innerJoin(registrations, and(eq(registrations.eventId, events.id), eq(registrations.kind, "REAL")))
    .leftJoin(eventTranslations, and(eq(eventTranslations.eventId, events.id), eq(eventTranslations.locale, locale)))
    .where(
      and(
        eq(events.registrationMode, "INTERNAL"),
        gte(events.startsAt, new Date(now.getTime() - 30 * day)),
        lte(events.startsAt, new Date(now.getTime() - 7 * day)),
      ),
    );
  const raceDaySheetsDue = [...new Set(shredderRows.map((row) => row.title ?? row.eventId))];
  // The coming races' two race-day settings and whether a race has run (§880): what the rows «Startul cursei»,
  // «Categorii de vârstă» and «Luăm o lună de Mailgun plătit» read; «Planul Mailgun» is the club's own setting.
  const [raceDaySettings, raceHasRun, emailPlan] = await Promise.all([readRaceDaySettings(db, locale, now), aRaceHasRun(db, now), readEmailPlan(db)]);
  const volume = await readEmailVolumeToday(db, now);
  // Whether email has stopped (§98): the same answer `/api/health` gives the monitors.
  const email = await checkEmailHealth(db, now, budget.effects.jobFloorMinutes);
  // The two roads (§778): which has been failing for over an hour, and the visitors' messages no road carried.
  const [roadStates, lostRelayMessages] = await Promise.all([readRoadStates(db), countLostRelayMessages(db, now)]);
  // Who reads what "Scrie-ne" sends (§164): the club's list, or `CONTACT_FORM_TO` behind it.
  const contactRecipients = await readContactRecipients(db);
  // One row is the Administrator inserted by hand; a second is somebody invited from
  // `/admin/staff`. The count is the whole of what "the team is invited" can mean here — the team,
  // so a club member's account (§524) is not a colleague and is not counted.
  const staffCount = await countBackofficeStaff(db);
  /**
   * Whether the invitation key can create an account, asked of Zitadel with a real search
   * (§288) — the reader is signed in through it, so a key that cannot find them is a key that
   * cannot see accounts. Bounded inside; a provider that hangs answers `unreachable`.
   */
  const inviteKey = await checkInviteKey({ authMode: env.STAFF_AUTH_MODE, readerEmail: actor.email });

  /**
   * Is this deployment on the club's own domain, or still on somebody else's hostname?
   *
   * "Not a provider hostname" was the obvious test and it was wrong on the machine every
   * developer runs this on: `localhost` is not `*.vercel.app`, so the domain read as bound on
   * every laptop. A development hostname is not a bound domain, and saying so is one condition
   * rather than two.
   */
  const hostname = new URL(env.APP_BASE_URL).hostname;
  const clubDomainBound =
    !/vercel\.app$/i.test(hostname) && !/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(hostname);
  // When the domain expires (§435): the two dates from the environment, the arithmetic pure.
  const domain = domainRenewal(env.DOMAIN_REGISTERED_ON, env.DOMAIN_RENEWAL_YEARS, now);
  /*
    The club's side of «Email respins» (§671): its own mailboxes that refused its emails in thirty days,
    whether Mailgun's deliveries arrive at all this week, and per race how many participants have an email
    that asks somebody to act — counts, never a name or an address; this panel is the Administrator's.
  */
  // Independent reads, side by side: the club's mailboxes (after its notices' settings), the deliveries, the per-race counts.
  const [clubMailboxes, deliveryEvidence, needingEmailAction] = await Promise.all([
    readClubNotices(db).then((notices) => readClubMailboxRejections(db, notices, env.DECLARATIONS_ARCHIVE_TO, now)),
    readDeliveryEvidence(db, now),
    countNeedingEmailActionByEvent(db, now),
  ]);
  const titles = new Map(published.map((event) => [event.id, event.title ?? event.id]));
  const emailAttention = needingEmailAction.flatMap((row) =>
    titles.has(row.eventId) ? [{ eventId: row.eventId, title: titles.get(row.eventId) as string, count: row.count }] : [],
  );
  // The outage grace (§657): the latest windows, the claims the newest left lapsed still waiting, and what the row says of them.
  const outageWindows = await readUnreachableWindows(db, 5);
  const notRevivedWaiting = await countNotRevivedWaiting(db, outageWindows, now);
  const outage = unreachableWindowState(outageWindows, now, notRevivedWaiting);
  const lastWindow = outageWindows[0] ?? null;
  const windowAt = (value: Date | null) => (value ? formatDay(value, { locale, timeZone: CLUB_TIME_ZONE, style: "short", withTime: true, position: "inline" }) : "—");

  /**
   * The values the step-by-step instructions under each task need, read from this deployment
   * so the page can print the exact address to paste rather than a placeholder to work out:
   * the club's apex domain (the mail subdomain hangs off it, whichever host QA answers on),
   * the two job endpoints, and the webhook. Never a secret: `JOB_SECRET` is named, not shown.
   * The club's name from its one constant, and the sender's from the setting the From line
   * reads (§369): a step that names either says what this deployment actually uses. And the club's
   * other words a step names (§887): its short mark, its slug (the names of the accounts and keys to
   * create), its zone, its safety form's name, and the media bucket — `R2_BUCKET` once it is set, else
   * the name the step asks to create.
   */
  const apex = clubDomainBound ? hostname.split(".").slice(-2).join(".") : hostname;
  const howValues: Record<string, string> = {
    club: CLUB_NAME,
    short: CLUB_SHORT_NAME,
    slug: CLUB_SLUG,
    timeZone: CLUB_TIME_ZONE,
    safetyName: SAFETY_PROGRAMME[locale === "en" ? "en" : "ro"],
    bucket: env.R2_BUCKET ?? `${CLUB_SLUG}-media`,
    senderName: env.EMAIL_FROM_NAME,
    apex,
    mailDomain: `mail.${apex}`,
    outboxUrl: `${env.APP_BASE_URL}/api/internal/jobs/email-outbox`,
    maintenanceUrl: `${env.APP_BASE_URL}/api/internal/jobs/registration-maintenance`,
    webhookUrl: `${env.APP_BASE_URL}/api/webhooks/mailgun`,
    baseUrl: env.APP_BASE_URL,
    /*
      The monitors row's cadence (§529): this environment's own pinger, by day and at night, from
      `PINGER_CADENCE_MINUTES` — QA reads "o oră", production "15 minute" — never a literal, so the
      row says why QA's emails wait longer than production's.
    */
    pingerDay: minutesPhrase(locale, env.PINGER_CADENCE_MINUTES),
    pingerNight: minutesPhrase(locale, Math.max(PINGER_CADENCE_MINUTES.night, env.PINGER_CADENCE_MINUTES)),
    // The renewal row's sentence (§435): the expiry as a day a person reads, and the years paid.
    domainExpiresOn:
      domain.status === "unknown" ? "" : formatCalendarDay(domain.expiresOn, { locale, style: "long", position: "inline" }),
    renewalYears: String(env.DOMAIN_RENEWAL_YEARS),
    // The outage grace's row (§657): the latest window's instants, what it gave back and its counts.
    windowFrom: windowAt(lastWindow?.startedAt ?? null),
    windowUntil: windowAt(lastWindow?.endedAt ?? null),
    windowGranted: minutesPhrase(locale, Math.round((lastWindow?.grantedMs ?? 0) / 60_000)),
    windowMoved: String(lastWindow?.rowsMoved ?? 0),
    windowNotRevived: String(notRevivedWaiting),
  };
  /** `t.raw` returns the catalogue's array untouched, so the values are filled in here. */
  const fill = (step: string) =>
    step.replace(/\{(\w+)\}/g, (match, key: string) => howValues[key] ?? match);
  // Which ones, not how many: a single missing monitor and a stopped scheduler are the same
  // count and different problems.
  const staleJobNames = jobs.filter((job) => job.status === "stale" || job.status === "never_run").map((job) => job.jobName);
  // A job that runs on time and fails its retention sweep (§322) is not a missing monitor (§324).
  const failingJobNames = jobs.filter((job) => job.status === "failing").map((job) => job.jobName);

  // Read early, ahead of the task board: the derived `neonLimits` row (§335) needs this
  // period's quota and spend — the same project row `readNeonConsumption` fetches; the brakes'
  // full reading (`readNeonLimits`) is «Setări» → «Costuri»'s alone (§516).
  // DeepL's credit from its own meter (§497), cached an hour and a failure remembered a minute,
  // asked beside Neon rather than after it: the translation row reads it here, and «Costuri»
  // reads the same cached answer. No key, no request.
  const [neon, deeplCredit] = await Promise.all([readNeonConsumption(env), readTranslationCredit(env)]);
  // The credit's own figures for the translation row's sentence (§497), in the reader's numbers;
  // an unread credit gives the row its reason instead.
  if (deeplCredit.ok) {
    const figure = new Intl.NumberFormat(locale === "ro" ? "ro-RO" : "en-GB");
    Object.assign(howValues, {
      creditUsed: figure.format(deeplCredit.credit.used),
      creditLimit: figure.format(deeplCredit.credit.limit),
      creditRemaining: figure.format(deeplCredit.credit.remaining),
      creditPercent: new Intl.NumberFormat(locale === "ro" ? "ro-RO" : "en-GB", { style: "percent", maximumFractionDigits: 0 }).format(deeplCredit.credit.share),
    });
  } else if (deeplCredit.reason !== "unconfigured") {
    howValues.creditReason = t(`translationBudget.credit.unread.${deeplCredit.reason}`);
  }

  // §823: who the day-before question is asked of, for the row about the notice's silence.
  const rsvpAskAudience = (await readRsvpAskAudienceSetting(db)).audience;
  const tasks = sortTasks(
    ownerTasks({
      hasApprovedPrivacyNotice: Boolean(privacyNotice),
      // §636: the refusal row's own gate — terms in force, in the reader's language, as the notice's row above.
      hasApprovedTerms: Boolean(await findCurrentApprovedDocument(db, "TERMS", locale, now)),
      // §396: the text in force switches the public list's states on, in every language.
      listStatesDescribed: await noticeDescribesListStates(db, now),
      // §500: the same switch for Strava and Instagram beside a name on the public list.
      listSocialsDescribed: await noticeDescribesListSocials(db, now),
      // §613: the same switch for the race number beside a confirmed name on the public list.
      listNumbersDescribed: await noticeDescribesListNumbers(db, now),
      // §808: a race's published results, described by the notice in force; only making them public waits for it.
      resultsDescribed: await noticeDescribesResults(db, now),
      // §811: the answer «Vin!», described by the notice in force; nothing is refused, the page simply shows nothing until then.
      rsvpDescribed: await noticeDescribesRsvp(db, now),
      // §818: the day-before question, described by the notice in force; nobody is asked until then.
      rsvpAskDescribed: await noticeDescribesRsvpAsk(db, now),
      // §823: the question's second audience — chosen in «Emailuri», and described by the notice in force; nobody of it is asked until both.
      rsvpAskAnswerersChosen: asksAnswerers(rsvpAskAudience),
      rsvpAskAnswerersOnly: rsvpAskAudience === "ANSWERERS",
      rsvpAskAnswerersDescribed: await noticeDescribesRsvpAskAnswerers(db, now),
      // §831: the member mark on «Cine vine», described by the notice in force; the tick and the mark wait for it, nothing is refused.
      rsvpMemberDescribed: await noticeDescribesRsvpMember(db, now),
      rsvpEvents: await countRsvpEvents(db, now),
      // §808: the terms in force describe them too — the older ones promised to ask separately before a named result.
      resultsTermsDescribed: await termsDescribeResults(db, now),
      // §647: the invitations by email, described by the notice in force; nothing waits for it.
      invitationsDescribed: await noticeDescribesEventInvitations(db, now),
      promoDescribed: await noticeDescribesPromotionalMaterials(db, now),
      // §570: the same switch for the list the club gives its partners.
      sponsorShareDescribed: await noticeDescribesPromotionalMaterialsShared(db, now),
      // §445: the same switch for the newsletter's pop-up on the contact page.
      newsletterDescribed: await noticeDescribesNewsletter(db, now),
      // §676: «Spune-ne ceva», described by the notice in force; the row waits only while a branch is on.
      feedbackDescribed: await noticeDescribesFeedbackForms(db, now),
      feedbackBranchesOn: branchesSwitchedOn(await readFeedbackSettings(db)).length,
      feedbackNamedDescribed: await noticeDescribesFeedbackFormsNamed(db, now),
      // §772: Girl Zone by the club's Gmail waits on its own marker; the row exists only while the club chose that road.
      feedbackSafetyGmailDescribed: await noticeDescribesFeedbackSafetyGmail(db, now),
      feedbackSafetyGmailChosen: (await readFeedbackSettings(db)).safety.via === "gmail",
      // §778: a visitor's message waits in the outbox until it leaves; the notice in force must say so.
      relayQueueDescribed: await noticeDescribesRelayQueue(db, now),
      // §984: the raffle's sign-up — its rules and its notice in force; the rows wait only while a raffle ahead asks a sign-up.
      raffleSignUpEvents: await countRaffleSignUpEvents(db, now),
      raffleRulesInForce: await raffleRulesInForce(db, now),
      raffleDescribed: await noticeDescribesRaffle(db, now),
      // §1006: the team's undertaking in force; until one is, nobody is asked at sign-in and the club's row says to approve it.
      teamAgreementInForce: await teamAgreementInForce(db, now),
      // §683: the members' shop, described by the notice in force; the row waits only while a product is visible.
      shopDescribed: await noticeDescribesMembersShop(db, now),
      visibleShopProducts: await countVisibleProducts(db),
      // §754: the event volunteers, described by the notice in force; the row waits only while an event ahead takes them.
      volunteersDescribed: await noticeDescribesVolunteers(db, now),
      volunteeringEvents: await countVolunteeringEvents(db, now),
      // §758: a volunteer agreement in force in every language; the row waits only while an event ahead takes volunteers.
      volunteerAgreementInForce: await volunteerAgreementInForce(db, now),
      // §761: the agreement in force names the roles a person offered for (`{{volunteerRoleChoices}}`), in every language.
      volunteerRoleChoicesAgreement: await volunteerAgreementNamesRoleChoices(db, now),
      // §758: the notice in force describes the agreement's acceptance (`{{volunteerAgreement}}`), in every language.
      volunteerAgreementDescribed: await noticeDescribesVolunteerAgreement(db, now),
      // §765: the notice in force describes what a volunteer says about themselves (`{{volunteerProfile}}`), in every language.
      volunteerProfileDescribed: await noticeDescribesVolunteerProfile(db, now),
      // §768: the notice (`{{volunteerMinors}}`) and the agreement (`{{volunteerGuardian}}`) in force both describe volunteers under eighteen.
      volunteerMinorsOpen: await volunteerMinorsOpen(db, now),
      // §821: the notice in force describes the volunteers' public list (`{{volunteersList}}`), in every language; the row waits only while an event ahead has the list public.
      volunteersListDescribed: await noticeDescribesVolunteersList(db, now),
      volunteersListEvents: await countVolunteersListEvents(db, now),
      gmailFallbackDescribed: await noticeDescribesGmailFallback(db, now),
      // §1111: the club's Google Ads tag, and the notice in force describing its measurement (`{{adMeasurement}}`), in every language —
      // since §1117 with the group run's declaration as a conversion (`{{adGroupRunDeclaration}}`) and since §1159 with «Vin și eu!» (`{{adRsvp}}`): done only once it names all.
      adTagConfigured: Boolean(env.GOOGLE_ADS_TAG_ID),
      adMeasurementDescribed: await noticeDescribesAdRsvp(db, now),
      // §1126: the club's Application Insights, and the notice in force describing the counting of visits (`{{siteVisits}}`), in every language.
      siteVisitsConfigured: insightsOf(env.APPLICATIONINSIGHTS_CONNECTION_STRING) !== null,
      siteVisitsDescribed: await noticeDescribesSiteVisits(db, now),
      // §636: the terms in force carry the club's right to refuse a registration, in every language.
      refusalDescribed: await termsDescribeRefusal(db, now),
      // §459: the team page's names and photographs, described by the notice in force.
      teamPageDescribed: await noticeDescribesTeamPage(db, now),
      // §515: both race declarations, trail and road or park, from the platform's shared body.
      raceDeclarationsCurrent: await raceDeclarationsCurrent(db, now),
      // §523: the group-run declarations written for one signature per series; null while none is in force.
      groupRunSeriesTextsCurrent: await groupRunDeclarationsSeriesCurrent(db, now),
      // §769: every group-run text in force carries the minor's paragraph (`{{minor}}`), in every language.
      groupRunMinorTextsCurrent: await groupRunDeclarationsNameMinor(db, now),
      // The sample documents say so in their own titles, in both languages — the same banner a
      // visitor reads on the public page. Nothing else distinguishes them from the real thing,
      // which is deliberate: a sample that could be mistaken for approved wording is the risk.
      legalTextIsSample: /EXEMPLU|SAMPLE/i.test(privacyNotice?.title ?? ""),
      emailDeliveryMode: env.EMAIL_DELIVERY_MODE,
      appEnv: env.APP_ENV,
      // Email nothing is carrying (§622): the health check's own counts, read above for the red banner.
      emailFailSafe: { stoppedLong: email.stoppedLong, failed: email.failed, retryingLate: email.retryingLate },
      emailRoads: {
        failing: ROADS.filter((road) => roadRings(road, roadStates[road], now)).map((road) => ({ road, error: roadStates[road].lastError })),
        lostMessages: lostRelayMessages,
      },
      staleJobNames,
      failingJobNames,
      staffCount,
      inviteKey: {
        kind: inviteKey.kind,
        reason: "reason" in inviteKey ? inviteKey.reason : undefined,
        capped: inviteKey.kind === "capped" || (inviteKey.kind === "ok" && !inviteKey.complete),
      },
      publishedEventCount,
      raceDaySheetsDue,
      raceDaySettings,
      domainRenewal: domain,
      unreachableWindow: outage,
      storageConfigured: isStorageConfigured(),
      // Configured *and* switched on (§254): a row that said "done" while the check was off
      // would be the task board lying about a defence.
      botCheckConfigured: Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY) && botCheck.enabled,
      botCheckHealth,
      // The club's own setting first, the deployment's variable as the fallback (§244).
      declarationArchiveConfigured: volume.archiveConfigured,
      vercelUsageConfigured: Boolean(env.VERCEL_API_TOKEN && env.VERCEL_PROJECT_ID),
      // No setting records a chosen retention period yet (§803): the row stays open and informational until one does.
      retentionPeriodsDecided: false,
      // «Tradu din română» (§464): DeepL chosen and its key set; `off` reads as done — nothing owed.
      translationConfigured: isTranslationConfigured(env) || env.TRANSLATE_PROVIDER === "off",
      translationCredit: deeplCredit,
      // Capture counts, like local storage does: on a laptop the form works and nothing is
      // owed. Since §164 the recipients are the club's own, so the row asks the same question
      // the page does: is there a way out, and is there anybody at the other end.
      contactFormConfigured: contactFormReaches(env, contactRecipients),
      // The same reading the Costuri panel shows, never a second request (§335): null when
      // Neon could not be read at all, so "no quota" and "we could not check" both read `open`.
      neonQuota: neon.ok ? { quotaCuHours: neon.consumption.quotaCuHours, usedCuHours: neon.consumption.cuHours } : null,
      onAzure: runsOnAzure(),
      clubMailboxRefusals: clubMailboxesToFix(clubMailboxes),
      clubMailboxesRemoved: clubMailboxes.length - clubMailboxesToFix(clubMailboxes),
      deliveryEvidence,
      emailAttention,
      membershipRequests: await countRequests(db),
    }),
  );

  // The refusal codes (`?error=FORBIDDEN|VALIDATION_ERROR`, from the Neon and Mailgun plan actions) are
  // `Admin.errors.*`, shared by every backoffice page — `Admin.tasks.errors` does not exist.
  const tErrors = await getTranslations("Admin.errors");
  /*
    The older pictures' button (§430), on the list of what is owed while anything is left to
    convert — one count, only for this panel, and nothing where there is no store to convert in.
  */
  const olderPictures = panel === "club" && isStorageConfigured() ? await countOlderPictures(db) : 0;
  /*
    How many the press just made failed, from the address the action lands on — said on the card
    with what to do, not only in the toast that fades (§430). A number and nothing else; any other
    value reads as none.
  */
  const failedRaw = query.saved === "picturesLadderedFailed" ? Number(first(query.failed)) : 0;
  const lastPressFailed = Number.isSafeInteger(failedRaw) && failedRaw > 0 ? failedRaw : 0;
  // Over every row, filter or not: what blocks a real registration is not a matter of view.
  const blocking = tasks.filter((task) => task.state === "blocking").length;

  /**
   * What the list shows and what the counter counts are the same rows (§150): "De făcut: 2 ·
   * Gata: 3" describes the list under it, whichever filter is on. Each chip row keeps the
   * other's choice, so the two combine; a string href from `getPathname`, since a component
   * reference cannot cross into MUI's client component from here (the events listing's pattern).
   */
  const shown = filterTasks(tasks, filter);
  const counts = countTasks(shown);
  const filterHref = (patch: Partial<typeof filter>) => {
    const next = { ...filter, ...patch };
    return getPathname({
      locale,
      href: {
        pathname: "/admin/tasks",
        query: { ...(next.owner ? { owner: next.owner } : {}), ...(next.kind ? { kind: next.kind } : {}) },
      },
    });
  };
  /*
    The rows grouped by what they ask (§847): the red ones first, under their own heading, then what is
    still to do, then «Gata» folded away — the order `sortTasks` already made, cut where the state changes.
  */
  const groups = PENDING_GROUPS.map((state) => ({ state, rows: shown.filter((task) => task.state === state) })).filter((group) => group.rows.length > 0);
  const doneRows = shown.filter((task) => task.state === "done");

  /** The sentence that says the row's state, from the catalogue: its own `text` key, or `todo`/`done`. */
  const sentenceOf = (task: (typeof shown)[number]) => {
    const sentence = task.text ?? (task.state === "done" ? "done" : "todo");
    // A row said by a count (§671) reads its form, never an ICU plural; its own values beside the page's.
    const key = task.count !== undefined && task.state !== "done" ? `${sentence}.${countForm(task.count, locale)}` : sentence;
    return t(`items.${task.id}.${key}`, { ...howValues, ...task.values, ...(task.count !== undefined ? { count: task.count } : {}) });
  };

  /*
    One task, the house's row (`row-fold.ts`, §842): the line in words — the title and the sentence that
    says its state — and its facts on the right: the state's chip, then who it waits on and what sort of
    work it is, the same words the filters use. A row still owed is the `<summary>` of its own fold, which
    opens in place onto where it is done (the backoffice screen, a race's registrations) and how, step by
    step with this deployment's values filled in ("things should be self-explanatory in the admin
    console" — the owner, 2026-09-17); its picture is the «?» of help, not the pencil, since nothing in it
    is edited. A row that is done is the line alone. The row's address (`#task-…`) is the fold itself, so
    `OpenFoldFromHash` opens it for the editors' grey «Copiază și tradu tot» (§482).
  */
  const taskRow = (task: (typeof shown)[number]) => {
    const owed = task.state !== "done";
    const registrationsLink = task.registrationsOf && (
      <Box
        component="a"
        href={getPathname({ locale, href: { pathname: "/admin/registrations", query: { eventId: task.registrationsOf.eventId, bounced: "1" } } })}
        data-testid="task-registrations"
        sx={{ display: "inline-flex", alignItems: "center", minHeight: 44, fontSize: "0.875rem", fontWeight: 500 }}
      >
        {t(`items.${task.id}.link`, { event: task.registrationsOf.title })}
      </Box>
    );
    const words = (
      <Box sx={{ gridArea: "words", minWidth: 0 }}>
        <Typography component="h4" variant="body2" sx={{ fontWeight: 600 }}>
          {t(`items.${task.id}.title`, howValues)}
        </Typography>
        {/* The row's own sentence for its state when `todo`/`done` cannot say it — a key that is set and does not work is neither (§288). */}
        <Typography component="span" variant="body2" color="text.secondary" sx={{ display: "block", wordBreak: "break-word" }}>
          {sentenceOf(task)}
          {task.detail && ` — ${task.detail}`}
        </Typography>
        {!owed && registrationsLink}
      </Box>
    );
    const facts = (
      <Box sx={FACTS_SX}>
        <StatusChip
          inline
          glyph={task.state === "blocking" ? "priorityUrgent" : task.state === "broken" ? "failed" : task.state === "open" ? "planned" : "done"}
          color={STATE_COLOR[task.state]}
          label={task.label ? t(`stateLabel.${task.label}`) : t(`state.${task.state}`)}
        />
        {/* Who it is waiting on — the difference between a list somebody acts on and a list they scroll past — and what sort of work it is. */}
        <Typography component="span" variant="caption" color="text.secondary">
          <span>{t(`owner.${task.owner}`)}</span>
          {" · "}
          <span>{t(`kind.${task.kind}`)}</span>
        </Typography>
      </Box>
    );
    return (
      <Box component="li" key={task.key ?? task.id} data-testid="task-row" data-state={task.state} sx={ROW_SX}>
        <Box component={owed ? "details" : "div"} id={`task-${task.key ?? task.id}`} sx={owed ? { scrollMarginTop: 16 } : { ...READ_LINE_SX, scrollMarginTop: 16 }}>
          {owed ? (
            <>
              <Box component="summary" title={t("howTitle")} sx={SUMMARY_SX}>
                {words}
                {facts}
                <HowIcon aria-hidden fontSize="small" sx={PENCIL_SX} />
              </Box>
              <Stack spacing={0.5} sx={{ pb: 1.5, pt: 0.5, alignItems: "flex-start" }}>
                {/* Where it is done, when that is a screen of this backoffice (§516). */}
                <TaskTargetLink locale={locale} role={actor.role} target={TASK_TARGETS[task.id]} />
                {/* A race's registrations, filtered to the emails that ask somebody to act (§671): 44 pixels, as every row link. */}
                {registrationsLink}
                <Typography component="h5" variant="body2" sx={{ fontWeight: 500, pt: 0.5 }}>
                  {t("howTitle")}
                </Typography>
                <Box component="ol" sx={{ m: 0, pl: 2.5, "& li": { mb: 0.75 } }}>
                  {(t.raw(`items.${task.id}.${task.steps ?? "how"}`) as string[]).map((step, index) => (
                    <Typography component="li" variant="body2" key={index} sx={{ wordBreak: "break-word" }}>
                      {fill(step)}
                    </Typography>
                  ))}
                </Box>
              </Stack>
            </>
          ) : (
            <>
              {words}
              {facts}
            </>
          )}
        </Box>
      </Box>
    );
  };

  // Only what is still undecided: a settled question rendered "answered" for ever is a line to
  // scroll past, and the section disappears entirely when nothing is open. It reads one fact since
  // the cost table moved to «Setări» → «Costuri» (§516).
  const decisions = moneyDecisions({ hasPaidEvent, emailPlan: emailPlan.plan, raceHasRun }).filter((decision) => decision.state === "open");

  return (
    <Stack spacing={3} sx={{ py: { xs: 2, sm: 3 } }}>
      <Box>
        <Typography variant="h2" sx={{ fontSize: "1.25rem" }} gutterBottom>
          {t("title")}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t("intro")}
        </Typography>
        {/* The counter (§150; the owner: "show a counter of how many items are pending"):
            the rows below it, counted — so the figure follows the filter. */}
        <Typography variant="body1" sx={{ mt: 1, fontWeight: 500 }}>
          {t("summary", { pending: counts.pending, done: counts.done })}
        </Typography>
        {shown.length > 0 && counts.pending === 0 && (
          <Typography variant="body2" color="text.secondary">
            {t("allDone")}
          </Typography>
        )}
      </Box>

      <Box id="admin-alert" tabIndex={-1} sx={{ scrollMarginTop: 16 }}>
        {typeof query.error === "string" && <Alert severity="error">{tErrors(query.error)}</Alert>}
      </Box>

      <Alert severity={blocking > 0 ? "warning" : "success"}>
        {blocking > 0 ? t("blockingSummary", { count: blocking }) : t("nothingBlocking")}
      </Alert>

      {/* The panels (§265), and the system's own screen beside them: `/devs` answers "is it
          working" and this one answers "what do we still owe", which are two halves of one
          question the club asks together. */}
      <TasksSubNav {...subNav} />

      {panel === "club" && (
        <>
        {/* A thing owed once (§430): the pictures from before §414 get their phone sizes. Gone at zero. */}
        {olderPictures > 0 && canManageClubSettings(actor.role) && <OlderPicturesPanel locale={locale} left={olderPictures} lastFailed={lastPressFailed} />}

        {/* Who and what kind — two rows of chip links (§150), each keeping the other's choice. The link is 44 px tall; the chip inside it is small. */}
        <Stack spacing={0.5}>
          <Stack component="nav" aria-label={t("filter.who")} direction="row" sx={{ flexWrap: "wrap", alignItems: "center", columnGap: 0.5 }}>
            <Typography variant="body2" color="text.secondary" sx={{ mr: 0.5 }}>
              {t("filter.who")}:
            </Typography>
            {[undefined, ...TASK_OWNERS].map((candidate) => (
              <ChipLink
                key={candidate ?? "all"}
                href={filterHref({ owner: candidate })}
                label={candidate ? t(`owner.${candidate}`) : t("filter.all")}
                active={candidate === filter.owner}
                current={candidate === filter.owner ? "page" : undefined}
              />
            ))}
          </Stack>
          <Stack component="nav" aria-label={t("filter.kind")} direction="row" sx={{ flexWrap: "wrap", alignItems: "center", columnGap: 0.5 }}>
            <Typography variant="body2" color="text.secondary" sx={{ mr: 0.5 }}>
              {t("filter.kind")}:
            </Typography>
            {[undefined, ...TASK_KINDS].map((candidate) => (
              <ChipLink
                key={candidate ?? "all"}
                href={filterHref({ kind: candidate })}
                label={candidate ? t(`kind.${candidate}`) : t("filter.all")}
                active={candidate === filter.kind}
                current={candidate === filter.kind ? "page" : undefined}
              />
            ))}
          </Stack>
        </Stack>

        {/* Email has stopped (§98). Red, above the list, because every row below assumes the
            confirmations are going out — and this page is the one the club opens. */}
        {email.status === "stalled" && (
          <Alert severity="error">
            <Typography variant="body2" sx={{ fontWeight: 500 }}>
              {t("emailStalled.title")}
            </Typography>
            {email.deferred > 0 && (
              <Typography variant="body2" sx={{ mt: 0.5 }}>
                {t("emailStalled.deferred", {
                  count: email.deferred,
                  allowance: volume.allowance ?? "—",
                  resumesAt: email.resumesAt
                    ? formatDay(new Date(email.resumesAt), { locale, timeZone: CLUB_TIME_ZONE, style: "short", withTime: true, position: "inline" })
                    : "—",
                  zoneWords: ZONE_WORDS[locale === "en" ? "en" : "ro"],
                })}
              </Typography>
            )}
            {email.failed > 0 && (
              <Typography variant="body2" sx={{ mt: 0.5 }}>
                {t("emailStalled.failed", { count: email.failed, reason: email.lastError ?? "—" })}
              </Typography>
            )}
            {email.overdue > 0 && (
              <Typography variant="body2" sx={{ mt: 0.5 }}>
                {t("emailStalled.overdue", { count: email.overdue })}
              </Typography>
            )}
            <Typography variant="body2" sx={{ mt: 0.5 }}>
              {t("emailStalled.notify")}
            </Typography>
          </Alert>
        )}

        {shown.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            {t("noneMatch")}
          </Typography>
        ) : (
          /*
            One list a reader scans (§847; it was a column of bordered cards, one per row): a heading per
            state still owed, the rows under it, and «Gata» a fold of its own, closed while anything is
            owed — open when the filter leaves nothing else.
          */
          <Stack component="section" spacing={2} aria-label={t("listLabel")} data-testid="task-list">
            {groups.map((group) => (
              <Box key={group.state}>
                <Typography id={`tasks-group-${group.state}`} variant="subtitle1" component="h3" sx={{ fontWeight: 600 }}>
                  {t(`groups.${group.state}`, { count: group.rows.length })}
                </Typography>
                <Box component="ul" aria-labelledby={`tasks-group-${group.state}`} sx={{ listStyle: "none", m: 0, p: 0 }}>
                  {group.rows.map(taskRow)}
                </Box>
              </Box>
            ))}
            {doneRows.length > 0 && (
              <Panel glyph="confirmation" collapsible level={3} title={t("groups.done", { count: doneRows.length })} openWhen={{ inUse: counts.pending === 0 }} data-testid="tasks-done">
                <Box component="ul" aria-label={t("groups.done", { count: doneRows.length })} sx={{ listStyle: "none", m: 0, p: 0 }}>
                  {doneRows.map(taskRow)}
                </Box>
              </Panel>
            )}
          </Stack>
        )}
        </>
      )}

      {panel === "club" && (
        <>
        {/*
          A fact is something to read; a decision is a question with somebody's name on it. Only
          the open ones — a question that has been answered is a fact, and lives above. The same row
          as the tasks', a line with nothing to open.
        */}
        {decisions.length > 0 && (
          <Box component="section">
            <Typography variant="h2" sx={{ fontSize: "1.25rem", mb: 1 }}>
              {t("decisionsTitle")}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
              {t("decisionsIntro")}
            </Typography>
            <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
              {decisions.map((decision) => (
                <Box component="li" key={decision.id} sx={{ ...ROW_SX, ...READ_LINE_SX }}>
                  <Box sx={{ gridArea: "words", minWidth: 0 }}>
                    <Typography component="h3" variant="body2" sx={{ fontWeight: 600 }}>
                      {t(`decisions.${decision.id}.question`)}
                    </Typography>
                    <Typography component="span" variant="body2" color="text.secondary" sx={{ display: "block" }}>
                      {t(`decisions.${decision.id}.open`)}
                    </Typography>
                  </Box>
                  <Box sx={FACTS_SX}>
                    <StatusChip inline glyph="open" color="warning" label={t("decisionState.open")} />
                    <Typography component="span" variant="caption" color="text.secondary">
                      {t(`owner.${decision.owner}`)}
                    </Typography>
                  </Box>
                </Box>
              ))}
            </Box>
          </Box>
        )}
        </>
      )}
    </Stack>
  );
}
