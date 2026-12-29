import { z } from "zod";
import { calendarDayIn, CLUB_TIME_ZONE, intlLocale } from "@/i18n/dates";
import { previousMonth, utcMonth } from "./month-costs";

/**
 * The club's Azure credit (§1136; the owner, 2026-12-25: «la partea de costuri, vreau să văd în Azure exact cât mai am și vreau
 * alerte ca lumea») — the arithmetic, pure: what Azure's three answers say, what a month costs, how long the credit lasts, and
 * what is worth an email.
 *
 * Since 2026-12-24 the site and its database are on Azure, paid from a credit Microsoft gives a nonprofit, 2,000 dollars a year.
 * While there is credit the card on file is charged nothing; when the credit ends, or expires with nobody having renewed it,
 * nothing stops and the card pays, with no outage to say so (`docs/AZURE.md` Part 6). So the credit is the figure to watch, and
 * Azure offers no alert for it.
 *
 * **Three questions, three parts.** The balance (`balance`), the credit itself with its last day (`grant`) and the last two months
 * day by day (`costs`) are separate rights and separate answers: each may be refused alone, each carries when it was read, and a
 * part that was not read today keeps yesterday's figure and says so. Nothing else of Azure's answers is kept: no name, no address,
 * no invoice, no card, no resource's name.
 *
 * **In the currency Azure bills in** (euro for this club), as it converts the credit's dollars itself, at the month's rate.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** The twelfth of a year: how long «a month» is where months are counted ahead. */
const MONTH = (365.25 / 12) * DAY;

const at = z.iso.datetime();
const amount = z.object({ value: z.number(), currency: z.string().min(1) });
export type AzureMoney = z.infer<typeof amount>;

/** Where the money goes, told from the resource group: `infra/` names each `…-<environment>`. The shared one holds the test site's server. */
export const AZURE_PLACES = ["live", "test", "other"] as const;
export type AzurePlace = (typeof AZURE_PLACES)[number];

export const AZURE_PARTS = ["balance", "grant", "costs"] as const;
export type AzurePart = (typeof AZURE_PARTS)[number];

export const azureReadingSchema = z.object({
  balance: z
    .object({
      at,
      /** What is left, the charges not invoiced yet already taken off: in the currency Azure bills in, and in the credit's own. */
      left: amount,
      leftInCredit: amount,
      /** Of the charges not invoiced yet, what the credit will pay, in the currency Azure bills in. */
      covered: amount,
    })
    .nullable(),
  grant: z.object({ at, original: amount, expiresAt: at }).nullable(),
  costs: z
    .object({
      at,
      /** Null when the two months hold no line at all. */
      currency: z.string().min(1).nullable(),
      /** This month and the one before, a UTC day at a time as Azure counts them; a day that cost nothing has no line. */
      days: z.array(z.object({ day: z.iso.date(), place: z.enum(AZURE_PLACES), cost: z.number() })),
    })
    .nullable(),
});
export type AzureReading = z.infer<typeof azureReadingSchema>;
export type AzureBalance = NonNullable<AzureReading["balance"]>;
export type AzureGrant = NonNullable<AzureReading["grant"]>;
export type AzureCosts = NonNullable<AzureReading["costs"]>;

export const NOTHING_READ: AzureReading = { balance: null, grant: null, costs: null };

/** What the job keeps in `platform_settings` between two mornings. */
const azureCreditRowSchema = z.object({
  /** The day's look, claimed before Azure is asked (`club-morning.ts`). */
  lookedAt: at,
  /** The first look ever: what a part that was never read is measured from. */
  since: at,
  /** Since when each morning has found charges the credit does not cover; null while it covers them. */
  uncoveredSince: at.nullable(),
  /** Each part as it was last read. */
  reading: azureReadingSchema,
});
export type AzureCreditRow = z.infer<typeof azureCreditRowSchema>;

