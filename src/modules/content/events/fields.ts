import { z } from "zod";
import { CLUB_TIME_ZONE } from "@/i18n/dates";
import { bibDesignSchema } from "@/modules/registrations/bib-design";
import { badgeDesignSchema } from "@/modules/volunteers/badges/badge-design";
import { MIN_PARTICIPANT_AGE } from "@/modules/registrations/domain/age";
import { PUBLIC_LIST_CLUBS } from "@/modules/registrations/domain/public-list-club";
import { EVENT_REMINDER_MAX_HOURS } from "@/modules/deadlines/domain/deadlines";
import { parseTypedCoordinates } from "@/modules/weather/domain/place";
import { isFacebookLink, isStravaLink } from "@/modules/events/domain/event-type";
import { EMPTY_DOC, type ImageCrop, parseRichText } from "@/modules/content/rich-text/domain/schema";
import { readTeamPhotoCrop } from "@/modules/content/team/photo-crop";
import { DEFAULT_DIFFICULTY_STEP, DIFFICULTY_BANDS, DIFFICULTY_STEPS, type DifficultyStep } from "@/modules/events/domain/difficulty";
import { EVENT_SURFACES, EVENT_TYPES } from "@/modules/events/domain/event-type";
import {
  type CoHost,
  DEFAULT_CO_HOST_LINK_KIND,
  isCoHostLinkKind,
  isCoHostUrl,
  MAX_CO_HOST_DESCRIPTION,
  MAX_CO_HOST_LINK_LABEL,
  MAX_CO_HOST_LINK_URL,
  MAX_CO_HOST_LINKS,
  MAX_CO_HOSTS,
  normalizeCoHostDescription,
  normalizeCoHostUrl,
} from "@/modules/events/domain/co-hosts";
import { refuseOneLanguage } from "@/shared/forms/both-languages";
import { WAITLIST_CHOICES } from "./waitlist-choice";
import { EVENT_COST_TYPES, type EventCostType, MAX_DISCOUNT_NOTE, MAX_EVENT_COST_AMOUNT } from "@/modules/events/domain/cost";
import { MAX_WEATHER_NOTE, WEATHER_MODES } from "@/modules/weather/domain/mode";
import { MAX_PAUSED_NOTE } from "@/modules/registrations/domain/public-door";
import {
  DEFAULT_EVENT_LINK_KIND,
  isEventLinkKind,
  isEventLinkUrl,
  MAX_EVENT_LINK_LABEL,
  MAX_EVENT_LINK_URL,
  MAX_EVENT_LINKS,
  normalizeEventLinkUrl,
  type EventLink,
} from "@/modules/events/domain/links";
import { MAX_ROUTE_MAP_INPUT, type ParsedRouteMap, parseGarminCourse, parseStravaRoute, type RouteMap } from "@/modules/events/domain/route-maps";
import { readPostedRouteGpx, type RouteGpx } from "@/modules/events/domain/route-gpx";

/**
 * One map field of «Traseul» (§718): the paste read by its provider's parser, "" as "none", and a
 * refusal naming the field — never the pasted text kept.
 */
function routeMapField<M extends RouteMap>(parse: (input: string) => ParsedRouteMap<M>, message: string) {
  return z
    .string()
    .max(MAX_ROUTE_MAP_INPUT)
    .transform((value, ctx): M | null => {
      const parsed = parse(value);
      if (!parsed.ok) {
        ctx.addIssue({ code: "custom", message });
        return z.NEVER;
      }
      return parsed.map;
    });
}

/**
 * Exactly which fields the backoffice may write (BR-REQ-050-01 criterion 1).
 *
 * The CMS boundary is an allowlist, not a convention. Both schemas are `.strict()`, so a form
 * that posts a field nobody meant to expose — `editorial_status`, `version`, an `id` — is
 * rejected rather than silently applied. That matters more than it looks: a Server Action
 * receives whatever the browser sends, and "the form does not render that input" is not a rule
 * the server can rely on.
 *
 * One thing is deliberately absent:
 *
 *   - legal text. §11.1 puts the privacy notice, the terms and the declaration outside the
 *     CMS entirely. There is no screen for them here in any form. `declarationDocumentId`
 *     below *selects* an approved version; it cannot write a word of one.
 *
 * Capacity used to be absent too, because the database refused any value for the whole pilot
 * and a form field that always fails is worse than no field. That guard is gone
 * (`DECISIONS.md` §26), and the whole registration block is editable here now.
 */

/** Lowercase words joined by single hyphens: what a URL segment may be. */
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Empty inputs come back from a form as "", and mean "not stated" rather than "". */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === "" ? null : value))
    .nullable();

/**
 * A closed set the club may also decline to answer.
 *
 * Same shape as `optionalText`: an empty string and null both mean "not stated", and anything
 * else must be one of the listed values. Deliberately not `.catch(null)` — a value outside the
 * set did not come from the dropdown that posts this field, and turning it silently into "not
 * stated" would hide that rather than refuse it.
 */
const optionalEnum = <const T extends readonly [string, ...string[]]>(values: T) =>
  z
    .union([z.enum(values), z.literal("")])
    .nullable()
    .transform((value) => (value === "" ? null : value));

/**
 * A JSON string from `RichTextEditor`, parsed against the allowlist so a bad body is a field
 * error; empty allowed. Optional in the input for callers from before it existed.
 */
const richTextField = z
  .string()
  .max(200_000)
  .optional()
  .transform((value, ctx) => {
    if (!value || value.trim() === "") return EMPTY_DOC;
    try {
      return parseRichText(JSON.parse(value));
    } catch {
      ctx.addIssue({ code: "custom", message: "the text is not a valid document" });
      return z.NEVER;
    }
  });

export const translationFieldsSchema = z
  .object({
    slug: z.string().trim().min(1).max(120).regex(SLUG, {
      message: "a slug is lowercase words joined by hyphens",
    }),
    title: z.string().trim().min(1).max(200),
    /**
     * The plain short description. Optional in the input like `checklist` below — the create
     * form posts the rich summary and nothing else for it, and an absent key means "leave it as
     * it is" on a save and "the column's default" on an insert; the form always posts it.
     */
    excerpt: optionalText(500).optional(),
    /**
     * The short description as the editor posts it (`DECISIONS.md` §73): a small rich body,
     * pictures allowed. When present, the plain `excerpt` is derived from it on save.
     */
    excerptBody: richTextField,
    /*
      No `locationName` here any more (§362). The place's name in each language is stored on this
      row (`event_translations.location_name`, migration `0059`) but asked in the Locul box with
      the rest of the place — once per language, both required — and written by the event's own
      save (`eventFieldsSchema.locationName` / `locationNameEn`), which is the Organizer's. A text
      save posting it is refused by `.strict()`: the words' role never moves the meeting point.
    */
    /**
     * "What to bring", one line for the confirmation and the reminder (§81). Optional in the
     * input for callers from before it existed; absent means "leave it as it is".
     */
    checklist: optionalText(300).optional(),
    /**
     * The description proper, written in the rich-text editor (AGENTS.md §11.3; `DECISIONS.md`
     * §71: "all descriptions should be WYSIWYG"). The same contract as a standing page's body:
     * a JSON string from `RichTextEditor`, parsed against the allowlist here so a bad body is
     * a field error, empty allowed. Optional in the input for callers from before it existed.
     */
    body: richTextField,
    /** The rules, the same contract as the body (§96); empty allowed. */
    rules: richTextField,
    /** The programme — kit pickup, briefing, start, cut-offs (§96); empty allowed. */
    schedule: richTextField,
    /**
     * The route / training description (§387): the pit stops, the climbs, what to expect, and a
     * map as a picture in the text. The same contract as the body; empty allowed; written in the
     * "Traseul" card and shown under `#route` with the route's own links.
     */
    routeDescription: richTextField,
    // Optional in the input like `excerpt`: the form posts them, an older caller may not.
    seoTitle: optionalText(200).optional(),
    seoDescription: optionalText(320).optional(),
    /**
     * The club's discount on an external event's own fee (`DECISIONS.md` §394): shown, and
     * postable, only on an `EXTERNAL`-registration, `PAID` event — the box is hidden otherwise
     * (`RegistrationBox`), and the service clears the column when the mode or cost type stops
     * needing it, whatever this caller posted. Optional in the input like `checklist`; both
     * languages or neither (§352, `assertOptionalTextsInBothLanguages`).
     */
    discountNote: optionalText(MAX_DISCOUNT_NOTE).optional(),
    /**
     * The club's own weather text (§666), shown in place of the forecast while «Vremea» is «Text scris
     * de club». Plain text, at most 200 characters, normalised like `discountNote`; "" clears it.
     * Kept whatever the mode — switching back to the club's text finds it. Optional in the input
     * like `checklist`: absent leaves the column alone. Both languages or neither (§352).
     */
    weatherNote: optionalText(MAX_WEATHER_NOTE).optional(),
    /**
     * «Mesaj cât înscrierile pe site sunt oprite» (§948): the club's own sentence, said in place of the platform's
     * while «Înscrieri publice deschise» is unticked. Plain text, at most 200 characters, normalised like
     * `discountNote`; "" clears it. Kept whatever the tick says — the next closing finds it. Optional in the input
     * like `checklist`: absent leaves the column alone. Both languages or neither (§352).
     */
    pausedNote: optionalText(MAX_PAUSED_NOTE).optional(),
  })
  .strict();

