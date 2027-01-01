import { HIGH_WEB_MAX, LOW_WEB_MAX, ORIGINAL_WEB_MAX, WEB_MAX } from "./limits";

/**
 * The widths a picture is stored at, and how a page asks for the right one (§414).
 *
 * **Nothing but `limits.ts` imported, on purpose** — the same rule as `limits.ts` itself
 * (§178): the browser half of the upload reads `parseImageQuality`, the server's pipeline reads
 * `ladderWidths`, and the public pages read `pictureSrcSet` / `pictureSizes`. Anything that
 * needs `sharp` or the environment lives elsewhere.
 *
 * ## Why a ladder
 *
 * A stored picture had two files: `web` (2400px on its long side, WebP 88) and `thumb` (640px).
 * Every page drew `web` whatever it was drawn at — a 320-pixel phone downloaded 380 KB to show
 * a picture 1100 physical pixels wide — and every place that drew `thumb` drew it wider than it
 * is on a phone with a 3× screen (an album cover across a 390-pixel phone is 1074 physical
 * pixels of a 640-pixel file). The owner's word for the second one is "super pixelated".
 *
 * So a picture is stored at the widths the site actually draws it at, 1× and 2× (3× on a
 * phone): `LADDER_WIDTHS` below every master narrower than 0.9 of it, plus the master itself,
 * and every public `<img>` carries `srcset` and `sizes` so the browser takes the smallest file
 * at least as wide as the picture is drawn (a listing card on a dense phone asks for two thirds of
 * that: `DENSE_PHONE`, §1141). A rung is never wider than the master — nothing is
 * enlarged — and the master is `web.webp`, exactly as before, so every address already stored in
 * a body keeps working.
 */

/**
 * The four choices beside every upload, smallest first (§437; §414 had two): «Minimă» (`low`),
 * «Medie» (`normal`), «Mare» (`high`) and «Originală» (`original`). The two words §414 sent keep
 * their meaning — `normal` is still the default and what an old client sends, `high` still keeps
 * 4000 pixels — so a request from a tab opened before this change stores exactly what it did.
 */
export const IMAGE_QUALITIES = ["low", "normal", "high", "original"] as const;
export type ImageQuality = (typeof IMAGE_QUALITIES)[number];
export const DEFAULT_IMAGE_QUALITY: ImageQuality = "normal";

/**
 * The quality a request asked for, or `null` when it asked for something that is not one.
 *
 * Absent (a client from before §414, a test that posts only a file) is the default; anything
 * else must be one of the four words — the server never guesses what `"hd"` or `"max"` meant.
 */
export function parseImageQuality(value: unknown): ImageQuality | null {
  if (value === null || value === undefined || value === "") return DEFAULT_IMAGE_QUALITY;
  return typeof value === "string" && (IMAGE_QUALITIES as readonly string[]).includes(value)
    ? (value as ImageQuality)
    : null;
}

/**
 * The rungs, in CSS pixels × device pixels. 480 and 640 are a gallery tile and a card on a phone
 * at 2× and 3×; 960 and 1280 a phone's full column at 3× and a laptop's half column at 2×; 1600
 * and 1920 a laptop's full column at 1.5× and 2×. The master (≤ 2400 at «Medie») is the
 * widest screen's. Each rung is at most 1.5× the one below, so the browser never downloads more
 * than half again what it draws.
 *
 * 2400 is a rung only under a master at «Mare» (up to `HIGH_WEB_MAX`, 4000; §414): a
 * «Medie» master is at most 2400 and so never gets it (`ladderWidths` keeps rungs under 0.9 of
 * the master), and a 4000-pixel poster is not what a laptop at 2× has to download — it takes
 * the same 2400 file a «Medie» picture's master is, and only a screen wider than that takes
 * the whole master.
 *
 * 3200 is a rung only under a master wider than `HIGH_WEB_MAX` (§437) — that is, only under an
 * «Originală», which is the one choice that can store more than 4000 pixels. Without it the event
 * page's widest column on a laptop at 2× (2976 physical pixels) skipped from the 2400 rung
 * straight to a 6000-pixel master of several megabytes. A «Mare» master of 3556–4000 pixels does
 * **not** get it, and must not: the srcset is built at render time from the master's width, and
 * every such master stored since §414 was stored without a 3200 file — naming one would be a
 * broken picture (`isLadderKeyPrefix`).
 */
