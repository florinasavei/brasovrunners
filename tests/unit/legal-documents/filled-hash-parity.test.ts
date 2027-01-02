import { describe, expect, it } from "vitest";
import { LEGAL_DOCUMENT_KEYS } from "@/modules/legal-documents/domain/keys";
import { computeContentHash } from "@/modules/legal-documents/domain/content-hash";
import { templatePrefill } from "@/modules/legal-documents/templates/catalogue";
import type { ClubFacts } from "@/modules/legal-documents/templates/club-facts";

/**
 * BR-REQ-053-01 and BR-REQ-101-01 (§882): moving the club's identity into `club/club.json` changed no word of a
 * legal template. `filledHash` is what the maintenance job fingerprints a change of the templates by (§639) and
 * what «Regenerează din șabloane» compares with the text in force (§532): one byte moved here would announce
 * every template to the Administrators as newer and ask the club to approve it again.
 *
 * The values were recorded on `origin/qa` before the move, with the fixed facts below. A template edited on
 * purpose changes its hash here, and the edit says so; a hash that moves with no template edited is a leak of
 * the config into the legal text.
 */
const FACTS: ClubFacts = {
  legalName: "Asociația Exemplu",
  contactEmail: "contact@example.invalid",
  contactEmailEn: "contact@example.invalid",
  registeredAddress: "Strada Exemplu nr. 1",
  registrationNumber: "1/2020",
};

