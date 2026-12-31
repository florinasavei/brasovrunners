/**
 * A run's time as three boxes, hours, minutes and seconds (§1178; the owner, of the one box «2:00» was typed in: «vreau un time picker mai
 * predictibil»). They post `<name>`, `<name>Minutes` and `<name>Seconds`; the schema still reads one string (`runTimeBox`), written here.
 */
export type RunTimeParts = { hours: string; minutes: string; seconds: string };

export const RUN_TIME_LIMITS = { hours: 24, minutes: 999, seconds: 59 } as const;
export const RUN_TIME_ROW_SX = { display: "flex", gap: 1, "& > *": { flex: "1 1 0", minWidth: 0, maxWidth: 120 } } as const;

export const runTimeNames = (name: string) => ({ hours: name, minutes: `${name}Minutes`, seconds: `${name}Seconds` }) as const;

/** A kept time back in its boxes: 45 minutes is «45» alone, two hours are «2» and «0». None is three empty boxes. */
export function runTimeParts(total: number | null | undefined): RunTimeParts {
  if (!total || total <= 0) return { hours: "", minutes: "", seconds: "" };
  const [hours, minutes, seconds] = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), Math.round(total % 60)];
  return { hours: hours > 0 ? String(hours) : "", minutes: String(minutes), seconds: seconds > 0 ? String(seconds) : "" };
}

/**
 * The three boxes as the one string the schema reads, `h:mm:ss`; empty boxes, or nothing but zeros, are no time. Ninety minutes are an
 * hour and a half. What is no whole number is handed on as typed, for the schema to refuse. A form from before the boxes posts the one it
 * had, still read as it was.
 */
export function typedRunTime(form: FormData, name: string): string {
  const names = runTimeNames(name);
  const typed = Object.values(names).map((box) => {
    const value = form.get(box);
    return typeof value === "string" ? value.trim() : "";
  });
  if (!form.has(names.minutes)) return typed[0];
  if (typed.some((value) => !/^\d{0,4}$/.test(value))) return typed.join("|");
  const [hours, minutes, seconds] = typed.map(Number);
  const total = hours * 3600 + minutes * 60 + seconds;
  const two = (value: number) => String(value).padStart(2, "0");
  return total === 0 ? "" : `${Math.floor(total / 3600)}:${two(Math.floor((total % 3600) / 60))}:${two(total % 60)}`;
}
