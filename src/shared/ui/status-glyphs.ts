import AccountCircleIcon from "@mui/icons-material/AccountCircle";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import AssignmentIndIcon from "@mui/icons-material/AssignmentInd";
import AssignmentLateIcon from "@mui/icons-material/AssignmentLate";
import AssignmentTurnedInIcon from "@mui/icons-material/AssignmentTurnedIn";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import CheckroomIcon from "@mui/icons-material/Checkroom";
import NumbersIcon from "@mui/icons-material/Numbers";
import ConstructionIcon from "@mui/icons-material/Construction";
import DeleteForeverIcon from "@mui/icons-material/DeleteForever";
import DoNotDisturbIcon from "@mui/icons-material/DoNotDisturb";
import DrawIcon from "@mui/icons-material/Draw";
import EmojiPeopleIcon from "@mui/icons-material/EmojiPeople";
import ErrorOutlinedIcon from "@mui/icons-material/ErrorOutlined";
import EventBusyIcon from "@mui/icons-material/EventBusy";
import EventRepeatIcon from "@mui/icons-material/EventRepeat";
import EventAvailableIcon from "@mui/icons-material/EventAvailable";
import EventSeatIcon from "@mui/icons-material/EventSeat";
import FamilyRestroomIcon from "@mui/icons-material/FamilyRestroom";
import FlagIcon from "@mui/icons-material/Flag";
import GroupsIcon from "@mui/icons-material/Groups";
import HandshakeIcon from "@mui/icons-material/Handshake";
import HelpIcon from "@mui/icons-material/Help";
import HistoryIcon from "@mui/icons-material/History";
import HourglassTopIcon from "@mui/icons-material/HourglassTop";
import HowToRegIcon from "@mui/icons-material/HowToReg";
import LinkIcon from "@mui/icons-material/Link";
import LockClockIcon from "@mui/icons-material/LockClock";
import ManageAccountsIcon from "@mui/icons-material/ManageAccounts";
import MilitaryTechIcon from "@mui/icons-material/MilitaryTech";
import NoAccountsIcon from "@mui/icons-material/NoAccounts";
import PostAddIcon from "@mui/icons-material/PostAdd";
import MarkEmailUnreadIcon from "@mui/icons-material/MarkEmailUnread";
import PriorityHighIcon from "@mui/icons-material/PriorityHigh";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import RemoveIcon from "@mui/icons-material/Remove";
import ScheduleIcon from "@mui/icons-material/Schedule";
import ScienceIcon from "@mui/icons-material/Science";
import StarIcon from "@mui/icons-material/Star";
import StorefrontIcon from "@mui/icons-material/Storefront";
import SwapHorizIcon from "@mui/icons-material/SwapHoriz";
import TimelineIcon from "@mui/icons-material/Timeline";
import TimerOffIcon from "@mui/icons-material/TimerOff";
import TranslateIcon from "@mui/icons-material/Translate";
import VolunteerActivismIcon from "@mui/icons-material/VolunteerActivism";
import VisibilityIcon from "@mui/icons-material/Visibility";
import VisibilityOffIcon from "@mui/icons-material/VisibilityOff";
import type { SvgIconProps } from "@mui/material/SvgIcon";
import type { ComponentType } from "react";

/**
 * The glyphs of the backoffice's status chips, by name (§707, amending §694 and §521): a state's word with its
 * picture — a row shown or hidden on the site, a text in one language only, an order's or a plan's
 * step. `StatusChip` draws them. Kept apart from the public table (`modules/events/ui/glyphs.ts`,
 * drawn by `GlyphChip`) so a visitor never downloads an icon only the backoffice uses; `tests/unit/design/status-chip.test.ts` holds both tables to their own surfaces.
 * One file per glyph from `@mui/icons-material`, never the barrel (§90).
 */
