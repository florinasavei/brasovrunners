/**
 * What this platform costs the club, and what its free plans refuse.
 *
 * `/devs` answers "is this deployment configured correctly" and the task list above it answers
 * "what is waiting on me". This answers the third question, the one a volunteer treasurer asks
 * before a race: **what do we pay today, and what is the next thing to cost money?** The
 * alternatives that were researched and not taken used to be here too; they are `DECISIONS.md`'s
 * and were cut on 2026-09-17 (§61) so the page is today's answer and not a history of it.
 *
 * ## Every figure here is quoted with a source and a date, never computed and never remembered
 *
 * `AGENTS.md` §1.2 forbids inventing a vendor's plan or price, and a page somebody reads before
 * spending the club's money is the worst possible place to guess. Each figure below is recorded
 * in `docs/PLATFORM.md` § "Subscriptions, limits and cost" with the date it was verified against
 * the vendor's own page, and each row carries **its own** check date rather than sharing one —
 * the domain price was established later than the rest, and a shared date would have claimed a
 * re-check of six vendors that never happened.
 *
 * ## Currency: the vendor's own, and no exchange rate
 *
 * Decided here rather than left implicit. The club's money is RON; every vendor on this page
 * prices in EUR or USD, and none of them will ever issue a RON invoice — except the domain
 * registry, which converts at the National Bank's rate **on the invoice date**, a rate nobody
 * can know in advance. Printing a leu figure would mean choosing an exchange rate, stamping it
 * with a date, and watching it drift into a number no invoice ever matches; it would also be
 * arithmetic this file did on a vendor's behalf, which is what §1.2 is about. So every amount is
 * shown in the currency the vendor charges in, totals are per currency, and the conversion to
 * lei is named as the registrar's own step rather than performed here. The one exception is the
 * month's total at the top of Costuri, said in euro at a named, dated rate (`USD_PER_EUR`, §511).
 *
 * ## Amounts are numbers, ceilings are quotations
 *
 * `costToday` is a number because the page has to total it — four sections and no total is what
 * this replaced. `nextCost` stays a string, because `$0.106/CU-hour` and `$20/mo per seat` are
 * not quantities to add up, and the moment they became numbers somebody would total them and
 * publish a figure no vendor ever gave.
 *
 * The one exception is a plan billed on usage — Neon Launch since 2026-09-22 — where the only
 * honest number *is* a projection: this month's pace at the vendor's rate, marked as an
 * estimate everywhere it is printed, and the total that includes it marked the same way.
 */

import type { EmailPlanId } from "@/modules/notifications/domain/email-plan";
import { NEON_PLANS, type NeonPlanId, NEON_PLANS_CHECKED_ON, roundUsd } from "./domain/neon-plan";
import { VERCEL_PLANS, VERCEL_PLANS_CHECKED_ON, type VercelPlanId, vercelUsdPerMonth } from "./domain/vercel-plan";

export type CurrencyCode = "EUR" | "USD";

export type ServiceId = "domain" | "mailgun" | "vercel" | "neon" | "zitadel" | "scheduler";

/**
 * What this service costs the club right now, in the vendor's own billing period (§610).
 *
 * A paid plan carries the figure its invoice carries — the domain's year, Mailgun's month, Vercel
 * Pro's month — and says which (`billed`); `perMonth` and `perYear` below derive the other figure,
 * so the page can say both without anybody multiplying a monthly invoice by twelve and calling it
 * the price. (It used to be `AnnualCost`, with Mailgun's month stored × 12: the owner read
 * «180 USD + TVA» as a bare number nobody is ever invoiced.)
 *
 * `notTaken` is not `free`: nothing is bought, so nothing is being paid — but there is no free
 * plan to stay on either. No row carries it today, since the domain was bought on 2026-09-16 and
 * the `.ro` is not bought at all (the owner, 2026-09-26: one address for search engines); it stays
 * in the type for a paid service the club has not taken yet.
 */
export type PlanCost =
  | { kind: "free" }
  | { kind: "notTaken" }
  | { kind: "paid"; amount: number; billed: "monthly" | "yearly"; currency: CurrencyCode; plusVat: boolean }
  /**
   * Billed on what is used, with no fixed price to quote: the Neon Launch row. The figure is
   * this month's pace projected to a full month at the vendor's rate, or null when nothing
   * measures the pace (no API key) — and the page prints the word for that, never a zero.
   */
  | { kind: "usage"; currency: CurrencyCode; estimatedPerMonth: number | null };

