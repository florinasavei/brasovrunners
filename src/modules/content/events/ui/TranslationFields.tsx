import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { getTranslations } from "next-intl/server";
import { textFieldConstraints } from "@/shared/forms/constraints";
import RecallField, { RecallHidden } from "@/shared/forms/recall";
import LazyRichTextEditor from "@/modules/content/rich-text/ui/LazyRichTextEditor";
import { richTextEditorLabels } from "@/modules/content/rich-text/ui/labels";
import { fromPlainText, isRichTextEmpty, readRichText } from "@/modules/content/rich-text/domain/schema";
import type { Locale } from "@/i18n/routing";
import type { PickerScope } from "@/modules/media/picker";
import { pictureStoreLabels } from "@/modules/media/ui/picture-store-labels";
import { EVENT_TYPES, type EventType, hasProgramme } from "@/modules/events/domain/event-type";
import { type TranslationFieldName, translationInputConstraints } from "../constraints";
import type { EditableTranslation } from "../repository";
import TranslateFieldButton from "@/modules/translate/ui/TranslateFieldButton";
import OnlyForType from "./OnlyForType";

/**
 * «Tradu din română» under an English box (§464): drawn for the English language only, and by the
 * button itself only where the page offers translation.
 */
function translateButton(translation: { locale: Locale }, name: string) {
  return translation.locale === "en" ? <TranslateFieldButton en={name} /> : null;
}

/**
 * The rich-text editor's control names, read once here for the four text boxes that mount it: the
 * catalogue's dotted namespace in one place rather than once per box.
 */
async function editorLabels() {
  // An event's pictures may be kept on Azure (§1142); every other text's go to Cloudflare.
  return { ...richTextEditorLabels(await getTranslations("Admin.richText")), imageStore: await pictureStoreLabels() };
}

/**
 * One language's text, split by the box of the event editor that asks for it (§350).
 *
 * The editor used to hold a language in one tab of one "Conținut" panel — the title, the place's
 * name, the summary, the description, the rules, the programme's notes, what to bring and the
 * page address, in the order somebody writes in (§260). Now every box that has per-language text
 * has its own Română | English tabs, and each piece here renders only its own fields, with the
 * same `name("…")` and the same `RecallField` as before — so `admin/actions.ts#translationInputFrom`
 * reads exactly what it always read, from whichever box posted it. A box hidden by type hides its
 * inputs; it never omits them: a language the person may edit posts every one of its fields, or
 * the save would write "" over what a hidden box held.
 *
 * The place's name is no longer one of them (§362): it is asked once per language in the Locul
 * box, beside the other language's, and saved with the event's fields — the Organizer's, not the
 * words' (`PlaceBox`, `PlaceToBeAnnounced`).
 *
 * A language the person may not edit renders no inputs at all — not the hidden ids either
 * (`TranslationHiddenFields` is not rendered for it) — so a save posts nothing for that language
 * and the server has nothing to refuse (BR-REQ-060-01): short fields as text, rich texts as
 * "completat / gol", and the box says whose words they are.
 */

/**
 * What a piece needs of a translation: the stored row, or a blank one for the create form, whose
 * `id` and `version` are then absent.
 */
export type TranslationDraft = Pick<
  EditableTranslation,
  | "locale"
  | "slug"
  | "title"
  | "excerpt"
  | "excerptJson"
  | "bodyJson"
  | "rulesJson"
  | "scheduleJson"
  | "routeDescriptionJson"
  | "checklist"
  | "locationName"
  | "locationShort"
  | "seoTitle"
  | "seoDescription"
  | "discountNote"
  | "weatherNote"
  | "pausedNote"
> &
  Partial<Pick<EditableTranslation, "id" | "version" | "eventId">>;

/** The empty language of an event being created: every field blank, no row behind it. */
export function blankTranslation(locale: Locale): TranslationDraft {
  return {
    locale,
    slug: "",
    title: "",
    excerpt: null,
    excerptJson: null,
    bodyJson: null,
    rulesJson: null,
    scheduleJson: null,
    routeDescriptionJson: null,
    checklist: null,
    locationName: null,
    locationShort: null,
    seoTitle: null,
    seoDescription: null,
    discountNote: null,
    weatherNote: null,
    pausedNote: null,
  };
}

type PieceProps = { translation: TranslationDraft; mayEdit: boolean };

/** The box's own constraints, read off `fields.ts`, as `TextField` takes them (§315). */
function box(field: TranslationFieldName) {
  return textFieldConstraints(translationInputConstraints(field));
}

const named = (translation: TranslationDraft) => (field: string) => `translations.${translation.locale}.${field}`;

/**
 * The event a stored translation belongs to, as the gallery picker's place (§485): «Din galerie»
 * in any of its texts opens on «Acest eveniment». The create form's blank rows have none.
 */