/** The kept row, or null for none and for one this code cannot read: both are «never looked». */
export function azureCreditRowOf(value: unknown): AzureCreditRow | null {
  const parsed = azureCreditRowSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

// ── Azure's answers ─────────────────────────────────────────────────────────────────────────────

const BALANCE = z.object({
  properties: z.object({
    balanceSummary: z.object({
      estimatedBalance: amount,
      estimatedBalanceInBillingCurrency: amount.extend({ exchangeRate: z.number().positive() }).nullish(),
    }),
    /** Below zero: what the open invoice will take from the credit. */
    pendingEligibleCharges: amount.nullish(),
  }),
});

/** `…/providers/Microsoft.Consumption/credits/balanceSummary`, or null for an answer that is not one. */
export function azureBalanceOf(answer: unknown, readAt: string): AzureBalance | null {
  const parsed = BALANCE.safeParse(answer);
  if (!parsed.success) return null;
  const { balanceSummary, pendingEligibleCharges: pending } = parsed.data.properties;
  const own = balanceSummary.estimatedBalance;
  // Without a conversion the credit is in the currency Azure bills in.
  const billed = balanceSummary.estimatedBalanceInBillingCurrency ?? { ...own, exchangeRate: 1 };
  return {
    at: readAt,
    left: { value: billed.value, currency: billed.currency },
    leftInCredit: { value: own.value, currency: own.currency },
    covered: { value: Math.max(0, -(pending?.value ?? 0)) * billed.exchangeRate, currency: billed.currency },
  };
}

const LOTS = z.object({ value: z.array(z.unknown()) });
const LOT = z.object({ properties: z.object({ originalAmount: amount, startDate: z.coerce.date(), expirationDate: z.coerce.date() }) });

/**
 * `…/providers/Microsoft.Consumption/lots`: the credit as it was given and its last day, or null for an answer that is not one.
 * After a renewal two lots are listed, the old and the new: what was given is what runs today, the last day is the latest.
 */
export function azureGrantOf(answer: unknown, readAt: string): AzureGrant | null {
  const parsed = LOTS.safeParse(answer);
  if (!parsed.success) return null;
  const lots = parsed.data.value
    .flatMap((entry) => {
      const lot = LOT.safeParse(entry);
      return lot.success ? [lot.data.properties] : [];
    })
    .sort((a, b) => b.expirationDate.getTime() - a.expirationDate.getTime());
  if (lots.length === 0) return null;
  const now = Date.parse(readAt);
  const running = lots.filter((lot) => lot.startDate.getTime() <= now && lot.expirationDate.getTime() > now);
  const given = running.length > 0 ? running : lots.slice(0, 1);
  const currency = given[0].originalAmount.currency;
  return {
    at: readAt,
    original: { value: given.reduce((sum, lot) => sum + (lot.originalAmount.currency === currency ? lot.originalAmount.value : 0), 0), currency },
    expiresAt: lots[0].expirationDate.toISOString(),
  };
}

const COSTS = z.object({
  properties: z.object({
    nextLink: z.string().nullish(),
    columns: z.array(z.object({ name: z.string() })),
    rows: z.array(z.array(z.unknown())),
  }),
});

function placeOf(group: string): AzurePlace {
  if (/-production$/i.test(group)) return "live";
  return /-(qa|shared)$/i.test(group) ? "test" : "other";
}

/** The question for `…/providers/Microsoft.CostManagement/query`: every day of last month and of this one, by resource group. */
export function azureCostsQuestion(now: Date): object {
  return {
    type: "ActualCost",
    timeframe: "Custom",
    timePeriod: { from: previousMonth(utcMonth(now)).start.toISOString(), to: `${dayOf(now)}T23:59:59Z` },
    dataset: {
      granularity: "Daily",
      aggregation: { totalCost: { name: "Cost", function: "Sum" } },
      grouping: [{ type: "Dimension", name: "ResourceGroupName" }],
    },
  };
}

/** Its answer, or null for one that is not whole: a missing column, a line that does not read, a second page. */
export function azureCostsOf(answer: unknown, readAt: string): AzureCosts | null {
  const parsed = COSTS.safeParse(answer);
  if (!parsed.success || parsed.data.properties.nextLink) return null;
  const { columns, rows } = parsed.data.properties;
  const [cost, date, group, currency] = ["Cost", "UsageDate", "ResourceGroupName", "Currency"].map((name) => columns.findIndex((column) => column.name === name));
  if (cost < 0 || date < 0 || group < 0 || currency < 0) return null;

  const sums = new Map<string, number>();
  for (const row of rows) {
    // 20261224, a number.
    const day = String(row[date]).replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
    const value = row[cost];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || typeof value !== "number") return null;
    const key = `${day} ${placeOf(String(row[group] ?? ""))}`;
    sums.set(key, (sums.get(key) ?? 0) + value);
  }
  const days = [...sums]
    .map(([key, value]) => ({ day: key.slice(0, 10), place: key.slice(11) as AzurePlace, cost: Math.round(value * 1e6) / 1e6 }))
    .filter((line) => line.cost !== 0);
  const billed = rows[0]?.[currency];
  return { at: readAt, currency: typeof billed === "string" && billed !== "" ? billed : null, days };
}