export type TranslationFields = z.infer<typeof translationFieldsSchema>;

/**
 * A whole number as typed, empty meaning "not stated".
 *
 * Not `z.number()`, because the field arrives as a string and an empty one must mean "not
 * stated" rather than 0: a distance field left blank means the club has not stated one, and
 * coercing "" to 0 would publish a race of zero kilometres. `min` is 1 rather than 0
 * for capacity — the database refuses a non-positive capacity, and "nobody may enter" is what
 * `registration_mode = NONE` says honestly.
 */
const optionalWholeNumber = (options: { min: number; max: number }) =>
  z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .refine(
      (value) =>
        value === null ||
        (/^\d+$/.test(value) && Number(value) >= options.min && Number(value) <= options.max),
      { message: `must be a whole number between ${options.min} and ${options.max}` },
    )
    .transform((value) => (value === null ? null : Number(value)))
    // The bounds live in the refine above, where `shared/forms/constraints.ts` cannot read
    // them; said once more here, on the schema itself, so the box carries `min`, `max` and
    // `step` and the browser refuses "0 places" before the server does (§315).
    .meta({ html: { type: "number", min: options.min, max: options.max, step: 1 } });

/** The longest waiting list a box may ask for: the database's CHECK has no ceiling, the form has this one (§348). */
const MAX_WAITLIST_LENGTH = 100_000;

/**
 * The number under «Limitată la un număr de locuri» (§633): at least one person, because nought
 * under «Limitată» means the limit was taken away and is saved as «Nelimitată»
 * (`waitlist-choice.ts`). The box reads its `min` here, so the browser asks for 1 or more; the
 * row's own `waitlistCapacity` below keeps 0, which a caller that sends no choice still means as
 * "no waiting list" (§348).
 */
export const waitlistLimitSchema = optionalWholeNumber({ min: 1, max: MAX_WAITLIST_LENGTH });

/**
 * «De ce schimbi locurile? (opțional)» (§914): a line for the capacity's history, not a column of the event — read by the
 * action beside the event's fields and kept on the history row of a save that moves the places
 * (`capacity-audit.ts#placesChangeReason`, which trims it and cuts it to the same length). The box reads its ceiling here.
 */
export const placesChangeReasonSchema = z.string().trim().max(200).optional();

/** As `optionalWholeNumber`, with a default for an absent or empty value rather than null. */
const wholeNumberWithDefault = (fallback: number, options: { min: number; max: number }) =>
  optionalWholeNumber(options)
    .optional()
    .transform((value) => (value === null || value === undefined ? fallback : value));

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const optionalUuid = z
  .string()
  .trim()
  .transform((value) => (value === "" ? null : value))
  .nullable()
  .refine((value) => value === null || UUID_PATTERN.test(value), { message: "must be an identifier chosen from the list" });

/**
 * What the box for an https link carries, so the browser refuses `http://` and `www.` first (§315).
 * Case-insensitive by hand, like the server's refine (`/^https:\/\/\S+$/i`): an HTML `pattern` is
 * case-sensitive, and "HTTPS://…" must not be refused in the browser and accepted by the server —
 * the browser never refuses what the server accepts. Found by the third review.
 */
const HTTPS_BOX = { html: { type: "url", pattern: "[Hh][Tt][Tt][Pp][Ss]://.*" } } as const;

const httpsUrl = (message: string) =>
  z
    .string()
    .trim()
    .max(2000)
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .refine((value) => value === null || /^https:\/\/\S+$/i.test(value), { message })
    .meta(HTTPS_BOX);

/**
 * An IANA zone name, checked by asking the platform rather than by carrying a list.
 *
 * `Intl.DateTimeFormat` throws `RangeError` for a name it does not know, and it is the same
 * implementation `zoned-time.ts` uses to convert the wall-clock inputs below — so a name that
 * passes here is a name the conversion can honour. A free-text timezone that Node accepts and
 * the browser does not would silently shift every time on the page.
 */
const timezone = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(
    (value) => {
      try {
        new Intl.DateTimeFormat("en-CA", { timeZone: value });
        return true;
      } catch {
        return false;
      }
    },
    { message: `must be a time zone name such as ${CLUB_TIME_ZONE}` },
  );

/**
 * One programme row as the editor posts it (`DECISIONS.md` §117): a date and a 24-hour time,
 * an optional end time on the same day, the label in both languages, a place. Everything a
 * string, empty allowed here — a row left blank is dropped by the service, and a half-filled
 * one is refused there with the row's number, once the timezone is known to place it.
 */
const scheduleRowSchema = z
  .object({
    date: z.string().trim().max(10).optional().default(""),
    time: z.string().trim().max(5).optional().default(""),
    endTime: z.string().trim().max(5).optional().default(""),
    ro: z.string().trim().max(200).optional().default(""),
    en: z.string().trim().max(200).optional().default(""),
    place: z.string().trim().max(200).optional().default(""),
  })
  .strict();

export type ScheduleRowInput = z.infer<typeof scheduleRowSchema>;

/**
 * A meeting point in every language, unless the place is to be announced (§328, §362).
 *
 * On the object because it reads the switch too, and named on the empty language's box so the
 * refusal summary links to it (§47) — "Punct de întâlnire (English)". With the switch off, a blank
 * Romanian name is refused exactly as the single field used to be (`min(1)`, §36), and so is a
 * blank English one; with it on, both may be blank and whatever was typed is kept.
 *
 * `locationNameEn` absent (`undefined`) is a caller that does not edit the English name — a
 * script, a fixture from before the box — and is never a reason to refuse: only a caller that
 * *posts* the box and leaves it blank is refused, the discipline `costAmount` follows.
 */
function placeRule(
  fields: { locationName: string | null; locationNameEn?: string | null; locationToBeAnnounced: boolean },
  ctx: z.RefinementCtx,
): void {
  if (fields.locationToBeAnnounced) return;
  if (fields.locationName === null) {
    ctx.addIssue({
      code: "custom",
      path: ["locationName"],
      message: "a meeting point in Romanian is required, unless the place is to be announced later",
    });
  }
  if (fields.locationNameEn === null) {
    ctx.addIssue({
      code: "custom",
      path: ["locationNameEn"],
      message: "a meeting point in English is required, unless the place is to be announced later",
    });
  }
}

