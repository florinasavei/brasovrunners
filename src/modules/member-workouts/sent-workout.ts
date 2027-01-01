import { deflateRawSync, inflateRawSync } from "node:zlib";
import { z } from "zod";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { EVENT_SURFACES, type EventSurface } from "@/modules/events/domain/event-type";
import { absoluteUrl } from "@/modules/events/share-links";
import { isDay } from "@/modules/training/domain/week";
import { type WorkoutItem, workoutTotals } from "@/modules/training/domain/workout";
import { workoutStepsSchema } from "@/modules/training/domain/workout-schema";
import { WORKOUT_KINDS, WORKOUT_TITLE_MAX, type WorkoutKind } from "@/modules/training/fields";
import { surfaceWord } from "@/modules/training/surface-word";
import type { Sending } from "@/modules/training/ui/SendButton";
import { dayName } from "@/modules/training/ui/WeekNav";
import { lengthWords, paceWords, totalWords, type TrainingWords } from "@/modules/training/workout-words";
import { env } from "@/shared/config/env";

/**
 * A workout sent to somebody else (§1181; the owner: «vreau să fac share la antrenamente»). The whole of it is written in the link, so
 * the site keeps nothing for it and still shows nobody a member's workouts (§1171, the privacy notice): whoever opens the link gets the
 * form of a new workout with the boxes filled, and saves their own. How it went, the line for oneself and the name of who sends it are
 * not in it. A link anybody can write, so what comes out of it is read by the same rules as what is typed.
 */
export type SentWorkout = { day: string; kind: WorkoutKind; surface: EventSurface | null; title: string | null; plannedMetres: number | null; plannedSeconds: number | null; steps: WorkoutItem[] };

/** A longer address is cut by the apps it is sent through. */
export const SENT_CODE_MAX = 4000;

/**
 * What nearly every workout says, given to the deflate beforehand: a link of some 150 characters where it had 400. Every link already
 * sent is read with these very letters, so they are never changed (a test opens one made on the first day).
 */
const USUAL = Buffer.from(
  [
    '"race""strength""rest""long""easy""intervals""button"}',
    '{"type":"step","kind":"rest","length":{"by":"distance","metres":200},"pace":null,"note":null}',
    '{"d":"2027-01-01","k":"tempo","t":"Săptămâna 1: 1 × 10′ tempo","m":10000,"s":3600,"p":[{"type":"step","kind":"warmup","length":{"by":"time","seconds":900},"pace":{"from":350,"to":380},"note":null},',
    '{"type":"repeat","times":6,"items":[{"type":"step","kind":"run","length":{"by":"distance","metres":1000},"pace":{"from":240,"to":300},"note":null},{"type":"step","kind":"walk","length":{"by":"time","seconds":180},"pace":null,"note":null}]},',
    '{"type":"step","kind":"cooldown","length":{"by":"time","seconds":600},"pace":null,"note":null}]}',
  ].join(""),
);

const amount = (most: number) => z.number().int().min(1).max(most).nullable();
const sentSchema = z.object({ d: z.string().refine(isDay), k: z.enum(WORKOUT_KINDS), t: z.string().trim().max(WORKOUT_TITLE_MAX), m: amount(300_000), s: amount(6 * 86_400), p: workoutStepsSchema, g: z.enum(EVENT_SURFACES).optional() });

/** Null for one too long to send whole. */
export function sentCode({ day, kind, surface, title, plannedMetres, plannedSeconds, steps }: SentWorkout): string | null {
  const code = deflateRawSync(JSON.stringify({ d: day, k: kind, t: title ?? "", m: plannedMetres, s: plannedSeconds, p: steps, ...(surface ? { g: surface } : {}) }), { dictionary: USUAL }).toString("base64url");
  return code.length > SENT_CODE_MAX ? null : code;
}

export function readSentCode(code: unknown): SentWorkout | null {
  if (typeof code !== "string" || code.length > SENT_CODE_MAX || !/^[\w-]+$/.test(code)) return null;
  try {
    const read = sentSchema.safeParse(JSON.parse(inflateRawSync(Buffer.from(code, "base64url"), { dictionary: USUAL, maxOutputLength: 64_000 }).toString("utf8")));
    if (!read.success) return null;
    const { d, k, t, m, s, p, g = null } = read.data;
    return { day: d, kind: k, surface: g, title: t || null, plannedMetres: m, plannedSeconds: s, steps: p };
  } catch {
    return null;
  }
}

/** «10 min, 4:40/km», «3 min pauză», «2 × (10 min, 4:40/km + 3 min mers)»: a step in a message, where the page's own list cannot go. */
function stepWords(item: WorkoutItem, locale: string, t: TrainingWords): string {
  if (item.type === "repeat") return `${item.times} × (${item.items.map((inner) => stepWords(inner, locale, t)).join(" + ")})`;
  const length = lengthWords(item, locale, t);
  const pace = paceWords(item);
  return [item.kind === "run" ? length : `${length} ${t(`steps.short.${item.kind}`)}`, ...(pace ? [pace] : [])].join(", ");
}

/** What leaves with a press on «Distribuie»: the workout in words, for whoever has no account here, and the link that puts it on their own calendar. */
export function sendingOf(workout: SentWorkout & { title: string }, locale: Locale, t: TrainingWords): Sending | null {
  const code = sentCode(workout);
  if (code === null) return null;
  const total = totalWords(workout, workoutTotals(workout.steps), locale, t);
  const text = [
    workout.title,
    [dayName(workout.day, locale), ...(workout.surface ? [surfaceWord(workout.surface, locale)] : []), ...(total ? [total] : [])].join(" · "),
    ...workout.steps.map((item, index) => `${index + 1}. ${stepWords(item, locale, t)}`),
    "",
    t("send.putIt"),
  ].join("\n");
  return { title: workout.title, text, url: absoluteUrl(env.APP_BASE_URL, getPathname({ locale, href: { pathname: "/members-area/training/own", query: { w: code } } })) };
}
