import { z } from "zod";
import { contrastRatio, MIN_TEXT_CONTRAST } from "@/modules/appearance/domain/tint-contrast";
import { BIB_BAND_FALLBACK, bibEmergencyPhone, storedCrop, storedPicture } from "@/modules/registrations/bib-design";
import { formatPhone } from "@/modules/registrations/phone";
import { bibFooterText } from "@/modules/registrations/bib-footer";
import { fnv1a } from "@/shared/hash";
import { COLOR } from "@/theme/brand";
import {
  BADGE_CUSTOM_BOUNDS,
  BADGE_FOOTER_LOGO_SETTINGS,
  BADGE_FOOTER_LOGOS,
  BADGE_NAME_SPACE,
  BADGE_SIZE_PRESETS,
  BADGE_SIZES,
  type BadgeLayoutWords,
  DEFAULT_BADGE_FOOTER_LOGO,
  DEFAULT_BADGE_NAME_SPACE,
  isBadgeNameSpace,
} from "./badge-geometry";
import { badgeDesignValuesFromQuery } from "./badge-query";

/**
 * What a volunteer badge looks like, decided once for both renderers (§764; the owner, 2026-10-14:
 * «Și trebuie să putem face design și printa ecusoane de voluntari (similar cu BIB-urile)», then
 * «Badge-urile sunt de obicei mai mici și mai lungi și fără nume, numele îl scriem manual cu markerul»).
 *
 * The bib's machinery, taken whole (§249, §750, §755, §759): one JSON column on the event read through
 * one forgiving reader (`readBadgeDesign`, never a throw — a badge that prints plainly beats one that
 * does not print), one geometry for the pdfkit sheet and the Satori picture (`badge-geometry.ts`), the
 * header's picture through the bib's own picture rules (`storedPicture`, `storedCrop`, the crop drawn by
 * `bib-picture-frame.ts`'s rule), the club's logo as its file draws it — blue on its own white ground,
 * never recoloured — and a stamp in every picture's address (`badgePictureStamp`).
 *
 * **No name is printed, and no person's data reaches a badge.** A badge is a strip — about 90 × 35 mm,
 * or 100 × 40 mm, or the club's own size — with the header band, «VOLUNTAR», the role on its coloured
 * band, and a white area where the name is written in marker at the desk. It is printed per role, so
 * the PDF carries the club's words and the roles' names, never a volunteer.
 *
 * Pure, importing only the palette and pure modules. The sizes live in `badge-geometry.ts`, which the
 * client's preview island reads without this schema.
 */

/** The longest short title, «VOLUNTAR» word and telephone label the club may type. */
export const BADGE_TITLE_MAX = 60;
export const BADGE_LABEL_MAX = 24;
export const BADGE_PHONE_LABEL_MAX = 30;
/** §776: the free-text line under the role's band, and the label of the marker's area («Tură», «Zona»). */
export const BADGE_FREE_TEXT_MAX = 60;
export const BADGE_MARKER_LABEL_MAX = 20;

/**
 * «Un singur ecuson» or «Câte un ecuson pe rol» (§783; the owner, 2026-10-15: «aș vrea să am un singur ecuson de voluntari, fără roluri»):
 * `single` is ONE badge for everyone — «VOLUNTAR» alone on the band, in the colour the design chooses (`singleColour`), no role anywhere —
 * and `perRole` is §764's badge per role on the role's own colour. **`single` is the default**, for a design that never chose and so
 * for every design saved before the choice existed.
 */
export const BADGE_MODES = ["single", "perRole"] as const;
export type BadgeMode = (typeof BADGE_MODES)[number];
export const DEFAULT_BADGE_MODE: BadgeMode = "single";

/**
 * The header band's colour as stored: a hex triplet, lower case, that carries its words at AA — or null
 * for the club's blue. A colour no word reads on (an imported file, a column written by hand) reads as
 * null, so it never prints and a save never "changes" it without the person touching it.
 */