/** «Locul, pe scurt»'s ceiling: a word or two («Parcul Tractorul» is 16), never a sentence. */
export const LOCATION_SHORT_MAX = 30;

/**
 * «Locul, pe scurt» in both languages or neither (§352): one box written and the other blank is
 * refused on the blank one, so the summary links to the language still owed. A caller that posts
 * neither box is not editing it and is never refused; one that posts one box alone is held to the
 * rule like any pair, because a short place in one language alone would draw a Romanian word on the
 * English picture — the thing §352 exists to prevent. Not while the place is to be announced, as
 * `placeRule` above: the two boxes are hidden with the names then, and the public read withholds
 * the word with the rest of the place; clearing the tick posts both boxes again, checked as they stand.
 */
function shortPlaceRule(
  fields: { locationShort?: string | null; locationShortEn?: string | null; locationToBeAnnounced: boolean },
  ctx: z.RefinementCtx,
): void {
  if (fields.locationToBeAnnounced) return;
  if (fields.locationShort === undefined && fields.locationShortEn === undefined) return;
  refuseOneLanguage(ctx, { ro: fields.locationShort, en: fields.locationShortEn }, { ro: ["locationShort"], en: ["locationShortEn"] }, "the short place");
}

/**
 * «Copertă» (the facelift's phase 2, §709): the picture's id must be a stored picture's — a UUID here,
 * a row of the store in `service.ts` — and its crop four fractions of it (§541). Named on the
 * picture's box, like the shop's size guide (§705). Absent (`undefined`) is a caller that does not
 * edit the cover, and an empty id is "no cover"; neither is refused.
 */
function coverRule(fields: { coverAssetId?: string; coverCrop?: unknown }, ctx: z.RefinementCtx): void {
  if (fields.coverAssetId === undefined || fields.coverAssetId === "") return;
  if (!UUID_PATTERN.test(fields.coverAssetId)) {
    ctx.addIssue({ code: "custom", path: ["coverAssetId"], message: "the cover: choose a picture" });
  } else if (readTeamPhotoCrop(fields.coverCrop) === "invalid") {
    ctx.addIssue({ code: "custom", path: ["coverAssetId"], message: "the cover: not a crop of the picture" });
  }
}

/**
 * The cover's two columns as a save writes them (§709), or `undefined` for a caller that did not
 * post the picture's box — the partners' discipline (§169): a form without the box, a script, a
 * fixture never takes a cover off by not mentioning it. An empty id clears both; a crop is kept only
 * with its picture, and a crop of the whole picture is no crop (`meaningfulCrop`, inside
 * `readTeamPhotoCrop`). Read after `coverRule` has refused anything malformed.
 */
export function postedCover(fields: { coverAssetId?: string; coverCrop?: unknown }): { coverMediaAssetId: string | null; coverCrop: ImageCrop | null } | undefined {
  if (fields.coverAssetId === undefined) return undefined;
  if (fields.coverAssetId === "") return { coverMediaAssetId: null, coverCrop: null };
  const crop = readTeamPhotoCrop(fields.coverCrop);
  return { coverMediaAssetId: fields.coverAssetId.toLowerCase(), coverCrop: crop === "invalid" ? null : crop };
}

/**
 * What each cost kind needs, and only that (`DECISIONS.md` §343): a paid event has to say how
 * much, a donation has to say where. Named on the box the kind actually requires, so the
 * refusal summary links the right one (§315) — the same shape as `placeRule` above. Absent
 * (`undefined`) means this caller is not editing the cost fields at all, the discipline `links`
 * and `bibDesign` follow, and is never a reason to refuse: only a caller that *is* editing them
 * and left the required one blank is refused.
 */
function costRule(
  fields: { costType?: EventCostType | null; costAmount?: string | null; costUrl?: string | null },
  ctx: z.RefinementCtx,
): void {
  if (fields.costType === "PAID" && fields.costAmount !== undefined && !fields.costAmount) {
    ctx.addIssue({ code: "custom", path: ["costAmount"], message: "a paid event must say how much" });
  }
  if (fields.costType === "DONATION" && fields.costUrl !== undefined && !fields.costUrl) {
    ctx.addIssue({ code: "custom", path: ["costUrl"], message: "a donation needs the link where it is made, starting with https://" });
  }
}

/**
 * «Numerele listei ascunse încep de la» (§647): the hidden list's own series may not overlap the
 * race's. The race's series runs from `bibStartNumber` for `capacity` numbers on a capped event, so a
 * start inside it is refused and one below it or past it is accepted. An uncapped event's series has
 * no end — every number from its first upward is the race's — so there the hidden list's start must
 * sit below the race's first number. The sentence, or null when the start is acceptable or the switch
 * is off (the only time the series acts).
 *
 * Not a refinement of the schema: the service judges it, with the desk's spares (§444), only on a save
 * that moves the hidden start, switches the hidden list on, or moves the race's first number or its
 * places (`service.ts#assertHiddenListNumbers`). «Trimite-i oferta» adds a place (§642) without a
 * save, and can carry the race's series up to a hidden start set just above it; a later save that
 * changes none of those then passes rather than refusing every edit of the event until the start moves.
 */
export function hiddenListBandIssue(fields: {
  hiddenListEnabled: boolean;
  hiddenListBibStart: number | null;
  bibStartNumber: number;
  capacity: number | null;
}): string | null {
  const start = fields.hiddenListBibStart;
  if (!fields.hiddenListEnabled || start === null) return null;
  const raceStart = fields.bibStartNumber;
  if (fields.capacity === null) {
    return start >= raceStart
      ? `without a limit of places, the hidden list's numbers must start below the race's first number (${raceStart})`
      : null;
  }
  const raceEnd = raceStart + fields.capacity - 1;
  return start >= raceStart && start <= raceEnd
    ? `the hidden list's numbers must start outside the race's series (${raceStart}–${raceEnd})`
    : null;
}

/**
 * One partner's link row as the editor posts it (§344): a kind from the select, the address,
 * and a label in each language — the same four boxes `eventLinkRowSchema` carries for
 * "Linkuri și fișiere" (§332), one card of them per partner rather than one list for the event.
 * Exported so the editor reads the boxes' ceilings and the address's https pattern off it
 * (§315) rather than typing them a second time.
 *
 * The two labels are both or neither (§352): a label of the club's own in one language only is
 * refused in `coHostsField`, naming the empty one — the kind's own word stands in for the pair,
 * never for half of it.
 */
export const coHostLinkRowSchema = z
  .object({
    kind: z.string().trim().max(20).optional().default(DEFAULT_CO_HOST_LINK_KIND),
    url: z.string().trim().max(MAX_CO_HOST_LINK_URL).optional().default("").meta(HTTPS_BOX),
    labelRo: z.string().trim().max(MAX_CO_HOST_LINK_LABEL).optional().default(""),
    labelEn: z.string().trim().max(MAX_CO_HOST_LINK_LABEL).optional().default(""),
  })
  .strict();

type CoHostLinkRowInput = z.infer<typeof coHostLinkRowSchema>;

/** The editor's spare link line: nothing typed. The kind alone is not an answer. */
const isBlankCoHostLinkRow = (row: CoHostLinkRowInput) => row.url === "" && row.labelRo === "" && row.labelEn === "";

/**
 * One language of what the partnership is (§352): one short paragraph — every line break and run
 * of spaces collapsed to one space **before** the ceiling is counted, so a box the browser let
 * through at `maxLength` (which counts a line break as one character) is never refused by the
 * server for the two characters the same line break posts as. Empty allowed: the pair is
 * optional, and `coHostsField` refuses it only when one side is written and the other is not.
 */