/**
 * What a cost comes to in one month: nothing for a free or untaken plan; a monthly invoice as it
 * is; a yearly invoice's twelfth, to the cent; a usage plan's estimate at this month's pace — or
 * null when nothing measures that pace, which the page says in words rather than as a zero.
 */
export function perMonth(cost: PlanCost): number | null {
  switch (cost.kind) {
    case "free":
    case "notTaken":
      return 0;
    case "paid":
      return cost.billed === "monthly" ? cost.amount : roundUsd(cost.amount / 12);
    case "usage":
      return cost.estimatedPerMonth;
  }
}

/**
 * What a cost comes to in one year: nothing for a free or untaken plan; a yearly invoice as it is;
 * twelve monthly invoices; twelve months of a usage plan at this month's pace — or null when nothing
 * measures that pace. A plan taken for a month or two reads as a year of it until it is dropped:
 * the honest answer to "what does today's setup cost".
 */
export function perYear(cost: PlanCost): number | null {
  switch (cost.kind) {
    case "free":
    case "notTaken":
      return 0;
    case "paid":
      return cost.billed === "yearly" ? cost.amount : roundUsd(cost.amount * 12);
    case "usage":
      return cost.estimatedPerMonth === null ? null : roundUsd(cost.estimatedPerMonth * 12);
  }
}

/**
 * How close this deployment is to the ceiling, right now.
 *
 * `measured` is read from this deployment's own data. `derived` is a yes/no fact about the
 * deployment. `notMeasured` says so out loud: a row with nothing behind it must not look
 * healthy, because "we never checked" and "we are fine" are otherwise the same green tick.
 */
export type Headroom =
  | { kind: "measured"; used: number; of: number; state: "ok" | "close" | "reached" }
  | { kind: "derived"; reached: boolean }
  | { kind: "notMeasured" };

/**
 * Neon Launch's rates, from the one catalogue (`domain/neon-plan.ts`, checked 2026-09-22): no
 * monthly fee, $0.106 per CU-hour, $0.35 per GB-month. The owner asked for "a monthly cost",
 * so the row projects this month's pace to a full month at those rates — what the club pays
 * on Launch, or would pay if it left Free today. Kept under these names for the callers and
 * the test that pin them.
 */
export const NEON_LAUNCH_USD_PER_CU_HOUR = NEON_PLANS.LAUNCH.usdPerCuHour;
export const NEON_LAUNCH_USD_PER_GB_MONTH = NEON_PLANS.LAUNCH.usdPerGbMonth;

export function projectedNeonLaunchUsdPerMonth(
  input: Pick<PlatformFacts, "neonCuHoursThisMonth" | "neonHoursElapsed" | "databaseBytes">,
): number | null {
  if (typeof input.neonCuHoursThisMonth !== "number" || !input.neonHoursElapsed || input.neonHoursElapsed <= 0) return null;
  const monthHours = 30 * 24;
  const cuHoursPerMonth = (input.neonCuHoursThisMonth / input.neonHoursElapsed) * monthHours;
  const gb = typeof input.databaseBytes === "number" ? input.databaseBytes / (1024 * 1024 * 1024) : 0;
  return roundUsd(cuHoursPerMonth * NEON_LAUNCH_USD_PER_CU_HOUR + gb * NEON_LAUNCH_USD_PER_GB_MONTH);
}

/**
 * The last known daily rate: CU-hours a day at this period's pace, or null without a reading.
 * One decimal, because "1.8 CU-hours a day" is what §280 reasoned from and what the row prints
 * beside the projection so a reader can check it.
 */
export function neonCuHoursPerDay(
  input: Pick<PlatformFacts, "neonCuHoursThisMonth" | "neonHoursElapsed">,
): number | null {
  if (typeof input.neonCuHoursThisMonth !== "number" || !input.neonHoursElapsed || input.neonHoursElapsed <= 0) return null;
  return Math.round((input.neonCuHoursThisMonth / input.neonHoursElapsed) * 24 * 10) / 10;
}

/** A temporary bump nobody reverses is the expensive failure, so each row says which it is. */
export type BumpKind = "temporary" | "permanent";

/**
 * How the row should read at a glance, decided here rather than by the page.
 *
 * "Reached" does not mean the same thing twice: a bound domain is good news and a spent email
 * allowance is not, so a page colouring every `reached` red would shout at the club for having
 * bought its own domain. `unknown` is its own value on purpose — a ceiling nothing measures may
 * not render green (§1.2: absence of a figure is not evidence of headroom).
 */
export type ServiceSeverity = "ok" | "unknown" | "watch" | "act";