const pictureScopeOf = (translation: TranslationDraft): PickerScope | undefined =>
  translation.eventId ? { kind: "event", id: translation.eventId } : undefined;

/** A stored document's state in two words, for a reader who may not change it. */
async function documentState(value: unknown): Promise<string> {
  const t = await getTranslations("Admin");
  return isRichTextEmpty(readRichText(value)) ? t("editor.boxes.summary.empty") : t("editor.boxes.summary.filled");
}

/** One read-only line: the field's label, then its value or its state. */
function ReadOnlyLine({ label, value }: { label: string; value: string }) {
  return (
    <Typography variant="body2">
      <Typography component="span" variant="body2" color="text.secondary">
        {label}:{" "}
      </Typography>
      {value}
    </Typography>
  );
}

/** The line a read-only language ends with: whose words these are. */
async function TextsReadOnly() {
  const t = await getTranslations("Admin");
  return (
    <Typography variant="body2" color="text.secondary">
      {t("editor.boxes.textsReadOnly")}
    </Typography>
  );
}

/**
 * The row's id and the version the language was rendered from, once per editable language, at the
 * very top of the save form. A save carrying a stale version fails the whole save, both languages
 * and the event row together (BR-REQ-051-01 criterion 5). The create form has no row and posts
 * neither. After a refusal it is the version that was posted, not the one the database now holds
 * (`RecallHidden`, §315): the recalled edits were made against that one.
 */
export function TranslationHiddenFields({ translation }: { translation: TranslationDraft }) {
  const name = named(translation);
  const row =
    translation.id !== undefined && translation.version !== undefined ? { id: translation.id, version: translation.version } : null;
  return (
    <>
      {row && <input type="hidden" name={name("translationId")} value={row.id} />}
      {row && <RecallHidden name={name("expectedVersion")} value={row.version} />}
    </>
  );
}

/**
 * Box 2, "Titlu și rezumat": the title, then the summary the card, the hero and every share carry
 * (§260) — required before publication, which its fold says on its face.
 */
export async function TitleSummaryFields({ translation, mayEdit }: PieceProps) {
  const t = await getTranslations("Admin");
  const name = named(translation);
  if (!mayEdit) {
    return (
      <Stack spacing={1}>
        <ReadOnlyLine label={t("editor.fields.title")} value={translation.title || t("editor.boxes.summary.empty")} />
        <ReadOnlyLine label={t("editor.boxes.summaryLabel")} value={await documentState(translation.excerptJson ?? fromPlainText(translation.excerpt))} />
        <TextsReadOnly />
      </Stack>
    );
  }
  return (
    <Stack spacing={2}>
      <RecallField name={name("title")} label={t("editor.fields.title")} defaultValue={translation.title} {...box("title")} />
      {translateButton(translation, name("title"))}
      {/* In the same editor as everything else (§73): a sentence or two and, if the organizer
          wants one, a picture. */}
      <LazyRichTextEditor
        name={name("excerptBody")}
        label={t("editor.fields.excerpt")}
        summary={t("editor.fields.excerpt")}
        emptyHint={t("editor.excerptEmpty")}
        initialBody={translation.excerptJson ?? fromPlainText(translation.excerpt)}
        accessibleSuffix={translation.locale.toUpperCase()}
        pictureScope={pictureScopeOf(translation)}
        // Its pictures are the listing card's, in the card's 16∶9 frame (§454).
        cardPictures
        labels={await editorLabels()}
      />
      {translateButton(translation, name("excerptBody"))}
      <Typography variant="caption" color="text.secondary" sx={{ px: 1.75 }}>
        {t("editor.excerptHelp")}
      </Typography>
    </Stack>
  );
}

/**
 * Box 3, "Descrierea evenimentului": the description proper, in the same editor a standing page
 * uses (§11.3, §71), folded so the heaviest editor mounts only when opened (§96). A film goes in
 * here too, with the editor's own YouTube button (§266).
 */
export async function DescriptionFields({ translation, mayEdit }: PieceProps) {
  const t = await getTranslations("Admin");
  const name = named(translation);
  if (!mayEdit) {
    return (
      <Stack spacing={1}>
        <ReadOnlyLine label={t("editor.boxes.description.title")} value={await documentState(translation.bodyJson)} />
        <TextsReadOnly />
      </Stack>
    );
  }
  return (
    <Stack spacing={1}>
      <LazyRichTextEditor
        name={name("body")}
        label={t("editor.fields.body")}
        summary={t("editor.fields.body")}
        emptyHint={t("editor.bodyEmpty")}
        initialBody={translation.bodyJson}
        accessibleSuffix={translation.locale.toUpperCase()}
        pictureScope={pictureScopeOf(translation)}
        labels={await editorLabels()}
      />
      {translateButton(translation, name("body"))}
      <Typography variant="caption" color="text.secondary" sx={{ px: 1.75 }}>
        {t("editor.bodyHelp")}
      </Typography>
    </Stack>
  );
}

