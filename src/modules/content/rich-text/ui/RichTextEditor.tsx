"use client";

import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Paper from "@mui/material/Paper";
import Popper from "@mui/material/Popper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import AddPhotoAlternateIcon from "@mui/icons-material/AddPhotoAlternate";
import BorderAllIcon from "@mui/icons-material/BorderAll";
import CheckIcon from "@mui/icons-material/Check";
import CloseIcon from "@mui/icons-material/Close";
import BorderClearIcon from "@mui/icons-material/BorderClear";
import BorderColorIcon from "@mui/icons-material/BorderColor";
import BorderHorizontalIcon from "@mui/icons-material/BorderHorizontal";
import DeleteIcon from "@mui/icons-material/Delete";
import FormatAlignCenterIcon from "@mui/icons-material/FormatAlignCenter";
import FormatAlignJustifyIcon from "@mui/icons-material/FormatAlignJustify";
import FormatAlignLeftIcon from "@mui/icons-material/FormatAlignLeft";
import FormatAlignRightIcon from "@mui/icons-material/FormatAlignRight";
import FormatBoldIcon from "@mui/icons-material/FormatBold";
import FormatColorFillIcon from "@mui/icons-material/FormatColorFill";
import FormatItalicIcon from "@mui/icons-material/FormatItalic";
import FormatListBulletedIcon from "@mui/icons-material/FormatListBulleted";
import FormatListNumberedIcon from "@mui/icons-material/FormatListNumbered";
import FormatQuoteIcon from "@mui/icons-material/FormatQuote";
import LinkIcon from "@mui/icons-material/Link";
import LinkOffIcon from "@mui/icons-material/LinkOff";
import PhotoLibraryIcon from "@mui/icons-material/PhotoLibrary";
import RedoIcon from "@mui/icons-material/Redo";
import SmartDisplayIcon from "@mui/icons-material/SmartDisplay";
import SwapHorizIcon from "@mui/icons-material/SwapHoriz";
import TableChartIcon from "@mui/icons-material/TableChart";
import TableRowsIcon from "@mui/icons-material/TableRows";
import UploadIcon from "@mui/icons-material/Upload";
import UndoIcon from "@mui/icons-material/Undo";
import VerticalAlignCenterIcon from "@mui/icons-material/VerticalAlignCenter";
import ViewColumnIcon from "@mui/icons-material/ViewColumn";
import VisibilityIcon from "@mui/icons-material/Visibility";
import WebAssetIcon from "@mui/icons-material/WebAsset";
import YouTubeIcon from "@mui/icons-material/YouTube";
import type { SvgIconProps } from "@mui/material/SvgIcon";
import { Extension, mergeAttributes, Node, type Editor } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table/kit";
import { youtubeVideoId } from "@/modules/events/domain/video";
import { type ComponentProps, type ComponentType, useCallback, useEffect, useRef, useState } from "react";
import type { PickerScope, PickerScopeKind, PictureSource } from "@/modules/media/picker";
import GalleryPicker, { type StoredPicture } from "@/modules/media/ui/GalleryPicker";
import ImageQualityChoice, { type ImageQualityLabels, useImageQuality } from "@/modules/media/ui/ImageQualityChoice";
import {
  type ChosenFacts,
  type ChosenFactsLabels,
  describeChosenImage,
  describeStoredImage,
  type StoredFacts,
  type StoredFactsLabels,
} from "@/modules/media/ui/stored-facts";
import PictureStoreChoice, { type PictureStoreLabels, storeOfUpload } from "@/modules/media/ui/PictureStoreChoice";
import { uploadPicture } from "@/modules/media/ui/upload-picture";
import { recalledJson, useRecall } from "@/shared/forms/recall";
import ToolbarButton from "@/shared/ui/ToolbarButton";
import {
  BLOCK_ALIGNMENTS,
  EMPTY_DOC,
  IMAGE_ALIGNMENTS,
  IMAGE_WIDTH_PERCENTS,
  readRichText,
  richTextToPlainText,
  TABLE_BORDERS,
  TABLE_BORDER_COLOURS,
  TABLE_HEADER_FILLS,
  type BlockAlignment,
  type ImageCrop,
  type ImageFocus,
  type RichTextDoc,
  type TableBorderColour,
  type TableBorders,
  type TableHeaderFill,
  type TableValign,
} from "../domain/schema";
import { CROP_PRESETS, type CropPreset, presetCrop } from "../domain/picture-frame";
import { insertionPoint } from "../domain/insertion-point";
import { findPictureToReplace, picturesCarrying, replacedPictureAttrs } from "../domain/replace-picture";
import { editorLook, sameEditorLook } from "./editor-look";
import {
  announcePictureReplaced,
  fillIsFor,
  replacementIsFor,
  RICH_TEXT_FILL_EVENT,
  RICH_TEXT_PICTURE_REPLACED_EVENT,
  type PictureReplacedDetail,
  type RichTextFillDetail,
} from "./fill-event";
import ImageCropBox, { type ImageCropLabels } from "./ImageCropBox";
import { cardFrameGeometry, cropGeometry, cropImageCss, cropWindowCss } from "./image-layout";
import { EDITOR_TABLE_SX, PREVIEW_CONTENT_SX } from "./table-layout";

/** Floating-UI's placement for the table's bar: above the table, created once. */
const TABLE_BAR_OPTIONS = { placement: "top" } as const;

/**
 * The two floating bars, above the sticky toolbar (§361, §363). Tiptap appends a bar to the
 * writing area and positions it with no stacking order of its own, so the toolbar's `zIndex: 2`
 * painted over it: a table at the top of the body had its bar — every table verb — hidden behind
 * the toolbar it sat under, and a word selected on the first lines had the bar over it drawn
 * *under* the toolbar, which the owner saw as "three empty buttons" (2026-09-24: "I can't see
 * these buttons in the rich text editor"): the bottoms of the three buttons below the toolbar,
 * their glyphs behind it.
 *
 * **On the `Paper` we render, never on `BubbleMenu`'s `style`.** §361 passed `{ zIndex: 3 }` as the
 * menu's `style` prop, and it worked under `next dev` and nowhere else. Tiptap 3.31 copies `style`
 * and the `data-*`/`aria-*` props onto the menu's element in a helper whose loop is a
 * `new Set([...])` annotated `@__PURE__` with `.forEach(…)` called on it; the production minifier
 * takes the annotation for the whole call, finds its result unused and deletes it — the built
 * chunk has no trace of the style code at all. So nothing passed to `BubbleMenu` beyond the plugin's own props (`editor`,
 * `pluginKey`, `shouldShow`, `options`) exists in production, and a unit test keeps it that way.
 *
 * The menu's element has `z-index: auto` and `opacity: 1` while shown, so it makes no stacking
 * context of its own: a positioned `Paper` inside it is stacked with the toolbar's, and 3 is one
 * above it — far below MUI's app bar, tooltips and popovers.
 */
const FLOATING_BAR_SX = { position: "relative", zIndex: 3 } as const;

/**
 * The writing area's own box: a generous minimum, because a page body that looks like a one-line
 * field invites a one-line page. One object for the two places that draw it — Tiptap's `.tiptap`
 * and the stand-in shown until Tiptap has mounted — so the two are always the same height.
 *
 * **Why the stand-in** (found by CI on BR-V1.80, not by anything that batch changed). Tiptap
 * builds its editor only in the browser, after hydration (`immediatelyRender: false`, below), and
 * until then the writing area was an empty `div`, zero pixels tall. The moment it mounted, it
 * grew to this box and pushed everything under it down — 272 pixels on `/admin/emails`, where
 * "Salvează textul" and "Înlocuiește cu câmpurile" stand under each message's editor. A press in
 * that first second landed on the gap the button had just left and did nothing: no request, no
 * answer, the page as it was. With the stand-in the area has its height from the first paint, and
 * the stand-in goes in the same render that brings Tiptap's element in, so nothing below moves.
 */
const WRITING_AREA_BOX = { minHeight: 240, p: 2 } as const;

/**
 * Word's own three glyphs for the three alignments (§274; the owner: "the alignment icons for
 * the text should resemble microsoft word!"). They were the toolbar's first glyphs; since §361
 * every button wears one, from the same family.
 */
const ALIGN_ICON = {
  left: FormatAlignLeftIcon,
  center: FormatAlignCenterIcon,
  right: FormatAlignRightIcon,
} as const;

/**
 * A picture's or a film's place in the column, drawn beside the words (§521: a glyph on every
 * button): the whole width as justified text, a side as that side's alignment.
 */
const PLACEMENT_ICON = {
  block: FormatAlignJustifyIcon,
  left: FormatAlignLeftIcon,
  right: FormatAlignRightIcon,
} as const;

/**
 * The editor an organizer writes a page in: what they see is what the page will show.
 *
 * ## Why this is the one client island in the editorial forms
 *
 * Text formatting is a live thing — you select a word and press bold — and there is no way to do
 * it on the server. Everything around it stays a Server Component (`AGENTS.md` §14.1), and
 * because only `/admin` imports this file, Next never sends Tiptap to a visitor reading an event
 * page. That matters: the editor and ProseMirror together are larger than the whole public site,
 * and the public pages are what every visitor pays for (§1.5).
 *
 * ## How it reaches the server
 *
 * A hidden input holds `JSON.stringify(doc)` and is updated on every keystroke, so the
 * surrounding `<form>` and its Server Action are unchanged — the field is still one string named
 * by the caller, exactly as the textarea was. If this island fails to load, the hidden input
 * still carries the body it was given, so a save writes the text back unchanged rather than
 * blanking somebody's page.
 *
 * ## The toolbar wears Material glyphs (§361)
 *
 * It had words and characters on it — "B", "•—", "⊞", "🔗", "↶", "Imagine" — because the picture
 * emoji rendered as a broken box on the owner's machine (2026-09-18), and a character is whatever
 * the reader's font makes of it. A Material glyph is an SVG: the same picture on every machine,
 * at one size, in one colour. The backoffice already loads `@mui/icons-material` for its buttons
 * (§318), so it costs no dependency. Every control is a `ToolbarButton`, which says its full name
 * as its accessible name and as a tooltip; "H2" and "H3" stay words, because a heading level is
 * read faster as its name than as any picture.
 */