export const LADDER_WIDTHS = [480, 640, 960, 1280, 1600, 1920, 2400, 3200] as const;

/** The rung that exists only under an «Originală» master (§437). */
const ORIGINAL_ONLY_RUNG = 3200;

const MASTER_MAX_EDGE: Record<ImageQuality, number> = {
  low: LOW_WEB_MAX,
  normal: WEB_MAX,
  high: HIGH_WEB_MAX,
  original: ORIGINAL_WEB_MAX,
};

/** The master's long side for a choice (§414, §437): what `images.ts` resizes to. */
export function masterMaxEdge(quality: ImageQuality): number {
  return MASTER_MAX_EDGE[quality];
}

/**
 * The rungs stored below a master of this width: those narrower than 0.9 of it. A 1725-pixel
 * portrait gets 480…1280, not a 1600 that would be the master again for 7% fewer bytes. The 3200
 * rung only under a master wider than `HIGH_WEB_MAX` (an «Originală»; see `LADDER_WIDTHS`).
 */
export function ladderWidths(masterWidth: number): number[] {
  return LADDER_WIDTHS.filter(
    (width) => width < masterWidth * 0.9 && (width !== ORIGINAL_ONLY_RUNG || masterWidth > HIGH_WEB_MAX),
  );
}

/** The widest file the browser can take below the master, or `null` when the master is alone. */
export function topRungWidth(masterWidth: number): number | null {
  return ladderWidths(masterWidth).at(-1) ?? null;
}

/**
 * Whether an asset was stored with a ladder, read from its key prefix alone.
 *
 * The prefix is a UUID, and one minted since §414 is **version 8** — RFC 9562's version for
 * "vendor-specific" layouts — where every older one is a version 4 from `randomUUID()`. The body
 * renderer has nothing but the picture's address (a body is JSON; the page does not ask the
 * database about each picture in it), so the fact "this picture has smaller siblings" has to be
 * in the address, and the version digit is the one place in it that can carry a fact without
 * changing its shape — the body schema's `/<36 hex>/web.webp` still matches, and no stored body
 * or column changes. A picture from before is drawn exactly as it was: one `src`, no `srcset`,
 * because a `srcset` naming files that do not exist is a broken picture, not a fallback.
 */