/**
 * Box 6, "Programul zilei și ce să aduci", its tabs: the notes under the timed rows (§96, §117) —
 * not on a group run (§111), hidden, never removed — and what to bring, on every type: one line
 * in the confirmation, the reminder and the calendar entry (§81).
 */
export async function ProgrammeTextFields({ translation, mayEdit, eventType }: PieceProps & { eventType: EventType }) {
  const t = await getTranslations("Admin");
  const name = named(translation);
  if (!mayEdit) {
    return (
      <Stack spacing={1}>
        <ReadOnlyLine label={t("editor.fields.scheduleNotes")} value={await documentState(translation.scheduleJson)} />
        <ReadOnlyLine label={t("editor.fields.checklist")} value={translation.checklist || t("editor.boxes.summary.empty")} />
        <TextsReadOnly />
      </Stack>
    );
  }
  return (
    <Stack spacing={2}>
      <OnlyForType type={EVENT_TYPES.filter(hasProgramme)} selectName="event.type" initialType={eventType}>
        <LazyRichTextEditor
          name={name("schedule")}
          label={t("editor.fields.scheduleNotes")}
          summary={t("editor.fields.scheduleNotes")}
          emptyHint={t("editor.bodyEmpty")}
          initialBody={translation.scheduleJson}
          accessibleSuffix={translation.locale.toUpperCase()}
          pictureScope={pictureScopeOf(translation)}
          labels={await editorLabels()}
        />
        {translateButton(translation, name("schedule"))}
      </OnlyForType>
      <RecallField
        name={name("checklist")}
        label={t("editor.fields.checklist")}
        helperText={t("editor.checklistHelp")}
        defaultValue={translation.checklist ?? ""}
        {...box("checklist")}
      />
      {translateButton(translation, name("checklist"))}
    </Stack>
  );
}

/**
 * Box 7, "Regulamentul": what the declaration says they read on this page, linked from every
 * email (§96). Folded; the editor mounts on opening.
 */
export async function RulesFields({ translation, mayEdit }: PieceProps) {
  const t = await getTranslations("Admin");
  const name = named(translation);
  if (!mayEdit) {
    return (
      <Stack spacing={1}>
        <ReadOnlyLine label={t("editor.fields.rules")} value={await documentState(translation.rulesJson)} />
        <TextsReadOnly />
      </Stack>
    );
  }
  return (
    <Stack spacing={1}>
      <LazyRichTextEditor
        name={name("rules")}
        label={t("editor.fields.rules")}
        summary={t("editor.fields.rules")}
        emptyHint={t("editor.rulesEmpty")}
        initialBody={translation.rulesJson}
        accessibleSuffix={translation.locale.toUpperCase()}
        pictureScope={pictureScopeOf(translation)}
        labels={await editorLabels()}
      />
      {translateButton(translation, name("rules"))}
      <Typography variant="caption" color="text.secondary" sx={{ px: 1.75 }}>
        {t("editor.rulesHelp")}
      </Typography>
    </Stack>
  );
}

/**
 * Card 1.2, "Traseul", its tabs (§387): the route / training description — the pit stops, the
 * climbs, what to expect, and a map as a picture in the text (§72–§73) — in the same editor as the
 * description, folded so it mounts only when opened (§96). Shown under `#route` on the event page,
 * with the route's own links.
 */
export async function RouteDescriptionFields({ translation, mayEdit }: PieceProps) {
  const t = await getTranslations("Admin");
  const name = named(translation);
  if (!mayEdit) {
    return (
      <Stack spacing={1}>
        <ReadOnlyLine label={t("editor.fields.routeDescription")} value={await documentState(translation.routeDescriptionJson)} />
        <TextsReadOnly />
      </Stack>
    );
  }
  return (
    <Stack spacing={1}>
      <LazyRichTextEditor
        name={name("routeDescription")}
        label={t("editor.fields.routeDescription")}
        summary={t("editor.fields.routeDescription")}
        emptyHint={t("editor.routeDescriptionEmpty")}
        initialBody={translation.routeDescriptionJson}
        accessibleSuffix={translation.locale.toUpperCase()}
        pictureScope={pictureScopeOf(translation)}
        labels={await editorLabels()}
      />
      {translateButton(translation, name("routeDescription"))}
      <Typography variant="caption" color="text.secondary" sx={{ px: 1.75 }}>
        {t("editor.routeDescriptionHelp")}
      </Typography>
    </Stack>
  );
}