/** Each part from whichever of the two readings read it last: a part Azure refused today keeps yesterday's figure and its date. */
export function latestReading(one: AzureReading, other: AzureReading): AzureReading {
  const later = <T extends { at: string }>(a: T | null, b: T | null): T | null => (a && b ? (Date.parse(b.at) > Date.parse(a.at) ? b : a) : (a ?? b));
  return { balance: later(one.balance, other.balance), grant: later(one.grant, other.grant), costs: later(one.costs, other.costs) };
}

// ── What the figures say ────────────────────────────────────────────────────────────────────────

function dayOf(instant: Date): string {
  return instant.toISOString().slice(0, 10);
}

export type AzureMonth = {
  /** The month's first instant, UTC: the month the costs were read in. */
  start: Date;
  soFar: number;
  /** By the month's end, if the days left cost what the last ones did; null until three whole days of the month have passed. */
  projected: number | null;
  /** Where this month's went, the dearest first. */
  places: { place: AzurePlace; cost: number }[];
  /** All of last month. */
  previous: number;
};

/** How many whole days of a month its pace is told from. */
const PACE_DAYS = 3;

/**
 * The month the costs were read in. A usual day is the middle one of its last three whole days: Azure fills yesterday in during the
 * morning, and one dear day — a batch of pictures through a model, 30 € on 22 November — is a day, not a pace. Its own days only: the
 * two databases share one server's free hours, so each month's second half costs more than the first half of the next.
 */
export function azureMonth(costs: AzureCosts): AzureMonth {
  const readAt = new Date(costs.at);
  const month = utcMonth(readAt);
  const today = dayOf(readAt);
  const sum = (from: string, until: string) => costs.days.reduce((total, line) => (line.day >= from && line.day < until ? total + line.cost : total), 0);
  const [first, next] = [dayOf(month.start), dayOf(month.end)];
  const daysAgo = (days: number) => dayOf(new Date(readAt.getTime() - days * DAY));
  const lastDays = Array.from({ length: PACE_DAYS }, (_, ago) => sum(daysAgo(ago + 1), daysAgo(ago))).sort((a, b) => a - b);
  const usualDay = Math.max(0, lastDays[Math.floor(PACE_DAYS / 2)]);
  const daysAfterToday = Math.round((Date.parse(next) - Date.parse(today)) / DAY) - 1;
  const soFar = sum(first, next);
  return {
    start: month.start,
    soFar,
    projected: daysAgo(PACE_DAYS) < first ? null : sum(first, today) + Math.max(sum(today, next), usualDay) + daysAfterToday * usualDay,
    places: AZURE_PLACES.map((place) => ({ place, cost: costs.days.reduce((total, line) => (line.place === place && line.day >= first ? total + line.cost : total), 0) }))
      .filter((entry) => entry.cost >= 0.005)
      .sort((a, b) => b.cost - a.cost),
    previous: sum(dayOf(previousMonth(month).start), first),
  };
}

