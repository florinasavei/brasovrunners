import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { hasLocale } from "next-intl";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { getDb } from "@/db/client";
import { countForm } from "@/i18n/count-form";
import { formatCalendarDay } from "@/i18n/dates";
import { routing } from "@/i18n/routing";
import { listPublishedEvents, listUndatedPublishedEvents } from "@/modules/events/repository";
import { checkJobHealth } from "@/modules/jobs/health";
import { storedMediaBytes } from "@/modules/media/references";
import {
  annualCostToday,
  type CostTotal,
  DOMAIN_PRICE_USD_PER_YEAR,
  freeTierVerdict,
  monthlyCostToday,
  NEON_LAUNCH_USD_PER_CU_HOUR,
  NEON_LAUNCH_USD_PER_GB_MONTH,
  neonCuHoursPerDay,
  nextSpend,
  oldestCheckDate,
  payingRows,
  perMonth,
  perYear,
  platformServices,
  priceFreshness,
  projectedNeonLaunchUsdPerMonth,
  registrationsLeftToday,
  ROMANIAN_VAT_PERCENT,
  type ServiceId,
  type ServiceRow,
} from "@/modules/diagnostics/platform-plans";
import { azureCreditForCosts, hasAzure, runsOnAzure } from "@/modules/diagnostics/azure-credit";
import { readDatabaseSizeBytes } from "@/modules/diagnostics/database-size";
import { readNeonConsumption, readNeonLimits, readNeonPreviousPeriod } from "@/modules/diagnostics/neon";
import { readNeonPlan } from "@/modules/diagnostics/neon-plan";
import { describeNeonBlock, effectiveNeonPlan, NEON_PLANS } from "@/modules/diagnostics/domain/neon-plan";
import { domainRenewal } from "@/modules/diagnostics/domain/domain-renewal";
import { readNeonBudget } from "@/modules/diagnostics/neon-budget";
import { readMonthCosts } from "@/modules/diagnostics/month-costs-read";
import { CARET_SX, ROW_BODY_SX, SERVICE_GLYPH, SEVERITY_CHIP } from "@/modules/diagnostics/ui/cost-rows";
import AzureCreditPanel, { AzureCreditWaiting } from "@/modules/diagnostics/ui/AzureCreditPanel";
import MonthCostsPanel from "@/modules/diagnostics/ui/MonthCostsPanel";
import NeonBudgetPanel from "@/modules/diagnostics/ui/NeonBudgetPanel";
import NeonLimitsPanel from "@/modules/diagnostics/ui/NeonLimitsPanel";
import NeonPlanPanel from "@/modules/diagnostics/ui/NeonPlanPanel";
import PlanCostTable from "@/modules/diagnostics/ui/PlanCostTable";
import VercelPlanPanel from "@/modules/diagnostics/ui/VercelPlanPanel";
import { readVercelPlan } from "@/modules/diagnostics/vercel-plan";
import { VERCEL_PLANS } from "@/modules/diagnostics/domain/vercel-plan";
import { readVercelMonthForCosts, VERCEL_HOBBY_ACTIVE_CPU_HOURS_PER_MONTH } from "@/modules/diagnostics/vercel";
import { readVercelUsageCached } from "@/modules/diagnostics/vercel-usage";
import Panel from "@/shared/ui/Panel";
import QuietHelp from "@/shared/ui/QuietHelp";
import { FOLD_GLYPH_INLINE_SX } from "@/shared/ui/disclosure";
import { PANEL_GLYPHS } from "@/shared/ui/panel-glyphs";
import { FACTS_SX, ROW_SX, SUMMARY_SX } from "@/shared/ui/row-fold";
import StatusChip from "@/shared/ui/StatusChip";
import { readJobCadence } from "@/modules/jobs/cadence";
import { describeJob } from "@/modules/jobs/overview";
import type { JobName } from "@/modules/jobs/schedule";
import JobCadencePanel from "@/modules/jobs/ui/JobCadencePanel";
import { isTranslationConfigured } from "@/infrastructure/translate/translator";
import { charactersTranslatedSince, charactersTranslatedToday, readTranslationBudget } from "@/modules/translate/budget";
import { readTranslationCredit } from "@/modules/translate/credit";
import TranslationBudgetPanel from "@/modules/translate/ui/TranslationBudgetPanel";
import { EMAIL_PLANS, emailCeilings, nextEmailPlan } from "@/modules/notifications/domain/email-plan";
import { readDeliveryTiming } from "@/modules/notifications/delivery-timing";
import { readEmailPlan } from "@/modules/notifications/email-plan";
import { mailgunMessagesSentBetween, readEmailVolumeToday } from "@/modules/notifications/volume";
import { canManageClubSettings, canManagePlatform } from "@/modules/staff-identity/domain/roles";
import { canOpenSettingsTab } from "@/modules/staff-identity/domain/settings-tabs";
import { requireStaff } from "@/modules/staff-identity/session";
import SettingsSubNav from "@/modules/staff-identity/ui/SettingsSubNav";
import { env } from "@/shared/config/env";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const dynamic = "force-dynamic";