export const STATUS_GLYPHS = {
  // The event that is over or called off, an order's steps, a plan's steps.
  done: CheckCircleIcon,
  cancelled: EventBusyIcon,
  open: HelpIcon,
  planned: ScheduleIcon,
  building: ConstructionIcon,
  // A row shown or hidden on the site; a text in one language only.
  visible: VisibilityIcon,
  hidden: VisibilityOffIcon,
  language: TranslateIcon,
  // An order's count on a product, an order the club placed for a member (§707).
  orders: ReceiptLongIcon,
  club: GroupsIcon,
  // The shop's product page, a team member's links, a repeated event's count (§113).
  shop: StorefrontIcon,
  // The first picture of a product, its cover (§707). The public table had `featured` — the star on the lead event's chip — until
  // §470 was amended (the lead card wears its frame and no chip): a name no public file draws leaves that table.
  cover: StarIcon,
  link: LinkIcon,
  series: EventRepeatIcon,
  // An event's own to-do's priority (§749): a word and a glyph, never the colour alone.
  priorityUrgent: PriorityHighIcon,
  priorityHigh: ArrowUpwardIcon,
  priorityNormal: RemoveIcon,
  priorityLow: ArrowDownwardIcon,
  // A role a volunteer offered to do (§761): «S-a oferit pentru» on the «Voluntari» card.
  offered: VolunteerActivismIcon,
  // A role the organizers gave a volunteer (§837): «Roluri date» on the same row, one chip per role.
  given: AssignmentIndIcon,
  // «A mai fost voluntar» on the same row (§765): what the person did before, not what they offer now.
  experience: HistoryIcon,
  // «Vrea pe lista publică» on a volunteer's row (§821): the person's wish to be named, not the fact that the page names them — that takes the
  // club's tick, the notice and a confirmation.
  wantsList: HowToRegIcon,
  // A guardian's address that is the volunteer's own (§768): a family on one address, marked on the card, never refused.
  family: FamilyRestroomIcon,
  // A visitor's message in the outbox (§778): a message nobody carried; one that left by the other road; its words kept
  // until it leaves, and gone.
  failed: ErrorOutlinedIcon,
  otherRoad: SwapHorizIcon,
  wordsKept: LockClockIcon,
  wordsGone: DeleteForeverIcon,
  // A runner's race that did not end in a time (§808): did not start, dropped out. A disqualified runner wears `failed`.
  didNotStart: DoNotDisturbIcon,
  droppedOut: FlagIcon,
  // A person's line on «Echipa» (§842): their role (the glyph «Schimbă rolul» wears), the reader's own row («Tu»), and an address
  // on the list with no sign-in account behind it (§288).
  role: ManageAccountsIcon,
  self: AccountCircleIcon,
  noAccount: NoAccountsIcon,
  // A legal text's version a newer one replaced, «Înlocuită»; and «Șablon nou», the platform's template newer than the text in force —
  // the picture «Regenerează din șablon» wears (§847, /admin/legal's rows).
  superseded: HistoryIcon,
  newTemplate: PostAddIcon,
  // A registration's state (§847, `registrations/ui/RegistrationStatusChip.tsx`): the address to confirm, the declaration to sign,
  // the waiting line, a place offered from it (the seat the «Dă-i un loc» verb wears), the deadline that passed — `done` and
  // `cancelled` above for the confirmed and the cancelled. And a demonstration row (§30), the flask the «Test» card wears.
  awaitingEmail: MarkEmailUnreadIcon,
  awaitingSignature: DrawIcon,
  waitlisted: HourglassTopIcon,
  placeOffered: EventSeatIcon,
  expired: TimerOffIcon,
  test: ScienceIcon,
  // «Prezent la …» on the desk's row: the person-with-tick the «Marchează prezent» verb wears.
  checkedIn: HowToRegIcon,
  // «Elită» on a registration (§897): the medal the elite card and the «⋮»'s «Marchează ca elită» wear.
  elite: MilitaryTechIcon,
  // «Ambasador» on a registration (§948): the person who greets — the club's own guest, beside the elite's medal.
  ambassador: EmojiPeopleIcon,
  // «Are kit» on a volunteer (§904): the hanger the event editor's «Kit de participare» panel wears (`panel-glyphs.ts#kit`).
  kit: CheckroomIcon,
  // A volunteer's number (§948): «Nr. 501» on the «Voluntari» list, the sign a number is written with.
  number: NumbersIcon,
  // «Date lipsă» on a registration (§905): answers the form requires that the row does not hold — the late form.
  missingAnswers: AssignmentLateIcon,
  // «Partener: {name}» on a registration, a line of the internal list or an invitation (the decision «De la parteneri»): the
  // handshake «Descarcă lista pentru sponsori» wears — the partners' glyph — on the organizers' own label.
  fromPartner: HandshakeIcon,
  // «A reconfirmat» on a registration (the decision «Cere reconfirmarea»): the calendar-with-tick the manage page's
  // «Da, vin la cursă» and the email's «Vin» wear — the person said they come; information, never a state.
  reconfirmed: EventAvailableIcon,
  // «Contract semnat» on a volunteer (§998): the signed copy of the agreement is attached — the sheet with a tick, information, never a state.
  signedContract: AssignmentTurnedInIcon,
  // «Linie a timpului» on a «Despre noi» section whose years are its headings (§1081): the page draws its text as a line with points, information, never a state.
  timeline: TimelineIcon,
} satisfies Record<string, ComponentType<SvgIconProps>>;

export type StatusGlyphName = keyof typeof STATUS_GLYPHS;