export type AzureLasting = {
  /** What a month is taken to cost: the dearer of this one, to its end once that can be told, and the last. */
  perMonth: number;
  /** How many such months are left, and the day they end; none when nothing is being spent. */
  months: number | null;
  endsOn: Date | null;
  /** The credit expires before it is spent: its last day is then the date that matters. */
  untilExpiry: boolean;
};

export type AzureCreditView = {
  left: AzureMoney | null;
  leftInCredit: AzureMoney | null;
  original: AzureMoney | null;
  /** Of the credit as given, 0 to 1. */
  share: number | null;
  /** The currency of every amount but `leftInCredit` and `original`. */
  currency: string | null;
  month: AzureMonth | null;
  lasting: AzureLasting | null;
  expiresAt: Date | null;
  /** The first moment Microsoft accepts a renewal, and whether it has come. */
  renewsFrom: Date | null;
  renewable: boolean;
  /** Its last moment, as it was read, has passed: it ended, or was renewed and Azure has not been read since. */
  past: boolean;
  /** Club calendar days to the last one: 0 is today, and below it the day has passed. */
  daysLeft: number | null;
  /** Of what Azure has not invoiced yet (`of`), what the credit does not cover, and the month it is told under; null when the balance and the costs were not read together. */
  uncovered: { value: number; of: number; month: string } | null;
};

/** Microsoft renews the grant «only on or up to 30 days before» its last day (`docs/AZURE.md`, the grant). */
export const AZURE_RENEWAL_DAYS = 30;
/** Azure fills its balance and its costs in at different hours: so many euro between the two, read together, mean nothing. */
const GAP = 5;
/** Last month's invoice may still be open so many days into this one. Past them, a balance ahead of its costs would pass for one. */
const INVOICE_DAYS = 4;

export function azureCreditView({ balance, grant, costs }: AzureReading, now: Date): AzureCreditView {
  const month = costs ? azureMonth(costs) : null;
  const currency = costs?.currency ?? balance?.left.currency ?? null;
  // One currency on both sides, or nothing is compared.
  const comparable = balance !== null && month !== null && balance.left.currency === currency;
  const expiresAt = grant ? new Date(grant.expiresAt) : null;
  const renewsFrom = expiresAt ? new Date(expiresAt.getTime() - AZURE_RENEWAL_DAYS * DAY) : null;

  let lasting: AzureLasting | null = null;
  if (comparable) {
    const perMonth = Math.max(month.projected ?? month.soFar, month.previous);
    if (perMonth < 0.01) lasting = { perMonth: 0, months: null, endsOn: null, untilExpiry: true };
    else {
      const months = Math.max(balance.left.value, 0) / perMonth;
      const endsOn = new Date(Date.parse(balance.at) + months * MONTH);
      // A credit is given for a year: one that would last longer expires first, even while its last day is not known.
      const lastMoment = expiresAt?.getTime() ?? Date.parse(balance.at) + 12 * MONTH;
      lasting = { perMonth, months, endsOn, untilExpiry: endsOn.getTime() >= lastMoment };
    }
  }

  let uncovered: AzureCreditView["uncovered"] = null;
  // Read within the same look, or an hour of the page's cache: a balance from yesterday would make a day's charges look uncovered.
  if (comparable && costs && Math.abs(Date.parse(balance.at) - Date.parse(costs.at)) <= 2 * HOUR) {
    const { value: covered } = balance.covered;
    // Until last month's invoice closes, what the credit will pay holds that month too: more than this one has cost.
    const lastOpen = new Date(costs.at).getUTCDate() <= INVOICE_DAYS && covered - month.soFar > GAP;
    const of = month.soFar + (lastOpen ? month.previous : 0);
    // Told under last month while that one is open: a charge told in January is not told again on 1 February.
    uncovered = { value: of - covered, of, month: dayOf(lastOpen ? previousMonth(utcMonth(month.start)).start : month.start).slice(0, 7) };
  }

  return {
    left: balance?.left ?? null,
    leftInCredit: balance?.leftInCredit ?? null,
    original: grant?.original ?? null,
    share:
      balance && grant && balance.leftInCredit.currency === grant.original.currency && grant.original.value > 0
        ? Math.min(1, Math.max(0, balance.leftInCredit.value / grant.original.value))
        : null,
    currency,
    month,
    lasting,
    expiresAt,
    renewsFrom,
    renewable: renewsFrom !== null && now >= renewsFrom,
    past: expiresAt !== null && now >= expiresAt,
    daysLeft: expiresAt ? Math.round((Date.parse(calendarDayIn(expiresAt, CLUB_TIME_ZONE)) - Date.parse(calendarDayIn(now, CLUB_TIME_ZONE))) / DAY) : null,
    uncovered,
  };
}