/**
 * A Server Action runs in the function of the page it is posted from, and the Neon limits' save
 * reads Neon, writes it and reads it back — the ceiling `/admin/tasks` gave the same forms (§430).
 */
export const maxDuration = 60;

/** One labelled fact inside a service row. Two columns on a phone, four from `md`. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary" component="div">
        {label}
      </Typography>
      <Typography variant="body2" component="div">
        {children}
      </Typography>
    </Box>
  );
}

/**
 * «Setări» → «Costuri» (§516): the club's money page (§479), moved whole from `/admin/tasks` →
 * «Costuri», which answers 308 here — the month so far per provider and projected to its end, the
 * database's configuration in one card (the plan, the month's budget, the brakes, the jobs'
 * interval), the translation allowance, then what the club pays a year and what the next thing to
 * cost anything would cost.
 *
 * It moved rather than «Sarcini» growing: every card here is a setting or the price of one, and the
 * database card keeps §479's reason for being one card — a brake's confirmation names its money, so
 * the brakes and the money are one place. What the club still *owes* stays on «Sarcini» → «Club»,
 * whose rows link here.
 *
 * The Administrator's and the Superadministrator's (`canManageRegistrations`, as the panel always
 * was); each card keeps its own `mayEdit` and each action asserts its own predicate (§450).
 * Every price is quoted from `docs/PLATFORM.md` with the date it was checked (`AGENTS.md` §1.2).
 *
 * The Azure credit the site runs on (§1136) and the month's total are the page's two answers and stay
 * open at the top; every card under them is a fold,
 * closed on arrival with its value on its line, and the two lists — the providers' month and the
 * services one by one — are the house's row folds (`diagnostics/ui/cost-rows.ts`), so the page reads
 * as a list of facts before anything is opened.
 *
 * Where the site runs on Azure (§1149) the hosting and the database are the credit's, so nothing here speaks of Neon or Vercel: not
 * their plans, the month's budget, the brakes, nor their lines and rows. The jobs' interval, a setting of the site's own, stays.
 */
