/**
 * Which boxes «Tradu din română» may fill, and where each one's Romanian twin is
 * (`DECISIONS.md` §464).
 *
 * **An allowlist of the club's own words, read by both halves.** The browser uses it to find the
 * English boxes of a form ("Tradu tot din română") and the Romanian box beside each; the server
 * refuses any name that is not on it, so the action cannot be pointed at anything else — a
 * participant's answer, a legal text — by a crafted request (BR-REQ-060-01). Every name here is
 * a text the club types for a page or a message:
 *
 * - an event's and a standing page's translation (`translations.en.*`): the title, the summary,
 *   the description, the rules, the programme's notes, the route description, what to bring, the
 *   discount note, the two search-engine texts, an album's description;
 * - an event's meeting place in English, a partner's description and its links' labels, a
 *   "Linkuri și fișiere" row's label, a programme row's words;
 * - the organizer's note on an update, the cancellation's reason, a message to the participants;
 * - «Echipa» (§474, §482): a card's role, its words about the person and its links' labels, and
 *   the page's introduction — one form per card, each posting the same names; since §691 also a
 *   card's sub-role line and its responsibilities, and each box under the chart (its title and its
 *   text, `bodyRoBody` / `bodyEnBody`), one form per box;
 * - «Magazin» (§697): a product's title, its description — a rich text, `descriptionRoBody` /
 *   `descriptionEnBody` — and «Cum se plătește» (`paymentEn`, plain);
 * - «Pagina principală» (§714): the hero's headline and the line under it, and the labels of its
 *   three buttons (`headlineEn`, `sublineEn`, `buttonJoinEn`, `buttonCalendarEn`, `buttonHowEn`);
 *   «Prima dată»'s heading, sentence, five steps and button (`stepsTitleEn`, `stepsLeadEn`,
 *   `step1TitleEn`…`step5BodyEn`, `stepsLinkEn`), «De ce»'s heading, four reasons, quote and its author
 *   (`whyTitleEn`, `why1TitleEn`…`why4BodyEn`, `quoteEn`, `quoteByEn`) and the strip's heading
 *   (`stripTitleEn`) — never the founding day or the runners' count, which are figures;
 * - «Întrebări frecvente» (§525): each card's question, «Categorie» and answer (`faq[<n>].…`), and
 *   the page's introduction — the whole page one form;
 * - «Despre noi» (§1065): each section card's title and text (`about[<n>].titleEn`, `about[<n>].bodyEnBody`) — the whole page
 *   one form, as the FAQ's;
 * - «Membri» (§524, §572): «Beneficiile membrilor» and the members' zone, each its own form posting
 *   `benefitsRoBody` / `benefitsEnBody` and `zoneRoBody` / `zoneEnBody`. They were missing here
 *   until §572, so «Copiază și tradu tot» above them found no English box it could fill and said
 *   «Nu e nimic de tradus» over a Romanian text already written.
 *
 * - «Cine e membru al grupului» (§789): the sentence behind the member tick's «?» (`memberDefinitionEn`, plain);
 * - An event's checkpoints (§757): a point's English name and note in the editor's «Puncte pe traseu» list (`cp[<n>].nameEn`,
 *   `cp[<n>].noteEn`) and the English name of each point the GPX's preview offers (`gp[<n>].nameEn`) — the preview's boxes are
 *   `gp[…]` so that a name belongs to one box on the page, the list's saved rows standing beside it under `cp[…]`;
 * - An event's volunteer roles (§765, §791): the «Roluri» card is one form for every role, so each role's boxes carry its key —
 *   `roles[<key>].nameEn` and the description, a rich text, `roles[<key>].descriptionRoBody` / `roles[<key>].descriptionEnBody`
 *   (`role-rows.ts`); a category's name (`nameEn`, below) is its own small form;
 *
 * - The member levels (§811, «Niveluri de membru» on «Membri»): the card is one form for every level, so each level's boxes carry
 *   its key — `tiers[<key>].nameEn` and `tiers[<key>].descriptionEn`, both plain (`member-tiers/tier-rows.ts`);
 *
 * **Deliberately not on it:** a page's address (`slug` — an address, not words); anything under
 * `/admin/legal` (counsel-reviewed, §418, and the legal editor posts other names anyway); and
 * every registration, participant and staff field. None of those has a button, and a request
 * naming one is refused whole.
 */

const TRANSLATION_FIELDS = [
  "title",
  "excerptBody",
  "body",
  "rules",
  "schedule",
  "routeDescription",
  "checklist",
  "seoTitle",
  "seoDescription",
  "discountNote",
  // The club's own weather text (§666), one short line like the discount note.
  "weatherNote",
  // The club's sentence for a shut door (§948), one short line too.
  "pausedNote",
  "description",
] as const;

/** The translation fields that hold a rich text (Tiptap JSON in a hidden box), not a plain box. */
export const RICH_TEXT_FIELDS: ReadonlySet<string> = new Set(["excerptBody", "body", "rules", "schedule", "routeDescription"]);

