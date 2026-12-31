import CampaignIcon from "@mui/icons-material/Campaign";
import DoneIcon from "@mui/icons-material/Done";
import DrawIcon from "@mui/icons-material/Draw";
import HistoryEduIcon from "@mui/icons-material/HistoryEdu";
import SkipNextIcon from "@mui/icons-material/SkipNext";
import { glyphSx, WITH_GLYPH_SX } from "@/shared/ui/button-glyph";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import MuiLink from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import CheckboxField from "@/shared/ui/CheckboxField";
import type { Metadata } from "next";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { getDb } from "@/db/client";
import { CLUB_TIME_ZONE, formatDateInWords, formatDay } from "@/i18n/dates";
import { getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { CLUB_LOCALITY, ID_DOCUMENT_EXAMPLE } from "@/modules/events/domain/place";
import { findEventForRegistrationById, findEventNotificationDetails } from "@/modules/events/repository";
import { findEventDeclaration } from "@/modules/legal-documents/repository";
import { DEADLINE_RULES, type Deadlines } from "@/modules/deadlines/domain/deadlines";
import { leadPhrase } from "@/modules/deadlines/domain/duration-words";
import { cachedDeadlines, cachedPromotionalMaterialsOffered, cachedPromotionalMaterialsShared, cachedShownContactAddresses } from "@/modules/public-cache/reads";
import { fillIn } from "@/shared/forms/fill-in";
import { asksForIdDocument, asksForMinorSignature, deadlineMergeValues, minimumAgeMergeValue } from "@/modules/legal-documents/domain/merge-fields";
import { dayIn, effectiveMinimumAge } from "@/modules/registrations/domain/age";
import {
  completionContext,
  declarationSignedFor,
  draftAnswers,
  readAnswersRefusal,
  registrationAfterCompletion,
} from "@/modules/registrations/complete-answers";
import { birthDateBounds } from "@/modules/registrations/form-view";
import { answersToAsk, asksNameCheck, COMPLETE_ANSWERS_ID, missingAnswers } from "@/modules/registrations/missing-answers";
import { answerBoxId, missingAnswersFields } from "@/modules/registrations/ui/MissingAnswersFields";
import { listStatesMergeValues } from "@/modules/registrations/list-state-words";
import { listSocialsMergeValues } from "@/modules/registrations/list-socials-words";
import { listNumbersMergeValues } from "@/modules/registrations/list-number-words";
import { promotionalMaterialsMergeValues } from "@/modules/registrations/promo-consent-words";
import { adMeasurementMergeValues } from "@/modules/ad-measurement/notice-words";
import { siteVisitsMergeValues } from "@/modules/site-visits/notice-words";
import { gmailFallbackMergeValues } from "@/modules/notifications/fallback-notice-words";
import { eventInvitationsMergeValues } from "@/modules/registrations/invitation-words";
import { feedbackFormsMergeValues } from "@/modules/feedback/notice-words";
import { membersShopMergeValues } from "@/modules/content/shop/notice-words";
import { memberRacesMergeValues } from "@/modules/member-races/notice-words";
import { memberWorkoutsMergeValues } from "@/modules/member-workouts/notice-words";
import { stravaLinkMergeValues } from "@/modules/strava/notice-words";
import { garminLinkMergeValues } from "@/modules/watch/notice-words";
import { runnerProfileMergeValues } from "@/modules/runner-profile/notice-words";
import { membershipRequestsMergeValues } from "@/modules/membership/notice-words";
import { trainingPlansMergeValues } from "@/modules/training/notice-words";
import { volunteersMergeValues } from "@/modules/volunteers/notice-words";
import { resultsMergeValues } from "@/modules/results/notice-words";
import { rsvpMergeValues } from "@/modules/rsvp/notice-words";
import { newsletterMergeValues } from "@/modules/newsletter/topic-words";
import LegalDocumentBody from "@/modules/legal-documents/ui/LegalDocumentBody";
import { expectedSignatures, mismatchedSignatures, type SignatureBox } from "@/modules/registrations/domain/signature-name";
import LegalLink from "@/shared/ui/LegalLink";
import { readFormDraft } from "@/modules/registrations/form-draft";
import { DECLARATION_ACCEPT_BOX_ID, DECLARATION_ERROR_SUMMARY_ID } from "@/modules/registrations/form-errors";
import UntickedBoxSummary from "@/modules/registrations/ui/UntickedBoxSummary";
import { countEligibleWaitlisted, findRegistrationById, offersWaitlistAutomatically } from "@/modules/registrations/repository";
import { confirmationDueAtStart } from "@/modules/registrations/domain/hold-deadlines";
import { releaseDeadlineOfHold } from "@/modules/registrations/domain/unsigned-release";
import { declarantValues, identityDocumentValues } from "@/modules/registrations/signed-declaration";
import ActionLinkNotice from "@/modules/registrations/ui/ActionLinkNotice";
import { spamHintWords } from "@/modules/registrations/ui/link-wait-words";
import { emailDelayNotice } from "@/modules/registrations/ui/email-delay-notice";
import RegistrationJourney from "@/modules/registrations/ui/RegistrationJourney";
import SignatureField from "@/modules/registrations/ui/SignatureField";
import IdDocumentFields, { type DocumentBox, ID_DOCUMENT_TYPES } from "@/modules/registrations/ui/IdDocumentFields";
import {
  readRegistrationTokenContext,
  readReplacedActionLink,
  readSpentRegistrationLink,
  type SpentRegistrationLink,
} from "@/modules/registrations/token-actions";
import { describeMovedOnDeclarationLink, stepForSpentLink } from "@/modules/registrations/domain/link-status";
import PublicFlash from "@/shared/feedback/PublicFlash";
import { TAP_TARGET } from "@/shared/ui/tap-target";
import { signDeclarationAction, skipFamilyDeclarationAction, withdrawFamilyPersonAction } from "./actions";
import AskFirstButton from "@/modules/registrations/ui/AskFirstButton";
import CancelReasonFields from "@/modules/registrations/ui/CancelReasonFields";
import { cancelReasonWords } from "@/modules/registrations/ui/cancel-reason-words";
import { cancelReasonProblemOf } from "@/modules/registrations/domain/cancel-reason";
import { CLUB_NAME } from "@/theme/brand";
import { DENSITY } from "@/theme/density";
import {
  currentFamilyStep,
  type FamilyStep,
  familySigningSteps,
  familyStepPosition,
  signActionKey,
  isFamilyWizard,
} from "@/modules/registrations/domain/family-signing";
import {
  type FamilySigningPass,
  familyPassHolds,
  familyStepsOfPass,
  listFamilySigningRows,
  passFitsLink,
  readFamilySigningPass,
} from "@/modules/registrations/family-signing";
import { spentLinkHasFamilyLeft, spentLinkOffersByItself, spentLinkReleaseMoment } from "@/modules/registrations/token-actions";
import FamilySigningSteps from "@/modules/registrations/ui/FamilySigningSteps";

/**
 * The pass this browser holds, when it holds beside this page's secret (§471); null otherwise — no
 * pass, a lapsed one, or another link's. Reads only, and charges nothing: the page charges the
 * request's one attempt itself, unless this said yes (§19.4, §202).
 */
async function heldPass(token: string, pass: FamilySigningPass | null, now: Date): Promise<FamilySigningPass | null> {
  if (!pass) return null;
  return (await familyPassHolds(getDb(), token, pass, now)) ? pass : null;
}

/**
 * The family's last screen (§471): everybody the wizard walked, and under each name what happens
 * next — a confirmed person's desk code and QR, the waiting list, or the emailed link that still
 * signs a person left for later — then «Gata», back to the event.
 */
async function FamilyDone({ steps, doneHref, eventId }: { steps: readonly FamilyStep[]; doneHref: string; eventId: string }) {
  const t = await getTranslations("Registrations");
  const later = steps.some((step) => step.state === "later");
  // Who gives the places, for anybody now in the line (§908): the allocator's own rule, read off the event — only then.
  const byItself = steps.some((step) => step.status === "WAITLISTED") ? await offersWaitlistAutomatically(getDb(), eventId) : true;
  return (
    <Box data-testid="family-signing-done" sx={{ mt: 3 }}>
      <Typography variant="h2" sx={{ fontSize: "1.125rem", mb: 1 }}>
        {t("declare.family.doneTitle")}
      </Typography>
      <FamilySigningSteps steps={steps} detailed byItself={byItself} />
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {later ? t("declare.family.doneLater") : t("declare.family.doneAll")}
      </Typography>
      <Button component="a" href={doneHref} variant="contained" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }} data-testid="family-signing-finish">
        <DoneIcon aria-hidden="true" sx={glyphSx("medium")} />
        {t("declare.family.doneAction")}
      </Button>
    </Box>
  );
}

