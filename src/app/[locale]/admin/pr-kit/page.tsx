import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import {
  coverFileName,
  FACEBOOK_COVER,
  KIT_PUBLIC_PATH,
  LOGO_FORMATS,
  LOGO_INK_GROUND,
  type LogoGround,
  type LogoInk,
  type LogoPiece,
  logoFileName,
  logoGrounds,
  logoStyles,
  type LogoStyle,
  logoVariants,
  partVariants,
  rgbOf,
  shownAddress,
  type StickerSheetKey,
  V1_LOGO_FILES,
} from "@/modules/pr-kit/domain/kit";
import CoverMaker from "@/modules/pr-kit/ui/CoverMaker";
import LogoTile, { type LogoTileFace } from "@/modules/pr-kit/ui/LogoTile";
import Watermarker from "@/modules/pr-kit/ui/Watermarker";
import { WATERMARK_PLACES } from "@/modules/pr-kit/domain/watermark";
import { canOpenPrKit } from "@/modules/staff-identity/domain/roles";
import { requireStaff } from "@/modules/staff-identity/session";
import { env } from "@/shared/config/env";
import GlyphButton from "@/shared/ui/GlyphButton";
import { HEADING_SX } from "@/shared/ui/heading-scale";
import Panel from "@/shared/ui/Panel";
import { LOGO_PARTS, PALETTE, PREVIOUS_LOGO_KIT } from "@/theme/brand";

type Props = { params: Promise<{ locale: string }> };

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

/** The «V1» shapes, by their words in the catalogue: its files' word to the shape's name. */
const V1_SHAPE_WORDS = { logo: "lockup", mountains: "mountains" } as const;


/**
 * «PR Kit» (§1015; the owner, 2026-11-20: «also put them in the backoffice website and call it "PR Kit" so we can download it
 * at any time»): the club's logo files, the sticker sheets and the YouTube poster, and the club's colour for a print shop — for
 * the Organizer and the Administrators since §1097 (the owner, 2026-12-09: «Volunteers should not be able to see the PR kit, just
 * the admins and organizers»; `canOpenPrKit`), asserted here and again by every route a link below leads to
 * (`modules/pr-kit/http.ts`, BR-REQ-060-01).
 *
 * **The logo** (§1098): the club's logo as `yarn brand:assets` writes it from the club's own files — the whole logo and its emblem —
 * and below it, folded, the logo before it as «Logo V1 — învechit», its files as they were (`club.json`'s `logo.previousKit`; a
 * club without one has no fold). The team's undertaking (§1006) stands
 * in front of it as in front of every page: `requireStaff` sends a colleague who owes it there.
 *
 * Nothing else here writes: every link is a GET that hands a file out. The logo's tiles (`LogoTile`) show the kit's own SVGs — the
 * white one on a checkerboard, or on the club's colour with its tick (§1046) — read straight from the public `/brand/kit/` — the club's public logo, open to anybody, which the logo route
 * hands out only as an attachment under its slug name; the sticker sheets and the poster are drawn on request. The poster is
 * offered only while the club's YouTube address is set (`CLUB_YOUTUBE_URL`); until then one line says where it is set.
 */