export type ServiceRow = {
  id: ServiceId;
  /** The plan held today, or null where no provider has been chosen at all. */
  planToday: string | null;
  costToday: PlanCost;
  /** The date the figures in *this* row were last checked against the vendor's own page. */
  checkedOn: string;
  headroom: Headroom;
  severity: ServiceSeverity;
  /** The next plan up and its price, in the vendor's own units. Null where there is none. */
  nextPlan: string | null;
  nextCost: string | null;
  /** Whether the upgrade above is normally bought for one window and dropped again. */
  bump: BumpKind | null;
  /**
   * Which wording the page reads for this row's fixed sentences (what the plan gives, its
   * ceiling, what crossing it does, the way back down): `services.<id>.<variant>.*` when set,
   * `services.<id>.*` otherwise. Set only where the plan in force changes what is true — the
   * Neon row on Launch, whose "first limit" is no longer a limit, and the Vercel row on Pro,
   * whose non-commercial clause no longer applies (§610).
   */
  variant?: "launch" | "pro";
  /** The Vercel row on Pro only: the developer seats the plan is priced by, for its sentences. */
  seats?: number;
};

/**
 * The `.com` registry price — Verisign's wholesale fee, checked 2026-09-16.
 *
 * $10.26 a year until 2026-11-01 and $10.97 from then on (Verisign's announced increase, the
 * first since September 2024). The higher figure is quoted because it is what the club renews
 * at. This is the **registry** price, which no club can buy at directly: the registrar (ROMARG,
 * `DECISIONS.md` §56) adds its margin and Romania's VAT and invoices in lei at the National
 * Bank's rate on the day, which is why the page calls this the registry price and not the
 * invoice. The owner bought the `.com` on 2026-09-16 (`DECISIONS.md` §55). The `.ro` that §55
 * planned a year later was dropped on 2026-09-26 (one address for search engines, §435), so the
 * row has no "next plan": the next step is renewing the `.com`, which `/admin/tasks` carries (§483).
 *
 * Romania's standard VAT has been 21% since 2025-08-01. The page prints the amount with "+ VAT"
 * and the rate beside it rather than one blended number, because those are two facts with two
 * sources and two expiry dates.
 */
export const DOMAIN_PRICE_USD_PER_YEAR = 10.97;
export const DOMAIN_PRICE_CHECKED_ON = "2026-09-16";
export const ROMANIAN_VAT_PERCENT = 21;

/**
 * The one conversion on Costuri (§511; the owner, 2026-09-27: «vreau să văd un total man!»): the
 * month's total at the top of the page is said in euro, «Luna aceasta: X € până acum · estimare la
 * sfârșitul lunii: Y €», and the domain's year beside it. Every provider row and the year's cost
 * table keep the vendor's own USD, as the header of this file decides; the total is a reading for
 * a treasurer, not an invoice, and its «?» names this rate and its date.
 *
 * The European Central Bank's euro reference rate for the US dollar, published 2026-09-25
 * (ecb.europa.eu, eurofxref-daily): 1 EUR = 1.1403 USD. Re-read it with the prices above.
 */
export const USD_PER_EUR = 1.1403;
export const USD_PER_EUR_CHECKED_ON = "2026-09-25";

/** A USD amount in euro at `USD_PER_EUR`, to the cent. */
export function usdToEur(usd: number): number {
  return Math.round((usd / USD_PER_EUR) * 100) / 100 || 0;
}

/**
 * Cloudflare R2, where the pictures live (§66, §414): 10 GB-month of storage free, then
 * $0.015 per GB-month — cloudflare.com/r2/pricing (developers.cloudflare.com/r2/pricing),
 * checked 2026-09-27. The operations it also counts (a million writes and ten million reads a
 * month free) are far beyond a club's gallery and are named, not measured, on Costuri (§479).
 */
export const R2_FREE_STORAGE_GB = 10;
export const R2_USD_PER_GB_MONTH = 0.015;
export const R2_PRICE_CHECKED_ON = "2026-09-27";

/** The date `docs/PLATFORM.md` verified the six vendor plan rows. */
export const VENDOR_PLANS_CHECKED_ON = "2026-09-05";

