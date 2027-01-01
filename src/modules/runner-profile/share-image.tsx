import { createHash } from "node:crypto";
import { ImageResponse } from "next/og";
import { after } from "next/server";
import sharp, { type OverlayOptions } from "sharp";
import type { Locale } from "@/i18n/routing";
import { clampTitle } from "@/modules/events/share-card-design";
import { clubLockup } from "@/modules/events/share-image";
import { getStorage, objectKey } from "@/modules/media/storage";
import { resultClock } from "@/modules/member-races/words";
import { bibFooterText, bibFooterWidth } from "@/modules/registrations/bib-footer";
import { drawnInTurn } from "@/shared/drawn-in-turn";
import { CLUB_SHORT_NAME, COLOR } from "@/theme/brand";
import { brandFonts } from "@/theme/pdf/fonts";
import { bestsOf } from "./domain/history";
import type { ProfileRace } from "./repository";
import { latestYear, type ProfileWords, sumWords } from "./words";

/**
 * The picture a runner's page becomes when its link is sent (§1180; the owner: «gen să fie linkul frumos, să fie util»): whose it is, what
 * their races come to and the bests they named, beside the pictures of the latest races. The words are drawn as an event's card is
 * (`events/share-image.tsx`); the photographs are laid over them by `sharp`, since Satori reads no WebP and is slow with pictures. A JPEG,
 * so that it is light enough for the messengers that take no heavy one.
 */
export const PROFILE_CARD = { width: 1200, height: 630 } as const;
/** Raised when the drawing itself changes, so that whoever keeps a page's old picture asks for the new one. */
const LOOK = 2;
/** A race's picture has this shape (4:5): four of them fill the card's height two by two, one alone fills it whole. */
const PICTURES = { width: 504, height: 630 } as const;
const PAD = 56;
const ROOM = PROFILE_CARD.width - PICTURES.width - PAD - 40;

type Card = { name: string; races: readonly ProfileRace[] };

/** Which picture this is, for its address: another whenever anything drawn on it is another. */
export function cardVersion({ name, races }: Card): string {
  const drawn = races.map((race) => [race.metres, race.resultSeconds, race.elevationMetres, race.personalBest, race.picture?.keyPrefix]);
  return createHash("sha256").update(JSON.stringify([LOOK, name, drawn])).digest("hex").slice(0, 10);
}

/** The largest size at which the name stands on one line, or the one at which it takes two. The bold is a twentieth wider than the table's regular. */
const nameSize = (name: string) => [76, 68, 60, 54, 48].find((size) => bibFooterWidth(name) * 1.06 * size <= ROOM) ?? 48;

function Trophy() {
  return (
    <svg width={30} height={30} viewBox="0 0 24 24" style={{ flexShrink: 0 }}>
      <path
        fill={COLOR.orange}
        d="M19 5h-2V3H7v2H5c-1.1 0-2 .9-2 2v1c0 2.55 1.92 4.63 4.39 4.94.63 1.5 1.98 2.63 3.61 2.96V19H7v2h10v-2h-4v-3.1c1.63-.33 2.98-1.46 3.61-2.96C19.08 12.63 21 10.55 21 8V7c0-1.1-.9-2-2-2zM5 8V7h2v3.82C5.84 10.4 5 9.3 5 8zm14 0c0 1.3-.84 2.4-2 2.82V7h2v1z"
      />
    </svg>
  );
}