const coHostDescriptionBox = z.string().overwrite(normalizeCoHostDescription).max(MAX_CO_HOST_DESCRIPTION).optional().default("");

/**
 * One partner's card as the editor posts it (§344): a name, what the partnership is in each
 * language (§352), and its links. A row with nothing typed in any of them — the editor's spare
 * card — is dropped, like a spare link row is; a name with no links and no description is kept,
 * since a partner's page is optional (§168) and always has been. Exported so the editor reads the
 * description boxes' ceiling off it (§315).
 */
export const coHostRowSchema = z
  .object({
    name: z.string().trim().max(200).optional().default(""),
    descriptionRo: coHostDescriptionBox,
    descriptionEn: coHostDescriptionBox,
    links: z.array(coHostLinkRowSchema).max(MAX_CO_HOST_LINKS + 4).optional().default([]),
  })
  .strict();

type CoHostRowInput = z.infer<typeof coHostRowSchema>;

const isBlankCoHostRow = (row: CoHostRowInput) =>
  row.name === "" && row.descriptionRo === "" && row.descriptionEn === "" && row.links.every(isBlankCoHostLinkRow);

/**
 * The partners, as the editor posts them (§168, extended by §344 into a card of links each).
 *
 * Every refusal says which partner **and** which link, both as the editor numbered them — the
 * posted index, before the spare lines are dropped — so "Partenerul 2, linkul 3" is the second
 * card and its third link row on the screen, and the summary's link lands on that exact box
 * (`form-names.ts`). A card with a link and no name is refused rather than dropped: somebody
 * meant a partner there. A link with a label and no address is refused the same way a plain
 * event link is (§332); a kind outside the set did not come from the select and is refused,
 * never quietly turned into "other". The card's description and each link's label are both or
 * neither (§352, `refuseOneLanguage`): one language written and the other empty is refused on the
 * empty box, so "Partenerul 1 — despre parteneriat (English)" is the line that says what is owed.
 *
 * Absent means "this caller is not editing the partners" and **not** "no partners" (§169): a
 * caller from before the list existed (a script, a fixture, a test's form) posts nothing, and a
 * column nobody mentioned is a column nobody may erase. The editor always posts the cards, so
 * an empty list from it is the club having removed every partner and is written as `[]`.
 */
const coHostsField = z
  .array(coHostRowSchema)
  .max(50)
  .superRefine((rows, ctx) => {
    let filledPartners = 0;
    rows.forEach((row, index) => {
      if (isBlankCoHostRow(row)) return;
      filledPartners += 1;
      const p = index + 1;
      if (row.name === "") {
        ctx.addIssue({ code: "custom", path: [index, "name"], message: `partner ${p}: a partner needs a name` });
      }
      refuseOneLanguage(
        ctx,
        { ro: row.descriptionRo, en: row.descriptionEn },
        { ro: [index, "descriptionRo"], en: [index, "descriptionEn"] },
        `partner ${p}: the description of the partnership`,
      );
      let filledLinks = 0;
      row.links.forEach((link, linkIndex) => {
        if (isBlankCoHostLinkRow(link)) return;
        filledLinks += 1;
        const l = linkIndex + 1;
        if (!isCoHostLinkKind(link.kind)) {
          ctx.addIssue({ code: "custom", path: [index, "links", linkIndex, "kind"], message: `partner ${p}, link ${l}: the kind must be one of the list` });
        }
        refuseOneLanguage(
          ctx,
          { ro: link.labelRo, en: link.labelEn },
          { ro: [index, "links", linkIndex, "labelRo"], en: [index, "links", linkIndex, "labelEn"] },
          `partner ${p}, link ${l}: the label`,
        );
        if (link.url === "") {
          ctx.addIssue({
            code: "custom",
            path: [index, "links", linkIndex, "url"],
            message: `partner ${p}, link ${l}: a link needs its address, starting with https://`,
          });
        } else if (!isCoHostUrl(link.url)) {
          ctx.addIssue({ code: "custom", path: [index, "links", linkIndex, "url"], message: `partner ${p}, link ${l}: the address must start with https://` });
        }
      });
      if (filledLinks > MAX_CO_HOST_LINKS) {
        ctx.addIssue({ code: "custom", path: [index, "links"], message: `partner ${p}: at most ${MAX_CO_HOST_LINKS} links can be listed on one partner` });
      }
    });
    if (filledPartners > MAX_CO_HOSTS) {
      ctx.addIssue({ code: "custom", message: `at most ${MAX_CO_HOSTS} partners can be named on one event` });
    }
  })
  .transform((rows): CoHost[] =>
    rows
      .filter((row) => !isBlankCoHostRow(row))
      .map((row) => ({
        name: row.name,
        descriptionRo: row.descriptionRo === "" ? null : row.descriptionRo,
        descriptionEn: row.descriptionEn === "" ? null : row.descriptionEn,
        links: row.links
          .filter((link) => !isBlankCoHostLinkRow(link))
          .map((link) => ({
            kind: isCoHostLinkKind(link.kind) ? link.kind : DEFAULT_CO_HOST_LINK_KIND,
            url: normalizeCoHostUrl(link.url),
            labelRo: link.labelRo === "" ? null : link.labelRo,
            labelEn: link.labelEn === "" ? null : link.labelEn,
          })),
      })),
  )
  .optional();

/**
 * One link row as the editor posts it (`DECISIONS.md` §332): a kind from the select, the
 * address, and a label in each language. Every box a string, empty allowed here; the list
 * below decides what a row means. Exported so the editor reads the boxes' ceilings and the
 * address's https pattern off it (§315) rather than typing them a second time.
 */
export const eventLinkRowSchema = z
  .object({
    kind: z.string().trim().max(20).optional().default(DEFAULT_EVENT_LINK_KIND),
    url: z.string().trim().max(MAX_EVENT_LINK_URL).optional().default("").meta(HTTPS_BOX),
    labelRo: z.string().trim().max(MAX_EVENT_LINK_LABEL).optional().default(""),
    labelEn: z.string().trim().max(MAX_EVENT_LINK_LABEL).optional().default(""),
  })
  .strict();

type EventLinkRowInput = z.infer<typeof eventLinkRowSchema>;

/** The editor's spare line: nothing typed. The kind alone is not an answer — the select always posts one. */
const isBlankLinkRow = (row: EventLinkRowInput) => row.url === "" && row.labelRo === "" && row.labelEn === "";

/**
 * The links, as the editor posts them — "Linkuri și fișiere" (§332).
 *
 * Every refusal names the row **as the editor numbered it** — the posted index, before the
 * spare lines are dropped — so "link 2" is the second row on the screen and the summary's link
 * lands on its box (`form-names.ts`). A row with a label and no address is refused rather than
 * dropped: somebody meant a link there. A kind outside the set did not come from the select and
 * is refused, never quietly turned into "other". The two labels are both or neither (§352,
 * `refuseOneLanguage`): the kind's own word covers a row with no label of the club's, and a label
 * in one language only is refused on the empty box rather than shown on one page and not the other.
 *
 * Absent means "this caller is not editing the links" — the discipline of `coHosts` (§169) — so
 * a fixture or an older caller leaves the column as it was. The editor always posts the list;
 * an empty one is "no links".
 */
