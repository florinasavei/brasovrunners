import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { weekOfPlan } from "./domain/week";

/**
 * How a whole plan is looked at (§1190; the owner, 2027-01-01: «aici trebuie să fac tree view și calendar pentru planul de antrenament până la
 * cursă»): on a calendar with one week's days under it, which is the page itself, or as a tree, its weeks one under the other.
 */
export const PLAN_VIEWS = ["calendar", "weeks"] as const;
export type PlanView = (typeof PLAN_VIEWS)[number];
export const askedPlanView = (value: unknown): PlanView => (value === "weeks" ? "weeks" : "calendar");

/** The week the address asks for (`?week=`, from 1), or the one the plan is in; from 0. */
export function askedPlanWeek(value: unknown, plan: { startsOn: string; weeks: number }, today: string): number {
  const asked = typeof value === "string" && /^\d{1,2}$/.test(value) ? Number(value) - 1 : -1;
  return asked >= 0 && asked < plan.weeks ? asked : weekOfPlan(plan.startsOn, plan.weeks, today);
}

/** A plan's page as its coach has it, or as its member does. */
export type PlanPage = "/members-area/coach/[planId]" | "/members-area/training/[planId]";
/** `who`: one of the people in it, as its coach follows them (§1194). */
export type PlanAt = { week: number; view?: PlanView; who?: string; anchor?: string };

export function planHref(pathname: PlanPage, planId: string, { week, view, who, anchor }: PlanAt, locale: Locale): string {
  const query = { ...(view === "weeks" ? { view } : {}), ...(who ? { who } : {}), week: String(week + 1) };
  return `${getPathname({ locale, href: { pathname, params: { planId }, query } })}${anchor ? `#${anchor}` : ""}`;
}
