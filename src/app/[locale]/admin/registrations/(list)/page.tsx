import CampaignIcon from "@mui/icons-material/Campaign";
import CardMembershipIcon from "@mui/icons-material/CardMembership";
import RemoveCircleIcon from "@mui/icons-material/RemoveCircle";
import UnsubscribeIcon from "@mui/icons-material/Unsubscribe";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Checkbox from "@mui/material/Checkbox";
import Chip from "@mui/material/Chip";
import MuiLink from "@mui/material/Link";
import MenuItem from "@mui/material/MenuItem";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CLUB_TIME_ZONE, formatDay } from "@/i18n/dates";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { getPathname, Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import {
  countKits,
  countNeedingEmailActionForAdmin,
  countRegistrationsForAdmin,
  summariseRegistrationsForAdmin,
  listEventsTakingInvitations,
  listEventsWithRegistrations,
  listReconfirmAnswers,
  listRegistrationsForAdmin,
  listResubmissionMarks,
  readPlaceDeadlines,
  readPlaceOutlook,
  isReconfirmFilter,
  isRaceDayFilter,
  type RaceDayFilter,
  type ReconfirmFilter,
  REGISTRATION_SORT_KEYS,
  type RegistrationListRow,
  type RegistrationSortKey,
} from "@/modules/registrations/admin-repository";
import { formatResultTime } from "@/modules/results/domain/result-time";
import type { RegistrationStatus } from "@/db/schema/registrations";
import { declarationAsksMinorToSignByEvent } from "@/modules/legal-documents/repository";
import { registrationStatus } from "@/db/schema/registrations";
import { journeyOf } from "@/modules/registrations/domain/journey";
import { canTransition, holdsAPlace, isActiveStatus } from "@/modules/registrations/domain/state-machine";
import { missingAnswersHeld } from "@/modules/registrations/missing-answers";
import { formatRaceNumber, printedNumbersACancelWouldVoid, raceNumberOf, raceNumberTextOf } from "@/modules/registrations/domain/race-number";
import { deriveAllowedResendMessageType, familyResendTypes } from "@/modules/registrations/domain/resend";
import StaffJourney from "@/modules/registrations/ui/StaffJourney";
import FamilyChip from "@/modules/registrations/ui/FamilyChip";
import SummaryStrip from "@/modules/registrations/ui/SummaryStrip";
import PlaceDeadlines from "@/modules/registrations/ui/PlaceDeadlines";
import KitCount from "@/modules/registrations/ui/KitCount";
import MembersAndPartners from "@/modules/registrations/ui/MembersAndPartners";
import { readVolunteerKitFigures, volunteerKitHrefs } from "@/modules/volunteers/admin-list";
import { canTakeRaffleList } from "@/modules/volunteers/raffle-list";
import { listEliteEntries } from "@/modules/registrations/elite-list";
import { listEliteMarkedRegistrations } from "@/modules/registrations/elite-mark";
import { eventHoldsRaffle } from "@/modules/registrations/raffle-mark";
import type { RaffleReason } from "@/modules/volunteers/domain/raffle";
import { raffleReasonsFor } from "@/modules/volunteers/raffle-roster";
import { RaffleStandingNote, raffleNoteWords } from "@/modules/volunteers/ui/RaffleLines";
import { listAmbassadorMarkedRegistrations } from "@/modules/registrations/ambassador-mark";
import AmbassadorPanel from "@/modules/registrations/ui/AmbassadorPanel";
import ElitePanel from "@/modules/registrations/ui/ElitePanel";
import PlaceOutlook from "@/modules/registrations/ui/PlaceOutlook";
import PublicNowLine from "@/modules/registrations/ui/PublicNowLine";
import { readPublicDoor } from "@/modules/registrations/public-now";
import RowDeadlineCell from "@/modules/registrations/ui/RowDeadlineCell";
import { rowDeadlineOf } from "@/modules/registrations/domain/row-deadline";
import { cityLabel } from "@/modules/registrations/domain/city-label";
import { ageOnRaceDay } from "@/modules/registrations/domain/age";
import { deadlinesForThisRequest } from "@/modules/deadlines/request";
import GlyphChip from "@/modules/events/ui/GlyphChip";
import { familiesTogether, familyOf } from "@/modules/registrations/family-marker";
import { canEnterResults, canExportSponsorList, canKeepRegistrationNotes, canManageRegistrations, canMessageParticipants, canReadRegistrations } from "@/modules/staff-identity/domain/roles";
import { type ExportNote, listRegistrationNotesForExport } from "@/modules/registrations/notes";
import { readEmailSummaries } from "@/modules/notifications/email-summaries";
import EmailSummaryCell from "@/modules/notifications/ui/EmailSummary";
import { resultsDoorOpen } from "@/modules/results/domain/event-type";
import KeepRowPlace from "@/modules/registrations/ui/KeepRowPlace";
import NotesMark from "@/modules/registrations/ui/NotesMark";
import { notesTip } from "@/shared/notes/note-text";
import TipSpan from "@/shared/ui/TipSpan";
import RowNoteDialog from "@/shared/ui/RowNoteDialog";
import { REGISTRATION_NOTE_MAX } from "@/db/schema/registration-notes";
import { sponsorListSummary } from "@/modules/registrations/sponsor-list";
import { readSponsorRegister } from "@/modules/registrations/sponsor-register";
import SponsorListButton from "@/modules/registrations/ui/SponsorListButton";
import CheckboxField from "@/shared/ui/CheckboxField";
import { REGISTRATION_STATUS_LABEL } from "@/modules/staff-identity/domain/staff-labels";
import { requireStaff } from "@/modules/staff-identity/session";
import {
  buildListHref,
  parseListQuery,
  pageCount,
} from "@/modules/staff-identity/domain/admin-list-query";
import AdminTable, { type AdminColumn, type AdminLeadRow } from "@/modules/staff-identity/ui/AdminTable";
import { INVITATION_FILTERS, type InvitationFilter, invitationFilterOf, invitationState, inviteTarget } from "@/modules/registrations/domain/invitations";
import { registrationRowAnchor } from "@/modules/registrations/domain/list-row";
import { listEventInvitations, listOpenInvitationCountsByEvent } from "@/modules/registrations/invitation-repository";
import Panel from "@/shared/ui/Panel";
import InvitationsPanel from "@/modules/registrations/ui/InvitationsPanel";
import ReserveListPanel from "@/modules/registrations/ui/ReserveListPanel";
import WaitlistAddForm from "@/modules/registrations/ui/WaitlistAddForm";
import { listReserveEntries } from "@/modules/registrations/reserve-list";
import { chosenPartnerOf, listPartnerSuggestions, PARTNER_CHOICE_FIELD, PARTNER_FILTER_PARAM, PARTNER_NAME_FIELD, PARTNER_NAME_MAX } from "@/modules/registrations/partner-mark";
import PartnerFilterSelect from "@/modules/registrations/ui/PartnerFilterSelect";
import RowPartnerDialog from "@/modules/registrations/ui/RowPartnerDialog";
import { setRegistrationPartnerFromListAction } from "../[id]/partner-actions";
import {
  addReserveEntryAction,
  deleteReserveEntryAction,
  moveReserveEntryToEliteAction,
  moveReserveEntryToOwnAddressAction,
  renameReserveEntryAction,
  saveReserveNoteAction,
  saveReservePartnerAction,
} from "../reserve-actions";
import { deleteInvitationAction, inviteAction, resendInvitationAction, withdrawInvitationAction } from "../invitation-actions";
import { BOXED_DISCLOSURE_SX, FOLD_GLYPH_SX } from "@/shared/ui/disclosure";
import ConfirmSubmitButton from "@/shared/ui/ConfirmSubmitButton";
import GlyphButton from "@/shared/ui/GlyphButton";
import QuietHelp from "@/shared/ui/QuietHelp";
import GlyphSubmitButton from "@/shared/ui/GlyphSubmitButton";
import { ACTION_ICONS } from "@/shared/ui/action-icons";
import { CHECKBOX_TAP_TARGET, TAP_TARGET } from "@/shared/ui/tap-target";
import { readEmailVolumeToday } from "@/modules/notifications/volume";
import { countBibs, voidBibsFor } from "@/modules/registrations/bibs";
import { addRegistrationNoteFromListAction, addToWaitlistAction, bulkCancelRegistrationsAction, bulkDeleteRegistrationsAction, markBibsPrintedAction, moveReserveEntryAction, sendOutboxNowAction, setPublicRegistrationOpenAction } from "../actions";
import { resendFamilyEmailAction, resendRegistrationEmailAction } from "../[id]/actions";
import { withSendNowChoice } from "@/modules/notifications/domain/send-at-once";
import { sendNowChoiceFor } from "@/modules/notifications/send-now-choice";
import { resumesWords, stopWords } from "@/modules/notifications/ui/stop-words";
import { confirmWords } from "@/shared/feedback/confirm-words";
import ActionForm from "@/shared/forms/ActionForm";
import RecallField, { NeverKeptField } from "@/shared/forms/recall";
import { refusalMessages } from "@/shared/forms/refusal-messages";
import {
  cancelRegistrationFromRowAction,
  checkInAction,
  clearMemberTicksAction,
  confirmRegistrationNowAction,
  deleteSponsorListRecordAction,
  eraseRegistrationFromListAction,
  offerPlaceAction,
  promoteRegistrationAction,
  setBibPrintedAction,
  setClubMemberDeclaredAction,
  setOutsideCapacityAction,
  setRegistrationAmbassadorAction,
  setRegistrationEliteAction,
  setRegistrationRaffleAction,
  setRegistrationEliteTickAction,
} from "../actions";
import { previewMemberTickSweep, readRowPhones } from "@/modules/registrations/admin-service";
import { countForm, type CountForm } from "@/i18n/count-form";
import { ALL_EVENTS, AUTOMATIC, defaultEventFilter } from "@/modules/registrations/domain/default-event-filter";
import { mayEndWaitlisted, rowVerbsFor } from "@/modules/registrations/domain/row-verbs";
import { hasOneBib, oneBibHref } from "@/modules/registrations/domain/one-bib";
import { givePlaceRefusalAhead, specialGuestsListOn, staffOfferIfMadeNow, staffOfferQuestion, waitlistAddDoorOpen } from "@/modules/registrations/give-place-tip";
import { noFreePlaceValues } from "@/modules/registrations/domain/capacity";
import { outsideMarkConfirm } from "@/modules/registrations/ui/outside-mark-body";
import MailLine from "@/shared/feedback/MailLine";
import { paperConfirmationText } from "@/modules/registrations/ui/PaperConfirmationTip";
import RegistrationRowMenu, { type RegistrationMenuItem } from "@/modules/registrations/ui/RegistrationRowMenu";
import HiddenListChip from "@/modules/registrations/ui/HiddenListChip";
import MemberChip from "@/modules/registrations/ui/MemberChip";
import RegistrationStatusChip from "@/modules/registrations/ui/RegistrationStatusChip";
import StatusChip from "@/shared/ui/StatusChip";
import TickButton from "@/shared/ui/TickButton";
import { membershipOf } from "@/modules/registrations/domain/membership";
import { memberCanonicalEmails } from "@/modules/registrations/member-ticks";
import EmailStateLine from "@/modules/registrations/ui/EmailStateLine";
import { rejectedEmailWords, resendWarning, withResendWarning } from "@/modules/registrations/ui/rejected-email-words";
import { needsEmailAction } from "@/modules/registrations/domain/email-state";
import { CLUB_NAME, CLUB_SHORT_NAME } from "@/theme/brand";
import { actionKeyOf } from "@/shared/forms/action-key";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
};

/** «Invită pe email»'s glyph, from the one registry by name (§694). */
const SendIcon = ACTION_ICONS.send;

export const dynamic = "force-dynamic";

/** The id of the bulk form, which lives below the table but owns the checkboxes inside it. */
const BULK_FORM = "bulk-cancel";

/**
 * An address in the list's «E-mail» column (§943). It may break at any character, so that a long one never widens the page —
 * and for that very reason the browser's table layout counted the column as one character wide: on a full table it was squeezed
 * to its heading's width and every address stood five characters to a line, eight lines to a row. The floor is the width of an
 * ordinary address, on the wide table only (`md`, where it is drawn): a phone's card keeps its own width.
 */
const EMAIL_CELL_SX = { display: "inline-block", minWidth: { xs: 0, md: "12rem" }, wordBreak: "break-all" } as const;

/** An event's title in «Eveniment» (§943): the same floor, for the same reason — a few lines, not a word to a line. */
const EVENT_CELL_SX = { display: "inline-block", minWidth: { xs: 0, md: "12rem" } } as const;

/** Where a one-press entry onto the official waiting list landed (§872, §888): the toasts that open its panel on the way back. */
const WAITLIST_ENTRY_SAVED: ReadonlySet<string> = new Set(["waitlistAdded", "waitlistPlaced", "registrationOffered", "registrationOfferedRaised"]);

/** The three outcomes of a partner's save, as the registration's page and a line's fold write them. */
function isPartnerOutcome(value: string | undefined): value is "partnerSaved" | "partnerCleared" | "partnerUnchanged" {
  return value === "partnerSaved" || value === "partnerCleared" || value === "partnerUnchanged";
}

function isRegistrationStatus(value: string | undefined): value is RegistrationStatus {
  return !!value && (registrationStatus.enumValues as readonly string[]).includes(value);
}

/**
 * Who is registered, and for what (BR-REQ-060-01, BR-REQ-070-01). Administrator only — §10.2
 * reserves "registrations, participants, waitlist... exports" to that role, and no other role
 * gets a hint that this screen exists: an Author or Editor guessing the URL gets 404, the same
 * pattern `admin/staff/page.tsx` uses.
 *
 * Never shows an email address in a list a wider staff role could stumble onto — the delivery
 * address is shown here, on this Administrator-only page, and nowhere public
 * (`privacy/public-surface.test.ts` is what proves that this stays true).
 *
 * ## What changed, and why it had to
 *
 * This was a stack of cards, one per registration, each carrying three inline forms. With eighty
 * people on an event it was a page an organizer scrolled rather than read, there was no way to
 * find one person short of the browser's own find-in-page, and every row of every season was
 * fetched to render it. BR-REQ-041-01 criterion 7 asks for exactly the thing it could not do:
 * find a participant by name on a phone and read their status without scrolling sideways.
 *
 * Now it is a sorted, searched, server-paginated table (`AdminTable`, which documents why it is
 * not a data grid). The row still carries the cheap verbs. The two that need a typed reason moved:
 * cancelling several at once is the bulk form below the table, and everything about one person —
 * rename, cancel, erase — is on their own page, which is where §15.11's four verbs live in full.
 */