export type PlatformFacts = {
  /**
   * The ceiling that binds on the plan the club is on (§100) — Free's hundred a day, a paid
   * plan's month — and what has been spent of it over that period. Null when nothing binds.
   */
  emailAllowance: number | null;
  emailSentToday: number;
  /** The plan's own name and monthly price, from `notifications/domain/email-plan.ts`. */
  emailPlanName?: string;
  emailPlanUsdPerMonth?: number;
  emailPeriod?: "day" | "month" | "none";
  /** The plan after this one, for the "next" column; null when there is none in the catalogue. */
  emailNextPlan?: { name: string; usdPerMonth: number } | null;
  /** Messages this application sends for one registration that completes normally. */
  messagesPerRegistration: number;
  /** The database's size in bytes, read from Postgres (§88); null when it could not be read. */
  databaseBytes?: number | null;
  /**
   * The Neon plan the club says it is on (`diagnostics/neon-plan.ts`); Free when absent, the
   * same default the setting itself has. On Free the storage is measured against the plan's
   * half gigabyte and the row is free; on Launch nothing is a ceiling and the row is a usage
   * estimate at the catalogue's rates.
   */
  neonPlan?: NeonPlanId;
  /** This month's compute so far, from Neon (`/devs` reads it with a key); null without one. */
  neonCuHoursThisMonth?: number | null;
  /** How far into the month that figure is, in hours, so it can be projected to a full month. */
  neonHoursElapsed?: number | null;
  /**
   * The Vercel plan the club says it is on (`diagnostics/vercel-plan.ts`, §610) and its developer
   * seats; Hobby and one seat when absent — the setting's own default, and the page as it was.
   */
  vercelPlan?: VercelPlanId;
  vercelSeats?: number;
  /** Is any published event charging an entry fee? `events.cost_type = 'PAID'`. */
  hasPaidEvent: boolean;
  /**
   * Is this deployment answering on the club's own domain? False on the provider hostname and
   * on localhost. Not "is the domain bought" — that is recorded (2026-09-16, `DECISIONS.md`
   * §55) and the software cannot read it; this is the one fact about the domain it can.
   */
  clubDomainBound: boolean;
  /** Are the scheduled jobs reporting healthy right now? */
  jobsHealthy: boolean;
  /**
   * Does the site run on Azure, with its database beside it (§1149)? The credit then pays for both, on its own card at the top of
   * Costuri, and Vercel's row and Neon's would price what nobody uses: they are left out. Absent, the page of the other hosts.
   */
  onAzure?: boolean;
};

/**
 * How many more registrations today's remaining allowance pays for.
 *
 * Floor division, and never below zero. It understates rather than flatters: a waitlisted
 * entrant costs more than a completed one (`notifications/volume.ts`), so the real number is
 * lower than this and a club that plans against it has margin rather than a surprise.
 */
export function registrationsLeftToday(input: {
  emailAllowance: number | null;
  emailSentToday: number;
  messagesPerRegistration: number;
}): number | null {
  if (input.messagesPerRegistration <= 0) return 0;
  // No ceiling, no count: null, and the page prints the word for it rather than a big number.
  if (input.emailAllowance === null) return null;
  const remaining = Math.max(0, input.emailAllowance - input.emailSentToday);
  return Math.floor(remaining / input.messagesPerRegistration);
}

/**
 * One row per service, carrying everything about that service.
 *
 * This replaced three overlapping sections — a limit list, a plan list and a bump list — which
 * between them mentioned Mailgun three times and connected none of the mentions, so "how much
 * email can we send, and what happens then" had to be assembled from three places.
 *
 * The order is the order the club will meet a bill: the domain first, because it is the only
 * line with no free plan under it, then email, because it is the ceiling a race day meets.
 */