export default async function PrKitPage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const actor = await requireStaff();
  if (!canOpenPrKit(actor.role)) notFound();

  const t = await getTranslations("Admin");
  const youtube = env.CLUB_YOUTUBE_URL;
  const [red, green, blue] = rgbOf(PALETTE.primary);
  /**
   * A tile on one ground: its name, its picture and its three files. Transparent, the white one lies on the checkerboard (§1046)
   * and the others on white, the ground they are meant for; on the club's colour, the white one's own `-on-primary` files.
   */
  const face = (shape: LogoPiece, ink: LogoInk, ground: LogoGround, style: LogoStyle = "colour"): LogoTileFace => {
    // A part of the lockup (§1119) is named in the club's own words, `club.json`'s `logo.parts`.
    const part = LOGO_PARTS.find(({ key }) => key === shape);
    const words = { shape: part ? part.name[locale === "en" ? "en" : "ro"] : t(`prKit.logo.shape.${shape as "lockup" | "emblem"}`), ink: t(`prKit.logo.ink.${ink}`) };
    const named = ground === "primary" ? t("prKit.logo.tileOnPrimary", words) : t("prKit.logo.tile", words);
    const name = style === "mono" ? t("prKit.logo.tileMono", { name: named }) : named;
    return {
      name,
      preview: `${KIT_PUBLIC_PATH}/${logoFileName(shape, ink, "svg", undefined, ground, style)}`,
      ground: ground === "primary" ? LOGO_INK_GROUND.white : ink === "white" ? null : LOGO_INK_GROUND[ink],
      downloads: LOGO_FORMATS.map((format) => ({
        format,
        href: `/api/admin/pr-kit/logo/${logoFileName(shape, ink, format, undefined, ground, style)}`,
        text: t(`prKit.logo.format.${format}`),
        label: t("prKit.logo.download", { name, format: t(`prKit.logo.format.${format}`) }),
      })),
    };
  };
  /**
   * A tile's two ticks (§1046, §1120): the white also on the club's colour, and every ink but the black also in one colour — the
   * logo as the club drew it first, its trail, waypoints and altitude in black.
   */
  const ticks = (shape: LogoPiece, ink: LogoInk) => {
    const onColour = logoGrounds(ink).includes("primary");
    return {
      face: face(shape, ink, "none"),
      onPrimary: onColour ? { face: face(shape, ink, "primary"), tick: t("prKit.logo.onPrimary") } : undefined,
      mono: logoStyles(ink).includes("mono")
        ? { face: face(shape, ink, "none", "mono"), onPrimary: onColour ? face(shape, ink, "primary", "mono") : undefined, tick: t("prKit.logo.mono") }
        : undefined,
    };
  };
  /**
   * A «V1» tile on one ground: its picture and its two files as they lie in `PREVIOUS_LOGO_KIT`, saved as «…-v1-…» (§1098). Its
   * blue is the old one, not the club's: said so, and its file on colour shown on its own ground, never framed in today's blue.
   */
  const v1Face = (kit: string, file: (typeof V1_LOGO_FILES)[number]): LogoTileFace => {
    const ink = file.ink === "primary" ? t("prKit.logo.v1Ink") : t(`prKit.logo.ink.${file.ink}`);
    const words = { shape: t(`prKit.logo.shape.${V1_SHAPE_WORDS[file.word]}`), ink };
    const name = file.ground === "primary" ? t("prKit.logo.v1TileOnPrimary", words) : t("prKit.logo.tile", words);
    return {
      name,
      preview: `${kit}/${file.svg}`,
      ground: file.ground === "primary" || file.ink === "white" ? null : LOGO_INK_GROUND[file.ink],
      downloads: (["svg", "png"] as const).map((format) => ({
        format,
        href: `${kit}/${file[format]}`,
        download: file.saveAs[format],
        text: t(`prKit.logo.format.${format}`),
        label: t("prKit.logo.download", { name, format: t(`prKit.logo.format.${format}`) }),
      })),
    };
  };
  // A local binding, so the narrowing below reaches the tiles' callbacks.
  const previousKit = PREVIOUS_LOGO_KIT;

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

      <Panel glyph="prLogo" title={t("prKit.logo.title")} intro={t("prKit.logo.intro")} introMore={t("prKit.logo.introMore")} collapsible id="logo" data-testid="pr-kit-logo">
        <Box sx={TILES_SX}>
          {logoVariants().map(({ shape, ink }) => (
            <LogoTile
              key={`${shape}-${ink}`}
              shape={shape}
              ink={ink}
              {...ticks(shape, ink)}
              // Ticked on arrival (§1100; the owner, 2026-12-10: «vreau sa fie bifat cu fundal»): the white logo on the club's colour.
              startOnPrimary
            />
          ))}
        </Box>
        {/* The Facebook cover (the owner, 2026-12-11: «I need to be able to set extra padding»): drawn in the browser, margin and all. */}
        <Box data-testid="pr-kit-cover" sx={{ mt: 2, borderTop: 1, borderColor: "divider", pt: 2 }}>
          <Typography sx={{ fontWeight: 500 }}>{t("prKit.cover.title")}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            {t("prKit.cover.what", FACEBOOK_COVER)}
          </Typography>
          <CoverMaker
            logo={`${KIT_PUBLIC_PATH}/${logoFileName("lockup", "white", "svg", undefined, "primary")}`}
            ground={LOGO_INK_GROUND.white}
            fileName={coverFileName()}
            words={{
              picture: t("prKit.cover.picture"),
              margin: t("prKit.cover.margin"),
              download: t("prKit.cover.download"),
              downloadLabel: t("prKit.cover.downloadLabel"),
            }}
          />
        </Box>
      </Panel>

      {/* The lockup's parts on their own (§1119; the owner, 2026-12-17: «download just the runners, individual and combined and just the mountains»). */}
      {LOGO_PARTS.length > 0 && (
        <Panel glyph="prLogo" title={t("prKit.parts.title")} intro={t("prKit.parts.intro")} collapsible id="logo-parts" data-testid="pr-kit-logo-parts">
          <Box sx={TILES_SX}>
            {partVariants().map(({ shape, ink }) => (
              <LogoTile
                key={`${shape}-${ink}`}
                shape={shape}
                ink={ink}
                {...ticks(shape, ink)}
                startOnPrimary
              />
            ))}
          </Box>
        </Panel>
      )}

      {/* The watermark (§1115; the owner, 2026-12-17: «watermark stuff but in memory»): a photo from the device, the logo on it, saved back — nothing uploaded. */}
      <Panel glyph="prLogo" title={t("prKit.watermark.title")} intro={t("prKit.watermark.intro")} id="watermark" data-testid="pr-kit-watermark-panel">
        <Watermarker
          logos={(["white", "primary", "black"] as const).flatMap((ink) =>
            (["lockup", "emblem"] as const).map((shape) => ({
              name: t("prKit.logo.tile", { shape: t(`prKit.logo.shape.${shape}`), ink: t(`prKit.logo.ink.${ink}`) }),
              // In one colour (§1120): a watermark is one ink, as it was before the logo had a colour version.
              src: `${KIT_PUBLIC_PATH}/${logoFileName(shape, ink, "svg", undefined, "none", ink === "black" ? "colour" : "mono")}`,
            })),
          )}
          words={{
            choose: t("prKit.watermark.choose"),
            none: t("prKit.watermark.none"),
            picture: t("prKit.watermark.picture"),
            logo: t("prKit.watermark.logo"),
            place: t("prKit.watermark.place"),
            places: Object.fromEntries(WATERMARK_PLACES.map((place) => [place, t(`prKit.watermark.places.${place}`)])) as Record<(typeof WATERMARK_PLACES)[number], string>,
            size: t("prKit.watermark.size"),
            opacity: t("prKit.watermark.opacity"),
            download: t("prKit.watermark.download"),
            downloadLabel: t("prKit.watermark.downloadLabel"),
          }}
        />
      </Panel>

      {previousKit && (
        <Panel glyph="prLogo" title={t("prKit.logo.v1Title")} intro={t("prKit.logo.v1Intro")} collapsible id="logo-v1" data-testid="pr-kit-logo-v1">
          <Box sx={TILES_SX}>
            {V1_LOGO_FILES.filter(({ ground }) => ground === "none").map((file) => {
              const onPrimary = V1_LOGO_FILES.find((other) => other.word === file.word && other.ink === file.ink && other.ground === "primary");
              return (
                <LogoTile
                  key={`${file.word}-${file.ink}`}
                  shape={file.word}
                  ink={file.ink}
                  face={v1Face(previousKit, file)}
                  onPrimary={onPrimary ? { face: v1Face(previousKit, onPrimary), tick: t("prKit.logo.v1OnPrimary") } : undefined}
                  startOnPrimary
                />
              );
            })}
          </Box>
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
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
          {t("prKit.colours.paper")}
        </Typography>
      </Panel>
    </Stack>
  );
}
