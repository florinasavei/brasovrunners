import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { CLUB_TIME_ZONE, formatDay } from "@/i18n/dates";
import { routing } from "@/i18n/routing";
import {
  KIT_PUBLIC_PATH,
  LOGO_FORMATS,
  LOGO_INK_GROUND,
  type LogoGround,
  type LogoInk,
  type LogoShape,
  logoFileName,
  logoGrounds,
  logoVariants,
  rgbOf,
  shownAddress,
  type StickerSheetKey,
} from "@/modules/pr-kit/domain/kit";
import { UPLOADED_SHAPES, type UploadedShape } from "@/modules/pr-kit/domain/uploaded-logo";
import LogoArchiveUpload from "@/modules/pr-kit/ui/LogoArchiveUpload";
import LogoTile, { type LogoTileFace } from "@/modules/pr-kit/ui/LogoTile";
import { kitLogoForPrint, type UploadedLogoSet, uploadedLogoSet } from "@/modules/pr-kit/uploaded-logo";
import { canOpenPrKit, canUploadPrKitLogo } from "@/modules/staff-identity/domain/roles";
import { requireStaff } from "@/modules/staff-identity/session";
import { env } from "@/shared/config/env";
import GlyphButton from "@/shared/ui/GlyphButton";
import { HEADING_SX } from "@/shared/ui/heading-scale";
import Panel from "@/shared/ui/Panel";
import { PALETTE, PR_KIT_COLOURS } from "@/theme/brand";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ prKitError?: string }> };

export const dynamic = "force-dynamic";

/** Each sheet's words in the catalogue, by the sheet's key. */
const SHEET_WORDS = {
  "qr-12": "qr12",
  "qr-24": "qr24",
  "logo-12": "logo12",
  "logo-24": "logo24",
  "logo-40": "logo40",
  "logo-12-primary": "logo12Primary",
} as const satisfies Record<StickerSheetKey, string>;

/** The two groups of sheets, in the page's order: a code to the site, then the logo alone. */
const SHEET_GROUPS: ReadonlyArray<{ words: "withCode" | "logoOnly"; sheets: readonly StickerSheetKey[] }> = [
  { words: "withCode", sheets: ["qr-12", "qr-24"] },
  { words: "logoOnly", sheets: ["logo-12", "logo-24", "logo-40", "logo-12-primary"] },
];

/** A link a thumb must hit (BR-REQ-041-01 criterion 6). */
const TARGET_SX = { minHeight: 44, minWidth: 44 } as const;