export function platformServices(input: PlatformFacts): ServiceRow[] {
  const remaining = input.emailAllowance === null ? null : Math.max(0, input.emailAllowance - input.emailSentToday);
  const left = registrationsLeftToday(input);
  const emailUsd = input.emailPlanUsdPerMonth ?? 0;

  return [
    {
      id: "domain",
      planToday: ".com (ROMARG)",
      // Bought on 2026-09-16 (`DECISIONS.md` §55, §56), so it is paid whichever hostname this
      // deployment answers on: QA runs on a subdomain of the same purchase. The registry price,
      // for the reason the constant's comment gives; the registrar's lei invoice is the club's.
      costToday: { kind: "paid", amount: DOMAIN_PRICE_USD_PER_YEAR, billed: "yearly", currency: "USD", plusVat: true },
      checkedOn: DOMAIN_PRICE_CHECKED_ON,
      // The one fact about the domain the software can read: is *this* deployment on it.
      headroom: { kind: "derived", reached: input.clubDomainBound },
      severity: "ok",
      // No next plan: the `.ro` of §55 is dropped (2026-09-26), and renewing the `.com` for
      // several years is the catalogue's `whenCrossed` sentence and the renewal row (§435, §483).
      nextPlan: null,
      nextCost: null,
      bump: null,
    },
    {
      id: "mailgun",
      // The plan the club says it is on (§100): the name, and its monthly price as Mailgun bills it
      // (§610) — `perYear` makes the year of it, which reads as a year's worth until the plan is
      // switched back: the honest figure for "what does today's setup cost".
      planToday: input.emailPlanName ?? "Free",
      costToday: emailUsd > 0 ? { kind: "paid", amount: emailUsd, billed: "monthly", currency: "USD", plusVat: true } : { kind: "free" },
      checkedOn: VENDOR_PLANS_CHECKED_ON,
      // The one ceiling on this page read from the deployment's own data rather than quoted.
      headroom:
        input.emailAllowance === null || remaining === null || left === null
          ? { kind: "derived", reached: false }
          : {
              kind: "measured",
              used: input.emailSentToday,
              of: input.emailAllowance,
              state: remaining === 0 ? "reached" : left <= 5 ? "close" : "ok",
            },
      severity: remaining === 0 ? "act" : left !== null && left <= 5 ? "watch" : "ok",
      nextPlan: input.emailNextPlan === undefined ? "Basic" : (input.emailNextPlan?.name ?? null),
      nextCost: input.emailNextPlan === undefined ? "$15/mo" : input.emailNextPlan ? `$${input.emailNextPlan.usdPerMonth}/mo` : null,
      bump: "temporary",
    },
    ...(input.onAzure ? [] : [vercelRow(input), neonRow(input)]),
    {
      id: "zitadel",
      planToday: "Free",
      costToday: { kind: "free" },
      checkedOn: VENDOR_PLANS_CHECKED_ON,
      // Zero custom domains on Free, and that is decided rather than pending: sign-in stays on
      // the provider's hostname (`docs/RUNBOOKS.md` § Staff sign-in), so the club's domain
      // being bound changes nothing here. The row is not a ceiling this deployment approaches.
      headroom: { kind: "derived", reached: false },
      severity: "ok",
      nextPlan: null,
      nextCost: null,
      bump: null,
    },
    {
      id: "scheduler",
      planToday: "Free",
      costToday: { kind: "free" },
      checkedOn: VENDOR_PLANS_CHECKED_ON,
      // The external pinger every five minutes, with GitHub Actions as the backstop (`SETUP.md`
      // §26). Neither costs money, so the ceiling here is cadence: a stale job is its visible
      // edge, and the task list above names which one.
      headroom: { kind: "derived", reached: !input.jobsHealthy },
      severity: input.jobsHealthy ? "ok" : "act",
      nextPlan: null,
      nextCost: null,
      bump: null,
    },
  ];
}

/**
 * The Vercel row, which follows the plan the club states (`vercelPlan`, §610).
 *
 * **Hobby:** free, and the ceiling that matters is the non-commercial clause, derived from
 * `cost_type = 'PAID'` on anything published — not "does this site take money" (it takes none)
 * but whether a page announces a priced service (`DECISIONS.md` §50); a caution, not a breach.
 * The next step is Pro, per seat, and it is permanent: charging entry is not a spike to ride out.
 *
 * **Pro:** the seat price times the seats, billed monthly. VAT is the invoice's to decide; the
 * treasurer adds it as for Mailgun, so the row says «+ TVA». The clause no longer applies on Pro
 * (`docs/PLATFORM.md` names Pro as its lift), so nothing here is reached and the row reads "ok".
 * No next plan: none is recorded. The bump is temporary — taken for the race's months, to be
 * dropped after it — and the row's wording says so.
 */
function vercelRow(input: PlatformFacts): ServiceRow {
  const plan = input.vercelPlan ?? "HOBBY";
  if (plan === "PRO") {
    const seats = input.vercelSeats ?? 1;
    return {
      id: "vercel",
      planToday: VERCEL_PLANS.PRO.name,
      // The invoice decides VAT; like Mailgun's, the treasurer adds Romania's on top.
      costToday: { kind: "paid", amount: vercelUsdPerMonth({ plan, seats }), billed: "monthly", currency: "USD", plusVat: true },
      checkedOn: VERCEL_PLANS_CHECKED_ON,
      headroom: { kind: "derived", reached: false },
      severity: "ok",
      nextPlan: null,
      nextCost: null,
      bump: "temporary",
      variant: "pro",
      seats,
    };
  }
  return {
    id: "vercel",
    planToday: VERCEL_PLANS.HOBBY.name,
    costToday: { kind: "free" },
    checkedOn: VENDOR_PLANS_CHECKED_ON,
    headroom: { kind: "derived", reached: input.hasPaidEvent },
    // A caution and not a breach: §50 records the owner's answer that the club sells nothing.
    severity: input.hasPaidEvent ? "watch" : "ok",
    nextPlan: VERCEL_PLANS.PRO.name,
    nextCost: `$${VERCEL_PLANS.PRO.usdPerSeatPerMonth}/mo per seat`,
    bump: "permanent",
  };
}