const eventLinksField = z
  .array(eventLinkRowSchema)
  .max(50)
  .superRefine((rows, ctx) => {
    let filled = 0;
    rows.forEach((row, index) => {
      if (isBlankLinkRow(row)) return;
      filled += 1;
      const n = index + 1;
      if (!isEventLinkKind(row.kind)) {
        ctx.addIssue({ code: "custom", path: [index, "kind"], message: `link ${n}: the kind must be one of the list` });
      }
      if (row.url === "") {
        ctx.addIssue({ code: "custom", path: [index, "url"], message: `link ${n}: a link needs its address, starting with https://` });
      } else if (!isEventLinkUrl(row.url)) {
        ctx.addIssue({ code: "custom", path: [index, "url"], message: `link ${n}: the address must start with https://` });
      }
      refuseOneLanguage(ctx, { ro: row.labelRo, en: row.labelEn }, { ro: [index, "labelRo"], en: [index, "labelEn"] }, `link ${n}: the label`);
    });
    if (filled > MAX_EVENT_LINKS) {
      ctx.addIssue({ code: "custom", message: `at most ${MAX_EVENT_LINKS} links can be listed on one event` });
    }
  })
  .transform((rows): EventLink[] =>
    rows
      .filter((row) => !isBlankLinkRow(row))
      .map((row) => ({
        kind: isEventLinkKind(row.kind) ? row.kind : DEFAULT_EVENT_LINK_KIND,
        url: normalizeEventLinkUrl(row.url),
        labelRo: row.labelRo === "" ? null : row.labelRo,
        labelEn: row.labelEn === "" ? null : row.labelEn,
      })),
  )
  .optional();

/**
 * The event-level fields, as the form sends them — every column an organizer owns.
 *
 * The times arrive as wall-clock strings from `<input type="datetime-local">` — "10:00" means
 * ten o'clock in the event's own timezone, and the timezone is itself one of these fields, so
 * the conversion happens in the service where both are known rather than here.
 *
 * `mapUrl` is the meeting point on a map, pasted by the organizer, and must be https at this
 * layer and again at the database. Neither check is redundant: this one gives the organizer a
 * message, and the constraint is what holds when a value arrives from a seed or a hand-written
 * `UPDATE`.
 */
