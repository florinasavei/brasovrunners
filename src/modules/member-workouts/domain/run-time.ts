/**
 * How long a run took, as a runner types it (§1171): «55» is minutes, «1:45» hours and minutes, «54:32» minutes and seconds,
 * «1:45:10» all three. Of two numbers the first is hours up to 9 and minutes from 10 on: nobody writes a ten-hour run without
 * its seconds, and a watch says «54:32». Pure.
 */
const DAY = 86_400;

/** The same shape, asked by the browser before the press. */
export const RUN_TIME_PATTERN = "[0-9]{1,4}|[0-9]{1,2}:[0-5][0-9](:[0-5][0-9])?";

export function parseRunTime(typed: string): number | null {
  const parts = typed.trim().split(":");
  if (parts.length > 3 || !parts.every((part, index) => (index === 0 ? /^\d{1,4}$/ : /^[0-5]\d$/).test(part))) return null;
  const [a, b = 0, c = 0] = parts.map(Number);
  const seconds = parts.length === 1 ? a * 60 : parts.length === 2 && a > 9 ? a * 60 + b : a * 3600 + b * 60 + c;
  return seconds > 0 && seconds <= DAY ? seconds : null;
}

/** The same, back in the box: what it writes is read as the very same time. */
export function formatRunTime(seconds: number): string {
  const two = (value: number) => String(value).padStart(2, "0");
  const [hours, minutes, rest] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60];
  if (hours === 0 && rest === 0) return String(minutes);
  if (hours === 0 && minutes > 9) return `${minutes}:${two(rest)}`;
  return `${hours}:${two(minutes)}${rest > 0 || hours > 9 ? `:${two(rest)}` : ""}`;
}