async function words({ name, races }: Card, locale: Locale, t: ProfileWords): Promise<Buffer> {
  const [fonts, logo] = await Promise.all([brandFonts(), clubLockup("white")]);
  // Only letters the fonts have: for any other, an emoji above all, Satori asks a server outside.
  const who = clampTitle(bibFooterText(name), 44);
  const { year, ran } = latestYear(races);
  // Three fit under a name that stands on one line.
  const bests = bestsOf(races).slice(0, nameSize(who) > 48 ? 3 : 2);
  const image = new ImageResponse(
    (
      <div style={{ ...PROFILE_CARD, display: "flex", backgroundImage: `linear-gradient(135deg, ${COLOR.blueInk} 0%, ${COLOR.blue} 100%)`, color: COLOR.surface, fontFamily: "Roboto, sans-serif" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: PAD + ROOM, height: PROFILE_CARD.height, padding: `44px 0 48px ${PAD}px` }}>
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- Satori draws an <img>, not next/image
            <img src={logo.src} alt="" width={Math.round(68 * logo.ratio)} height={68} />
          ) : (
            <div style={{ display: "flex" }} />
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ display: "flex", fontSize: nameSize(who), fontWeight: 700, lineHeight: 1.08 }}>{who}</div>
              {bests.length === 0 && <div style={{ display: "flex", fontSize: 32 }}>{t("runsWith", { short: CLUB_SHORT_NAME })}</div>}
            </div>
            {year && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", fontSize: 40, fontWeight: 700, lineHeight: 1.2, color: COLOR.orange }}>{year}</div>
                <div style={{ display: "flex", flexWrap: "wrap", columnGap: 32, rowGap: 4, fontSize: 38, fontWeight: 700, lineHeight: 1.2 }}>
                  {sumWords(ran, locale, t).map((said) => (
                    <div key={said} style={{ display: "flex" }}>
                      {said}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {bests.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {bests.map((race) => (
                  <div key={race.id} style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 30, lineHeight: 1.2 }}>
                    <Trophy />
                    {clampTitle(bibFooterText(race.personalBest ?? ""), 26)}
                    {race.resultSeconds !== null && <div style={{ display: "flex", fontWeight: 700 }}>{resultClock(race.resultSeconds)}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    ),
    { ...PROFILE_CARD, fonts },
  );
  return Buffer.from(await image.arrayBuffer());
}

/** One race's picture at the size it is laid at, or null where its file cannot be read: the card goes without it. */
async function tile(keyPrefix: string, whole: boolean): Promise<Buffer | null> {
  try {
    const file = await getStorage().get(objectKey(keyPrefix, whole ? "web" : "thumb"));
    const share = whole ? 1 : 2;
    return file && (await sharp(file).resize({ width: PICTURES.width / share, height: PICTURES.height / share, fit: "cover" }).toBuffer());
  } catch {
    return null;
  }
}

/** Four pictures or more: the latest four, two by two. Fewer: the latest one, whole. */
async function photographs(races: readonly ProfileRace[]): Promise<OverlayOptions[]> {
  const prefixes = races.flatMap(({ picture }) => (picture ? [picture.keyPrefix] : []));
  const whole = prefixes.length < 4;
  const tiles = (await Promise.all(prefixes.slice(0, whole ? 1 : 4).map((prefix) => tile(prefix, whole)))).filter((one) => one !== null);
  const left = PROFILE_CARD.width - PICTURES.width;
  return tiles.map((input, at) => ({ input, left: left + (at % 2) * (PICTURES.width / 2), top: Math.floor(at / 2) * (PICTURES.height / 2) }));
}

/** The pictures drawn last, over the whole server: a messenger asks for one while the message is being written, and a drawing takes a small server seconds. On `globalThis`, as `drawnInTurn` says. */
const KEPT_MAX = 24;
const server = globalThis as { __brProfileCards?: Map<string, Promise<Buffer>> };

/** Drawn after the page's own answer, for the messenger that asks a moment after the link was copied from it; there, nobody waits for it. */
export function drawAhead(card: Card, locale: Locale, t: ProfileWords): void {
  try {
    after(() => profileCard(card, locale, t).catch((error: unknown) => console.error("[runner-profile] a link's picture was not drawn", error instanceof Error ? error.name : "")));
  } catch {
    // Outside a request there is no answer to come after: whoever asks for the picture has it drawn.
  }
}

/** The card, drawn once for each thing it says. */
export function profileCard(card: Card, locale: Locale, t: ProfileWords): Promise<Buffer> {
  const kept = (server.__brProfileCards ??= new Map<string, Promise<Buffer>>());
  const key = `${locale}:${cardVersion(card)}`;
  const before = kept.get(key);
  if (before) return before;
  const drawing = drawnInTurn(async () => {
    const [ground, pictures] = await Promise.all([words(card, locale, t), photographs(card.races)]);
    return new Response(new Uint8Array(await sharp(ground).composite(pictures).jpeg({ quality: 84 }).toBuffer()));
  }).then(async (drawn) => Buffer.from(await drawn.arrayBuffer()));
  kept.set(key, drawing);
  for (const oldest of kept.keys()) {
    if (kept.size <= KEPT_MAX) break;
    kept.delete(oldest);
  }
  drawing.catch(() => kept.delete(key));
  return drawing;
}