export default async function AdminCostsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const actor = await requireStaff();
  if (!canOpenSettingsTab(actor.role, "costs")) notFound();

  const query = await searchParams;
  const t = await getTranslations("Admin.tasks");
  // The month's budget level, in the words «Bugetul lunii» uses (`Budget.level.*`): the database card's line beside the plan.
  const tAll = await getTranslations();
  const format = await getFormatter();
  // The refusal codes (`?error=FORBIDDEN|VALIDATION_ERROR`) are `Admin.errors.*`, shared by every backoffice page.
  const tErrors = await getTranslations("Admin.errors");
  // A save inside the database card opens it, and the card that saved (§336).
  const databaseSaved = ["neonPlan", "budgetThresholds", "neonLimits", "neonLimitsSame", "jobCadence"].includes(String(query.saved));

  const db = getDb();
  const now = new Date();
  const onAzure = runsOnAzure();

  // The month's budget as the governor reads it (§447) — Neon's API through the shared reading,
  // never the database — for the jobs' thresholds and the "Bugetul lunii" card.
  const budget = await readNeonBudget(now);
  const jobs = await Promise.all([
    checkJobHealth(db, "email-outbox", now, budget.effects.jobFloorMinutes),
    checkJobHealth(db, "registration-maintenance", now, budget.effects.jobFloorMinutes),
  ]);
  const jobsHealthy = jobs.every((job) => job.status === "ok");
  // The listing's own query, so "published" here means exactly what a visitor sees; a fee
  // announced on one reopens a money question (§50).
  // The dated events and those whose date is to be announced (§533): both are on the site.
  const published = [...(await listPublishedEvents(db, locale)), ...(await listUndatedPublishedEvents(db, locale))];
  const hasPaidEvent = published.some((event) => event.costType === "PAID");
  const volume = await readEmailVolumeToday(db, now);
  // The plan the club says it is on (§100): its price is a row on the cost table below.
  const emailPlan = await readEmailPlan(db);
  const emailPlanCeilings = emailCeilings(emailPlan);
  const emailNext = nextEmailPlan(emailPlan.plan);

  // Is this deployment on the club's own domain (the cost table's domain row, §61)?
  const hostname = new URL(env.APP_BASE_URL).hostname;
  const clubDomainBound =
    !/vercel\.app$/i.test(hostname) && !/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(hostname);
  // When the domain expires (§435): «Luna aceasta»'s domain line.
  const domain = domainRenewal(env.DOMAIN_REGISTERED_ON, env.DOMAIN_RENEWAL_YEARS, now);

  // Neon's meter and brakes (§335) and DeepL's credit (§497), asked together.
  const [neon, neonLimits, deeplCredit] = await Promise.all([readNeonConsumption(env), readNeonLimits(env), readTranslationCredit(env)]);

  const databaseBytes = await readDatabaseSizeBytes(db);
  // The Neon plan (§280's follow-up, §326): what Neon reports for the account when it answered,
  // the plan stated on this panel when it did not. Free's ceilings, or Launch's rates.
  const neonPlan = await readNeonPlan(db);
  const neonInForce = effectiveNeonPlan(neonPlan.plan, neon.ok ? neon.consumption.reportedPlan : null);
  // The Vercel plan the club states (§610): Hobby, or Pro and its seats — the cost table, the month
  // card and the yearly sentence price it. Vercel's own answer is not asked (§326's shape is the follow-up).
  const vercelPlan = await readVercelPlan(db);
  const neonBlock = describeNeonBlock({
    plan: neonInForce.plan,
    databaseBytes,
    consumption: neon.ok ? neon.consumption : null,
    now,
  });
  /*
    The owner's throttle, beside the plan it pays (§334): the minimum interval between two real
    runs, and what each job did with it.
  */
  const [jobCadence, deliveryTiming] = await Promise.all([
    readJobCadence(db),
    // Whether the interval delays email too (§221): the panel's sentence about email follows it.
    readDeliveryTiming(db),
  ]);
  const jobOverviews = await Promise.all(
    jobs.map((job) =>
      describeJob(db, {
        job: job.jobName as JobName,
        now,
        cadenceMinutes: jobCadence.minutes,
        lastFinishedAt: job.lastFinishedAt,
      }),
    ),
  );
  // «Tradu din română»'s allowance and today's spend (§464).
  const translation = await Promise.all([readTranslationBudget(db), charactersTranslatedToday(db, now)]).then(([state, usedToday]) => ({ state, usedToday }));
  /*
    «Luna aceasta» (§479): each provider's month so far and projected to its end, from the readings
    this page already holds — Neon's meter (§447), the outbox's month (§100), the domain's expiry
    (§435) — plus the readers only this card needs: Vercel's month (§101, cached an hour here;
    `/devs` keeps its live read), the month's translated characters (§464), last month's outbox,
    Neon's previous period and the pictures' bytes on R2. `readMonthCosts` does the mapping, and
    is tested with a fake for every reader.
  */
  const month = await readMonthCosts(
    {
      now,
      neonPlan: neonInForce.plan,
      neon: neon.ok ? { ok: true, meter: neon.consumption.meter } : { ok: false, reason: neon.reason },
      databaseBytes,
      mailgun: {
        planName: volume.planName,
        planId: emailPlan.plan,
        usdPerMonth: emailPlanCeilings.usdPerMonth,
        sentThisMonth: volume.sentThisMonth,
        monthlyAllowance: emailPlanCeilings.monthlyAllowance,
        dailyAllowance: emailPlanCeilings.dailyAllowance,
      },
      vercelActiveCpuHoursPerMonth: VERCEL_HOBBY_ACTIVE_CPU_HOURS_PER_MONTH,
      vercelPlan: { plan: vercelPlan.plan, seats: vercelPlan.seats },
      domain: { planName: ".com", usdPerYear: DOMAIN_PRICE_USD_PER_YEAR, expiresOn: domain.status === "unknown" ? null : domain.expiresOn },
      onAzure,
    },
    {
      vercelMonth: () => readVercelMonthForCosts(env, now),
      vercelUsage: () => readVercelUsageCached(env, now),
      charactersSince: (since) => charactersTranslatedSince(db, since),
      mailgunSentBetween: (start, end) => mailgunMessagesSentBetween(db, start, end),
      neonPreviousPeriod: (periodStart) => readNeonPreviousPeriod(env, periodStart),
      mediaBytes: () => storedMediaBytes(db),
      deeplCredit: async () => deeplCredit,
    },
  );
  const facts = {
    databaseBytes,
    neonPlan: neonInForce.plan,
    neonCuHoursThisMonth: neon.ok ? neon.consumption.cuHours : null,
    neonHoursElapsed: neon.ok ? (now.getTime() - neon.consumption.periodStart.getTime()) / 3_600_000 : null,
    vercelPlan: vercelPlan.plan,
    vercelSeats: vercelPlan.seats,
    emailAllowance: volume.allowance,
    // Over the period that binds: today on Free, this month on a paid plan.
    emailSentToday: volume.period === "month" ? volume.sentThisMonth : volume.sentMessages,
    emailPlanName: volume.planName,
    emailPlanUsdPerMonth: emailPlanCeilings.usdPerMonth,
    emailPeriod: volume.period,
    emailNextPlan: emailNext ? { name: EMAIL_PLANS[emailNext].name, usdPerMonth: EMAIL_PLANS[emailNext].usdPerMonth } : null,
    // The archive copy and the hidden copies of every participant message, priced once in
    // `volume.ts` so this page and «Emailuri» cannot disagree about a registration's cost.
    messagesPerRegistration: volume.messagesPerRegistration,
    hasPaidEvent,
    clubDomainBound,
    jobsHealthy,
    onAzure,
  };
  const services = platformServices(facts);
  const verdict = freeTierVerdict(facts);
  const registrationsLeft = registrationsLeftToday(facts);
  const paidToday = annualCostToday(services);
  const paidMonthly = monthlyCostToday(services);
  const next = nextSpend(services);
  const freshness = priceFreshness(oldestCheckDate(services), now);

  /**
   * How close this service is to its ceiling, in that service's own words: one sentence, and —
   * where the figure needs its arithmetic — the details for the «?» beside it (§511).
   */
  const neonMonthly = projectedNeonLaunchUsdPerMonth(facts);
  const neonPerDay = neonCuHoursPerDay(facts);
  // The rates the projection was made at, from the one catalogue, so the sentence quotes what
  // the arithmetic used — and the catalogue is the only file that knows a price.
  const neonRates = {
    rate: neonBlock.rates?.usdPerCuHour ?? NEON_LAUNCH_USD_PER_CU_HOUR,
    storageRate: neonBlock.rates?.usdPerGbMonth ?? NEON_LAUNCH_USD_PER_GB_MONTH,
  };
  /*
    Every amount of «Cât costă» per month and per year (§610; the owner: «la costuri vreau să văd
    defalcat pe lună și per serviciu!» — «aici nu e clar ca e per an»): in the vendor's currency,
    two decimals, «+ TVA» where VAT comes on top, «≈» where it is an estimate.
  */
  const money = (value: number) => format.number(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const totalText = (total: CostTotal) =>
    t(total.plusVat ? "costToday.amountPlusVat" : "costToday.amount", { amount: money(total.amount), currency: total.currency });
  const totalsText = (totals: readonly CostTotal[]) => totals.map(totalText).join(", ");
  const estimatedToday = paidToday.some((total) => total.estimated);
  // A row's «Cost azi»: both figures, the one the vendor bills first.
  const costTodayText = (row: ServiceRow): string => {
    const cost = row.costToday;
    if (cost.kind === "free") return t("costToday.free");
    if (cost.kind === "notTaken") return t("costToday.notTaken");
    const month = perMonth(cost);
    const year = perYear(cost);
    if (month === null || year === null) return t("costToday.usageUnknown");
    const values = { month: money(month), year: money(year), currency: cost.currency };
    if (cost.kind === "usage") return t("costToday.usageBoth", values);
    if (cost.billed === "monthly") return t(cost.plusVat ? "costToday.billedMonthlyPlusVat" : "costToday.billedMonthly", values);
    return t(cost.plusVat ? "costToday.billedYearlyPlusVat" : "costToday.billedYearly", values);
  };
  // A row's chip on its closed line (§842): the month's figure alone — «gratuit», «nimic încă», «≈ 3,10 USD/lună» — the
  // billing and the year in «Cost azi» inside it.
  const serviceChipText = (row: ServiceRow): string => {
    const cost = row.costToday;
    if (cost.kind === "free") return t("costToday.free");
    if (cost.kind === "notTaken") return t("costToday.notTaken");
    const month = perMonth(cost);
    if (month === null) return t("costTable.unmeasured");
    return t(cost.kind === "usage" ? "serviceChip.perMonthEstimated" : "serviceChip.perMonth", { amount: money(month), currency: cost.currency });
  };
  // How many services ask to be watched or acted on: the services card's line.
  const servicesToWatch = services.filter((row) => row.severity === "watch" || row.severity === "act").length;
  // The seats as a counted phrase («1 loc», «2 locuri»): the Vercel row's sentences and the verdict's name for it.
  const seatsPhrase = (count: number) => t(`vercelPlan.seats.${countForm(count, locale)}`, { count });
  // The verdict that names what is paid (§610): each paying row's short name with its plan, in the locale's list.
  const paidNames = new Intl.ListFormat(locale, { type: "conjunction" }).format(
    payingRows(services).map((row) => t(`freeVerdict.paidName.${row.id}`, { plan: row.planToday ?? "", seats: seatsPhrase(row.seats ?? 1) })),
  );
  const shortNames = Object.fromEntries(services.map((row) => [row.id, t(`costTable.name.${row.id}`)])) as Record<ServiceId, string>;
  const howClose = (row: ServiceRow): { text: string; more: string | null } => {
    if (row.headroom.kind === "measured") {
      const text = t(row.id === "mailgun" && volume.period === "month" ? "services.mailgun.closeMeasuredMonth" : `services.${row.id}.closeMeasured`, {
        used: row.headroom.used,
        of: row.headroom.of,
        left: registrationsLeft ?? 0,
        plan: volume.planName,
      });
      // The monthly figure the owner asked for (§88): this month's pace on the next plan, behind the «?».
      if (row.id === "neon") {
        return {
          text,
          more:
            neon.ok && neonMonthly !== null
              ? t("services.neon.monthly", { cu: Math.round(neon.consumption.cuHours), usd: neonMonthly.toFixed(2), ...neonRates })
              : t("services.neon.monthlyUnknown", neonRates),
        };
      }
      return { text, more: null };
    }
    if (row.headroom.kind === "derived") {
      // Mailgun with no ceiling at all (§100): the plan's name is the whole of the answer.
      if (row.id === "mailgun") return { text: t("services.mailgun.closeNone", { plan: volume.planName }), more: null };
      // Neon on Launch: no ceiling, so "how close" is "what does this month cost" — the
      // projection at the current pace and the daily rate it was made from, named an estimate.
      if (row.id === "neon" && row.variant === "launch") {
        return neon.ok && neonMonthly !== null && neonPerDay !== null
          ? {
              text: t("services.neon.launch.close", { cu: Math.round(neon.consumption.cuHours), perDay: neonPerDay, usd: neonMonthly.toFixed(2) }),
              more: t("services.neon.launch.closeMore", neonRates),
            }
          : { text: t("services.neon.launch.closeUnknown"), more: t("services.neon.launch.closeMore", neonRates) };
      }
      // Vercel on Pro: the non-commercial clause no longer applies, whatever an event charges.
      if (row.id === "vercel" && row.variant === "pro") return { text: t("services.vercel.pro.close"), more: null };
      return { text: t(`services.${row.id}.${row.headroom.reached ? "closeYes" : "closeNo"}`), more: null };
    }
    return { text: t(`services.${row.id}.closeUnknown`), more: null };
  };
  /** The row's fixed sentences, read under the plan's own wording where the plan changes what is true. */
  const wording = (row: ServiceRow, key: "freeGives" | "ceiling" | "whenCrossed" | "bumpBack" | "more") =>
    t(row.variant ? `services.${row.id}.${row.variant}.${key}` : `services.${row.id}.${key}`, {
      // Vercel Pro's sentences quote the seats and the catalogue's prices; every other sentence ignores them.
      seats: seatsPhrase(row.seats ?? 1),
      seatPrice: money(VERCEL_PLANS.PRO.usdPerSeatPerMonth),
      credit: money(VERCEL_PLANS.PRO.usdUsageCreditPerMonth),
    });
  // The verdicts and the counts that carry a detail beyond their one sentence (§511): their «?».
  const verdictMore: Partial<Record<typeof verdict, string>> = {
    paysForUsage: t("freeVerdict.paysForUsageMore"),
    freeButAtALimit: t("freeVerdict.freeButAtALimitMore"),
    notFree: t("freeVerdict.notFreeMore"),
  };
  const registrationsLeftMore =
    volume.period === "day" ? t("registrationsLeft.dayMore") : volume.period === "month" ? t("registrationsLeft.monthMore") : null;

  /* How often the scheduled work may look at the database (§334) — the throttle the owner asked for. The
     Superadministrator's since §450; an Administrator reads the figures and no form. */
  const jobCadencePanel = (level: 2 | 3) => (
    <JobCadencePanel
      level={level}
      locale={locale}
      cadence={jobCadence}
      jobs={jobOverviews}
      mayEdit={canManagePlatform(actor.role)}
      emailTiming={deliveryTiming.timing}
      openWhen={{ saved: query.saved === "jobCadence" }}
    />
  );

  return (
    <Stack spacing={3}>
      <SettingsSubNav locale={locale} role={actor.role} active="costs" />

      <Box id="admin-alert" tabIndex={-1} sx={{ scrollMarginTop: 16 }}>
        {query.saved === "neonPlan" && <Alert severity="success">{t("neonPlan.saved")}</Alert>}
        {query.saved === "vercelPlan" && <Alert severity="success">{t("vercelPlan.saved")}</Alert>}
        {query.saved === "translationBudget" && <Alert severity="success">{t("translationBudget.saved")}</Alert>}
        {query.saved === "jobCadence" && <Alert severity="success">{t("jobCadence.saved")}</Alert>}
        {query.saved === "budgetThresholds" && <Alert severity="success">{t("budgetThresholds.saved")}</Alert>}
        {query.saved === "neonLimits" && <Alert severity="success">{t("neonLimits.saved")}</Alert>}
        {query.saved === "neonLimitsSame" && <Alert severity="info">{t("neonLimits.savedSame")}</Alert>}
        {typeof query.error === "string" && <Alert severity="error">{tErrors(query.error)}</Alert>}
      </Box>

      {/*
        What the site runs on, before what the card pays (§1136, amending §511): the Azure credit left, and whatever about it needs a
        person. Alone behind a boundary: the first answer of an hour takes Azure some seconds, and nothing else here waits for it.
      */}
      <Suspense fallback={env.AZURE_BILLING_PROFILE ? <AzureCreditWaiting /> : null}>
        <AzureCreditPanel locale={locale} credit={azureCreditForCosts(db, now)} now={now} />
      </Suspense>

      {/*
        The club's money page (§479): the month's total, one line (§511) —
        one figure, what the month will have cost by its end — then each provider so far and
        projected, because that is what a treasurer opens Costuri for.
      */}
      <MonthCostsPanel
        locale={locale}
        lines={month.lines}
        totals={month.totals}
        reasons={month.reasons}
        deeplConfigured={isTranslationConfigured(env)}
        azureApart={hasAzure()}
      />

      {/*
        The database's configuration in one card (§479): the plan, the month's budget, the brakes
        and the jobs' interval, in the order a change is reasoned about — which plan, where the
        month stands, what Neon will allow, how often the platform wakes it — every door unchanged:
        each card keeps its own `mayEdit` and each action asserts it. A fold of folds since the
        backoffice's consistency pass (the owner, 2026-10-21: «from a different app»), each line
        carrying its value — the plan and the budget's level on the card, the plan, the level, the
        limit and the interval on its four — and opened by its own save. A form in a shut box is no
        longer a silent Save: `ActionForm` opens the folds around a box the browser refuses. The ids
        are the addresses «Sarcini»'s rows link to (§336, §516); `OpenFoldFromHash` opens the folds
        around them. On Azure only the jobs' interval is left of it (§1149).
      */}
      {onAzure ? jobCadencePanel(2) : (
      <Panel
        glyph="database"
        collapsible
        id="database-config"
        title={t("database.title")}
        aside={`${NEON_PLANS[neonInForce.plan].name} · ${tAll(`Budget.level.${budget.level}`)}`}
        intro={t("database.intro")}
        openWhen={{ saved: databaseSaved }}
        data-testid="database-config"
      >
        <Stack spacing={2}>
          {/*
            Which Neon plan the account is on (§280's follow-up, §326), above the figures that
            follow it, so a plan set wrong shows here before it shows on the invoice. A club
            setting (`canManageClubSettings`, the Administrator's).
          */}
          <NeonPlanPanel
            level={3}
            locale={locale}
            plan={neonPlan}
            source={neonInForce.source}
            block={neonBlock}
            mayEdit={canManageClubSettings(actor.role)}
            openWhen={{ saved: query.saved === "neonPlan" }}
          />

          {/* The month's budget and what the platform is doing about it (§447), above the brakes it is read against.
              Its thresholds are a platform setting since §450, the Superadministrator's like the brakes. */}
          <NeonBudgetPanel level={3} collapsible locale={locale} reading={budget} mayEdit={canManagePlatform(actor.role)} openWhen={{ saved: query.saved === "budgetThresholds" }} />

          {/*
            The database's brakes (§335): the compute's size ceiling and the period's CU-hour
            limit, read from Neon and written to Neon. A quota reached suspends the site, so
            writing it is the Superadministrator's (§450); `updateNeonLimits` asserts the role again.
          */}
          <NeonLimitsPanel
            level={3}
            locale={locale}
            reading={neonLimits.ok ? { ok: true, limits: neonLimits.snapshot.limits } : { ok: false, failure: neonLimits.failure }}
            appEnv={env.APP_ENV}
            mayEdit={canManagePlatform(actor.role)}
            openWhen={{ saved: query.saved === "neonLimits" || query.saved === "neonLimitsSame" }}
          />

          {jobCadencePanel(3)}
        </Stack>
      </Panel>
      )}

      {/* Which Vercel plan the club is on (§610), after the database's and before «Cât costă», which prices it. */}
      {!onAzure && <VercelPlanPanel locale={locale} plan={vercelPlan} mayEdit={canManageClubSettings(actor.role)} openWhen={{ saved: query.saved === "vercelPlan" }} />}

      {/* «Tradu din română»'s daily allowance (§464): what DeepL Free may spend a day, and today's spend. */}
      <TranslationBudgetPanel
        locale={locale}
        state={translation.state}
        usedToday={translation.usedToday}
        configured={isTranslationConfigured(env)}
        credit={deeplCredit}
        mayEdit={canManageClubSettings(actor.role)}
        openWhen={{ saved: query.saved === "translationBudget" }}
      />

      {/*
        The money, and the answer before the table that justifies it: what the club pays today,
        then the next thing to cost anything. Two sentences and two numbers, because the
        complaint this replaced was that a treasurer had to assemble them from four sections.
        A fold like every card of the tab, the month's figure on its line.
      */}
      <Panel
        glyph="costs"
        collapsible
        id="cost-breakdown"
        title={t("costTitle")}
        aside={paidToday.length === 0 ? t("costToday.free") : t("costAside", { amount: totalsText(paidMonthly) })}
        data-testid="cost-breakdown"
      >
        {/* Green while nothing is paid monthly; blue for a plan the club chose to pay by the hour; amber for a limit met. */}
        <Alert
          severity={verdict === "freeExceptDomain" || verdict === "azureCredit" ? "success" : verdict === "paysForUsage" || verdict === "paysForPlans" ? "info" : "warning"}
          sx={{ mb: 2 }}
        >
          {/* Per month and per year, in one sentence (§610): «circa» only when a figure in it is an estimate. */}
          <Typography variant="body2" sx={{ fontWeight: 500 }} data-testid="cost-today">
            {paidToday.length === 0
              ? t("costToday.nothing")
              : t(estimatedToday ? "costToday.sentenceEstimated" : "costToday.sentence", {
                  month: totalsText(paidMonthly),
                  year: totalsText(paidToday),
                })}
          </Typography>
          {/* A total with a projection in it is not an invoice, and the line under it says so (one sentence a line, §511). */}
          {estimatedToday && (
            <Typography variant="body2" sx={{ mt: 0.5 }}>
              {t("costToday.estimated")}
            </Typography>
          )}
          {/* The next thing to cost money — or, once everything on that list is paid for, a sentence that says so (§610). */}
          {next ? (
            <Typography variant="body2" sx={{ mt: 0.5 }} data-testid="next-spend">
              {t(`nextSpend.${next.id}`, { cost: next.nextCost ?? "" })}
              <QuietHelp text={t(`nextSpend.${next.id}More`)} />
            </Typography>
          ) : (
            <Typography variant="body2" sx={{ mt: 0.5 }} data-testid="next-spend">
              {t("nextSpend.none")}
              {!onAzure && ` ${t("nextSpend.noneVercel")}`}
            </Typography>
          )}
        </Alert>

        {/* Each service per month and per year, then the total (§610): the sentence above, broken down. */}
        <PlanCostTable
          locale={locale}
          rows={services}
          monthly={paidMonthly}
          yearly={paidToday}
          labels={{
            caption: t("costTable.caption"),
            service: t("costTable.service"),
            perMonth: t("costTable.perMonth"),
            perYear: t("costTable.perYear"),
            total: t("costTable.total"),
            free: t("costToday.free"),
            notTaken: t("costToday.notTaken"),
            unmeasured: t("costTable.unmeasured"),
            plusVat: t("costTable.plusVat"),
            help: t("costTable.help"),
            names: shortNames,
          }}
        />
        {/* Said once: the verdict under it names the credit itself while nothing but the domain is paid. */}
        {onAzure && verdict !== "azureCredit" && (
          <Typography variant="body2" sx={{ mb: 1 }} data-testid="cost-azure-apart">
            {t("month.azureApart")}
          </Typography>
        )}

        {/* The verdict on the free plans, and the one figure that turns this page from reading
            into acting: how many more people can register today before the free allowance stops
            sending confirmations. Understated on purpose — a waitlisted entrant costs more. */}
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {verdict === "paysForPlans" ? t("freeVerdict.paysForPlans", { services: paidNames }) : t(`freeVerdict.${verdict}`)}
          {verdictMore[verdict] && <QuietHelp text={verdictMore[verdict]} />}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {t(`registrationsLeft.${volume.period}`, {
            count: registrationsLeft ?? "",
            sent: volume.period === "month" ? volume.sentThisMonth : volume.sentMessages,
            allowance: volume.allowance ?? "",
            plan: volume.planName,
          })}
          {registrationsLeftMore && <QuietHelp text={registrationsLeftMore} />}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t("currencyNote", { vat: ROMANIAN_VAT_PERCENT })}
          <QuietHelp text={t("currencyNoteMore")} />
        </Typography>
      </Panel>

      {/*
        A researched price is a fact with an expiry, so the page says how old these are instead
        of printing a date beside them and asserting them with equal confidence for ever.
      */}
      <Alert severity={freshness.state === "stale" ? "warning" : "info"}>
        {t(`freshness.${freshness.state}`, {
          checked: formatCalendarDay(oldestCheckDate(services), { locale, style: "long", position: "inline" }),
          days: Number.isFinite(freshness.days) ? freshness.days : 0,
        })}
      </Alert>

      {/*
        One row per service, carrying everything about that service: what it costs, what the
        free plan gives, the ceiling this club meets first, how close this deployment is to it
        right now, what happens when it is crossed, and what the next plan costs — including the
        way back down, which used to be a section of its own and belongs here.
      */}
      <Panel
        glyph="app"
        collapsible
        id="services"
        title={t("servicesTitle")}
        aside={
          servicesToWatch === 0
            ? t("servicesAside.none")
            : t(`servicesAside.${countForm(servicesToWatch, locale)}`, { count: servicesToWatch })
        }
        intro={t(onAzure ? "servicesIntroAzure" : "servicesIntro")}
        introMore={t("servicesIntroMore")}
        openWhen={{ attention: services.some((row) => row.severity === "act") }}
        data-testid="services"
      >
        {/*
          Each service is one of the house's row folds (§842, `cost-rows.ts`): the line says it in
          words — the name, a chip with its price per month (or «gratuit»), a chip with its state —
          and what the free plan gives, the ceiling, how close, what crossing it does and the next
          plan open under it. Read here and changed nowhere, so the line ends in a caret, not a pencil.
        */}
        <Box component="ul" aria-label={t("servicesTitle")} sx={{ listStyle: "none", m: 0, p: 0 }}>
          {services.map((row) => {
            const severity = SEVERITY_CHIP[row.severity];
            const close = howClose(row);
            const Glyph = PANEL_GLYPHS[SERVICE_GLYPH[row.id]];
            return (
              <Box component="li" key={row.id} data-testid={`service-${row.id}`} data-severity={row.severity} sx={ROW_SX}>
                <Box component="details">
                  <Box component="summary" sx={SUMMARY_SX} data-testid={`service-${row.id}-toggle`}>
                    <Box sx={{ gridArea: "words", minWidth: 0 }}>
                      <Typography component="h3" sx={{ fontSize: "1rem", fontWeight: 600, display: "inline" }}>
                        <Glyph aria-hidden sx={FOLD_GLYPH_INLINE_SX} />
                        {t(`services.${row.id}.name`)}
                      </Typography>
                    </Box>
                    <Box sx={FACTS_SX}>
                      <StatusChip inline glyph="orders" variant="outlined" label={serviceChipText(row)} testId={`service-${row.id}-chip`} />
                      <StatusChip inline glyph={severity.glyph} color={severity.color} variant={severity.variant} label={t(`severity.${row.severity}`)} />
                    </Box>
                    <Box component="span" aria-hidden sx={CARET_SX} />
                  </Box>
                  <Box sx={ROW_BODY_SX}>
                    {/* Two columns at 320px, four from `md`. A table would scroll sideways on a
                        phone, which §18.5 refuses. */}
                    <Box
                      sx={{
                        display: "grid",
                        gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", md: "repeat(4, minmax(0, 1fr))" },
                        gap: 1.5,
                        mb: 1.5,
                      }}
                    >
                      <Fact label={t("field.planToday")}>{row.planToday ?? t("planNone")}</Fact>
                      <Fact label={t("field.costToday")}>
                        <strong>{costTodayText(row)}</strong>
                      </Fact>
                      <Fact label={t("field.howClose")}>
                        {close.text}
                        {close.more && <QuietHelp text={close.more} />}
                      </Fact>
                      <Fact label={t("field.nextPlan")}>{row.nextPlan ? `${row.nextPlan} — ${row.nextCost}` : t("nextPlanNone")}</Fact>
                    </Box>

                    {/* One sentence a line (§511): what is free, the ceiling, what crossing it does — the
                        row's history, exceptions and arithmetic behind the «?» on the first line. */}
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                      {wording(row, "freeGives")}
                      <QuietHelp text={wording(row, "more")} />
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                      <strong>{wording(row, "ceiling")}</strong>
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                      {wording(row, "whenCrossed")}
                    </Typography>

                    {/* A temporary upgrade nobody reverses is the expensive failure, and no dashboard
                        will remind the club to come back down. It belongs on the service. */}
                    {row.bump && (
                      <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: "wrap", gap: 1, alignItems: "center" }}>
                        <StatusChip glyph={row.bump === "temporary" ? "planned" : "done"} variant="outlined" color={row.bump === "temporary" ? "primary" : "default"} label={t(`bump.${row.bump}`)} />
                        <Typography variant="body2" color="text.secondary">
                          {wording(row, "bumpBack")}
                        </Typography>
                      </Stack>
                    )}

                    <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>
                      {t("checkedOn", { checked: formatCalendarDay(row.checkedOn, { locale, style: "short", position: "inline" }) })}
                    </Typography>
                  </Box>
                </Box>
              </Box>
            );
          })}
        </Box>
      </Panel>
    </Stack>
  );
}