export default async function AdminRegistrationsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const actor = await requireStaff();
  if (!canReadRegistrations(actor.role)) notFound();

  const current = await searchParams;
  const { eventId, status, clubMember, bounced, promo, outside, partner, reconfirm, ziua, q, saved, error, cancelled, erased, failed, sent, erase, marked, voided, test, memberSweep } = current;
  // What «Trimite acum» said about Mailgun's stop (§622): from the action's own address; unreadable says nothing.
  const untilParsed = current.until ? new Date(current.until) : null;
  const untilAt = untilParsed && !Number.isNaN(untilParsed.getTime()) ? untilParsed : null;
  const carriedKind = current.stop === "paused" || current.stop === "allowance" ? current.stop : null;
  const carriedCount = current.gmail && /^\d{1,9}$/.test(current.gmail) ? Number(current.gmail) : null;
  // A press during a stop nobody carried (§622): Mailgun's rows still wait, and this list has no queue header to say so.
  const mailgunHeld = current.held === "1";
  const stopNow = new Date();
  // The printed numbers a bulk cancel just made void (§311), as the action wrote them: digits
  // and commas only, whatever the address bar says, and a race's worth at most.
  // A repeated key (`?voided=1&voided=2`) arrives as a list at runtime; only digits are ever read back.
  const voidedRaw: string = Array.isArray(voided) ? (voided as string[]).join(",") : (voided ?? "");
  const voidedNow = voidedRaw.split(",").filter((part) => /^\d{1,5}$/.test(part)).slice(0, 100);

  const query = parseListQuery(current, {
    sortable: REGISTRATION_SORT_KEYS,
    // Newest first: the registration somebody is asking about is almost always a recent one.
    defaultSort: "submitted",
    defaultDir: "desc",
  });

  const filters: {
    eventId?: string;
    status?: RegistrationStatus;
    clubMember?: true;
    members?: readonly string[];
    emailBounced?: true;
    promoConsented?: true;
    outsideCapacity?: true;
    fromPartner?: true;
    partner?: string;
    reconfirm?: ReconfirmFilter;
    raceDay?: RaceDayFilter;
    search?: string;
  } = {
    status: isRegistrationStatus(status) ? status : undefined,
    // One-way: it narrows to the members, declared or verified (§662), and never to the ones who did not
    // tick (`admin-repository.ts` says why).
    clubMember: clubMember === "1" || undefined,
    emailBounced: bounced === "1" || undefined,
    // «Doar cu oferte și beneficii» (§581): who said yes, by the one condition of §570 (`promoListed`).
    promoConsented: promo === "1" || undefined,
    // «În afara locurilor» (§643): the strip's own pill, narrowing to the rows seated outside the places.
    outsideCapacity: outside === "1" || undefined,
    // «De la parteneri» (the decision «De la parteneri»): the rows with a partner's name — in the list's one `WHERE`, so its count and pages too.
    fromPartner: partner === "1" || undefined,
    // «Reconfirmare» (the decision «Cere reconfirmarea»): one of three answers — in the same `WHERE`, so its count and pages too.
    reconfirm: isReconfirmFilter(reconfirm) ? reconfirm : undefined,
    // «Ziua cursei» (§1053): who came, who finished, who never came — in the same `WHERE`, so its count and pages too.
    raceDay: isRaceDayFilter(ziua) ? ziua : undefined,
    search: q || undefined,
  };

  const db = getDb();
  /*
    The events come first now, because the default filter is derived from them (§178): with no
    eventId in the query the list is about the club's featured event, which is the one anybody
    opening this page is asking about. "Toate evenimentele" stays one press away as `all`.

    Unless a name was typed and no event chosen (§312): then every event, because somebody
    searching for a person must not be told "nobody" by a filter they never set.
  */
  const [volume, events, members] = await Promise.all([
    readEmailVolumeToday(db, new Date()),
    listEventsWithRegistrations(db, locale),
    // «Membru (verificat)» (§662): the member accounts' canonical addresses, read once for the list, its count and its strip.
    memberCanonicalEmails(db),
  ]);
  filters.members = [...members];
  const eventFilter = defaultEventFilter(eventId, events, q);
  filters.eventId = eventFilter.eventId;
  const featuredEvent = events.find((event) => event.featured) ?? null;
  /*
    The chosen event's partners (the list's column «Partener»), read once for the page: the filter's names, every row's editor
    and the internal list's boxes. With every event listed there are none — a partner is chosen within one event, as the page's
    other event-bound tools are. The one-partner filter is a name among them, in their spelling; anything else is ignored.
  */
  const partnerSuggestions = filters.eventId ? await listPartnerSuggestions(db, actor, filters.eventId) : [];
  const chosenPartner = chosenPartnerOf(current[PARTNER_FILTER_PARAM], partnerSuggestions);
  filters.partner = chosenPartner ?? undefined;

  const deadlinesNow = new Date();
  const [sortedRows, registrationsTotal, summary, bibs, voidBibs, sponsors, placeDeadlines, needingEmailAction, kits, places, publicDoor, volunteerKits, sponsorRegister] = await Promise.all([
    listRegistrationsForAdmin(
      db,
      filters,
      { limit: query.limit, offset: query.offset, sort: query.sort as RegistrationSortKey, dir: query.dir },
      // The same clock as the «Până când» cells (§650), so the order is the order of the dates on screen.
      deadlinesNow,
    ),
    countRegistrationsForAdmin(db, filters),
    /*
      The counter (§246). Deliberately blind to the *status* filter: the strip's job is to say
      how this event stands, and one that emptied to a single number as soon as somebody
      filtered by "confirmate" would answer a question nobody asked. One grouped query, the
      same `WHERE` as the list, so the page costs one round trip more rather than five.
    */
    // …and blind to «În afara locurilor» (§643) the same way: its pill is one more filter of the strip.
    summariseRegistrationsForAdmin(db, { ...filters, status: undefined, outsideCapacity: undefined }),
    /*
      How many bibs this event has and how many are still unprinted (§264). One grouped count,
      and only when the list is about a single event — "all events" has no sheet to print, and
      the club's database bills compute time (§68).
    */
    filters.eventId ? countBibs(db, filters.eventId) : Promise.resolve({ total: 0, unprinted: 0 }),
    /*
      The printed bibs that belong to nobody any more (§311) — the numbers themselves, because
      the panel names each one as a link and there are a handful per race. `countBibs` cannot
      carry them: its scope is the sheet's, which is confirmed rows only, and that exclusion is
      the rule this list is the other half of.
    */
    filters.eventId ? voidBibsFor(db, filters.eventId) : Promise.resolve([]),
    // «Descarcă lista pentru sponsori» for the chosen event (§570): the count only, for the roles that may take it.
    filters.eventId && canExportSponsorList(actor.role) ? sponsorListSummary(db, actor, { eventId: filters.eventId, now: new Date() }) : Promise.resolve(null),
    // «Când se pierde un loc» (§635): one grouped count of the event's real rows, and the club's deadlines — one event only.
    filters.eventId
      ? Promise.all([readPlaceDeadlines(db, filters.eventId, deadlinesNow), deadlinesForThisRequest()]).then(([facts, deadlines]) => (facts ? { ...facts, deadlines } : null))
      : Promise.resolve(null),
    // «Doar cu un email respins ({n})» (§671): how many the tick would keep under the other filters, before anybody ticks it.
    countNeedingEmailActionForAdmin(db, { ...filters, emailBounced: undefined }),
    // «Kituri de pregătit» (the owner, 2026-10-29): everyone holding a place and the open invitations, by T-shirt size — one event only.
    filters.eventId ? countKits(db, filters.eventId, deadlinesNow) : Promise.resolve(null),
    // «Locuri» (the owner, 2026-11-03): taken, free, both lists, how many can be let in — one event with a capacity only.
    filters.eventId ? readPlaceOutlook(db, filters.eventId, deadlinesNow) : Promise.resolve(null),
    // «Pe site acum» (§906): what the public meets this minute, by the public card's predicate, and the tick beside it — one event only.
    filters.eventId ? readPublicDoor(db, filters.eventId, deadlinesNow) : Promise.resolve(null),
    // The kits' volunteers (§904): the event's volunteers by state and «Are kit» in one read — «cu kit» in the kits' title and line, «fără kit» in the line; `countKits` is untouched.
    filters.eventId ? readVolunteerKitFigures(db, filters.eventId) : Promise.resolve(null),
    // «Liste date sponsorilor» (§929): the lists already given for this event and for every event, and the recipients written before.
    filters.eventId && canExportSponsorList(actor.role) ? readSponsorRegister(db, actor, { eventId: filters.eventId, locale }) : Promise.resolve(null),
  ]);

  /*
    «Stare» asking for invitations (§943): the grid is that state's invitations and nothing else — a registration has no
    such state — so the page's own rows and its count stand empty, and the invitations are drawn as the lead rows below.
    Only with one event chosen, where invitations are listed; with every event the three choices are not offered and the
    parameter says nothing.
  */
  const invitationFilter = filters.eventId ? invitationFilterOf(status) : null;
  // What the table counts under itself: the registrations that match — none of them while the invitations are asked for.
  const total = invitationFilter ? 0 : registrationsTotal;
  // A family's rows side by side (§588), where its first row falls in the chosen order; phone cards read the same rows.
  const rows = invitationFilter ? [] : familiesTogether(sortedRows);
  /*
    Who filled the form again, for the rows on this page only (§312): one grouped read of the
    audit trail keyed on the ids just fetched, so a page of twenty-five costs one query, not
    twenty-five. Beside the translations, which it does not depend on.
  */
  const [resubmissions, rowNotes, emailSummaries, family, t, minorSigns, reconfirmAnswers] = await Promise.all([
    listResubmissionMarks(db, rows.map((row) => row.id)),
    // «Note interne» (§777, §943): each row's live notes, newest first — one grouped read over the page's ids, only for a
    // role that may keep notes. The marker says how many and, in its tooltip, the words; never on the desk.
    canKeepRegistrationNotes(actor.role) ? listRegistrationNotesForExport(db, actor, rows.map((row) => row.id)) : Promise.resolve(new Map<string, ExportNote[]>()),
    // «Emailuri» (§960): each row's three newest emails and how many it has in all — one read over the page's ids (the index
    // of the registration's own «Emailuri»), and only for the Administrator and the Superadministrator, whose that fold is
    // (§915). For the Organizer the reader is not called and the column is not drawn; the reader asks for the role again.
    canManageRegistrations(actor) ? readEmailSummaries(db, actor, { registrationIds: rows.map((row) => row.id) }) : Promise.resolve(null),
    // The family marker (§543): the other people on each row's address at its event, one query per page.
    familyOf(db, rows),
    getTranslations("Admin"),
    /*
      Whether "Confirmă pe hârtie" on a minor attests the minor's signature too (§330): the
      declaration in effect, per event (a race signs its own kind, trail or road, §515) and per
      language, looked up by each row's own. Only for the events of the minors on the page — the
      confirmation's sentence is the only thing that reads it.
    */
    declarationAsksMinorToSignByEvent(
      db,
      new Date(),
      rows.filter((row) => row.guardianName).map((row) => row.eventId),
    ),
    /*
      «A reconfirmat» (the decision «Cere reconfirmarea», §1019): each row's answer, one grouped read over the page's ids — the
      reader the export's «Reconfirmare» calls, by the definition the filter `reconfirm` narrows with, so the three never disagree.
    */
    listReconfirmAnswers(db, rows.map((row) => row.id)),
  ]);
  // Every verb that writes asks first and says who is emailed (§384).
  const words = await confirmWords();
  // A partner's save says on the list what its toast says (`Feedback.toast.partner*`).
  const feedback = await getTranslations("Feedback");
  /*
    «Adaugă o notă» on every row (the owner, 2026-11-11: «trebuie sa pot adauga comentarii direct de aici»): only for a role
    that may keep notes, with the refusal's words cut to the four sentences the dialog can meet — the whole catalogue
    would travel with every row. The press asks the role again on the server (BR-REQ-060-01).
  */
  const noteRefusal = canKeepRegistrationNotes(actor.role)
    ? await refusalMessages({ body: t("registrations.notes.label") }).then((all) => ({
        ...all,
        errors: Object.fromEntries(["NOTE_EMPTY", "NOTE_TOO_LONG", "NOT_FOUND", "FORBIDDEN"].map((code) => [code, all.errors[code]])),
      }))
    : null;
  /*
    The row's partner (the list's column «Partener»): the press for the role `setRegistrationPartner` lets write it — the
    Administrator and above, the action and the service asking again (BR-REQ-060-01) — and only while one event is chosen, as
    the page's other event-bound tools: the select offers that event's partners. The refusal's words cut to what the dialog
    can meet, as the note's are.
  */
  const partnerRefusal =
    canManageRegistrations(actor.role) && filters.eventId
      ? await refusalMessages({ [PARTNER_NAME_FIELD]: t("partner.rowNew"), [PARTNER_CHOICE_FIELD]: t("partner.rowChoice") }).then((all) => ({
          ...all,
          errors: Object.fromEntries(["VALIDATION_ERROR", "PARTNER_NAME_MISSING", "NOT_FOUND", "FORBIDDEN"].map((code) => [code, all.errors[code]])),
        }))
      : null;
  /*
    Why «Dă-i un loc» would be refused, per event on the page (§592): the rows grouped by event,
    one door read each (cached per request), and only where a waiting row offers the verb.
  */
  const waitingEvents = [...new Set(canManageRegistrations(actor.role) ? rows.filter((row) => row.status === "WAITLISTED").map((row) => row.eventId) : [])];
  const givePlaceWhy = new Map(await Promise.all(waitingEvents.map(async (id) => [id, await givePlaceRefusalAhead(id)] as const)));
  /*
    «Trimite-i oferta» from the «⋮» (§615, §642, on the list since §888): the question per event on the page —
    the deadline, a supplementary place, the close — cached per request; null once the event has started, when
    the item is not drawn.
  */
  const offerAhead = new Map(await Promise.all(waitingEvents.map(async (id) => [id, await staffOfferIfMadeNow(id, locale)] as const)));

  const basePath = getPathname({ locale, href: "/admin/registrations" });
  /** Only the list-shaping keys travel with a sort link or a page link. */
  const listParams = {
    eventId: eventFilter.selected,
    status,
    clubMember,
    bounced,
    // Rides with every sort, page and export link (§581): the file is the rows on screen.
    promo: promo === "1" ? "1" : undefined,
    outside: outside === "1" ? "1" : undefined,
    // «De la parteneri»: rides with every sort, page and export link, as the promo filter does — the file is the rows on screen.
    partner: partner === "1" ? "1" : undefined,
    // One partner (the list's column «Partener»): only as the server validated it, so an unknown name never travels on.
    [PARTNER_FILTER_PARAM]: chosenPartner ?? undefined,
    // «Reconfirmare»: rides with every sort, page and export link, as the partner filter does.
    reconfirm: isReconfirmFilter(reconfirm) ? reconfirm : undefined,
    ziua: isRaceDayFilter(ziua) ? ziua : undefined,
    q,
    sort: current.sort,
    dir: current.dir,
    page: current.page,
    perPage: current.perPage,
  };
  const listQueryString = buildListHref("", listParams, {}).replace(/^\?/, "");
  // A press on a row comes back to the row's page (§747), every filter kept, so the row's new chip is in view.
  const rowReturnQueryString = buildListHref("", listParams, { page: current.page }).replace(/^\?/, "");
  /*
    The export's query names the scope the screen resolved, never the automatic one (§312,
    §15.10): the file is the set that was on screen when the button was pressed, even if the
    club features another event before the link is followed. The route runs the same
    `defaultEventFilter` over it, so `all` and a bookmarked link mean there what they mean here.
  */
  const exportQueryString = buildListHref("", listParams, { eventId: eventFilter.eventId ?? ALL_EVENTS }).replace(/^\?/, "");
  const hasFilters = Boolean(eventId || status || clubMember || bounced || promo === "1" || outside === "1" || partner === "1" || chosenPartner || isReconfirmFilter(reconfirm) || isRaceDayFilter(ziua) || q);
  /*
    Nobody chose a filter, yet the list is still narrowed: `defaultEventFilter` scoped it to the
    featured event with no URL parameter to show for it (§178). This is the shape §277 named —
    "the control that would have explained it, the event filter, was inside a fold §269 had
    closed" — so the fold below has to open, and say the scope, on this case too, not only on
    `hasFilters`.
  */
  const autoScopedToFeatured = !hasFilters && Boolean(eventFilter.eventId);

  /*
    Where the erase panel opens, and where it closes back to (§180).

    `page` is patched in explicitly on both, because `buildListHref` drops it by default — right
    for a filter or a sort, which should land you on the first page of the new list, and wrong
    here: erasing the third row of page four must come back to page four, not to page one.
  */
  const eraseHref = (registrationId: string): string =>
    `${buildListHref(basePath, listParams, { erase: registrationId, page: current.page })}#erase-panel`;
  const eraseReturnQuery = buildListHref("", listParams, { page: current.page }).replace(/^\?/, "");

  /*
    The row the panel is about — found among the rows already fetched, never fetched by id.

    That is the whole guard on the query parameter, and it is enough: a row that is not on the
    page in front of you cannot be named, so `?erase=<some other id>` opens nothing, and the
    name the panel asks to have typed is a name that is genuinely on screen. `requireStaffCapability`
    in the action is what actually refuses the erasure (BR-REQ-060-01); this decides only what
    is drawn.
  */
  const eraseTarget = erase ? (rows.find((row) => row.id === erase) ?? null) : null;
  /*
    Everything on this screen that *changes* a registration (§289).

    The page itself is open to whoever may read the list — the Organizer since the owner asked
    for it — so every verb that was implicitly Administrator's because the screen was has to say
    so for itself now: erasure, the bulk cancel, the resend, the printing marks and "send now".
    Each of them is refused again in its service (BR-REQ-060-01); this is what keeps a button off
    the screen instead of letting the refusal arrive afterwards as an error code, which is the
    complaint that started §289's sibling fix.
  */
  const mayManage = canManageRegistrations(actor.role);
  // «Adaugă pe lista de așteptare» (§875) is drawn only where the press can succeed: the door of «Dă-i un loc acum» (§637).
  const waitlistAddOpen = mayManage && filters.eventId ? await waitlistAddDoorOpen(filters.eventId) : false;
  // «Pe adresa mea, invitat special» on a line of the internal list: the press while the event's switch is on, else the sentence that says where it is.
  const specialGuestsOn = waitlistAddOpen && filters.eventId ? await specialGuestsListOn(filters.eventId) : false;
  // «Tombolă» (§949): the column of an event that holds a raffle («Avem tombolă» in its editor), with that one event chosen.
  const raffleOn = filters.eventId ? await eventHoldsRaffle(db, filters.eventId) : false;
  // Beside the tick (§984): whether each row takes part, and why not, by the one answer — one read for the page's rows.
  const raffleReasons = raffleOn && filters.eventId ? await raffleReasonsFor(db, filters.eventId, { registrationIds: rows.map((row) => row.id) }) : new Map<string, RaffleReason>();
  // The editor's elite card (§895): the kits' elites, the «Elite» fold and the way back from «Mută pe lista de elită» link there.
  const eliteCardHref = filters.eventId ? `${getPathname({ locale, href: { pathname: "/admin/events/[id]", params: { id: filters.eventId } } })}#bib-elite` : null;
  /*
    The «Elite» fold's two lists — the separate one (§895) and the registrations marked «Elită» (§897) — one event only; each
    reader asks the role again. The separate list's length is also the kits' elites: no registration, no place, but at the
    start with a kit.
  */
  const eliteLists = filters.eventId ? await Promise.all([listEliteEntries(db, actor, filters.eventId), listEliteMarkedRegistrations(db, actor, filters.eventId)]) : null;
  // «Ambasadori» (§948): the registrations marked «Ambasador», one event only; the reader asks the role again.
  const ambassadors = filters.eventId ? await listAmbassadorMarkedRegistrations(db, actor, filters.eventId) : null;
  // The separate list's names: among the kits' runners, the people at the start in «Locuri» and the bibs beside the registrations'.
  const eliteNames = eliteLists?.[0].length ?? 0;
  /*
    «Bife de membru fără cont de membru» (§645): the preview, read only while it is open and only
    for the role that may press it — the scope the list was resolved to (one event, or every event that
    has not started), never the page of rows on screen. The service asks the role again.
  */
  const sweepOpen = mayManage && memberSweep === "1";
  const sweepRows = sweepOpen ? await previewMemberTickSweep(db, actor, { eventId: filters.eventId }, new Date()) : [];
  const sweepEvent = filters.eventId ? (events.find((event) => event.id === filters.eventId)?.title ?? filters.eventId) : null;
  // «Clasament» (§808, §816): a race that is published or has started, before its start too — a group run has none to enter.
  const chosenEvent = filters.eventId ? events.find((event) => event.id === filters.eventId) : undefined;
  const resultsOpen = chosenEvent !== undefined && resultsDoorOpen(chosenEvent, deadlinesNow);
  // The sweep's dialog counts the rows still ticked at the press (`bodyCount`, §532's shape).
  const sweepBodyForms = t.raw("confirm.memberSweepBody") as Record<CountForm, string>;
  const sweepRowHelp = t("registrations.memberSweep.rowHelp");
  const sweepCloseHref = buildListHref(basePath, listParams, { memberSweep: undefined, page: current.page });
  // A row's resend asks «Trimite acum» or «Pune la coadă» (§540): read once, for every row.
  const sendNow = mayManage ? await sendNowChoiceFor(db, locale) : null;
  // What the bulk cancel would void among the rows it is showing (§311); said beside its help.
  const printedOnPage = printedNumbersACancelWouldVoid(rows);
  /*
    The bulk cancel's email line (§384): each ticked row the cancel can reach is one "your
    registration is cancelled", summed in the browser over the ticks at the press. A row whose
    status has no edge to CANCELLED is refused by the service and emails nobody; a test row is
    emailed but counted nowhere the club is given (§30), like the toast afterwards.
  */
  const bulkCancelEmailCount = {
    field: "registrationId",
    counts: Object.fromEntries(rows.filter((row) => row.kind !== "TEST" && canTransition(row.status, "CANCELLED")).map((row) => [row.id, 1])),
  };

  /*
    The telephones of the page's rows, for «Contact» (§943; the owner's decision: always shown, no trail): this page's own
    read, role-gated in the service — the list's shared query never carries a telephone, so neither the desk nor an
    export can. The emergency contact and the health note stay on demand and recorded (§322).
  */
  const rowPhones = await readRowPhones(db, actor, rows.map((row) => row.id));

  // The marker's number, from the same read as its tooltip's words.
  const notesCounts = new Map([...rowNotes].map(([id, notes]) => [id, notes.length]));
  // The marker's tooltip (§943): the newest notes' words, each with its day and hour, the older ones counted.
  const notesTipOf = (registrationId: string) =>
    notesTip(
      rowNotes.get(registrationId),
      (at) => formatDay(at, { locale, timeZone: CLUB_TIME_ZONE, style: "short", withTime: true }),
      (left) => t("registrations.notes.tipMore", { counted: t(`registrations.notes.count.${countForm(left, locale)}`, { count: left }) }),
    );

  // «Membru (verificat)» / «Membru (declarat)» (§662): one chip, or none; its sentence is the tooltip.
  const memberChipOf = (row: RegistrationListRow) => {
    const membership = membershipOf({ declared: row.clubMemberDeclared, verified: row.memberVerified });
    return membership && <MemberChip membership={membership} label={t(`registrations.member.${membership}`)} hint={t(`registrations.member.${membership}Hint`)} />;
  };

  const columns: readonly AdminColumn<RegistrationListRow>[] = [
    {
      key: "name",
      label: t("registrations.columnName"),
      sortable: true,
      initialDir: "asc",
      primary: true,
      render: (row) => (
        <Stack direction="row" sx={{ alignItems: "center", flexWrap: "wrap", gap: 0.5 }}>
          <Link
            href={{ pathname: "/admin/registrations/[id]", params: { id: row.id } }}
            aria-label={t("registrations.openNamed", { name: row.registeredName })}
          >
            {row.registeredName}
          </Link>
          {/* Unmistakable wherever a registration is listed, so a demonstration queue is never
              read as real sign-ups (`DECISIONS.md` §30). The export omits these rows entirely. */}
          {row.kind === "TEST" && <StatusChip glyph="test" color="warning" label={t("registrations.testKind")} />}
          {/* On the hidden list (§643, §647): counted in no place, for every role that reads the list. */}
          {row.outsideCapacity && <HiddenListChip label={t("registrations.outside.chip")} hint={t("registrations.outside.hint")} testId="outside-chip" />}
          {/* «Elită» (§897): the bib prints with the name where the number goes — for every role that reads the list. */}
          {row.elite && <StatusChip glyph="elite" color="secondary" variant="outlined" label={t("registrations.elite.chip")} testId="elite-chip" />}
          {/* «Ambasador» (§948): the club's label, the bib as any other — for every role that reads the list. */}
          {row.ambassador && <StatusChip glyph="ambassador" color="secondary" variant="outlined" label={t("registrations.ambassador.chip")} testId="ambassador-chip" />}
          {/* «A reconfirmat» (the decision «Cere reconfirmarea»): the person said «Vin» and is still registered — information, never a state;
              the answer «yes», as the filter keeps it and the export writes it (§1019). */}
          {reconfirmAnswers.get(row.id) === "yes" && <StatusChip glyph="reconfirmed" color="success" variant="outlined" label={t("reconfirm.chip")} testId="reconfirm-chip" />}
          {/* «Date lipsă» (§905): a registration still standing lacks answers the form requires — the person completes them
              from their own link, or the Administrator types them; the registration's page says which and how. */}
          {isActiveStatus(row.status) && missingAnswersHeld(row).length > 0 && (
            <StatusChip glyph="missingAnswers" color="warning" variant="outlined" label={t("registrations.missingAnswers.chip")} testId="missing-answers-chip" />
          )}
          {/* Registered from an invitation by email (§737, amending §647): who came in that way, at a glance. */}
          {row.invited && <Chip size="small" variant="outlined" color="info" label={t("registrations.invitedChip")} data-testid="invited-chip" />}
          {/* A family on one address (§543): who else is registered with it, each a link to their row. */}
          <FamilyChip
            label={t("registrations.familyChip")}
            members={(family.get(row.id) ?? []).map((member) => ({
              name: member.name,
              href: getPathname({ locale, href: { pathname: "/admin/registrations/[id]", params: { id: member.id } } }),
            }))}
          />
          {/* BR-REQ-031-06, §662: «verificat» when the address is a member account's, whatever the tick;
              «declarat» when the person ticked and no account matches — what they said, not what the club checked. */}
          {memberChipOf(row)}
          {/* "Is my name on the site?" is asked of the club, not of the platform (§186). Marked
              only when the answer is no: on an event that publishes a list most rows are on it,
              and a chip on every row is a chip nobody reads. On an event with no published list
              the mark is still true — it says what this person asked for, whatever the club
              later switches on. */}
          {row.listOptOut && (
            <Chip
              size="small"
              variant="outlined"
              label={t("registrations.notOnPublicList")}
            />
          )}
          {/* The form filled again with the same address (§312): how often and when last, in the
              chip's own words, because a `title` never shows on a phone. The sentence with the
              full date is the hover text; the registration's timeline has each one. Shown to
              whoever reads the list, the Organizer too (§289) — it changes nothing. */}
          {(() => {
            const mark = resubmissions.get(row.id);
            if (!mark) return null;
            return (
              <Chip
                size="small"
                variant="outlined"
                data-testid="resubmitted-chip"
                label={t("registrations.resubmittedChip", {
                  count: mark.count,
                  date: formatDay(mark.lastAt, { locale, timeZone: CLUB_TIME_ZONE, style: "short", withTime: true }),
                })}
                title={t("registrations.resubmittedHint", {
                  count: mark.count,
                  date: formatDay(mark.lastAt, { locale, timeZone: CLUB_TIME_ZONE, style: "long", withTime: true, position: "inline" }),
                })}
              />
            );
          })()}
          {/* «Note interne» (§777): a sticky note and the count when somebody left one; the link opens the card. */}
          {(notesCounts.get(row.id) ?? 0) > 0 && (() => {
            const noteCount = notesCounts.get(row.id) ?? 0;
            const counted = t(`registrations.notes.count.${countForm(noteCount, locale)}`, { count: noteCount });
            return (
            // The words under the pointer, without opening the registration (§943): the newest notes, the rest counted.
            <TipSpan title={notesTipOf(row.id)}>
            <NotesMark
              label={counted}
              ariaLabel={t("registrations.notes.mark", { name: row.registeredName, counted })}
              href={`${getPathname({ locale, href: { pathname: "/admin/registrations/[id]", params: { id: row.id } } })}#note-interne`}
            />
            </TipSpan>
            );
          })()}
          {/* «Adaugă o notă» («Note interne» first on the registration's page, and a note from a row of the list): beside the
              marker, or alone; a dialog over the list, and without JavaScript a link to the card. The save comes back here. */}
          {noteRefusal && (
            <RowNoteDialog
              action={addRegistrationNoteFromListAction}
              actionKey={actionKeyOf(addRegistrationNoteFromListAction)}
              messages={noteRefusal}
              fields={{ uiLocale: locale, registrationId: row.id, listQuery: rowReturnQueryString }}
              fallbackHref={`${getPathname({ locale, href: { pathname: "/admin/registrations/[id]", params: { id: row.id } } })}#note-interne`}
              label={t("registrations.notes.add")}
              ariaLabel={t("registrations.notes.addFor", { name: row.registeredName })}
              title={t("registrations.notes.dialog", { name: row.registeredName })}
              help={t("registrations.notes.help")}
              boxName="body"
              boxLabel={t("registrations.notes.add")}
              limitText={t("registrations.notes.limit", { max: REGISTRATION_NOTE_MAX })}
              max={REGISTRATION_NOTE_MAX}
              saveLabel={t("registrations.notes.save")}
              cancelLabel={words.cancel}
              settledKey={`${notesCounts.get(row.id) ?? 0}:${saved ?? ""}`}
            />
          )}
          {/* The email state in one line under the name and its chips (§663, §671): only while somebody must
              act — the cause, the email, the day — itself the link to the registration's «Emailuri». An email
              sent again waits quietly here; the registration's page says it. */}
          {row.emailState && needsEmailAction(row.emailState) && (
            <EmailStateLine
              href={`${getPathname({ locale, href: { pathname: "/admin/registrations/[id]", params: { id: row.id } } })}#emailuri`}
              words={rejectedEmailWords(
                { ...row.emailState, emailConfirmedAt: row.emailConfirmedAt, emailVerifiedAt: row.emailVerifiedAt, confirmed: row.status === "CONFIRMED" },
                locale,
                mayManage ? "administrator" : "organizer",
              )}
            />
          )}
        </Stack>
      ),
    },
    {
      /*
        «Contact» (§943; the owner, 2026-11-12: «Aș vrea să afișez și numărul de telefon al alergătorilor în grid ca să pot
        să-i sun rapid», then, told what it annuls of §322, «Da … YOLO»): the address and, under it, the telephone — as
        the person typed it, on one line, a `tel:` link a phone rings. One column for both, so the number costs the table
        no width (a column of its own did not fit the owner's 1858-px screen), and right after the name, so it is in view
        at every width and never under the pinned verbs. Always drawn on the wide table: the address used to leave it
        below `lg`, and the number is what the list is opened for on a small laptop too. «Coloane» hides it, both at once.
        An address on a line of its own, broken only when it is longer than the column (`EMAIL_CELL_SX`).
      */
      key: "email",
      label: t("registrations.columnContact"),
      hint: t("registrations.contactHint"),
      render: (row) => {
        const phone = rowPhones.get(row.id);
        return (
          <Stack spacing={0.25} sx={{ alignItems: { xs: "flex-end", md: "flex-start" } }}>
            <Box component="span" sx={EMAIL_CELL_SX}>
              {row.participantEmail}
            </Box>
            {phone && (
              <Box component="a" href={`tel:${phone.replace(/[^\d+]/g, "")}`} data-testid="row-phone" sx={{ whiteSpace: "nowrap", color: "primary.main" }}>
                {phone}
              </Box>
            )}
          </Stack>
        );
      },
    },
    {
      key: "status",
      label: t("registrations.columnStatus"),
      essential: true,
      sortable: true,
      // The state as the registration's page and the desk draw it (§847): one table, the glyph before the word.
      render: (row) => {
        /*
          Under «Anulată» or «Expirată», when it ended (§993; the owner, 2026-11-19: «când anulează cineva, vreau să văd
          și când a anulat»): the row's own `cancelled_at` or `expired_at`, no query, to the minute as the timeline says
          it. The journey's cell carried the moment only in its hover title, which a phone never shows.
        */
        const endedAt = row.status === "CANCELLED" ? row.cancelledAt : row.status === "EXPIRED" ? row.expiredAt : null;
        /*
          …and why (§1003; the owner, 2026-11-19, on the list filtered to «Anulată»: «aș vrea să văd aici și când a anulat cineva
          și de ce»): the person's own answer (§558), in the registration page's words — «Alt motiv» with their words after it —,
          or that the organizers cancelled it. Nothing for a cancellation from before the reasons were asked.
        */
        const why =
          row.status !== "CANCELLED"
            ? null
            : row.cancelReasonKind
              ? row.cancelReasonKind === "OTHER" && row.cancelReason
                ? t("registrations.cancelReasonOther", { kind: t(`registrations.cancelReasonKinds.${row.cancelReasonKind}`), text: row.cancelReason })
                : t(`registrations.cancelReasonKinds.${row.cancelReasonKind}`)
              : row.cancellationSource === "ADMIN"
                ? t("registrations.cancelledByStaff")
                : null;
        return (
          <>
            <RegistrationStatusChip status={row.status} />
            {endedAt && (
              <Box component="span" data-testid="row-ended-at" sx={{ display: "block", mt: 0.5, color: "text.secondary", fontVariantNumeric: "tabular-nums" }}>
                {formatDay(endedAt, { locale, timeZone: CLUB_TIME_ZONE, style: "short", withTime: true })}
              </Box>
            )}
            {why && (
              <Box component="span" data-testid="row-cancel-reason" sx={{ display: "block", mt: 0.25, color: "text.secondary", maxWidth: { md: "16rem" }, overflowWrap: "anywhere" }}>
                {why}
              </Box>
            )}
          </>
        );
      },
    },
    {
      /*
        «Timp» (§1055, amending §1053 — the owner, 2026-11-23: «aici timpul aș vrea să fie în coloană separată»): the row's time
        from «Clasament» (chip, else gun), else its result's status (DNF, DNS, DSQ), else «Prezent» after a check-in.
      */
      key: "raceTime",
      label: t("raceDayList.column"),
      // Fastest first on the first press (§1088); the order is `admin-repository.ts#registrationOrderBy`'s «raceTime».
      sortable: true,
      initialDir: "asc",
      render: (row) =>
        row.resultStatus === "FINISHED" && row.resultTimeMs !== null ? (
          <Box component="span" data-testid="race-day-time" sx={{ fontWeight: 700, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
            {formatResultTime(row.resultTimeMs)}
          </Box>
        ) : row.resultStatus && row.resultStatus !== "FINISHED" ? (
          <StatusChip glyph="droppedOut" color="warning" variant="outlined" label={t("raceDayList.status", { status: row.resultStatus })} testId="race-day-chip" />
        ) : row.checkedInAt ? (
          <StatusChip glyph="checkedIn" color="primary" variant="outlined" label={t("raceDayList.present")} testId="race-day-chip" />
        ) : (
          "—"
        ),
    },
    {
      // The owner's "what step each participant is in" (§145): steps done out of six and the
      // last one done, from the same derivation the registration's page shows in full.
      // Not sortable — the status column beside it is the ordered one.
      key: "journey",
      label: t("registrations.columnJourney"),
      // "3/6" cannot say what the six are (§200).
      hint: t("registrations.journey.legend"),
      // The number once the registration is confirmed (§548): the chip says "nr. 42".
      render: (row) => <StaffJourney journey={journeyOf(row)} bibNumber={raceNumberTextOf(row)} variant="compact" />,
    },
    /*
      «Emailuri» (§960; the owner, 2026-11-17: «Vreau sa vad mai clar ce mailuri a primit fiecare om»), right after the step the
      person reached — each step of the way is an email they got: the three newest, each «which email · when it left · what
      became of it», and «și încă N emailuri», the link to the registration's own «Emailuri» (`#emailuri`, §671, §915), where
      every email stands with its tries. For the Administrator and the Superadministrator alone, as that fold is: for the
      Organizer no column is drawn and nothing is read (`emailSummaries` is null), so «Până când» stands right after the step as
      before (§651). No `omitEmptyOnPhone`: «niciun email» is an answer, on a phone's card too. An invitation's lead row has no
      cell for it: an invitation is no registration. It neither sorts nor filters.
    */
    ...(emailSummaries
      ? [
          {
            key: "emails",
            label: t("emails.summary.column"),
            hint: t("emails.summary.hint"),
            render: (row) => (
              <EmailSummaryCell
                summary={emailSummaries.get(row.id)}
                href={`${getPathname({ locale, href: { pathname: "/admin/registrations/[id]", params: { id: row.id } } })}#emailuri`}
                personName={row.registeredName}
                locale={locale}
                t={t}
              />
            ),
          } satisfies AdminColumn<RegistrationListRow>,
        ]
      : []),
    {
      /*
        «Până când» (§650): until when each person can sign the declaration, accept the offer or confirm
        the address, to the minute, read from the row (`rowDeadlineOf`, no query per row; a queued offer's
        email is one `EXISTS` in the list's query, §520) and sorted by the same cases in SQL. Beside the
        step it is the deadline of; the step's cell no longer repeats it.
      */
      key: "untilWhen",
      label: t("registrations.columnUntilWhen"),
      hint: t("registrations.untilWhenHint"),
      sortable: true,
      initialDir: "asc",
      render: (row) => <RowDeadlineCell deadline={rowDeadlineOf(row, deadlinesNow)} />,
    },
    {
      /*
        The race number, as its own column (§173; the owner: "și nu văd BID-ul"). It was inside
        the journey chip, which is where somebody looks for "how far along are they" and not for
        "which number is this". On race morning it is the column the list is read by.
      */
      key: "bib",
      label: t("registrations.columnBib"),
      // What «—», a bold number and the tick mean (§313, §548) — a tap-friendly hint, because the
      // cell's own `title` never shows on a phone.
      hint: t("registrations.bibColumnHint"),
      sortable: true,
      /*
        The number once the registration is confirmed (§548, `raceNumberOf`), and «—» before: a
        number exists only from the confirmation, in confirmation order. A registration that is over
        keeps its number, retired, so a printed bib can be found and pulled (§311).
      */
      render: (row) => {
        const number = raceNumberOf(row);
        if (number === null) {
          return (
            <Box component="span" sx={{ color: "text.disabled" }}>
              —
            </Box>
          );
        }
        return (
          <Box component="span" sx={{ fontVariantNumeric: "tabular-nums", fontWeight: 700, color: "text.primary" }}>
            {formatRaceNumber(number, row.raceNumberFormat)}
            {/*
              Whether this bib is on paper (§264). A tick rather than a printer glyph, for the
              reason the editor's toolbar has words on it: the printer emoji renders as a broken
              box on the owner's own machine. It is the club's own record — set by the mark, never
              by a download.
            */}
            {row.bibPrintedAt !== null && (
              <Box
                component="span"
                title={t("registrations.bibPrintedOn", {
                  date: formatDay(row.bibPrintedAt, { locale, timeZone: CLUB_TIME_ZONE, style: "short", withTime: true, position: "inline" }),
                })}
                sx={{ ml: 0.5, color: "success.main", fontWeight: 700 }}
                aria-label={t("registrations.bibPrinted")}
              >
                ✓
              </Box>
            )}
          </Box>
        );
      },
    },
    // «Tombolă» (§949; the owner, 2026-11-16: «coloană peste tot de „participă la tombolă"» and «doar adminul și organizatorul pot bifa
    // și vedea asta»): with one event chosen that holds a raffle, whether each registration's number is on the raffle's list — a
    // one-press tick, the form posting the state it wants, for everybody who reads this list: the Organizer and the Administrators,
    // the roles this page is for. Internal: nothing public, no email, and nothing else of the registration moves.
    ...(raffleOn
      ? [
          {
            key: "raffle",
            label: t("registrations.raffle.column"),
            hint: t("registrations.raffle.columnHint"),
            render: (row) => (
              <Box component="form" action={setRegistrationRaffleAction} data-testid="registration-raffle-form">
                <input type="hidden" name="uiLocale" value={locale} />
                <input type="hidden" name="registrationId" value={row.id} />
                <input type="hidden" name="listQuery" value={rowReturnQueryString} />
                <input type="hidden" name="inRaffle" value={row.inRaffle ? "0" : "1"} />
                <TickButton
                  checked={row.inRaffle}
                  aria-label={t(row.inRaffle ? "registrations.raffle.takeOutFor" : "registrations.raffle.putInFor", { name: row.registeredName })}
                  data-testid="registration-raffle-tick"
                >
                  {t("registrations.raffle.tick")}
                </TickButton>
                {/* «În dreptul fiecărei persoane» (§984): Da, or Nu with the reason in a few words. */}
                {raffleReasons.has(row.id) && <RaffleStandingNote words={raffleNoteWords(t, raffleReasons.get(row.id) ?? "in")} takesPart={raffleReasons.get(row.id) === "in"} />}
              </Box>
            ),
          } satisfies AdminColumn<RegistrationListRow>,
        ]
      : []),
    {
      /*
        «Oraș» (§660): where the person lives, the city as typed and the country's code only when it is not
        Romania («Bristol (GB)», `cityLabel`), in both of `AdminTable`'s layouts. «—» when no city was
        given. Sorted by the city alone, the rows with none last.
      */
      key: "city",
      label: t("registrations.columnCity"),
      sortable: true,
      initialDir: "asc",
      render: (row) => {
        const label = cityLabel(row.city, row.country);
        return (
          <Box component="span" data-testid="row-city" sx={label ? undefined : { color: "text.disabled" }}>
            {label || "—"}
          </Box>
        );
      },
    },
    {
      /*
        «Vârstă» (§660): the age on the event's day (`ageOnRaceDay`, on the event's own clock), the age the
        categories and the minors' rules count (§329), not today's. «—» with no birth date. Ascending is
        the youngest first.
      */
      key: "age",
      label: t("registrations.columnAge"),
      hint: t("registrations.ageHint"),
      sortable: true,
      initialDir: "asc",
      render: (row) => {
        const age = ageOnRaceDay(row.birthDate, row.eventStartsAt, row.eventTimezone);
        return (
          <Box component="span" data-testid="row-age" sx={{ fontVariantNumeric: "tabular-nums", color: age === null ? "text.disabled" : "text.primary" }}>
            {age ?? "—"}
          </Box>
        );
      },
    },
    /*
      «Eveniment» only while every event is listed (§943): with one event chosen every row said the filter's own choice again,
      the title wrapped down a narrow column and each row grew to its height. Its floor (`EVENT_CELL_SX`) keeps a title to a few
      lines where the column is drawn.
    */
    ...(filters.eventId
      ? []
      : [
          {
            key: "event",
            label: t("registrations.columnEvent"),
            sortable: true,
            initialDir: "asc",
            render: (row) => (
              <Box component="span" sx={EVENT_CELL_SX}>
                {row.eventTitle ?? row.eventId}
              </Box>
            ),
          } satisfies AdminColumn<RegistrationListRow>,
        ]),
    {
      key: "submitted",
      label: t("registrations.columnSubmitted"),
      sortable: true,
      initialDir: "desc",
      hideBelow: "lg",
      render: (row) => formatDay(row.submittedAt, { locale, timeZone: CLUB_TIME_ZONE, style: "short", withTime: true }),
    },
    {
      /*
        «Partener» (the decision on the list's column; the owner, 2026-11-11: «o coloană separată de „partener”»): the partner's
        or sponsor's name as plain text — nothing on a row without one — for every role that reads the list; the chip «Partener:
        {name}» left the name column for it, and stays on every other screen. Sorted by the name without regard to case, the rows
        with none last either way. The last column, right before the row's verbs (§943; the owner, 2026-11-12: «Coloana de partener
        ar trebui să apară ultima»): it stood third only while the frame cut whatever stood last, and the verbs' column is pinned
        now, so nothing is cut. Optional like its neighbours: «Coloane» hides it; unlike the address it stays on the wide table at
        every width it is drawn (`md` and up, its bounded 16rem keeping it narrow), so a landscape tablet sees and sets it too; on a
        phone it is a line of the card only where there is a name or a press. A long name wraps anywhere, never widening the page.
        The press is the Administrator's, with one event chosen (`partnerRefusal`); its accessible name begins with the words it
        shows («Alege…» / «Schimbă…», WCAG 2.5.3), and its dialog closes on every page drawn after a save — the render's own
        instant in `settledKey` — so a second «unchanged» in a row closes it too.
      */
      key: "partner",
      label: t("partner.column"),
      hint: t("partner.columnHint"),
      sortable: true,
      initialDir: "asc",
      hideBelow: "md",
      omitEmptyOnPhone: true,
      render: (row) => {
        const press = partnerRefusal && (
          <RowPartnerDialog
            action={setRegistrationPartnerFromListAction}
            actionKey={actionKeyOf(setRegistrationPartnerFromListAction)}
            messages={partnerRefusal}
            fields={{ uiLocale: locale, registrationId: row.id, listQuery: rowReturnQueryString }}
            label={row.partnerName ? t("partner.rowChange") : t("partner.rowChoose")}
            ariaLabel={t(row.partnerName ? "partner.rowChangeFor" : "partner.rowPressFor", { name: row.registeredName })}
            title={t("partner.rowTitle", { name: row.registeredName })}
            help={t("partner.rowHelp")}
            choiceName={PARTNER_CHOICE_FIELD}
            choiceLabel={t("partner.rowChoice")}
            noneLabel={t("partner.none")}
            partners={partnerSuggestions}
            current={row.partnerName}
            boxName={PARTNER_NAME_FIELD}
            boxLabel={t("partner.rowNew")}
            boxHelp={t("partner.rowNewHelp", { max: PARTNER_NAME_MAX })}
            max={PARTNER_NAME_MAX}
            saveLabel={t("partner.save")}
            cancelLabel={words.cancel}
            settledKey={`${row.partnerName ?? ""}:${saved ?? ""}:${deadlinesNow.getTime()}`}
          />
        );
        if (!row.partnerName && !press) return null;
        return (
          <Stack spacing={0.25} sx={{ alignItems: { xs: "flex-end", md: "flex-start" }, minWidth: 0, maxWidth: { md: "16rem" } }}>
            {row.partnerName && (
              <Box component="span" data-testid="row-partner" sx={{ overflowWrap: "anywhere", minWidth: 0, maxWidth: "100%" }}>
                {row.partnerName}
              </Box>
            )}
            {press}
          </Stack>
        );
      },
    },
  ];

  /*
    The event's invitations in the table itself (§737; the owner, on this list: «și aici ar trebui să văd
    cumva lista de invitații»): every invitation not accepted yet — sent, expired or withdrawn — as a row
    above the registrations, in the same columns, on a quiet fill. An accepted one is a registration
    already, marked «Invitat» in its own row. Only on the first page of one event's list with no other
    filter: an invitation has no state, number or city a filter could ask about, and it is not counted in
    the results.
  */
  // A filter an invitation cannot answer hides the invitations; with «Stare» on an invitation state the search box is theirs.
  const otherFilters = Boolean((status && !invitationFilter) || clubMember || bounced || promo === "1" || outside === "1" || partner === "1" || chosenPartner || isReconfirmFilter(reconfirm) || isRaceDayFilter(ziua) || (q && !invitationFilter));
  // With «Stare» on an invitation state (§943) the invitations are the list itself: every one of that state, whatever the page.
  const leadEvent = filters.eventId && !otherFilters && (invitationFilter || query.page === 1) ? filters.eventId : null;
  const leadNow = new Date();
  // …and the search box then looks in their names and addresses, as it looks in the registrations'.
  const sought = invitationFilter && q ? q.trim().toLocaleLowerCase(locale) : "";
  const leadInvitations = leadEvent
    ? (await listEventInvitations(db, leadEvent)).filter((row) => {
        const state = invitationState(row, leadNow);
        if (!invitationFilter) return state !== "accepted";
        return state === invitationFilter && (sought === "" || row.name.toLocaleLowerCase(locale).includes(sought) || row.email.toLocaleLowerCase(locale).includes(sought));
      })
    : [];
  /*
    «Invită pe email» from anywhere, and every invited person seen (§740). On a list about one event the
    button goes to that event's panel. On «toate evenimentele» it leads to a panel by the event: the
    upcoming events the send accepts (registered here, scheduled, published, an announced start still to come), straight to it when
    there is one, a menu when there are several — and the list names, per event, the invitations nobody has
    answered, so an invited person is never nowhere. Display only: no count of the club's, no place.
  */
  const inviteEvents =
    mayManage && !filters.eventId ? await listEventsTakingInvitations(db, locale, leadNow) : [];
  const openInvitations = filters.eventId ? [] : await listOpenInvitationCountsByEvent(db, leadNow);
  const inviteWhere = inviteTarget(filters.eventId, inviteEvents);
  const invitationsHref = (id: string) => `${basePath}?eventId=${encodeURIComponent(id)}#registrations-invitations`;
  const leadWhen = (at: Date) => formatDay(at, { locale, timeZone: CLUB_TIME_ZONE, style: "short", withTime: true });
  const leadRows: AdminLeadRow[] = leadInvitations.map((row) => {
    const state = invitationState(row, leadNow);
    return {
      key: row.id,
      testId: "registrations-invitation-row",
      cells: {
        name: (
          <Stack spacing={0.5} sx={{ alignItems: "flex-start" }}>
            <Box component="span" sx={{ fontWeight: 600 }}>
              {row.name}
            </Box>
            <Chip size="small" variant="outlined" color="info" label={t("registrations.invitationRow.chip")} />
          </Stack>
        ),
        // The send's partner (the decision «De la parteneri») in the list's own column «Partener», as the registrations' rows; none, no cell.
        partner: row.partnerName ? (
          <Box component="span" data-testid="lead-partner" sx={{ overflowWrap: "anywhere", minWidth: 0, maxWidth: { xs: "100%", md: "16rem" }, display: "inline-block" }}>
            {row.partnerName}
          </Box>
        ) : undefined,
        status: <Chip size="small" color={state === "sent" ? "info" : "default"} label={t(`registrations.invitationRow.state.${state}`)} />,
        untilWhen:
          state === "sent"
            ? t("invitations.until", { deadline: leadWhen(row.expiresAt) })
            : state === "withdrawn" && row.withdrawnAt
              ? t("invitations.withdrawnAt", { at: leadWhen(row.withdrawnAt) })
              : t("invitations.expiredAt", { at: leadWhen(row.expiredAt ?? row.expiresAt) }),
        email: (
          <Box component="span" sx={EMAIL_CELL_SX}>
            {row.email}
          </Box>
        ),
        submitted: leadWhen(row.sentAt),
      },
      // To the invitation itself, where «Retrimite» and «Retrage» are — and, on one that ended unaccepted, «Șterge» right
      // here (§948; the owner, of a withdrawn invitation's row on this list: «vreau să o pot șterge!»): the Administrator's,
      // asked first, the panel's own press.
      actions: (
        <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 0.5, alignItems: "center", justifyContent: "flex-end" }}>
          <GlyphButton icon="send" href="#registrations-invitations" variant="text" size="small" sx={TAP_TARGET}>
            {t("registrations.invitationRow.open")}
          </GlyphButton>
          {mayManage && (state === "withdrawn" || state === "expired") && (
            <ActionForm
              action={deleteInvitationAction}
              confirm={{
                title: t("invitations.deleteTitle"),
                body: t("invitations.deleteBody", { name: row.name || t("invitations.anotherPerson") }),
                ...words.noMail(row.name || t("invitations.anotherPerson")),
                destructive: true,
                confirmLabel: t("invitations.delete"),
                cancelLabel: words.cancel,
              }}
              data-testid="registrations-invitation-delete-form"
            >
              <input type="hidden" name="uiLocale" value={locale} />
              <input type="hidden" name="eventId" value={row.eventId} />
              <input type="hidden" name="invitationId" value={row.id} />
              <GlyphSubmitButton icon="delete" label={t("invitations.delete")} pendingLabel={t("invitations.deleting")} variant="text" color="error" size="small" />
            </ActionForm>
          )}
        </Stack>
      ),
    };
  });

  return (
    <Stack spacing={3}>
      {/* Every backoffice page gives this id to its alert region; the Server Actions redirect
          to `#admin-alert` so the browser lands on the outcome. The theme gives `html` a
          `scroll-padding-top` so the sticky site header cannot cover it after a long list. */}
      <Box id="admin-alert" tabIndex={-1} sx={{ scrollMarginTop: 16 }}>
        {error && (
          <Alert severity="error">
            {t(`errors.${error}`, noFreePlaceValues(error, current))}
            {untilAt && ` ${resumesWords(untilAt, stopNow, locale, (key, values) => t(key, values))}`}
          </Alert>
        )}
        {saved === "registrationsErased" && (
          <Alert severity={Number(failed) > 0 ? "warning" : "success"}>
            {t("registrations.registrationsErased", { erased: erased ?? "0", failed: failed ?? "0" })}
          </Alert>
        )}
        {/* What the erase could not reach (§322): the copies outside the database, by hand. */}
        {((saved === "registrationsErased" && Number(erased) > 0) || saved === "registrationDeleted") && (
          <Alert severity="info" data-testid="erase-leftovers" sx={{ mt: 1 }}>
            {t("registrations.eraseLeftovers")}
          </Alert>
        )}
        {saved === "registrationsCancelled" && (
          <Alert severity={Number(failed) > 0 ? "warning" : "success"}>
            {t("registrations.registrationsCancelled", {
              cancelled: cancelled ?? "0",
              failed: failed ?? "0",
            })}
          </Alert>
        )}
        {/* Test rows cancelled alongside the real ones (§30): the club's own count above stays
            the real rows only, and this says the test rows moved too, so "0 anulate" for a
            batch of test rows alone is not read as nothing having happened. */}
        {saved === "registrationsCancelled" && Number(test) > 0 && (
          <Alert severity="info" sx={{ mt: 1 }} data-testid="registrations-cancelled-test">
            {t("participantMessages.testLine", { test: test ?? "0" })}
          </Alert>
        )}
        {/* The bibs this press has just made void, named where the club is looking (§311). */}
        {saved === "registrationsCancelled" && voidedNow.length > 0 && (
          <Alert severity="warning" data-testid="registrations-cancelled-voided" sx={{ mt: 1 }}>
            {t("registrations.registrationsCancelledPrinted", { numbers: voidedNow.join(", ") })}
          </Alert>
        )}
        {saved === "outboxSent" && (
          <Alert severity="success">
            {t("outbox.sentNow", { count: Number(sent ?? "0") })}
            {carriedKind &&
              carriedCount !== null &&
              untilAt &&
              ` ${t("outbox.sentViaGmail", { gmail: carriedCount, stop: stopWords(carriedKind, untilAt, stopNow, locale, (key, values) => t(key, values)) })}`}
            {!carriedKind &&
              mailgunHeld &&
              untilAt &&
              ` ${t("outbox.stopHeld")} ${resumesWords(untilAt, stopNow, locale, (key, values) => t(key, values))}`}
          </Alert>
        )}
        {saved === "registrationDeleted" && (
          <Alert severity="success">{t("registrations.registrationDeleted")}</Alert>
        )}
        {/* The sweep's count (§645): how many ticks went, and that nothing else did. */}
        {saved === "memberTicksCleared" && (
          <Alert severity={Number(current.count ?? "0") > 0 ? "success" : "info"} data-testid="member-ticks-cleared">
            {t(`registrations.memberSweep.cleared.${countForm(Number(current.count ?? "0"), locale)}`, { count: Number(current.count ?? "0") })}
          </Alert>
        )}
        {/* How many bibs the mark actually touched (§264) — "Salvat." would leave the club
            wondering whether it hit the batch it had just downloaded. */}
        {/* A batch's sentence, with its count; one row's mark from its «⋮» (`from=row`, §943) is said by the toast. */}
        {(saved === "bibsPrinted" || saved === "bibsUnprinted") && current.from !== "row" && (
          <Alert severity="success">
            {t(saved === "bibsPrinted" ? "registrations.bibsPrintedAlert" : "registrations.bibsUnprintedAlert", {
              count: Number(marked ?? "0"),
            })}
          </Alert>
        )}
        {/* «De la parteneri» (a row's editor, a line's fold): the sentence its toast says, «unchanged» never read as «Salvat.». */}
        {isPartnerOutcome(saved) && (
          <Alert severity={saved === "partnerUnchanged" ? "info" : "success"} data-testid="partner-saved-alert">
            {feedback(`toast.${saved}`)}
          </Alert>
        )}
        {saved &&
          saved !== "registrationsCancelled" &&
          saved !== "registrationsErased" &&
          saved !== "outboxSent" &&
          saved !== "registrationDeleted" &&
          saved !== "memberTicksCleared" &&
          saved !== "bibsPrinted" &&
          saved !== "bibsUnprinted" &&
          !isPartnerOutcome(saved) && <Alert severity="success">{t("saved")}</Alert>}
      </Box>

      {/*
        The erase panel (§180). The owner, three times: "vreau sa pot sterge si participantii".

        Why it is a panel on the page and not a dialog in the row menu. Erasing is the one verb
        here that cannot be undone — it takes the declaration, the address and, when this was
        their last registration, the participant. A dialog with a button is answered yes by
        reflex, and in a list where the row you meant and the row above it are one line apart,
        the reflex is how the wrong person gets erased. So the confirmation is a transcription:
        the name on the row, typed. You cannot type it by reflex and you cannot type it while
        looking at the wrong row.

        And why it is a *page*, reached by a plain link with the row's id in the query, rather
        than state inside the client island. With JavaScript off the "⋮" menu never opens, so a
        dialog inside it would make erasure unreachable — the rule is that a form works without
        JavaScript, and a confirmation is part of the form. This is a link, a server-rendered
        form and a redirect: identical with JavaScript and without it. The `<noscript>` link in
        the row is only there because the *menu* needs JavaScript to open; the panel it leads to
        never did.
      */}
      {mayManage && eraseTarget && (
        <Box
          component="section"
          id="erase-panel"
          tabIndex={-1}
          sx={{ border: 1, borderColor: "error.main", borderRadius: 1, px: 2, py: 2, scrollMarginTop: 16 }}
        >
          <Typography variant="h3" sx={{ fontSize: "1rem", mb: 1, color: "error.main" }}>
            {t("registrations.eraseTitle", { name: eraseTarget.registeredName })}
          </Typography>
          {/* A refusal — the name mistyped — keeps the panel open with the reason still in its
              box; the typed name is asked again, because it is the guard (§180, §315). */}
          <ActionForm
            action={eraseRegistrationFromListAction}
            messages={await refusalMessages(
              { reason: t("registrations.deleteReason"), confirmName: t("registrations.eraseTypeName") },
              { confirmation: true },
            )}
            data-testid="erase-from-list-form"
          >
            <input type="hidden" name="uiLocale" value={locale} />
            <input type="hidden" name="registrationId" value={eraseTarget.id} />
            {/* Only the query, never a path: `actions.ts` rebuilds the path from `getPathname`,
                so this field can choose which rows come back and nothing else. */}
            <input type="hidden" name="listQuery" value={eraseReturnQuery} />
            <Stack spacing={2}>
              <Typography variant="body2" color="text.secondary">
                {t("registrations.deleteHelp")}
              </Typography>
              {/* What the erase cannot reach (§322), read before the press as well as after it. */}
              <Typography variant="body2" color="text.secondary" data-testid="erase-leftovers-before">
                {t("registrations.eraseLeftovers")}
              </Typography>
              <RecallField
                name="reason"
                label={t("registrations.deleteReason")}
                // The one line that outlives the erasure (§322): why, never who.
                helperText={t("registrations.reasonNoIdentity")}
                required
                size="small"
                slotProps={{ htmlInput: { maxLength: 500 } }}
                sx={{ maxWidth: 480 }}
              />
              {/* Never a `RecallField`: the typed name is not kept. `NeverKeptField` still
                  carries the id the summary's "check this field" link points at (§47). */}
              <NeverKeptField
                name="confirmName"
                label={t("registrations.eraseTypeName")}
                helperText={t("registrations.eraseTypeNameHelp", { name: eraseTarget.registeredName })}
                required
                size="small"
                autoComplete="off"
                sx={{ maxWidth: 480 }}
              />
              {/* Who is emailed, beside the button (the design «telling the owner about every email a staff press sends», slice 3): the typed name is
                  this press's question, so the line costs no click — nobody erased is emailed, the freed place may be offered with its email. */}
              <MailLine
                text={t("confirm.mail.none", { name: eraseTarget.registeredName })}
                also={holdsAPlace(eraseTarget.status) && !eraseTarget.outsideCapacity ? [t("confirm.mail.nextInLineMaybe")] : []}
                data-testid="erase-from-list-mail"
              />
              <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1 }}>
                <GlyphSubmitButton
                  label={t("registrations.eraseAction")}
                  pendingLabel={t("registrations.erasePending")}
                  icon="erase"
                  incompleteHintNamed={t.raw("forms.incompleteFirst") as string}
                  color="error"
                  variant="contained"
                />
                {/* A link, not a button: leaving the panel is a navigation, and it must work
                    for the same reader the panel itself was built for. */}
                <GlyphButton
                  icon="dismiss"
                  href={buildListHref(basePath, listParams, { erase: undefined, page: current.page })}
                  variant="text"
                  sx={TAP_TARGET}
                >
                  {t("confirm.cancel")}
                </GlyphButton>
              </Stack>
            </Stack>
          </ActionForm>
        </Box>
      )}

      {/*
        Why this screen has fewer buttons than the guide describes (§289).

        Said once, on the page, and not as a refusal after a press. The owner's complaint about
        the event editor was exactly this shape — "pot edita dar nu mi se salvează" — and the
        answer there and here is the same: name the rule where the reader is, rather than letting
        them find it by pressing something.
      */}
      {!mayManage && <Alert severity="info">{t("registrations.readOnlyNotice")}</Alert>}

      <Stack
        direction="row"
        sx={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 1 }}
      >
        <Typography variant="h2" sx={{ fontSize: "1.25rem" }}>
          {t("nav.registrations")}
        </Typography>
        {/* `flex-start` (§844): the invite menu below opens downwards, and the row's other buttons must not stretch to its height. */}
        <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1, alignItems: "flex-start" }}>
          {/* BR-REQ-037-05: somebody asked at a run, and the club types it in for them. */}
          <GlyphButton
            icon="addPerson"
            href={`${getPathname({ locale, href: "/admin/registrations/new" })}${eventId ? `?eventId=${eventId}` : ""}`}
            variant="contained"
            size="small"
            sx={TAP_TARGET}
          >
            {t("registrations.new")}
          </GlyphButton>
          {/*
            «Invită pe email» (§736, amending §647; the owner: «partea de invitații nu e super clară… era
            ascunsă»): the way to the folded «Invitații» section below, beside «Adaugă o înscriere» — an
            in-page link the backoffice's `OpenFoldFromHash` answers by opening the section and scrolling
            to it. The Administrator's, as the send is. An invitation is to one event and the section is
            drawn only for a list about one: on «toate evenimentele» the button leads to the event's panel (§740),
            straight when one upcoming event takes invitations, by a menu when several do.
          */}
          {mayManage && inviteWhere.kind === "panel" && (
            <GlyphButton icon="send" href="#registrations-invitations" variant="outlined" size="small" sx={TAP_TARGET} data-testid="registrations-invite-link">
              {t("invitations.toolbar")}
            </GlyphButton>
          )}
          {/* One upcoming event takes invitations: straight to its panel. */}
          {mayManage && inviteWhere.kind === "link" && (
            <GlyphButton icon="send" href={invitationsHref(inviteWhere.eventId)} variant="outlined" size="small" sx={TAP_TARGET} data-testid="registrations-invite-link">
              {t("invitations.toolbar")}
            </GlyphButton>
          )}
          {/* Several: a menu of them, each a link to that event's panel — a disclosure that works without a script. */}
          {mayManage && inviteWhere.kind === "menu" && (
            <Box component="details" sx={{ ...BOXED_DISCLOSURE_SX, minWidth: { sm: 280 }, flexGrow: { xs: 1, sm: 0 } }} data-testid="registrations-invite-menu">
              <Box component="summary" aria-label={t("invitations.toolbarChooseEvent")} data-testid="registrations-invite-link">
                <SendIcon aria-hidden sx={FOLD_GLYPH_SX} />
                {t("invitations.toolbar")}
              </Box>
              <Stack component="ul" sx={{ m: 0, p: 0, listStyle: "none" }}>
                {inviteEvents.map((event) => (
                  <li key={event.id}>
                    <Box
                      component="a"
                      href={invitationsHref(event.id)}
                      data-testid="registrations-invite-event"
                      sx={{ display: "flex", alignItems: "center", minHeight: 44, color: "primary.main", wordBreak: "break-word" }}
                    >
                      {`${event.title ?? event.id} · ${leadWhen(event.startsAt)}`}
                    </Box>
                  </li>
                ))}
              </Stack>
            </Box>
          )}
          {/* No upcoming event takes invitations: «Caută și filtrează», where one is chosen, as before. */}
          {mayManage && inviteWhere.kind === "filters" && (
            <GlyphButton
              icon="send"
              href="#registrations-filters"
              variant="outlined"
              size="small"
              sx={TAP_TARGET}
              aria-label={t("invitations.toolbarChooseEvent")}
              data-testid="registrations-invite-link"
            >
              {t("invitations.toolbar")}
            </GlyphButton>
          )}
          {/*
            The export takes the filters and not the page: a spreadsheet of whichever 25 rows
            happened to be on screen would be a quietly wrong file (§15.10). Set the event
            filter and the file is that race's start list, named after it (§172).

            Excel first, because that is what somebody opens: a bold frozen header, columns
            wide enough to read, dates that sort as dates. The comma-separated file stays for
            whoever is feeding it to something else.
          */}
          <GlyphButton
            icon="spreadsheet"
            href={`/api/admin/registrations/export?format=xlsx&lang=${locale}${exportQueryString ? `&${exportQueryString}` : ""}`}
            variant="outlined"
            size="small"
            sx={TAP_TARGET}
          >
            {t("registrations.exportExcel")}
          </GlyphButton>
          <GlyphButton
            icon="download"
            href={`/api/admin/registrations/export?lang=${locale}${exportQueryString ? `&${exportQueryString}` : ""}`}
            variant="text"
            size="small"
            sx={TAP_TARGET}
          >
            {t("registrations.export")}
          </GlyphButton>
          {/* «Lista pentru tombolă» (§948): with one event chosen, everybody who wears a number there — the confirmed
              runners and the confirmed volunteers — by the number. The route asserts the role again. */}
          {filters.eventId && canTakeRaffleList(actor.role) && (
            <GlyphButton
              icon="download"
              href={`/api/admin/events/${filters.eventId}/raffle?lang=${locale}`}
              variant="text"
              size="small"
              sx={TAP_TARGET}
              aria-label={t("registrations.raffle.buttonLabel")}
              data-testid="registrations-raffle-list"
            >
              {t("registrations.raffle.button")}
            </GlyphButton>
          )}
          {/* «Lista pentru tombolă — doar prezenții» (§983; the owner, 2026-11-18: «ca să pot face tombola doar pentru cei prezenți»):
              beside the whole file, never in place of it — the runners the desk checked in and the volunteers ticked «Prezent». */}
          {filters.eventId && canTakeRaffleList(actor.role) && (
            <GlyphButton
              icon="download"
              href={`/api/admin/events/${filters.eventId}/raffle?present=1&lang=${locale}`}
              variant="text"
              size="small"
              sx={TAP_TARGET}
              aria-label={t("registrations.raffle.presentButtonLabel")}
              data-testid="registrations-raffle-present"
            >
              {t("registrations.raffle.presentButton")}
            </GlyphButton>
          )}
          {/* «Descarcă pentru random.org» and its present-only twin (§1023; the owner, 2026-11-20): the same people as the two files above, one
              number per line and no name — a text file to paste into random.org's List Randomizer. The route asserts the role again. */}
          {filters.eventId && canTakeRaffleList(actor.role) && (
            <>
              <GlyphButton
                icon="download"
                href={`/api/admin/events/${filters.eventId}/raffle?format=random-org&lang=${locale}`}
                variant="text"
                size="small"
                sx={TAP_TARGET}
                aria-label={t("registrations.raffle.randomOrgButtonLabel")}
                data-testid="registrations-raffle-random-org"
              >
                {t("registrations.raffle.randomOrgButton")}
              </GlyphButton>
              <GlyphButton
                icon="download"
                href={`/api/admin/events/${filters.eventId}/raffle?format=random-org&present=1&lang=${locale}`}
                variant="text"
                size="small"
                sx={TAP_TARGET}
                aria-label={t("registrations.raffle.randomOrgPresentButtonLabel")}
                data-testid="registrations-raffle-random-org-present"
              >
                {t("registrations.raffle.randomOrgPresentButton")}
              </GlyphButton>
              <QuietHelp text={t("registrations.raffle.randomOrgHelp")} testId="registrations-raffle-random-org-help" />
            </>
          )}
          {/* With one event chosen, the organizer's own message to its registrants (§364) —
              the page lives under the event; this is the other door to it. */}
          {filters.eventId && canMessageParticipants(actor.role) && (
            <GlyphButton
              icon="announce"
              href={getPathname({ locale, href: { pathname: "/admin/events/[id]/mesaje", params: { id: filters.eventId } } })}
              variant="text"
              size="small"
              sx={TAP_TARGET}
            >
              {t("participantMessages.link")}
            </GlyphButton>
          )}
          {/* With one race chosen that is published or has started, its results (§808, §816): the other door to «Clasament», beside the file of the people. */}
          {filters.eventId && canEnterResults(actor.role) && resultsOpen && (
            <GlyphButton
              icon="results"
              href={getPathname({ locale, href: { pathname: "/admin/events/[id]/results", params: { id: filters.eventId } } })}
              variant="text"
              size="small"
              sx={TAP_TARGET}
              data-testid="results-link"
            >
              {t("results.link")}
            </GlyphButton>
          )}
          {/* Every signed declaration, whatever the event chosen above (§NNN): the races' and the group runs'. */}
          <GlyphButton
            icon="declaration"
            href={getPathname({ locale, href: "/admin/registrations/declarations" })}
            variant="text"
            size="small"
            sx={TAP_TARGET}
            data-testid="signed-declarations-link"
          >
            {t("signedDeclarations.title")}
          </GlyphButton>
          {/* An access request arrives as an address, and this list searches by name (§322):
              the Administrator's own page for "everything held about this person". */}
          {mayManage && (
            <GlyphButton
              icon="personData"
              href={getPathname({ locale, href: "/admin/registrations/person" })}
              variant="text"
              size="small"
              sx={TAP_TARGET}
            >
              {t("registrations.personLink")}
            </GlyphButton>
          )}
        </Stack>
      </Stack>

      {/*
        The bibs of this event, as a batch (§264; the owner: "ar trebui să pot descărca BID-urile
        din pagina de înscrieri ca și batch! și să pot marca 'BID printat'").

        Here rather than only on the event's own bib page, because this is the screen the club
        works from on race week. Two presses, in the order the job is done: download the ones
        nobody has printed, then say they are printed. Deliberately not one press — the sheet is
        a GET so it can be saved, mailed to whoever has the printer and opened again, and a PDF
        that downloaded is not a bib that printed.

        Only with an event selected and only when it has numbers: an empty toolbar row would be
        two dead buttons on the screen the club uses most.

        The figures in the aside count **confirmed** registrations only — the sheet's own scope
        — and the sentence says so, because a cancelled registration keeps its settled number and
        its printed mark and would otherwise be the silent difference between "5 printed" and
        the six bibs in the box. Those are the void lines below (§311): one per number, sorted,
        each a link to the row it belongs to, and the panel stays open while there is one to pull. The panel
        renders for them even when every confirmed bib is gone, or the line would vanish with the
        very cancellation that produced it.
      */}
      {filters.eventId && (bibs.total > 0 || voidBibs.length > 0) && (
        <Panel glyph="bibs"
          title={t("panels.bibs")}
          // The separate elite list's bibs beside the registrations' (the owner, 2026-11-04): printed from the editor's elite card, never in the sheet's figures.
          aside={[
            t("registrations.bibsPrintedCount", { printed: bibs.total - bibs.unprinted, total: bibs.total }),
            ...(eliteNames > 0 ? [t(`registrations.bibsElite.${countForm(eliteNames, locale)}`, { count: eliteNames })] : []),
          ].join(" · ")}
          collapsible
          // Open while a bib waits for the printer or a printed one waits to be pulled (§311),
          // and after a batch was marked — the undo is in here (§336).
          openWhen={{
            attention: bibs.unprinted > 0 || voidBibs.length > 0,
            // …a batch, not one row's mark from its «⋮», whose undo is in the same menu (§943).
            saved: (saved === "bibsPrinted" || saved === "bibsUnprinted") && current.from !== "row",
          }}
          id="registrations-bibs"
          data-testid="registrations-bibs"
        >
        {/*
          One line per bib, and the whole line is the link (§311): the number, whose it was, and
          what happened to it when — visible, because a `title` never shows on a phone and is not
          what a screen reader reads as the link's name. The state is said in the message's own
          language, one key per state, rather than through the backoffice's Romanian enum labels
          (§35), because here it is a word inside an English sentence.
        */}
        {voidBibs.length > 0 && (
          <Alert severity="warning" data-testid="registrations-void-bibs" sx={{ mb: bibs.total > 0 ? 1.5 : 0 }}>
            {t("registrations.bibsVoid", { count: voidBibs.length })}
            <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
              {voidBibs.map((bib) => (
                <Box
                  component="li"
                  key={bib.id}
                  sx={{ fontVariantNumeric: "tabular-nums", "& a": { display: "inline-flex", alignItems: "center", ...TAP_TARGET } }}
                >
                  <Link href={{ pathname: "/admin/registrations/[id]", params: { id: bib.id } }}>
                    {t(bib.status === "CANCELLED" ? "registrations.bibsVoidCancelled" : "registrations.bibsVoidExpired", {
                      number: formatRaceNumber(bib.bibNumber, bib.raceNumberFormat),
                      name: bib.registeredName,
                      date: formatDay(bib.voidedAt, { locale, timeZone: CLUB_TIME_ZONE, style: "short", position: "inline" }),
                    })}
                  </Link>
                </Box>
              ))}
            </Box>
          </Alert>
        )}
        {/*
          Each of the four wears its verb (§318; the owner: "I also need more icons, including on
          the Printing BID stuff"): the printer on the batch that goes to it, the PDF on the whole
          sheet, the double tick on "they are printed" and the struck-through tick on taking that
          back — the same two glyphs the row's "⋮" uses for one bib.
        */}
        {bibs.total > 0 && (
        <Stack
          direction="row"
          spacing={1}
          sx={{ flexWrap: "wrap", gap: 1, alignItems: "center" }}
        >
          {bibs.unprinted > 0 && (
            <GlyphButton
              icon="print"
              href={`/api/admin/events/${filters.eventId}/bibs?locale=${locale}&only=unprinted`}
              variant="contained"
              size="small"
              sx={TAP_TARGET}
            >
              {t("registrations.bibsDownloadUnprinted", { count: bibs.unprinted })}
            </GlyphButton>
          )}
          <GlyphButton
            icon="pdf"
            href={`/api/admin/events/${filters.eventId}/bibs?locale=${locale}`}
            variant="outlined"
            size="small"
            sx={TAP_TARGET}
          >
            {t("registrations.bibsDownloadAll", { count: bibs.total })}
          </GlyphButton>
          {/* The downloads above are reads and belong to the Organizer too (§289); saying a
              sheet came out of the printer is a write, so it stays the Administrator's. */}
          {mayManage && bibs.unprinted > 0 && (
            <Box component="form" action={markBibsPrintedAction} data-action-key={actionKeyOf(markBibsPrintedAction)}>
              <input type="hidden" name="uiLocale" value={locale} />
              <input type="hidden" name="eventId" value={filters.eventId} />
              <input type="hidden" name="only" value="unprinted" />
              <input type="hidden" name="listQuery" value={listQueryString} />
              <GlyphSubmitButton
                label={t("registrations.bibsMarkPrinted", { count: bibs.unprinted })}
                pendingLabel={t("registrations.bibsMarkPrintedPending")}
                icon="markPrinted"
                variant="text"
                compact
              />
            </Box>
          )}
          {mayManage && bibs.unprinted < bibs.total && (
            <Box component="form" action={markBibsPrintedAction} data-action-key={actionKeyOf(markBibsPrintedAction)}>
              <input type="hidden" name="uiLocale" value={locale} />
              <input type="hidden" name="eventId" value={filters.eventId} />
              <input type="hidden" name="printed" value="0" />
              <input type="hidden" name="listQuery" value={listQueryString} />
              <GlyphSubmitButton
                label={t("registrations.bibsMarkAllUnprinted")}
                pendingLabel={t("registrations.bibsMarkPrintedPending")}
                icon="markUnprinted"
                variant="text"
                color="inherit"
                compact
              />
            </Box>
          )}
        </Stack>
        )}
        </Panel>
      )}

      {/*
        How this event stands, in one line (§246; the owner: "on the registrations tab I should
        have a counter"). The number the club means by "how many have signed up" first, then
        each state it is made of, then the test rows apart — a synthetic runner is never inside
        a number the club is given (§12.6), and the strip would otherwise disagree with the
        list beneath it, which does show them.
      */}
      <Panel glyph="summary"
        title={t("panels.summary")}
        aside={
          filters.eventId
            ? t("registrations.summaryScopeEvent", {
                event: events.find((event) => event.id === filters.eventId)?.title ?? "",
              })
            : t("registrations.summaryScopeAll")
        }
        data-testid="registrations-summary"
      >
      {/*
        Every pill a filter (§626; the owner: «Și aceste pilluri trebuie să fie clickabile (filtre)»): a link to
        this page with `status` in the address, the one in force pressed and pressing it again clears it.
        The counts stay blind to the status (§246) — `summary` above was grouped without it.
      */}
      <SummaryStrip
        basePath={basePath}
        query={listParams}
        active={isRegistrationStatus(status) ? status : null}
        statuses={registrationStatus.enumValues}
        summary={summary}
        totalLabel={t("registrations.summaryTotal", { count: summary.real })}
        testLabel={t("registrations.summaryTest", { count: summary.test })}
        statusLabel={REGISTRATION_STATUS_LABEL}
        outsideLabel={t("registrations.outside.pill", { count: summary.outside })}
        outsideHint={t("registrations.outside.hint")}
      >
        {/* For the members alone (§552): the chip the events list wears, on the event this list shows. */}
        {events.find((event) => event.id === filters.eventId)?.membersOnly && (
          <GlyphChip glyph="membersOnly" color="primary" label={t("events.membersOnlyChip")} />
        )}
      </SummaryStrip>
      {/*
        «Dintre cei {n} confirmați» (§982; the owner, 2026-11-18: «câți sunt Brașov Runners și câți sunt de la sponsori?»): the
        confirmed real registrations the chip «Confirmată» counts, by the list's own two filters — counted in `summary`'s one
        query, and only with one event chosen (null otherwise). Each count opens the list filtered to exactly those people,
        confirmed: the members (`clubMember=1`), any partner (`partner=1`), one partner by name where the filter takes it.
      */}
      {summary.composition && (
        <MembersAndPartners
          composition={summary.composition}
          locale={locale}
          club={CLUB_SHORT_NAME}
          hrefs={{
            members: buildListHref(basePath, listParams, { status: "CONFIRMED", clubMember: "1" }),
            partners: buildListHref(basePath, listParams, { status: "CONFIRMED", partner: "1" }),
            byPartner: Object.fromEntries(
              summary.composition.byPartner.flatMap(({ name }) => {
                // Only a name the filter takes (one of the event's partners, in their spelling); any other has no link.
                const filterable = chosenPartnerOf(name, partnerSuggestions);
                return filterable ? [[name, buildListHref(basePath, listParams, { status: "CONFIRMED", partner: undefined, [PARTNER_FILTER_PARAM]: filterable })]] : [];
              }),
            ),
          }}
          spaceAbove={1.5}
        />
      )}
      {/*
        «Locuri», and «Pe site acum» inside it (§906) — the tick «Înscrierile pe site sunt deschise» beside it handed to
        an Administrator alone (the action asserts it again); the Organizer reads the state. An event with no capacity
        has no «Locuri»: the line and the tick stand alone.
      */}
      {places ? (
        <PlaceOutlook
          outlook={places}
          locale={locale}
          elites={eliteNames}
          spaceAbove={1.5}
          door={
            publicDoor && filters.eventId
              ? { door: publicDoor, eventId: filters.eventId, locale, listQuery: listQueryString, ...(mayManage ? { publicDoorAction: setPublicRegistrationOpenAction } : {}) }
              : undefined
          }
        />
      ) : (
        publicDoor &&
        filters.eventId && (
          <PublicNowLine
            door={publicDoor}
            eventId={filters.eventId}
            locale={locale}
            listQuery={listQueryString}
            spaceAbove={1.5}
            {...(mayManage ? { publicDoorAction: setPublicRegistrationOpenAction } : {})}
          />
        )
      )}
      {/* «Planul locurilor» (§911): the event's places on one read-only page — only when the list is about one event. */}
      {filters.eventId && (
        <GlyphButton
          icon="place"
          href={getPathname({ locale, href: { pathname: "/admin/events/[id]/locuri", params: { id: filters.eventId } } })}
          variant="text"
          size="small"
          sx={{ ...TAP_TARGET, mt: 0.5 }}
          data-testid="race-plan-link"
        >
          {t("racePlan.link")}
        </GlyphButton>
      )}
      {/* «Kituri de pregătit» (the owner, 2026-11-04): the runners — the separate elite list among them — plus the volunteers with a kit. */}
      {kits && (
        <KitCount
          kits={kits}
          locale={locale}
          volunteers={volunteerKits?.withKit ?? 0}
          volunteerLine={
            volunteerKits && filters.eventId
              ? { withoutKit: volunteerKits.withoutKit, cancelled: volunteerKits.cancelled, ...volunteerKitHrefs(getPathname({ locale, href: "/admin/volunteers" }), filters.eventId, volunteerKits) }
              : undefined
          }
          elites={eliteNames}
          eliteHref={eliteCardHref ?? undefined}
          spaceAbove={1.5}
        />
      )}
      {/*
        «Când pierde lumea locul?» (§635; the owner, 2026-10-02): until when the people of this event
        keep their place, and what a passed deadline does — right under the counts, and only when the list
        is about one event; spanning all events, no single window or setting is true of every row.
      */}
      {placeDeadlines && (
        <PlaceDeadlines event={placeDeadlines.event} counts={placeDeadlines.counts} deadlines={placeDeadlines.deadlines} now={deadlinesNow} timeZone={CLUB_TIME_ZONE} spaceAbove={1.5} />
      )}
      {/*
        Why this number and the tab's badge can differ (§277). The badge counts everyone with a place at
        everything still to come (§626, §632); this list opens on one event, in every state. Both are right and the pair
        reads as a contradiction, so the screen says which it is showing and offers the other.
      */}
      {/*
        «Invitații fără răspuns» on «toate evenimentele» (§740; the owner: «am invitat o persoană și nu văd
        statusul ei»): per event, how many invitations are sent and waiting and how many ran out unanswered,
        each a link to that event's panel. Not registrations, and in no count above.
      */}
      {!filters.eventId && openInvitations.length > 0 && (
        <Stack spacing={0.5} sx={{ mt: 1.5 }} data-testid="registrations-invitations-open">
          <Typography variant="body2" color="text.secondary">
            {t("invitations.openTitle")}
          </Typography>
          <Stack component="ul" direction="row" sx={{ flexWrap: "wrap", gap: 1, m: 0, p: 0, listStyle: "none" }}>
            {openInvitations.map((open) => (
              <li key={open.eventId}>
                <Box
                  component="a"
                  href={invitationsHref(open.eventId)}
                  data-testid="registrations-invitations-open-link"
                  sx={{ display: "inline-flex", alignItems: "center", minHeight: 44, color: "primary.main" }}
                >
                  {`${events.find((event) => event.id === open.eventId)?.title ?? open.eventId} · ${leadWhen(open.startsAt)} — ${[
                    open.sent > 0 ? `${t("invitations.state.sent")}: ${open.sent}` : null,
                    open.expired > 0 ? `${t("invitations.state.expired")}: ${open.expired}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}`}
                </Box>
              </li>
            ))}
          </Stack>
        </Stack>
      )}
      {filters.eventId && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {t("registrations.summaryScopeHelp")}{" "}
          <Box component="a" href={buildListHref(basePath, { ...listParams, eventId: ALL_EVENTS }, {})} sx={{ color: "primary.main" }}>
            {t("registrations.summaryScopeAllLink")}
          </Box>
        </Typography>
      )}
      </Panel>

      {/*
        A plain GET form, so filtering and searching are a URL an organizer can bookmark and
        come back to, and so both keep working with JavaScript off. `sort` and `dir` ride along
        as hidden fields: filtering should narrow the list, not silently re-sort it.
      */}
      <Panel glyph="filters"
        title={t("panels.filters")}
        aside={
          hasFilters
            ? t("registrations.filtersInUse")
            : autoScopedToFeatured && featuredEvent
              ? t("registrations.filterAutoFeatured", { event: featuredEvent.title ?? featuredEvent.id })
              : // Closed and unfiltered (§336, folds start closed): the summary still says the list is whole.
                t("registrations.filtersNone")
        }
        collapsible
        // Open while the list is narrowed, so nobody loses a filter behind a fold (§269) —
        // including the automatic featured-event scope nobody chose in the address bar, which is
        // the exact shape §277 named and fixed elsewhere on this same screen; closed otherwise
        // (§336) — the list is what the screen is for.
        openWhen={{ inUse: hasFilters || autoScopedToFeatured }}
        id="registrations-filters"
        data-testid="registrations-filters"
      >
      {/*
        Keyed by the address the list was resolved from. A pill of the summary strip is a soft
        navigation (`next/link`), so this client tree stays mounted, and MUI's select reads its
        `defaultValue` once: without a key the select kept saying «Toate» after «Pe lista de
        așteptare» was pressed, and the next «Filtrează» sent `status=` and dropped the filter the
        pill had set (§626). A new address is a new form; the fields start from what the address says.
      */}
      <Box component="form" key={listQueryString} method="get" action={basePath}>
        <input type="hidden" name="sort" value={query.sort} />
        <input type="hidden" name="dir" value={query.dir} />
        <input type="hidden" name="perPage" value={String(query.perPage)} />
        {/* The «În afara locurilor» pill's filter (§643) survives «Filtrează»; the pill itself clears it. */}
        {outside === "1" && <input type="hidden" name="outside" value="1" />}
        <Stack direction="row" spacing={2} sx={{ flexWrap: "wrap", gap: 2, alignItems: "flex-start" }}>
          {/* BR-REQ-041-01 criterion 7. First, and widest, because on race morning it is the
              only one that gets used. */}
          <TextField
            name="q"
            type="search"
            label={t("list.searchByName")}
            helperText={t("registrations.searchHelp")}
            defaultValue={q ?? ""}
            sx={{ minWidth: 260, flexGrow: 1 }}
          />
          {/*
            "Let the page decide" is an option of its own (§312), the empty value, and it is what
            the select shows and submits until somebody picks an event. Before, the select
            submitted the featured event's id on every press of "Filtrează", so the default
            became a choice nobody had made — and a name search stayed inside it. Its words say
            what it means *on this render*: the featured event, or every event while a name is
            being searched. `displayEmpty` so the empty value shows its words rather than a blank.
          */}
          <TextField
            select
            name="eventId"
            label={t("nav.events")}
            defaultValue={eventFilter.selected}
            slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
            sx={{ minWidth: 220 }}
          >
            {featuredEvent && (
              <MenuItem value={AUTOMATIC}>
                {eventFilter.searchesEverywhere
                  ? t("registrations.filterAutoSearch")
                  : t("registrations.filterAutoFeatured", { event: featuredEvent.title ?? featuredEvent.id })}
              </MenuItem>
            )}
            <MenuItem value={ALL_EVENTS}>{t("registrations.filterAll")}</MenuItem>
            {events.map((event) => (
              <MenuItem key={event.id} value={event.id}>
                {/* «Membri» after the title of an event for the members alone (§552). */}
                {event.membersOnly ? t("registrations.filterMembersOnly", { title: event.title ?? event.id }) : (event.title ?? event.id)}
              </MenuItem>
            ))}
          </TextField>
          {/*
            The members' filter and the bounced filter are ticks, like the promo one beside them
            (§650): as two-option selects, MUI showed the label inside the closed box, so «Membri …»
            read as a value already chosen, and the empty option spoke of events («Toate
            evenimentele»). Ticked submits `1`, unticked submits nothing — the same parameters as
            before, so the filter, the export and the member sweep (it opens with `clubMember=1`) are
            untouched.
          */}
          <Box sx={{ minWidth: 220, maxWidth: 320, pt: 0.5 }} data-testid="registrations-filter-member">
            <CheckboxField
              name="clubMember"
              value="1"
              defaultChecked={clubMember === "1"}
              dense
              help={t("registrations.clubMemberOnlyHelp", { club: CLUB_NAME })}
            >
              {/* The members' glyph the site uses wherever it means the club's members (§552, §645). */}
              <CardMembershipIcon aria-hidden data-testid="registrations-filter-member-glyph" />
              {t("registrations.clubMemberOnly", { club: CLUB_NAME })}
            </CheckboxField>
          </Box>
          {/* The rows whose email asks somebody to act (§663, §671), confirmed or not, with how many there are. */}
          <Box sx={{ minWidth: 220, maxWidth: 320, pt: 0.5 }} data-testid="registrations-filter-bounced">
            <CheckboxField name="bounced" value="1" defaultChecked={bounced === "1"} dense help={t("registrations.bouncedOnlyHelp")}>
              <UnsubscribeIcon aria-hidden data-testid="registrations-filter-bounced-glyph" />
              {t("registrations.bouncedOnly", { count: needingEmailAction })}
            </CheckboxField>
          </Box>
          {/*
            «Doar cu oferte și beneficii» (§581; the owner: «doar cei care au bifat că vor datele
            publicate pentru parteneri»): the people who said yes, on screen, by §570's one condition —
            and the export beside the list follows it. The megaphone is the offers box's own glyph (§570).
          */}
          <Box sx={{ minWidth: 220, maxWidth: 320, pt: 0.5 }} data-testid="registrations-filter-promo">
            <CheckboxField name="promo" value="1" defaultChecked={promo === "1"} dense help={t("registrations.promoOnlyHelp")}>
              <CampaignIcon aria-hidden data-testid="registrations-filter-promo-glyph" />
              {t("registrations.promoOnly")}
            </CheckboxField>
          </Box>
          {/*
            «De la parteneri» (the decision «De la parteneri», a select since the list's column «Partener»), with the partners'
            handshake: every registration, any partner's (`partner=1`, as the tick posted, so every older link still works), or
            one partner of the chosen event, in a parameter of its own that the server validated above.
          */}
          <Box sx={{ width: 320, maxWidth: "100%" }} data-testid="registrations-filter-partner">
            <PartnerFilterSelect
              label={t("partner.filter")}
              help={filters.eventId ? t("partner.filterHelp") : t("partner.filterHelpAll")}
              allLabel={t("partner.filterAll")}
              anyLabel={t("partner.filterAny")}
              partners={partnerSuggestions}
              chosen={chosenPartner}
              anyChosen={partner === "1"}
              anyName="partner"
              oneName={PARTNER_FILTER_PARAM}
            />
          </Box>
          {/*
            «Reconfirmare» (the decision «Cere reconfirmarea»): among the people an organizer's message asked — who said «Vin»,
            who cancelled since, who did not answer. Answering is optional; none of the three is a state.
          */}
          {/* «Ziua cursei» (§1053 — the owner, 2026-11-23): who came, who finished, who never came and never cancelled (DNS). */}
          <TextField
            select
            name="ziua"
            label={t("raceDayList.filter")}
            defaultValue={isRaceDayFilter(ziua) ? ziua : ""}
            helperText={t("raceDayList.filterHelp")}
            sx={{ minWidth: 220, maxWidth: 320 }}
            data-testid="registrations-filter-race-day"
          >
            <MenuItem value="">{t("raceDayList.filterAll")}</MenuItem>
            <MenuItem value="present">{t("raceDayList.filterPresent")}</MenuItem>
            <MenuItem value="finished">{t("raceDayList.filterFinished")}</MenuItem>
            <MenuItem value="dns">{t("raceDayList.filterDns")}</MenuItem>
            {/* The kit (§1088): a check-in or a finish; and who took it without finishing. */}
            <MenuItem value="kit">{t("raceDayList.filterKit")}</MenuItem>
            <MenuItem value="kitNoFinish">{t("raceDayList.filterKitNoFinish")}</MenuItem>
          </TextField>
          <TextField
            select
            name="reconfirm"
            label={t("reconfirm.filter")}
            defaultValue={isReconfirmFilter(reconfirm) ? reconfirm : ""}
            helperText={t("reconfirm.filterHelp")}
            sx={{ minWidth: 220, maxWidth: 320 }}
            data-testid="registrations-filter-reconfirm"
          >
            <MenuItem value="">{t("reconfirm.filterAll")}</MenuItem>
            <MenuItem value="yes">{t("reconfirm.filterYes")}</MenuItem>
            <MenuItem value="cancelled">{t("reconfirm.filterCancelled")}</MenuItem>
            <MenuItem value="none">{t("reconfirm.filterNone")}</MenuItem>
          </TextField>
          <TextField
            select
            name="status"
            label={t("registrations.statusLabel")}
            // The same reading of the address the summary's pills use (§626): a pill and this select never disagree about the state in force.
            defaultValue={isRegistrationStatus(status) || invitationFilter ? status : ""}
            sx={{ minWidth: 220 }}
          >
            {/* Its own words for "no state chosen" (§650): «Toate evenimentele» is the events select's alone. */}
            <MenuItem value="">{t("registrations.statusAll")}</MenuItem>
            {registrationStatus.enumValues.map((value) => (
              <MenuItem key={value} value={value}>
                {REGISTRATION_STATUS_LABEL[value]}
              </MenuItem>
            ))}
            {/* The event's invitations by state (§943), in the words their rows wear; only where invitations are listed. */}
            {filters.eventId &&
              (Object.keys(INVITATION_FILTERS) as InvitationFilter[]).map((value) => (
                <MenuItem key={value} value={value} data-testid={`status-${value}`}>
                  {t(`registrations.invitationRow.state.${INVITATION_FILTERS[value]}`)}
                </MenuItem>
              ))}
          </TextField>
          <Stack direction="row" spacing={1} sx={{ pt: 1, flexWrap: "wrap", gap: 1 }}>
            <GlyphButton icon="filter" type="submit" variant="contained" sx={TAP_TARGET}>
              {t("registrations.filter")}
            </GlyphButton>
            {hasFilters && (
              <GlyphButton icon="clearFilter" href={basePath} variant="text" sx={TAP_TARGET}>
                {t("list.clear")}
              </GlyphButton>
            )}
          </Stack>
        </Stack>
      </Box>
      </Panel>

      {/* The scope a name search widened to, said where the results start (§312): one line, so
          the filter that used to be silent is never silent the other way either. */}
      {eventFilter.searchesEverywhere && (
        <Alert severity="info" data-testid="registrations-search-everywhere">
          {t("registrations.searchEverywhere")}
        </Alert>
      )}

      {/*
        «Bife de membru fără cont de membru» (§645; the owner, 2026-10-02: «Vreau să pot „curăța” și să
        debifez cei care au bifat că sunt membri Brașov Runners dar nu sunt», then «Nu vreau să se numească
        „curăță”»: a plain descriptive name, never the broom). The button shows while
        the list is filtered to the people who ticked the box — the filter, or any summary pill pressed
        with it, which keeps the key (§626). It opens the preview in place: a plain link, a server-rendered
        form, the same with JavaScript and without it (§180's shape). The Administrator's alone.
      */}
      {mayManage && clubMember === "1" && !sweepOpen && (
        <Box>
          <GlyphButton
            icon="memberCheck"
            href={`${buildListHref(basePath, listParams, { memberSweep: "1", page: current.page })}#member-sweep`}
            variant="outlined"
            size="small"
            sx={TAP_TARGET}
          >
            {t("registrations.memberSweep.open")}
          </GlyphButton>
        </Box>
      )}
      {sweepOpen && (
        <Box
          component="section"
          id="member-sweep"
          tabIndex={-1}
          data-testid="member-sweep"
          sx={{ border: 1, borderColor: "warning.main", borderRadius: 1, px: 2, py: 2, scrollMarginTop: 16 }}
        >
          <Typography variant="h3" sx={{ fontSize: "1rem", mb: 1 }}>
            {t("registrations.memberSweep.title")}
          </Typography>
          <Typography variant="body2" sx={{ mb: 1 }}>
            {sweepEvent !== null ? t("registrations.memberSweep.scopeEvent", { event: sweepEvent }) : t("registrations.memberSweep.scopeAll")}{" "}
            {t("registrations.memberSweep.who")}
          </Typography>
          {sweepRows.length === 0 ? (
            <Stack spacing={1.5}>
              <Alert severity="info" data-testid="member-sweep-empty">
                <strong>{t("registrations.memberSweep.empty")}</strong> {t("registrations.memberSweep.emptyHelp")}
              </Alert>
              <Box>
                <GlyphButton icon="dismiss" href={sweepCloseHref} variant="text" sx={TAP_TARGET}>
                  {t("confirm.cancel")}
                </GlyphButton>
              </Box>
            </Stack>
          ) : (
            <ActionForm
              action={clearMemberTicksAction}
              messages={await refusalMessages({ registrationId: t("registrations.memberSweep.ticked") })}
              confirm={{
                title: t("confirm.memberSweepTitle"),
                body: sweepBodyForms.other.replace("{count}", String(sweepRows.length)),
                bodyCount: { field: "registrationId", forms: sweepBodyForms, locale },
                confirmLabel: t(`registrations.memberSweep.submit.${countForm(sweepRows.length, locale)}`, { count: sweepRows.length }),
                cancelLabel: words.cancel,
              }}
              scope="member-sweep"
              data-testid="member-sweep-form"
            >
              <input type="hidden" name="uiLocale" value={locale} />
              {/* The scope the list was resolved to: the event, or empty for every event not started. */}
              <input type="hidden" name="eventId" value={filters.eventId ?? ""} />
              {/* Only the query, never a path: `actions.ts` rebuilds the path (§180). */}
              <input type="hidden" name="listQuery" value={listQueryString} />
              <Stack spacing={1.5}>
                <Typography variant="body2" sx={{ fontWeight: 600 }} data-testid="member-sweep-count">
                  {t(`registrations.memberSweep.count.${countForm(sweepRows.length, locale)}`, { count: sweepRows.length })}
                </Typography>
                <Alert severity="warning">{t("registrations.memberSweep.otherAddress")}</Alert>
                {/* One box per row, ticked: untick a member who registered with another address. Each says what its tick means («Lasă bifa» unticked). */}
                <Stack component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
                  {sweepRows.map((row) => (
                    <Box component="li" key={row.id} data-testid="member-sweep-row">
                      <CheckboxField name="registrationId" value={row.id} defaultChecked dense help={sweepRowHelp}>
                        {`${row.registeredName} · ${row.eventTitle ?? row.eventId} · ${row.maskedEmail}`}
                      </CheckboxField>
                    </Box>
                  ))}
                </Stack>
                <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1 }}>
                  <GlyphSubmitButton
                    label={t(`registrations.memberSweep.submit.${countForm(sweepRows.length, locale)}`, { count: sweepRows.length })}
                    pendingLabel={t("registrations.memberSweep.pending")}
                    icon="memberOff"
                    color="warning"
                    variant="contained"
                  />
                  <GlyphButton icon="dismiss" href={sweepCloseHref} variant="text" sx={TAP_TARGET}>
                    {t("confirm.cancel")}
                  </GlyphButton>
                </Stack>
              </Stack>
            </ActionForm>
          )}
        </Box>
      )}

      {/* A row's press leaves the row where it stood on screen (§943): strings only, no row crosses to it. */}
      <KeepRowPlace anchorPrefix={registrationRowAnchor("")} />
      {/*
        «Participanți» (§975; the owner, 2026-11-18: «partea asta cu toți participanții trebuie să fie colapsabilă»): the table, its
        results line, its pager and the batch verbs that act on its ticks, in one fold — open on every arrival (`primary`: the list
        is what the screen is for), its closed line the count the results line states. One fold for all of it, so the bulk form and
        the ticks it owns (`form="bulk-cancel"`) are always both in the page, and every row's id and menu work as before.
      */}
      <Panel
        glyph="registrations"
        collapsible
        openWhen={{ primary: true }}
        title={t("registrations.tableFold")}
        aside={t("list.results", { count: invitationFilter ? leadRows.length : total })}
        id="registrations-table"
        data-testid="registrations-table-fold"
      >
      <AdminTable
        caption={t("registrations.tableCaption")}
        tableId="registrations"
        columns={columns}
        rows={rows}
        leadRows={leadRows}
        rowKey={(row) => row.id}
        // A row's own press comes back to the row (§943, `listReturnAnchor`), not to the top of the page.
        rowId={(row) => registrationRowAnchor(row.id)}
        basePath={basePath}
        currentParams={listParams}
        query={query}
        total={invitationFilter ? leadRows.length : total}
        labels={{
          results: t("list.results", { count: invitationFilter ? leadRows.length : total }),
          page: t("list.page", { page: query.page, pages: pageCount(total, query.perPage) }),
          previous: t("list.previous"),
          next: t("list.next"),
          perPage: t("list.perPage"),
          actions: t("list.actions"),
          sortBy: (column) => t("list.sortBy", { column }),
        }}
        empty={
          <Typography variant="body1">
            {hasFilters ? t("registrations.emptyFiltered") : t("registrations.empty")}
          </Typography>
        }
        rowActions={(row) => (
          /*
            One line, never wrapped. These wrapped onto three rows inside the actions cell and
            each registration became about 160 pixels tall — four rows filled a laptop screen, on
            the list whose whole purpose is to make eighty of them scannable. The row's name is
            already the link into the registration, so the "open" button that used to sit here
            was a second copy of it costing a line.
          */
          <Stack
            direction="row"
            spacing={0.5}
            sx={{ justifyContent: "flex-end", alignItems: "center", flexWrap: "nowrap", gap: 0.5 }}
          >
            {/*
              The checkbox belongs to the bulk form below the table, not to any form around the
              row — `form=` is what lets one form own controls that sit outside it, which is the
              only way to have both a bulk action and per-row forms without nesting one inside
              the other, which HTML forbids.
            */}
            {/* The form it belongs to is only rendered for the Administrator (§289), and a
                checkbox naming a form that is not on the page is a tick that does nothing. */}
            {mayManage && (
              <Checkbox
                name="registrationId"
                value={row.id}
                slotProps={{
                  // `form` on the `<input>` itself: as a prop of the Checkbox it landed on MUI's
                  // wrapping span, no tick belonged to the bulk form, and both bulk verbs posted
                  // nothing — the events list's §114 trap, found here by the email count (§384).
                  input: { form: BULK_FORM, "aria-label": t("registrations.selectRow", { name: row.registeredName }) },
                }}
                sx={CHECKBOX_TAP_TARGET}
              />
            )}
            {mayManage && deriveAllowedResendMessageType(row.status) && (
              <ActionForm
                action={resendRegistrationEmailAction}
                confirm={withSendNowChoice(
                  {
                    title: t("confirm.resendTitle"),
                    // What the last refusal says of this press, first (§671); it never blocks it.
                    body: withResendWarning(t(`confirm.resendWhat.${row.status}`, { name: row.registeredName }), resendWarning(row.emailState, locale)),
                    // The state's own message, named (the design «telling the owner about every email a staff press sends», slice 3).
                    ...words.mail({ to: row.registeredName, type: deriveAllowedResendMessageType(row.status) ?? "REGISTRATION_STATE_NOTICE", test: row.kind === "TEST" }),
                    confirmLabel: t("registrations.resendShort"),
                    cancelLabel: words.cancel,
                  },
                  sendNow,
                )}
              >
                <input type="hidden" name="uiLocale" value={locale} />
                <input type="hidden" name="registrationId" value={row.id} />
                {/* Back to this row, not to the registration's page (§943). */}
                <input type="hidden" name="listQuery" value={rowReturnQueryString} />
                {/* «Trimite acum» or «Pune la coadă» (§540), under the scheduled timing only. */}
                {sendNow && <input type="hidden" name={sendNow.field} value={sendNow.value} />}
                {/*
                  The envelope going back out, as on the registration's own "Retrimite" (§318).
                  It was left off here once, for 24 pixels of a crowded column; every button
                  wears its glyph now (§521, the owner: a glyph on every button), and the
                  compact button keeps the column as narrow as a glyph allows.
                */}
                <GlyphSubmitButton
                  icon="resend"
                  label={row.status === "CONFIRMED" ? t("registrations.resendQr") : t("registrations.resendShort")}
                  pendingLabel={row.status === "CONFIRMED" ? t("registrations.resendQr") : t("registrations.resendShort")}
                  ariaLabel={row.status === "CONFIRMED" ? t("registrations.resendQrLong") : t("registrations.resend")}
                  variant="outlined"
                  // One per row, in a narrow column: the 44-pixel floor and a wrapping label
                  // together made every row seventy pixels tall in a list whose whole purpose
                  // is to make eighty of them scannable. The full sentence is still the
                  // accessible name.
                  compact
                />
              </ActionForm>
            )}
            {/*
              «Retrimite familiei» (§588): one email for everybody on the address at the event, beside the
              row's own resend. Administrator only, and refused again in its service (§289, BR-REQ-060-01).
            */}
            {mayManage && (family.get(row.id)?.length ?? 0) > 0 && (
              <ActionForm
                action={resendFamilyEmailAction}
                confirm={withSendNowChoice(
                  {
                    title: t("confirm.resendFamilyTitle"),
                    // One address for the whole family (§543): the row's state is the address's, said first (§671).
                    body: withResendWarning(
                      t("confirm.resendFamilyBody", {
                        names: [row.registeredName, ...(family.get(row.id) ?? []).map((member) => member.name)].join(", "),
                      }),
                      resendWarning(row.emailState, locale),
                    ),
                    // The one email the address is sent, by the service's own choice among the family's states (`familyResendTypes`):
                    // no longer the clicked row's road, which could be another email's.
                    ...(() => {
                      const sent = familyResendTypes([row.status, ...(family.get(row.id) ?? []).map((member) => member.status)]);
                      const names = [row.registeredName, ...(family.get(row.id) ?? []).map((member) => member.name)].join(", ");
                      return sent ? words.mail({ to: names, type: sent.type, or: sent.or, test: row.kind === "TEST" }) : {};
                    })(),
                    confirmLabel: t("registrations.resendFamily"),
                    cancelLabel: words.cancel,
                  },
                  sendNow,
                )}
              >
                <input type="hidden" name="uiLocale" value={locale} />
                <input type="hidden" name="registrationId" value={row.id} />
                <input type="hidden" name="listQuery" value={rowReturnQueryString} />
                {sendNow && <input type="hidden" name={sendNow.field} value={sendNow.value} />}
                <GlyphSubmitButton
                  icon="family"
                  label={t("registrations.resendFamily")}
                  pendingLabel={t("registrations.resendFamily")}
                  ariaLabel={t("registrations.resendFamilyLong", { name: row.registeredName })}
                  variant="outlined"
                  compact
                />
              </ActionForm>
            )}
            {/*
              The rest of the verbs behind "⋮" (§178). Each is a hidden form the Server Component
              renders, already carrying its action and its fields; the menu only decides which one
              to submit. Which verbs appear is `rowVerbsFor`, a pure function tested against the
              state machine — and every one of them is authorized again in its own service, so
              this is a courtesy and not a gate (BR-REQ-060-01).
            */}
            {(() => {
              const verbs = rowVerbsFor(row.status, actor.role, {
                checkedIn: row.checkedInAt !== null,
                // A number is printable once the registration is confirmed (§264, §548).
                bib: { settled: row.bibNumber !== null, printed: row.bibPrintedAt !== null },
                // The special guests list (§648, §747): the registration page's predicate, in `rowVerbsFor`.
                outside: { onList: row.outsideCapacity, enabled: row.eventHiddenListEnabled },
                // The elite mark (§897): the row's own mark decides which of the two words.
                elite: row.elite,
                // The ambassador mark (§948): the same, for the club's other label.
                ambassador: row.ambassador,
              });
              // Every press of the row comes back to this list, on the row, its page and filters kept (§747, §943):
              // the forms carry the list's query, never a path.
              const hidden = (
                <>
                  <input type="hidden" name="uiLocale" value={locale} />
                  <input type="hidden" name="registrationId" value={row.id} />
                  <input type="hidden" name="listQuery" value={rowReturnQueryString} />
                </>
              );
              const items: RegistrationMenuItem[] = [
                {
                  kind: "link",
                  icon: "preview",
                  label: t("registrations.openRow"),
                  href: getPathname({ locale, href: { pathname: "/admin/registrations/[id]", params: { id: row.id } } }),
                },
              ];
              // «Descarcă BIB-ul» (§980; the owner, 2026-11-18: «eu trebuie să pot descărca un BIB doar pentru o persoană»): this
              // row's bib alone, as the sheets draw it, for every role that reads this list — only where the route prints one.
              if (canReadRegistrations(actor.role) && hasOneBib(row)) {
                items.push({ kind: "link", icon: "download", label: t("registrations.oneBib.menu"), href: oneBibHref(row.eventId, row.id, locale), newTab: true });
              }
              if (verbs.includes("confirmOnPaper")) {
                items.push({
                  kind: "submit",
                  icon: "confirm",
                  label: t("desk.confirmOnPaper"),
                  formId: `confirm-${row.id}`,
                  // What the press is for and what the person receives: the registration page's «i», word for word (§640).
                  hint: paperConfirmationText(t),
                });
              }
              const offerForecast = verbs.includes("offerPlace") ? (offerAhead.get(row.eventId) ?? null) : null;
              if (offerForecast) {
                // At any moment before the start, after the close too (§642): the tooltip says so, the dialog the rest.
                items.push({ kind: "submit", icon: "send", label: t("desk.offerPlace"), formId: `offer-${row.id}`, hint: t("registrations.offerAnyTimeHelp") });
              }
              if (verbs.includes("givePlace")) {
                // On a full race the item stays, with the refusal's sentence as its tooltip (§592).
                items.push({ kind: "submit", icon: "place", label: t("desk.givePlace"), formId: `place-${row.id}`, hint: givePlaceWhy.get(row.eventId) ?? undefined });
              }
              if (verbs.includes("checkIn")) {
                items.push({ kind: "submit", icon: "checkIn", label: t("desk.checkIn"), formId: `checkin-${row.id}` });
              }
              if (verbs.includes("undoCheckIn")) {
                items.push({ kind: "submit", icon: "undo", label: t("desk.undoCheckIn"), formId: `checkin-${row.id}` });
              }
              if (verbs.includes("markBibPrinted")) {
                items.push({
                  kind: "submit",
                  icon: "markPrinted",
                  label: t("registrations.bibMarkPrinted"),
                  formId: `bib-printed-${row.id}`,
                });
              }
              if (verbs.includes("unmarkBibPrinted")) {
                items.push({
                  kind: "submit",
                  icon: "markUnprinted",
                  label: t("registrations.bibMarkUnprinted"),
                  formId: `bib-printed-${row.id}`,
                });
              }
              // «Nu e membru» / «E membru» (§645): the row's own tick decides which word.
              if (verbs.includes("memberTick")) {
                items.push(
                  row.clubMemberDeclared
                    ? { kind: "submit", icon: "memberOff", label: t("registrations.memberTick.clear"), formId: `member-${row.id}` }
                    : { kind: "submit", icon: "memberOn", label: t("registrations.memberTick.set"), formId: `member-${row.id}` },
                );
              }
              if (verbs.includes("outsideMark")) {
                items.push({ kind: "submit", icon: "hiddenList", label: t("registrations.outside.mark"), formId: `outside-${row.id}` });
              }
              if (verbs.includes("outsideUnmark")) {
                items.push({ kind: "submit", icon: "hiddenList", label: t("registrations.outside.unmark"), formId: `outside-${row.id}` });
              }
              // «Marchează ca elită» / «Nu mai e elită» (§897): how the bib prints, nothing else; the toast says so after the press.
              if (verbs.includes("eliteMark")) {
                items.push({ kind: "submit", icon: "elite", label: t("registrations.elite.mark"), formId: `elite-${row.id}` });
              }
              if (verbs.includes("eliteUnmark")) {
                items.push({ kind: "submit", icon: "elite", label: t("registrations.elite.unmark"), formId: `elite-${row.id}` });
              }
              // «Marchează ca ambasador» / «Nu mai e ambasador» (§948): the club's label beside «Elită»; the bib prints as any other.
              if (verbs.includes("ambassadorMark")) {
                items.push({ kind: "submit", icon: "ambassador", label: t("registrations.ambassador.mark"), formId: `ambassador-${row.id}` });
              }
              if (verbs.includes("ambassadorUnmark")) {
                items.push({ kind: "submit", icon: "ambassador", label: t("registrations.ambassador.unmark"), formId: `ambassador-${row.id}` });
              }
              if (verbs.includes("eliteUnmark") || verbs.includes("ambassadorUnmark")) {
                /*
                  The two ticks of a registration marked «Elită» or «Ambasador» (§910, §948), where the mark is the Administrator's to take
                  off: «Apare în clasament» and «Apare pe site», each a tick in the menu posting the other state — one pair, whichever mark
                  the row wears. They only ever hide — ticked, the person's own ticks decide.
                */
                const tickIcon = row.elite ? ("elite" as const) : ("ambassador" as const);
                items.push(
                  { kind: "submit", icon: tickIcon, label: t("registrations.elite.inResults"), formId: `elite-results-${row.id}`, checked: !row.eliteHiddenFromResults, hint: t("registrations.elite.inResultsHelp") },
                  { kind: "submit", icon: tickIcon, label: t("registrations.elite.onSite"), formId: `elite-site-${row.id}`, checked: !row.eliteHiddenFromSite, hint: t("registrations.elite.onSiteHint") },
                );
              }
              if (verbs.includes("cancel")) {
                items.push({
                  kind: "submit",
                  icon: "cancel",
                  label: t("registrations.cancel"),
                  formId: `cancel-${row.id}`,
                  color: "error",
                });
              }
              /*
                Last, below a rule, in the error colour (§180). A link and not a submit: there is
                no hidden form to post, because erasing asks for two things nobody can put in a
                hidden field — a reason and the row's name, typed. It opens the panel at the top
                of this page instead, which is a plain server-rendered form and therefore the
                same experience with JavaScript and without it.
              */
              if (verbs.includes("erase")) {
                items.push({
                  kind: "link",
                  icon: "erase",
                  label: t("registrations.erase"),
                  href: eraseHref(row.id),
                  color: "error",
                  separated: true,
                });
              }
              return (
                <>
                  {verbs.includes("confirmOnPaper") && (
                    <ActionForm
                      id={`confirm-${row.id}`}
                      action={confirmRegistrationNowAction}
                      hidden
                      confirm={{
                        title: t("desk.confirmOnPaper"),
                        body:
                          row.guardianName && minorSigns[row.eventId]?.[row.locale]
                            ? t("registrations.confirmOnPaperBodyMinor", { guardian: row.guardianName })
                            : t("registrations.confirmOnPaperBody"),
                        // The confirmation, and the club's archive and «cineva a confirmat» (§244, §245); nothing when it lands on the waiting list.
                        ...words.mail({ to: row.registeredName, type: "REGISTRATION_CONFIRMED", confirms: true, orNothing: mayEndWaitlisted(row.status, row.eventStartsAt, new Date()), test: row.kind === "TEST" }),
                        confirmLabel: t("desk.confirmOnPaper"),
                        cancelLabel: words.cancel,
                      }}
                    >
                      {hidden}
                    </ActionForm>
                  )}
                  {offerForecast && (
                    <ActionForm
                      id={`offer-${row.id}`}
                      action={offerPlaceAction}
                      hidden
                      // The queue panel's and the registration page's question, word for word (§642).
                      confirm={{
                        title: t("confirm.offerPlaceTitle"),
                        ...staffOfferQuestion((key, values) => t(key, values), row.registeredName, offerForecast),
                        ...words.mail({ to: row.registeredName, type: "WAITLIST_SPOT_OFFER", test: row.kind === "TEST" }),
                        cancelLabel: words.cancel,
                      }}
                    >
                      {hidden}
                      {/* The capacity the question named (§642): the server adds that one place and no other, and none unasked. */}
                      {offerForecast.raisedTo !== null && <input type="hidden" name="addPlace" value={offerForecast.raisedTo} />}
                    </ActionForm>
                  )}
                  {verbs.includes("givePlace") && (
                    <ActionForm
                      id={`place-${row.id}`}
                      action={promoteRegistrationAction}
                      hidden
                      // A thumb cannot hover a menu item: the question says the same sentence first.
                      confirm={{
                        title: t("confirm.givePlaceTitle"),
                        body: [givePlaceWhy.get(row.eventId), t("confirm.givePlaceBody", { name: row.registeredName })].filter(Boolean).join(" "),
                        ...words.mail({ to: row.registeredName, type: "REGISTRATION_CONFIRMED", confirms: true, test: row.kind === "TEST" }),
                        confirmLabel: t("desk.givePlace"),
                        cancelLabel: words.cancel,
                      }}
                    >
                      {hidden}
                    </ActionForm>
                  )}
                  {(verbs.includes("checkIn") || verbs.includes("undoCheckIn")) && (
                    <ActionForm
                      id={`checkin-${row.id}`}
                      action={checkInAction}
                      hidden
                      // Check-in asks nothing: it emails nobody and is undone from the same menu (§384).
                    >
                      {hidden}
                      <input type="hidden" name="direction" value={row.checkedInAt ? "undo" : "in"} />
                    </ActionForm>
                  )}
                  {(verbs.includes("outsideMark") || verbs.includes("outsideUnmark")) && (
                    <ActionForm
                      id={`outside-${row.id}`}
                      action={setOutsideCapacityAction}
                      hidden
                      // The registration page's dialog, word for word (§643, §648, §747): one function for both screens.
                      confirm={outsideMarkConfirm(t, row, {
                        cancel: words.cancel,
                        seated: words.mail({ to: row.registeredName, type: "COMPLETE_DECLARATION", test: row.kind === "TEST" }),
                        freed: words.noMail(row.registeredName, [words.nextInLineMaybe()]),
                        none: words.noMail(row.registeredName),
                      })}
                    >
                      {hidden}
                      <input type="hidden" name="outside" value={row.outsideCapacity ? "false" : "true"} />
                    </ActionForm>
                  )}
                  {verbs.includes("cancel") && (
                    <ActionForm
                      id={`cancel-${row.id}`}
                      action={cancelRegistrationFromRowAction}
                      hidden
                      confirm={{
                        title: t("registrations.cancel"),
                        // A printed bib is named before the press (§311): after this the number stays
                        // retired and the paper has to come out of the pile.
                        body: `${row.bibPrintedAt !== null && row.bibNumber !== null ? `${t("confirm.cancelRegistrationPrintedBody", { number: formatRaceNumber(row.bibNumber, row.raceNumberFormat) })} ` : ""}${t("registrations.cancelBody")}`,
                        // The person named (on a long list), and the freed place's offer when it held one (BR-REQ-037-03 criterion 10).
                        ...words.mail({
                          to: row.registeredName,
                          type: "REGISTRATION_CANCELLED",
                          test: row.kind === "TEST",
                          also: holdsAPlace(row.status) && !row.outsideCapacity ? [words.nextInLineMaybe()] : [],
                          // The email's two answers (slice 4, §976): the row menu has no refusal box, so they are always offered.
                          optOut: true,
                        }),
                        confirmLabel: t("registrations.cancel"),
                        cancelLabel: words.cancel,
                        destructive: true,
                      }}
                    >
                      {hidden}
                    </ActionForm>
                  )}
                  {verbs.includes("memberTick") && (
                    <ActionForm
                      id={`member-${row.id}`}
                      action={setClubMemberDeclaredAction}
                      hidden
                      // One line naming the person (§645): a tick, nothing else, no email.
                      confirm={
                        row.clubMemberDeclared
                          ? { title: t("confirm.memberClearTitle"), body: t("confirm.memberClearBody", { name: row.registeredName }), confirmLabel: t("registrations.memberTick.clear"), cancelLabel: words.cancel }
                          : { title: t("confirm.memberSetTitle"), body: t("confirm.memberSetBody", { name: row.registeredName, club: CLUB_NAME }), confirmLabel: t("registrations.memberTick.set"), cancelLabel: words.cancel }
                      }
                    >
                      {hidden}
                      <input type="hidden" name="to" value={row.clubMemberDeclared ? "0" : "1"} />
                    </ActionForm>
                  )}
                  {(verbs.includes("eliteMark") || verbs.includes("eliteUnmark")) && (
                    <ActionForm
                      id={`elite-${row.id}`}
                      action={setRegistrationEliteAction}
                      hidden
                      // Asks nothing (§384): it tells nobody, changes no place or number, and the same menu undoes it.
                    >
                      {hidden}
                      <input type="hidden" name="elite" value={row.elite ? "0" : "1"} />
                      {/* Back to this list and its page, as it stands (§180, §747): only the query travels. */}
                    </ActionForm>
                  )}
                  {(verbs.includes("ambassadorMark") || verbs.includes("ambassadorUnmark")) && (
                    <ActionForm
                      id={`ambassador-${row.id}`}
                      action={setRegistrationAmbassadorAction}
                      hidden
                      // Asks nothing (§384): it tells nobody, changes no place, number or bib, and the same menu undoes it.
                    >
                      {hidden}
                      <input type="hidden" name="ambassador" value={row.ambassador ? "0" : "1"} />
                    </ActionForm>
                  )}
                  {/* The two ticks of a marked elite or ambassador (§910, §948): ask nothing (§384) — they tell nobody, only hide, and the same tick undoes them. */}
                  {(verbs.includes("eliteUnmark") || verbs.includes("ambassadorUnmark")) &&
                    ([
                      ["inResults", `elite-results-${row.id}`, !row.eliteHiddenFromResults],
                      ["onSite", `elite-site-${row.id}`, !row.eliteHiddenFromSite],
                    ] as const).map(([tick, formId, shown]) => (
                      <ActionForm key={formId} id={formId} action={setRegistrationEliteTickAction} hidden>
                        {hidden}
                        <input type="hidden" name="tick" value={tick} />
                        <input type="hidden" name="on" value={shown ? "0" : "1"} />
                      </ActionForm>
                    ))}
                  {(verbs.includes("markBibPrinted") || verbs.includes("unmarkBibPrinted")) && (
                    <Box component="form" id={`bib-printed-${row.id}`} action={setBibPrintedAction} sx={{ display: "none" }}>
                      {hidden}
                      <input type="hidden" name="printed" value={row.bibPrintedAt ? "0" : "1"} />
                    </Box>
                  )}
                  <RegistrationRowMenu
                    ariaLabel={t("registrations.rowActions", { name: row.registeredName })}
                    items={items}
                  />
                  {/*
                    Erasing is the one verb on this row that has to survive JavaScript being off,
                    because it is the one the owner reached for and could not find. The "⋮" menu
                    is a client island: with no JavaScript it never opens, and every verb inside
                    it is reachable instead from the registration's own page — every verb except
                    this one, which is the point of the work.

                    `<noscript>` is markup the server already sent, so this costs no bytes of
                    JavaScript and nothing at all when JavaScript is on, where the browser does
                    not render it. It points at the same href the menu item does, and the panel
                    it opens is the same panel. Nothing is duplicated but the way in.

                    An element inside `<noscript>` is safe here, which is worth writing down
                    because it does not look it: with scripting enabled a browser parses the
                    contents of `<noscript>` as plain text rather than as DOM, which is the shape
                    a hydration mismatch is usually made of. React 19 handles it deliberately —
                    `shouldSetTextContent` is true for `noscript`, so `beginWork` reconciles it
                    with `null` children and never builds fibers for what is inside, and the
                    hydration-diff warning is skipped for the same elements. The server renders
                    the real `<a>`, checked, and the client never looks at it.
                  */}
                  {verbs.includes("erase") && (
                    <noscript>
                      <a href={eraseHref(row.id)}>{t("registrations.erase")}</a>
                    </noscript>
                  )}
                </>
              );
            })()}
          </Stack>
        )}
      />

      {/* Cancel and erase in a batch: the Administrator's, like the single-row verbs above (§289).
          The shared box, amber: destructive, so it says so on its border and keeps the rest. */}
      {mayManage && rows.length > 0 && (
        <Box component="details" sx={{ ...BOXED_DISCLOSURE_SX, borderColor: "warning.light" }}>
          <Typography component="summary" variant="body2">
            <RemoveCircleIcon aria-hidden sx={FOLD_GLYPH_SX} />
            {t("registrations.bulkCancelTitle")}
          </Typography>
          {/* A plain form, not an `ActionForm` (§315): its selection is the table's ticks, which a
              returned refusal could not refill — `bulkDeleteRegistrationsAction` says why. */}
          <Box component="form" id={BULK_FORM} action={bulkCancelRegistrationsAction}>
            <input type="hidden" name="uiLocale" value={locale} />
            {/* Only the query, never a path: `actions.ts` rebuilds the path itself so this
                field cannot become an open redirect. */}
            <input type="hidden" name="listQuery" value={listQueryString} />
            <Stack spacing={1.5}>
              <Typography variant="body2" color="text.secondary">
                {t("registrations.bulkCancelHelp")}
              </Typography>
              {/*
                The printed bibs this form could make void, named before the press (§311) — the
                single cancel's dialog does it per row, and this is the race-morning path. This
                warning names every printed number on the page, which is every row the form can
                reach, whether or not it is ticked; the banner afterwards names the ones it did
                void. The email line beside it in the dialog is counted differently — from the
                ticks themselves, read at the press (`bulkCancelEmailCount`, `resolveEmailCount`).
              */}
              {printedOnPage.length > 0 && (
                <Alert severity="warning" data-testid="bulk-cancel-printed">
                  {t("registrations.bulkCancelPrinted", { numbers: printedOnPage.join(", ") })}
                </Alert>
              )}
              {/* One reason for the batch, cancel or erase alike — kept in the trail (§322). */}
              <TextField
                name="reason"
                label={t("registrations.cancelReason")}
                helperText={t("registrations.reasonNoIdentity")}
                size="small"
                required
              />
              <Box>
                {/* Two verbs in one form (§287): each button asks its own question (§384). */}
                <ConfirmSubmitButton
                  label={t("registrations.bulkCancelAction")}
                  // "Se anulează…" while the batch is on its way (§371).
                  pendingLabel={t("registrations.bulkCancelPending")}
                  icon="cancel"
                  title={t("confirm.bulkCancelTitle")}
                  body={t("confirm.bulkCancelBody")}
                  // One answer for the batch (slice 4, §976): «… fără emailuri», nobody ticked is emailed; each freed place is still offered.
                  mail={words.mailCount({ ...bulkCancelEmailCount, type: "REGISTRATION_CANCELLED", audience: "ticked", also: [words.nextInLineMaybe(true)], optOut: true })}
                  confirmLabel={t("registrations.bulkCancelAction")}
                  cancelLabel={words.cancel}
                  color="warning"
                  variant="contained"
                />
              </Box>

              {/*
                Erasing the same selection (§287; the owner: "stergerea in batch ar trebui sa
                mearga! dar cu super extra confirmare!").

                In **this** form rather than a second one: a checkbox's `form` attribute names
                exactly one form, so one selection cannot feed two. The button carries the other
                action, and the count typed beside it is the confirmation the service insists on —
                a number the screen has just shown, which changes with the selection and therefore
                cannot become muscle memory the way a fixed word or a second "yes" does.
              */}
              <Box sx={{ borderTop: 1, borderColor: "divider", pt: 1.5 }}>
                <Typography variant="body2" color="error" sx={{ fontWeight: 600 }}>
                  {t("registrations.bulkEraseTitle")}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  {t("registrations.bulkEraseHelp")}
                </Typography>
                {/* What the erase cannot reach (§322), for each person in the batch. */}
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  {t("registrations.eraseLeftovers")}
                </Typography>
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ alignItems: { sm: "flex-start" } }}>
                  <TextField
                    name="confirmCount"
                    label={t("registrations.bulkEraseConfirm")}
                    helperText={t("registrations.bulkEraseConfirmHelp")}
                    size="small"
                    inputMode="numeric"
                    slotProps={{ htmlInput: { pattern: "[0-9]{1,4}", maxLength: 4 } }}
                    sx={{ maxWidth: 260 }}
                  />
                  <ConfirmSubmitButton
                    formAction={bulkDeleteRegistrationsAction}
                    label={t("registrations.bulkEraseAction")}
                    icon="erase"
                    title={t("confirm.bulkEraseTitle")}
                    body={t("confirm.bulkEraseBody")}
                    // Nobody erased is emailed (BR-REQ-037-06); each freed place may go to the next in line, with its email.
                    mail={words.noMailMany([words.nextInLineMaybe(true)])}
                    confirmLabel={t("registrations.bulkEraseAction")}
                    cancelLabel={words.cancel}
                    color="error"
                    variant="contained"
                  />
                </Stack>
              </Box>
            </Stack>
          </Box>
        </Box>
      )}
      </Panel>

      {/*
        Below the table since §948 (the owner, 2026-11-15, of the list for sponsors and of the folds «Invitații», «Lista
        internă», «Elite», «Lista oficială de așteptare» and «Emailuri de trimis»: «vreau să fie sub „căutare și
        filtrare"» — and, asked where against the table, «Sub tabel»): «Cine s-a înscris», «Caută și filtrează» and the
        registrations themselves come first, the filter next to the rows it narrows; everything the club opens a few
        times a week follows the table and its batch verbs, each fold closed until something inside asks for it. Their
        ids are unchanged, so every link to one — «Invită pe email», a press that comes back to its fold — still lands.
      */}

      {/*
        The list for sponsors (§570; the owner: "export the participants list but filter out just
        the ones who agreed to receive marketing emails so we can share it with our sponsors"): its
        own minimal file, never columns of the export beside it. For one chosen event; every event's
        list is on «Newsletter». The role is asserted in the read and in the route. Under it, since
        §929, «Liste date sponsorilor»: this event's lists and those made for every event.

        The whole block is one fold, «Lista pentru sponsori», closed on arrival (§946; the owner,
        2026-11-14: «vreau sa fie colapsata intr-o sectiune»): a file given a few times a year stood
        open above the bibs on the screen the club works from every day. Its closed line says what
        the block said at a glance — how many people the list holds now, or that it is off, and how
        many lists were given — and the register is a fold inside it, a level down, as on «Newsletter».
      */}
      {sponsors && sponsorRegister && filters.eventId && (
        <Panel
          glyph="partners"
          title={t("panels.sponsors")}
          aside={[
            sponsors.offered ? t(`sponsors.count.${countForm(sponsors.count, locale)}`, { count: sponsors.count }) : t("sponsors.fold.off"),
            ...(sponsorRegister.lists.length > 0 ? [t("sponsors.fold.given", { count: sponsorRegister.lists.length })] : []),
          ].join(" · ")}
          collapsible
          // Back from «Șterge» on a list of the register (§948): open on what is left.
          openWhen={{ saved: saved === "sponsorListDeleted" }}
          id="registrations-sponsors"
          data-testid="registrations-sponsors"
        >
          <SponsorListButton
            locale={locale}
            eventId={filters.eventId}
            list={sponsors}
            register={sponsorRegister}
            now={deadlinesNow}
            registerLevel={3}
            registerRemoval={mayManage ? { action: deleteSponsorListRecordAction, door: "registrations", eventId: filters.eventId } : undefined}
            registerSaved={saved === "sponsorListDeleted"}
          />
        </Panel>
      )}

      {/*
        «Invitații» (§647): who the club invited to this event and where each stands; the send and each
        invitation's verbs for the Administrator. Only on a list about one event: an invitation is to one.
      */}
      {filters.eventId && (
        <InvitationsPanel
          db={db}
          actor={actor}
          locale={locale}
          eventId={filters.eventId}
          mayManage={mayManage}
          sendAction={inviteAction}
          resendAction={resendInvitationAction}
          withdrawAction={withdrawInvitationAction}
          deleteAction={deleteInvitationAction}
          now={new Date()}
        />
      )}

      {/*
        «Lista internă (doar notițe)» (§854, §888): people who asked to be kept in mind for this event, told nothing,
        for the roles that keep internal notes. Only on a list about one event: a line is about one. Moving a line onto
        the official list — one press, or the full form — is the Administrator's; the press only while the event takes
        a vouched entry (the door of «Adaugă pe lista de așteptare»). «Mută pe lista de elită» (§903) is the
        Administrator's too, on every line and at any time — the elite list is no queue — and comes back to this list
        as it is, the panel open on the link to the editor's elite card.
      */}
      {filters.eventId && canKeepRegistrationNotes(actor.role) && (
        <ReserveListPanel
          locale={locale}
          eventId={filters.eventId}
          entries={await listReserveEntries(db, actor, filters.eventId)}
          // «E de la parteneri» (the decision «De la parteneri»): the line's fold for the Organizer and above, as the rename; the boxes' suggestions.
          partnerAction={saveReservePartnerAction}
          partnerSuggestions={partnerSuggestions}
          fullFormHref={
            mayManage ? (entryId) => `${getPathname({ locale, href: "/admin/registrations/new" })}?${new URLSearchParams({ eventId: filters.eventId ?? "", reserve: entryId }).toString()}` : undefined
          }
          addAction={addReserveEntryAction}
          saveNoteAction={saveReserveNoteAction}
          renameAction={renameReserveEntryAction}
          deleteAction={deleteReserveEntryAction}
          moveAction={mayManage && waitlistAddOpen ? moveReserveEntryAction : undefined}
          eliteMoveAction={mayManage ? moveReserveEntryToEliteAction : undefined}
          ownAddressAction={mayManage && waitlistAddOpen && specialGuestsOn ? moveReserveEntryToOwnAddressAction : undefined}
          ownAddressEmail={mayManage ? actor.email : undefined}
          ownAddressSwitchOff={mayManage && waitlistAddOpen && !specialGuestsOn}
          listQuery={listQueryString}
          eliteCardHref={mayManage && saved === "reserveMovedToElite" ? (eliteCardHref ?? undefined) : undefined}
          opened={
            saved === "reserveAdded" ||
            saved === "reserveNoteSaved" ||
            saved === "reserveRenamed" ||
            saved === "reserveRenameUnchanged" ||
            saved === "reserveDeleted" ||
            saved === "reserveMovedToElite" ||
            saved === "reserveOwnAddressGuest" ||
            // A row's own partner editor (the list's column «Partener») comes back with `from=row`: the panel stays as it was.
            ((saved === "partnerSaved" || saved === "partnerUnchanged") && current.from !== "row") ||
            current.from === "reserve"
          }
        />
      )}

      {/*
        «Elite» (the owner, 2026-11-04, who looked here for an elite and did not find her): the race's separate elite list
        (§895) and the registrations marked «Elită» (§897), for every role that reads this list — each reader asserts the
        role again — with the link to the editor's elite card, where the separate list changes, and, for the Administrator,
        the one-press «Nu mai e elită» beside each registered line (the owner, 2026-11-11), the row menu's own action.
      */}
      {eliteLists && eliteCardHref && (
        <ElitePanel
          locale={locale}
          entries={eliteLists[0]}
          marked={eliteLists[1]}
          cardHref={eliteCardHref}
          registrationHref={(registrationId) => getPathname({ locale, href: { pathname: "/admin/registrations/[id]", params: { id: registrationId } } })}
          mayManage={mayManage}
          unmark={mayManage ? { action: setRegistrationEliteAction, listQuery: rowReturnQueryString } : undefined}
        />
      )}

      {/*
        «Ambasadori» (§948; the owner: «pe lângă Elite, adaugă și categoria de „Ambasadori"»): the registrations marked
        «Ambasador», for every role that reads this list — the reader asserts the role again — with what the club's two
        ticks hide of each and, for the Administrator, the one-press «Nu mai e ambasador», the row menu's own action.
      */}
      {ambassadors && (
        <AmbassadorPanel
          locale={locale}
          marked={ambassadors}
          registrationHref={(registrationId) => getPathname({ locale, href: { pathname: "/admin/registrations/[id]", params: { id: registrationId } } })}
          unmark={mayManage ? { action: setRegistrationAmbassadorAction, listQuery: rowReturnQueryString } : undefined}
        />
      )}

      {/*
        «Lista oficială de așteptare» (§872, renamed by §888): the one-press entry onto the official waiting list — the
        address vouched for by the Administrator, the row through the allocator at once, or given a place in the same
        press («Oferă-i un loc acum»). Administrator only, on a list about one event; the new row shows in the list
        above in the state it landed in.
      */}
      {filters.eventId && mayManage && waitlistAddOpen && (
        <Panel
          glyph="queue"
          collapsible
          title={t("waitlistAdd.panelTitle")}
          intro={t("waitlistAdd.intro")}
          openWhen={{ saved: WAITLIST_ENTRY_SAVED.has(saved ?? "") && current.from !== "reserve" }}
          id="registrations-waitlist-add"
          data-testid="registrations-waitlist-add"
        >
          <WaitlistAddForm locale={locale} eventId={filters.eventId} waitlistAddAction={addToWaitlistAction} scope="registrations-waitlist-add" heading={false} />
        </Panel>
      )}

      {/*
        The outbox, and the day's Mailgun counter (`DECISIONS.md` §80): what is waiting, what
        went out today against the free day's hundred, and "send now" for whoever does not want
        to wait for the monitor. The counter is the ceiling the button respects, and the number
        a newsletter would have to fit under.
      */}
      <Panel glyph="outbox"
        title={t("panels.outbox")}
        aside={t("outbox.waitingShort", { count: volume.waitingMessages })}
        collapsible
        openWhen={{ attention: volume.waitingMessages > 0, saved: saved === "outboxSent" }}
        id="registrations-outbox"
        data-testid="outbox-panel"
      >
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={1.5}
        sx={{ alignItems: { sm: "center" } }}
      >
        <Typography variant="body2" sx={{ flex: 1 }}>
          {t(`outbox.status.${volume.period}`, {
            waiting: volume.waitingMessages,
            sent: volume.period === "month" ? volume.sentThisMonth : volume.sentMessages,
            allowance: volume.allowance ?? "",
            remaining: volume.remaining ?? "",
            plan: volume.planName,
          })}
        </Typography>
        {/* The button only when there is something to send and room to send it: a disabled
            button cannot say why (`SubmitButton`'s own rule), a sentence can. */}
        {/* Only for the role that could press it (§289). Without this the else-branch below would
            tell an Organizer the allowance was spent, which is an answer to a question they were
            never offered — the count and the plan above are the read, and that is the whole
            panel for them. */}
        {!mayManage ? null : volume.waitingMessages > 0 && (volume.remaining === null || volume.remaining > 0) ? (
          <ActionForm
            action={sendOutboxNowAction}
            confirm={{ title: t("confirm.sendNowTitle"), body: t("confirm.sendNowBody"), email: words.queue(volume.waitingMessages), confirmLabel: t("outbox.sendNow"), cancelLabel: words.cancel }}
            data-testid="send-now-form"
          >
            <input type="hidden" name="uiLocale" value={locale} />
            <input type="hidden" name="listQuery" value={listQueryString} />
            <GlyphSubmitButton
              label={t("outbox.sendNow")}
              pendingLabel={t("outbox.sending")}
              ariaLabel={t("outbox.sendNowLong")}
              icon="send"
              variant="contained"
            />
          </ActionForm>
        ) : (
          <Typography variant="body2" color="text.secondary">
            {volume.waitingMessages === 0 ? t("outbox.nothingWaiting") : t("outbox.allowanceSpent")}
          </Typography>
        )}
      </Stack>
      {/* «Emailuri azi»: what left today and what waits, with the names — the Administrator's, like this panel's button. */}
      {mayManage && (
        <Typography variant="body2" sx={{ mt: 1.5 }}>
          <MuiLink href={getPathname({ locale, href: "/admin/settings/emails/today" })} sx={{ ...TAP_TARGET, display: "inline-flex", alignItems: "center" }} data-testid="outbox-journal-link">
            {t("emails.today.queueLink")}
          </MuiLink>
        </Typography>
      )}
      </Panel>
    </Stack>
  );
}