const RECORDED: Record<string, { ro: string; en: string; both: string }> = {
  // Edited on purpose (§984): the paragraph «Tombola ({{raffle}})» in section 5 and its line in section 7 — the elites named
  // «sportivii de top», as every text a participant reads names them (§917).
  // And on purpose again (§1017): one sentence in section 4's public-list paragraph — the wish to appear by name may also be told to
  // the organizers at the race-number desk, who record it (who and when kept), the person emailed at once the link to withdraw it.
  // And on purpose again (§1111): section 10's paragraph on the club's Google Ads measurement (`{{adMeasurement}}`), and the
  // section's first sentence making room for it — «Fără analiză de trafic sau urmărire», the ads asked for below.
  // And on purpose again (§1117): that paragraph's sentence on what Google receives also names a group run's declaration signed from
  // `{{adGroupRunDeclaration}}` — only the fact that one was signed.
  // And on purpose again (§1125): Microsoft Azure named beside Neon and Mailgun, true before and after the move; the backups' 14 days.
  // And on purpose again (§1126): the counting of the site's visits, without cookies — section 10's paragraph (`{{siteVisits}}`) and its
  // first words, Microsoft's entry in section 6, how long in section 7 and the right to object in section 8.
  // And on purpose again (§1127): section 6, the site's own move to Microsoft, and Warsaw beside Dublin and Frankfurt; the hosting's
  // log is kept a day, not an hour.
  // And on purpose again (§1134): section 10's paragraph on the visits names the page of the site that shows anybody some of the totals
  // (`{{siteStatistics}}`), which totals, and that the figures are for showing too.
  // And on purpose again (§1138): one paragraph more in section 10, right after the visits' own — the town a visit comes from, for which
  // the reader's address goes to Azure alone and is deleted there (`{{visitPlaces}}`); «Atât.» out of the visits' own, and the address
  // beside Microsoft in section 6.
  // And on purpose again (§1145): the club's private archive of photographs — a paragraph in section 4, its place beside Microsoft in
  // section 6, when a deleted one is gone in section 7.
  // And on purpose again (§1153): a race's ranking stays on its page by race number once the names have left with the public list
  // (`{{resultsByNumber}}`) — the sentences in section 4, its period in section 7, the right to object in section 8.
  // And on purpose (§1160): who holds the members' sign-in accounts is {{membersSignIn}} — Zitadel, or Microsoft Entra External ID
  // where the site signs its members in there — in section 12 and the processors' line; Zitadel keeps the team's.
  // And on purpose (§1162): the members' training plans ({{trainingPlans}}) — what a coach reads of who joined, a paragraph in
  // section 5 — and how long in section 7.
  // And on purpose (§1162): the members' races ({{memberRaces}}) — who sees one once it is ticked, in section 5, and how long, in section 7.
  // And on purpose (§1165): a request to become a member ({{membershipRequests}}) — a paragraph in section 12.
  // And on purpose (§1159): section 10's sentence on what Google receives also names an answer from „Vin și eu!” (`{{adRsvp}}`) — only that one was sent.
  // And on purpose (§1167): section 12's sentence on what the members' zone shows: what the notice describes, and of others only what they chose to show.
  // And on purpose (§1167): section 5's paragraphs on the training plans and the members' races name the administrator who takes the words out
  // for the copy of their data a person asks for, and the shop's names whoever runs the shop beside the organizers.
  // And on purpose (§1171): a member's own workouts ({{memberWorkouts}}) — a paragraph in section 5, and how long in section 7.
  // And on purpose (§1172): a member's own Strava account ({{stravaLink}}) — a paragraph in section 5, and how long in section 7.
  // And on purpose (§1175): a member's own watch ({{garminLink}}) — a paragraph in section 5, and how long in section 7.
  // And on purpose (§1176): a member's own page ({{runnerProfile}}) — a paragraph in section 5, and how long in section 7; the members'
  // races no longer «never on the public pages», and a workout's link to the run on Strava.
  // And on purpose (§1183): that page holds the ticked races still ahead too ({{wantedRaces}}), a goal only by its own tick, in section 5;
  // the pictures of the members' races are kept at Microsoft, in section 5 and beside its name in section 6.
  // And on purpose (§1186): section 6, every photograph of the site at Microsoft, and what Cloudflare still has of those published before.
  // And on purpose (§1189): in section 5, what a member runs on beside their workout's kind, and who sees a run of theirs on Strava.
  // And on purpose (§1195): in section 5, every sport of a member's Strava account ({{stravaSports}}), and what the coach of a plan sees of
  // the workouts a member puts in alone, once they tick it ({{ownWorkoutsSeen}}).
  // And on purpose (§1196): in section 5's paragraph on a member's own page, the workouts they did, once they tick that ({{profileWorkouts}}), and
  // a picture of their own beside their name ({{memberPicture}}).
  // And on purpose (§1199): in section 5, what a member puts under a run of theirs on Strava by their own press ({{stravaWriting}}).
  PRIVACY_NOTICE: {
    ro: "d4a7a01c6a8a9e7bd424d627a1f3a3a0bb1e64b2904cfffcf681e18c1e60a96a",
    en: "7705b84f0e9475c838357b6ccb2bec0c510c1ba2cc3279fed20f2b97e15339d0",
    both: "070a2c4d3d62326895fb0bc94a330b0b0dde6b9be41e4cce8424c6d8f2dc1dcf",
  },
  // Edited on purpose (§1060): section 1 names the president who represents the association; section 7 keeps the
  // logo out of the copyright sentence and adds the club's name, «BVR» and signs as the association's.
  TERMS: {
    ro: "1c72d26cacee1dcbbdc2994e4fdd324bd64f2a69a5c4f0f8016ea5bb074b81e4",
    en: "a2d5c107496f5e5045927d4d47a4e67b7448d7c0568e6a96b8eb83788ef4d3f5",
    both: "ed7abb9aababb187d76cda7fba70bcc1e5005d46fee36d40dfbe36f2dadc3c47",
  },
  EVENT_DECLARATION: {
    ro: "63c45e16d2b21d6ff4af207718cd2c422b5c29bdf54188cf29e9283ca58d2b09",
    en: "eb45ff2a1072827709887f8b2ca3c64456de71e7030effaa3e02f9fa3c723b71",
    both: "0cd0c0af42875113defe68396a78b2ef8182b994aa1f7ef4ba13f21de62967fb",
  },
  EVENT_DECLARATION_ROAD: {
    ro: "cc21a1eb0297fe0887e0985df701a782b6f95e1335e668447fd6922643862ebe",
    en: "4ba96fb3d75ddcb0c27a24c4fdbd85c1218e6757310cfc6deb180e7d19f8f735",
    both: "d1178d55aa8e0dd3466aea66ae58a0f05f8de220c7b5fc17798999af22583bdd",
  },
  GROUP_RUN_DECLARATION_ASPHALT: {
    ro: "6f71d38f3a9dffb859ac5771cfdc7f25ee51efda9d3c394463078177a1b8a0da",
    en: "737774a2755689bf7e4842910ba45a702626cdd891af483cdd9e254bffc87a27",
    both: "3851d129c4979010d93da1ce2cf89dcb5a7ca69cb6f5c5e514618176245c7b62",
  },
  GROUP_RUN_DECLARATION_TRAIL: {
    ro: "8d7727e89a9d831641b19dbc65f018f15dfa588a89961ae675d67820c0957507",
    en: "4fcfb3c38e39e83bc05446e0ab855625134a90642ce3c7d43e236aa5f109cb3f",
    both: "02c9bdd615f910748ed92006755906c438cd4eaee431571543c53bae3cc1448d",
  },
  VOLUNTEER_AGREEMENT: {
    ro: "cb659310d0f031ceb595fc65342e5f216bde100e257e9b841a33d07c57ae4d7e",
    en: "d9ebe8f8340ba9d30534eb64eac69f24d1253f99d8d072334e95f96c13bf8762",
    both: "b0910e76c29f7b57e8109a74b1cca7f776f4bb49648c97c0ba59c8697c1ae4aa",
  },
  // «Regulamentul tombolei» (§984): a new template, recorded as written — the elites named «sportivii de top» (§917), and the
  // event's sentence saying «are loc» / “takes place” once («Tombola se ține la evenimentul …, care are loc …»).
  RAFFLE_RULES: {
    ro: "64d7c161808ff438d9fd489da55a9ee20418adfabdbc951c714c1a1aef4d7e81",
    en: "df01842273e0a6c3947ce57204a4e6cc88daed90bc7bfb6a904b2a54556d9467",
    both: "882c63752ec8a9afbbf008a8f2e2274931ab2403c88c3b6e27a1a78a3a62a35b",
  },
  // The team's undertaking (§1006): a new template, recorded as written. Edited on purpose (§1026): the second paragraph of
  // section 10 says it is accepted at every sign-in, each acceptance recorded with the sign-in it answers — no longer «la prima
  // intrare». A draft for the club to approve; a version in force keeps its words until then.
  STAFF_DATA_AGREEMENT: {
    ro: "07120154e8d0959889a47df707fd0ec099555334c4addcaa61f53892a8c1273c",
    en: "cfa3915383d1fd6e99d41525643a2c2f8b95321e1a3dddc126a91ddc716bdff3",
    both: "d8368033c92337e4f1e6a7d4dffa71628dc72758bc8147139b569cbb8117d98b",
  },
};

describe("BR-REQ-101-01: every legal template's filled hash is the one recorded on origin/qa (§882)", () => {
  it.each(LEGAL_DOCUMENT_KEYS.map((key) => [key]))("%s", (key) => {
    const prefill = templatePrefill(key, FACTS);
    const ro = computeContentHash([{ locale: "ro", ...prefill.ro }]);
    const en = computeContentHash([{ locale: "en", ...prefill.en }]);
    const both = computeContentHash([
      { locale: "ro", ...prefill.ro },
      { locale: "en", ...prefill.en },
    ]);
    expect({ ro, en, both }).toEqual(RECORDED[key]);
  });
});