/**
 * The Neon row, which is the one row whose every column follows a setting (`neonPlan`).
 *
 * **Free:** the plan is free, storage is measured from Postgres itself since §88
 * (`pg_database_size` against the plan's half gigabyte) and turns red at eighty percent, the
 * CU-hours live on `/devs`, and the next step is Launch at its per-hour rate. Unmeasured stays
 * "not measured": a green row here would be a claim.
 *
 * **Launch:** nothing is a ceiling, so nothing is "close" — the row is a usage estimate, this
 * month's pace projected to a full month at the catalogue's rates, and it reads "ok" when the
 * pace is measured and "unknown" when no key measures it. No next plan: Scale is for an SLA
 * the club does not need (§280), and its price is not recorded here, so it is not quoted. The
 * bump is the way *down* — the December review may return the account to Free, one select on
 * `/admin/tasks` — which is why the row keeps "temporary" and its wording says so.
 */
function neonRow(input: PlatformFacts): ServiceRow {
  const plan = input.neonPlan ?? "FREE";
  const entry = NEON_PLANS[plan];

  if (plan === "LAUNCH") {
    const projected = projectedNeonLaunchUsdPerMonth(input);
    return {
      id: "neon",
      planToday: entry.name,
      costToday: { kind: "usage", currency: "USD", estimatedPerMonth: projected },
      checkedOn: NEON_PLANS_CHECKED_ON,
      headroom: { kind: "derived", reached: false },
      severity: projected === null ? "unknown" : "ok",
      nextPlan: null,
      nextCost: null,
      bump: "temporary",
      variant: "launch",
    };
  }

  const ceiling = entry.storageBytes;
  const bytes = typeof input.databaseBytes === "number" ? input.databaseBytes : null;
  const measured = bytes !== null && ceiling !== null;
  return {
    id: "neon",
    planToday: entry.name,
    costToday: { kind: "free" },
    checkedOn: NEON_PLANS_CHECKED_ON,
    headroom: measured
      ? {
          kind: "measured",
          used: Math.round(bytes / (1024 * 1024)),
          of: Math.round(ceiling / (1024 * 1024)),
          state: bytes >= ceiling ? "reached" : bytes >= ceiling * 0.8 ? "close" : "ok",
        }
      : { kind: "notMeasured" },
    severity: measured ? (bytes >= ceiling ? "act" : bytes >= ceiling * 0.8 ? "watch" : "ok") : "unknown",
    nextPlan: NEON_PLANS.LAUNCH.name,
    nextCost: `$${NEON_LAUNCH_USD_PER_CU_HOUR}/CU-hour`,
    bump: "temporary",
  };
}

/** One currency's total of what the club pays today, over one period. */
export type CostTotal = { currency: CurrencyCode; amount: number; plusVat: boolean; estimated: boolean };

/**
 * The rows' total over one period (`perMonth` or `perYear`), per currency.
 *
 * An empty array is the honest answer while nothing has been bought, and the page then says
 * "nothing at all" rather than printing a zero that invites the reader to wonder which currency
 * it is in. Grouped by currency because no exchange rate is applied here; see the header.
 *
 * A usage row (Neon Launch) adds its estimate and marks the total `estimated`, because a
 * projection is not a price and the sentence has to say so; a usage row whose pace nothing
 * measures adds nothing and still marks it — the total is then known to be incomplete, which is
 * more useful than a total that looks whole.
 */
function costTotals(rows: readonly ServiceRow[], period: (cost: PlanCost) => number | null): CostTotal[] {
  const totals = new Map<CurrencyCode, { amount: number; plusVat: boolean; estimated: boolean }>();

  for (const row of rows) {
    const cost = row.costToday;
    if (cost.kind !== "paid" && cost.kind !== "usage") continue;
    const running = totals.get(cost.currency) ?? { amount: 0, plusVat: false, estimated: false };
    totals.set(cost.currency, {
      amount: roundUsd(running.amount + (period(cost) ?? 0)),
      // One VAT-exclusive component makes the whole total VAT-exclusive; saying so is cheaper
      // than a treasurer discovering it on the invoice.
      plusVat: running.plusVat || (cost.kind === "paid" && cost.plusVat),
      estimated: running.estimated || cost.kind === "usage",
    });
  }

  return [...totals.entries()].map(([currency, total]) => ({ currency, ...total }));
}