const hexColour = z
  .string()
  .trim()
  .regex(/^#[0-9a-f]{6}$/i)
  .transform((value) => value.toLowerCase())
  .nullable()
  .catch(null)
  .transform((value) => (value !== null && badgeColourReadable(value) ? value : null));

/** One line of the club's text, as the bib keeps its own lines (§317): what the font can draw, cut at `max`. */
const line = (max: number) =>
  z
    .string()
    .transform((value) => bibFooterText(value, max))
    .catch("");

/** A whole number within its bounds, else the fallback: millimetres, or the logo's percent of the badge's width (§969). */
const wholeWithin = (bounds: { min: number; max: number }, fallback: number) => z.number().int().min(bounds.min).max(bounds.max).catch(fallback);
/** One of the watermark's size, room and place (§969), by its own bounds and default. */
const logoSetting = (setting: { min: number; max: number; default: number }) => wholeWithin(setting, setting.default);

export const badgeDesignSchema = z
  .object({
    /** «Dimensiunea»: a preset strip, or `custom` with the two numbers below. */
    size: z.enum(BADGE_SIZES).catch("strip90"),
    customWidthMm: wholeWithin(BADGE_CUSTOM_BOUNDS.width, BADGE_SIZE_PRESETS.strip90.widthMm),
    customHeightMm: wholeWithin(BADGE_CUSTOM_BOUNDS.height, BADGE_SIZE_PRESETS.strip90.heightMm),
    /** «Un singur ecuson» or «Câte un ecuson pe rol» (§783): `single` unless the design chose otherwise — a value no one knows reads as `single` too. */
    mode: z.enum(BADGE_MODES).catch(DEFAULT_BADGE_MODE),
    /** The colour of the band of the one badge «fără rol» (`single`), as the header's colour is kept: a hex that carries its words at AA, or null for the club's orange. */
    singleColour: hexColour,
    /** The header band's colour from the bib's palette, or null for the club's blue. */
    bandColour: hexColour,
    /** A picture across the header instead of the colour, one this site stored, and its crop. */
    headerImageSrc: storedPicture,
    headerImageCrop: storedCrop,
    /** The club's logo at the band's left, on its own white ground (§664's plate). */
    showLogo: z.boolean().catch(true),
    /** The event's short title at the band's right: the club's, or the event's title. */
    showTitle: z.boolean().catch(true),
    titleRo: line(BADGE_TITLE_MAX),
    titleEn: line(BADGE_TITLE_MAX),
    /** «VOLUNTAR» / «VOLUNTEER», as the club types it; empty in both is the platform's words. */
    labelRo: line(BADGE_LABEL_MAX),
    labelEn: line(BADGE_LABEL_MAX),
    /**
     * «Spațiul pentru nume (% din înălțime)» (§972): the share of the badge's height the white writing area takes, a whole number from 43
     * to 80 — 43, the badge as it always was, unless the design chose; a design saved before the key, and a value of the wrong type or
     * out of the bounds, reads 43, never refused on read.
     */
    nameSpacePct: z.number().int().min(BADGE_NAME_SPACE.min).max(BADGE_NAME_SPACE.max).catch(DEFAULT_BADGE_NAME_SPACE),
    /** One faint line across the writing area, for the marker. */
    writingLine: z.boolean().catch(true),
    /**
     * «Logo-ul clubului jos, ca filigran» (§965): the club's lockup, large and pale at the foot of the writing area, at one of three levels
     * of visibility — `off` unless the design chose one, so every design saved before the choice, and a level no one knows, reads `off`.
     */
    footerLogo: z.enum(BADGE_FOOTER_LOGOS).catch(DEFAULT_BADGE_FOOTER_LOGO),
    /**
     * The watermark's size, room and place (§969): «Mărimea logo-ului» (whole percent of the badge's width), «Spațiu în jurul logo-ului» and
     * the two moves (whole millimetres, right and down positive) — each a whole number within its bounds (`BADGE_FOOTER_LOGO_SETTINGS`), else
     * its default, so a design saved before them, a value of the wrong type and one out of bounds all draw §965's box. Never refused here.
     */
    footerLogoSizePct: logoSetting(BADGE_FOOTER_LOGO_SETTINGS.footerLogoSizePct),
    footerLogoPaddingMm: logoSetting(BADGE_FOOTER_LOGO_SETTINGS.footerLogoPaddingMm),
    footerLogoOffsetXMm: logoSetting(BADGE_FOOTER_LOGO_SETTINGS.footerLogoOffsetXMm),
    footerLogoOffsetYMm: logoSetting(BADGE_FOOTER_LOGO_SETTINGS.footerLogoOffsetYMm),
    /** «Text liber» (§776): one line of the club's own words under the role's band, in both languages or neither. */
    showFreeText: z.boolean().catch(false),
    freeTextRo: line(BADGE_FREE_TEXT_MAX),
    freeTextEn: line(BADGE_FREE_TEXT_MAX),
    /** «Spațiu pentru marker» (§776): a second white writing area beside «Nume:», with an optional short label. */
    showMarker: z.boolean().catch(false),
    markerLabelRo: line(BADGE_MARKER_LABEL_MAX),
    markerLabelEn: line(BADGE_MARKER_LABEL_MAX),
    /** «Telefon coordonator»: the tick, the number (the bib's own check), and its label in both languages. */
    showPhone: z.boolean().catch(false),
    phone: z.string().transform(bibEmergencyPhone).catch(""),
    phoneLabelRo: line(BADGE_PHONE_LABEL_MAX),
    phoneLabelEn: line(BADGE_PHONE_LABEL_MAX),
    /** Solid marks in the page's margin at each cut, besides the dashed lines every sheet has. */
    cutMarks: z.boolean().catch(true),
  })
  .strict()
  // A crop belongs to its picture (§560): none without one.
  .transform((design) => ({ ...design, headerImageCrop: design.headerImageSrc ? design.headerImageCrop : null }));

export type BadgeDesign = z.infer<typeof badgeDesignSchema>;

export const DEFAULT_BADGE_DESIGN: BadgeDesign = {
  size: "strip90",
  customWidthMm: BADGE_SIZE_PRESETS.strip90.widthMm,
  customHeightMm: BADGE_SIZE_PRESETS.strip90.heightMm,
  mode: DEFAULT_BADGE_MODE,
  singleColour: null,
  bandColour: null,
  headerImageSrc: null,
  headerImageCrop: null,
  showLogo: true,
  showTitle: true,
  titleRo: "",
  titleEn: "",
  labelRo: "",
  labelEn: "",
  nameSpacePct: DEFAULT_BADGE_NAME_SPACE,
  writingLine: true,
  footerLogo: DEFAULT_BADGE_FOOTER_LOGO,
  footerLogoSizePct: BADGE_FOOTER_LOGO_SETTINGS.footerLogoSizePct.default,
  footerLogoPaddingMm: BADGE_FOOTER_LOGO_SETTINGS.footerLogoPaddingMm.default,
  footerLogoOffsetXMm: BADGE_FOOTER_LOGO_SETTINGS.footerLogoOffsetXMm.default,
  footerLogoOffsetYMm: BADGE_FOOTER_LOGO_SETTINGS.footerLogoOffsetYMm.default,
  showFreeText: false,
  freeTextRo: "",
  freeTextEn: "",
  showMarker: false,
  markerLabelRo: "",
  markerLabelEn: "",
  showPhone: false,
  phone: "",
  phoneLabelRo: "",
  phoneLabelEn: "",
  cutMarks: true,
};

/**
 * Whatever is stored, read as a design — never a throw (the bib's `readBibDesign`, §317): only the keys
 * this release knows, each falling back on its own, and anything that is not an object the platform's.
 */
export function readBadgeDesign(value: unknown): BadgeDesign {
  const stored: Record<string, unknown> = typeof value === "object" && value !== null && !Array.isArray(value) ? { ...value } : {};
  const known = Object.fromEntries(Object.keys(DEFAULT_BADGE_DESIGN).filter((key) => key in stored).map((key) => [key, stored[key]]));
  const parsed = badgeDesignSchema.safeParse({ ...DEFAULT_BADGE_DESIGN, ...known });
  return parsed.success ? parsed.data : DEFAULT_BADGE_DESIGN;
}

/**
 * The §776 settings a stored design holds as something they cannot be (a text that is a number, a tick that
 * is a word — a file made by hand, a later release's shape): `readBadgeDesign` leaves each out, as the
 * platform's own, and the designer says so beside its section, so the club types it again rather than
 * wonder where it went. An old design without the keys is nothing to say: absent is not unreadable.
 */
export const BADGE_DROPPABLE = {
  showFreeText: "boolean",
  freeTextRo: "string",
  freeTextEn: "string",
  showMarker: "boolean",
  markerLabelRo: "string",
  markerLabelEn: "string",
  // §783: the choice of one badge or one per role, and the colour of the one badge's band.
  mode: "string",
  singleColour: "string",
  // §965: how visible the club's logo is at the badge's foot.
  footerLogo: "string",
  // §969: the watermark's size, the space round it and its two moves.
  footerLogoSizePct: "number",
  footerLogoPaddingMm: "number",
  footerLogoOffsetXMm: "number",
  footerLogoOffsetYMm: "number",
  // §972: the space for the name, a whole number of percents.
  nameSpacePct: "number",
} as const;
export type BadgeDroppedKey = keyof typeof BADGE_DROPPABLE;

/** The settings that are one of a list: a word that is none of it is as unreadable as a value of the wrong type. */
const BADGE_CHOICES: Partial<Record<BadgeDroppedKey, readonly string[]>> = { mode: BADGE_MODES, footerLogo: BADGE_FOOTER_LOGOS };
/** The settings that are a whole number within bounds (§969): a fraction, or a number outside them, is as unreadable as a word. */
const BADGE_WHOLE_NUMBERS: Partial<Record<BadgeDroppedKey, { min: number; max: number }>> = BADGE_FOOTER_LOGO_SETTINGS;

export function badgeDesignDropped(value: unknown): BadgeDroppedKey[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return [];
  const stored = value as Record<string, unknown>;
  return (Object.keys(BADGE_DROPPABLE) as BadgeDroppedKey[]).filter((key) => {
    if (!(key in stored) || stored[key] === undefined || stored[key] === null) return false;
    // A space for the name that is no whole number from 43 to 80 (§972) reads as the default, and the designer says so too.
    if (key === "nameSpacePct") return !isBadgeNameSpace(stored[key]);
    // A mode (§783) or a logo's level (§965) no one knows is as unreadable as one of the wrong type: it reads as the default and the designer says so.
    const choices = BADGE_CHOICES[key];
    if (choices && typeof stored[key] === "string") return !choices.includes(stored[key]);
    // So is a size, space or move of the logo (§969) that is not a whole number within its bounds.
    const bounds = BADGE_WHOLE_NUMBERS[key];
    const number = stored[key];
    if (bounds && typeof number === "number") return !(Number.isInteger(number) && number >= bounds.min && number <= bounds.max);
    return typeof stored[key] !== BADGE_DROPPABLE[key];
  });
}

/** The unsaved design the preview's address carries, read as the save reads it — field by field. */
export function badgeDesignFromQuery(params: URLSearchParams): BadgeDesign {
  return readBadgeDesign(badgeDesignValuesFromQuery(params));
}

// --- Colours ---------------------------------------------------------------------------------

/** The header band when the club chose none: the club's blue, as the bib's band (§173). */
export const BADGE_BAND_FALLBACK = BIB_BAND_FALLBACK;

/**
 * A role's band when the role has no colour of its own — «Portocaliul clubului»: the kit's orange, which
 * carries the body ink at 6.2 : 1 and is never the header's blue, so the role reads apart from the band
 * above it. The badges «fără rol» wear it too, with «VOLUNTAR» alone on it.
 */
export const BADGE_ROLE_FALLBACK = COLOR.orange;

const isHex = (value: string | null | undefined): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

/** The text a band carries: white or the body ink, whichever reads better on it. */
export function badgeTextOn(colour: string): string {
  const band = isHex(colour) ? colour : BADGE_ROLE_FALLBACK;
  return contrastRatio(COLOR.surface, band) >= contrastRatio(COLOR.ink, band) ? COLOR.surface : COLOR.ink;
}

/** Whether a colour carries its text at AA (4.5 : 1): what a role's typed colour must do before it is saved. */
export function badgeColourReadable(colour: string): boolean {
  return isHex(colour) && contrastRatio(badgeTextOn(colour), colour) >= MIN_TEXT_CONTRAST;
}

/** The header band's colour: the design's own when it reads at AA (checked again, as a role's is), else the club's blue. */
export function badgeBandColour(design: Pick<BadgeDesign, "bandColour">): string {
  return isHex(design.bandColour) && badgeColourReadable(design.bandColour) ? design.bandColour.toLowerCase() : BADGE_BAND_FALLBACK;
}

/**
 * A role's band colour: its own when it is a hex that reads at AA (a stored colour is checked again, so a
 * row written by hand never prints unreadable words), else the club's orange.
 */
export function badgeRoleColour(colour: string | null | undefined): string {
  return isHex(colour) && badgeColourReadable(colour) ? colour.toLowerCase() : BADGE_ROLE_FALLBACK;
}

/**
 * The band of a badge with no role (§783). In `single` mode — the one badge for everyone — it is the design's own colour
 * (`singleColour`, checked at AA again like a role's), else the club's orange; in `perRole` mode the badges «fără rol» keep
 * §764's orange, whatever `singleColour` holds, so a design that switches back prints exactly as it did.
 */
export function badgeNoRoleColour(design: Pick<BadgeDesign, "mode" | "singleColour">): string {
  return design.mode === "single" ? badgeRoleColour(design.singleColour) : BADGE_ROLE_FALLBACK;
}

/**
 * Whether the badge keeps the telephone's row (§783): the tick, except on the one badge for everyone, which has no
 * category to take a number from (§774's default), so there «Telefon coordonator» ticked with no number typed keeps no
 * blank row — a design saved before the choice existed, ticked that way, draws without it rather than with an empty line.
 */
export function badgePhoneRow(design: Pick<BadgeDesign, "mode" | "showPhone" | "phone">): boolean {
  return design.showPhone && (design.mode === "perRole" || design.phone !== "");
}

// --- Words -----------------------------------------------------------------------------------

export type BadgeLocale = "ro" | "en";

/** The platform's words, in the badge's language, when the club typed none: from the catalogue, by the caller. */
export type BadgeDefaultWords = { label: string; name: string; phoneLabel: string };

/** What one badge prints, words only: everything the renderers need besides the design's look. */
export type BadgeWords = {
  /** The event's short title, or null when the design hides it or there is none. */
  title: string | null;
  /** «VOLUNTAR» — the club's, else the platform's. */
  label: string;
  /** «Nume:», the writing area's label. */
  name: string;
  /** «Coordonator: 07xx xxx xxx», or null while the tick is off or no valid number was typed. */
  phone: string | null;
  /** The club's free-text line in this language, or null while the tick is off or nothing is written in it (§776). */
  free: string | null;
  /** The marker area's label with its colon, or null while the tick is off or the club typed none in this language (§776). */
  markerLabel: string | null;
  /** The telephone's label in the badge's language — the club's, else the platform's — kept so a role's own number can take it (`badgePhoneLine`). */
  phoneLabel?: string;
};

/**
 * The words of the badges of one language: the club's short title in it (else the event's title), its
 * «VOLUNTAR» (else the platform's), and the coordinator's line. The two languages of a club text are
 * both or neither (§352): the save refuses one alone, so a stored pair is read as it stands.
 */
export function badgeWords(design: BadgeDesign, locale: BadgeLocale, eventTitle: string, defaults: BadgeDefaultWords): BadgeWords {
  const pick = (ro: string, en: string) => (locale === "en" ? en : ro);
  const title = design.showTitle ? pick(design.titleRo, design.titleEn) || bibFooterText(eventTitle, 120) || null : null;
  const label = pick(design.labelRo, design.labelEn) || defaults.label;
  const phoneLabel = pick(design.phoneLabelRo, design.phoneLabelEn) || defaults.phoneLabel;
  const phone = design.showPhone && design.phone ? (phoneLabel ? `${phoneLabel}: ${design.phone}` : design.phone) : null;
  const freeText = pick(design.freeTextRo, design.freeTextEn);
  const markerText = pick(design.markerLabelRo, design.markerLabelEn);
  return {
    title,
    label,
    name: defaults.name,
    phone,
    phoneLabel,
    free: design.showFreeText && freeText ? freeText : null,
    // «Nume:» has its colon and so has the label beside it, whether or not the club typed one.
    markerLabel: design.showMarker && markerText ? (markerText.endsWith(":") ? markerText : `${markerText}:`) : null,
  };
}

/**
 * The coordinator's line of one role's badge (§774; the owner, 2026-10-14: «trebuie să fie o persoană de contact pentru voluntari»):
 * the design's own number when the club typed one — the same for every role —, else, while «Telefonul coordonatorului» is ticked and
 * the design leaves the number empty, the telephone of the contact person of the role's category, with the same label; none when the
 * role sits under no category or its category has no valid number. Never anything while the tick is off.
 */
export function badgePhoneLine(design: Pick<BadgeDesign, "showPhone" | "phone">, words: Pick<BadgeWords, "phone" | "phoneLabel">, categoryPhone: string | null | undefined): string | null {
  // The design's own number, already worded with its label (`badgeWords`, null while the tick is off); else the category's.
  if (words.phone !== null) return words.phone;
  if (!design.showPhone) return null;
  // Read as a person reads it («+40 712 345 678»), as the public page does; the design's own number is printed as the club typed it.
  const number = categoryPhone ? formatPhone(bibEmergencyPhone(categoryPhone)) : "";
  if (number === "") return null;
  return words.phoneLabel ? `${words.phoneLabel}: ${number}` : number;
}

/**
 * A role's name as the band prints it — and its category's (§962), both the club's words of at most 80 characters: one line the font can
 * draw, in capitals in the badge's language (ș stays ș).
 */
export function badgeRoleText(name: string, locale: BadgeLocale): string {
  return bibFooterText(name, 80).toLocaleUpperCase(locale);
}

/** «VOLUNTAR» as printed: in capitals, in the badge's language's own casing. */
export function badgeLabelText(label: string, locale: BadgeLocale): string {
  return bibFooterText(label, BADGE_LABEL_MAX).toLocaleUpperCase(locale);
}

/**
 * The role one badge draws (§764), in the badge's language: its name, its band's colour, the telephone of its category's contact person
 * (§774, `badgePhoneLine`) and the name of its category — the volunteer's type (§962), null for a role under none. Null for a role is a
 * badge «fără rol».
 */
export type BadgeFaceRole = { name: string; colour: string | null; phone?: string | null; category?: string | null };

/**
 * The words one badge lays out (`badge-geometry.ts#badgeLayout`), from the design's words in the badge's language and the role it draws:
 * the one place the sheet (`badges-pdf.ts`) and the picture (`badge-image.tsx`, the preview route, the print panel's pictures) take them
 * from, so the two cannot disagree. The category's name rides only on a role's badge, in the role's capitals (§962); a role under none, a
 * badge «fără rol» and the one badge for everyone (§783, whose callers hand no role) carry none, and their words are what they were.
 */
export function badgeLayoutWords(design: Pick<BadgeDesign, "showPhone" | "phone">, words: BadgeWords, locale: BadgeLocale, role: BadgeFaceRole | null): BadgeLayoutWords {
  const category = role?.category ? badgeRoleText(role.category, locale) : "";
  return {
    title: words.title,
    label: badgeLabelText(words.label, locale),
    role: role ? badgeRoleText(role.name, locale) : null,
    name: words.name,
    phone: badgePhoneLine(design, words, role?.phone),
    free: words.free,
    markerLabel: words.markerLabel,
    ...(role && category !== "" ? { category } : {}),
  };
}

// --- The stamp -------------------------------------------------------------------------------

/**
 * The version of the badge's drawing: raised whenever the renderers draw the same design differently,
 * so every stamped address changes with it — the bib's `BIB_DRAWING_VERSION`, for the badge. 2 since a
 * role's badge prints its category (§962).
 * 3 since the club's logo may stand large and pale at every badge's foot, as a watermark (§965).
 * 4 since the club sets that logo's size, the space round it and where it stands (§969).
 * 5 since the space for the name may take more of the badge's height, the bands sharing what it leaves (§972).
 * 6 since the club's lockup is «V2», the header's never wider than half its band (§1098).
 */
export const BADGE_DRAWING_VERSION = 6;

/**
 * A short, stable stamp of what a badge's picture is drawn from (the bib's §748): the design, the role's
 * name and colour, the title — in the address (`v=`), so a change is a new address and the browser's
 * hour of cache never shows the old badge. A change detector, no security claim.
 */
export function badgePictureStamp(parts: unknown): string {
  return fnv1a(JSON.stringify([BADGE_DRAWING_VERSION, parts]) ?? "");
}