/**
 * Box 14, "Adresa paginii și motoarele de căutare": the address, locked once published (§11.5) —
 * a locked box is disabled and posts nothing, so a hidden input carries it — and the two fields a
 * search engine shows.
 */
export async function AddressFields({ translation, mayEdit, slugLocked }: PieceProps & { slugLocked: boolean }) {
  const t = await getTranslations("Admin");
  const name = named(translation);
  if (!mayEdit) {
    return (
      <Stack spacing={1}>
        <ReadOnlyLine label={t("editor.fields.slug")} value={translation.slug || t("editor.boxes.summary.empty")} />
        <TextsReadOnly />
      </Stack>
    );
  }
  return (
    <Stack spacing={2}>
      {slugLocked && <input type="hidden" name={name("slug")} value={translation.slug} />}
      {/* A locked address is disabled and posts nothing (the hidden field above carries it), so
          its constraints would only mark a box nobody can type into. */}
      <RecallField
        name={name("slug")}
        label={t("editor.fields.slug")}
        defaultValue={translation.slug}
        helperText={slugLocked ? t("editor.slugLocked") : t("editor.slugHelp")}
        disabled={slugLocked}
        {...(slugLocked ? {} : box("slug"))}
      />
      <RecallField name={name("seoTitle")} label={t("editor.fields.seoTitle")} defaultValue={translation.seoTitle ?? ""} {...box("seoTitle")} />
      {translateButton(translation, name("seoTitle"))}
      <RecallField
        name={name("seoDescription")}
        label={t("editor.fields.seoDescription")}
        defaultValue={translation.seoDescription ?? ""}
        multiline
        minRows={2}
        {...box("seoDescription")}
      />
      {translateButton(translation, name("seoDescription"))}
    </Stack>
  );
}

/**
 * The club's discount on an external event's own fee (`DECISIONS.md` §394): one short line per
 * language, inside the cost card, shown only on an `EXTERNAL`-registration, `PAID` event
 * (`CostFields`). Never required — the organizer sets the price; the club only ever knows the
 * discount, if there is one.
 */
export async function DiscountNoteFields({ translation, mayEdit }: PieceProps) {
  const t = await getTranslations("Admin");
  const name = named(translation);
  if (!mayEdit) {
    return <ReadOnlyLine label={t("editor.discountNote")} value={translation.discountNote || t("editor.boxes.summary.empty")} />;
  }
  return (
    <>
      <RecallField
        name={name("discountNote")}
        label={t("editor.discountNote")}
        helperText={t("editor.discountNoteHelp")}
        defaultValue={translation.discountNote ?? ""}
        {...box("discountNote")}
      />
      {translateButton(translation, name("discountNote"))}
    </>
  );
}

/**
 * The club's own weather text (§666): one short line per language, in the place's card under
 * «Vremea», read in place of the forecast while «Text scris de club» is chosen (`WeatherModeField`).
 * Plain text, 200 characters at most — the box's own limit, off `fields.ts`.
 */
export async function WeatherNoteFields({ translation, mayEdit }: PieceProps) {
  const t = await getTranslations("Admin");
  const name = named(translation);
  if (!mayEdit) {
    return <ReadOnlyLine label={t("editor.weather.note")} value={translation.weatherNote || t("editor.boxes.summary.empty")} />;
  }
  return (
    <>
      <RecallField
        name={name("weatherNote")}
        label={t("editor.weather.note")}
        helperText={t("editor.weather.noteHelp")}
        defaultValue={translation.weatherNote ?? ""}
        {...box("weatherNote")}
      />
      {translateButton(translation, name("weatherNote"))}
    </>
  );
}

/**
 * «Mesaj cât înscrierile pe site sunt oprite» (§948; the owner, 2026-11-15, of the card's «Înscrierile pe site sunt
 * oprite de organizatori.»: «vreau să scrie mai frumos sau să pot customiza mesajul»): one short line per language,
 * beside «Înscrieri publice deschise» in the registration card, said in place of the platform's sentence while the tick
 * is off. Never required — left empty, the platform's own sentence is said. Plain text, 200 characters at most — the
 * box's own limit, off `fields.ts`.
 */
export async function PausedNoteFields({ translation, mayEdit }: PieceProps) {
  const t = await getTranslations("Admin");
  const name = named(translation);
  if (!mayEdit) {
    return <ReadOnlyLine label={t("editor.pausedNote")} value={translation.pausedNote || t("editor.boxes.summary.empty")} />;
  }
  return (
    <>
      <RecallField
        name={name("pausedNote")}
        label={t("editor.pausedNote")}
        helperText={t("editor.pausedNoteHelp")}
        defaultValue={translation.pausedNote ?? ""}
        {...box("pausedNote")}
      />
      {translateButton(translation, name("pausedNote"))}
    </>
  );
}