const ENGLISH_FIELD_PATTERNS: readonly RegExp[] = [
  new RegExp(`^translations\\.en\\.(${TRANSLATION_FIELDS.join("|")})$`),
  /^event\.locationNameEn$/,
  // «Locul, pe scurt» (migration `0181`): the English word under the English name, «Parc» → «Park».
  /^event\.locationShortEn$/,
  /^event\.coHosts\[\d{1,2}\]\.descriptionEn$/,
  /^event\.coHosts\[\d{1,2}\]\.links\[\d{1,2}\]\.labelEn$/,
  /^event\.links\[\d{1,2}\]\.labelEn$/,
  /^event\.schedule\[\d{1,3}\]\.en$/,
  /^notice\.noteEn$/,
  /^cancel\.reasonEn$/,
  /^(subject|body)En$/,
  // The club's line of an invitation to volunteer (§820), in the card's «Invitații» fold: one plain box beside its Romanian twin `messageRo`.
  /^messageEn$/,
  // «Echipa»: the role, a link row's label, the words about the person and the page's introduction.
  /^roleEn$/,
  /^links\[\d{1,2}\]\.labelEn$/,
  /^(bio|intro|description)EnBody$/,
  // «Echipa» as an organisational chart (§691): a card's sub-role line and its «Responsabilități»
  // (one per line — the lines travel as they are), and a box's title and text under the chart.
  // `titleEn` is also the shop product's title (§697).
  /^(subtitle|responsibilities)En$/,
  /^titleEn$/,
  // «Magazin» (§697): «Cum se plătește», and the plain `descriptionEn` of a product's older form; «Coduri de reducere» also posts `descriptionEn` but has no button yet.
  /^(description|payment)En$/,
  // «Pagina principală» (§714): the hero's headline and line, and its three buttons' labels.
  /^(headline|subline|buttonJoin|buttonCalendar|buttonHow)En$/,
  // …and its lower sections' boxes (`appearance/domain/home-sections-form.ts`): «Prima dată», «De ce» and the quote, the strip's heading.
  /^(stepsTitle|stepsLead|stepsLink|step[1-5](?:Title|Body)|whyTitle|why[1-4](?:Title|Body)|quote|quoteBy|stripTitle)En$/,
  /^bodyEnBody$/,
  // «Întrebări frecvente» (§525): a card's question, its category and its answer.
  /^faq\[\d{1,3}\]\.(question|category)En$/,
  /^faq\[\d{1,3}\]\.answerEnBody$/,
  // The newsletter's body, written in the editor (§550); its subject is `subjectEn` above.
  /^newsletterBodyEn$/,
  // «Membri» (§524, §572): the public page's benefits and the members' zone, one rich text each.
  /^(benefits|zone)EnBody$/,
  // «Despre noi» (§1065): a section card's title and its text, a rich text.
  /^about\[\d{1,2}\]\.(titleEn|bodyEnBody)$/,
  // «Cine e membru al grupului» (§789), on «Membri»: one plain sentence.
  /^memberDefinitionEn$/,
  // A volunteer category's name (§774), one small form per category.
  /^nameEn$/,
  // A workout's explanation (§1162), in the coaches' form.
  /^noteEn$/,
  // An event's volunteer roles (§765, §791): the card is one form for every role, each box named by its role's key.
  /^roles\[[\w-]{1,80}\]\.(nameEn|descriptionEnBody)$/,
  // The member levels (§811): the card is one form for every level, each box named by its level's key; plain words.
  /^tiers\[[\w-]{1,80}\]\.(nameEn|descriptionEn)$/,
  // An event's checkpoints (§757): the list's rows (a name and a note) and the GPX preview's rows (a name).
  /^cp\[\d{1,3}\]\.(name|note)En$/,
  /^gp\[\d{1,3}\]\.nameEn$/,
];

/** The newsletter composer's body (§550): a rich text posting as `newsletterBodyRo` / `newsletterBodyEn`. */
const NEWSLETTER_RICH_TEXT = /^newsletterBodyEn$/;

/**
 * The rich texts that spell their pair `…RoBody` / `…EnBody`: «Echipa»'s bio and introduction
 * (§474), a shop product's description (§697), a question's answer on «Întrebări frecvente» (§525), «Membri»'s two texts (§524, §572), a
 * volunteer role's description (§765, §791) and a section's text on «Despre noi» (§1065).
 */
const TEAM_RICH_TEXT = /^(?:bio|intro|description|body|benefits|zone|faq\[\d{1,3}\]\.answer|about\[\d{1,2}\]\.body|roles\[[\w-]{1,80}\]\.description)EnBody$/;

/** Whether `name` is an English box the club types words into — the whole of what may be translated. */
export function isTranslatableEnglishField(name: string): boolean {
  return ENGLISH_FIELD_PATTERNS.some((pattern) => pattern.test(name));
}

/** Whether the box holds a rich text (a Tiptap document) rather than plain words. */
export function isRichTextField(name: string): boolean {
  if (TEAM_RICH_TEXT.test(name) || NEWSLETTER_RICH_TEXT.test(name)) return true;
  const translation = /^translations\.en\.(\w+)$/.exec(name);
  return translation !== null && RICH_TEXT_FIELDS.has(translation[1] ?? "");
}

/**
 * The Romanian box's name, in the order to try: the forms spell the pair four ways —
 * `translations.ro.x` / `translations.en.x`, `…Ro` / `…En`, a programme row's `.ro` / `.en`, and
 * «Echipa»'s `…RoBody` / `…EnBody` — and the meeting place's Romanian box has no suffix at all
 * (`event.locationName`, §362).
 */
export function romanianTwinCandidates(englishName: string): string[] {
  if (englishName.startsWith("translations.en.")) return [`translations.ro.${englishName.slice("translations.en.".length)}`];
  if (englishName.endsWith("EnBody")) return [`${englishName.slice(0, -"EnBody".length)}RoBody`];
  if (englishName.endsWith(".en")) return [`${englishName.slice(0, -3)}.ro`];
  if (englishName.endsWith("En")) {
    const stem = englishName.slice(0, -2);
    return [`${stem}Ro`, stem];
  }
  return [];
}