export const eventFieldsSchema = z
  .object({
    type: z.enum(EVENT_TYPES),
    // Optional: a meetup is run on nothing, and "" from the unselected dropdown means exactly
    // that (`DECISIONS.md` §61).
    surface: optionalEnum(EVENT_SURFACES),
    eventStatus: z.enum(["SCHEDULED", "CANCELLED", "COMPLETED"]),
    /**
     * «Înlocuit de» (§1094): on a cancelled event, the event held in its place, chosen from the editor's list; "" for none.
     * Absent means this caller is not editing it (the kit's discipline, §554). Kept only while the event is cancelled
     * (`service.ts#eventColumnsFrom`).
     */
    replacedByEventId: optionalUuid.optional(),
    timezone,
    /**
     * The start, as `YYYY-MM-DDTHH:mm` — or, from the editor, the date alone, `THH:mm` for an hour
     * alone, or "" (`admin/actions.ts`). Required, and the box says so (the `html` metadata, as the
     * meeting point's does), unless it is to be announced (§545, amending §533): with «Data se anunță
     * mai târziu» both halves may be empty, with «Ora se anunță mai târziu» the hour. The refusal is
     * the service's (`start.ts#resolveStart`), the one place the switches are known after the save —
     * a caller that does not post a switch keeps the row's — and the editor drops the `required` while
     * a switch excuses the box (`StartToBeAnnounced`).
     */
    startsAtWallTime: z.string().trim().meta({ html: { required: true } }),
    /**
     * Either an end on the wall clock (the old field, still accepted) or a duration in minutes
     * (`DECISIONS.md` §71: "instead of an end date I should just have a duration"). A week is
     * the ceiling; a typo's extra digit is refused, a multi-day camp is not. The editor asks it as
     * hours and minutes and the action joins them into this one number (`duration.ts`, §433).
     */
    endsAtWallTime: z.string().trim().optional().default(""),
    durationMinutes: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value ? value : null))
      .refine((value) => value === null || (/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 7 * 24 * 60), {
        message: "a duration is a whole number of minutes, up to a week",
      })
      .transform((value) => (value === null ? null : Number(value)))
      .meta({ html: { type: "number", min: 1, max: 7 * 24 * 60, step: 1 } }),
    raceStartsAtWallTime: z.string().trim(),
    /** The programme's rows (§117), at most fifty; absent for a caller from before they existed. */
    scheduleRows: z.array(scheduleRowSchema).max(50).optional().default([]),

    /**
     * The four facts that are the same event in either language (`DECISIONS.md` §36).
     *
     * The meeting point is required, even though the column accepts null: the column has to
     * tolerate rows written before it existed, and a public event page without a meeting point
     * is missing the one fact a runner actually needs — **unless the place is to be announced**
     * (`locationToBeAnnounced` below, §328), when blank is the honest answer and whatever was
     * typed is kept without being shown.
     *
     * So the refusal is the object's (`placeRule`, at the foot of this schema), which is the one
     * place both fields are known; the box still declares itself required, through the `html`
     * metadata a rule the walker cannot see uses (`shared/forms/constraints.ts`), and the editor
     * drops that `required` while the switch is on (`PlaceToBeAnnounced`). One rule, read in both
     * places: the browser refuses a blank place exactly when the server would.
     *
     * **One name per language (§362).** This is the Romanian box of "Punct de întâlnire", and it is
     * also the event's own meeting point: the save writes it to `events.location_name` — which
     * the desk, the backoffice and every reader without a language at hand read — and to the
     * Romanian translation's `location_name`.
     */
    locationName: optionalText(200).meta({ html: { required: true } }),
    /**
     * The English box of "Punct de întâlnire" (§362): written to the English translation's
     * `location_name`, always — even when it says what the Romanian says — so the English pages
     * never borrow the Romanian words. Required like the Romanian one (`placeRule`). Optional in
     * the input: absent means "this caller is not editing the English name", and the stored one
     * is left as it is; the editor always posts it.
     */
    locationNameEn: optionalText(200).optional().meta({ html: { required: true } }),
    /**
     * «Locul, pe scurt» (migration `0181`), the Romanian and the English box right under the place's
     * name: a word or two for the month's picture (§855) — «Tâmpa», «Parc». Optional, and both
     * languages or neither (`shortPlaceRule`, §352). Absent means "this caller is not editing it":
     * a script, a fixture, an import — the stored word stays; the editor always posts both.
     */
    locationShort: optionalText(LOCATION_SHORT_MAX).optional(),
    locationShortEn: optionalText(LOCATION_SHORT_MAX).optional(),
    locationAddress: optionalText(300),
    /**
     * "Locația se anunță mai târziu" (§328): the place is not announced yet. A switch, so absent
     * — an older caller, a fixture — is "announced", like `isSpecial`: every row before it was.
     */
    locationToBeAnnounced: z.boolean().optional().default(false),
    /**
     * «Data se anunță mai târziu» (§533): the date is not announced yet. Absent means "this caller
     * is not editing it" (the §451 discipline): a form without the box must never announce a date
     * the organizer holds back, nor hold back one they announced.
     */
    dateToBeAnnounced: z.boolean().optional(),
    /** «Ora se anunță mai târziu» (§533): the day is announced, its time not yet. The same discipline. */
    timeToBeAnnounced: z.boolean().optional(),
    /**
     * Closed sets since migration `0018`, and optional because "the club has not said" is a
     * real answer — `""` from an unselected dropdown means exactly that, not a validation error.
     */
    difficulty: optionalEnum(DIFFICULTY_BANDS),
    /**
     * The step inside the band (§526) — the editor's second control, «Nivelul» (its three segments show the level, §563): 1 the
     * easiest of the band, 3 the hardest. With the band it is the event's level on the club's scale
     * of fifteen (`difficultyLevel`), which the save writes. `""`, null or absent — a caller from
     * before the steps, a fixture — is the band's middle; a step with no band is read by nobody. A
     * value outside 1 … 3 did not come from the three choices and is refused, like a band outside
     * the five.
     */
    difficultyStep: z
      .union([z.literal(""), z.coerce.number().int().min(1).max(DIFFICULTY_STEPS.length)])
      .nullable()
      .optional()
      .transform((value): DifficultyStep => (value === "" || value === null || value === undefined ? DEFAULT_DIFFICULTY_STEP : (value as DifficultyStep))),
    // §398 — optional, like `costAmount`/`costUrl` below: absent means this caller is not
    // editing the cost fields at all, not "clear it". The service defaults an *absent* value to
    // `FREE` only on create (`eventColumnsFrom`, the owner: "by default toate evenimentele sunt
    // gratuite"); a save that omits it leaves the stored value untouched, the same discipline
    // `links` and `bibDesign` follow. A caller that posts `""` (the closed box's own default,
    // or a dropdown reset to "not stated") still writes `null`, on create and on edit alike.
    costType: optionalEnum(EVENT_COST_TYPES).optional(),
    /**
     * What a paid event costs, or what a donation suggests (§343): free text, at most 60
     * characters, required by `costRule` below when `costType` is `PAID`. Optional in the input
     * — absent means this caller is not editing the cost fields, the discipline `links` and
     * `bibDesign` follow — but the editor always posts it, so a blank box while `PAID` is chosen
     * is refused there, not silently accepted.
     */
    costAmount: optionalText(MAX_EVENT_COST_AMOUNT).optional(),
    /**
     * Where a paid event is settled, or where a donation is made (§343): https, like every other
     * pasted link. Required by `costRule` below when `costType` is `DONATION`; optional on
     * `PAID`. Same absent-means-not-editing discipline as `costAmount`.
     */
    costUrl: httpsUrl("a cost link must start with https://").optional(),
    mapUrl: httpsUrl("a map link must start with https://"),
    /**
     * «Coordonate» (§416, amending §402): the meeting point as "latitude, longitude", read for the
     * weather only when the map link carries no pin of its own (`weather/domain/place.ts`). Absent
     * means this caller is not editing it — a fixture, a script, an older form — and leaves the
     * stored pair alone, the discipline `costAmount` and `links` follow; `""` clears it; anything
     * else must be two numbers in range, or the save is refused naming the box.
     */
    coordinates: z
      .string()
      .trim()
      .max(60)
      .optional()
      .transform((value, ctx) => {
        if (value === undefined) return undefined;
        const pair = parseTypedCoordinates(value);
        if (pair === undefined) {
          ctx.addIssue({ code: "custom", message: "coordinates must be a latitude and a longitude, e.g. 45.6427, 25.5887" });
          return z.NEVER;
        }
        return pair;
      }),
    // Where the run goes, as opposed to where it starts (BR-REQ-011-01 criterion 8). A link
    // and never a file: media storage is deferred (`AGENTS.md` §17).
    routeUrl: httpsUrl("a route link must start with https://"),
    /**
     * «Traseul»'s maps (§718): what the club pasted for Strava and for Garmin Connect — the route's
     * link or the service's embed code — read down to the id and the strictly-patterned values
     * (`route-maps.ts`); the pasted text is never kept. Absent means this caller is not editing the
     * maps (the partners' discipline, §169); "" is "no map of this service".
     */
    routeStrava: routeMapField(parseStravaRoute, "the Strava route: paste the route's link (strava.com/routes/…) or the embed code Strava gives").optional(),
    routeGarmin: routeMapField(parseGarminCourse, "the Garmin Connect course: paste the course's link (connect.garmin.com/…/course/…) or the embed code Garmin gives").optional(),
    /**
     * «Arată profilul traseului pe pagină» (§802, §805): whether the page draws the elevation profile from the GPX.
     * Absent means this caller is not editing it, by the kit's discipline (§554) — no save switches the chart off by
     * not mentioning it; the editor posts it with a marker, as «Informații medicale» (§557).
     */
    showRouteProfile: z.boolean().optional(),
    /**
     * «Acceptă răspunsuri „Vin!” din pagină, calendar și email» (§811): whether a turn-up event takes the answer «Vin!». Absent
     * means this caller is not editing it (the kit's discipline, §554); the editor posts it with a marker. Written off by any
     * registration mode but "Fără înscrieri" (`service.ts#hiddenByMode`).
     */
    rsvpEnabled: z.boolean().optional(),
    /**
     * «Trimite emailul „Vii?” înainte de această dată» (§823): whether the day-before question is sent for this event, under
     * «Acceptă răspunsuri „Vin!”». Absent means this caller is not editing it (the kit's discipline, §554); the editor posts it with
     * a marker. On by default on every event; it decides nothing but the question (`rsvp/ask.ts`).
     */
    rsvpAskEnabled: z.boolean().optional(),
    /**
     * «Traseul»'s GPX (§718): the editor's hidden input — the JSON the upload answered
     * (`/api/admin/route-gpx`), or "" after «Scoate». Absent means this caller is not editing it.
     * Anything that is not a GPX the upload wrote is refused; the save also asks that it be this
     * environment's (`service.ts`).
     */
    routeGpx: z
      .string()
      .max(2000)
      .optional()
      .transform((value, ctx): RouteGpx | null | undefined => {
        if (value === undefined) return undefined;
        const gpx = readPostedRouteGpx(value);
        if (gpx === undefined) {
          ctx.addIssue({ code: "custom", message: "the GPX file: upload it again" });
          return z.NEVER;
        }
        return gpx;
      }),
    // A film of the event (criterion 9): a YouTube link, or nothing. Checked for a video id
    // here so the page never meets a link it cannot embed.
    // The club's Strava group event for this occurrence (criterion 10): a Strava page, or nothing.
    stravaEventUrl: z
      .string()
      .trim()
      .max(2000)
      .optional()
      .transform((value) => (value ? value : null))
      .refine((value) => value === null || (/^https:\/\/\S+$/i.test(value) && isStravaLink(value)), {
        message: "a Strava event link must be an https page on strava.com",
      })
      .meta(HTTPS_BOX),
    // The Facebook event for this occurrence (§144): a Facebook page, or nothing.
    facebookEventUrl: z
      .string()
      .trim()
      .max(2000)
      .optional()
      .transform((value) => (value ? value : null))
      .refine((value) => value === null || (/^https:\/\/\S+$/i.test(value) && isFacebookLink(value)), {
        message: "a Facebook event link must be an https page on facebook.com",
      })
      .meta(HTTPS_BOX),
    // The organizations the event is held with, each a card of its own links (§168, §344) —
    // what `coHostsField` above decides, name and all.
    coHosts: coHostsField,
    /**
     * "Linkuri și fișiere" (§332): the GPX on Google Drive, a PDF, the album, the results — at
     * most twelve, each https, each row's labels optional — both languages or neither (§352). Not
     * part of what publication requires (§28): no label is the kind's own word in the reader's
     * language.
     */
    links: eventLinksField,
    /*
      No `videoUrl` (§481): a film is a figure in the description (§266), where migration `0092`
      moved every stored link; the column leaves the database in BR-V2.11's contract migration
      (§491, AGENTS.md §7.6); no form posts one, and `.strict()` refuses a caller that does.
    */
    // 500 km is longer than any run the club will hold and shorter than a typo's extra zero.
    distanceMeters: optionalWholeNumber({ min: 0, max: 500_000 }),
    /**
     * «Aproximativ» beside the distance (§598, the twin of `elevationGainEstimated`): the length is
     * known only roughly. Optional for a caller from before it, which means exact; never a refusal —
     * a tick with no distance is dropped at the write (`estimatedDistance`).
     */
    distanceEstimated: z.boolean().optional().default(false),
    elevationGainMeters: optionalWholeNumber({ min: 0, max: 20_000 }),
    /**
     * «Estimativ» beside the climb (§585): the number is a guess. Optional for a caller from before
     * it, which means exact; never a refusal — a tick with no number is dropped at the write
     * (`estimatedElevation`), since this schema is extended and cannot end in a transform.
     */
    elevationGainEstimated: z.boolean().optional().default(false),
    /**
     * "Eveniment de noapte" (§394, replacing §382's checkbox): the organizer's override — true
     * "Da", false "Nu", null "Automat" (after sunset, `events/domain/night.ts`). Optional for a
     * caller from before it existed, which means automatic.
     */
    nightOverride: z.boolean().nullable().optional().default(null),
    /**
     * «Vremea» (§666): the forecast, the club's own text, or none. Absent means this caller is not
     * editing it (a fixture, a script, a reader who may not change the place), so the stored choice
     * stays; a create that posts none stores the column's default, the forecast. A value outside the
     * three did not come from the editor's radios and is refused.
     */
    weatherMode: z.enum(WEATHER_MODES).optional(),
    /**
     * "Declarație opțională pe propria răspundere" (§393): the group run's self-declaration, a
     * checkbox in "Traseul". Optional for a caller from before it existed, which means none offered;
     * the service keeps it only on a group run on asphalt or trail (`groupRunDeclarationKeyFor`).
     */
    offersGroupRunDeclaration: z.boolean().optional().default(false),
    featured: z.boolean(),
    /**
     * A special edition (§168): any number of events may carry it, so there is nothing to
     * clear and no index to collide with. Optional for a caller from before it existed, which
     * means an ordinary event.
     */
    isSpecial: z.boolean().optional().default(false),
    /**
     * «Copertă» (the facelift's phase 2, §709): the stored picture's id and its crop, posted by the
     * box's picture field (`TeamPhotoField`, its stem `event.cover`) as two hidden inputs. Absent means
     * this caller is not editing the cover; an empty id clears it. Judged by `coverRule` below and
     * written through `postedCover`.
     */
    coverAssetId: z.string().trim().optional(),
    coverCrop: z.union([z.string(), z.record(z.string(), z.unknown()), z.null()]).optional(),
    /**
     * «Doar pentru membrii BVR» (§552): the event exists only for a signed-in member and the
     * backoffice. Absent means this caller is not editing it — the partners' discipline — so a
     * fixture or an older form never turns a members' event public by not mentioning it.
     */
    membersOnly: z.boolean().optional(),

    // The registration block. The database refuses the combinations this does not: capacity and
    // a declaration only on an INTERNAL event, the external fields only on an EXTERNAL one.
    registrationMode: z.enum(["NONE", "INTERNAL", "EXTERNAL"]),
    capacity: optionalWholeNumber({ min: 1, max: 100_000 }),
    /**
     * How long the waiting list may grow (§348): empty is no limit, zero is no waiting list at
     * all, and the bounds are the database's CHECK said again so the box carries `min` (§315).
     * Optional, and absent means "this caller is not editing it" — the service writes nothing
     * then, so a save from anything that does not post the box keeps the limit the organizer set.
     *
     * Since §633 the editor never posts the number alone: it posts the choice below, and the service
     * turns the two into this one value before the schema reads it (`ignoreHiddenFields`). A caller
     * that sends only the number — a script, a fixture — keeps the meaning above.
     */
    waitlistCapacity: optionalWholeNumber({ min: 0, max: MAX_WAITLIST_LENGTH }).optional(),
    /**
     * «Lista de așteptare» (§633): «Nelimitată», «Limitată la un număr de locuri» or «Fără listă de
     * așteptare» — what the length means, said in words. Read before this schema runs and folded into
     * `waitlistCapacity` (`service.ts#ignoreHiddenFields`, `waitlist-choice.ts#waitlistLengthPosted`);
     * here so a posted answer that is none of the three is refused naming the select. Absent means
     * the caller did not post the select, and the number keeps its meaning of §348.
     */
    waitlistMode: z.enum(WAITLIST_CHOICES).optional(),
    /**
     * «Kit de participare» → «Tricou» (§554): the event gives a T-shirt, so the form asks the size.
     * Absent means this caller is not editing it — the partners' discipline, as «Se deschid în
     * curând» — so a fixture or an older form never switches a shirt off by not mentioning it.
     */
    kitShirt: z.boolean().optional(),
    /**
     * «Avem tombolă» (§949): the club's internal switch for an event that draws a raffle, ticked by whoever saves the event —
     * an Administrator (§542). Optional on the wire, as `kitShirt` is: absent means "this caller is not editing it", so no save
     * switches a raffle off by not mentioning it.
     */
    hasRaffle: z.boolean().optional(),
    /**
     * The raffle's settings beside it (§984): «Cine poate participa» — the three groups —, «Cum» — `raffleSignUp`, «Cu înscriere
     * separată» — and «Înscrierile la tombolă sunt deschise». Optional on the wire by the same discipline: absent is "not editing it".
     */
    raffleRunners: z.boolean().optional(),
    raffleElites: z.boolean().optional(),
    raffleVolunteers: z.boolean().optional(),
    raffleSignUp: z.boolean().optional(),
    raffleSignUpOpen: z.boolean().optional(),
    /**
     * «Locurile din lista de așteptare se alocă automat» (§615): «Da» offers a freed or added place to
     * the head of the line at once, «Nu» leaves it to the organizer. Absent means this caller is not
     * editing it, by the kit's discipline (§554), so no save switches the offers by not mentioning them.
     */
    waitlistAutoOffer: z.boolean().optional(),
    /**
     * «Locurile libere le dau doar eu» (§906): a public entry never takes a free place — it joins the waiting
     * list, or is refused like a full race when the list has no room. Absent means this caller is not editing
     * it, by the kit's discipline (§554).
     */
    freePlacesByOfferOnly: z.boolean().optional(),
    /**
     * «Eliberează singur locurile nesemnate la termen» (§914): at the participation window's deadline the unsigned
     * declaration holds go, and nobody is given their places by itself. Absent means this caller is not editing it.
     */
    releaseUnsignedAtDeadline: z.boolean().optional(),
    /**
     * «Înscrieri publice deschise» (§906): unticked, the site's button goes and the public form is refused,
     * whatever the dates; every staff verb keeps working. Absent means this caller is not editing it.
     */
    publicRegistrationOpen: z.boolean().optional(),
    /**
     * «Anunță-mă când rămân N locuri» (§906): empty is off (null); a number is the free places at or under
     * which the Administrators are emailed — 0 only when the places are gone. Bounded like the places
     * themselves. Absent means this caller is not editing it.
     */
    placesAlertAt: optionalWholeNumber({ min: 0, max: 100_000 }).optional(),
    /**
     * «Locuri păstrate pentru club» (§914): of the places, how many the site never gives — empty is 0. At most the
     * capacity, which the service judges with the row's own number when the box is not posted (`assertPlacesKeptWithin`);
     * stored as 0 on an uncapped event. Absent means this caller is not editing it.
     */
    placesKeptForClub: optionalWholeNumber({ min: 0, max: 100_000 }).optional(),
    /**
     * «Condiții de participare» → «Informații medicale» (§557): the form asks the optional health
     * note. Absent means this caller is not editing it, by the kit's discipline (§554).
     */
    askHealthNote: z.boolean().optional(),
    /**
     * The race's own band (§173): where its numbers start, and the colour the sheet prints
     * behind them. The 5 km starts at 100 and prints green; the 10 km starts at 500 and prints
     * blue, and a volunteer sorting envelopes can tell them apart across a table.
     */
    bibStartNumber: wholeNumberWithDefault(1, { min: 1, max: 99_000 }),
    bibColour: z
      .string()
      .trim()
      .regex(/^(#[0-9a-fA-F]{6})?$/, { message: "a colour is six hex digits after a hash, such as #1a73e8" })
      .optional()
      .transform((value) => (value ? value.toLowerCase() : null)),
    /**
     * The rest of the bib's design (§249): what is printed, the number's size, where the name
     * sits, the two pictures, the cut marks.
     *
     * **Optional, and absent means "this caller is not editing the design"** — the same
     * discipline the partners' rows follow. The create form does not render the panel, and a
     * missing key there must leave an event on the platform's design rather than writing every
     * switch off.
     */
    bibDesign: bibDesignSchema.optional(),
    /**
     * The volunteer badges' look (§764), by the same discipline: absent means "this caller is not editing
     * it" — the editor never posts it (the badges' page writes it, `volunteers/badges/badges.ts`); only an
     * import of an event file does (§751).
     */
    badgeDesign: badgeDesignSchema.optional(),
    /**
     * The participation window (§104), in days before the start: when the confirmation is
     * asked and when it is owed. Absent (an older form, a test fixture) means the defaults; an
     * empty box means the default too. Zero "opens" switches the window off.
     */
    confirmationOpensDaysBefore: wholeNumberWithDefault(7, { min: 0, max: 60 }),
    confirmationDeadlineDaysBefore: wholeNumberWithDefault(2, { min: 0, max: 60 }),
    /**
     * The youngest a participant may be on the day of the event, in years (§329, amending §321:
     * "actually this min age must be set at event level!"). Absent or empty means the club's
     * fourteen, which is also the column's default. Never under fourteen (§515: "aplicația nu
     * permite un concurs cu minimumAge sub 14") — the "zero means no minimum" of §329 is refused
     * at the box; the database's CHECK still reads 0 to 99, since tightening it is a contract step,
     * and an older row under fourteen is read as fourteen (`effectiveMinimumAge`). The box carries
     * the bounds (§315).
     */
    minAge: wholeNumberWithDefault(MIN_PARTICIPANT_AGE, { min: MIN_PARTICIPANT_AGE, max: 99 }),
    /**
     * How many hours before the start this event's reminder goes (§81, §377): empty is "as usual"
     * — the club's number from "Termene", stored as null — zero is no reminder, anything else this
     * event's own, within the column's CHECK. The editor offers choices (24, 48, 72, 96, 120 hours,
     * none) beside "as usual"; any whole number in the bounds is accepted, so a value a script
     * stored is kept by a save rather than refused. Optional, and absent means "this caller is not
     * editing it": the service then writes nothing, the discipline `waitlistCapacity` follows.
     */
    reminderHoursBefore: optionalWholeNumber({ min: 0, max: EVENT_REMINDER_MAX_HOURS }).optional(),
    registrationOpensAtWallTime: z.string().trim(),
    /**
     * «Înscrierile se deschid în curând» (§451): the event is announced, the opening is not dated.
     * Optional, and absent means "this caller is not editing it" — the service then writes nothing,
     * the discipline `waitlistCapacity` follows, so no older caller opens a door held shut.
     */
    registrationOpensSoon: z.boolean().optional(),
    registrationClosesAtWallTime: z.string().trim(),
    declarationDocumentId: optionalUuid,
    /**
     * Whether the event page publishes who is coming (BR-REQ-039-01).
     *
     * In the allowlist deliberately: it is an organizer's decision about the club's own event,
     * and the alternative — a developer setting a column — is exactly what `DECISIONS.md` §28
     * removed. The service refuses `NAMES` on anything but an INTERNAL event, and so does the
     * database.
     */
    participantListVisibility: z.enum(["HIDDEN", "NAMES"]),
    /**
     * «Lista de așteptare e publică» (§628): whether the published list also shows the ticked
     * waiting-list rows, behind the privacy notice's gates as before. Optional, and absent means
     * "this caller is not editing it", the discipline `kitShirt` follows; the service stores false
     * whatever was posted unless the list itself is published on an INTERNAL event
     * (`service.ts#waitlistPublicColumn`).
     */
    waitlistPublic: z.boolean().optional(),
    /**
     * «Arată public câți așteaptă» (§634): whether the card, the page and each person waiting are
     * told how many wait. Optional, and absent means "this caller is not editing it", the discipline
     * `kitShirt` follows — so no save hides or shows the count by not mentioning it. Independent of
     * the list above: it hides a number, never a name, and is stored whatever the list says.
     */
    waitlistCountPublic: z.boolean().optional(),
    /**
     * «Lista ascunsă» (§647, amending §643): the event's switch, the hidden list's own number series
     * and «Numără și lista ascunsă», with «Arată public numărătoarea» beside them. Each optional, and
     * absent means "this caller is not editing it" (the kit's discipline, §554): the editor posts the
     * group's three with one marker and the count's tick with its own, and a form without them changes
     * none of them. Stored as posted whatever the switch says — the club's choices survive switching it
     * off and on. The group's three act only while the switch is on; «Arată public numărătoarea» on
     * every event (`hiddenListCounting`). The series' start is judged by the service against the
     * event as it stands (`service.ts#assertHiddenListNumbers`), not here.
     */
    hiddenListEnabled: z.boolean().optional(),
    hiddenListBibStart: optionalWholeNumber({ min: 1, max: 99_000 }).optional(),
    participantCountPublic: z.boolean().optional(),
    hiddenListCounted: z.boolean().optional(),
    // «Arată invitații speciali pe lista publică» (§743): the group's fourth, by the same discipline.
    hiddenListPublic: z.boolean().optional(),
    // «Clubul pe lista publică» (§753): absent leaves it as stored (a form without the box, an older client).
    publicListClub: z.enum(PUBLIC_LIST_CLUBS).optional(),
    externalProvider: optionalText(120),
    externalRegistrationUrl: httpsUrl("an external registration link must start with https://"),
  })
  .strict()
  .superRefine(placeRule)
  .superRefine(shortPlaceRule)
  .superRefine(costRule)
  .superRefine(coverRule);