// ── What is worth an email ──────────────────────────────────────────────────────────────────────

/** Fewer months of credit than this, and it is time to look. */
export const AZURE_LOW_MONTHS = 3;
/** A month heading above this is not a usual one (about 41 € in the first year); the club's budget in Azure warns at the same figure. */
export const AZURE_MONTH_LIMIT = { value: 60, currency: "EUR" } as const satisfies AzureMoney;
/** The days before the last one on which the renewal is asked for again; 0 is the last day itself. */
export const AZURE_RENEWAL_STEPS = [30, 21, 14, 7, 3, 1, 0] as const;
/** A part Azure has not answered for so many days: the figures are old and the alerts blind. */
export const AZURE_UNREAD_DAYS = 3;

/**
 * Whether there are charges the credit does not cover, by more than two readings of one day may differ: over 5 and over a tenth of
 * what is not invoiced yet. Null when it cannot be told.
 */
export function azureUncovered({ uncovered }: Pick<AzureCreditView, "uncovered">): boolean | null {
  return uncovered && uncovered.value > Math.max(GAP, uncovered.of * 0.1);
}

export type AzureAlert = {
  /** What the email is keyed by, with the person: one email per person per key. */
  key: string;
} & (
  | { kind: "card"; reason: "expired" | "spent" }
  | { kind: "card"; reason: "uncovered"; gap: number }
  | { kind: "renew"; daysLeft: number }
  | { kind: "low" }
  | { kind: "month" }
  | { kind: "unread"; parts: AzurePart[]; since: Date }
);

/**
 * What the figures ask of a person now, the most pressing first; the page shows each while it is true, and the job sends each once
 * per key: a month's own once a month, the renewal's once per step, the falling credit's once per whole month left.
 *
 * - **card** — something the card will pay: the credit expired, it is spent, or two mornings in a row found charges it does not
 *   cover. Two, because Azure's balance and its costs are filled in at different hours, and one morning's gap closes by itself.
 *   Once a month for as long as it lasts, and again when it starts again.
 * - **renew** — from the first day Microsoft accepts it, until Azure says that it was made or that the credit expired: a last day
 *   that passes unread is not a credit that pays. A renewed credit moves the last day a year on, and this falls silent.
 * - **low** — under three months left, and it would run out before its last day.
 * - **month** — this month heads above the limit.
 * - **unread** — a part not read for three days, or never since the first look.
 */