/** The tiles' grid: one column on a phone, two, then three. */
const TILES_SX = { display: "grid", gap: 2, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(3, minmax(0, 1fr))" } } as const;

/** The uploaded logo's tiles, in the page's order: blue, white (with its white-on-blue), black. */
const UPLOADED_INKS = ["primary", "white", "black"] as const;

/** The uploaded logo's shapes, by their words in the catalogue. */
const UPLOADED_SHAPE_WORDS = { lockup: "lockup", emblem: "emblem" } as const satisfies Record<UploadedShape, string>;

/**
 * «PR Kit» (§1015; the owner, 2026-11-20: «also put them in the backoffice website and call it "PR Kit" so we can download it
 * at any time»): the club's logo files, the sticker sheets and the YouTube poster, and the club's colour for a print shop — for
 * the Organizer and the Administrators since §1096 (the owner, 2026-12-09: «Volunteers should not be able to see the PR kit, just
 * the admins and organizers»; `canOpenPrKit`), asserted here and again by every route a link below leads to
 * (`modules/pr-kit/http.ts`, BR-REQ-060-01).
 *
 * **The private logo** (§1096): once an Administrator uploaded the designer's archive (`LogoArchiveUpload`, the Administrators
 * alone), its tiles lead the page as «Logo V2» — previews and downloads through the signed-in logo route, never a public address —
 * and the club's public logo folds below as «Logo V1 — învechit». Until then the page is as it was, the upload under the logo. The team's undertaking (§1006) stands
 * in front of it as in front of every page: `requireStaff` sends a colleague who owes it there.
 *
 * Nothing else here writes: every link is a GET that hands a file out. The logo's tiles (`LogoTile`) show the kit's own SVGs — the
 * white one on a checkerboard, or on the club's colour with its tick (§1046) — read straight from the public `/brand/kit/` — the club's public logo, open to anybody, which the logo route
 * hands out only as an attachment under its slug name; the sticker sheets and the poster are drawn on request. The poster is
 * offered only while the club's YouTube address is set (`CLUB_YOUTUBE_URL`); until then one line says where it is set.
 */
export default async function PrKitPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const actor = await requireStaff();
  if (!canOpenPrKit(actor.role)) notFound();

  const t = await getTranslations("Admin");
  const { prKitError } = await searchParams;
  const errorCode = prKitError && /^[A-Z_]{1,48}$/.test(prKitError) && t.has(`errors.${prKitError}`) ? prKitError : null;
  const db = getDb();
  const uploaded = await uploadedLogoSet(db);
  // The uploaded logo's own blue, for the print shop: read from its blue file, as the stickers draw it.
  const uploadedInk = uploaded ? (await kitLogoForPrint(db)).ink : null;
  const mayUpload = canUploadPrKitLogo(actor.role);
  const youtube = env.CLUB_YOUTUBE_URL;
  const [red, green, blue] = rgbOf(PALETTE.primary);
  /**
   * A tile on one ground: its name, its picture and its three files. Transparent, the white one lies on the checkerboard (§1046)
   * and the others on white, the ground they are meant for; on the club's colour, the white one's own `-on-primary` files.
   */
  const face = (shape: LogoShape, ink: LogoInk, ground: LogoGround): LogoTileFace => {
    const words = { shape: t(`prKit.logo.shape.${shape}`), ink: t(`prKit.logo.ink.${ink}`) };
    const name = ground === "primary" ? t("prKit.logo.tileOnPrimary", words) : t("prKit.logo.tile", words);
    return {
      name,
      preview: `${KIT_PUBLIC_PATH}/${logoFileName(shape, ink, "svg", undefined, ground)}`,
      ground: ground === "primary" ? LOGO_INK_GROUND.white : ink === "white" ? null : LOGO_INK_GROUND[ink],
      downloads: LOGO_FORMATS.map((format) => ({
        format,
        href: `/api/admin/pr-kit/logo/${logoFileName(shape, ink, format, undefined, ground)}`,
        text: t(`prKit.logo.format.${format}`),
        label: t("prKit.logo.download", { name, format: t(`prKit.logo.format.${format}`) }),
      })),
    };
  };
  /**
   * A tile of the uploaded logo on one ground: its picture and its files through the signed-in logo route, by their kept names —
   * the SVG, the PNG, and the PDF the route draws from the SVG. Null when the set lacks it, which the upload's check never lets be.
   */
  const uploadedFace = (set: UploadedLogoSet, shape: UploadedShape, ink: LogoInk, ground: LogoGround): LogoTileFace | null => {
    const fileOf = (fileFormat: "svg" | "png") => set.files.find((file) => file.shape === shape && file.ink === ink && file.ground === ground && file.format === fileFormat);
    const svg = fileOf("svg");
    const png = fileOf("png");
    if (!svg || !png) return null;
    const words = { shape: t(`prKit.logo.shape.${UPLOADED_SHAPE_WORDS[shape]}`), ink: t(`prKit.logo.ink.${ink}`) };
    const name = ground === "primary" ? t("prKit.logo.tileOnPrimary", words) : t("prKit.logo.tile", words);
    const names = { svg: svg.fileName, png: png.fileName, pdf: svg.fileName.replace(/\.svg$/i, ".pdf") };
    return {
      name,
      preview: `/api/admin/pr-kit/logo/${encodeURIComponent(svg.fileName)}`,
      // The white-on-blue file carries its own blue ground; the white alone lies on the checkerboard.
      ground: ink === "white" && ground === "none" ? null : PR_KIT_COLOURS.paper,
      downloads: LOGO_FORMATS.map((fileFormat) => ({
        format: fileFormat,
        href: `/api/admin/pr-kit/logo/${encodeURIComponent(names[fileFormat])}`,
        text: t(`prKit.logo.format.${fileFormat}`),
        label: t("prKit.logo.download", { name, format: t(`prKit.logo.format.${fileFormat}`) }),
      })),
    };
  };
  const v1Tiles = (
    <Box sx={TILES_SX}>
      {logoVariants().map(({ shape, ink }) => (
        <LogoTile
          key={`${shape}-${ink}`}
          shape={shape}
          ink={ink}
          face={face(shape, ink, "none")}
          onPrimary={logoGrounds(ink).includes("primary") ? { face: face(shape, ink, "primary"), tick: t("prKit.logo.onPrimary") } : undefined}
        />
      ))}
    </Box>
  );
  const upload = mayUpload ? (
    <Box sx={{ mt: 2, pt: 2, borderTop: 1, borderColor: "divider" }}>
      <Typography component="h3" variant="h2" sx={HEADING_SX[3]}>
        {t(uploaded ? "prKit.logo.upload.replaceTitle" : "prKit.logo.upload.title")}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25, mb: 1 }}>
        {t("prKit.logo.upload.intro")}
      </Typography>
      <LogoArchiveUpload
        locale={locale}
        words={{ choose: t("prKit.logo.upload.choose"), chooseAgain: t("prKit.logo.upload.chooseAgain"), none: t("prKit.logo.upload.none"), submit: t("prKit.logo.upload.submit") }}
      />
    </Box>
  ) : null;

  return (
    <Stack spacing={3} data-testid="pr-kit">
      <Box>
        <Typography variant="h2" sx={HEADING_SX.title}>
          {t("prKit.title")}
        </Typography>
        <Typography color="text.secondary" sx={{ mt: 0.5 }}>
          {t("prKit.intro")}
        </Typography>
      </Box>

      {errorCode && <Alert severity="error">{t(`errors.${errorCode}`)}</Alert>}

      {uploaded ? (
        <>
          <Panel
            glyph="prLogo"
            title={t("prKit.logo.titleVersion", { version: uploaded.version.toUpperCase() })}
            intro={t("prKit.logo.privateIntro")}
            introMore={t("prKit.logo.privateMore")}
            aside={t("prKit.logo.uploadedOn", { date: formatDay(uploaded.uploadedAt, { locale, timeZone: CLUB_TIME_ZONE }) })}
            id="logo"
            data-testid="pr-kit-logo"
          >
            <Box sx={TILES_SX}>
              {UPLOADED_SHAPES.flatMap((shape) =>
                UPLOADED_INKS.map((ink) => {
                  const shown = uploadedFace(uploaded, shape, ink, "none");
                  if (!shown) return null;
                  const onPrimary = ink === "white" ? uploadedFace(uploaded, shape, ink, "primary") : null;
                  return (
                    <LogoTile
                      key={`${shape}-${ink}`}
                      shape={shape}
                      ink={ink}
                      face={shown}
                      onPrimary={onPrimary ? { face: onPrimary, tick: t("prKit.logo.onPrimary") } : undefined}
                    />
                  );
                }),
              )}
            </Box>
            {upload}
          </Panel>
          <Panel glyph="prLogo" title={t("prKit.logo.v1Title")} intro={t("prKit.logo.v1Intro")} collapsible id="logo-v1" data-testid="pr-kit-logo-v1">
            {v1Tiles}
          </Panel>
        </>
      ) : (
        <Panel glyph="prLogo" title={t("prKit.logo.title")} intro={t("prKit.logo.intro")} introMore={t("prKit.logo.introMore")} id="logo" data-testid="pr-kit-logo">
          {v1Tiles}
          {upload}
        </Panel>
      )}

      <Panel glyph="prStickers" title={t("prKit.stickers.title")} intro={t("prKit.stickers.intro")} introMore={t("prKit.stickers.introMore")} id="stickers" data-testid="pr-kit-stickers">
        <Stack spacing={2.5}>
          {SHEET_GROUPS.map((group) => (
            <Box key={group.words}>
              <Typography component="h3" variant="h2" sx={HEADING_SX[3]}>
                {t(`prKit.stickers.${group.words}`)}
              </Typography>
              {group.words === "withCode" && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25, overflowWrap: "anywhere" }}>
                  {t("prKit.stickers.codeTo", { address: shownAddress(env.APP_BASE_URL) })}
                </Typography>
              )}
              <Stack spacing={1} sx={{ mt: 1 }}>
                {group.sheets.map((sheet) => {
                  const words = SHEET_WORDS[sheet];
                  return (
                    <Stack
                      key={sheet}
                      direction={{ xs: "column", sm: "row" }}
                      data-testid="pr-kit-sheet"
                      data-sheet={sheet}
                      sx={{ gap: 1, alignItems: { sm: "center" }, justifyContent: "space-between", borderTop: 1, borderColor: "divider", pt: 1 }}
                    >
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 500 }}>{t(`prKit.stickers.sheet.${words}`)}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          {t(`prKit.stickers.what.${words}`)}
                        </Typography>
                      </Box>
                      <GlyphButton
                        icon="pdf"
                        href={`/api/admin/pr-kit/stickers/${sheet}`}
                        variant="outlined"
                        size="small"
                        sx={{ ...TARGET_SX, alignSelf: { xs: "flex-start", sm: "center" }, flexShrink: 0 }}
                        aria-label={t("prKit.stickers.downloadLabel", { name: `${t(`prKit.stickers.sheet.${words}`)} — ${t(`prKit.stickers.what.${words}`)}` })}
                      >
                        {t("prKit.stickers.download")}
                      </GlyphButton>
                    </Stack>
                  );
                })}
              </Stack>
            </Box>
          ))}
        </Stack>
      </Panel>

      <Panel glyph="prPoster" title={t("prKit.poster.title")} intro={t("prKit.poster.intro")} id="poster" data-testid="pr-kit-poster">
        {youtube ? (
          <Stack spacing={1} sx={{ alignItems: "flex-start" }}>
            <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
              {t("prKit.poster.codeTo", { address: shownAddress(youtube) })}
            </Typography>
            <GlyphButton icon="pdf" href={`/api/admin/pr-kit/poster?locale=${locale}`} variant="outlined" size="small" sx={TARGET_SX} data-testid="pr-kit-poster-download">
              {t("prKit.poster.download")}
            </GlyphButton>
          </Stack>
        ) : (
          <Typography variant="body2" data-testid="pr-kit-poster-unset" sx={{ overflowWrap: "anywhere" }}>
            {t("prKit.poster.unset")}
          </Typography>
        )}
      </Panel>

      <Panel glyph="prColours" title={t("prKit.colours.title")} intro={t("prKit.colours.intro")} id="colours" data-testid="pr-kit-colours">
        <Stack direction="row" sx={{ gap: 2, alignItems: "center" }}>
          <Box aria-hidden sx={{ width: 56, height: 56, flexShrink: 0, borderRadius: 1, bgcolor: PALETTE.primary, border: 1, borderColor: "divider" }} />
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 500 }}>{t("prKit.colours.primary")}</Typography>
            <Typography variant="body2" sx={{ fontFamily: "monospace" }} data-testid="pr-kit-colour-hex">
              {t("prKit.colours.hex", { hex: PALETTE.primary.toUpperCase() })}
            </Typography>
            <Typography variant="body2" sx={{ fontFamily: "monospace" }} data-testid="pr-kit-colour-rgb">
              {t("prKit.colours.rgb", { r: red, g: green, b: blue })}
            </Typography>
          </Box>
        </Stack>
        {uploaded && uploadedInk && (
          <Stack direction="row" sx={{ gap: 2, alignItems: "center", mt: 2 }} data-testid="pr-kit-colour-uploaded">
            <Box aria-hidden sx={{ width: 56, height: 56, flexShrink: 0, borderRadius: 1, bgcolor: uploadedInk, border: 1, borderColor: "divider" }} />
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontWeight: 500 }}>{t("prKit.colours.uploaded", { version: uploaded.version.toUpperCase() })}</Typography>
              <Typography variant="body2" sx={{ fontFamily: "monospace" }}>
                {t("prKit.colours.hex", { hex: uploadedInk.toUpperCase() })}
              </Typography>
              <Typography variant="body2" sx={{ fontFamily: "monospace" }}>
                {t("prKit.colours.rgb", { r: rgbOf(uploadedInk)[0], g: rgbOf(uploadedInk)[1], b: rgbOf(uploadedInk)[2] })}
              </Typography>
            </Box>
          </Stack>
        )}
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
          {t("prKit.colours.paper")}
        </Typography>
      </Panel>
    </Stack>
  );
}