/** What the club pays per year today, per currency — each row's `perYear`, summed. */
export function annualCostToday(rows: readonly ServiceRow[]): CostTotal[] {
  return costTotals(rows, perYear);
}

/**
 * What the club pays per month today, per currency — each row's `perMonth`, summed: a monthly
 * invoice as it is, a yearly one's twelfth, a usage plan at this month's pace (§610).
 */
export function monthlyCostToday(rows: readonly ServiceRow[]): CostTotal[] {
  return costTotals(rows, perMonth);
}

/**
 * The rows the club pays for today — a plan's price or its usage — in the table's order: what the
 * verdict names when anything besides the domain is paid (`paysForPlans`, §610).
 */
export function payingRows(rows: readonly ServiceRow[]): ServiceRow[] {
  return rows.filter((row) => row.costToday.kind === "paid" || row.costToday.kind === "usage");
}

/**
 * The next thing to cost money.
 *
 * The order is `docs/PLATFORM.md`'s own — "the domain, then one month of Mailgun Basic around
 * the first real race, then a Vercel paid plan if and only if the repository moves to a club
 * organization or the club starts charging entry" — walked against what this deployment reports
 * rather than restated. Null only when everything on that list is already paid for — the page
 * then says so in its own sentence (`nextSpend.none`, §610) rather than printing nothing.
 */
export function nextSpend(rows: readonly ServiceRow[]): ServiceRow | null {
  const order: ServiceId[] = ["domain", "mailgun", "vercel"];
  for (const id of order) {
    const row = rows.find((candidate) => candidate.id === id);
    if (row && row.costToday.kind !== "paid" && row.costToday.kind !== "usage" && row.nextCost) return row;
  }
  return null;
}

/**
 * How old a quoted price is, and whether it may still be acted on.
 *
 * The check date used to be printed and nothing else happened, so the page asserted a figure
 * with identical confidence on day one and on day four hundred. **The thresholds are a
 * decision:** a quarter (90 days) is inside the cycle vendors normally revise pricing on, so a
 * figure that young is worth acting on; past three quarters (270 days) a quotation is nearer a
 * year old than a quarter and has to be re-checked before anybody spends against it. They are
 * deliberately generous, because this page is read a few times a year, and deliberately not
 * configurable, because a threshold somebody can widen is a threshold that gets widened instead
 * of a price that gets re-checked.
 */
export const PRICE_AGEING_AFTER_DAYS = 90;
export const PRICE_STALE_AFTER_DAYS = 270;

export type PriceFreshness = { days: number; state: "fresh" | "ageing" | "stale" };

export function priceFreshness(checkedOn: string, now: Date): PriceFreshness {
  const checked = Date.parse(`${checkedOn}T00:00:00Z`);
  // An unparseable date is not "fresh". The safe direction for a price is always older.
  if (Number.isNaN(checked)) return { days: Number.POSITIVE_INFINITY, state: "stale" };

  const days = Math.max(0, Math.floor((now.getTime() - checked) / 86_400_000));
  if (days >= PRICE_STALE_AFTER_DAYS) return { days, state: "stale" };
  if (days >= PRICE_AGEING_AFTER_DAYS) return { days, state: "ageing" };
  return { days, state: "fresh" };
}

/** The oldest check date across the rows — the age the page as a whole may claim. */
export function oldestCheckDate(rows: readonly ServiceRow[]): string {
  return [...rows.map((row) => row.checkedOn)].sort()[0] ?? VENDOR_PLANS_CHECKED_ON;
}

/**
 * A question somebody still owes an answer to, as opposed to a fact somebody should read.
 *
 * The task list already separates blocking from open from done; the money needed the same
 * distinction. "The domain costs 10.97 USD + VAT at the registry" is a fact. "Do we buy a month
 * of Mailgun before the race?" is a question with a person attached to it, and rendering the
 * two identically is how a decision goes unmade for a year.
 *
 * Only what is **still undecided** is listed (`DECISIONS.md` §61). The registrar question
 * closed when the domain was bought and the currency question is answered in this file's
 * header; a settled question rendered as "answered" for ever was a line to scroll past. The
 * researched-and-not-taken alternatives and the Cloudflare answer left with them — they live in
 * `DECISIONS.md`, which is where a re-decision would start anyway.
 */
export type MoneyDecisionId = "entryContribution" | "mailgunBeforeRace";

