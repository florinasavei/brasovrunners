/**
 * Who is worth a word this week (§1162), so a coach with thirty people starts with the right ones: something skipped or done
 * by half, something that felt very hard, a line with no answer yet, or two past workouts with nothing written. Pure.
 */
export type WeekEntry = { past: boolean; log: { outcome: "done" | "partly" | "skipped"; effort: number | null; note: string | null; reply: string | null } | undefined };

export function wantsAWord(week: readonly WeekEntry[]): boolean {
  if (week.some(({ log }) => log && log.reply === null && (log.outcome !== "done" || log.effort === 5 || log.note !== null))) return true;
  return week.filter(({ past, log }) => past && !log).length >= 2;
}