export function isLadderKeyPrefix(keyPrefix: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[8a][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(keyPrefix);
}

/**
 * Whether a picture is kept on Azure and not on Cloudflare (§1142), read from its key prefix alone, as the ladder is and for the same
 * reason: a text carries an address and nothing else. The digit is `a`, which no UUID's version is, so no picture stored before can be
 * taken for one. It always has its ladder.
 */
export function isAzureKeyPrefix(keyPrefix: string): boolean {
  return isLadderKeyPrefix(keyPrefix) && keyPrefix[14] === "a";
}

/** A UUID marked as a picture kept on Azure, with its ladder: a random one, or the prefix of a picture moved there (`move-to-azure.ts`). */
export function azureKeyPrefixOf(uuid: string): string {
  return `${uuid.slice(0, 14)}a${uuid.slice(15)}`;
}

/** A random UUID (v4) re-labelled version 8: 122 random bits become 122 random bits and a mark. */
export function ladderKeyPrefixOf(uuid: string): string {
  return `${uuid.slice(0, 14)}8${uuid.slice(15)}`;
}

/**
 * A picture kept on Cloudflare, as PostgreSQL's `~` reads it: version 4 before §414, version 8 since. Not a film poster's `yt-<id>`
 * (§403), whose address is made from the film's. What `move-to-azure.ts` moves.
 */
export const CLOUDFLARE_KEY_PREFIX_PATTERN = "^[0-9a-f]{8}-[0-9a-f]{4}-[48][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$";

/**
 * Every prefix a picture may have been stored at, its own first: a move keeps the UUID and changes the one digit that says how it is kept
 * (4 without a ladder, 8 with it since §430, `a` on Azure since §1186), so the old addresses are known from the new one and need no column.
 * For a picture uploaded where it is, the older ones name directories that never existed.
 */
export function keyPrefixesOf(keyPrefix: string): string[] {
  if (!isLadderKeyPrefix(keyPrefix)) return [keyPrefix];
  const before = isAzureKeyPrefix(keyPrefix) ? ["8", "4"] : ["4"];
  return [keyPrefix, ...before.map((digit) => `${keyPrefix.slice(0, 14)}${digit}${keyPrefix.slice(15)}`)];
}

const MASTER_SUFFIX = /\/([0-9a-f-]{36})\/web\.webp$/;

/** The address of one rung, from the master's: the same directory, `<width>w.webp`. */
export function rungSrc(masterSrc: string, width: number): string {
  return masterSrc.replace(/\/web\.webp$/, `/${width}w.webp`);
}

/**
 * `srcset` for a stored picture, from the master's address and size, or `undefined` when there
 * is nothing to choose between. The master is always the last candidate, at its own width, so a
 * screen wider than every rung gets exactly what it got before.
 *
 * - **A picture with a ladder**: every rung, then the master.
 * - **A picture from before** (a version-4 prefix): no `srcset` — it is drawn exactly as it was,
 *   the thumbnail where a page drew the thumbnail and the master where it drew the master. The
 *   first version of this offered it "thumbnail, then master", and the re-review measured what
 *   that did (§414): an old album's cover across a 390-pixel phone at 3× is 1074 physical
 *   pixels, wider than the 640-pixel thumbnail, so the browser took the 2400-pixel master —
 *   381 KB where its thumbnail is 37 KB (a 3455 × 2673 photograph, measured), on the albums
 *   page, for every old album on it. Two candidates four times apart are not a ladder; a phone is
 *   better served by the file it always had until the album is uploaded again.
 * - **No width recorded** (a body from before the upload route stored one): no `srcset`.
 */
export function pictureSrcSet(masterSrc: string, masterWidth: number | null | undefined): string | undefined {
  const match = MASTER_SUFFIX.exec(masterSrc);
  if (!match || !masterWidth || !isLadderKeyPrefix(match[1])) return undefined;
  return [...ladderWidths(masterWidth).map((width) => `${rungSrc(masterSrc, width)} ${width}w`), `${masterSrc} ${masterWidth}w`].join(", ");
}

/**
 * Where a picture is drawn, as the widths `sizes` needs: for each breakpoint from the widest
 * down, `vw` per cent of the viewport plus `px` pixels. Measured from the layouts, not guessed:
 *
 * - `page` — the event page's column: `Container maxWidth="xl"` (`PAGE_MAX`) with 24-pixel gutters
 *   from `sm` and 16 below, so 1992 at its widest.
 * - `prose` — a standing page's column, `PROSE_MEASURE` (60rem = 960) inside the same container.
 * - `card` — a listing card's inner width: one card below `md` (900), two to `xl`, three from it,
 *   less the grid's 12-pixel gap, the card's border and its own 16-pixel padding. Below `md`, a screen
 *   of three or more device pixels per CSS pixel is told two thirds of it (`DENSE_PHONE`, §1141).
 * - `tile` — an album's grid: two tiles below `sm`, three to `md`, four from it.
 * - `cover` — the albums listing: one, two, three per row — and «Echipa»'s tall canvas card, drawn
 *   in the same one, two, three per row (§701).
 * - `aside` — a photo column beside the words: «Echipa»'s wide canvas card, 280 pixels from `md`,
 *   240 from `sm`, the whole card on a phone, where it stacks (§701).
 * - `thumb` — a small canvas card's photo: 104 pixels from `sm`, 88 below (§701).
 * - `hero` — the home page's hero photograph (§714): half the page's column from `md` (two columns,
 *   a 32-pixel gap), 980 at its widest; the whole column below. The home page's run sections draw
 *   the listing's own cards since §726, so they have no column of their own here.
 * - `strip` — the home page's photo strip (§714), a sideways row of square tiles in the page's
 *   column with 12-pixel gaps: six to the row from `md` (322 pixels at the widest), two and a half
 *   from `sm`, and on a phone a tile of 72 per cent with the next one peeking in.
 */
type SizeRule = { minWidth: number | null; vw: number; px: number };

/**
 * Where the page stops growing: the theme's `xl`, 2040 pixels since §252. The widest rule of every column that follows the page starts
 * here (§1154). Until then it started at 1536, the width before §252, so a screen between the two was told half of what it drew: a
 * listing card's picture 896 pixels wide took the 640-pixel file and looked «foarte pixelată». `tests/unit/media/ladder.test.ts` holds
 * it, and each column's widest width, to the theme and the grids.
 */
const PAGE_MAX = 2040;

const COLUMNS = {
  page: [
    { minWidth: PAGE_MAX, vw: 0, px: 1992 },
    { minWidth: 600, vw: 100, px: -48 },
    { minWidth: null, vw: 100, px: -32 },
  ],
  prose: [
    { minWidth: 1008, vw: 0, px: 960 },
    { minWidth: 600, vw: 100, px: -48 },
    { minWidth: null, vw: 100, px: -32 },
  ],
  card: [
    { minWidth: PAGE_MAX, vw: 0, px: 622 },
    { minWidth: 900, vw: 50, px: -64 },
    { minWidth: null, vw: 100, px: -64 },
  ],
  tile: [
    { minWidth: PAGE_MAX, vw: 0, px: 489 },
    { minWidth: 900, vw: 25, px: -21 },
    { minWidth: 600, vw: 33.33, px: -24 },
    { minWidth: null, vw: 50, px: -20 },
  ],
  cover: [
    { minWidth: PAGE_MAX, vw: 0, px: 653 },
    { minWidth: 900, vw: 33.33, px: -27 },
    { minWidth: 600, vw: 50, px: -32 },
    { minWidth: null, vw: 100, px: -32 },
  ],
  aside: [
    { minWidth: 900, vw: 0, px: 280 },
    { minWidth: 600, vw: 0, px: 240 },
    { minWidth: null, vw: 100, px: -32 },
  ],
  thumb: [
    { minWidth: 600, vw: 0, px: 104 },
    { minWidth: null, vw: 0, px: 88 },
  ],
  hero: [
    { minWidth: PAGE_MAX, vw: 0, px: 980 },
    { minWidth: 900, vw: 50, px: -40 },
    { minWidth: 600, vw: 100, px: -48 },
    { minWidth: null, vw: 100, px: -32 },
  ],
  strip: [
    { minWidth: PAGE_MAX, vw: 0, px: 322 },
    { minWidth: 900, vw: 16.67, px: -18 },
    { minWidth: 600, vw: 40, px: -19 },
    { minWidth: null, vw: 72, px: -23 },
  ],
} as const satisfies Record<string, readonly SizeRule[]>;

export type PictureColumn = keyof typeof COLUMNS;

const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places;

function length(vw: number, px: number): string {
  if (vw === 0) return `${Math.round(px)}px`;
  if (Math.round(px) === 0) return `${round(vw, 2)}vw`;
  return `calc(${round(vw, 2)}vw ${px < 0 ? "-" : "+"} ${Math.abs(Math.round(px))}px)`;
}

/**
 * A listing card on a dense phone (§1141).
 *
 * Measured on the events list (2026-12-26), 360 pixels wide at three device pixels per CSS pixel: two card
 * pictures were 629 KB of a 1,262 KB first load — the 960 rung for a frame 294 pixels wide, the 1280
 * rung for a cropped picture drawn 375 wide. `sizes` was telling the truth, the crop's magnification
 * was right and no rung was missing: the weight was three device pixels for every CSS pixel, which
 * every engine pays in full — Chromium, WebKit and Gecko all take the narrowest file at least as
 * wide as `sizes` times the screen's density (run locally against the two pictures' `srcset`s).
 *
 * So below the card grid's first breakpoint a screen of `minDppx` or more is told a width
 * `asks / minDppx` of the true one — two thirds — and a 3× phone takes the file a 2× phone of the
 * same width takes: 640 where it took 960. The picture keeps two or more of its own pixels for every
 * CSS pixel it is drawn on: 2.0 to 3.0 where it had 3.1 to 4.0 (2.01 on a 440-pixel iPhone, 2.07 at
 * 375 and 430). That is what a card has on a 2× screen, the one the club uses (§176), and its lowest
 * case is not far above the 1.79 the ladder was built against (§414): the 640-pixel file across a
 * 390-pixel phone at the head of this file, the owner's "super pixelated". A card is the illustration of a
 * page one press away; that page, a standing page, the gallery and the large preview keep every
 * pixel the screen has (§414).
 *
 * One entry, after every `min-width` and before the phone's own, so from 900 pixels up nothing
 * changes at any density, and under three device pixels nothing changes at any width. An engine that
 * does not read `resolution` (Safari before 16) skips the entry — an entry whose condition does not
 * parse is ignored, measured in all three engines — and takes the file it takes today, never a
 * heavier one.
 *
 * `asks` is the one dial, and the way back. Two, not 2.45: only 2.45 keeps a Chromium before version
 * 133 (stable February 2025) at two, and it leaves the measured phone's first picture on its 960 rung
 * in every current engine. That older Chromium took the nearer of two rungs, not the narrowest
 * sufficient one: with two it can get about 1.7 of the picture's pixels per CSS pixel on a 3× phone
 * (1.71 on the measured phone's second picture, the cropped one: its 640 rung drawn 375 wide), under
 * the 1.79 above, where current engines get at least 2.01. Three, not 2.5: a 2.625 screen told two
 * thirds would get 1.75.
 */
const DENSE_PHONE = { column: "card", minDppx: 3, asks: 2 } as const;

/**
 * `sizes` for a picture drawn in `column`.
 *
 * `share` is the part of the column the organizer gave it from `sm` up (100, 75, 50, 33 — on a
 * phone every picture is the full width, `image-layout.ts`), and `magnify` is how much wider
 * than its box the image itself is drawn: `1 / crop.w` for a cropped picture (the photograph is
 * laid over its window at that magnification, §241) and the cover factor for a tile that cuts a
 * wide photograph to 4:3. Plain `calc()` and width conditions — every engine the site supports
 * reads them — and, on a card alone, `DENSE_PHONE`'s one `resolution` condition, which an engine
 * that does not read it skips.
 */
export function pictureSizes(column: PictureColumn, share = 100, magnify = 1): string {
  const rules: readonly SizeRule[] = COLUMNS[column];
  return rules
    .flatMap((rule) => {
      // The share applies from `sm` up; below it the picture is the full width.
      const factor = magnify * (rule.minWidth !== null && rule.minWidth >= 600 ? share / 100 : 1);
      const value = length(rule.vw * factor, rule.px * factor);
      if (rule.minWidth !== null) return [`(min-width: ${rule.minWidth}px) ${value}`];
      if (column !== DENSE_PHONE.column) return [value];
      // One entry before the phone's own (§1141): after every width, so from `md` up nothing reaches it.
      const dense = (factor * DENSE_PHONE.asks) / DENSE_PHONE.minDppx;
      return [`(min-resolution: ${DENSE_PHONE.minDppx}dppx) ${length(rule.vw * dense, rule.px * dense)}`, value];
    })
    .join(", ");
}

/**
 * How much wider than a box of `boxRatio` (width / height) a picture is drawn with
 * `object-fit: cover`: 1 for anything as tall or taller, its ratio over the box's for anything
 * wider — a 3:2 photograph in a 4:3 tile is drawn 1.125 times the tile's width.
 */
export function coverMagnification(width: number, height: number, boxRatio: number): number {
  if (!width || !height) return 1;
  return Math.max(1, width / height / boxRatio);
}