export function azureAlerts(reading: AzureReading, marks: Pick<AzureCreditRow, "since" | "uncoveredSince" | "reading"> | null, now: Date): AzureAlert[] {
  const view = azureCreditView(reading, now);
  const { grant, balance } = reading;
  const thisMonth = dayOf(now).slice(0, 7);
  // A month kept from an earlier reading is not this month.
  const month = view.month && dayOf(view.month.start).slice(0, 7) === thisMonth ? view.month : null;
  const alerts: AzureAlert[] = [];

  // Believed only from a reading made after the last day: before it, a renewal may simply not have been read yet.
  const expired = grant !== null && Date.parse(grant.at) >= Date.parse(grant.expiresAt);
  const spent = !expired && balance !== null && balance.left.value < 0.005;
  // A balance and costs of different hours say nothing of what is covered; the morning's look had both.
  const pair = azureUncovered(view) === null && marks ? marks.reading : reading;
  const { uncovered } = pair === reading ? view : azureCreditView(pair, now);
  if (expired) alerts.push({ kind: "card", reason: "expired", key: `card:expired:${thisMonth}` });
  else if (spent) alerts.push({ kind: "card", reason: "spent", key: `card:spent:${thisMonth}` });
  else if (uncovered && azureUncovered({ uncovered }) && pair.balance && marks?.uncoveredSince) {
    // Found again by a later reading: a morning Azure did not answer finds nothing.
    if (Date.parse(pair.balance.at) - Date.parse(marks.uncoveredSince) >= 20 * HOUR) {
      alerts.push({ kind: "card", reason: "uncovered", gap: uncovered.value, key: `card:uncovered:${marks.uncoveredSince.slice(0, 10)}:${uncovered.month}` });
    }
  }

  const { daysLeft, expiresAt, lasting } = view;
  if (!expired && view.renewable && expiresAt && daysLeft !== null) {
    const step = AZURE_RENEWAL_STEPS.filter((days) => daysLeft <= days).at(-1);
    alerts.push({ kind: "renew", daysLeft, key: `renew:${dayOf(expiresAt)}:${step}` });
  }

  if (!expired && !spent && lasting && !lasting.untilExpiry && lasting.months !== null && lasting.months < AZURE_LOW_MONTHS) {
    alerts.push({ kind: "low", key: `low:${Math.floor(lasting.months)}` });
  }

  if (month && view.currency === AZURE_MONTH_LIMIT.currency && Math.max(month.projected ?? 0, month.soFar) > AZURE_MONTH_LIMIT.value) {
    alerts.push({ kind: "month", key: `month:${thisMonth}` });
  }

  const lastRead = AZURE_PARTS.map((part) => ({ part, at: reading[part]?.at ?? marks?.since ?? null }));
  const old = lastRead.flatMap(({ part, at: read }) => (read !== null && now.getTime() - Date.parse(read) > AZURE_UNREAD_DAYS * DAY ? [{ part, at: read }] : []));
  if (old.length > 0) {
    const reads = old.map((entry) => Date.parse(entry.at));
    // Keyed by the last to fall silent: another part's silence is news, and one that is read again is not.
    alerts.push({ kind: "unread", parts: old.map((entry) => entry.part), since: new Date(Math.min(...reads)), key: `unread:${dayOf(new Date(Math.max(...reads)))}` });
  }
  return alerts;
}

/** The card's state in one word, the ones every row of the page uses. */
export function azureLevel(reading: AzureReading, alerts: readonly AzureAlert[]): "ok" | "unknown" | "watch" | "act" {
  if (alerts.some((alert) => alert.kind === "card" || (alert.kind === "renew" && alert.daysLeft <= 7))) return "act";
  if (alerts.length > 0) return "watch";
  return reading.balance ? "ok" : "unknown";
}

/** «1.769,12 €» / “1,769.12 €”, as the page writes euro; any other currency by its code. The space never breaks a line. */
export function azureMoney({ value, currency }: { value: number; currency: string | null }, locale: string): string {
  const number = new Intl.NumberFormat(intlLocale(locale), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
  return currency === null ? number : `${number}\u00a0${currency === "EUR" ? "€" : currency}`;
}