export type MoneyDecision = {
  id: MoneyDecisionId;
  owner: "club" | "developer";
  state: "open" | "answered";
};

/**
 * Only the one fact it reads: «Sarcini» → «Club» lists the open questions and no longer reads the
 * cost table's facts since the money moved to «Setări» → «Costuri» (§516).
 */
export function moneyDecisions(
  input: Pick<PlatformFacts, "hasPaidEvent"> & {
    /** The club's «Planul Mailgun» setting (`EmailPlanId`); Free when the caller does not know. */
    emailPlan?: EmailPlanId;
    /** Whether a published or archived race has already started: the first real race is behind the club. */
    raceHasRun?: boolean;
  },
): MoneyDecision[] {
  return [
    /**
     * Answered by the owner on 2026-09-07 (`DECISIONS.md` §50): the club sells nothing and takes
     * no money. A published event marked `PAID` contradicts that recorded answer, so it reopens
     * the question rather than quietly overriding it — and it is listed only while it is open.
     */
    { id: "entryContribution", owner: "club", state: input.hasPaidEvent ? "open" : "answered" },
    // Derived from the club's own «Planul Mailgun» setting, never fixed (§880): any plan but Free answers it (the club has
    // paid since 2026-10-01), and so does a race that has run. Open only while the plan is Free and no race has run — a
    // decision with a deadline attached: before a registration window opens, never during one.
    {
      id: "mailgunBeforeRace",
      owner: "club",
      state: (input.emailPlan ?? "FREE") !== "FREE" || input.raceHasRun === true ? "answered" : "open",
    },
  ];
}

/**
 * What each limit means operationally, for `/devs` — and deliberately no prices.
 *
 * The split is the point. This says what a limit *does* when it is met and who enforces it; the
 * money half stays on `/admin/tasks`. One number rendered in two places is one number that will
 * disagree with itself.
 */
export type OperationalLimit = {
  id:
    | "mailgunDaily"
    | "captureOnServerless"
    | "schedulerFloor"
    | "hobbyCapPause"
    | "identityDomain"
    | "statementTimeout";
  /** Who stops you: the provider's own API, or this application's code. */
  enforcedBy: "provider" | "application";
  /** The variable or monitor involved, or null where there is none to name. */
  variable: string | null;
};

export const OPERATIONAL_LIMITS: readonly OperationalLimit[] = [
  { id: "mailgunDaily", enforcedBy: "provider", variable: null },
  { id: "captureOnServerless", enforcedBy: "application", variable: "EMAIL_DELIVERY_MODE" },
  { id: "schedulerFloor", enforcedBy: "provider", variable: "JOB_SECRET" },
  { id: "hobbyCapPause", enforcedBy: "provider", variable: null },
  { id: "identityDomain", enforcedBy: "provider", variable: "STAFF_AUTH_MODE" },
  { id: "statementTimeout", enforcedBy: "application", variable: "DATABASE_URL" },
];

/**
 * Can the club run this for nothing?
 *
 * Four answers rather than two, because "yes" and "no" both mislead here. The domain is the
 * one line with no free plan under it, there are named events that end the arrangement — and
 * since 2026-09-22 the database is on a plan the club *chose* to pay for by the hour, which is
 * neither a limit reached nor a problem: `paysForUsage` says so, and the page reads it calmly.
 *
 * `paysForPlans` (§610) is the club paying a plan's price besides the domain's — Mailgun's month,
 * Vercel Pro's seats — where `paysForUsage`'s «the domain and the database, the rest free» would be
 * false. Its sentence is built from the paying rows (`payingRows`), never fixed.
 *
 * `azureCredit` (§1149) is `freeExceptDomain` where the site runs on Azure: the hosting and the database are not free, the credit pays them.
 */
export type FreeTierVerdict = "freeExceptDomain" | "freeButAtALimit" | "notFree" | "paysForUsage" | "paysForPlans" | "azureCredit";

export function freeTierVerdict(input: PlatformFacts): FreeTierVerdict {
  // Charging entry is the one that ends it outright rather than pressing on a ceiling: the
  // deployment is then outside Vercel's fair-use terms, not merely close to a cap. Azure has no such term.
  if (input.hasPaidEvent && !input.onAzure) return "notFree";
  if (registrationsLeftToday(input) === 0) return "freeButAtALimit";
  if (platformServices(input).some((row) => row.id !== "domain" && row.costToday.kind === "paid")) return "paysForPlans";
  if (input.onAzure) return "azureCredit";
  return (input.neonPlan ?? "FREE") === "FREE" ? "freeExceptDomain" : "paysForUsage";
}