function RichTextEditorIsland({
  name,
  initialBody,
  label,
  accessibleSuffix,
  features = { media: true, tables: true },
  cardPictures = false,
  pictureScope,
  labels,
}: {
  /** The form field the JSON is posted as — the same name the textarea used. */
  name: string;
  /** Whatever is stored today: a document, an old-shape body, or nothing. */
  initialBody: unknown;
  label: string;
  /**
   * What this body belongs to, for the accessible name alone — a language, usually. The editorial
   * forms show one editor per language under a heading that names it, so a sighted reader knows
   * which is which; without this, somebody tabbing through hears "Text" twice and has no way to
   * tell them apart.
   */
  accessibleSuffix?: string;
  /**
   * Which halves of the toolbar this body may use (`DECISIONS.md` §270).
   *
   * An email's words are written in this same editor, and a mail client can draw neither a
   * picture the reader's client has not blocked, nor a film, nor a table narrow enough for a
   * phone — `notifications/domain/email-rich-text.ts` argues each. The server refuses those
   * nodes there whatever arrives, so this is not the guard; it is what keeps the toolbar from
   * offering a button whose result the save would reject. Absent means the whole toolbar, which
   * is what every editorial form wants.
   */
  features?: { media?: boolean; tables?: boolean; video?: boolean };
  /**
   * The body is an event's short description, whose pictures every listing card draws in one
   * 16∶9 frame (§454): the picture's panel then shows that frame and offers the card's centre.
   */
  cardPictures?: boolean;
  /**
   * The event, album or page this text belongs to, when it is stored already (§485): every
   * «Din galerie» in it then opens on «Acest eveniment» (resp. album, page) — the pictures that
   * place already uses. Plain data, never an element: a Server Component hands it over.
   */
  pictureScope?: PickerScope;
  /** Translated control names. Passed in, because a client island cannot read the catalogue. */
  labels: {
    bold: string;
    italic: string;
    heading2: string;
    heading3: string;
    bulletList: string;
    orderedList: string;
    quote: string;
    /** Where a paragraph or a heading sits in the column (§213): the full name, and the letter. */
    align: Record<BlockAlignment, string>;
    alignShort: Record<BlockAlignment, string>;
    table: string;
    tableAddRow: string;
    tableAddColumn: string;
    tableDeleteRow: string;
    tableDeleteColumn: string;
    tableDelete: string;
    /** §263: how the table is drawn, where its text sits, and whether it has a header row. */
    tableBorders: Record<TableBorders, string>;
    /** §271: the two colours, each named by the state it is in. */
    tableBorderColour: Record<TableBorderColour, string>;
    tableHeaderFill: Record<TableHeaderFill, string>;
    tableValign: string;
    tableHeaderRow: string;
    link: string;
    linkUrl: string;
    linkApply: string;
    linkRemove: string;
    linkCancel: string;
    /** §273: how much has been written, with its `{count}` placeholder. */
    words: string;
    /** §271: the pop-up that shows the body as the page will draw it. */
    preview: string;
    previewShort: string;
    previewClose: string;
    undo: string;
    redo: string;
    image: string;
    imageUploading: string;
    imageFailed: string;
    /** The choice beside the upload and what the picture became (§414). */
    imageQuality: ImageQualityLabels;
    /** «Unde se păstrează» (§1142), in an event's texts alone. */
    imageStore?: PictureStoreLabels;
    imageChoose: string;
    imageChosen: ChosenFactsLabels;
    /** With `{width}` and `{height}`: the selected picture's stored size (§437). */
    imagePixels: string;
    imageStored: StoredFactsLabels;
    imageAlt: string;
    imageAltHelp: string;
    imageCaption: string;
    imageSize: string;
    /** Where the picture sits: a band across the column, or floated with the text beside it. */
    imageAlign: string;
    imageAlignBlock: string;
    imageAlignLeft: string;
    imageAlignRight: string;
    imageAlignHelp: string;
    /** The crop box (§241): its name, how to use it, "the whole picture", and where it is. */
    imageCrop: string;
    imageCropHelp: string;
    imageCropReset: string;
    imageCropPosition: string;
    /**
     * The shapes, the card's centre and its preview (§454), in the crop box's own shape; the
     * upload bar's shape choice (`imageUploadShapeHelp`) reuses the shapes' names.
     */
    imageShapes: Omit<ImageCropLabels, "title" | "help" | "reset" | "position">;
    imageUploadShapeHelp: string;
    /** After the stored facts, the shape the upload went in with (§454); raw, `{shape}` substituted here. */
    imageUploadCropped: string;
    imageRemove: string;
    /** «Înlocuiește» in the picture's panel (§673): the button, and what it keeps and what it drops. */
    imageReplace: string;
    imageReplaceHelp: string;
    imageDone: string;
    /** The ✕ on the picture's panel, and the panel's own heading (§258). */
    imageClose: string;
    imagePanel: string;
    /**
     * The nag under the editor, one picture and several. Two strings rather than a function:
     * props cross the server boundary, and the client island substitutes the count itself.
     */
    imageNoAltOne: string;
    imageNoAltMany: string;
    imageFromGallery: string;
    /**
     * The words the three media buttons wore until §361, like `alignShort` and `previewShort`
     * before them: every button wears a glyph now and says its long label. Not drawn; kept while
     * the catalogue still has them.
     */
    imageShort: string;
    imageFromGalleryShort: string;
    imageGalleryLoading: string;
    imageGalleryEmpty: string;
    imageGalleryClose: string;
    /** The picker's name box, and its "nothing matches" (§485). */
    imageGalleryFilter: string;
    imageGalleryNoMatch: string;
    /** The picker's «Folosită în» chips (§485). */
    imageGallerySourceLegend: string;
    imageGallerySources: Record<Exclude<PictureSource, "here">, string>;
    /** The picker's first chip for the place the text belongs to (§485), one word per kind. */
    imageGalleryHere: Record<PickerScopeKind, string>;
    /** What a picture from the gallery became; raw, `{name}`, `{width}`, `{height}` substituted here (§485). */
    imageFromGalleryPicked: string;
    youtube: string;
    youtubeShort: string;
    youtubeUrl: string;
    youtubeApply: string;
    youtubeInvalid: string;
    youtubeCaption: string;
    youtubeRemove: string;
    /** The club's own poster choice (§403, "să pot pune thumbnail"): pick, replace, or fall back to YouTube's own. */
    youtubePoster: string;
    youtubePosterUploading: string;
    youtubePosterFailed: string;
    youtubePosterUseYoutube: string;
    /** A poster from the gallery, and its crop (§485): the button, the box's name, how, "the middle", and before a poster exists. */
    youtubePosterFromGallery: string;
    youtubePosterCrop: string;
    youtubePosterCropHelp: string;
    youtubePosterCropReset: string;
    youtubePosterCropWaiting: string;
  };
}) {
  const initialDoc = readRichText(initialBody);
  const [value, setValue] = useState(() => JSON.stringify(initialDoc));
  const [linkDraft, setLinkDraft] = useState<string | null>(null);
  /** The YouTube panel: closed, or the address being typed, with a refusal when it is not one. */
  const [youtubeDraft, setYoutubeDraft] = useState<string | null>(null);
  const [youtubeInvalid, setYoutubeInvalid] = useState(false);
  const [imageState, setImageState] = useState<"idle" | "uploading" | "failed">("idle");
  const [posterState, setPosterState] = useState<"idle" | "uploading" | "failed">("idle");
  const posterFileInputRef = useRef<HTMLInputElement>(null);
  /**
   * The picture bar (§414): the toolbar's picture control opens it rather than the file dialog,
   * so the quality is chosen beside the upload; the file input itself stays mounted, and a paste
   * or a drop uses the same remembered choice. `stored` is what the last upload became.
   */
  const [imageBarOpen, setImageBarOpen] = useState(false);
  const [imageQuality, setImageQuality] = useImageQuality();
  const [stored, setStored] = useState<StoredFacts | null>(null);
  /** The shape the last upload went in with, said after its stored facts (§454). */
  const [storedShape, setStoredShape] = useState<CropPreset>("free");
  /**
   * The shape a new upload starts in (§454): «Liber», the whole photograph as before, or one of
   * the presets, stored as §241's crop and changeable afterwards in the picture's panel. Mirrored
   * in a ref, because a paste or a drop calls the `insertImage` Tiptap kept from the first render.
   */
  const [uploadShape, setUploadShapeState] = useState<CropPreset>("free");
  const uploadShapeRef = useRef<CropPreset>("free");
  const setUploadShape = (next: CropPreset) => {
    uploadShapeRef.current = next;
    setUploadShapeState(next);
  };
  /**
   * The picture going up, or the last one (§437; the owner: "să știu ce încarc"): the chosen
   * file's pixels and weight from the moment it is decoded, and what the browser sent of it.
   */
  const [chosen, setChosen] = useState<ChosenFacts | null>(null);
  /**
   * What the last poster became (§414), with its address: shown in a film's panel only while that
   * film's poster is this one, so another film selected afterwards never shows these facts.
   */
  const [posterStored, setPosterStored] = useState<{ src: string; facts: StoredFacts } | null>(null);
  /** The poster going up, or the last one (§437), the same facts as a picture's. */
  const [posterChosen, setPosterChosen] = useState<ChosenFacts | null>(null);
  /**
   * The preview (§271; the owner: "I also want a preview in a pop-up"): the editor's own markup,
   * taken once when the dialog opens rather than read on every keystroke, and `null` while it is
   * shut so nothing is rendered twice behind it.
   */
  const [preview, setPreview] = useState<string | null>(null);
  /**
   * The two props the table's bar is given, kept stable between renders.
   *
   * `BubbleMenu` registers a ProseMirror plugin from its props, and a new function or object
   * identity on every render re-registers it — which dispatches a transaction, which renders
   * again. That is React error #185, "maximum update depth exceeded", and it took the whole
   * editor island down the moment it mounted: no toolbar, no language tabs, and an e2e suite
   * that failed on "no tab named English" rather than on anything about tables.
   */
  const showOverTable = useCallback(({ editor: current }: { editor: Editor }) => current.isActive("table"), []);
  const [missingAlt, setMissingAlt] = useState(() => countMissingAlt(initialDoc));
  const [words, setWords] = useState(() => countWords(richTextToPlainText(initialDoc)));
  /*
    The hidden value is written by React, which fires no event a form can hear, so every write is
    announced with a bubbling `input` from the hidden box itself (§350): the event editor's tab
    marks ("· incomplet") and the "missing for publication" list re-read the form on `input`.
    Not on mount — nothing was typed yet.
  */
  const hiddenValue = useRef<HTMLInputElement>(null);
  const announced = useRef(value);
  useEffect(() => {
    if (announced.current === value) return;
    announced.current = value;
    hiddenValue.current?.dispatchEvent(new Event("input", { bubbles: true }));
  }, [value]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  /** «Din galerie» for a picture in the text: open or shut; the picker asks for the list itself. */
  const [galleryOpen, setGalleryOpen] = useState(false);
  /**
   * The picture last taken from the gallery, said like an upload's stored facts (§485): its name,
   * its size and the shape it went in with — so a choice from the gallery is told what it became
   * exactly as an upload is.
   */
  const [picked, setPicked] = useState<{ name: string; width: number; height: number; shape: CropPreset } | null>(null);
  /** «Din galerie» for the selected film's poster (§485). */
  const [posterGalleryOpen, setPosterGalleryOpen] = useState(false);
  /**
   * A poster's own size, measured in this browser when the node does not carry it — YouTube's
   * thumbnail stored by a save (§403) and a club poster from before §414. The crop box needs the
   * photograph's ratio; the master's natural size is the stored size, so measuring is exact.
   */
  const [measuredPoster, setMeasuredPoster] = useState<{ src: string; width: number; height: number } | null>(null);
  /**
   * The picture's panel, closed by hand (§258; the owner: "ar trebui să pot anula sau închide
   * pur și simplu").
   *
   * Selecting a picture is how the panel opens, and a selected picture is a state Tiptap owns —
   * so "closed" cannot be the absence of a selection without also deselecting the picture the
   * organizer is looking at. It is a dismissal instead, remembered against the position of the
   * node it was dismissed for, so pressing the same picture again opens it and moving to
   * another picture opens that one's.
   */
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);

  const editor = useEditor({
    // Next renders this component's tree on the server first; Tiptap needs a DOM. Without this,
    // the editor is built during SSR and hydration mismatches.
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        /**
         * The allowlist of `AGENTS.md` §11.3, stated as the things StarterKit ships that it does
         * not include. Leaving one on would let an organizer write something the server then
         * refuses to save — a failure they would meet at the end of a long edit, with no
         * explanation. Adding one of these is a rule change, in both places at once.
         */
        codeBlock: false,
        code: false,
        strike: false,
        underline: false,
        horizontalRule: false,
        hardBreak: false,
        heading: { levels: [2, 3] },
        link: {
          // A click inside the editor should move the caret, not navigate away from the form.
          openOnClick: false,
          protocols: ["http", "https", "mailto"],
        },
      }),
      /**
       * Pictures between paragraphs (§72, §73): a block, never inline, with the stored
       * variant's size carried so the page reserves the space. The address comes from the
       * upload route alone — there is no "paste a URL" path, and `parseHTML` is empty so a
       * pasted `<img>` from another site is dropped here rather than refused at save time.
       * The size is a share of the column, rendered here as the same inline width the page
       * uses; the caption shows on hover and in the picture's own panel.
       */
      /**
       * A YouTube film (§110): an atom block holding the video id and a caption. Shown in the
       * editor as the film's own thumbnail with a play mark — enough to see what is there
       * without loading a player inside a form. `parseHTML` is empty: a pasted embed from
       * elsewhere is dropped here, and the only way in is the address panel below, which keeps
       * nothing but the id.
       */
      YoutubeNode,
      /*
        Left, centred or right, on a paragraph or a heading (§213). A global attribute rather
        than a dependency: `@tiptap/extension-text-align` is this object with a command around
        it, and the standing instruction is to prefer nothing over a package (§1.5). The
        alignment is written as it will render, so the editor shows the page's own arrangement.
      */
      BlockAlign,
      /*
        Tables (§196). `TableKit` is the table node with its row, cell and header in one import.

        `resizable` was false, because a column width is a pixel measurement made on somebody's
        laptop and this site's hard target is a 320-pixel column. §271 turns it on: what dragging
        an edge says is "this column is about twice that one", the stored pixels are read as a
        proportion, and the page lays the table out from a `<colgroup>` of percentages. The
        handle is drawn by `EDITOR_TABLE_SX` — ProseMirror renders an element with no styles of
        its own, so without a rule the gesture is invisible.
      */
      TableKit.configure({ table: { resizable: true } }),
      /* The borders and the vertical alignment of a table (§263), above. */
      TableStyle,
      Image.configure({ inline: false, allowBase64: false }).extend({
        parseHTML() {
          return [];
        },
        addAttributes() {
          return {
            src: { default: null },
            alt: { default: "" },
            caption: {
              default: "",
              renderHTML: (attrs) => (attrs.caption ? { title: attrs.caption } : {}),
            },
            width: { default: null },
            height: { default: null },
            widthPercent: {
              default: 100,
              renderHTML: (attrs) => ({ style: `width: ${attrs.widthPercent ?? 100}%` }),
            },
            /**
             * Where the picture sits in the column: a band across it, or floated left or right
             * with the text wrapping around. Shown here as the page will show it on a wide
             * screen — `mergeAttributes` merges this `style` with the width's, declaration by
             * declaration — so what the organizer sees is what the page does (§73's rule, kept).
             */
            align: {
              default: "block",
              renderHTML: (attrs) =>
                attrs.align === "left" || attrs.align === "right"
                  ? {
                      style: `float: ${attrs.align}; clear: both; margin-${attrs.align === "left" ? "right" : "left"}: 24px`,
                    }
                  : {},
            },
            /**
             * The part of the photograph the page will show (§241). It renders no attribute of
             * its own — four fractions are not an HTML attribute — because the node's own
             * `renderHTML` below turns them into the window the page uses.
             */
            crop: { default: null, renderHTML: () => ({}) },
            /** The listing card's centre (§454): drawn by the card alone, never by this editor. */
            focus: { default: null, renderHTML: () => ({}) },
          };
        },
        /**
         * What the editor draws, and the reason the crop is visible while it is being chosen:
         * the same window `RichText` renders, from the same geometry (`image-layout.ts`).
         *
         * Without a crop this returns exactly what Tiptap's own Image returns — one `<img>` —
         * so a body that has none is edited in markup identical to yesterday's. With one, the
         * block's size and side stay on the window (that is the `style` the width and align
         * attributes produced) and the photograph inside it is magnified and pulled to the
         * chosen corner.
         */
        renderHTML({ node, HTMLAttributes }) {
          const merged = mergeAttributes(this.options.HTMLAttributes, HTMLAttributes) as Record<string, string>;
          const crop = cropGeometry(node.attrs.crop as ImageCrop | null, {
            width: node.attrs.width as number | null,
            height: node.attrs.height as number | null,
          });
          if (!crop) return ["img", merged];
          const { style, ...rest } = merged;
          return [
            "div",
            { class: "rt-crop", style: `${style ? `${style};` : ""}${cropWindowCss(crop)}` },
            ["img", { ...rest, style: cropImageCss(crop) }],
          ];
        },
      }),
    ],
    content: initialDoc.content?.length ? initialDoc : EMPTY_DOC,
    // Re-rendered by `useEditorState` below, on what the toolbar reads — not on every transaction.
    shouldRerenderOnTransaction: false,
    onUpdate: ({ editor: current }) => {
      // One document per keystroke, read once (§371): `getJSON` walks the whole text.
      const doc = current.getJSON();
      setValue(JSON.stringify(doc));
      setMissingAlt(countMissingAlt(doc));
      setWords(countWords(current.getText()));
    },
    editorProps: {
      // A picture pasted or dropped as a *file* goes through the same upload as the control.
      handlePaste: (_view, event) => {
        const file = Array.from(event.clipboardData?.files ?? []).find((f) => f.type.startsWith("image/"));
        if (!file) return false;
        void insertImage(file);
        return true;
      },
      handleDrop: (_view, event) => {
        const file = Array.from(event.dataTransfer?.files ?? []).find((f) => f.type.startsWith("image/"));
        if (!file) return false;
        event.preventDefault();
        void insertImage(file);
        return true;
      },
      attributes: {
        "aria-label": accessibleSuffix ? `${label} — ${accessibleSuffix}` : label,
        role: "textbox",
        "aria-multiline": "true",
        // The field this writes into. Two editors on one form are otherwise indistinguishable
        // from the outside, which makes a test assert against whichever happens to be first.
        "data-field": name,
      },
    },
  });

  /*
    **What re-renders the island (§371): the document, the selection and the marks to come — the
    three things the toolbar, the picture's panel and the table's bar are drawn from
    (`editor-look.ts`).** `shouldRerenderOnTransaction` re-rendered it on every transaction, and
    Tiptap dispatches one for a focus and one for a blur that change none of them: leaving the box
    to press "Salvează" re-rendered the whole toolbar — four hundred components — inside the press,
    a tenth of a second on a phone, for a screen that did not change.
  */
  useEditorState({ editor, selector: ({ editor: current }) => editorLook(current?.state), equalityFn: sameEditorLook });

  /*
    «Tradu din română» (§464): a translated document arrives as a window event naming this box,
    and replaces the document the way a paste of the whole would — through the editor, so the
    hidden value, the word count and the tab marks follow as they do for typing. Nothing is saved.
  */
  useEffect(() => {
    if (!editor) return;
    const onFill = (event: Event) => {
      const detail = (event as CustomEvent<RichTextFillDetail>).detail;
      if (!fillIsFor(detail, name, hiddenValue.current)) return;
      editor.commands.setContent(detail.doc);
    };
    window.addEventListener(RICH_TEXT_FILL_EVENT, onFill);
    return () => window.removeEventListener(RICH_TEXT_FILL_EVENT, onFill);
  }, [editor, name]);

  /*
    «Înlocuiește» pressed in another box of this form (§673) — the other language's text, as a rule,
    which names the same stored picture: every image here carrying the old address takes the new
    picture, its own description and caption kept, in one transaction, so the hidden value and the
    tab marks follow as for typing. The box that pressed has already changed its own node and finds
    nothing left to change.
  */
  useEffect(() => {
    if (!editor) return;
    const onReplaced = (event: Event) => {
      const detail = (event as CustomEvent<PictureReplacedDetail>).detail;
      if (!replacementIsFor(detail, hiddenValue.current)) return;
      const positions = picturesCarrying(editor.state.doc, detail.oldSrc);
      if (positions.length === 0) return;
      const tr = editor.state.tr;
      for (const at of positions) {
        const node = tr.doc.nodeAt(at);
        if (node) tr.setNodeMarkup(at, undefined, replacedPictureAttrs(node.attrs, detail.picture));
      }
      editor.view.dispatch(tr);
    };
    window.addEventListener(RICH_TEXT_PICTURE_REPLACED_EVENT, onReplaced);
    return () => window.removeEventListener(RICH_TEXT_PICTURE_REPLACED_EVENT, onReplaced);
  }, [editor]);

  /**
   * Shrink in the browser, post to `/api/admin/media`, insert the answer as an image node.
   * One file at a time; a failure is a sentence under the toolbar, never a lost body.
   */
  const insertImage = async (file: File) => {
    setImageState("uploading");
    setImageBarOpen(false);
    setStored(null);
    setChosen(null);
    setPicked(null);
    try {
      const uploaded = await uploadPicture(file, setChosen, undefined, storeOfUpload(labels.imageStore));
      setStored(uploaded.stored ?? null);
      // The shape chosen in the bar, as a crop of the stored photograph (§454); «Liber» is none.
      const shape = uploadShapeRef.current;
      const crop = shape === "free" ? null : presetCrop(shape, { width: uploaded.width, height: uploaded.height });
      setStoredShape(crop ? shape : "free");
      // The alt is empty, not the file name: "IMG_4021" is not what a screen reader should say,
      // and an empty alt is what the nag under the editor counts.
      editor
        ?.chain()
        .focus()
        .insertContentAt(insertionPoint(editor.state.selection), {
          type: "image",
          attrs: { src: uploaded.src, alt: "", caption: "", width: uploaded.width, height: uploaded.height, widthPercent: 100, align: "block", crop, focus: null },
        })
        .run();
      setImageState("idle");
    } catch {
      setImageState("failed");
    }
  };

  /**
   * The club's own poster for the selected film (§403, "să pot pune thumbnail"): the same
   * shrink-and-upload `insertImage` uses, written to the *selected* youtube node's `poster`
   * rather than inserted as a picture of its own. `posterSource: "club"` is what keeps
   * `attachYoutubePosters` from ever replacing it with YouTube's own thumbnail on a later save.
   *
   * At the chosen quality, like every other upload, with the same facts under it (§414, found by
   * re-review: the poster went up at «Medie» whatever was chosen, and said nothing). Its size
   * goes on the node beside its address, `posterWidth` / `posterHeight`, because the page draws
   * the poster from its ladder (`RichTextVideo`) and a `srcset` needs the master's width.
   */
  const pickPoster = async (file: File) => {
    setPosterState("uploading");
    setPosterStored(null);
    setPosterChosen(null);
    try {
      const uploaded = await uploadPicture(file, setPosterChosen, undefined, storeOfUpload(labels.imageStore));
      editor
        ?.chain()
        .focus()
        // A new poster starts uncropped: the rectangle drawn over the old one means nothing on this one.
        .updateAttributes("youtube", { poster: uploaded.src, posterSource: "club", posterWidth: uploaded.width, posterHeight: uploaded.height, posterCrop: null })
        .run();
      setPosterStored(uploaded.stored ? { src: uploaded.src, facts: uploaded.stored } : null);
      setPosterState("idle");
    } catch {
      setPosterState("failed");
    }
  };

  /**
   * A poster from the gallery (§485): any picture the club stored — an upload, or a film's own
   * automatic poster — written to the selected film exactly as an uploaded poster is, `club`
   * included, so the automatic fetch never replaces it. Uncropped, like an upload; the crop box
   * under it is where the club picks the part the box shows.
   */
  const pickPosterFromGallery = (picture: StoredPicture) => {
    editor
      ?.chain()
      .focus()
      .updateAttributes("youtube", { poster: picture.src, posterSource: "club", posterWidth: picture.width, posterHeight: picture.height, posterCrop: null })
      .run();
    setPosterStored(null);
    setPosterChosen(null);
    setPosterState("idle");
    setPosterGalleryOpen(false);
  };

  /**
   * «Înlocuiește» (§673): the same shrink-and-upload `insertImage` uses, at the same remembered
   * quality and with the same facts and refusal under the toolbar, written to the picture that was
   * selected — found again by its position and address, since the upload takes seconds — as a new
   * address and size with the words kept and the crop cleared (`replacedPictureAttrs`); then every
   * other box of the form is told, so the other language's copy of the picture changes too. The old
   * picture is left to the save and the sweep (§73): this text is not saved yet.
   */
  const replaceImage = async (file: File, selectedAt: number, oldSrc: string) => {
    setImageState("uploading");
    setStored(null);
    setChosen(null);
    setPicked(null);
    try {
      const uploaded = await uploadPicture(file, setChosen, undefined, storeOfUpload(labels.imageStore));
      setStored(uploaded.stored ?? null);
      setStoredShape("free");
      if (editor) {
        const at = findPictureToReplace(editor.state.doc, selectedAt, oldSrc);
        const node = at === null ? null : editor.state.doc.nodeAt(at);
        if (at !== null && node) {
          editor
            .chain()
            .command(({ tr }) => {
              // Out of this box's undo history: the other language's box takes the same picture
              // in its own transaction, and a Ctrl+Z here would leave the two languages apart.
              tr.setMeta("addToHistory", false);
              tr.setNodeMarkup(at, undefined, replacedPictureAttrs(node.attrs, uploaded));
              return true;
            })
            .setNodeSelection(at)
            .run();
          // The other language's text names the same picture: it changes too, its own words kept.
          announcePictureReplaced({
            oldSrc,
            picture: { src: uploaded.src, width: uploaded.width, height: uploaded.height },
            form: hiddenValue.current?.form ?? null,
          });
        }
      }
      setImageState("idle");
    } catch {
      setImageState("failed");
    }
  };
  const replaceFileInputRef = useRef<HTMLInputElement>(null);

  /**
   * The selected picture, when one is: ProseMirror marks the node's own element, and that
   * element is what the panel anchors to. Read on every render — the selection is state the
   * editor owns, and `useEditorState` above re-renders on every change of it.
   */
  const selectedImage = editor?.isActive("image")
    ? (editor.view.dom.querySelector("img.ProseMirror-selectednode, .rt-crop.ProseMirror-selectednode") as HTMLElement | null)
    : null;
  /*
    The table's own two choices (§263), read where the toolbar is built. `getAttributes` on a
    caret outside a table answers `{}`, so the fallbacks are the defaults and the controls are
    only rendered inside one anyway.
  */
  const tableBorders: TableBorders =
    (editor?.getAttributes("table").borders as TableBorders | null) ?? "all";
  const tableValign: TableValign =
    (editor?.getAttributes("table").valign as TableValign | null) ?? "top";
  /** The two colours (§271), read the same way and defaulting the same way. */
  const tableBorderColour: TableBorderColour =
    (editor?.getAttributes("table").borderColour as TableBorderColour | null) ?? "default";
  const tableHeaderFill: TableHeaderFill =
    (editor?.getAttributes("table").headerFill as TableHeaderFill | null) ?? "default";
  const nextBorders = TABLE_BORDERS[(TABLE_BORDERS.indexOf(tableBorders) + 1) % TABLE_BORDERS.length];

  const imageAttrs = selectedImage ? editor?.getAttributes("image") : undefined;
  const imageNodeAt = selectedImage ? (editor?.state.selection.from ?? null) : null;
  const imagePanelOpen = Boolean(selectedImage) && imageNodeAt !== dismissedAt;
  const closeImagePanel = () => setDismissedAt(imageNodeAt);
  /** The selected film, for its own panel (§110): caption it, or remove it. */
  const selectedVideo = editor?.isActive("youtube")
    ? (editor.view.dom.querySelector(".rt-youtube.ProseMirror-selectednode") as HTMLElement | null)
    : null;
  const videoAttrs = selectedVideo ? editor?.getAttributes("youtube") : undefined;
  // Without `.focus()`: the panel's own field keeps the caret, and the node stays selected.
  const setImageAttr = (attrs: Record<string, unknown>) => editor?.chain().updateAttributes("image", attrs).run();

  /**
   * "Choose one already uploaded" (§73): the same list the pictures page shows, asked for by the
   * picker when it opens and never before. Since §485 it goes in exactly as an upload does — in
   * the shape chosen in the bar, as a crop of the stored photograph (§454), with the same crop box
   * in its panel afterwards — and the line under the toolbar says what it became.
   */
  const insertStored = (picture: StoredPicture) => {
    const shape = uploadShapeRef.current;
    const crop = shape === "free" ? null : presetCrop(shape, { width: picture.width, height: picture.height });
    editor
      ?.chain()
      .focus()
      .insertContentAt(insertionPoint(editor.state.selection), {
        type: "image",
        attrs: { src: picture.src, alt: "", caption: "", width: picture.width, height: picture.height, widthPercent: 100, align: "block", crop, focus: null },
      })
      .run();
    setStored(null);
    setChosen(null);
    setImageState("idle");
    setPicked({ name: picture.name, width: picture.width, height: picture.height, shape: crop ? shape : "free" });
    setGalleryOpen(false);
  };

  /*
    The selected film's poster size, when its node does not say (§485): measured once per address
    from the stored master itself, which is what the crop box needs and what the page will draw.
  */
  const selectedPosterSrc = typeof videoAttrs?.poster === "string" && videoAttrs.poster ? videoAttrs.poster : null;
  const selectedPosterSized = typeof videoAttrs?.posterWidth === "number" && typeof videoAttrs?.posterHeight === "number";
  useEffect(() => {
    if (!selectedPosterSrc || selectedPosterSized || measuredPoster?.src === selectedPosterSrc) return;
    let cancelled = false;
    const probe = new window.Image();
    probe.onload = () => {
      if (!cancelled && probe.naturalWidth > 0 && probe.naturalHeight > 0) {
        setMeasuredPoster({ src: selectedPosterSrc, width: probe.naturalWidth, height: probe.naturalHeight });
      }
    };
    probe.src = selectedPosterSrc;
    return () => {
      cancelled = true;
    };
  }, [selectedPosterSrc, selectedPosterSized, measuredPoster?.src]);
  const posterIntrinsic =
    selectedPosterSrc && selectedPosterSized
      ? { width: Number(videoAttrs?.posterWidth), height: Number(videoAttrs?.posterHeight) }
      : selectedPosterSrc && measuredPoster?.src === selectedPosterSrc
        ? { width: measuredPoster.width, height: measuredPoster.height }
        : null;

  /** The address becomes an id, or a refusal under the field; nothing else is kept (§110). */
  const applyYoutube = () => {
    const id = youtubeVideoId((youtubeDraft ?? "").trim());
    if (!id) {
      setYoutubeInvalid(true);
      return;
    }
    editor?.chain().focus().insertContentAt(insertionPoint(editor.state.selection), { type: "youtube", attrs: { videoId: id, caption: "" } }).run();
    setYoutubeDraft(null);
  };

  /**
   * Align every paragraph and heading the selection touches, in one transaction.
   *
   * One `command` holding both `updateAttributes` calls rather than a chain of them: a chain
   * stops at the first step that answers false, and a selection inside a paragraph has no
   * heading to update — so the chain would align the paragraph and then, on a selection that
   * spans both, silently do half the job depending on which came first. `left` is written as
   * `null`, because the default is the absence of the attribute, not a third value.
   */
  const setAlign = (align: BlockAlignment) =>
    editor
      ?.chain()
      .focus()
      .command(({ commands }) => {
        const value = align === "left" ? null : align;
        for (const type of ALIGNABLE) commands.updateAttributes(type, { align: value });
        return true;
      })
      .run();

  const applyLink = () => {
    const href = (linkDraft ?? "").trim();
    if (href === "") {
      editor?.chain().focus().unsetLink().run();
    } else {
      editor?.chain().focus().extendMarkRange("link").setLink({ href }).run();
    }
    setLinkDraft(null);
  };

  return (
    <Box data-rich-text={name}>
      <Typography component="span" variant="body2" color="text.secondary" sx={{ display: "block", mb: 0.5 }}>
        {label}
      </Typography>

      {/*
        The preview (§271). What it shows is the editor's own markup under the page's rules and
        **without the editing aids** — no dashed cell guides, no resize handle, no selection
        shading — because the question a preview answers is "which of these lines will the reader
        see". `PREVIEW_CONTENT_SX` is the same description `.tiptap` uses, keyed under the
        dialog instead, so the two cannot drift (§263's rule, applied to a third surface).

        The markup is this browser's own editor state, never anything fetched or stored: it is
        the document the author is looking at, rendered back to them. What is *saved* still goes
        through the server's allowlist, which is the boundary that matters (`domain/schema.ts`).
      */}
      <Dialog open={preview !== null} onClose={() => setPreview(null)} fullWidth maxWidth="md" scroll="paper">
        <DialogTitle>{labels.preview}</DialogTitle>
        <DialogContent dividers>
          <Box sx={PREVIEW_CONTENT_SX} dangerouslySetInnerHTML={{ __html: preview ?? "" }} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPreview(null)} startIcon={<CloseIcon fontSize="small" />} sx={{ minHeight: 44 }}>
            {labels.previewClose}
          </Button>
        </DialogActions>
      </Dialog>

      {/* The value the form posts. Present and correct even before the editor has loaded. */}
      <input ref={hiddenValue} type="hidden" name={name} value={value} readOnly />

      <Box sx={{ border: 1, borderColor: "divider", borderRadius: 1 }}>
        <Stack
          direction="row"
          spacing={0.5}
          role="toolbar"
          aria-label={accessibleSuffix ? `${label} — ${accessibleSuffix}` : label}
          /*
            Sticky (§273). A description runs to several screens and the toolbar sat at the top
            of it: to make a word bold two screens down, the writer scrolled up, lost the
            selection, and scrolled back. Every editor people already know keeps its toolbar in
            view, and the alternative — a floating bar — is the bubble menu below, which is for
            the selection rather than for the whole body.

            `top: 0` against the page's own scroller, and a background of its own: without one
            the text scrolls visibly under a transparent bar.
          */
          sx={{
            flexWrap: "wrap",
            gap: 0.5,
            p: 0.5,
            borderBottom: 1,
            borderColor: "divider",
            position: "sticky",
            top: 0,
            zIndex: 2,
            backgroundColor: "background.paper",
            borderTopLeftRadius: "inherit",
            borderTopRightRadius: "inherit",
          }}
        >
          <ToolbarButton
            label={labels.bold}
            icon={FormatBoldIcon}
            active={editor?.isActive("bold") ?? false}
            onClick={() => editor?.chain().focus().toggleBold().run()}
          />
          <ToolbarButton
            label={labels.italic}
            icon={FormatItalicIcon}
            active={editor?.isActive("italic") ?? false}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
          />
          <ToolbarButton
            label={labels.heading2}
            text="H2"
            active={editor?.isActive("heading", { level: 2 }) ?? false}
            onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
          />
          <ToolbarButton
            label={labels.heading3}
            text="H3"
            active={editor?.isActive("heading", { level: 3 }) ?? false}
            onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
          />
          <ToolbarButton
            label={labels.bulletList}
            icon={FormatListBulletedIcon}
            active={editor?.isActive("bulletList") ?? false}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
          />
          <ToolbarButton
            label={labels.orderedList}
            icon={FormatListNumberedIcon}
            active={editor?.isActive("orderedList") ?? false}
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          />
          <ToolbarButton
            label={labels.quote}
            icon={FormatQuoteIcon}
            active={editor?.isActive("blockquote") ?? false}
            onClick={() => editor?.chain().focus().toggleBlockquote().run()}
          />
          {/* Left, centred, right (§213), in Word's three glyphs (§274). The full name is the
              accessible name and the tooltip. */}
          {BLOCK_ALIGNMENTS.map((align) => (
            <ToolbarButton
              key={align}
              label={labels.align[align]}
              icon={ALIGN_ICON[align]}
              active={align === "left" ? !editor?.isActive({ align: "center" }) && !editor?.isActive({ align: "right" }) : (editor?.isActive({ align }) ?? false)}
              onClick={() => setAlign(align)}
            />
          ))}
          {/*
            One button inserts a table; the rest of the verbs appear only while the caret is
            inside one (§196). A toolbar that showed "add a row" to somebody writing a paragraph
            is four dead controls.
          */}
          {features.tables !== false && (
          <ToolbarButton
            label={labels.table}
            icon={TableChartIcon}
            active={editor?.isActive("table") ?? false}
            onClick={() =>
              editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
            }
          />
          )}
          <ToolbarButton
            label={labels.link}
            icon={LinkIcon}
            active={editor?.isActive("link") ?? false}
            onClick={() =>
              setLinkDraft((open) =>
                open === null ? (editor?.getAttributes("link").href ?? "") : null,
              )
            }
          />
          {/*
            A picture from the phone or the computer is the picture with a plus; one already
            uploaded is the library of them; a film is the play mark. They were words (2026-09-18)
            because the picture emoji rendered as a broken box; a Material glyph cannot (§361).
            The play mark and not YouTube's own logo: Material's brand glyphs were refused (§90).
          */}
          {features.media !== false && (
          <>
          <ToolbarButton
            label={imageState === "uploading" ? labels.imageUploading : labels.image}
            icon={AddPhotoAlternateIcon}
            active={imageBarOpen}
            onClick={() => setImageBarOpen((open) => !open)}
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void insertImage(file);
            }}
          />
          <ToolbarButton
            label={labels.imageFromGallery}
            icon={PhotoLibraryIcon}
            active={galleryOpen}
            onClick={() => setGalleryOpen((open) => !open)}
          />
          {/* A newsletter takes pictures and no film (§550): an inbox plays nothing (§270). */}
          {features.video !== false && (
          <ToolbarButton
            label={labels.youtube}
            icon={SmartDisplayIcon}
            active={youtubeDraft !== null || (editor?.isActive("youtube") ?? false)}
            onClick={() => {
              setYoutubeInvalid(false);
              setYoutubeDraft((open) => (open === null ? "" : null));
            }}
          />
          )}
          </>
          )}
          <ToolbarButton
            label={labels.undo}
            icon={UndoIcon}
            active={false}
            onClick={() => editor?.chain().focus().undo().run()}
          />
          <ToolbarButton
            label={labels.redo}
            icon={RedoIcon}
            active={false}
            onClick={() => editor?.chain().focus().redo().run()}
          />
          {/* Last, and an eye (§274): it is about the whole body rather than about the caret,
              so it belongs at the end of the row and not among the verbs that change text. */}
          <ToolbarButton
            label={labels.preview}
            icon={VisibilityIcon}
            active={preview !== null}
            onClick={() => setPreview(editor?.getHTML() ?? "")}
          />
        </Stack>

        {youtubeDraft !== null && (
          <Stack
            direction="row"
            spacing={1}
            sx={{ p: 1, borderBottom: 1, borderColor: "divider", flexWrap: "wrap", gap: 1 }}
            data-testid="rich-text-youtube"
          >
            <TextField
              size="small"
              label={labels.youtubeUrl}
              value={youtubeDraft}
              autoFocus
              error={youtubeInvalid}
              helperText={youtubeInvalid ? labels.youtubeInvalid : undefined}
              onChange={(event) => {
                setYoutubeDraft(event.target.value);
                setYoutubeInvalid(false);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  applyYoutube();
                }
                if (event.key === "Escape") setYoutubeDraft(null);
              }}
              sx={{ flexGrow: 1, minWidth: 240 }}
            />
            <Button onClick={applyYoutube} startIcon={<CheckIcon fontSize="small" />}>
              {labels.youtubeApply}
            </Button>
            <Button color="inherit" onClick={() => setYoutubeDraft(null)} startIcon={<CloseIcon fontSize="small" />}>
              {labels.linkCancel}
            </Button>
          </Stack>
        )}

        {/* The picture bar (§414): the quality beside the upload, then the file. */}
        {imageBarOpen && (
          <Stack
            direction="row"
            sx={{ p: 1, borderBottom: 1, borderColor: "divider", flexWrap: "wrap", alignItems: "center", columnGap: 2, rowGap: 1 }}
            data-testid="rich-text-image-bar"
          >
            <ImageQualityChoice value={imageQuality} onChange={setImageQuality} labels={labels.imageQuality} />
            {labels.imageStore && <PictureStoreChoice labels={labels.imageStore} />}
            {/* The shape it goes in with (§454): a crop of the stored photograph, never its pixels. */}
            <UploadShapeChoice
              value={uploadShape}
              onChange={setUploadShape}
              labels={{ presets: labels.imageShapes.presets, preset: labels.imageShapes.preset, help: labels.imageUploadShapeHelp }}
              testId="rich-text-upload-shape"
            />
            <Stack direction="row" spacing={1}>
              <Button variant="contained" onClick={() => fileInputRef.current?.click()} startIcon={<UploadIcon fontSize="small" />} sx={{ minHeight: 44 }}>
                {labels.imageChoose}
              </Button>
              <Button color="inherit" onClick={() => setImageBarOpen(false)} startIcon={<CloseIcon fontSize="small" />} sx={{ minHeight: 44 }}>
                {labels.linkCancel}
              </Button>
            </Stack>
          </Stack>
        )}

        {/* What is going up (§437): the chosen file's pixels and weight, and what is sent of it. */}
        {chosen && (
          <Typography variant="body2" color="text.secondary" sx={{ px: 1, pt: 0.5 }} aria-live="polite" data-testid="rich-text-image-chosen">
            {describeChosenImage(chosen, labels.imageChosen, document.documentElement.lang || "ro")}
          </Typography>
        )}
        {imageState !== "idle" && (
          <Typography variant="body2" color={imageState === "failed" ? "error" : "text.secondary"} sx={{ px: 1, py: 0.5 }}>
            {imageState === "failed" ? labels.imageFailed : labels.imageUploading}
          </Typography>
        )}
        {imageState === "idle" && stored && (
          <Typography variant="body2" color="text.secondary" sx={{ px: 1, py: 0.5 }} aria-live="polite" data-testid="rich-text-image-stored">
            {describeStoredImage(stored, labels.imageStored, document.documentElement.lang || "ro")}
            {/* The file is the whole photograph; the shape is a crop over it, and the line says so (§454). */}
            {storedShape !== "free" && ` · ${labels.imageUploadCropped.replace("{shape}", labels.imageShapes.preset[storedShape])}`}
          </Typography>
        )}

        {/* A picture taken from the gallery (§485), said like an upload: its size and its shape. */}
        {imageState === "idle" && picked && (
          <Typography variant="body2" color="text.secondary" sx={{ px: 1, py: 0.5 }} aria-live="polite" data-testid="rich-text-image-picked">
            {labels.imageFromGalleryPicked
              .replace("{name}", picked.name)
              .replace("{width}", String(picked.width))
              .replace("{height}", String(picked.height))}
            {picked.shape !== "free" && ` · ${labels.imageUploadCropped.replace("{shape}", labels.imageShapes.preset[picked.shape])}`}
          </Typography>
        )}

        {/*
          «Din galerie» (§73, §485): the shape first — the same choice, the same state, as the
          upload bar's — then every stored picture. A film's automatic poster is left out: a
          picture in a text carries an uploaded picture's address (§72).
        */}
        {galleryOpen && (
          <Box data-testid="rich-text-gallery">
            <Box sx={{ px: 1, pt: 1 }}>
              <UploadShapeChoice
                value={uploadShape}
                onChange={setUploadShape}
                labels={{ presets: labels.imageShapes.presets, preset: labels.imageShapes.preset, help: labels.imageUploadShapeHelp }}
                testId="rich-text-gallery-shape"
              />
            </Box>
            <GalleryPicker
              onPick={insertStored}
              onClose={() => setGalleryOpen(false)}
              labels={{
                loading: labels.imageGalleryLoading,
                empty: labels.imageGalleryEmpty,
                close: labels.imageGalleryClose,
                filter: labels.imageGalleryFilter,
                noMatch: labels.imageGalleryNoMatch,
                sourceLegend: labels.imageGallerySourceLegend,
                sources: labels.imageGallerySources,
                here: pictureScope ? labels.imageGalleryHere[pictureScope.kind] : undefined,
              }}
              scope={pictureScope}
              testId="rich-text-gallery-list"
            />
          </Box>
        )}

        {linkDraft !== null && (
          <Stack
            direction="row"
            spacing={1}
            sx={{ p: 1, borderBottom: 1, borderColor: "divider", flexWrap: "wrap", gap: 1 }}
          >
            <TextField
              size="small"
              label={labels.linkUrl}
              value={linkDraft}
              autoFocus
              onChange={(event) => setLinkDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  // Inside a form: Enter here must apply the link, not submit the page.
                  event.preventDefault();
                  applyLink();
                }
                if (event.key === "Escape") setLinkDraft(null);
              }}
              sx={{ flexGrow: 1, minWidth: 200 }}
            />
            <Button onClick={applyLink} startIcon={<CheckIcon fontSize="small" />}>
              {labels.linkApply}
            </Button>
            <Button
              color="inherit"
              startIcon={<LinkOffIcon fontSize="small" />}
              onClick={() => {
                editor?.chain().focus().extendMarkRange("link").unsetLink().run();
                setLinkDraft(null);
              }}
            >
              {labels.linkRemove}
            </Button>
            <Button color="inherit" onClick={() => setLinkDraft(null)} startIcon={<CloseIcon fontSize="small" />}>
              {labels.linkCancel}
            </Button>
          </Stack>
        )}

        <Box
          sx={{
            // The writing area itself (`WRITING_AREA_BOX`).
            "& .tiptap": {
              ...WRITING_AREA_BOX,
              outline: "none",
              "&:focus-visible": { outline: 2, outlineColor: "primary.main", outlineOffset: -2 },
              // A floated picture at the end of the body would otherwise hang out of the
              // writing area and over whatever the form puts beneath it.
              "&::after": { content: '""', display: "table", clear: "both" },
            },
            /*
              A picture is never wider than the column, here as on the page; the selected one is
              outlined so the panel beside it is plainly about *this* picture.

              **And every picture shows its own edges while writing** (§274; the owner: "the
              pictures inside the editor should have borders so I know how they wrap"). A
              photograph with a pale sky in it ends somewhere the eye cannot find, and where it
              ends is exactly the question when it is floated and the paragraphs run beside it.
              A dashed hairline says where the box is, the same one a table's cells wear (§271),
              and it is an `outline` so it takes no layout and the text does not shift by a pixel
              when a picture is resized or moved to the other side.
            */
            "& .tiptap img": {
              display: "block",
              maxWidth: "100%",
              height: "auto",
              mx: "auto",
              my: 2,
              borderRadius: 1,
              cursor: "pointer",
              outline: (theme: { palette: { divider: string } }) => `1px dashed ${theme.palette.divider}`,
              outlineOffset: 2,
            },
            // The selection wins over the guide: three pixels of the club's blue, not a hairline.
            "& .tiptap img.ProseMirror-selectednode": {
              outline: 3,
              outlineColor: "primary.main",
              outlineOffset: 2,
            },
            /*
              A cropped picture (§241) is the same block with a window around it: the window
              carries the width and the side, so it takes the margins the picture had, and it is
              what ProseMirror marks as selected — the outline and the panel's anchor both move
              to it. The photograph inside carries its own inline rules and overrides the ones
              above, which are what an uncropped picture still gets.
            */
            "& .tiptap .rt-crop": {
              mx: "auto",
              my: 2,
              cursor: "pointer",
              borderRadius: 1,
              // The same edges an uncropped picture shows (§274) — a cropped one is the picture
              // whose boundary is hardest to guess, so it is the one that needs them most.
              outline: (theme: { palette: { divider: string } }) => `1px dashed ${theme.palette.divider}`,
              outlineOffset: 2,
            },
            "& .tiptap .rt-crop.ProseMirror-selectednode": {
              outline: 3,
              outlineColor: "primary.main",
              outlineOffset: 2,
            },
            "& .tiptap p": { my: 1 },
            "& .tiptap h2": { fontSize: "1.25rem", mt: 3, mb: 1 },
            "& .tiptap h3": { fontSize: "1.0625rem", mt: 2, mb: 1 },
            "& .tiptap blockquote": {
              borderLeft: 3,
              borderColor: "divider",
              pl: 2,
              ml: 0,
              fontStyle: "italic",
            },
            "& .tiptap ul, & .tiptap ol": { pl: 3 },
            /* A table is drawn here exactly as the page draws it (§263). The editor had no table
               rules at all: a grid on the page was an unstyled table in the form, which is the
               whole of "tabelele arată strange". */
            ...EDITOR_TABLE_SX,
          }}
        >
          {/*
            The table's own verbs, over the table (§274; the owner: "the tables icons should
            appear above the table, I have way too many icons now!").

            Six controls that only ever apply inside a table were sitting in a toolbar that is
            read while writing a paragraph — the row had grown to twenty buttons. A bubble menu
            keyed on the caret being inside a table puts them where the table is and takes them
            off the toolbar entirely; `shouldShow` is what decides, so the bar is absent the
            moment the caret leaves.
          */}
          {editor && features.tables !== false && (
            <BubbleMenu
              editor={editor}
              pluginKey="tableVerbs"
              shouldShow={showOverTable}
              options={TABLE_BAR_OPTIONS}
            >
              <Paper
                elevation={3}
                data-floating-bar="table"
                sx={{ ...FLOATING_BAR_SX, display: "flex", flexWrap: "wrap", gap: 0.5, p: 0.5, maxWidth: 360 }}
              >
              {/* A row is the rows glyph and a column the columns glyph; the corner says whether
                  the press adds one or deletes the one the caret is in (§361). */}
              <ToolbarButton
                label={labels.tableAddRow}
                icon={TableRowsIcon}
                mark="add"
                active={false}
                onClick={() => editor?.chain().focus().addRowAfter().run()}
              />
              <ToolbarButton
                label={labels.tableAddColumn}
                icon={ViewColumnIcon}
                mark="add"
                active={false}
                onClick={() => editor?.chain().focus().addColumnAfter().run()}
              />
              <ToolbarButton
                label={labels.tableDeleteRow}
                icon={TableRowsIcon}
                mark="remove"
                active={false}
                onClick={() => editor?.chain().focus().deleteRow().run()}
              />
              <ToolbarButton
                label={labels.tableDeleteColumn}
                icon={ViewColumnIcon}
                mark="remove"
                active={false}
                onClick={() => editor?.chain().focus().deleteColumn().run()}
              />
              {/*
                How the table is drawn (§263; the owner: "la tabele ar trebui să pot alege border
                and stuff, ca să pot folosi tabelele și ca și layout"). One control that cycles
                grid → rows → none, showing what it is on rather than what it will do, because
                three separate buttons for one three-valued choice is three buttons.
              */}
              <ToolbarButton
                label={labels.tableBorders[tableBorders]}
                icon={TABLE_BORDER_ICON[tableBorders]}
                active={tableBorders !== "all"}
                onClick={() =>
                  editor
                    ?.chain()
                    .focus()
                    .updateAttributes("table", {
                      borders: nextBorders === "all" ? null : nextBorders,
                    })
                    .run()
                }
              />
              {/* Top or middle. Horizontal centring is the paragraph's own alignment, three
                  buttons to the left — a cell holds paragraphs, so it is already there. */}
              <ToolbarButton
                label={labels.tableValign}
                icon={VerticalAlignCenterIcon}
                active={tableValign === "middle"}
                onClick={() =>
                  editor
                    ?.chain()
                    .focus()
                    .updateAttributes("table", { valign: tableValign === "middle" ? null : "middle" })
                    .run()
                }
              />
              {/*
                The two colours (§271), each a control that cycles its own closed set and is
                named after the state it is in — the same shape the borders control has, for the
                same reason: a named control can say "lines: blue" and a colour picker cannot say
                anything at all. The glyphs are the ones every office suite draws for the two:
                the pen over a line for the lines' colour, the bucket for a fill.
              */}
              <ToolbarButton
                label={labels.tableBorderColour[tableBorderColour]}
                icon={BorderColorIcon}
                active={tableBorderColour !== "default"}
                onClick={() => {
                  const next = TABLE_BORDER_COLOURS[(TABLE_BORDER_COLOURS.indexOf(tableBorderColour) + 1) % TABLE_BORDER_COLOURS.length];
                  editor?.chain().focus().updateAttributes("table", { borderColour: next === "default" ? null : next }).run();
                }}
              />
              <ToolbarButton
                label={labels.tableHeaderFill[tableHeaderFill]}
                icon={FormatColorFillIcon}
                active={tableHeaderFill !== "default"}
                onClick={() => {
                  const next = TABLE_HEADER_FILLS[(TABLE_HEADER_FILLS.indexOf(tableHeaderFill) + 1) % TABLE_HEADER_FILLS.length];
                  editor?.chain().focus().updateAttributes("table", { headerFill: next === "default" ? null : next }).run();
                }}
              />
              {/* A layout table has no header row, and a table that grew one by accident has no
                  other way to lose it. Tiptap's own command: it converts the row in place. The
                  glyph is a box whose top band is filled — a table with its header row. */}
              <ToolbarButton
                label={labels.tableHeaderRow}
                icon={WebAssetIcon}
                active={editor?.isActive("tableHeader") ?? false}
                onClick={() => editor?.chain().focus().toggleHeaderRow().run()}
              />
              {/* The bin, as deleting wears everywhere in the backoffice (§318). */}
              <ToolbarButton
                label={labels.tableDelete}
                icon={DeleteIcon}
                active={false}
                onClick={() => editor?.chain().focus().deleteTable().run()}
              />

              </Paper>
            </BubbleMenu>
          )}

          {/*
            The bar over a selection (§273; the owner: "I want that rich text editor to be almost
            as good as word … or at least close to WordPress, [the Administrator] is used to WordPress").

            Three verbs, because a bubble menu is for what somebody does *to the words they just
            selected* — make them bold, make them a link — and everything structural stays in the
            toolbar above, which is sticky now. `@tiptap/react/menus` is a subpath of a package
            already installed: no new dependency (§1.5).
          */}
          {editor && (
            <BubbleMenu editor={editor}>
              <Paper elevation={3} data-floating-bar="selection" sx={{ ...FLOATING_BAR_SX, display: "flex", gap: 0.5, p: 0.5 }}>
                <ToolbarButton
                  label={labels.bold}
                  icon={FormatBoldIcon}
                  active={editor.isActive("bold")}
                  onClick={() => editor.chain().focus().toggleBold().run()}
                />
                <ToolbarButton
                  label={labels.italic}
                  icon={FormatItalicIcon}
                  active={editor.isActive("italic")}
                  onClick={() => editor.chain().focus().toggleItalic().run()}
                />
                <ToolbarButton
                  label={labels.link}
                  icon={LinkIcon}
                  active={editor.isActive("link")}
                  onClick={() =>
                    setLinkDraft((open) => (open === null ? (editor.getAttributes("link").href ?? "") : null))
                  }
                />
              </Paper>
            </BubbleMenu>
          )}
          {/* The writing area's height before Tiptap has mounted (`WRITING_AREA_BOX`): nothing to read, nothing to focus. */}
          {!editor && <Box aria-hidden sx={WRITING_AREA_BOX} data-testid="rich-text-reserved" />}
          <EditorContent editor={editor} />
        </Box>
      </Box>

      {/*
        How much is written (§273), which every editor people know shows and which answers the
        question an organizer actually has about a description: is this two sentences or two
        screens. Counted from the editor's own text rather than from a package.
      */}
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }} data-testid="rich-text-words">
        {labels.words.replace("{count}", String(words))}
      </Typography>

      {/* Dimmed, not a block: a picture without alt text is a page that still publishes, and
          a sentence somebody reads before they save. */}
      {missingAlt > 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }} data-testid="rich-text-missing-alt">
          {missingAlt === 1 ? labels.imageNoAltOne : labels.imageNoAltMany.replace("{count}", String(missingAlt))}
        </Typography>
      )}

      {/*
        The picture's own panel: click a picture, say what it shows, caption it, choose its
        size, or remove it. Anchored to the picture and kept inside the viewport; it closes
        when the selection moves anywhere else, and "Done" moves it past the picture.
      */}
      <Popper
        open={imagePanelOpen}
        anchorEl={selectedImage}
        placement="bottom-start"
        /*
          It floated over the header and the navigation on a wide screen (§258; the owner:
          "editorul de poze rămâne floating în dreapta random").

          Three modifiers and nothing clever: `flip` puts it above the picture when there is no
          room below, `preventOverflow` keeps it inside the writing area's own box rather than
          the viewport — so a picture floated to the right edge no longer pushes the panel over
          the page's chrome — and `offset` leaves eight pixels so it reads as attached to the
          picture and not as part of it.
        */
        modifiers={[
          { name: "offset", options: { offset: [0, 8] } },
          { name: "flip", options: { padding: 8 } },
          { name: "preventOverflow", options: { altAxis: true, padding: 8, boundary: "clippingParents" } },
        ]}
        sx={{ zIndex: (theme) => theme.zIndex.modal }}
      >
        <Paper
          elevation={6}
          sx={{ p: 1.5, width: 320, maxWidth: "calc(100vw - 32px)", maxHeight: "calc(100vh - 32px)", overflowY: "auto" }}
          data-testid="rich-text-image-panel"
          // Escape closes it, like every dialog on the platform — and the keyboard is how
          // somebody who has just been nudging the crop box with the arrows will reach for it.
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              closeImagePanel();
            }
          }}
        >
          <Stack spacing={1.5}>
            {/* A heading and a way out. The panel used to offer "Gata", which moves the caret
                past the picture — useful, and not the same thing as "close this". */}
            <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between" }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {labels.imagePanel}
              </Typography>
              {/* A glyph-only button says its word on hover and focus, like the toolbar's (§361). */}
              <Tooltip title={labels.imageClose}>
                <Button size="small" color="inherit" onClick={closeImagePanel} aria-label={labels.imageClose} sx={{ minWidth: 44 }}>
                  <CloseIcon aria-hidden fontSize="small" />
                </Button>
              </Tooltip>
            </Stack>
            {/* The picture's own size, whenever it is selected (§437): what was stored, not what the page draws. */}
            {typeof imageAttrs?.width === "number" && typeof imageAttrs?.height === "number" && (
              <Typography variant="body2" color="text.secondary" data-testid="rich-text-image-pixels">
                {labels.imagePixels.replace("{width}", String(imageAttrs.width)).replace("{height}", String(imageAttrs.height))}
              </Typography>
            )}
            <TextField
              size="small"
              label={labels.imageAlt}
              helperText={labels.imageAltHelp}
              value={String(imageAttrs?.alt ?? "")}
              autoFocus
              onChange={(event) => setImageAttr({ alt: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.preventDefault();
              }}
              slotProps={{ htmlInput: { maxLength: 300 } }}
            />
            <TextField
              size="small"
              label={labels.imageCaption}
              value={String(imageAttrs?.caption ?? "")}
              onChange={(event) => setImageAttr({ caption: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.preventDefault();
              }}
              slotProps={{ htmlInput: { maxLength: 500 } }}
            />
            <Box>
              <Typography component="span" variant="body2" color="text.secondary" sx={{ display: "block", mb: 0.5 }}>
                {labels.imageSize}
              </Typography>
              <ToggleButtonGroup
                exclusive
                size="small"
                value={Number(imageAttrs?.widthPercent ?? 100)}
                onChange={(_event, percent: number | null) => {
                  if (percent !== null) setImageAttr({ widthPercent: percent });
                }}
                aria-label={labels.imageSize}
              >
                {IMAGE_WIDTH_PERCENTS.map((percent) => (
                  <ToggleButton key={percent} value={percent} sx={{ minWidth: 56, minHeight: 40 }}>
                    {percent}%
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            </Box>
            <Box>
              <Typography component="span" variant="body2" color="text.secondary" sx={{ display: "block", mb: 0.5 }}>
                {labels.imageAlign}
              </Typography>
              <ToggleButtonGroup
                exclusive
                size="small"
                value={String(imageAttrs?.align ?? "block")}
                onChange={(_event, align: string | null) => {
                  if (align === null) return;
                  /**
                   * Floating a picture that takes the whole column leaves no column to write in,
                   * so the two controls move together: choosing left or right from a full-width
                   * picture halves it, in the same transaction, and the four widths stay there
                   * to change afterwards. The alternative — letting the organizer press "left"
                   * and see nothing happen — is the worse of the two surprises.
                   */
                  const widthPercent =
                    align !== "block" && Number(imageAttrs?.widthPercent ?? 100) === 100
                      ? 50
                      : undefined;
                  setImageAttr(widthPercent ? { align, widthPercent } : { align });
                }}
                aria-label={labels.imageAlign}
              >
                {IMAGE_ALIGNMENTS.map((align) => {
                  const PlacementIcon = PLACEMENT_ICON[align];
                  return (
                    <ToggleButton key={align} value={align} sx={{ minWidth: 56, minHeight: 40, gap: 0.5 }}>
                      <PlacementIcon aria-hidden fontSize="small" />
                      {align === "block" ? labels.imageAlignBlock : align === "left" ? labels.imageAlignLeft : labels.imageAlignRight}
                    </ToggleButton>
                  );
                })}
              </ToggleButtonGroup>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
                {labels.imageAlignHelp}
              </Typography>
            </Box>
            {/*
              The crop (§241). Only for a picture whose own size is stored: the window the page
              draws is shaped from the photograph's ratio, and a picture from before the upload
              route recorded it would be cropped here and shown whole everywhere else — a lie in
              the one place this feature exists to stop telling.
            */}
            {typeof imageAttrs?.width === "number" && typeof imageAttrs?.height === "number" && (
              <ImageCropBox
                // One box per picture: the shape it holds is that picture's, not the last one's.
                key={`${String(imageAttrs.src ?? "")}@${imageNodeAt ?? ""}`}
                src={String(imageAttrs.src ?? "")}
                intrinsic={{ width: imageAttrs.width, height: imageAttrs.height }}
                crop={(imageAttrs.crop as ImageCrop | null) ?? null}
                onChange={(crop) => setImageAttr({ crop })}
                focus={(imageAttrs.focus as ImageFocus | null) ?? null}
                onFocusChange={(focus) => setImageAttr({ focus })}
                card={cardPictures}
                labels={{
                  title: labels.imageCrop,
                  help: labels.imageCropHelp,
                  reset: labels.imageCropReset,
                  position: labels.imageCropPosition,
                  ...labels.imageShapes,
                }}
              />
            )}
            {/*
              «Înlocuiește» (§673), beside the crop box's verbs: another photograph in this node's
              place, the words kept and the crop cleared; the same picture in the other language's
              text changes with it, keeping that text's own words.
            */}
            <Box>
              <input
                ref={replaceFileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                data-testid="rich-text-image-replace-input"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  // The same file chosen twice in a row must still fire a change.
                  event.target.value = "";
                  const oldSrc = String(imageAttrs?.src ?? "");
                  if (file && imageNodeAt !== null && oldSrc) void replaceImage(file, imageNodeAt, oldSrc);
                }}
              />
              <Button
                size="small"
                variant="outlined"
                startIcon={<SwapHorizIcon fontSize="small" />}
                onClick={() => replaceFileInputRef.current?.click()}
                disabled={imageState === "uploading"}
                sx={{ minHeight: 44 }}
                data-testid="rich-text-image-replace"
              >
                {imageState === "uploading" ? labels.imageUploading : labels.imageReplace}
              </Button>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
                {labels.imageReplaceHelp}
              </Typography>
            </Box>
            <Stack direction="row" spacing={1} sx={{ justifyContent: "space-between" }}>
              <Button color="error" size="small" startIcon={<DeleteIcon fontSize="small" />} onClick={() => editor?.chain().focus().deleteSelection().run()}>
                {labels.imageRemove}
              </Button>
              <Button
                size="small"
                startIcon={<CheckIcon fontSize="small" />}
                onClick={() => {
                  const to = editor?.state.selection.to ?? 0;
                  editor?.chain().focus().setTextSelection(to).run();
                }}
              >
                {labels.imageDone}
              </Button>
            </Stack>
          </Stack>
        </Paper>
      </Popper>

      {/* The film's own panel (§110): a caption, how wide it is, which side (§266), or remove it. */}
      <Popper
        open={Boolean(selectedVideo)}
        anchorEl={selectedVideo}
        placement="bottom-start"
        modifiers={[{ name: "preventOverflow", options: { altAxis: true, padding: 8 } }]}
        sx={{ zIndex: (theme) => theme.zIndex.modal }}
      >
        <Paper elevation={6} sx={{ p: 1.5, width: 320, maxWidth: "calc(100vw - 32px)" }} data-testid="rich-text-youtube-panel">
          <Stack spacing={1.5}>
            <TextField
              size="small"
              label={labels.youtubeCaption}
              value={String(videoAttrs?.caption ?? "")}
              autoFocus
              onChange={(event) => editor?.chain().updateAttributes("youtube", { caption: event.target.value }).run()}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.preventDefault();
              }}
              slotProps={{ htmlInput: { maxLength: 500 } }}
            />
            {/*
              The same two questions a picture answers, and the same answers (§266): the film is
              a figure in the text now, so "how big" and "where" are the organizer's to set.
            */}
            <Box>
              <Typography component="span" variant="body2" color="text.secondary" sx={{ display: "block", mb: 0.5 }}>
                {labels.imageSize}
              </Typography>
              <ToggleButtonGroup
                exclusive
                size="small"
                value={Number(videoAttrs?.widthPercent ?? 100)}
                onChange={(_event, percent: number | null) => {
                  if (percent !== null) editor?.chain().focus().updateAttributes("youtube", { widthPercent: percent }).run();
                }}
                aria-label={labels.imageSize}
              >
                {IMAGE_WIDTH_PERCENTS.map((percent) => (
                  <ToggleButton key={percent} value={percent} sx={{ minWidth: 56, minHeight: 40 }}>
                    {percent}%
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            </Box>
            <Box>
              <Typography component="span" variant="body2" color="text.secondary" sx={{ display: "block", mb: 0.5 }}>
                {labels.imageAlign}
              </Typography>
              <ToggleButtonGroup
                exclusive
                size="small"
                value={String(videoAttrs?.align ?? "block")}
                onChange={(_event, align: string | null) => {
                  if (align === null) return;
                  // A film floated at the full width leaves no column to write in, so choosing a
                  // side halves it in the same transaction — the picture's own rule.
                  const widthPercent =
                    align !== "block" && Number(videoAttrs?.widthPercent ?? 100) === 100 ? 50 : undefined;
                  editor
                    ?.chain()
                    .focus()
                    .updateAttributes("youtube", widthPercent ? { align, widthPercent } : { align })
                    .run();
                }}
                aria-label={labels.imageAlign}
              >
                {IMAGE_ALIGNMENTS.map((align) => {
                  const PlacementIcon = PLACEMENT_ICON[align];
                  return (
                    <ToggleButton key={align} value={align} sx={{ minWidth: 56, minHeight: 40, gap: 0.5 }}>
                      <PlacementIcon aria-hidden fontSize="small" />
                      {align === "block" ? labels.imageAlignBlock : align === "left" ? labels.imageAlignLeft : labels.imageAlignRight}
                    </ToggleButton>
                  );
                })}
              </ToggleButtonGroup>
            </Box>
            {/*
              The club's own poster (§403, "să pot pune thumbnail"): the same upload `insertImage`
              uses, written to this node's `poster` rather than inserted as a picture of its own.
              "Use YouTube's" only shows once a club poster is picked — it clears `posterSource`
              so `attachYoutubePosters` fetches YouTube's thumbnail again on the next save.
            */}
            {/* The same choice as every upload (§414), remembered with it: a poster with lettering wants «Mare». */}
            <ImageQualityChoice
              value={imageQuality}
              onChange={setImageQuality}
              labels={labels.imageQuality}
              disabled={posterState === "uploading"}
            />
            {labels.imageStore && <PictureStoreChoice labels={labels.imageStore} disabled={posterState === "uploading"} />}
            <Stack direction="row" sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
              <Button
                size="small"
                startIcon={<UploadIcon fontSize="small" />}
                onClick={() => posterFileInputRef.current?.click()}
                disabled={posterState === "uploading"}
                sx={{ minHeight: 44 }}
              >
                {posterState === "uploading" ? labels.youtubePosterUploading : labels.youtubePoster}
              </Button>
              {/* A picture the club already stored, as the poster (§485): the gallery every other picture comes from. */}
              <Button
                size="small"
                startIcon={<PhotoLibraryIcon fontSize="small" />}
                onClick={() => setPosterGalleryOpen((open) => !open)}
                disabled={posterState === "uploading"}
                aria-expanded={posterGalleryOpen}
                sx={{ minHeight: 44 }}
              >
                {labels.youtubePosterFromGallery}
              </Button>
              {videoAttrs?.posterSource === "club" ? (
                <Button
                  size="small"
                  color="inherit"
                  startIcon={<YouTubeIcon fontSize="small" />}
                  onClick={() => {
                    editor
                      ?.chain()
                      .focus()
                      .updateAttributes("youtube", { poster: null, posterSource: null, posterWidth: null, posterHeight: null, posterCrop: null })
                      .run();
                  }}
                  sx={{ minHeight: 44 }}
                >
                  {labels.youtubePosterUseYoutube}
                </Button>
              ) : null}
            </Stack>
            {posterGalleryOpen && (
              <GalleryPicker
                onPick={pickPosterFromGallery}
                onClose={() => setPosterGalleryOpen(false)}
                // Every stored picture, a film's automatic poster included: it is a poster already.
                withPosters
                labels={{
                  loading: labels.imageGalleryLoading,
                  empty: labels.imageGalleryEmpty,
                  close: labels.imageGalleryClose,
                  filter: labels.imageGalleryFilter,
                  noMatch: labels.imageGalleryNoMatch,
                  sourceLegend: labels.imageGallerySourceLegend,
                  sources: labels.imageGallerySources,
                  here: pictureScope ? labels.imageGalleryHere[pictureScope.kind] : undefined,
                }}
                scope={pictureScope}
                testId="rich-text-poster-gallery"
              />
            )}
            {/*
              The poster's crop (§485): the part the film's 16∶9 box shows, over whichever poster
              the film has — the club's, one from the gallery, or YouTube's own once a save stored
              it. Every shape a picture takes is offered, 16∶9 — the box's own, so the rectangle is
              exactly what the page draws — pressed first; another shape shows its largest 16∶9 part,
              the listing card's arithmetic (`cardFrameGeometry`). Without a crop the box shows the
              middle, which is what the rectangle starts on.
            */}
            {selectedPosterSrc && posterIntrinsic ? (
              <ImageCropBox
                key={`${selectedPosterSrc}@${posterIntrinsic.width}x${posterIntrinsic.height}`}
                src={selectedPosterSrc}
                intrinsic={posterIntrinsic}
                crop={(videoAttrs?.posterCrop as ImageCrop | null | undefined) ?? presetCrop("16:9", posterIntrinsic)}
                onChange={(crop) =>
                  editor
                    ?.chain()
                    .updateAttributes("youtube", { posterCrop: crop, posterWidth: posterIntrinsic.width, posterHeight: posterIntrinsic.height })
                    .run()
                }
                resting="16:9"
                testId="rich-text-poster-crop"
                labels={{
                  title: labels.youtubePosterCrop,
                  help: labels.youtubePosterCropHelp,
                  reset: labels.youtubePosterCropReset,
                  position: labels.imageCropPosition,
                  ...labels.imageShapes,
                }}
              />
            ) : !selectedPosterSrc ? (
              <Typography variant="caption" color="text.secondary" data-testid="rich-text-poster-crop-waiting">
                {labels.youtubePosterCropWaiting}
              </Typography>
            ) : null}
            {posterChosen && (posterState !== "idle" || (posterStored && videoAttrs?.poster === posterStored.src)) && (
              <Typography variant="body2" color="text.secondary" aria-live="polite" data-testid="rich-text-poster-chosen">
                {describeChosenImage(posterChosen, labels.imageChosen, document.documentElement.lang || "ro")}
              </Typography>
            )}
            {posterState === "failed" && (
              <Typography variant="body2" color="error">
                {labels.youtubePosterFailed}
              </Typography>
            )}
            {posterState === "idle" && posterStored && videoAttrs?.poster === posterStored.src && (
              <Typography variant="body2" color="text.secondary" aria-live="polite" data-testid="rich-text-poster-stored">
                {describeStoredImage(posterStored.facts, labels.imageStored, document.documentElement.lang || "ro")}
              </Typography>
            )}
            <input
              ref={posterFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void pickPoster(file);
              }}
            />
            <Stack direction="row" spacing={1} sx={{ justifyContent: "space-between" }}>
              <Button color="error" size="small" startIcon={<DeleteIcon fontSize="small" />} onClick={() => editor?.chain().focus().deleteSelection().run()}>
                {labels.youtubeRemove}
              </Button>
              <Button
                size="small"
                startIcon={<CheckIcon fontSize="small" />}
                onClick={() => {
                  const to = editor?.state.selection.to ?? 0;
                  editor?.chain().focus().setTextSelection(to).run();
                }}
              >
                {labels.imageDone}
              </Button>
            </Stack>
          </Stack>
        </Paper>
      </Popper>
    </Box>
  );
}

/**
 * Alignment for a paragraph or a heading (§213; the owner: "centrare / aliniere elemente în rich
 * text editor").
 *
 * ## Why this is eleven lines rather than a package
 *
 * `@tiptap/extension-text-align` is exactly one `addGlobalAttributes` block and a command that
 * calls `updateAttributes`. The standing instruction is to prefer nothing over a dependency
 * (`AGENTS.md` §1.5), and §196 took the table package precisely because *that* one is selection
 * and transform work nobody should re-implement. This is an attribute.
 *
 * ## The two fences
 *
 * **`parseHTML` clamps to the closed set.** A paste from Word or Google Docs carries
 * `text-align: justify`, `start`, `end` or an inherited value, and anything but the three words
 * the schema knows would be a body the server then refuses to save — a refusal the organizer
 * meets at the end of a long edit. Anything unrecognised reads as no alignment at all.
 *
 * **`renderHTML` says nothing for the default**, so the editor's own DOM carries a
 * `text-align` declaration only where somebody chose one — the same discipline the renderer
 * keeps, and the reason the two look identical.
 */
/**
 * The table's own two choices (§263): how it is drawn, and where in a cell the text sits.
 *
 * A global attribute on the `table` node rather than a fork of `TableKit`, which is the same
 * shape `BlockAlign` uses for a paragraph's alignment and needs no package: `addGlobalAttributes`
 * is the documented way to put an attribute on a node another extension owns.
 *
 * **The default emits nothing.** `all` and `top` are what every table already looks like, so a
 * table nobody has restyled writes no attribute at all — its stored JSON stays byte-identical
 * and the editor's own default CSS applies. Only a choice away from the default reaches the DOM,
 * as `data-borders` / `data-valign`, which is what `table-layout.ts` keys the editor's rules on.
 *
 * `parseHTML` validates rather than trusting: the value comes back from the editor's own DOM on
 * an undo or a copy inside the document, and an unknown string there would become an attribute
 * the server's allowlist then refuses — a save that fails for a reason nobody can see.
 */
const TableStyle = Extension.create({
  name: "tableStyle",
  addGlobalAttributes() {
    return [
      {
        types: ["table"],
        attributes: {
          borders: {
            default: null,
            renderHTML: (attrs: Record<string, unknown>) =>
              attrs.borders === "rows" || attrs.borders === "none"
                ? { "data-borders": attrs.borders }
                : {},
            parseHTML: (element: HTMLElement) => {
              const value = element.getAttribute("data-borders");
              return value === "rows" || value === "none" ? value : null;
            },
          },
          valign: {
            default: null,
            renderHTML: (attrs: Record<string, unknown>) =>
              attrs.valign === "middle" ? { "data-valign": "middle" } : {},
            parseHTML: (element: HTMLElement) =>
              element.getAttribute("data-valign") === "middle" ? "middle" : null,
          },
          /* The line colour and the header's fill (§271), the same shape as the two above:
             only a choice away from the default reaches the DOM or the stored JSON. */
          borderColour: {
            default: null,
            renderHTML: (attrs: Record<string, unknown>) =>
              typeof attrs.borderColour === "string" && attrs.borderColour !== "default"
                ? { "data-border-colour": attrs.borderColour }
                : {},
            parseHTML: (element: HTMLElement) => {
              const value = element.getAttribute("data-border-colour");
              return (TABLE_BORDER_COLOURS as readonly string[]).includes(value ?? "") && value !== "default"
                ? value
                : null;
            },
          },
          headerFill: {
            default: null,
            renderHTML: (attrs: Record<string, unknown>) =>
              typeof attrs.headerFill === "string" && attrs.headerFill !== "default"
                ? { "data-header-fill": attrs.headerFill }
                : {},
            parseHTML: (element: HTMLElement) => {
              const value = element.getAttribute("data-header-fill");
              return (TABLE_HEADER_FILLS as readonly string[]).includes(value ?? "") && value !== "default"
                ? value
                : null;
            },
          },
        },
      },
    ];
  },
});

/**
 * What the borders control shows: the state it is in, in Material's three border glyphs (§361)
 * — the solid grid, the rows alone, and the dotted grid of a table that draws no lines. They
 * replaced the box-drawing characters "▦", "▤" and "▢", which a font draws as it likes.
 */
const TABLE_BORDER_ICON: Record<TableBorders, ComponentType<SvgIconProps>> = {
  all: BorderAllIcon,
  rows: BorderHorizontalIcon,
  none: BorderClearIcon,
};

const ALIGNABLE = ["paragraph", "heading"] as const;

const BlockAlign = Extension.create({
  name: "blockAlign",
  addGlobalAttributes() {
    return [
      {
        types: [...ALIGNABLE],
        attributes: {
          align: {
            default: null,
            renderHTML: (attrs: Record<string, unknown>) =>
              attrs.align === "center" || attrs.align === "right"
                ? { style: `text-align: ${attrs.align}` }
                : {},
            parseHTML: (element: HTMLElement) => {
              const value = element.style.textAlign;
              return value === "center" || value === "right" ? value : null;
            },
          },
        },
      },
    ];
  },
});

/**
 * The YouTube block (§110, §266): an atom, so the caret never enters it; selectable, so a click
 * opens its panel; shown as the film's thumbnail from YouTube's image host with a play mark and
 * the caption beneath — the editor is the backoffice, where a request to Google for a thumbnail
 * is the organizer's own doing, unlike a reader's page, which fetches nothing until pressed.
 *
 * **It carries the picture's two attributes since §266** — how much of the column it takes and
 * which side it sits on — and draws itself at that size here, because a film the organizer sized
 * to half the column and saw full-width in the editor is the editor lying. The width is written
 * as an inline style for the same reason the crop's is: ProseMirror owns this DOM, so there is no
 * `sx` to give it.
 */
const YoutubeNode = Node.create({
  name: "youtube",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return {
      videoId: { default: null },
      caption: { default: "" },
      // The defaults emit nothing: a film stored before §266 keeps its exact JSON.
      widthPercent: { default: 100 },
      align: { default: "block" },
      // The club's own poster (§403) — declared here so it survives the editor's round trip
      // (`getJSON`/`setContent`) instead of being dropped as an attribute Tiptap never heard of.
      poster: { default: null },
      posterSource: { default: null },
      // A club poster's size (§414), for the page's `srcset`; null for YouTube's own thumbnail.
      posterWidth: { default: null },
      posterHeight: { default: null },
      // The part of the poster the box shows (§485), drawn here as the page draws it.
      posterCrop: { default: null },
    };
  },
  parseHTML() {
    return [];
  },
  renderHTML({ node }) {
    const id = String(node.attrs.videoId ?? "");
    const percent = Number(node.attrs.widthPercent ?? 100);
    const align = String(node.attrs.align ?? "block");
    // A club-chosen poster shows here too — an organizer who picked one should see it while
    // placing the film, not YouTube's own thumbnail underneath it.
    const posterSrc = typeof node.attrs.poster === "string" && node.attrs.poster ? node.attrs.poster : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
    /*
      A cropped poster (§485) in the page's own 16∶9 window: the card frame's arithmetic, as
      `RichTextVideo` draws it, written as the inline CSS this DOM accepts. Without a crop — or a
      size to shape it from — the poster is drawn whole, as before.
    */
    const framed =
      node.attrs.posterCrop && typeof node.attrs.poster === "string" && node.attrs.poster
        ? cardFrameGeometry({ crop: node.attrs.posterCrop as ImageCrop, width: node.attrs.posterWidth, height: node.attrs.posterHeight })
        : null;
    const poster: [string, Record<string, string>, ...unknown[]] = framed
      ? [
          "div",
          { style: `${cropWindowCss(framed.geometry)};border-radius:4px` },
          ["img", { src: posterSrc, alt: "", style: cropImageCss(framed.geometry) }],
        ]
      : ["img", { src: posterSrc, alt: "", style: "display:block;width:100%;border-radius:4px" }];
    /*
      The page's geometry, in the one form this DOM accepts. A floated film gets the gutter the
      text wraps against on its inner side, which is what `imageFigureSx` does with `mr`/`ml`.
    */
    const box = [
      "position:relative",
      `width:${percent}%`,
      "max-width:100%",
      align === "block" ? "margin:8px auto" : align === "left" ? "float:left;margin:8px 24px 8px 0" : "float:right;margin:8px 0 8px 24px",
    ].join(";");
    return [
      "div",
      { class: "rt-youtube", "data-youtube": id, "data-width": String(percent), "data-align": align, style: box },
      poster,
      ["span", { style: "position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);font-size:40px;color:#fff;text-shadow:0 0 8px #000" }, "▶"],
      ["div", { style: "font-size:0.875rem;color:#666;text-align:center;margin-top:4px" }, String(node.attrs.caption ?? "")],
    ];
  },
});

/**
 * The shape a new picture goes in with (§454) — an upload's, and since §485 a picture taken from
 * the gallery too, one state for both so the choice made in one is the choice in the other. A
 * crop of the stored photograph, never its pixels. 44 pixels tall: a thumb presses these.
 */
function UploadShapeChoice({
  value,
  onChange,
  labels,
  testId,
}: {
  value: CropPreset;
  onChange: (next: CropPreset) => void;
  labels: { presets: string; preset: Record<CropPreset, string>; help: string };
  testId: string;
}) {
  return (
    <Box data-testid={testId}>
      <Typography component="span" variant="body2" sx={{ display: "block", fontWeight: 600, mb: 0.5 }}>
        {labels.presets}
      </Typography>
      <ToggleButtonGroup
        exclusive
        size="small"
        value={value}
        onChange={(_event, next: CropPreset | null) => {
          if (next !== null) onChange(next);
        }}
        aria-label={labels.presets}
        sx={{ flexWrap: "wrap" }}
      >
        {CROP_PRESETS.map((preset) => (
          <ToggleButton key={preset} value={preset} sx={{ minWidth: 44, minHeight: 44, px: 1 }}>
            {labels.preset[preset]}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
        {labels.help}
      </Typography>
    </Box>
  );
}

/** How many pictures the document holds with nothing for a screen reader to say. */
function countMissingAlt(doc: unknown): number {
  const content = (doc as { content?: { type?: string; attrs?: { alt?: unknown } }[] })?.content ?? [];
  return content.filter((node) => node.type === "image" && !String(node.attrs?.alt ?? "").trim()).length;
}

/**
 * Words in a piece of text: runs of anything that is not a space.
 *
 * Deliberately not Tiptap's `CharacterCount`, which is another extension to install and
 * configure for a number this line computes exactly as well (§1.5: prefer nothing).
 */
function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed === "" ? 0 : trimmed.split(/\s+/).length;
}

/**
 * After a refused submit the body comes back as it was typed (`DECISIONS.md` §315): the
 * recalled JSON is the document, keyed on the answer so Tiptap re-mounts from it rather than
 * keep what it held before the press. With nothing recalled this is the island as it was.
 *
 * `override` is a document that arrived after the refusal and wins over the recalled one — a
 * translation filled into a fold that was still shut (`LazyRichTextEditor`, §464). Without it the
 * fold would open on the recalled English, and its hidden value would post that old text.
 */
export default function RichTextEditor({
  override,
  ...props
}: ComponentProps<typeof RichTextEditorIsland> & { override?: RichTextDoc | null }) {
  const recall = useRecall();
  const recalled = recall.value(props.name);
  const initialBody = override
    ? override
    : recalled === undefined
      ? props.initialBody
      : recalledJson(recalled, props.initialBody);
  return <RichTextEditorIsland key={recall.generation} {...props} initialBody={initialBody} />;
}