export type EventFieldsInput = z.infer<typeof eventFieldsSchema>;

/**
 * What a new event needs before it exists: its own fields, and both languages.
 *
 * Both locales from the start, rather than "Romanian now, English later". Publication requires
 * a complete translation in every locale (`service.ts#assertReadyToPublish`), and an event that
 * cannot be created without one row per locale is an event whose second language is a fill-in
 * rather than an afterthought that never happens.
 *
 * Each language is the **whole** `translationFieldsSchema`, not a title-slug-excerpt pick: the
 * create form renders the editor's own language panel (the rich summary, the description, the
 * rules, the folds), so what it posts is what a save posts, and the service writes it through
 * the same function. A caller that still sends only the three (a script, an older test) parses
 * all the same — every other field is optional in the input.
 */
export const newEventSchema = eventFieldsSchema.extend({
  translations: z.object({ ro: translationFieldsSchema, en: translationFieldsSchema }),
});

export type NewEventInput = z.infer<typeof newEventSchema>;

/**
 * The fields a public page shows in every language, and therefore what "complete" means.
 *
 * Deliberately short. A missing address, difficulty, cost or SEO override is a fact the club has
 * not stated, and requiring one would push an organizer into inventing it — AGENTS.md §1.2. A
 * missing title, slug or description is a page that reads as half-translated in one of the two
 * languages, which is precisely what publishing both together is for.
 *
 * The meeting point left this list when it left the table (`DECISIONS.md` §36). It has a name
 * per language again since §362, but it is asked in the Locul box with the event's own fields and
 * excused by the event's own switch (§328), so `service.ts#missingPublicEventFields` is where
 * "is there a place in every language" is asked.
 */
export const REQUIRED_PUBLIC_TRANSLATION_FIELDS = ["title", "slug", "excerpt"] as const;

export type RequiredPublicTranslationField = (typeof REQUIRED_PUBLIC_TRANSLATION_FIELDS)[number];

export function missingPublicFields(
  translation: Partial<Record<RequiredPublicTranslationField, string | null>>,
): RequiredPublicTranslationField[] {
  return REQUIRED_PUBLIC_TRANSLATION_FIELDS.filter(
    (field) => (translation[field] ?? "").trim() === "",
  );
}