/** Where «Gata» goes: the event's page in this language, or the listing when it has none. */
async function familyDoneHref(eventId: string, locale: "ro" | "en"): Promise<string> {
  const details = await findEventNotificationDetails(getDb(), eventId, locale);
  return details?.locale === locale && details.slug
    ? getPathname({ locale, href: { pathname: "/events/[slug]", params: { slug: details.slug } } })
    : getPathname({ locale, href: "/" });
}

type Props = {
  params: Promise<{ locale: string; token: string }>;
  /**
   * `reason`: the box a «Renunț» without its reason named (§558) — `kind`, `text` or `long`. `answers`: beside
   * `invalid=answers`, the boxes of «Completează-ți datele» a press left empty or the form's rule refused, and the
   * rule's marker (§905) — names only, read through `readAnswersRefusal`.
   */
  searchParams: Promise<{ done?: string; invalid?: string; changed?: string; full?: string; reminder?: string; reason?: string; answers?: string }>;
};

/**
 * The reminder lead the signature's redirect named (§377) — this event's own, or the club's — as
 * whole hours inside the column's bounds; anything else in the address is the club's number. Only
 * words on this page depend on it.
 */
function reminderHours(param: string | undefined, deadlines: Deadlines): number {
  const hours = /^\d{1,3}$/.test(param ?? "") ? Number(param) : Number.NaN;
  return Number.isInteger(hours) && hours >= 0 && hours <= DEADLINE_RULES.reminderHours.max ? hours : deadlines.reminderHours;
}

/**
 * "What is next", with the reminder's lead in words (§377): the line that names it is filled in,
 * and dropped when the event sends no reminder — a promise nobody keeps is worse than none.
 */
function nextLines(lines: readonly string[], locale: string, hours: number): string[] {
  return lines.flatMap((line) =>
    line.includes("{reminder}") ? (hours > 0 ? [fillIn(line, { reminder: leadPhrase(locale, hours) })] : []) : [line],
  );
}

/*
  The signature boxes' ids are the names they post (`typedName`, and `minorTypedName` on a minor's
  declaration, §330): what the refusal's links point at, so following one focuses its box.
*/

export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * The declaration-signing landing page (AGENTS.md §10.8, §13.2, §18.5). Shows the exact
 * approved declaration text the participant is about to accept — never a summary — before the
 * explicit checkbox-and-typed-name POST.
 */
