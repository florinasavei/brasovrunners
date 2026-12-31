import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";

/** How «Antrenamente» is looked at (§1178; the owner: «trebuie să am views, adică un selector, să văd pe săptămână, pe lună»): the month until another is chosen. */
export const TRAINING_VIEWS = ["month", "week", "day"] as const;
export type TrainingView = (typeof TRAINING_VIEWS)[number];

export const askedView = (value: unknown): TrainingView => TRAINING_VIEWS.find((view) => view === value) ?? "month";

/** The view as the address carries it: the month is the page itself. */
export const viewQuery = (view: TrainingView): { view?: TrainingView } => (view === "month" ? {} : { view });

/** One of their own with its boxes open in its place on its day (§1181), the page brought to it. */
export const editHref = ({ id, day }: { id: string; day: string }, locale: Locale, view: TrainingView = "month"): string =>
  `${getPathname({ locale, href: { pathname: "/members-area/training", query: { ...viewQuery(view), day, edit: id } } })}#workout-${id}`;

/** A day's own address: the page with that day open, seen as it was. Today's month is the page itself. */
export function dayHref(day: string, today: string, locale: Locale, view: TrainingView = "month"): string {
  const query = { ...viewQuery(view), ...(day === today ? {} : { day }) };
  return getPathname({ locale, href: Object.keys(query).length === 0 ? "/members-area/training" : { pathname: "/members-area/training", query } });
}
