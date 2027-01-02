import { addDays } from "./week";

/**
 * Who is worth a word this week (§1162), so a coach with thirty people starts with the right ones: something skipped or done
 * by half, something that felt very hard, a line with no answer yet, or two past workouts with nothing written. Pure.
 */
export type WeekEntry = { past: boolean; log: { outcome: "done" | "partly" | "skipped"; effort: number | null; note: string | null; reply: string | null } | undefined };

/** Why, the one that matters most first: what they wrote says more than a tick. */
export const WORD_REASONS = ["wrote", "skipped", "partly", "hard", "silent"] as const;
export type WordReason = (typeof WORD_REASONS)[number];

function unanswered({ log }: Pick<WeekEntry, "log">): WordReason | null {
  if (!log || log.reply !== null) return null;
  return log.note !== null ? "wrote" : log.outcome !== "done" ? log.outcome : log.effort === 5 ? "hard" : null;
}

const firstOf = (entries: readonly Pick<WeekEntry, "log">[]): WordReason | null => {
  const reasons = entries.map(unanswered);
  return WORD_REASONS.find((reason) => reasons.includes(reason)) ?? null;
};

export function whyAWord(week: readonly WeekEntry[]): WordReason | null {
  return firstOf(week) ?? (week.filter(({ past, log }) => past && !log).length >= 2 ? "silent" : null);
}

/** How far back «Pe cine antrenezi» looks for a line nobody answered. */
export const WORDS_DAYS = 14;

/**
 * The same over everybody a coach has (§1194): the last seven days whatever the day, so that a Monday does not start with nobody, and a line
 * left without an answer for two weeks.
 */
export function whyAWordNow(entries: readonly (Pick<WeekEntry, "log"> & { day: string })[], today: string): WordReason | null {
  const since = (days: number) => entries.filter(({ day }) => day > addDays(today, -days) && day <= today);
  return firstOf(since(WORDS_DAYS)) ?? whyAWord(since(7).map(({ day, log }) => ({ past: day < today, log })));
}