export default async function DeclarePage({ params, searchParams }: Props) {
  const { locale, token } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const { done, invalid, changed, full, reminder, reason, answers: answersParam } = await searchParams;
  const t = await getTranslations("Registrations");
  // "Opens in a new tab", said once for every legal link, in the form's own catalogue.
  const formCopy = await getTranslations("Registration");
  // The wizard's «Renunț» asks why, as every cancel does (§558): its words, and the box a refused press named.
  const reasonWords = await cancelReasonWords();
  const reasonProblem = cancelReasonProblemOf(reason);
  // The version line the terms and the privacy notice carry (§323), over the text being signed (§499).
  const legalCopy = await getTranslations("Legal");
  /*
    The page's one toast slot (§427): on the outcome page, the signature's own — the one that matches
    this outcome, never the other — and on a family's step, «Renunț la înscrierea pentru …» (§547).
  */
  const flashSlot = <PublicFlash accept={[done === "waitlisted" ? "declarationWaitlisted" : done ? "declarationConfirmed" : "familyWithdrawn"]} />;

  /*
    The hold had lapsed at the press and the place went on down the line, and the line was full
    too (§348): the allocator refused to queue this registration, the refusal rolled everything
    back — the token spend included — and nothing was signed. Said as that, never as a dead link.
  */
  if (full) {
    return (
      <Container id="main" component="main" maxWidth="sm" sx={{ py: { xs: DENSITY.pagePadY, sm: 3 } }}>
        <Typography variant="h1" gutterBottom sx={{ fontSize: "1.5rem" }}>
          {t("declare.title")}
        </Typography>
        <Alert severity="warning" data-testid="declare-waitlist-full">
          {full === "closed" ? t("declare.noWaitlist") : t("declare.waitlistFull")}
        </Alert>
      </Container>
    );
  }

  const now = new Date();
  // The family's wizard (§471): the pass the first signature handed this browser, if it did.
  const pass = await readFamilySigningPass(now);

  if (done) {
    // The last person of a family signed: everybody on the address, each with their state.
    const held = await heldPass(token, pass, now);
    const familySteps = held ? await familyStepsOfPass(getDb(), held) : null;
    /*
      Who gives the places (§908): while no place reaches the line by itself — «Nu», or «Locurile libere le dau doar eu» —
      the person now in the line is told the organizers write when they can give one, never «when a place frees up»; the
      person confirmed, that the organizers may give their place on to the line if they cancel, never that it goes there by
      itself. The allocator's own rule, read off the event: the family's pass names it, else the link.
    */
    const byItself = held
      ? await offersWaitlistAutomatically(getDb(), held.eventId)
      : await spentLinkOffersByItself(token, ["COMPLETE_DECLARATION", "WAITLIST_OFFER", "REGISTER_ANOTHER_PERSON"], now);
    const nextKey =
      done === "waitlisted"
        ? byItself
          ? "declare.nextWaitlisted"
          : "declare.nextWaitlistedByHand"
        : byItself
          ? "declare.nextConfirmed"
          : "declare.nextConfirmedByHand";
    return (
      <Container id="main" component="main" maxWidth="sm" sx={{ py: { xs: DENSITY.pagePadY, sm: 3 } }}>
        <Typography variant="h1" gutterBottom sx={{ fontSize: "1.5rem" }}>
          {t("declare.doneTitle")}
        </Typography>
        {/* While the club's emails are late (§623): the confirmation and its QR are one of them. */}
        {await emailDelayNotice({ variant: "plain", sx: { mb: 2 } })}
        {/* Waitlisted is not the end of the journey — it is a place in a queue, and the
            declaration is already signed — so both outcomes render the finished stepper. */}
        <RegistrationJourney current="done" />
        <Alert severity="success">{done === "waitlisted" ? t("declare.doneWaitlisted") : t("declare.doneConfirmed")}</Alert>
        {/* The confirmation email (with the QR) or the waiting list's offer is on its way (§619). */}
        <Alert severity="info" sx={{ mt: 2 }} data-testid="spam-hint">
          {await spamHintWords()}
        </Alert>
        {held && familySteps && isFamilyWizard(familySteps) && (
          <FamilyDone steps={familySteps} doneHref={await familyDoneHref(held.eventId, locale)} eventId={held.eventId} />
        )}
        {/* The toast the signature flashed (§427): the one that matches this outcome, never the other. */}
        {flashSlot}
        {/* "What is next?" — asked the first time somebody got here (§86): said in three lines. */}
        <Typography variant="h2" sx={{ fontSize: "1.125rem", mt: 3, mb: 1 }}>
          {t("declare.nextTitle")}
        </Typography>
        <Box component="ol" sx={{ m: 0, pl: 2.5, "& li": { mb: 0.75 } }}>
          {nextLines(t.raw(nextKey) as string[], locale, reminderHours(reminder, await cachedDeadlines())).map((line, index) => (
            <Typography component="li" key={index}>
              {line}
            </Typography>
          ))}
        </Box>
      </Container>
    );
  }

  /**
   * One link, two purposes (§15.7), and the token is read even after a failed POST.
   *
   * `invalid=1` used to skip the read entirely, which is why somebody who signed and then
   * pressed the same email again was told the link was dead rather than that the declaration
   * was already signed. Both refusals are kept: whichever of them is `ALREADY_USED` is the
   * token's real purpose, and the other is the `PURPOSE_MISMATCH` that proves it.
   */
  /*
    A browser whose pass holds beside this very link (§471, found in review) is not charged an
    attempt: the secret is one the pass was bound to on the server, so the request guesses nothing
    (§202), and a family walks this page once per person — more than the link's ten an hour would
    allow. Any other request pays, a valid pass for another link included.
  */
  const held = await heldPass(token, pass, now);
  const declarationRead = await readRegistrationTokenContext(token, "COMPLETE_DECLARATION", { charge: held === null });
  const offerRead = declarationRead.ok
    ? undefined
    // The same secret, already presented in this request: it costs no further attempt (§202).
    : await readRegistrationTokenContext(token, "WAITLIST_OFFER", { charge: false });
  const context = declarationRead.ok ? declarationRead : (offerRead ?? declarationRead);

  const refusals = [
    declarationRead.ok ? null : { purpose: "COMPLETE_DECLARATION" as const, reason: declarationRead.reason },
    offerRead && !offerRead.ok ? { purpose: "WAITLIST_OFFER" as const, reason: offerRead.reason } : null,
  ].filter((refusal) => refusal !== null);

  const db = getDb();

  /*
    The family's wizard carried on (§471): this browser holds the pass for this secret — the link
    spent by its own person's signature, the link whose person was put off with «Semnez mai
    târziu», or «Înscrierile mele» exchanged on the server. The page is then the current person's
    step, with the same form every declaration has; with nobody left, the list of who was signed.

    A pass with nobody current beside a live link gives the page back to the link's own person —
    put off earlier, signing now from their own email, as the skip promised.
  */
  /*
    The fresh link wins (§471, nit found in review): beside a live link, only a pass whose opened
    person is this link's own carries the wizard on; any other is ignored and the link signs its
    own person, as it always did.
  */
  const walking = held && (!context.ok || passFitsLink(held, context.token.registrationId)) ? held : null;
  const heldSteps = walking ? await familyStepsOfPass(db, walking) : null;
  const heldCurrent = walking && !walking.done && heldSteps ? currentFamilyStep(heldSteps) : null;
  const passSteps = heldSteps && (heldCurrent !== null || !context.ok) ? heldSteps : null;
  const familyCurrent = passSteps ? heldCurrent : null;
  const familyMode = passSteps !== null && isFamilyWizard(passSteps);

  const spent = context.ok || familyMode ? null : await readSpentRegistrationLink(token, refusals, locale, now);
  // A newer email replaced this link (§619): said so, in place of the generic refusal.
  const replaced = context.ok || familyMode || spent ? null : await readReplacedActionLink(token, refusals, locale, now);
  /*
    A spent link with no pass that holds (§471, nit found in review): lapsed, done elsewhere, or
    another device. When the address still has declarations to sign at the event, one line says each
    person's own emailed link still works — rather than leaving the parent at "already used".
  */
  const familyLeft = spent !== null && refusals.some((refusal) => refusal.reason === "ALREADY_USED")
    ? await spentLinkHasFamilyLeft(token, now)
    : false;

  /**
   * A live token plus `invalid=1` means the press failed for a reason that is **not** the token
   * — a validation failure on a field the client let through (the unticked box has its own `invalid=accept`, §616), which rolls the whole transaction back and spends
   * nothing.
   *
   * That is not a dead link, and it must not be reported as one (§202, found in review): the
   * notice for a dead link carries "we can send you a new one", and sending a new link to
   * somebody whose link works would be an instruction to wait for an email they do not need.
   * The form is refused — the press genuinely failed — and the reason is said where the press
   * happened.
   */
  const blocked = !context.ok && familyCurrent === null;
  // A form is on the page: the opened link's own person, or the family's next one (§471).
  const signing = context.ok || familyCurrent !== null;
  /*
    `invalid=name` is the signature that was not the declarant's name (§314): its own refusal,
    said beside the box with the name it wants — never the generic sentence above, which is
    for a press that failed on another field, and never anything that reads as a broken link.
  */
  const nameRefused = signing && invalid === "name";
  /*
    `invalid=document` is an identity document the text asks for and the press left out, or typed
    as something that is not a series and number (§330, found in review) — past the browser's own
    check. Its own refusal for the same reason: the generic sentence is for another field's failure, not for this one.
  */
  const documentRefused = signing && invalid === "document";
  /*
    `invalid=accept` is the box left unticked (§616): the action decides it from the form before the
    service is called, and the page says it at the box and in the summary — the generic sentence
    below was written for it and said it a screen away from the box.
  */
  const acceptRefused = signing && invalid === "accept";
  /*
    `invalid=answers` is «Completează-ți datele» refused (§905): an answer the form requires left empty, or one its
    rule refused — said at the boxes, with the kept draft, never as the generic sentence.
  */
  const answersRefusal = signing && invalid === "answers" ? readAnswersRefusal(answersParam) : null;
  const pressFailed = signing && Boolean(invalid) && !nameRefused && !documentRefused && !acceptRefused && invalid !== "answers";

  /**
   * Which event, and by when — the two facts BR-REQ-041-01 criterion 3 and AGENTS.md §18.5
   * require in the first screen of this page, and neither of which it showed.
   *
   * The deadline is read from the registration rather than from the token that opened this
   * page. The two are normally the same instant — `notifications/render.ts` gives an action
   * token the hold's own expiry — but only while the hold is still ahead of the send, and a
   * message rendered by a late batch falls back to a fourteen-day default. Printing that as
   * "your place is held until" would be a wrong deadline on a page whose whole subject is a
   * deadline, so the row is asked instead. Two reads, on a page that is one participant's one
   * click, against a fact `service.ts` refuses to be wrong about anyway.
   */
  const registration = familyCurrent
    ? await findRegistrationById(db, familyCurrent.id)
    : context.ok && context.token.registrationId
      ? await findRegistrationById(db, context.token.registrationId)
      : undefined;
  // The event's own declaration, trail or road (§515, `findEventDeclaration`): the text shown is
  // the text `signDeclaration` binds, read for the same event.
  const declaration = signing && registration ? await findEventDeclaration(db, registration.eventId, locale, now) : undefined;
  /*
    «Vreau să primesc oferte și beneficii» (§562) while signing: the signer's own yes — the one door
    another adult on a family's address has (§421) — offered only while the notice in force describes
    the materials and only to a registration that has not said yes already.
  */
  const offerPromo = Boolean(signing && registration && !registration.promoConsent && (await cachedPromotionalMaterialsOffered(now)));
  // The partners may receive the list (§570): the box's caption says so where the yes is given.
  const promoShared = offerPromo && (await cachedPromotionalMaterialsShared(now));
  /*
    The family's stepper (§471), from the opened link: everybody on the address at the event whose
    declaration waits, this person first. One person alone gets the page they always had.
  */
  const linkSteps =
    context.ok && registration && !familyCurrent
      ? familySigningSteps(await listFamilySigningRows(db, registration.participantId, registration.eventId), {
          originId: registration.id,
          originSignable: true,
          signedIds: [],
        })
      : null;
  const familySteps = passSteps ?? (linkSteps && isFamilyWizard(linkSteps) ? linkSteps : null);
  const familyPosition = familySteps ? familyStepPosition(familySteps) : null;
  // The person the pass signed last, for the line that says so above the next one's form.
  const lastSigned = passSteps && pass ? passSteps.find((step) => step.id === pass.signedIds.at(-1)) : undefined;
  const eventDetails = registration
    ? await findEventNotificationDetails(db, registration.eventId, locale)
    : undefined;

  /*
    A live link on a registration that has moved on (§420): the hold lapsed and the place went on,
    the runner cancelled, staff cancelled, or it was confirmed on paper at the desk. Only a hold or
    an offer can be signed, so the form is not shown — its press would only end on the error page —
    and the page says where the registration stands instead, in the words a spent link gets. The
    event is named only in this locale's own words, as `readSpentRegistrationLink` names it.
  */
  const movedOn =
    context.ok && registration && !familyCurrent
      ? describeMovedOnDeclarationLink(context.token.purpose === "WAITLIST_OFFER" ? "WAITLIST_OFFER" : "COMPLETE_DECLARATION", registration.status)
      : null;
  const ownLocale = eventDetails?.locale === locale ? eventDetails : undefined;
  const movedOnNotice: SpentRegistrationLink | null = movedOn
    ? { ...movedOn, step: stepForSpentLink(movedOn.message), eventTitle: ownLocale?.title ?? null, eventSlug: ownLocale?.slug ?? null }
    : null;
  const notice = spent ?? movedOnNotice;
  /*
    «Eliberează singur locurile nesemnate la termen» (§914): a hold the release will take is told that the place goes at
    the deadline, even with nobody waiting — never that it stays theirs until the start — and, once the release's own
    deadline has come, that it is being released rather than still theirs. The rule the declaration's email words it by
    (`releaseDeadlineOfHold`), off the same event row; the moment named is always the release's deadline, which a hold
    taken inside the window may end before (the review's nit).
  */
  const releaseAt =
    registration?.status === "PENDING_DECLARATION" && eventDetails !== undefined ? releaseDeadlineOfHold(eventDetails, registration) : null;
  const releasedAtDeadline = releaseAt !== null;
  const beingReleased = releaseAt !== null && releaseAt.getTime() <= now.getTime();
  const releaseMoment = releaseAt && eventDetails ? { at: releaseAt, timeZone: eventDetails.timezone } : null;
  /*
    The form renders only when neither the family's «nobody left» card nor the refusal notice takes its place — nor a place
    being released at the deadline (the review's nit): its press would be refused by design, so the page says the place
    is no longer held and draws nothing to press.
  */
  const formBelow = !(familyMode && !familyCurrent && passSteps && walking) && !(blocked || !declaration || movedOnNotice) && !beingReleased;
  const journeyStep = familyMode && !familyCurrent ? ("done" as const) : notice ? notice.step : ("declare" as const);
  /*
    The strip's declaration step says the release's deadline instead of the paper at the desk (§914): this hold's own,
    or — on a spent link, whose registration this page does not read — the one the link names.
  */
  const journeyRelease =
    journeyStep !== "declare" || formBelow || !spent ? releaseMoment : await spentLinkReleaseMoment(token, ["COMPLETE_DECLARATION", "WAITLIST_OFFER"], now);

  /**
   * An absolute local time, and deliberately no countdown.
   *
   * `docs/PRACTICES.md` § Accessibility: a countdown alone is unusable for somebody who has
   * stepped away from the screen, and a server-rendered "29 minutes left" is stale before it
   * is read. The event's own timezone is what the club and the runner are both standing in.
   */
  const deadline =
    registration?.holdExpiresAt && eventDetails
      ? formatDay(registration.holdExpiresAt, { locale, timeZone: eventDetails.timezone, style: "long", withTime: true, position: "inline" })
      : undefined;
  /**
   * A hold that ends at the start itself (§407, a deadline of zero days): "rezervat până la start,
   * …: nu expiră înainte" rather than the waiting-list caveat, which the start makes moot — the
   * waiting list closes then (§104). The one helper decides.
   */
  const deadlineAtStart =
    registration?.holdExpiresAt && eventDetails
      ? confirmationDueAtStart({ at: registration.holdExpiresAt, startsAt: eventDetails.startsAt })
      : false;
  /**
   * "The deadline has passed, but the place is still yours" — and only where that is true.
   *
   * A hold past its deadline is kept while nobody waits for the place (§160), so the sentence
   * asks the same two questions the allocator asks: is this a declaration hold rather than a
   * waiting-list offer, whose deadline is always enforced because it was promised to the
   * queue; and is anybody waiting. With a queue behind them the POST may well hand them the
   * waiting list, and this page must not have promised otherwise.
   */
  const deadlinePassed =
    registration?.holdExpiresAt !== null &&
    registration?.holdExpiresAt !== undefined &&
    registration.status === "PENDING_DECLARATION" &&
    registration.holdExpiresAt <= new Date() &&
    (await countEligibleWaitlisted(db, registration.eventId)) === 0;
  // The release's deadline as the page says an instant (§914), and whether this hold ends before it (a place taken inside the window).
  const releaseDeadline =
    releaseAt && eventDetails
      ? formatDay(releaseAt, { locale, timeZone: eventDetails.timezone, style: "long", withTime: true, position: "inline" })
      : undefined;
  const heldBeforeRelease =
    releaseAt !== null && registration?.holdExpiresAt != null && registration.holdExpiresAt.getTime() < releaseAt.getTime();

  /*
    The text the signature binds to (§330): the version above, in the registration's language —
    the translation `signDeclaration` reads to decide who signs and which documents it asks for.
    The same translation as the one shown whenever the link is opened in the language it was sent
    in, which is every email; read again only when somebody switched language on the page, so the
    boxes here are always the boxes the server will ask for.
  */
  const signingText =
    declaration && registration && registration.locale !== locale
      ? await findEventDeclaration(db, registration.eventId, registration.locale, new Date())
      : declaration;

  /*
    Who signs, and under which name (§314, §108, §330): an adult once, with their registered name;
    a minor's declaration by the parent or guardian, the declarant the text names — and, when the
    text asks the minor to sign (it names `{{participantIdDocument}}`, `asksForMinorSignature`),
    by the minor as well at the same press, with the name they were registered under. Under a text
    approved before that, the parent signs alone with one document, exactly as before §330: the
    production gate, because the privacy notice approved beside such a text does not describe a
    minor's own identity number. `minorName` is null for an adult and under such a text, and it is
    the one question every part of this page asks: one signer or two. `signsForMinor` is the
    minor's name whenever a parent signs, alone or beside them: the parent's box speaks of them.
  */
  const minorSigns = signingText ? asksForMinorSignature(signingText.body) : false;
  /*
    What the refused press had typed, brought back sealed by the action (§314) and read only for
    the refusals that keep it, a name's or a document's (§330) — a stale draft never fills a form
    it was not kept for.

    Read, not consumed: a Server Component cannot delete a cookie, exactly as for the registration
    form's draft (§142). It lives its ten minutes on the token's own path, and a signature that
    succeeds clears it (`signDeclarationAction`); whoever can open this path holds the link that
    signs anyway, so an island whose only job is deleting it would not earn its JavaScript.
  */
  const draft = nameRefused || documentRefused || acceptRefused || answersRefusal !== null ? await readFormDraft() : null;
  /*
    «Completează-ți datele» (§905): the answers the public form requires of this person that the registration does
    not hold — a staff entry, a line of the internal list moved onto the official one. Asked first, above the
    signature, with the form's own boxes, and saved with it in one transaction; the signature is refused while any
    is missing. A complete registration reads nothing more and draws nothing more.
  */
  /*
    «Verifică-ți numele complet» (§907): the name of a staff row — the club typed it — drawn in the form's two name
    boxes above the signature for the person to check and correct, while no declaration is signed; saved with the
    answers and the signature in the one press, the signature checked against the name it leaves.
  */
  const staffRow = formBelow && registration?.source === "STAFF";
  // The event's row only when something may be asked: an answer whatever the event, a T-shirt size never given, a name the club typed.
  const mayOwe = formBelow && registration ? staffRow || registration.tshirtSize === null || missingAnswers({}, registration).length > 0 : false;
  const formEvent = mayOwe && registration ? await findEventForRegistrationById(db, registration.eventId) : undefined;
  const owed = formEvent && registration ? missingAnswers(formEvent, registration) : [];
  // Signed before (a declaration on paper, an older acceptance): the boxes the write will judge by (`answers.ts#GUARDIAN_SIGNED`).
  const signedBefore = (owed.length > 0 || staffRow) && registration ? await declarationSignedFor(db, registration.id) : false;
  const nameCheck = Boolean(formEvent && registration && asksNameCheck(registration, signedBefore));
  const answersAsked = answersToAsk(owed, signedBefore, nameCheck);
  const asksAnswers = owed.length > 0 || nameCheck;
  /*
    Who signs follows the answers (§108, §314): a minor's birth date typed above brings a parent or guardian, who
    signs as the declarant. After a refused press the kept answers say who, through the planner the press runs
    (`registrationAfterCompletion`), so the boxes below, the text's declarant and the server's check are one person.
    Before anything is typed, while the birth date or the guardian is still asked, nobody can know it yet: the
    signature then names no person to match while typing (`signerOpen`), says whose name it takes in either case,
    and the server checks it against the row the answers leave. A name corrected above (§907) is read the same way —
    the box follows the name boxes as they are typed, too (`SignatureField#nameFrom`).
  */
  const afterPress =
    asksAnswers && registration && formEvent
      ? registrationAfterCompletion(registration, draftAnswers(draft, locale), completionContext(formEvent, now, signedBefore, "DECLARATION"))
      : null;
  const signer = afterPress ?? registration;
  const signerOpen = afterPress === null && (answersAsked.guardianIfMinor || answersAsked.fields.includes("guardianName"));
  const expected = signer ? expectedSignatures(signer, { minorSigns }) : null;
  const expectedName = expected?.typedName ?? null;
  const minorName = expected?.minorTypedName ?? null;
  const signsForMinor = signer?.guardianName ? signer.registeredName : null;
  // The declarant is a guardian the boxes above brought, not one the row holds: still the person's to correct there.
  const guardianTypedAbove = signsForMinor !== null && !registration?.guardianName;
  // The name boxes above, while the person checks the name the club typed (§907): the signature follows them as typed.
  const nameFrom = nameCheck ? { firstName: answerBoxId("firstName"), lastName: answerBoxId("lastName") } : undefined;
  const contactHref = getPathname({ locale, href: "/contact" });
  /*
    Where a parent whose own name was mistyped goes (§314, found in review): "Înscrierile mele",
    to cancel and register again. The club's «Modifică datele» (§645) corrects the names and, only
    while no declaration is signed, the guardian (`answers.ts#GUARDIAN_SIGNED`) — a correction that
    waits on somebody at the club — so the minor's sentence still sends the parent to the path that
    needs nobody, and promises no correction.
  */
  const myRegistrationsHref = getPathname({ locale, href: "/registrations/mine" });
  // "Reply to the email" only where a reply reaches somebody (the emails' own footer, §96).
  // The Reply-To in force (§442): the mailbox, the club's Gmail, or both.
  const canReply = (await cachedShownContactAddresses()).length > 0;
  const completeLink = (chunks: ReactNode) => <MuiLink href={`#${COMPLETE_ANSWERS_ID}`}>{chunks}</MuiLink>;
  const draftKind = (value: string | undefined) => ID_DOCUMENT_TYPES.find((kind) => kind === value) ?? "ID_CARD";
  const documentKinds = ID_DOCUMENT_TYPES.map((kind) => ({ kind, label: t(`declare.idDocumentTypes.${kind}`) }));
  const contact = (chunks: ReactNode) => <MuiLink href={contactHref}>{chunks}</MuiLink>;
  const mine = (chunks: ReactNode) => <MuiLink href={myRegistrationsHref}>{chunks}</MuiLink>;
  /*
    Which boxes the server refused (§330). The URL carries the code and nothing else (§14.5), so
    the page asks again, of what the refused press typed, with the one function the service
    refused it with — the red boxes and the refusal cannot name different ones. Without the kept
    draft (its ten minutes are over) every box is named: the page cannot know which, and each box
    turns red only if what it holds is wrong anyway.
  */
  const everyBox: SignatureBox[] = minorName !== null ? ["minorTypedName", "typedName"] : ["typedName"];
  const judged =
    nameRefused && expected && draft
      ? mismatchedSignatures({ typedName: draft.typedName ?? "", minorTypedName: draft.minorTypedName ?? "" }, expected)
      : [];
  const refusedBoxes: SignatureBox[] = !nameRefused ? [] : judged.length > 0 ? judged : everyBox;
  // Whether the text names an identity document, so the form asks for one — or two (§95, §330):
  // of the text the server decides from, like the signers above.
  const needsDocuments = signingText ? asksForIdDocument(signingText.body) : false;
  const boxLabel = (box: SignatureBox) =>
    box === "minorTypedName" ? t("declare.minorTypedName") : minorName !== null ? t("declare.guardianTypedName") : t("declare.typedName");
  /*
    Which document boxes the server refused (§330): the ones the kept draft left empty — the draft
    keeps only what was typed. A box typed but refused (not a series and number) leaves none
    empty, and neither does a draft whose ten minutes are over; then every document box is named,
    as for the signatures.
  */
  const everyDocument: DocumentBox[] = minorName !== null ? ["minorIdDocument", "idDocument"] : ["idDocument"];
  const emptyDocuments = documentRefused && draft ? everyDocument.filter((box) => !draft[box]) : [];
  const refusedDocuments: DocumentBox[] = !documentRefused ? [] : emptyDocuments.length > 0 ? emptyDocuments : everyDocument;
  const documentLabel = (box: DocumentBox) =>
    box === "minorIdDocument" ? t("declare.minorIdDocument") : minorName !== null ? t("declare.guardianIdDocument") : t("declare.idDocument");

  return (
    <Container id="main" component="main" maxWidth="md" sx={{ py: { xs: DENSITY.pagePadY, sm: 3 } }}>
      <Typography variant="h1" gutterBottom sx={{ fontSize: "1.5rem" }}>
        {t("declare.title")}
      </Typography>

      {/* Where the registration actually is when the link is spent; the declaration step
          otherwise. Cancelled and lapsed get no stepper: there is no journey left. */}
      {journeyStep === "declare" ? (
        // «Mai jos» only where the form is below (the render's own condition, below); a spent or moved-on link points at the
        // email it came in, and a refused link with no notice has no journey to show (§614).
        formBelow ? (
          <RegistrationJourney current="declare" declaration="onThisPage" release={journeyRelease} />
        ) : notice ? (
          <RegistrationJourney current="declare" declaration="emailReceived" release={journeyRelease} />
        ) : null
      ) : (
        journeyStep && <RegistrationJourney current={journeyStep} />
      )}
      {/* A person just withdrawn from the family's wizard (§547): said on the step it lands on. */}
      {familyMode && flashSlot}

      {familyMode && !familyCurrent && passSteps && walking ? (
        /* The family's wizard with nobody left to sign (§471): who was signed, and nothing to press. */
        <FamilyDone steps={passSteps} doneHref={await familyDoneHref(walking.eventId, locale)} eventId={walking.eventId} />
      ) : blocked || !declaration || movedOnNotice ? (
        <>
          <ActionLinkNotice locale={locale} status={notice} replaced={notice ? null : replaced} />
          {familyLeft && (
            <Alert severity="info" sx={{ mt: 2 }} data-testid="family-own-links">
              {t("declare.family.ownLinksStillWork")}
            </Alert>
          )}
        </>
      ) : beingReleased ? (
        /*
          The release's deadline has come and its run has not yet reached this hold (§914): the place is no longer held, a
          press would be refused by design, so the page says so and draws no form — what the link answers once the run
          has released it, said a few minutes early.
        */
        <Alert severity="warning" role="status" sx={{ mb: 3 }} data-testid="declare-being-released">
          {eventDetails && <div>{t("declare.event", { event: eventDetails.title })}</div>}
          <div>{t("declare.deadlineReleasing", { deadline: releaseDeadline ?? "" })}</div>
        </Alert>
      ) : (
        <>
          {/*
            The press failed and the link did not (§202): the box was not ticked, or the server
            refused the form for a reason of its own. Said here, above the text, rather than by
            replacing the page with "this link is no longer valid" — which would send somebody
            whose link works to wait for an email they do not need.
          */}
          {pressFailed && (
            <Alert severity="error" sx={{ mb: 3 }}>
              {t("declare.pressFailed")}
            </Alert>
          )}
          {/*
            A family on one address (§471, over §389): the declarations as a wizard — which person
            this step is, everybody's place in the order, and, once the pass carries the wizard on,
            whose declaration was signed a moment ago. Each person's form below is the form every
            declaration has, checked against that person's own name.
          */}
          {familySteps && familyPosition && registration && (
            <Box sx={{ mb: 3 }} data-testid="family-signing">
              {lastSigned && (
                <Alert severity="success" role="status" sx={{ mb: 2 }}>
                  {lastSigned.status === "WAITLISTED"
                    ? t("declare.family.lastWaitlisted", { name: lastSigned.registeredName })
                    : t("declare.family.lastSigned", { name: lastSigned.registeredName })}
                </Alert>
              )}
              <Typography variant="h2" sx={{ fontSize: "1.125rem", mb: 1 }}>
                {t("declare.family.stepTitle", { ...familyPosition, name: registration.registeredName })}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                {t("declare.family.intro")}
              </Typography>
              <FamilySigningSteps steps={familySteps} />
            </Box>
          )}
          {/*
            Above the declaration body, because a person scrolling a wall of legal text must
            not have to reach the end of it to learn how long they have. `role="status"` marks
            it as a status rather than an alert: polite, never interrupting somebody mid-form.
          */}
          {(eventDetails || deadline) && (
            <Alert severity="info" role="status" sx={{ mb: 3 }}>
              {eventDetails && <div>{t("declare.event", { event: eventDetails.title })}</div>}
              {deadline && (
                <div>
                  {/* The release names its own deadline (§914), and the hold's only when it ends before it. */}
                  {deadlinePassed
                    ? t("declare.deadlinePassed", { deadline })
                    : deadlineAtStart
                      ? t("declare.deadlineAtStart", { deadline })
                      : releasedAtDeadline && releaseDeadline
                        ? heldBeforeRelease
                          ? t("declare.deadlineReleasedLater", { deadline, release: releaseDeadline })
                          : t("declare.deadlineReleased", { deadline: releaseDeadline })
                        : t("declare.deadline", { deadline })}
                </div>
              )}
            </Alert>
          )}
          {/*
            «Completează-ți datele» (§905), said before the declaration's text: the boxes are above the signature,
            and nobody should reach the end of a page of legal text to learn that something is still asked of them.
          */}
          {/* The name checked too (§907): the lead says so — the declaration's text below still names the club's typing. */}
          {asksAnswers && (
            <Alert severity="warning" sx={{ mb: 3 }} data-testid="complete-answers-lead">
              {owed.length === 0
                ? t.rich("complete.nameLead", { link: completeLink })
                : nameCheck
                  ? t.rich("complete.declareLeadName", { link: completeLink })
                  : t.rich("complete.declareLead", { link: completeLink })}
            </Alert>
          )}

          {/*
            The text with its blanks filled for this person and this event (§95): the name they
            registered with, the event, its date and place. The identity documents stay blanks
            until they are typed below — the form is where they are asked, the text is where they
            land when printed — except a guardian's on an adult's declaration, which is the em
            dash `{{guardian}}` reads too (§330). What is signed is the template, by id and hash.
            Its version and the day it took effect over it (§499), as the terms page says its own
            (§323) — the number the PDF, the email's copy and the registration's page repeat.
          */}
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }} data-testid="declaration-version">
            {legalCopy("inForce", {
              version: declaration.version,
              // The whole date, the month in words, no weekday (§534).
              date: formatDateInWords(declaration.effectiveAt, { locale, timeZone: CLUB_TIME_ZONE }),
            })}
          </Typography>
          <LegalDocumentBody
            body={declaration.body}
            /* The blanks, passed rather than pre-merged, so the filled-in parts render bold (§225). */
            values={{
              // The declarant the signature below is checked against (`signer`): the row's, or the one its answers bring.
              participant: signer?.registeredName,
              ...(signer ? declarantValues(signer.registeredName, signer.guardianName, locale) : {}),
              ...(signer ? identityDocumentValues(signer.guardianName, {}) : {}),
              event: eventDetails?.title,
              eventDate: eventDetails
                ? formatDay(eventDetails.startsAt, { locale, timeZone: eventDetails.timezone, style: "long", position: "inline" })
                : undefined,
              // The city while the place is to be announced (§328), as in the PDF — never the typed place.
              eventLocation: eventDetails?.locationToBeAnnounced ? CLUB_LOCALITY : eventDetails?.locationName,
              // The event's minimum age, never under fourteen (§515) — as the PDF fills it.
              minimumAge: eventDetails ? minimumAgeMergeValue(effectiveMinimumAge(eventDetails.minAge), locale) : undefined,
              // The club's deadlines and the public list's period (§377, §421) — as the PDF fills them.
              ...deadlineMergeValues(locale, await cachedDeadlines()),
              // The list-states marker, should the declaration name it (§396) — as the PDF fills it.
              ...listStatesMergeValues(locale), ...listSocialsMergeValues(locale), ...listNumbersMergeValues(locale), ...gmailFallbackMergeValues(locale), ...eventInvitationsMergeValues(locale), ...feedbackFormsMergeValues(locale), ...membersShopMergeValues(locale), ...trainingPlansMergeValues(locale), ...memberRacesMergeValues(locale), ...memberWorkoutsMergeValues(locale), ...stravaLinkMergeValues(locale), ...garminLinkMergeValues(locale), ...runnerProfileMergeValues(locale), ...membershipRequestsMergeValues(locale), ...volunteersMergeValues(locale), ...resultsMergeValues(locale), ...rsvpMergeValues(locale), ...promotionalMaterialsMergeValues(locale),
              ...newsletterMergeValues(locale),
              ...adMeasurementMergeValues(locale),
              ...siteVisitsMergeValues(locale),
            }}
          />

          {changed && (
            <Alert severity="warning" role="alert" sx={{ mb: 3 }}>
              {t("declare.changed")}
            </Alert>
          )}
          {/*
            The signature was refused on the server (§314) — reached with JavaScript off, or past
            the browser's own check. Where the redirect lands (`#declaration-errors`), right above
            the form rather than above a page of legal text, focusable and announced like the
            registration form's summary (§47): what was wrong, that nothing was recorded and the
            link still works, a link that puts focus in the box, and what to do when the
            registered name is itself the mistake.

            Which name is wanted is said once, under the box, in bold (`SignatureField`) — where
            the eye goes to retype it, and where it stays while the box is still wrong. Said here
            as well it was the same sentence twice, a screen apart (found in review).

            A minor's declaration has two boxes when the text asks the minor to sign (§330): a link
            to each one refused, and for each its own way out — the club corrects the minor's
            registered name, and nobody corrects a guardian's, so that one is cancel and register
            again, whether the parent signs beside the minor or alone.
          */}
          {nameRefused && (
            <Alert severity="error" id={DECLARATION_ERROR_SUMMARY_ID} role="alert" tabIndex={-1} sx={{ mb: 3 }}>
              <AlertTitle>{t("declare.nameRefusedTitle")}</AlertTitle>
              <Box>{t("declare.nameRefusedNothingRecorded")}</Box>
              {refusedBoxes.map((box) => (
                <Box key={box} sx={{ mt: 0.5 }}>
                  <MuiLink href={`#${box}`}>{boxLabel(box)}</MuiLink>
                </Box>
              ))}
              {/* A name checked above (§907) is the person's to correct there — never a message to the club. */}
              {refusedBoxes.includes("minorTypedName") && (
                <Box sx={{ mt: 0.5 }}>
                  {nameCheck ? t("complete.minorNameTypedAbove") : t.rich(canReply ? "declare.minorNameWrongReply" : "declare.minorNameWrong", { contact })}
                </Box>
              )}
              {refusedBoxes.includes("typedName") && (
                <Box sx={{ mt: 0.5 }}>
                  {/* A guardian typed above, not yet saved (§905): corrected in its own box, never by cancelling. */}
                  {guardianTypedAbove
                    ? t("complete.guardianTypedAbove")
                    : signsForMinor !== null
                      ? t.rich(canReply ? "declare.signatureNameWrongForMinorReply" : "declare.signatureNameWrongForMinor", { contact, mine })
                      : nameCheck
                        ? t("complete.nameTypedAbove")
                        : t.rich(canReply ? "declare.signatureNameWrongReply" : "declare.signatureNameWrong", { contact })}
                </Box>
              )}
            </Alert>
          )}
          {/*
            An identity document refused on the server (§330): the same place, the same focusable
            summary, a link to each box it names. Never both summaries at once — the URL carries
            one code — so the id they share stays unique.
          */}
          {documentRefused && (
            <Alert severity="error" id={DECLARATION_ERROR_SUMMARY_ID} role="alert" tabIndex={-1} sx={{ mb: 3 }}>
              <AlertTitle>{t("declare.documentRefusedTitle")}</AlertTitle>
              <Box>{t("declare.documentRefusedNothingRecorded", { idExample: ID_DOCUMENT_EXAMPLE })}</Box>
              {refusedDocuments.map((box) => (
                <Box key={box} sx={{ mt: 0.5 }}>
                  <MuiLink href={`#${box}`}>{documentLabel(box)}</MuiLink>
                </Box>
              ))}
            </Alert>
          )}
          {/*
            The unticked box (§616): its summary line, a link to the box. The same component says it
            before the press where a script runs (the browser's own bubble does not show on MUI's
            hidden input), so the sentence is one and the id is one.
          */}
          <UntickedBoxSummary
            boxId={DECLARATION_ACCEPT_BOX_ID}
            summaryId={`${DECLARATION_ACCEPT_BOX_ID}-summary`}
            message={t("declare.acceptSummary")}
            initial={acceptRefused}
          />
          <form action={signDeclarationAction}>
            <Stack spacing={2} sx={{ mt: 3 }}>
              <input type="hidden" name="locale" value={locale} />

              <input type="hidden" name="token" value={token} />
              {/* The family's current person (§471): signed through the pass, never through the link alone. */}
              {familyCurrent && <input type="hidden" name="registrationId" value={familyCurrent.id} />}
              {/* The version being read, so the signature is refused against any other text

                  (BR-REQ-033-02 criterion 6). */}
              <input type="hidden" name="documentId" value={declaration?.id ?? ""} />
              <input type="hidden" name="contentSha256" value={declaration?.contentSha256 ?? ""} />
              {/*
                «Completează-ți datele» (§905), first in the form: only the answers missing, with the public form's
                own boxes, saved with the signature in one transaction — a refusal of either keeps what was typed. On a
                staff row not yet signed, the name the club typed first of all, prefilled, to check (§907).
              */}
              {asksAnswers && formEvent && registration &&
                (await missingAnswersFields({
                  ...answersAsked,
                  // The name the club typed, prefilled for the person to check (§907); null on a public row.
                  checkedName: nameCheck ? { firstName: registration.firstName, lastName: registration.lastName } : null,
                  locale,
                  birthDate: {
                    ...birthDateBounds(effectiveMinimumAge(formEvent.minAge), dayIn(formEvent.startsAt, formEvent.timezone), now),
                    eventDay: dayIn(formEvent.startsAt, formEvent.timezone),
                    minAge: effectiveMinimumAge(formEvent.minAge),
                  },
                  minorOn: registration.answersWrittenAt.toISOString(),
                  invalid: answersRefusal?.invalid ?? new Set(),
                  refusal: { tooYoung: answersRefusal?.tooYoung === true, emergencySame: answersRefusal?.emergencySame === true },
                  draft,
                  // Only the name to check (§907): its own heading — nothing is missing, so nothing is «to complete».
                  heading:
                    nameCheck && owed.length === 0
                      ? familyCurrent
                        ? t("complete.nameTitleFor", { name: registration.registeredName })
                        : t("complete.nameTitle")
                      : familyCurrent
                        ? t("complete.titleFor", { name: registration.registeredName })
                        : t("complete.title"),
                  // The rule's own sentence beside the boxes, as on the manage page: a declaration signed before names its declarant.
                  refused: answersRefusal
                    ? {
                        note: t("complete.refusedNothingSigned"),
                        sentences: [
                          ...(answersRefusal.minorSigned ? [t("complete.minorSigned")] : []),
                          ...(answersRefusal.nameSigned ? [t("complete.nameSigned", { name: registration.registeredName })] : []),
                        ],
                      }
                    : null,
                }))}
              {/* The box names the liability paragraph, so its limits are accepted expressly (§418, Civil Code art. 1203). */}
              {/* The glyph leads the words, as on every box of the form's «Acorduri» (§570 round 2). */}
              <CheckboxField
                id={DECLARATION_ACCEPT_BOX_ID}
                name="accepted"
                required
                dense
                defaultChecked={draft?.accepted === "on"}
                error={acceptRefused ? t("declare.acceptInline") : undefined}
                requiredMessage={t("declare.acceptInline")}
              >
                <HistoryEduIcon aria-hidden data-testid="consent-glyph" />
                {t("declare.accept")}
              </CheckboxField>
              {/*
                BR-REQ-031-04 criterion 6: the declaration is signed against the legal name,
                not the display name, so the field says which one it wants. `autoComplete` is
                off — a phone offering a saved name here would be filled in by reflex, and this
                is the one field on the site where typing it is the act itself.
              */}
              {/* The name appears in a hand as it is typed (§86): the act of signing looks like
                  one. Presentation only — what makes it a signature is the record beneath. */}
              {/*
                The name they registered with — or the parent's, for a minor (§108) — shown in bold,
                and since §314 required: the owner, of a signature reading "Felix Sample2", "can I
                also have this validation here? So I have to type the exact name?" This reverses
                the "hint, not a validation" half of §283; the island refuses a mismatch before
                the press and `signDeclaration` refuses it regardless. Strings in, never elements
                (`AGENTS.md` §14.1).

                The identity document the text names — asked only when it does (§95): any of
                `{{idDocument}}`, `{{participantIdDocument}}`, `{{guardianIdDocument}}`.

                One signer: an adult, or a parent signing alone for a minor under a text that does
                not ask the minor to sign (§330) — the page a minor's declaration had before, with
                the parent's hint in the box (§108) and one document, the declarant's.
              */}
              {minorName === null ? (
                <>
                  {/*
                    An adult signs for themselves (§418, Civil Code art. 1309): since a family
                    registers on one address (§389), whoever holds the inbox holds this link, so the
                    page says whose signature it wants. Not for a minor — the parent signs there,
                    and the box below already says so.
                  */}
                  {/* With the name check on, the name the club typed may be corrected above: the line names nobody. */}
                  {!signerOpen && signsForMinor === null && expectedName !== null && (
                    <Typography>{nameCheck ? t("declare.signPersonallyNameAbove") : t("declare.signPersonally", { participant: expectedName })}</Typography>
                  )}
                  {needsDocuments && (
                    <IdDocumentFields
                      name="idDocument"
                      typeLabel={t("declare.idDocumentType")}
                      typeHelp={t("declare.idDocumentTypeHelp")}
                      label={documentLabel("idDocument")}
                      help={t("declare.idDocumentHelp", { idExample: ID_DOCUMENT_EXAMPLE })}
                      placeholder={t("declare.idDocumentPlaceholder", { idExample: ID_DOCUMENT_EXAMPLE })}
                      kinds={documentKinds}
                      defaultKind={draftKind(draft?.idDocumentType)}
                      defaultValue={draft?.idDocument ?? ""}
                      refused={refusedDocuments.includes("idDocument")}
                    />
                  )}
                  {/*
                    While the birth date or the guardian is still asked above (§905), whose name signs is not known
                    yet: the box matches no name while typing and says both cases; the server checks the signature
                    against the row the answers leave, and a refusal comes back with the person decided (`signer`).
                  */}
                  <SignatureField
                    id="typedName"
                    name="typedName"
                    signer={signsForMinor !== null ? "guardian" : "self"}
                    label={boxLabel("typedName")}
                    expectedName={signerOpen ? null : expectedName}
                    participantName={signsForMinor}
                    contactHref={contactHref}
                    myRegistrationsHref={myRegistrationsHref}
                    canReply={canReply}
                    defaultValue={draft?.typedName}
                    refused={nameRefused}
                    // With the name checked above (§907), whose name it is is typed there: the sentence names none.
                    help={
                      signerOpen && registration
                        ? nameCheck
                          ? t("complete.signatureOpenName")
                          : t("complete.signatureOpen", { name: registration.registeredName })
                        : undefined
                    }
                    nameFrom={nameFrom}
                  />
                </>
              ) : (
                <>
                  {/*
                    A minor's declaration, under a text that asks the minor to sign, is signed by
                    two people at one press (§330; the owner: "I wanna have the ID document of the
                    minor and the parent, and also 2 signatures!"):
                    the minor, then the parent or guardian, each with their own document and their
                    own name, each box checked against its own name. Two headed groups rather than
                    four look-alike boxes in a row, so nobody types the child's number under the
                    parent's name.
                  */}
                  <Typography>{t("declare.twoSignersIntro")}</Typography>
                  <Typography variant="h2" sx={{ fontSize: "1.125rem", pt: 1 }}>
                    {t("declare.minorSection", { name: minorName })}
                  </Typography>
                  {needsDocuments && (
                    <IdDocumentFields
                      name="minorIdDocument"
                      typeLabel={t("declare.minorIdDocumentType")}
                      typeHelp={t("declare.idDocumentTypeHelp")}
                      label={t("declare.minorIdDocument")}
                      help={t("declare.minorIdDocumentHelp", { idExample: ID_DOCUMENT_EXAMPLE })}
                      placeholder={t("declare.idDocumentPlaceholder", { idExample: ID_DOCUMENT_EXAMPLE })}
                      kinds={documentKinds}
                      defaultKind={draftKind(draft?.minorIdDocumentType)}
                      defaultValue={draft?.minorIdDocument ?? ""}
                      refused={refusedDocuments.includes("minorIdDocument")}
                    />
                  )}
                  <SignatureField
                    id="minorTypedName"
                    name="minorTypedName"
                    signer="minor"
                    label={boxLabel("minorTypedName")}
                    expectedName={minorName}
                    participantName={null}
                    contactHref={contactHref}
                    myRegistrationsHref={myRegistrationsHref}
                    canReply={canReply}
                    defaultValue={draft?.minorTypedName}
                    refused={nameRefused}
                    nameFrom={nameFrom}
                  />
                  <Typography variant="h2" sx={{ fontSize: "1.125rem", pt: 1 }}>
                    {t("declare.guardianSection", { name: expectedName ?? "" })}
                  </Typography>
                  {needsDocuments && (
                    <IdDocumentFields
                      name="idDocument"
                      typeLabel={t("declare.guardianIdDocumentType")}
                      typeHelp={t("declare.idDocumentTypeHelp")}
                      label={t("declare.guardianIdDocument")}
                      help={t("declare.idDocumentHelp", { idExample: ID_DOCUMENT_EXAMPLE })}
                      placeholder={t("declare.idDocumentPlaceholder", { idExample: ID_DOCUMENT_EXAMPLE })}
                      kinds={documentKinds}
                      defaultKind={draftKind(draft?.idDocumentType)}
                      defaultValue={draft?.idDocument ?? ""}
                      refused={refusedDocuments.includes("idDocument")}
                    />
                  )}
                  <SignatureField
                    id="typedName"
                    name="typedName"
                    signer="guardian"
                    label={boxLabel("typedName")}
                    expectedName={expectedName}
                    participantName={minorName}
                    contactHref={contactHref}
                    myRegistrationsHref={myRegistrationsHref}
                    canReply={canReply}
                    defaultValue={draft?.typedName}
                    refused={nameRefused}
                    nameFrom={nameFrom}
                  />
                </>
              )}
              {/*
                The offers and benefits (§562): optional, never pre-ticked, never required; a tick
                the notice in force does not cover is ignored and the signature goes on.
              */}
              {/* The form's box, drawn the same way: the glyph, « — opțional», the helper a caption under it (§570 round 2). */}
              {offerPromo && (
                <CheckboxField
                  name="promoConsent"
                  dense
                  defaultChecked={draft?.promoConsent === "on"}
                  optional={formCopy("optionalSuffix")}
                  help={promoShared ? `${formCopy("promo.help")} ${formCopy("promo.shared")}` : formCopy("promo.help")}
                  helpTestId="declare-promo-help"
                >
                  <CampaignIcon aria-hidden data-testid="promo-consent-glyph" />
                  {formCopy("promo.label", { club: CLUB_NAME })}
                </CheckboxField>
              )}
              {/*
                «Semnează și treci la următoarea persoană» only while another person's declaration
                follows in this sitting (§471); on the last one, and on a single declaration, just
                «Semnează» (§547; the owner: «altfel nu scrie»).
              */}
              <Button type="submit" variant="contained" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }} data-testid="declaration-sign">
                <DrawIcon aria-hidden="true" sx={glyphSx("medium")} />
                {t(signActionKey(familySteps))}
              </Button>
              {/*
                The notice, under the button that hands over the identity document (§323): what
                happens to the number is a sentence in the box above and the whole of it here.
                A tab of its own, like the form's links (§197): the page is a half-done signature.
              */}
              <Box>
                <LegalLink href="/legal/privacy" newTabLabel={formCopy("opensInNewTab")} style={{ minHeight: TAP_TARGET.minHeight }}>
                  {t("declare.privacyLink")}
                </LegalLink>
              </Box>
            </Stack>
          </form>
          {/*
            «Semnez mai târziu» (§471): its own form — a form cannot sit in another — and its own
            action, which writes no registration: the person is put off in the pass, shown as
            "later", and the page moves on. Their own emailed link still signs them.
          */}
          {familySteps && familyPosition && registration && (
            <Box component="form" action={skipFamilyDeclarationAction} sx={{ mt: 2 }} data-testid="family-signing-skip">
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="token" value={token} />
              <input type="hidden" name="registrationId" value={registration.id} />
              <Button type="submit" variant="outlined" sx={{ ...TAP_TARGET, ...WITH_GLYPH_SX }}>
                <SkipNextIcon aria-hidden="true" sx={glyphSx("medium")} />
                {t("declare.family.skipAction")}
              </Button>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                {t("declare.family.skipHelp")}
              </Typography>
            </Box>
          )}
          {/*
            «Renunț la înscrierea pentru <nume>» (§547, amending §471): a person registered by mistake
            leaves the family here, on their own step — a quiet link, never the primary button, that
            asks first naming the person (§384). The server cancels only the step's person, through the
            allocator, and the page moves on to the next person or to the end.
          */}
          {familySteps && familyPosition && registration && (
            <Box component="form" action={withdrawFamilyPersonAction} sx={{ mt: 2 }} data-testid="family-signing-withdraw">
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="token" value={token} />
              <input type="hidden" name="registrationId" value={registration.id} />
              {/* Why the person withdraws (§558), asked as at every other door; a refused press names the box here. */}
              <CancelReasonFields
                {...reasonWords.fields}
                problem={reasonProblem}
                problemText={reasonProblem ? reasonWords.problemText[reasonProblem] : undefined}
              />
              <AskFirstButton
                glyph="withdraw"
                label={t("declare.family.withdraw", { name: registration.registeredName })}
                title={t("declare.family.withdrawTitle", { name: registration.registeredName })}
                body={
                  // An event with no row in this language names none, rather than «… la  se anulează» (§553).
                  ownLocale
                    ? t("declare.family.withdrawBody", { name: registration.registeredName, event: ownLocale.title })
                    : t("declare.family.withdrawBodyNoEvent", { name: registration.registeredName })
                }
                confirmLabel={t("declare.family.withdrawConfirm")}
                cancelLabel={t("declare.family.withdrawBack")}
              />
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                {t("declare.family.withdrawHelp")}
              </Typography>
            </Box>
          )}
        </>
      )}
    </Container>
  );
}
